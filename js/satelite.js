// Sentinel-2 (Earth Search, AWS) leído directo desde el navegador, y Landsat 8/9 (Planetary Computer) como capa.
import { utm, grupos, distancia, dentro, alBorde } from './geo.js';
const STAC = 'https://earth-search.aws.element84.com/v1/search', PC = 'https://planetarycomputer.microsoft.com/api';
const pedir = async u => { const r = await fetch(u); if (!r.ok) throw new Error('El servicio respondió ' + r.status); return r.json(); };

export async function escenas(bbox, desde, hasta) {
  const q = new URLSearchParams({ collections: 'sentinel-2-l2a', bbox: bbox.join(), limit: 60, datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`, sortby: '-properties.datetime', query: JSON.stringify({ 'eo:cloud_cover': { lt: 25 } }) });
  const d = await pedir(`${STAC}?${q}`), dias = new Set();
  return d.features.filter(f => f.bbox[0] <= bbox[0] && f.bbox[1] <= bbox[1] && f.bbox[2] >= bbox[2] && f.bbox[3] >= bbox[3])
    .map(f => ({ id: f.id, fecha: f.properties.datetime.slice(0, 10), nubes: f.properties['eo:cloud_cover'], f }))
    .filter(e => !dias.has(e.fecha) && dias.add(e.fecha));
}

export async function landsat(bbox) {
  const d = await pedir(`${PC}/stac/v1/search?${new URLSearchParams({ collections: 'landsat-c2-l2', bbox: bbox.join(), limit: 40, sortby: '-datetime' })}`);
  const f = d.features.find(f => f.properties['eo:cloud_cover'] < 20 && /landsat-[89]/.test(f.properties.platform));
  if (!f) throw new Error('No hay una escena Landsat reciente con pocas nubes');
  return { fecha: f.properties.datetime.slice(0, 10), url: `${PC}/data/v1/item/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=landsat-c2-l2&item=${f.id}&assets=red&assets=green&assets=blue&color_formula=${encodeURIComponent('gamma RGB 2.7, saturation 1.5, sigmoidal RGB 15 0.55')}` };
}

const merc = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)), inv = y => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
export function grilla([o, s, e, n]) { // píxeles de ~10 m alineados a Mercator, para que calcen con el mapa
  const w = Math.round(distancia([s, o], [s, e]) / 10), h = Math.round(distancia([s, o], [n, o]) / 10), a = merc(n), b = merc(s);
  return { w, h, bbox: [o, s, e, n], ll: k => [inv(a + (b - a) * (Math.floor(k / w) + .5) / h), o + (e - o) * (k % w + .5) / w] };
}

// Devuelve un lector de bandas remuestreadas a la grilla por vecino más cercano.
function lector(p, g) {
  const epsg = p['proj:epsg'] ?? +String(p['proj:code']).split(':')[1], zona = epsg % 100, sur = epsg > 32700;
  const xy = Array.from({ length: g.w * g.h }, (_, k) => utm(g.ll(k), zona, sur));
  const lim = [0, 1].map(i => xy.reduce((m, q) => [Math.min(m[0], q[i]), Math.max(m[1], q[i])], [Infinity, -Infinity]));
  return async (href, [px, , x0, , , y0]) => {
    const im = await (await GeoTIFF.fromUrl(href)).getImage();
    const c0 = Math.floor((lim[0][0] - x0) / px), c1 = Math.ceil((lim[0][1] - x0) / px) + 1, f0 = Math.floor((y0 - lim[1][1]) / px), f1 = Math.ceil((y0 - lim[1][0]) / px) + 1;
    const [v] = await im.readRasters({ window: [c0, f0, c1, f1], fillValue: 0 });
    return xy.map(([x, y]) => v[(Math.floor((y0 - y) / px) - f0) * (c1 - c0) + Math.floor((x - x0) / px) - c0]);
  };
}

// Sentinel-2 en reflectancia (0 a 1).
export async function bandas(esc, g) {
  const p = esc.f.properties, uno = lector(p, g);
  const nom = ['red', 'green', 'blue', 'nir', 'swir16', 'scl'], r = await Promise.all(nom.map(n => uno(esc.f.assets[n].href, esc.f.assets[n]['proj:transform']))), o = {};
  const resta = p['earthsearch:boa_offset_applied'] === false && +p['s2:processing_baseline'] >= 4 ? 1000 : 0;
  nom.forEach((k, i) => { o[k] = k === 'scl' ? r[i] : r[i].map(v => v ? Math.max(0, v - resta) / 10000 : NaN); });
  o.ok = o.scl.map((s, k) => s > 1 && s !== 3 && s < 8 && o.red[k] === o.red[k] && o.nir[k] === o.nir[k]); // sin nube, sombra, nieve ni vacío
  return o;
}
const indice = (a, b) => (a - b) / (a + b || 1);
export const ndvi = b => b.nir.map((n, k) => indice(n, b.red[k]));

export function pintar(g, color) {
  const c = document.createElement('canvas'); c.width = g.w; c.height = g.h;
  const x = c.getContext('2d'), im = x.createImageData(g.w, g.h);
  for (let k = 0; k < g.w * g.h; k++) im.data.set(color(k), k * 4);
  x.putImageData(im, 0, 0); return c;
}
const corte = a => { const s = a.filter(v => v === v).sort((p, q) => p - q); return [s[Math.floor(s.length * .02)] || 0, s[Math.floor(s.length * .98)] || 1]; };
export const colorReal = (g, b) => {
  const k3 = ['red', 'green', 'blue'].map(k => [b[k], ...corte(b[k])]);
  return pintar(g, k => [...k3.map(([v, a, z]) => 255 * Math.min(1, Math.max(0, (v[k] - a) / (z - a || 1))) ** .8), b.red[k] === b.red[k] ? 255 : 0]);
};
export const colorNdvi = (g, b) => { const v = ndvi(b); return pintar(g, k => !b.ok[k] ? [0, 0, 0, 0] : v[k] < .2 ? [90, 84, 78, 190] : [150 - 130 * Math.min(1, v[k]), 190 - 60 * v[k], 90 - 50 * v[k], 220]); };

const cuenta = (b, filtro) => {
  const v = ndvi(b); let n = 0, veg = 0, agua = 0;
  for (let k = 0; k < v.length; k++) if (b.ok[k] && filtro(k)) { n++; if (v[k] > .35) veg++; else if (indice(b.green[k], b.nir[k]) > .1) agua++; }
  return n ? { n, veg: 100 * veg / n, agua: 100 * agua / n, suelo: 100 * (n - veg - agua) / n } : null;
};

// Resumen del sitio, franja de 30 m del perímetro y zonas que cambiaron entre dos fechas.
export function analizar(g, b, antes, pl, pol) {
  const xy = Array.from({ length: g.w * g.h }, (_, k) => pl.xy(g.ll(k))), en = xy.map(p => dentro(p, pol)), d = xy.map(p => alBorde(p, pol));
  const r = { sitio: cuenta(b, k => en[k]), borde: cuenta(b, k => d[k] <= 30), cambios: [], marca: null, nublado: 100 * b.ok.filter(x => !x).length / b.ok.length };
  if (antes) {
    const val = b.ok.map((o, k) => o && antes.ok[k]), dif = {};
    // se resta la mediana de cada banda: así no cuenta como cambio la diferencia general de luz o estación
    for (const c of ['red', 'nir', 'swir16']) { const x = b[c].map((v, k) => v - antes[c][k]), m = x.filter((_, k) => val[k]).sort((p, q) => p - q); const med = m[m.length >> 1] || 0; dif[c] = x.map(v => v - med); }
    const mag = val.map((v, k) => v ? Math.hypot(dif.red[k], dif.nir[k], dif.swir16[k]) : 0), s = mag.filter((_, k) => val[k]).sort((p, q) => p - q), med = s[s.length >> 1] || 0;
    const umbral = Math.max(.12, med * 3.5);
    r.marca = mag.map(v => v > umbral);
    r.cambios = grupos(r.marca, g.w).filter(z => z.length >= 6).map(z => { const k = z.reduce((a, q) => d[q] < d[a] ? q : a); return { m2: z.length * 100, m: en[k] ? 0 : Math.round(d[k]), p: g.ll(k) }; }).sort((a, q) => a.m - q.m);
  }
  return r;
}

// ---------- Sentinel-1: radar, ve de noche y con nubes ----------
// Pasadas de una misma órbita: solo así el radar mira desde el mismo lado y las fechas se pueden comparar.
export async function pasadasRadar(bbox, n = 7) {
  const d = await pedir(`${PC}/stac/v1/search?${new URLSearchParams({ collections: 'sentinel-1-rtc', bbox: bbox.join(), limit: 60, sortby: '-datetime' })}`);
  const ok = d.features.filter(f => f.assets.vv && f.bbox[0] <= bbox[0] && f.bbox[1] <= bbox[1] && f.bbox[2] >= bbox[2] && f.bbox[3] >= bbox[3]), orb = f => f.properties['sat:relative_orbit'];
  const o = ok.map(orb).find(x => ok.filter(f => orb(f) === x).length >= 4); // la más reciente que tenga con qué comparar
  if (o === undefined) throw new Error('no hay suficientes pasadas de radar sobre este lugar');
  const dias = new Set();
  return ok.filter(f => orb(f) === o).map(f => ({ fecha: f.properties.datetime.slice(0, 10), f })).filter(e => !dias.has(e.fecha) && dias.add(e.fecha)).slice(0, n);
}

const mediana = a => { const s = a.filter(v => v === v).sort((p, q) => p - q), m = s.length >> 1; return !s.length ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Promedio de 3 por 3 píxeles en potencia, para bajar el grano propio del radar. Devuelve decibeles.
export function suavizar(v, w) {
  return v.map((_, k) => { let s = 0, n = 0; const x = k % w; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = v[k + j * w + i]; if (x + i >= 0 && x + i < w && q > 0) { s += q; n++; } } return n ? 10 * Math.log10(s / n) : NaN; });
}
export async function leerRadar(ps, g) {
  const { token } = await pedir(`${PC}/sas/v1/token/sentinel-1-rtc`);
  return Promise.all(ps.map(async e => suavizar(await lector(e.f.properties, g)(`${e.f.assets.vv.href}?${token}`, e.f.properties['proj:transform'] ?? e.f.assets.vv['proj:transform']), g.w)));
}

// Cada pasada contra lo habitual, que es la mediana de las demás. series va de la más nueva a la más antigua.
export const UMBRAL_DB = 5;
export function analizarRadar(g, series, pl, pol) {
  const xy = Array.from({ length: g.w * g.h }, (_, k) => pl.xy(g.ll(k))), en = xy.map(p => dentro(p, pol)), d = xy.map(p => alBorde(p, pol)), cerca = xy.map((_, k) => en[k] || d[k] <= 100);
  const marcas = series.map((s, i) => { const m = s.map((v, k) => Math.abs(v - mediana(series.filter((_, j) => j !== i).map(o => o[k]))) >= UMBRAL_DB); const q = new Array(m.length).fill(false); grupos(m, g.w).filter(z => z.length >= 8).forEach(z => z.forEach(k => { q[k] = true; })); return q; });
  return {
    marca: marcas[0], area: marcas.map(m => 100 * m.filter((v, k) => v && cerca[k]).length),
    cambios: grupos(marcas[0], g.w).map(z => { const k = z.reduce((a, q) => d[q] < d[a] ? q : a); return { m2: z.length * 100, m: z.some(q => en[q]) ? 0 : Math.round(d[k]), p: g.ll(k) }; }).sort((a, q) => a.m - q.m),
  };
}
export const colorRadar = (g, s) => { const [a, z] = corte(s); return pintar(g, k => { const v = 255 * Math.min(1, Math.max(0, (s[k] - a) / (z - a || 1))); return [v, v, v, s[k] === s[k] ? 255 : 0]; }); };
