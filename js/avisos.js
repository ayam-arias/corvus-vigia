// Avisos del sitio, con el método de la JCO: evidencia, confianza, lo que no se sabe y una segunda persona que aprueba.
import { punto, faltas, esNovedad } from './datos.js';
const txt = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '', num = v => typeof v === 'number' && Number.isFinite(v);
export const CONFIANZA = { alta: 'Alta: dos fuentes independientes coinciden, o alguien lo vio en terreno', media: 'Media: una sola fuente directa', baja: 'Baja: es una deducción, falta confirmar' };

export function limpiarAviso(a) {
  if (!a || typeof a !== 'object' || !/^[a-z0-9]{6,40}$/.test(a.id) || !num(a.t) || !txt(a.titulo, 160)) return null;
  const r = { id: a.id, sitio: txt(a.sitio, 40), t: a.t, ficticio: a.ficticio === true, titulo: txt(a.titulo, 160), que: txt(a.que, 2000), p: punto(a.p), evidencia: txt(a.evidencia, 2000), confianza: CONFIANZA[a.confianza] ? a.confianza : 'baja', falta: txt(a.falta, 1000), accion: txt(a.accion, 1000), redacta: txt(a.redacta, 80), aprueba: null };
  // un respaldo no puede traer aprobado lo que aquí no se podría aprobar
  const ap = { nombre: txt(a.aprueba?.nombre, 80), t: a.aprueba?.t }; if (num(ap.t) && !problemaAprobar(r, ap.nombre)) r.aprueba = ap;
  return r;
}

export function problemaAprobar(a, nombre) {
  const igual = s => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');
  if (!nombre.trim()) return 'Escribe el nombre de quien aprueba.';
  if (igual(nombre) === igual(a.redacta)) return 'Quien aprueba debe ser otra persona, no quien redactó.';
  return a.evidencia && a.falta ? null : 'Antes de aprobar, completa la evidencia y lo que no se sabe.';
}

// Puntos de partida: novedades de las rondas del sitio y fallas que el análisis ya encontró.
export function origenes(sitio, rondas, fallas) {
  const nov = rondas.filter(r => r.sitio === sitio.nombre).flatMap(r => r.eventos.filter(esNovedad).map(e => ({
    t: e.t, titulo: e.texto.slice(0, 160), que: e.texto, p: e.p, confianza: r.simulada || r.ficticia ? 'baja' : 'media', ficticio: r.ficticia,
    evidencia: `${r.directo ? 'Reporte' : 'Ronda'} de ${r.guardia || 'guardia sin nombre'}${r.ficticia ? ' (registro ficticio)' : r.simulada ? ' (ubicación simulada)' : ''}.`, falta: '', accion: '' }))).sort((a, b) => b.t - a.t).slice(0, 20);
  return [...nov, ...fallas.map(f => ({ t: Date.now(), titulo: f.titulo, que: f.detalle, p: f.punto || null, confianza: 'baja', evidencia: 'Análisis automático de Corvus Vigía.', falta: 'No se ha verificado en terreno.', accion: '' }))];
}

export function semana(sitio, avisos, rondas, hasta = Date.now()) {
  const desde = hasta - 7 * 864e5, en = t => t > desde && t <= hasta, todos = rondas.filter(r => r.sitio === sitio.nombre && en(r.inicio)), rs = todos.filter(r => !r.directo), av = avisos.filter(a => a.sitio === sitio.id && en(a.t)).sort((a, b) => a.t - b.t);
  return { desde, hasta, aprobados: av.filter(a => a.aprueba), borradores: av.filter(a => !a.aprueba).length, rondas: rs.length, terminadas: rs.filter(r => r.fin).length, directos: todos.length - rs.length, conDron: todos.filter(r => r.dron).length, faltas: rs.reduce((n, r) => n + faltas(r).length, 0), novedades: todos.reduce((n, r) => n + r.eventos.filter(esNovedad).length, 0), ficticio: todos.some(r => r.ficticia || r.simulada) || av.some(a => a.ficticio) };
}
