import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../js/geo.js';
import { suavizar, analizarRadar } from '../js/satelite.js';
import { proximas, kp } from '../js/contexto.js';
import { hallazgos } from '../js/hallazgos.js';
import { aForma, lectura } from '../js/cerca.js';
import { limpiarRonda, demo } from '../js/datos.js';
import { limpiarAviso, problemaAprobar, semana, origenes } from '../js/avisos.js';

const cuad = (x, y, l) => [[x, y], [x + l, y], [x + l, y + l], [x, y + l]];
const cam = o => ({ x: 0, y: 0, az: 0, fov: 90, alcance: 50, px: 3840, tipo: 'fija', ...o });
const cerca = (a, b, t) => assert.ok(Math.abs(a - b) <= t, `${a} no está a ${t} de ${b}`);

test('distancia y plano local coinciden', () => {
  const o = [-33.45, -70.66], p = g.plano(o), q = p.ll([300, 400]);
  cerca(g.distancia(o, q), 500, .5);
  cerca(p.xy(q)[0], 300, 1e-6);
});
test('UTM 19S contra el meridiano central y un punto conocido', () => {
  assert.deepEqual(g.utm([0, -69], 19).map(Math.round), [500000, 10000000]);
  // EPSG:32719 calculado con pyproj
  const [e, n] = g.utm([-33.45, -70.66], 19); cerca(e, UTM[0], .05); cerca(n, UTM[1], .05);
});
const UTM = [345713.154, 6297592.028];
test('una cámara mira solo hacia su azimut, también cruzando el norte', () => {
  const r = g.rayos(cam({ az: 350 }), []);
  assert.ok(g.ve(r, [0, 20])); assert.ok(g.ve(r, [10, 20]));
  assert.ok(!g.ve(r, [0, -20])); assert.ok(!g.ve(r, [0, 51]));
});
test('un edificio tapa lo que tiene detrás', () => {
  const r = g.rayos(cam(), [cuad(-5, 20, 10)]);
  assert.ok(g.ve(r, [0, 19])); assert.ok(!g.ve(r, [0, 40])); assert.ok(g.ve(r, [20, 30]));
});
test('360 cubre todo y sin cámaras no cubre nada', () => {
  const s = cuad(-20, -20, 40);
  cerca(g.cobertura(s, [cam({ fov: 360, px: 7680 })], []).pct, 100, 0); 
  const c = g.cobertura(s, [], []);
  assert.equal(c.pct, 0); assert.equal(c.pctBorde, 0); assert.equal(c.zonas.length, 1); cerca(c.zonas[0].m2, 1600, 1);
});
test('la resolución limita el alcance declarado', () => {
  cerca(g.alcanceUtil(cam({ alcance: 500, px: 1920 })), 38.4, .01);
});
test('grupos no une el final de una fila con el inicio de la siguiente', () => {
  assert.equal(g.grupos([0, 0, 1, 1, 0, 0], 3).length, 2);
});
test('hallazgos: un dato que no llegó no genera ni oculta alertas', () => {
  const t = hallazgos({ camaras: [], ctx: { cerca: undefined } });
  assert.deepEqual(t.map(x => x.titulo), ['Sitio sin cámaras']);
  assert.ok(hallazgos({ camaras: [], ctx: { cerca: { police: null } } }).some(x => /Sin unidad policial/.test(x.titulo)));
});
test('una ronda recibida se limpia antes de guardarla', () => {
  assert.equal(limpiarRonda({ id: '<x>' }), null);
  const r = limpiarRonda({ id: 'abcdef12', guardia: 'A'.repeat(999), inicio: 1, traza: [[1, 2, 3, 4], ['x', 2, 3, 4], [999, 0, 0, 0]], eventos: [{ t: 1, tipo: 'Novedad', p: [91, 0] }], malo: 1 });
  assert.equal(r.guardia.length, 80); assert.equal(r.traza.length, 1); assert.equal(r.eventos[0].p, null); assert.equal(r.malo, undefined);
});
test('un aviso lo aprueba otra persona y solo con evidencia y dudas escritas', () => {
  const a = limpiarAviso({ id: 'aviso001', t: 1, titulo: 'x', evidencia: 'foto', falta: 'causa', redacta: 'José  Pérez', aprueba: { nombre: 'jose perez', t: 2 } });
  assert.equal(a.aprueba, null); assert.ok(problemaAprobar(a, ' ')); assert.ok(problemaAprobar({ ...a, falta: '' }, 'Ana')); assert.equal(problemaAprobar(a, 'Ana'), null);
  assert.equal(limpiarAviso({ id: 'aviso001', t: 1, titulo: '  ' }), null);
});
test('el informe semanal cuenta solo el sitio y los últimos 7 días', () => {
  const d = demo(), s = d.sitios[0], ahora = Date.now(), r = semana(s, d.avisos, d.rondas, ahora);
  assert.deepEqual([r.aprobados.length, r.rondas, r.novedades, r.faltas, r.ficticio], [1, 1, 1, 1, true]);
  assert.equal(semana(s, d.avisos, d.rondas, ahora + 9 * 864e5).rondas, 0); assert.equal(semana({ id: 'otro', nombre: 'otro' }, d.avisos, d.rondas, ahora).aprobados.length, 0);
  assert.equal(origenes(s, d.rondas, [])[0].confianza, 'baja');
});
test('radar: marca un cambio sostenido en una zona y no el resto', () => {
  const w = 20, c = [-33.45, -70.66], pl = g.plano(c), gr = { w, h: w, ll: k => pl.ll([(k % w - 10) * 10, (10 - Math.floor(k / w)) * 10]) };
  const base = new Array(400).fill(-10), hoy = base.map((v, k) => k % w >= 8 && k % w < 12 && k >= 160 && k < 240 ? -2 : v);
  const r = analizarRadar(gr, [hoy, base, base, base], pl, cuad(-50, -50, 100));
  assert.deepEqual(r.area, [1600, 0, 0, 0]); assert.equal(r.cambios.length, 1); assert.equal(r.cambios[0].m, 0);
  const s = suavizar([1, 1, 1, 1, 1, 1, 1, 1, 0], 3); cerca(s[0], 0, 1e-9); cerca(s[8], 0, 1e-9); // un vacío no baja el promedio
});
test('próximas tomas: una por satélite y órbita, siempre en el futuro', () => {
  const D = 864e5, r = proximas([{ plataforma: 'sentinel-2a', orbita: 96, t: 0 }, { plataforma: 'sentinel-2a', orbita: 96, t: 10 * D }, { plataforma: 'landsat-9', orbita: 233, t: 2 * D }, { plataforma: 'otro', orbita: 1, t: 0 }], 31 * D);
  assert.deepEqual(r.map(x => [x.nombre, x.t / D]), [['Landsat', 34], ['Sentinel-2', 40]]);
});
test('Kp usa el tramo en curso y el máximo de 24 horas', () => {
  const t = Date.parse('2027-01-01T04:00:00Z'), f = (h, k) => ({ time_tag: `2027-01-01T${h}:00:00`, kp: k });
  assert.deepEqual(kp([f('00', 9), f('03', 2), f('06', 5), { time_tag: '2027-01-02T06:00:00', kp: 8 }], t), { ahora: 2, max: 5 }); assert.equal(kp([], t), null);
});

