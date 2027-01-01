// Qué hay alrededor de un lugar: consulta servicios públicos por API y entrega puntos, líneas y áreas para dibujar.
import { plano, distancia, dentro, alBorde } from './geo.js';
import { osm, consulta, pedir } from './contexto.js';
const SMA = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/', INFRA = SMA + 'Infraestructura_rural_urbana/MapServer/', ENER = SMA + 'Energia/MapServer/', IND = SMA + 'Industria_y_actividades/MapServer/';
const TSU = 'https://services5.arcgis.com/i7S5PSnIJAUcWvSE/ArcGIS/rest/services/Amenaza_por_Tsunami_2024/FeatureServer/';

export const GRUPOS = {
  salud: ['Hospitales y salud', '#FF7A90'], policia: ['Policía', '#5B9DFF'], bomberos: ['Bomberos', '#FF9A3D'], servicios: ['Servicios públicos', '#D5D4D0'],
  educacion: ['Educación', '#F2D64B'], transporte: ['Transporte', '#B79CFF'], energia: ['Energía y combustibles', '#4FD6C2'], industria: ['Industria química y minería', '#E07BE0'],
  amenazas: ['Amenazas', '#F0684C'], otros: ['Otros establecimientos (RETC)', '#A3A3A3'],
};
const frase = t => { t = String(t ?? '').trim(); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(.'\-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/(?<!\p{L})(Ii|Iii|Iv|Vi|Vii|Viii)(?!\p{L})/gu, x => x.toUpperCase()) : t; };

// [grupo, clase, dirección, nombre, filtro]
const ESRI = [
  ['salud', a => frase(a.TIPO), INFRA + 7, a => a.NOMBRE, a => !/DIRECCION SERVICIO|NO APLICA|OFICINA SANITARIA|REMOTA/.test(a.TIPO)],
  ['educacion', 'Escuela o liceo', INFRA + 5, a => a.NOM_RBD], ['educacion', 'Educación parvularia', INFRA + 4, a => a.NOM_ESTAB], ['educacion', 'Educación superior', INFRA + 6, a => a.NOMBRE_INS],
  ['transporte', 'Vía férrea', INFRA + 9, a => a.name], ['transporte', 'Aeropuerto o aeródromo', INFRA + 8, a => a.NAME],
  ...[6, 7, 8, 9].map(i => ['energia', a => `Subestación eléctrica${a.tension_kv ? ` de ${a.tension_kv} kV` : ''}`, ENER + i, a => a.nombre]),
  ...[12, 13, 14, 15].map(i => ['energia', a => `Línea de transmisión${a.tension_kv ? ` de ${a.tension_kv} kV` : ''}`, ENER + i, a => a.nombre]),
  ...[[1, 'Central de biomasa'], [2, 'Central eólica'], [4, 'Central hidroeléctrica'], [5, 'Central solar'], [10, 'Termoeléctrica'], [0, 'Almacén de combustible'], [11, 'Terminal marítimo']].map(([i, t]) => ['energia', t, ENER + i, a => a.nombre]),
  ['energia', 'Oleoducto', ENER + 16, a => a.NOMBRE], ['energia', 'Gasoducto', ENER + 17, a => a.NOMBRE],
  ['industria', a => 'Sustancia química: ' + frase(a.Nombre_Sus), IND + 0, a => a.Nombre_Emp], ['industria', 'Faena minera', IND + 2, a => `${a.faena}, ${a.empresa}`],
  ['amenazas', 'Relave', IND + 4, a => a.Name], ['amenazas', 'Incendio forestal 2024-2025', 'https://esri.ciren.cl/server/rest/services/IDEMINAGRI/INCENDIOS/MapServer/0', a => a.nombre],
  ['amenazas', 'Punto de encuentro por tsunami', TSU + 0, a => a.nombre_pe], ['amenazas', 'Vía de evacuación por tsunami', TSU + 1, a => a.nombre_ve], ['amenazas', 'Área a evacuar por tsunami', TSU + 3, a => a.sector],
  ['otros', a => a.Rubro_RETC, IND + 1, a => a.Nombre_de_Establecimiento],
];
const OSM = { police: ['policia', 'Policía'], fire_station: ['bomberos', 'Bomberos'], townhall: ['servicios', 'Municipalidad'], courthouse: ['servicios', 'Tribunal'], prison: ['servicios', 'Recinto penal'], bus_station: ['transporte', 'Terminal de buses'], fuel: ['energia', 'Estación de servicio'] };

// Distancia desde el origen del plano a una línea o un área; 0 si está dentro.
export const aForma = (partes, area) => area && partes.filter(a => dentro([0, 0], a)).length % 2 ? 0
  : Math.min(...partes.flatMap(l => l.length < 2 ? l.map(p => Math.hypot(...p)) : l.slice(1).map((b, i) => alBorde([0, 0], [l[i], b]))));

export async function cerca(c, radio, antesDeOSM, alAvanzar) {
  const pl = plano(c), vistos = new Set(), r = { c, radio, items: [], fallas: [], parcial: [], listo: false };
  const poner = (grupo, clase, nombre, geo, fuente) => {
    const m = geo.p ? distancia(c, geo.p) : aForma(geo.partes.map(l => l.map(pl.xy)), geo.area); if (!(m <= radio)) return;
    // un mismo recinto aparece en varias capas de educación; en el resto se separa por nombre
    const p = geo.p || geo.partes.flat().reduce((a, b) => distancia(c, a) <= distancia(c, b) ? a : b), k = geo.p ? [grupo, p[0].toFixed(4), p[1].toFixed(4), grupo === 'educacion' ? '' : nombre].join() : null;
    if (k && vistos.has(k)) return; if (k) vistos.add(k);
    r.items.push({ grupo, clase, nombre: frase(nombre) || clase, p, m: Math.round(m), fuente, ...(geo.p ? {} : { partes: geo.partes, area: geo.area }) });
  };
  const una = async (nombre, grupo, f) => { try { await f(); } catch { r.fallas.push({ grupo, nombre }); } };
  const tareas = ESRI.map(([grupo, clase, url, nom, filtro]) => una(typeof clase === 'string' ? clase : GRUPOS[grupo][0], grupo, async () => {
    const d = await consulta(url, c, radio, { returnGeometry: true, geometryPrecision: 6, maxAllowableOffset: .0001 });
    if (d.exceededTransferLimit) r.parcial.push(GRUPOS[grupo][0]);
    for (const { attributes: a, geometry: q } of d.features) {
      if (!q || filtro && !filtro(a)) continue;
      const v = l => l.map(([x, y]) => [y, x]), geo = q.x !== undefined ? { p: [q.y, q.x] } : { partes: (q.paths || q.rings).map(v), area: !!q.rings };
      poner(grupo, typeof clase === 'string' ? clase : clase(a), nom(a), geo, url.includes('sma.gob') ? 'SMA' : url.includes('ciren') ? 'CIREN' : 'IDE de Chile');
    }
  }));
  tareas.push(una('Carabineros', 'policia', async () => {
    const dy = radio / 111320, dx = dy / Math.cos(c[0] * Math.PI / 180);
    const d = await pedir(`https://geoportal.cl/geoserver/Cuarteles_Carabineros/ows?${new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'cuarteles_de_carabineros', outputFormat: 'application/json', srsName: 'EPSG:4326', count: 1000, bbox: `${c[1] - dx},${c[0] - dy},${c[1] + dx},${c[0] + dy},CRS:84` })}`);
    for (const { geometry: q, properties: a } of d.features) if (q?.type === 'Point') poner('policia', 'Carabineros, ' + frase(a.tipo_de_un).toLowerCase(), a.nombre_uni, { p: [q.coordinates[1], q.coordinates[0]] }, 'IDE de Chile');
  }));
  await Promise.all(tareas); ordenar(r); alAvanzar?.(r);
  await antesDeOSM; // OpenStreetMap limita las consultas simultáneas
  await una('bomberos, PDI y servicios de OpenStreetMap', 'bomberos', async () => {
    for (const x of await osm(`nwr(around:${radio},${c})[amenity~"^(${Object.keys(OSM).join('|')})$"];out center tags 1500;`)) {
      const [grupo, clase] = OSM[x.tags.amenity], n = x.tags.name || x.tags.brand || '';
      if (grupo === 'policia' && !/pdi|investigaciones/i.test(n + (x.tags.operator || ''))) continue; // Carabineros ya viene de la IDE
      poner(grupo, grupo === 'policia' ? 'PDI' : clase, n, { p: [x.lat ?? x.center.lat, x.lon ?? x.center.lon] }, 'OpenStreetMap');
    }
  });
  ordenar(r); r.listo = true; return r;
}
const ordenar = r => r.items.sort((a, b) => a.m - b.m);

// Lectura breve para el análisis. Distancias en línea recta. Solo afirma que algo no aparece si la fuente respondió.
export function lectura({ items, radio, fallas }) {
  const km = m => m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`, l = [], mal = new Set(fallas.map(f => f.grupo));
  const primero = (t, grupo, f = () => true) => { const x = items.find(i => i.grupo === grupo && f(i)); if (x) l.push({ texto: `${t}: ${x.nombre}, a ${km(x.m)}.`, p: x.p }); else if (!mal.has(grupo)) l.push({ texto: `${t}: no aparece a menos de ${km(radio)}.` }); };
  primero('Hospital o clínica', 'salud', i => /^(Hospital|Clinica)$/i.test(i.clase) && !/penitenciari/i.test(i.nombre)); primero('Policía', 'policia'); primero('Bomberos', 'bomberos');
  if (items.some(i => i.clase === 'Área a evacuar por tsunami' && i.m === 0)) l.push({ alerta: true, texto: 'El lugar está dentro del área a evacuar por tsunami.' });
  const riesgo = items.filter(i => i.m <= 500 && (i.grupo === 'industria' || /combustible|servicio$|Oleoducto|Gasoducto/.test(i.clase)));
  if (riesgo.length) l.push({ alerta: true, texto: `${riesgo.length} instalación(es) con combustible, químicos o minería a menos de 500 m. La más cercana: ${riesgo[0].nombre}, a ${km(riesgo[0].m)}.`, p: riesgo[0].p });
  const rel = items.filter(i => i.clase === 'Relave'), inc = items.filter(i => i.clase.startsWith('Incendio'));
  if (rel.length) l.push({ alerta: true, texto: `${rel.length} relave(s) dentro del radio. El más cercano está a ${km(rel[0].m)}.`, p: rel[0].p });
  if (inc.length) l.push({ alerta: true, texto: `${inc.length} incendio(s) forestal(es) en la temporada 2024-2025. El más cercano fue a ${km(inc[0].m)}.`, p: inc[0].p });
  return l;
}
