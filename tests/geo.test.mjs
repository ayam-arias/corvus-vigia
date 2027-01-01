import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../js/geo.js';
import { hallazgos } from '../js/hallazgos.js';
import { limpiarRonda } from '../js/datos.js';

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