test('lo cercano: distancia a líneas y áreas, y lectura sin afirmar de más', () => {
  cerca(aForma([[[-10, 5], [10, 5]]], false), 5, .01);
  assert.equal(aForma([cuad(-5, -5, 10)], true), 0);
  cerca(aForma([[...cuad(3, -5, 10), [3, -5]]], true), 3, .01);
  const base = { radio: 3000, fallas: [{ grupo: 'bomberos' }], items: [{ grupo: 'salud', clase: 'Hospital', nombre: 'A', m: 1200, p: [0, 0] }, { grupo: 'amenazas', clase: 'Área a evacuar por tsunami', nombre: 'B', m: 0, p: [0, 0] }] };
  const t = lectura(base).map(x => x.texto);
  assert.equal(t[0], 'Hospital o clínica: A, a 1,2 km.');
  assert.match(t[1], /Policía: no aparece/);
  assert.ok(!t.some(x => x.startsWith('Bomberos'))); // la fuente falló: no se afirma nada
  assert.ok(t.some(x => x.includes('tsunami')));
});

test('reporte directo: se limpia y no cuenta como ronda', () => {
  const t = Date.now(), r = limpiarRonda({ id: 'abcdef1', inicio: t, fin: t, directo: true, epp: [], dron: { equipo: 'X', bateria: null }, cierre: { hecha: '__proto__', motivo: 'm', tareas: [{ n: 'Perímetro', ok: true }] }, eventos: [{ t, tipo: 'Incidencia', gravedad: 'alta', texto: 'x', p: [-33, -70, null, t], manual: true }] });
  assert.equal(r.directo, true); assert.equal(r.dron.bateria, null); assert.equal(r.cierre.hecha, 'no'); assert.equal(r.eventos[0].tipo, 'Incidencia'); assert.equal(r.eventos[0].manual, true);
});
