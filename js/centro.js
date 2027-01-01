import * as G from './geo.js';
import * as S2 from './satelite.js';
import { edificios, entorno, condiciones, informeIA } from './contexto.js';
import { cerca, lectura, GRUPOS } from './cerca.js';
import { hallazgos, metros } from './hallazgos.js';
import { abrirCentro } from './red.js';
import { CAMARAS, demo, uid, leer, guardar, limpiarRonda, faltas, punto, problemaUrl, PUBLICAS, esNovedad, HECHA } from './datos.js';
import { CONFIANZA, limpiarAviso, problemaAprobar, origenes, semana } from './avisos.js';
import { $, h, aviso, hora, coord, duracion } from './ui.js';

const CLAVE = 'vigia.centro.v1', n0 = (v, d = 0) => v.toLocaleString('es-CL', { maximumFractionDigits: d });
const E = leer(CLAVE, null) || { ...demo(), sala: uid(20) };
E.avisos ??= []; E.publicas ??= true; E.radioCerca ??= 3000; E.cercaOff ??= ['otros'];
for (const c of E.sitios.flatMap(s => s.camaras)) if (c.url?.includes('test-streams.mux.dev')) c.url = ''; // la demostración anterior traía un video de prueba
E.activo = E.sitios.some(s => s.id === E.activo) ? E.activo : E.sitios[0]?.id;
const salvar = () => { if (!guardar(CLAVE, E)) aviso('El navegador se quedó sin espacio. Exporta un respaldo y borra rondas antiguas.'); };
const sitio = () => E.sitios.find(s => s.id === E.activo);
// Resultados calculados por sitio; no se guardan porque se pueden volver a pedir.
const calc = {}, C = () => calc[E.activo] ??= {};
let tab = 'Situación', camSel = null, modo = null, capas = {}, catalogo = null, filtro = '', lugar = null, videos = new Map(), vivos = new Map(), claveIA = '';

// ---------- mapa ----------
const mapa = L.map('mapa', { zoomControl: false, preferCanvas: true }).setView([-33.4638, -70.6607], 16);
mapa.attributionControl.setPrefix('Leaflet');
L.control.zoom({ position: 'topright' }).addTo(mapa); L.control.scale({ imperial: false, position: 'bottomright' }).addTo(mapa);
const foto = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 18, attribution: 'Imagen: Esri, Maxar, Earthstar Geographics' }).addTo(mapa);
const calles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, className: 'oscuro', attribution: '© OpenStreetMap' });
L.control.layers({ 'Foto aérea': foto, 'Calles': calles }, null, { position: 'topright', collapsed: false }).addTo(mapa);
const g = Object.fromEntries(['sat', 'capas', 'cerca', 'sitio', 'ciego', 'vision', 'cam', 'ronda', 'vivo', 'edicion'].map(k => [k, L.layerGroup().addTo(mapa)]));
const icono = c => L.divIcon({ className: c, iconSize: null });
const ir = p => { mapa.setView([p[0], p[1]], Math.max(mapa.getZoom(), 17)); L.circleMarker([p[0], p[1]], { radius: 16, color: '#fff', weight: 3, fill: false }).addTo(g.edicion); setTimeout(() => !modo && g.edicion.clearLayers(), 3500); };
const bbox = (pol, m) => { const la = pol.map(p => p[0]), ln = pol.map(p => p[1]), dy = m / 111320, dx = dy / Math.cos(la[0] * Math.PI / 180); return [Math.min(...ln) - dx, Math.min(...la) - dy, Math.max(...ln) + dx, Math.max(...la) + dy]; };

function calcular() {
  const s = sitio(); if (!s) return;
  const pl = G.plano(G.centro(s.poligono)), c = C();
  c.pl = pl; c.pol = s.poligono.map(pl.xy);
  c.cob = G.cobertura(c.pol, s.camaras.map(k => { const [x, y] = pl.xy(k.p); return { ...k, x, y }; }), (c.eds || []).map(e => e.map(pl.xy)));
  c.cob.zonas.forEach(z => { z.ll = pl.ll(z.c); });
  c.hallazgos = hallazgos({ camaras: s.camaras, cob: c.cob, ctx: c.ctx, sat: c.sat, radar: c.radar });
}
function dibujar() {
  for (const k of ['sitio', 'ciego', 'vision', 'cam']) g[k].clearLayers();
  const s = sitio(); if (!s) return;
  calcular(); const { cob, pl, eds } = C();
  (eds || []).forEach(e => L.polygon(e, { color: '#898989', weight: 1, fillOpacity: .12, interactive: false }).addTo(g.sitio));
  cob.filas.forEach(([a, b, c, d]) => L.rectangle([pl.ll([a, b]), pl.ll([c, d])], { stroke: false, fillColor: '#F0684C', fillOpacity: .34, interactive: false }).addTo(g.ciego));
  L.polygon(s.poligono, { color: '#D5D4D0', weight: 3, fill: false, interactive: false }).addTo(g.sitio);
  cob.ciego.forEach(t => L.polyline(t.map(pl.ll), { color: '#F0684C', weight: 5, interactive: false }).addTo(g.sitio));
  s.camaras.forEach((c, i) => {
    L.polygon(G.contorno(cob.rayos[i]).map(pl.ll), { color: '#fff', weight: c.id === camSel ? 2 : 1, fillColor: '#D5D4D0', fillOpacity: c.id === camSel ? .34 : .18, interactive: false }).addTo(g.vision);
    L.marker(c.p, { icon: icono('cam' + (c.id === camSel ? ' sel1' : '')), draggable: true, keyboard: true, title: c.nombre, alt: 'Cámara ' + c.nombre })
      .on('click', () => { camSel = c.id; abrir('Cámaras'); })
      .on('dragend', e => { const p = e.target.getLatLng(); c.p = [p.lat, p.lng]; camSel = c.id; cambio(); }).addTo(g.cam);
  });
}
const cambio = () => { salvar(); dibujar(); pintar(); };

async function cargarEdificios() {
  const s = sitio(), c = C(); if (!s || c.eds || c.pidiendoEds) return c.pidiendoEds;
  const id = E.activo;
  return c.pidiendoEds = edificios(bbox(s.poligono, 0)).then(e => { c.eds = e; c.errEds = false; }, () => { c.errEds = true; }).finally(() => { c.pidiendoEds = null; if (id === E.activo) { dibujar(); pintar(); } });
}

// ---------- modos de edición ----------
function fijar(m, texto, botones = []) {
  modo = m; g.edicion.clearLayers(); $('#mapa').classList.toggle('dibujando', !!m); const q = $('#guia'); q.hidden = !m;
  if (m) q.replaceChildren(texto, ...botones, h('button.b', { type: 'button', onclick: () => fijar(null) }, 'Cancelar'));
}
function dibujarSitio(alTerminar) {
  const pts = [], listo = h('button.b', { type: 'button', disabled: true, onclick: () => { fijar(null); alTerminar(pts); } }, 'Terminar');
  fijar({ click: p => { pts.push(p); g.edicion.clearLayers(); L.polygon(pts, { color: '#fff', dashArray: '6 6' }).addTo(g.edicion); pts.forEach(q => L.marker(q, { icon: icono('vert'), interactive: false }).addTo(g.edicion)); listo.disabled = pts.length < 3; } }, 'Marca las esquinas del sitio en el mapa.', [listo]);
}
mapa.on('click', e => { const p = [e.latlng.lat, e.latlng.lng]; if (modo) modo.click(p); else identificar(p); });

async function ubicar(t) {
  const m = t.match(/^(-?\d+[.,]\d+)[\s,;]+(-?\d+[.,]\d+)$/); if (m) return [+m[1].replace(',', '.'), +m[2].replace(',', '.')];
  const r = await (await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: t, format: 'json', limit: 1, countrycodes: 'cl' }))).json(); return r[0] ? [+r[0].lat, +r[0].lon] : null;
}
$('#nuevoSitio').onclick = () => {
  const nombre = h('input', { required: true, maxLength: 120, placeholder: 'Planta norte' }), donde = h('input', { placeholder: '-33.45, -70.66 o una dirección' });
  dialogo('Nuevo sitio', h('form.sec', {
    onsubmit: async ev => {
      ev.preventDefault(); const t = donde.value.trim();
      try {
        if (t) { const p = await ubicar(t); if (!p) return aviso('No encontré esa dirección. Prueba con coordenadas.'); mapa.setView(p, 17); }
      } catch { return aviso('El buscador de direcciones no respondió. Prueba con coordenadas.'); }
      $('#dlg').close();
      dibujarSitio(pol => { const s = { id: uid(), nombre: nombre.value.trim(), poligono: pol, camaras: [] }; E.sitios.push(s); activar(s.id); salvar(); });
    },
  }, h('label', {}, 'Nombre', nombre), h('label', {}, 'Dónde está (opcional)', donde), h('p.nota', {}, 'La dirección se busca en OpenStreetMap. Si el lugar es reservado, usa coordenadas o mueve el mapa a mano.'), h('div.fila', {}, h('button.b.p', {}, 'Dibujar en el mapa'))));
};
function activar(id) {
  E.activo = id; camSel = null; lugar = null; g.sat.clearLayers(); g.ronda.clearLayers(); const s = sitio();
  $('#sitio').replaceChildren(...E.sitios.map(x => h('option', { value: x.id, selected: x.id === id }, x.nombre)));
  if (s) mapa.fitBounds(s.poligono, { padding: [40, 40] });
  dibujar(); pintar(); cargarEdificios(); difundirSitio(); verCerca();
}
$('#sitio').onchange = e => { activar(e.target.value); salvar(); };

function dialogo(titulo, ...cont) { const d = $('#dlg'); d.replaceChildren(h('div.fila', { style: 'justify-content:space-between' }, h('h2', {}, titulo), h('button.b.x', { type: 'button', onclick: () => d.close() }, 'Cerrar')), ...cont.filter(Boolean)); if (!d.open) d.showModal(); }

// ---------- secciones ----------
const SEC = {
  'Situación': () => {
    const s = sitio(), c = C(), { cob, ctx } = c;
    const dato = (t, v, cl = '') => h('div' + cl, {}, h('dt', {}, t), h('dd', {}, v));
    const o = (v, f) => v === undefined ? 'No respondió' : f(v);
    return [
      h('section.sec', {}, h('h2', {}, s.nombre),
        h('dl.cifras', {}, dato('Terreno visible', n0(cob.pct) + ' %'), dato('Perímetro visible', n0(cob.pctBorde) + ' %'), dato('Superficie', cob.m2 > 1e5 ? n0(cob.m2 / 1e4, 1) + ' ha' : n0(cob.m2) + ' m²'), dato('Perímetro', metros(cob.perimetro))),
        h('p.nota', {}, c.pidiendoEds ? 'Cargando edificios para calcular qué tapa la vista…' : c.errEds ? ['No llegaron los edificios: la cobertura está calculada como terreno despejado. ', h('button.link', { type: 'button', onclick: cargarEdificios }, 'Reintentar')] : `En rojo, lo que ninguna cámara ve. El cálculo usa ${n0(c.eds?.length || 0)} edificios de OpenStreetMap; no considera relieve, árboles ni altura.`)),
      h('section.sec', {}, h('h2', {}, 'Posibles fallas'), lista(c.hallazgos.map(x => h('li', {}, h('h3', {}, x.punto ? h('button.link', { type: 'button', onclick: () => ir(x.punto) }, x.titulo) : x.titulo, h('span.nivel.' + x.nivel, {}, { alto: 'Alta', medio: 'Media', bajo: 'Baja' }[x.nivel])), h('p.nota', {}, x.detalle))), 'No hay fallas con los datos cargados.'),
        !ctx || !c.sat ? h('p.nota', {}, `Falta ${[!ctx && 'analizar el entorno', !c.sat && 'revisar el satélite'].filter(Boolean).join(' y ')} para completar esta lista.`) : null),
      h('section.sec', {}, h('h2', {}, 'Entorno'),
        ctx ? [h('dl.cifras', {},
          dato('Comuna', o(ctx.comuna, v => v || 'Sin dato'), '.t'), dato('Límite urbano', o(ctx.urbano, v => v ? 'Dentro' : 'Fuera, según MMA'), '.t'),
          ...[['police', 'Policía'], ['fire_station', 'Bomberos'], ['hospital', 'Hospital']].map(([k, t]) => dato(t, ctx.cerca === undefined ? 'No respondió' : ctx.cerca[k] ? `${metros(ctx.cerca[k].m)}, ${ctx.cerca[k].nombre}` : 'Ninguno a 10 km', '.t')),
          dato('Vía pública', o(ctx.viaCercana, v => v ? `${metros(v.m)}, ${v.nombre}` : 'Ninguna a 300 m'), '.t'),
          dato('Edificios por km²', ctx.edificiosKm2 === undefined ? 'No respondió' : n0(ctx.edificiosKm2), '.t'), dato('Industrias a 1 km', o(ctx.industrias, n0), '.t'), dato('Relaves a 10 km', o(ctx.relaves, n0), '.t'), dato('Subestaciones a 5 km', o(ctx.subestaciones, n0), '.t'), dato('Vía férrea a 500 m', o(ctx.ferrea, v => v ? 'Sí' : 'No'), '.t'), dato('Incendios a 5 km', o(ctx.incendios, n0), '.t')),
        h('p.nota', {}, 'Distancias en línea recta desde el centro del sitio; la vía pública, desde el borde.'), ctx.avisos.length ? h('p.nota.media', {}, 'No respondió: ' + ctx.avisos.join(', ') + '.') : null] : h('p.nota', {}, 'Consulta policía, bomberos, caminos, límite urbano, industrias, relaves, energía e incendios cerca del sitio.'),
        boton(ctx ? 'Volver a analizar' : 'Analizar entorno', async () => { await cargarEdificios(); const k = C(); k.ctx = await entorno(G.centro(s.poligono), k.pol, k.pl, k.eds); calcular(); }, !ctx)),
      h('section.sec', {}, h('h2', {}, 'Condiciones para volar'),
        c.cond ? [h('dl.cifras', {},
          dato('Viento y ráfagas', o(c.cond.clima, v => `${n0(v.viento, 1)} y ${n0(v.rafaga, 1)} m/s`), '.t'), dato('Ráfaga máxima, 6 horas', o(c.cond.clima, v => n0(v.max6, 1) + ' m/s'), '.t'),
          dato('Temperatura', o(c.cond.clima, v => n0(v.temp) + ' °C'), '.t'), dato('Lluvia', o(c.cond.clima, v => `${n0(v.lluvia, 1)} mm ahora, ${n0(v.prob6)} % en 6 horas`), '.t'),
          dato('Índice Kp', o(c.cond.espacio, v => v ? `${n0(v.ahora, 1)} ahora, hasta ${n0(v.max, 1)} en 24 horas` : 'Sin dato'), '.t'), dato('Sismos de 4 o más, 7 días', o(c.cond.sismos, v => v.length ? `${v.length} a menos de 300 km. El último, ${n0(v[0].mag, 1)} a ${metros(v[0].m)}` : 'Ninguno a 300 km'), '.t')),
          c.cond.espacio?.max >= 5 ? h('p.nota.media', {}, 'Con Kp 5 o más hay tormenta geomagnética y el GPS puede perder precisión.') : null,
          h('h3', {}, 'Próximas tomas de satélite'), c.cond.pasadas ? lista(c.cond.pasadas.slice(0, 5).map(x => h('li', {}, h('p', {}, `${hora(x.t)}, ${x.nombre}`))), 'Sin tomas recientes para estimarlas.') : h('p.nota', {}, 'No respondió.'),
          h('p.nota', {}, `Consulta del ${hora(c.cond.t)} Compara el viento con el máximo que indica el manual del dron. Las tomas se estiman por el ciclo de cada satélite y pueden fallar; la imagen se publica horas o días después. Esto no reemplaza la autorización de vuelo.`),
          c.cond.avisos.length ? h('p.nota.media', {}, 'No respondió: ' + c.cond.avisos.join(', ') + '.') : null] : h('p.nota', {}, 'Consulta viento, lluvia, clima espacial, sismos y próximas tomas de satélite.'),
        boton(c.cond ? 'Actualizar' : 'Consultar condiciones', async () => { C().cond = await condiciones(G.centro(s.poligono)); }, !c.cond)),
      h('section.sec', {}, h('h2', {}, 'Informe con IA'),
        h('p.nota', {}, 'Claude lee la imagen Sentinel y los datos de este panel, y redacta un informe. Requiere una clave de la API de Anthropic, que se cobra por uso. La clave no se guarda: se borra al cerrar la página.'),
        h('label', {}, 'Clave de API', h('input', { type: 'password', autocomplete: 'off', value: claveIA, oninput: e => { claveIA = e.target.value.trim(); } })),
        boton('Redactar informe', async () => {
          if (!claveIA) return aviso('Escribe primero la clave de API.');
          if (!c.sat) return aviso('Primero analiza el satélite, para que el informe tenga una imagen.');
          c.informe = ''; const caja = () => $('#informe');
          try { c.informe = await informeIA(claveIA, datosIA(), c.sat.png, t => { c.informe += t; if (caja()) { caja().hidden = false; caja().textContent = c.informe; } }); }
          catch (e) { c.informe = ''; aviso(e?.status === 401 ? 'La clave de API no es válida.' : e?.status === 429 ? 'La cuenta llegó a su límite de uso. Espera un momento.' : 'No se pudo redactar el informe: ' + (e?.message || e)); }
        }), h('div.informe', { id: 'informe', hidden: !c.informe }, c.informe || '')),
      h('section.sec', {}, h('h2', {}, 'Sitio'), h('div.fila', {},
        h('button.b', { type: 'button', onclick: () => dibujarSitio(p => { s.poligono = p; calc[s.id] = {}; cambio(); cargarEdificios(); }) }, 'Redibujar borde'),
        h('button.b', { type: 'button', onclick: exportar }, 'Exportar respaldo'), h('label.b', {}, 'Importar', h('input.oculto', { type: 'file', accept: '.json', onchange: importar })),
        h('button.b.x', { type: 'button', onclick: () => { if (E.sitios.length < 2) return aviso('Crea otro sitio antes de borrar este.'); if (confirm(`¿Borrar "${s.nombre}", sus cámaras y sus avisos? No se puede deshacer.`)) { E.sitios = E.sitios.filter(x => x !== s); E.avisos = E.avisos.filter(a => a.sitio !== s.id); activar(E.sitios[0].id); salvar(); } } }, 'Borrar sitio'))),
    ];
  },
  'Avisos': () => {
    const s = sitio(), av = E.avisos.filter(a => a.sitio === s.id).sort((a, b) => b.t - a.t);
    return [h('section.sec', {}, h('h2', {}, 'Avisos'), h('p.nota', {}, 'Un aviso junta qué pasó, la evidencia, cuánta confianza hay y qué falta saber. Lo redacta una persona y lo aprueba otra.'),
      h('div.fila', {}, h('button.b.p', { type: 'button', onclick: () => editarAviso() }, 'Nuevo aviso'), h('button.b', { type: 'button', onclick: verSemana }, 'Informe semanal'))),
    h('section.sec', {}, lista(av.map(a => h('li', {}, h('h3', {}, h('button.link', { type: 'button', onclick: () => verAviso(a) }, a.titulo), h('span.nivel' + (a.aprueba ? '.enVivo' : '.medio'), {}, a.aprueba ? 'Aprobado' : 'Borrador')), h('p.nota', {}, `${hora(a.t)}, confianza ${a.confianza}${a.ficticio ? '. Ejemplo ficticio' : ''}`))), 'Este sitio no tiene avisos.'))];
  },
  'Cámaras': () => {
    const s = sitio(), c = s.camaras.find(x => x.id === camSel);
    if (!c) return [h('section.sec', {}, h('h2', {}, 'Cámaras'), h('p.nota', {}, 'Ubica cada cámara en el mapa. Después puedes arrastrarla y girarla.'),
      h('button.b.p', { type: 'button', onclick: () => fijar({ click: p => { fijar(null); const { n, ...m } = CAMARAS.bala4; const k = { id: uid(), nombre: `Cámara ${s.camaras.length + 1}`, modelo: 'bala4', ...m, p, az: 0, url: '', enlace: 'hls' }; s.camaras.push(k); camSel = k.id; cambio(); } }, 'Haz clic donde va la cámara.') }, 'Agregar cámara'),
      lista(s.camaras.map(k => h('li', {}, h('h3', {}, h('button.link', { type: 'button', onclick: () => { camSel = k.id; ir(k.p); dibujar(); pintar(); } }, k.nombre), h('span.nota', {}, k.url ? 'Con señal' : 'Sin señal')), h('p.nota', {}, `${CAMARAS[k.modelo]?.n || 'A medida'}, ${n0(k.fov)}°, ve hasta ${metros(G.alcanceUtil(k))}`))), 'Este sitio no tiene cámaras.'))];
    const rango = (t, k, a, b, u) => { const v = h('span.num', {}, n0(c[k]) + u); return h('label', {}, t + ' ', v, h('input', { type: 'range', min: String(a), max: String(b), value: String(c[k]), oninput: e => { c[k] = +e.target.value; v.textContent = n0(c[k]) + u; c.tipo = k === 'fov' ? (c.fov >= 360 ? '360' : 'fija') : c.tipo; dibujar(); alcance.textContent = tAlc(); }, onchange: cambio })); };
    const tAlc = () => `Con este ángulo y resolución detecta a una persona hasta ${metros(G.distanciaPx(c.px, c.fov, 25))}, la reconoce hasta ${metros(G.distanciaPx(c.px, c.fov, 125))} y la identifica hasta ${metros(G.distanciaPx(c.px, c.fov, 250))}. El mapa usa el menor entre detección y alcance.`, alcance = h('p.nota', {}, tAlc());
    const url = h('input', { type: 'text', inputMode: 'url', value: c.url, placeholder: 'https://…/camara.m3u8' }), enlace = h('select', {}, ...[['hls', 'Video HLS (.m3u8)'], ['web', 'Página WebRTC (MediaMTX, go2rtc)'], ['foto', 'Imagen que se refresca (JPG)']].map(([v, t]) => h('option', { value: v, selected: c.enlace === v }, t)));
    return [h('section.sec', {}, h('div.fila', { style: 'justify-content:space-between' }, h('h2', {}, c.nombre), h('button.b.x', { type: 'button', onclick: () => { camSel = null; dibujar(); pintar(); } }, 'Ver todas')),
      h('label', {}, 'Nombre', h('input', { value: c.nombre, maxLength: 80, onchange: e => { c.nombre = e.target.value.trim() || c.nombre; cambio(); } })),
      h('label', {}, 'Tipo', h('select', { onchange: e => { const { n, ...m } = CAMARAS[e.target.value]; Object.assign(c, m, { modelo: e.target.value }); cambio(); } }, ...Object.entries(CAMARAS).map(([k, v]) => h('option', { value: k, selected: k === c.modelo }, v.n)))),
      c.fov < 360 ? rango('Dirección', 'az', 0, 359, '° desde el norte') : null, rango('Ángulo de visión', 'fov', 5, 360, '°'), rango('Alcance', 'alcance', 5, 500, ' m'),
      h('label', {}, 'Resolución horizontal (píxeles)', h('input', { type: 'number', min: '320', max: '40000', value: String(c.px), onchange: e => { c.px = Math.min(40000, Math.max(320, +e.target.value || 1920)); cambio(); } })), alcance),
    h('form.sec', { onsubmit: ev => { ev.preventDefault(); const u = url.value.trim(), m = u && problemaUrl(u, enlace.value); if (m) return aviso(m); c.url = u; c.enlace = enlace.value; cambio(); aviso(u ? 'Señal guardada. Ábrela en Video.' : 'Señal quitada.'); } },
      h('h2', {}, 'Conexión de video'), h('label', {}, 'Cómo llega', enlace), h('label', {}, 'Dirección', url),
      h('p.nota', {}, 'Las cámaras entregan RTSP, que el navegador no abre. Un servidor MediaMTX o go2rtc en la red del sitio lo convierte a HLS o WebRTC.'), h('div.fila', {}, h('button.b.p', {}, 'Guardar señal'), h('button.b.x', { type: 'button', onclick: () => { if (confirm(`¿Borrar la cámara "${c.nombre}"?`)) { s.camaras = s.camaras.filter(x => x !== c); camSel = null; cambio(); } } }, 'Borrar cámara')))];
  },
  'Satélite': () => {
    const c = C(), s = sitio(), sat = c.sat;
    const ver = k => { c.vista = k; mostrarSat(); pintar(); };
    return [h('section.sec', {}, h('h2', {}, 'Sentinel-2'), h('p.nota', {}, 'Imagen gratuita del programa Copernicus, con píxeles de 10 m. Pasa cada 2 a 5 días.'),
      c.escenas ? [h('div.par', {}, ...[['Fecha actual', 'ea'], ['Comparar con', 'eb']].map(([t, k]) => h('label', {}, t, h('select', { onchange: e => { c[k] = e.target.value; } }, k === 'eb' ? h('option', { value: '' }, 'Sin comparar') : null, ...c.escenas.map(e => h('option', { value: e.id, selected: e.id === c[k] }, `${e.fecha}, ${n0(e.nubes)} % nubes`)))))),
      boton('Analizar imagen', () => analizarSat(s, c), true)] : boton('Buscar imágenes', () => buscarEscenas(s, c), true)),
    sat ? h('section.sec', {}, h('h2', {}, 'Resultado'), h('div.fila', { role: 'group', 'aria-label': 'Vista en el mapa' }, ...[['color', 'Color'], ['ndvi', 'Vegetación'], sat.antes && ['cambio', 'Cambios'], ['', 'Ocultar']].filter(Boolean).map(([k, t]) => h('button.b' + (c.vista === k ? '.p' : ''), { type: 'button', 'aria-pressed': String(c.vista === k), onclick: () => ver(k) }, t))),
      h('dl.cifras', {}, ...[['Vegetación en el sitio', sat.sitio?.veg], ['Suelo o construido', sat.sitio?.suelo], ['Agua', sat.sitio?.agua], ['Vegetación junto al borde', sat.borde?.veg]].map(([t, v]) => h('div', {}, h('dt', {}, t), h('dd', {}, v === undefined ? 'Nublado' : n0(v) + ' %')))),
      sat.nublado > 20 ? h('p.nota.media', {}, `${n0(sat.nublado)} % de la ventana está tapada por nubes o sombra.`) : null,
      sat.antes ? [h('h3', {}, `Cambios desde ${sat.antes}`), lista(sat.cambios.slice(0, 12).map(z => h('li', {}, h('button.link', { type: 'button', onclick: () => ir(z.p) }, n0(z.m2) + ' m²'), h('p.nota', {}, z.m ? `A ${metros(z.m)} del borde` : 'Dentro del sitio'))), 'No hay cambios mayores a 600 m².')] : null,
      h('p.nota', {}, 'Son índices espectrales (NDVI, NDWI y diferencia entre fechas), no una red neuronal. Muestran dónde mirar; la causa se confirma en terreno o con dron.')) : null,
    h('section.sec', {}, h('h2', {}, 'Radar Sentinel-1'), h('p.nota', {}, 'El radar ve de noche y con nubes. Compara la última pasada con lo habitual del lugar, que sale de las pasadas anteriores de la misma órbita.'),
      c.radar ? [h('div.fila', { role: 'group', 'aria-label': 'Vista del radar en el mapa' }, ...[['radar', 'Imagen'], ['radarCambio', 'Cambios'], ['', 'Ocultar']].map(([k, t]) => h('button.b' + (c.vista === k ? '.p' : ''), { type: 'button', 'aria-pressed': String(c.vista === k), onclick: () => ver(k) }, t))),
        h('h3', {}, `Cambios en la pasada del ${c.radar.fecha}`), lista(c.radar.cambios.slice(0, 12).map(z => h('li', {}, h('button.link', { type: 'button', onclick: () => ir(z.p) }, n0(z.m2) + ' m²'), h('p.nota', {}, z.m ? `A ${metros(z.m)} del borde` : 'Dentro del sitio'))), 'Nada cambió más de lo habitual en zonas de 800 m² o más.'),
        h('h3', {}, 'Superficie distinta a lo habitual'), h('p.nota', {}, 'Dentro del sitio y hasta 100 m del borde, en cada pasada.'), lista(c.radar.fechas.map((f, i) => h('li', {}, h('p', {}, `${f}: ${n0(c.radar.area[i])} m²`)))),
        h('p.nota', {}, 'Lluvia, cultivos, viento en los árboles y vehículos grandes también cambian la señal. Sirve para saber dónde mirar, no qué pasó.')] : null,
      boton(c.radar ? 'Volver a analizar el radar' : 'Analizar radar', () => analizarRadar(s, c), !c.radar)),
    h('section.sec', {}, h('h2', {}, 'Landsat'), h('p.nota', {}, c.landsat ? `Escena del ${c.landsat.fecha}, con píxeles de 30 m.` : 'Última escena con pocas nubes de Landsat 8 o 9, como capa de fondo.'),
      boton(capas.landsat ? 'Quitar Landsat' : 'Mostrar Landsat', async () => { if (capas.landsat) { capas.landsat.remove(); delete capas.landsat; return; } c.landsat ??= await S2.landsat(bbox(s.poligono, 200)); capas.landsat = L.tileLayer(c.landsat.url, { minZoom: 7, maxNativeZoom: 13, maxZoom: 20, attribution: 'Landsat: USGS, Microsoft Planetary Computer' }).addTo(mapa); mapa.setZoom(13); }))];
  },
  'Cerca': () => {
    const cont = h('div'), total = catalogo?.reduce((a, s) => a + s.l.length, 0);
    const clave = (s, l) => s.u + '|' + l[0];
    const mostrar = () => {
      const f = filtro.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/\s+/).filter(Boolean), r = [];
      for (const s of catalogo || []) for (const l of s.l) { const k = clave(s, l), on = !!capas[k]; if (on || f.every(p => s.b[l[0]].includes(p))) r.push([on ? 0 : s.o === 'IDE de Chile' ? 1 : 2, s, l, k, on]); }
      r.sort((a, b) => a[0] - b[0]);
      cont.replaceChildren(h('p.nota', {}, `${n0(r.length)} de ${n0(total)} capas`), lista(r.slice(0, 60).map(([, s, l, k, on]) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: e => alternar(s, l, k, e.target) }), h('span', {}, l[1], h('small', {}, `${s.t}, ${s.o}`))))), 'Ninguna capa coincide. Prueba con otra palabra.'));
    };
    if (catalogo) mostrar();
    return [...panelCerca(), h('details.sec', { open: verCatalogo, ontoggle: e => { verCatalogo = e.target.open; if (verCatalogo) cargarCatalogo(); } }, h('summary', {}, 'Agregar otra capa oficial'), h('p.nota', {}, 'Busca en el catálogo de geoportal.cl y de MOP, CIREN, MMA y SMA. Con una capa encendida, haz clic en el mapa para leer sus datos.'),
      catalogo ? [h('label', {}, 'Buscar capa', h('input', { type: 'search', value: filtro, placeholder: 'carabineros, tsunami, relaves…', oninput: e => { filtro = e.target.value; mostrar(); } })), cont] : h('p', {}, 'Cargando catálogo…')),
    ];
  },
  'Rondas': () => [h('section.sec', {}, h('h2', {}, 'Aplicación para guardias'), h('p.nota', {}, 'Envía este enlace al celular del guardia. Ahí llena sus reportes y registra la ronda, y puede instalarla como aplicación. Mientras esta página siga abierta, recibes todo; si está cerrada, el celular lo guarda y lo envía cuando ambos estén abiertos.'),
    h('div.fila', {}, h('button.b.p', { type: 'button', onclick: compartir }, 'Copiar enlace'), h('a.b', { href: enlaceMovil(), target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, 'Abrir aquí'),
      h('button.b.x', { type: 'button', onclick: () => { if (confirm('El enlace anterior dejará de funcionar y los celulares conectados se desconectan. ¿Seguir?')) { E.sala = uid(20); salvar(); conectar(); pintar(); } } }, 'Cambiar enlace')),
    h('p.nota', {}, 'Quien tenga el enlace puede enviar registros. Compártelo solo con el turno y cámbialo si se filtra.')),
  h('section.sec', {}, lista([...E.rondas].sort((a, b) => b.inicio - a.inicio).map(r => { const v = vivos.get(r.id), f = faltas(r).length, nov = r.eventos.filter(esNovedad).length, ult = r.traza.at(-1);
    return h('li', {}, h('h3', {}, h('button.link', { type: 'button', onclick: () => verRonda(r) }, r.guardia || 'Sin nombre'), r.directo ? h('span.nota', {}, 'Reporte') : r.fin ? h('span.nota', {}, 'Terminada') : v ? h('span.nivel.enVivo', {}, 'En ronda') : h('span.nivel.medio', {}, 'Sin conexión')),
      h('p.nota', {}, `${hora(r.inicio)}, ${r.sitio || 'sin sitio'}${r.ficticia ? '. Registro ficticio' : r.simulada ? '. Recorrido simulado' : ''}`), h('p.nota', {}, `${r.eventos.length} registros, ${nov} novedades o incidencias${f ? `, ${f} ítem sin cumplir` : ''}${!r.fin && ult ? `. Última posición ${hora(ult[3])}` : ''}`)); }), 'Todavía no hay rondas.'))],
  'Video': () => [h('section.sec', {}, h('h2', {}, 'Video en vivo'), h('p.nota', {}, 'El muro reúne lo que transmiten los equipos en terreno, las cámaras del sitio con señal y una muestra de cámaras públicas.'),
    sitio().camaras.some(c => !c.url) ? h('p.nota', {}, `${sitio().camaras.filter(c => !c.url).length} cámara(s) de este sitio están en el plano sin señal. Conéctalas en Cámaras.`) : null,
    h('div.lista', {}, h('label', {}, h('input', { type: 'checkbox', checked: E.publicas, onchange: e => { E.publicas = e.target.checked; salvar(); muro(); } }), h('span', {}, 'Cámaras públicas del mundo', h('small', {}, 'Las publican organismos oficiales y se actualizan cada pocos minutos. No son cámaras de clientes.')))),
    h('h3', {}, 'Transmitir un dron'), h('ol.lista', {}, h('li', {}, h('p', {}, 'Abre el enlace de ronda en el equipo que muestra la imagen del dron.')), h('li', {}, h('p', {}, 'Elige Transmitir video: usa la cámara, una capturadora HDMI o la pantalla del computador.')), h('li', {}, h('p', {}, 'La imagen aparece en este muro.'))),
    h('div.fila', {}, h('button.b.p', { type: 'button', onclick: compartir }, 'Copiar enlace')),
    h('p.nota', {}, 'Si el control del dron transmite por RTMP (como DJI Fly), envíalo a un servidor MediaMTX y pega la dirección HLS en una cámara.'))],
};
const lista = (li, vacio) => li.length ? h('ul.lista', {}, ...li) : h('p.nota', {}, vacio);
const boton = (t, f, p) => h('button.b' + (p ? '.p' : ''), { type: 'button', style: 'justify-self:start', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Trabajando…'; try { await f(); } catch (x) { aviso('No se pudo completar: ' + (x?.message || x)); } dibujar(); pintar(); } }, t);

function pintar() {
  const p = $('#panel'), y = p.scrollTop;
  $('#tabs').replaceChildren(...Object.keys(SEC).map(k => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => abrir(k) }, k)));
  p.replaceChildren(...SEC[tab]().flat().filter(Boolean)); p.scrollTop = y; p.setAttribute('aria-label', tab);
}
async function abrir(k) {
  const otra = k !== tab; tab = k; pintar(); if (otra) $('#panel').scrollTop = 0; if (otra && k === 'Cerca' && cercaHoy && !lugar) mapa.fitBounds(L.latLng(cercaHoy.c).toBounds(cercaHoy.radio * 2), { animate: false });
  $('#muro').hidden = k !== 'Video'; muro(); dibujar();
}
let verCatalogo = false;
async function cargarCatalogo() {
  if (!catalogo) try {
    const d = await (await fetch('datos/capas-ide.json')).json(), norm = t => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    d.forEach(s => { s.b = Object.fromEntries(s.l.map(l => [l[0], norm(`${l[1]} ${s.t} ${s.o}`)])); }); catalogo = d; if (tab === 'Cerca') pintar();
  } catch { aviso('No se pudo cargar el catálogo de capas.'); }
}

// ---------- qué hay cerca ----------
const cercaYa = new Map(); let cercaHoy = null, cercaTurno = 0;
const kmTxt = m => m < 1000 ? `${n0(m)} m` : `${n0(m / 1000, 1)} km`;
async function verCerca(encuadrar) {
  const s = sitio(), c = (lugar?.p || (s && G.centro(s.poligono)))?.map(v => +v.toFixed(4)), turno = ++cercaTurno; if (!c) { cercaHoy = null; return dibujarCerca(); }
  const k = [...c, E.radioCerca].join(), pinta = r => { if (turno !== cercaTurno) return; cercaHoy = r; dibujarCerca(); if (tab === 'Cerca') pintar(); };
  if (encuadrar) mapa.fitBounds(L.latLng(c).toBounds(E.radioCerca * 2), { animate: false }); // con animación, Leaflet ignora el cambio si otra está en curso
  if (cercaYa.has(k)) return pinta(cercaYa.get(k));
  pinta({ c, radio: E.radioCerca, items: [], fallas: [], parcial: [], listo: false, vacio: true });
  const r = await cerca(c, E.radioCerca, cargarEdificios(), pinta); if (!r.fallas.length) cercaYa.set(k, r); pinta(r);
}
function fijarLugar(p, nombre) { lugar = p && { p, nombre }; mapa.closePopup(); if (tab !== 'Cerca') abrir('Cerca'); verCerca(true); }
const globo = i => h('div', {}, h('h3', {}, i.nombre), h('p.nota', {}, `${i.clase}, a ${kmTxt(i.m)}`), h('p.nota', {}, 'Fuente: ' + i.fuente));
function dibujarCerca() {
  g.cerca.clearLayers(); const r = cercaHoy; if (!r) return;
  L.circle(r.c, { radius: r.radio, color: '#fff', weight: 1, dashArray: '6 6', fill: false, interactive: false }).addTo(g.cerca);
  if (lugar) L.marker(lugar.p, { icon: icono('pin'), interactive: false }).addTo(g.cerca);
  // primero áreas y líneas, para que los puntos queden encima
  for (const i of [...r.items].sort((a, b) => !a.partes - !b.partes || !a.area - !b.area)) {
    if (E.cercaOff.includes(i.grupo)) continue; const color = GRUPOS[i.grupo][1], op = { bubblingMouseEvents: false };
    const x = !i.partes ? L.circleMarker(i.p, { ...op, radius: 7, color: '#161515', weight: 2, fillColor: color, fillOpacity: 1 }) : i.area ? L.polygon(i.partes, { ...op, color, weight: 2, fillOpacity: .15 }) : L.polyline(i.partes, { ...op, color, weight: 4 });
    x.bindTooltip(() => `${i.nombre}`.replace(/[<>&]/g, '')).bindPopup(() => globo(i)).addTo(g.cerca);
  }
}
function panelCerca() {
  const s = sitio(), r = cercaHoy, donde = h('input', { placeholder: 'Dirección, ciudad o coordenadas', 'aria-label': 'Lugar de interés' });
  return [h('section.sec', {}, h('h2', {}, 'Qué hay cerca'), h('p.nota', {}, `Lugar: ${lugar ? lugar.nombre : s ? s.nombre : 'ninguno'}.`),
    h('form.fila', { onsubmit: async e => { e.preventDefault(); const t = donde.value.trim(); if (!t) return; try { const p = await ubicar(t); p ? fijarLugar(p, t) : aviso('No encontré ese lugar en Chile. Prueba con coordenadas.'); } catch { aviso('El buscador no respondió. Prueba con coordenadas.'); } } }, donde, h('button.b', {}, 'Buscar')),
    h('div.fila', {}, h('button.b', { type: 'button', onclick: () => fijar({ click: p => { fijar(null); fijarLugar(p, coord(p)); } }, 'Marca el lugar de interés en el mapa.') }, 'Marcar en el mapa'), lugar && s ? h('button.b', { type: 'button', onclick: () => fijarLugar(null) }, 'Volver al sitio') : null, r ? h('button.b', { type: 'button', onclick: () => mapa.fitBounds(L.latLng(r.c).toBounds(r.radio * 2)) }, 'Ver todo el radio') : null),
    h('label', {}, 'Radio', h('select', { onchange: e => { E.radioCerca = +e.target.value; salvar(); verCerca(true); } }, ...[1000, 3000, 5000, 10000].map(m => h('option', { value: m, selected: m === E.radioCerca }, kmTxt(m))))),
    r && !r.listo ? h('p', { role: 'status' }, r.vacio ? 'Consultando los servicios públicos…' : 'Falta la respuesta de OpenStreetMap…') : null),
  r && !r.vacio ? h('section.sec', {}, h('h3', {}, 'Lectura'), lista(lectura(r).filter(x => r.listo || !x.texto.startsWith('Bomberos')).map(x => h('li' + (x.alerta ? '.alerta' : ''), {}, x.p ? h('button.link', { type: 'button', onclick: () => ir(x.p) }, x.texto) : h('p', {}, x.texto))), ''),
    h('h3', {}, 'En el mapa'), lista(Object.entries(GRUPOS).map(([k, [nombre, color]]) => {
      const it = r.items.filter(i => i.grupo === k);
      return h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: !E.cercaOff.includes(k), onchange: e => { E.cercaOff = e.target.checked ? E.cercaOff.filter(x => x !== k) : [...E.cercaOff, k]; salvar(); dibujarCerca(); } }), h('span', {}, h('i.punto', { style: 'background:' + color }), `${nombre}: ${n0(it.length)}`, it[0] ? h('small', {}, `${it[0].nombre}, a ${kmTxt(it[0].m)}`) : null)),
        it.length ? h('details', {}, h('summary', {}, 'Ver lista'), ...it.slice(0, 40).map(i => h('button.link', { type: 'button', onclick: () => ir(i.p) }, i.nombre, h('small', {}, `${i.clase}, a ${kmTxt(i.m)}`))), it.length > 40 ? h('p.nota', {}, `Se muestran los 40 más cercanos de ${n0(it.length)}.`) : null) : null);
    }), ''),
    r.parcial.length ? h('p.nota', {}, `Lista incompleta por tamaño: ${[...new Set(r.parcial)].join(', ')}. Usa un radio menor.`) : null,
    r.fallas.length ? [h('p.nota', {}, `No respondió: ${[...new Set(r.fallas.map(f => f.nombre))].join(', ')}.`), h('button.b', { type: 'button', onclick: () => verCerca() }, 'Reintentar')] : null,
    h('p.nota', {}, 'Distancias en línea recta. Son registros oficiales de distintos años (Carabineros 2014, energía 2016, educación 2021), así que confirma los datos antes de un operativo. Casi todas las fuentes cubren solo Chile.')) : null];
}

// ---------- capas públicas ----------
const Arc = L.TileLayer.extend({ getTileUrl(c) { const b = this._tileCoordsToBounds(c), a = L.CRS.EPSG3857.project(b.getSouthWest()), z = L.CRS.EPSG3857.project(b.getNorthEast()); return `${this._url}/export?bbox=${a.x},${a.y},${z.x},${z.y}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image&layers=show:${this.options.capa}`; } });
function alternar(s, [id, nombre], k, chk) {
  if (capas[k]) { capas[k].remove(); mapa.off('moveend', capas[k].mover); delete capas[k]; return; }
  let c, avisado = false; const falla = () => { if (!avisado) { avisado = true; aviso(`"${nombre}" no respondió. El servidor del organismo puede estar caído.`); } };
  if (s.k === 'fs') {
    c = L.geoJSON(null, { style: { color: '#E9B44C', weight: 2, fillOpacity: .15 }, pointToLayer: (_, p) => L.circleMarker(p, { radius: 6, color: '#161515', weight: 2, fillColor: '#E9B44C', fillOpacity: 1 }), onEachFeature: (f, l) => l.bindPopup(() => ficha(nombre, f.properties)) });
    c.mover = async () => { const b = mapa.getBounds(); try { const r = await (await fetch(`${s.u}/${id}/query?${new URLSearchParams({ f: 'geojson', where: '1=1', outFields: '*', outSR: 4326, inSR: 4326, geometry: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(), geometryType: 'esriGeometryEnvelope', resultRecordCount: 1000 })}`)).json(); if (!r.features) throw 0; if (capas[k] !== c) return; c.clearLayers(); c.addData(r); if (r.features.length >= 1000) aviso(`"${nombre}" tiene más de 1.000 elementos aquí. Acerca el mapa para verlos todos.`); } catch { falla(); } };
    mapa.on('moveend', c.mover); capas[k] = c; c.mover();
  } else {
    c = s.k === 'map' ? new Arc(s.u, { capa: id, maxZoom: 20, opacity: .8, attribution: s.o }) : L.tileLayer.wms(s.u, { layers: id, format: 'image/png', transparent: true, maxZoom: 20, opacity: .8, attribution: s.o });
    c.on('tileerror', falla); c.info = { s, id, nombre }; capas[k] = c;
  }
  c.addTo(mapa);
}
const ficha = (t, p) => h('div', {}, h('h3', {}, t), ...Object.entries(p || {}).filter(([k, v]) => v !== null && v !== '' && v !== ' ' && !/^(objectid|shape|gml_id|globalid)/i.test(k)).slice(0, 30).map(([k, v]) => h('p.nota', {}, `${k}: ${v}`)));
async function identificar(p) {
  const b = mapa.getBounds(), t = mapa.getSize(), q = mapa.latLngToContainerPoint(p), ext = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const pop = L.popup({ maxWidth: 320 }).setLatLng(p), aqui = () => h('button.b', { type: 'button', onclick: () => fijarLugar(p, coord(p)) }, 'Ver qué hay cerca de aquí'); pop.setContent(aqui()).openOn(mapa);
  const r = (await Promise.all(Object.values(capas).filter(c => c.info).map(async ({ info: { s, id, nombre } }) => {
    try {
      if (s.k === 'map') { const d = await (await fetch(`${s.u}/identify?${new URLSearchParams({ f: 'json', geometry: `${p[1]},${p[0]}`, geometryType: 'esriGeometryPoint', sr: 4326, layers: 'all:' + id, tolerance: 6, mapExtent: ext.join(), imageDisplay: `${t.x},${t.y},96`, returnGeometry: false })}`)).json(); return d.results?.slice(0, 2).map(x => ficha(nombre, x.attributes)) || []; }
      const d = await (await fetch(`${s.u}?${new URLSearchParams({ service: 'WMS', version: '1.1.1', request: 'GetFeatureInfo', layers: id, query_layers: id, srs: 'EPSG:4326', bbox: ext.join(), width: t.x, height: t.y, x: Math.round(q.x), y: Math.round(q.y), info_format: 'application/json', feature_count: 2, buffer: 6 })}`)).json(); return d.features.map(f => ficha(nombre, f.properties));
    } catch { return [h('p.nota', {}, `"${nombre}" no entregó sus datos.`)]; }
  }))).flat();
  if (r.length) pop.setContent(h('div', {}, aqui(), ...r));
}

// ---------- satélite ----------
async function buscarEscenas(s, c) {
  const hoy = new Date(), iso = d => d.toISOString().slice(0, 10), atras = n => iso(new Date(hoy - n * 864e5)), b = bbox(s.poligono, 1000);
  // dos ventanas: los últimos 90 días y la misma época del año anterior, para no confundir estación con cambio
  const [a, v] = await Promise.all([S2.escenas(b, atras(90), iso(hoy)), S2.escenas(b, atras(425), atras(335))]);
  if (!a.length) throw new Error('no hay imágenes con pocas nubes en los últimos 90 días');
  c.escenas = [...a, ...v]; c.ea = a[0].id;
  const meta = new Date(a[0].fecha) - 365 * 864e5; c.eb = v.reduce((m, e) => !m || Math.abs(new Date(e.fecha) - meta) < Math.abs(new Date(m.fecha) - meta) ? e : m, null)?.id || '';
}
async function cargarGeoTIFF() { if (!window.GeoTIFF) await new Promise((ok, mal) => document.head.append(h('script', { src: 'lib/geotiff.js', onload: ok, onerror: () => mal(new Error('falta el lector de imágenes')) }))); }
async function analizarSat(s, c) {
  await cargarGeoTIFF(); const gr = S2.grilla(bbox(s.poligono, 1000)), ea = c.escenas.find(e => e.id === c.ea), eb = c.escenas.find(e => e.id === c.eb && e.id !== c.ea);
  if (gr.w * gr.h > 1.5e6) throw new Error('el sitio es muy grande para analizarlo en el navegador (máximo cerca de 12 por 12 km)');
  const [a, b] = await Promise.all([S2.bandas(ea, gr), eb ? S2.bandas(eb, gr) : null]);
  const r = S2.analizar(gr, a, b, c.pl, c.pol), lienzos = { color: S2.colorReal(gr, a), ndvi: S2.colorNdvi(gr, a) };
  if (b) lienzos.cambio = S2.pintar(gr, k => r.marca[k] ? [240, 104, 76, 230] : [0, 0, 0, 70]);
  const conBorde = l => { const e = Math.max(1, Math.round(900 / l.width)), k = h('canvas'); k.width = l.width * e; k.height = l.height * e; const x = k.getContext('2d'); x.imageSmoothingEnabled = false; x.fillRect(0, 0, k.width, k.height); x.drawImage(l, 0, 0, k.width, k.height); const [o, su, es, no] = gr.bbox; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); s.poligono.forEach(([la, ln]) => x.lineTo((ln - o) / (es - o) * k.width, (no - la) / (no - su) * k.height)); x.closePath(); x.stroke(); return k.toDataURL('image/png').split(',')[1]; };
  c.sat = { ...r, fecha: ea.fecha, antes: eb?.fecha, lienzos, bbox: gr.bbox, png: [{ titulo: `Sentinel-2 color real del ${ea.fecha}. Borde blanco: el sitio. La ventana incluye 1 km alrededor.`, data: conBorde(lienzos.color) }, ...(b ? [{ titulo: `Zonas que cambiaron entre ${eb.fecha} y ${ea.fecha}, en rojo.`, data: conBorde(lienzos.cambio) }] : [])] };
  c.vista = 'color'; if (s.id === E.activo) { mostrarSat(); mapa.fitBounds([[gr.bbox[1], gr.bbox[0]], [gr.bbox[3], gr.bbox[2]]]); }
}
async function analizarRadar(s, c) {
  await cargarGeoTIFF(); const b = bbox(s.poligono, 1000), gr = S2.grilla(b);
  if (gr.w * gr.h > 1.5e6) throw new Error('el sitio es muy grande para analizarlo en el navegador (máximo cerca de 12 por 12 km)');
  const ps = await S2.pasadasRadar(b), series = await S2.leerRadar(ps, gr), r = S2.analizarRadar(gr, series, c.pl, c.pol);
  c.radar = { ...r, fecha: ps[0].fecha, fechas: ps.map(p => p.fecha), bbox: gr.bbox, lienzos: { radar: S2.colorRadar(gr, series[0]), radarCambio: S2.pintar(gr, k => r.marca[k] ? [240, 104, 76, 230] : [0, 0, 0, 70]) } };
  c.vista = 'radar'; if (s.id === E.activo) { calcular(); mostrarSat(); mapa.fitBounds([[gr.bbox[1], gr.bbox[0]], [gr.bbox[3], gr.bbox[2]]]); }
}
function mostrarSat() { g.sat.clearLayers(); const c = C(), d = [c.sat, c.radar].find(x => x?.lienzos[c.vista]), l = d?.lienzos[c.vista]; if (l) L.imageOverlay(l.toDataURL(), [[d.bbox[1], d.bbox[0]], [d.bbox[3], d.bbox[2]]], { className: 'pixel', attribution: 'Contiene datos Copernicus Sentinel modificados' }).addTo(g.sat); }
function datosIA() {
  const s = sitio(), { cob, ctx, sat, hallazgos: f } = C();
  return { sitio: s.nombre, superficie_m2: Math.round(cob.m2), perimetro_m: Math.round(cob.perimetro), terreno_visible_pct: Math.round(cob.pct), perimetro_visible_pct: Math.round(cob.pctBorde), camaras: s.camaras.map(c => ({ nombre: c.nombre, tipo: c.tipo, angulo: c.fov, direccion: c.az, alcance_m: Math.round(G.alcanceUtil(c)) })), entorno: ctx || 'no analizado', cerca: !lugar && cercaHoy?.listo ? { radio_m: cercaHoy.radio, lectura: lectura(cercaHoy).map(x => x.texto) } : 'no consultado', satelite: { fecha: sat.fecha, comparado_con: sat.antes, sitio_pct: sat.sitio, franja_30m_pct: sat.borde, cambios: sat.cambios.slice(0, 10).map(c => ({ m2: c.m2, metros_al_borde: c.m })) }, reglas_activadas: f.map(x => `${x.nivel}: ${x.titulo}`) };
}

// ---------- rondas y red ----------
const enlaceMovil = () => new URL('ronda.html#sala=' + E.sala, location.href).href;
async function compartir() { try { await navigator.clipboard.writeText(enlaceMovil()); aviso('Enlace copiado. Envíalo al celular del guardia.'); } catch { prompt('Copia este enlace:', enlaceMovil()); } }
function verRonda(r) {
  g.ronda.clearLayers(); const tr = r.traza.map(p => [p[0], p[1]]);
  if (tr.length) L.polyline(tr, { color: '#7CC79B', weight: 4 }).addTo(g.ronda);
  const ver = [...tr, ...r.eventos.filter(e => e.p).map(e => [e.p[0], e.p[1]])]; if (ver.length) mapa.fitBounds(ver, { padding: [60, 60], maxZoom: 18 });
  r.eventos.filter(e => e.p).forEach(e => L.circleMarker([e.p[0], e.p[1]], { radius: 8, color: '#161515', weight: 2, fillColor: e.tipo === 'Incidencia' ? '#F0684C' : e.tipo === 'Novedad' ? '#E9B44C' : '#D5D4D0', fillOpacity: 1 }).bindPopup(h('div', {}, h('h3', {}, e.tipo), h('p', {}, e.texto), h('p.nota', {}, hora(e.t)))).addTo(g.ronda));
  let m = 0; for (let i = 1; i < tr.length; i++) m += G.distancia(tr[i - 1], tr[i]);
  const chk = (t, l) => h('section.sec', {}, h('h3', {}, t), h('ul.lista', {}, ...l.map(c => h('li', {}, h('h3', {}, c.n, h('span.nivel' + (c.ok ? '' : '.medio'), {}, c.ok ? 'Cumple' : 'No cumple')), c.obs ? h('p.nota', {}, c.obs) : null))));
  dialogo(r.directo ? 'Reporte de guardia' : 'Informe de ronda', h('section.sec', {}, h('dl.cifras', {}, ...[['Guardia', r.guardia], ['Sitio', r.sitio], ['Turno', r.turno], ...(r.directo ? [['Enviado', hora(r.inicio)]] : [['Inicio', hora(r.inicio)], ['Término', r.fin ? hora(r.fin) : 'En curso'], ['Recorrido', `${metros(m)}${r.fin ? ' en ' + duracion(r.fin - r.inicio) : ''}`]]), ...(r.fin ? [['Novedades o incidencias', String(r.eventos.filter(esNovedad).length || 'No hubo')]] : []), ...(r.cierre ? [['¿Hizo la ronda?', HECHA[r.cierre.hecha] + (r.cierre.motivo ? `. ${r.cierre.motivo}` : '')]] : [])].map(([t, v]) => h('div.t', {}, h('dt', {}, t), h('dd', {}, v || 'Sin dato')))),
    r.ficticia || r.simulada ? h('p.nota.media', {}, r.ficticia ? 'Registro ficticio de demostración.' : 'La ubicación de esta ronda es simulada, no viene del GPS.') : null,
    h('div.fila', {}, h('button.b.p', { type: 'button', onclick: () => print() }, 'Imprimir o guardar PDF'), h('button.b', { type: 'button', onclick: () => $('#dlg').close() }, 'Ver en el mapa'), h('button.b.x', { type: 'button', onclick: () => { if (confirm('¿Borrar este registro del centro de mando? No se puede deshacer.')) { E.rondas = E.rondas.filter(x => x.id !== r.id); g.ronda.clearLayers(); $('#dlg').close(); salvar(); pintar(); } } }, 'Borrar'))),
  h('section.sec', {}, h('h3', {}, 'Bitácora'), lista([...r.eventos].sort((a, b) => a.t - b.t).map(e => h('li', {}, h('h3', {}, e.tipo, e.gravedad ? h('span.nivel.' + e.gravedad, {}, 'Gravedad ' + e.gravedad) : null), h('p', {}, e.texto), h('p.nota.num', {}, `${hora(e.t)}, ${coord(e.p)}${e.manual ? ', marcado en el mapa' : e.p?.[2] ? `, precisión ${n0(e.p[2])} m` : ''}`))), 'Sin registros.')),
  r.cierre ? h('section.sec', {}, h('h3', {}, 'Tareas realizadas'), lista([...r.cierre.tareas.filter(t => t.ok).map(t => t.n), r.cierre.otra].filter(Boolean).map(t => h('li', {}, t)), 'No marcó ninguna.')) : null,
  ...(r.directo ? [] : [chk('Elementos de protección', r.epp), chk('Bitácora y entrega de turno', r.bitacora)]), r.dron ? chk(`Dron: ${r.dron.equipo || 'sin nombre'}, batería ${r.dron.bateria === null ? 'sin dato' : r.dron.bateria + ' %'}`, r.dron.lista) : h('section.sec', {}, h('p', {}, 'Sin dron.')));
}
// ---------- avisos ----------
function editarAviso(a = null) {
  const s = sitio(), desde = a ? [] : origenes(s, E.rondas, C().hallazgos || []), b = { ...(a || { t: Date.now(), p: null, confianza: 'baja' }) };
  const campo = (k, t, max, o = {}) => { const i = h(max > 200 ? 'textarea' : 'input', { maxLength: max, rows: 2, ...o }); i.value = b[k] || ''; return [k, i, h('label', {}, t, i)]; };
  const cs = [campo('titulo', 'Título', 160, { required: true }), campo('que', 'Qué pasó', 2000, { required: true }), campo('evidencia', 'Evidencia y fuentes', 2000), campo('falta', 'Qué no se sabe', 1000), campo('accion', 'Acción sugerida', 1000), campo('redacta', 'Redacta', 80, { required: true })];
  const conf = h('select', {}, ...Object.entries(CONFIANZA).map(([k, v]) => h('option', { value: k }, v))); conf.value = b.confianza;
  const donde = h('p.nota', {}), pon = () => { donde.textContent = `${hora(b.t)}, ${coord(b.p)}`; }; pon();
  dialogo(a ? 'Editar aviso' : 'Nuevo aviso', h('form.sec', { onsubmit: ev => {
    ev.preventDefault(); const n = limpiarAviso({ ...b, id: a?.id || uid(), sitio: s.id, confianza: conf.value, aprueba: null, ...Object.fromEntries(cs.map(([k, i]) => [k, i.value])) });
    if (!n) return aviso('El título no puede quedar vacío.');
    if (a) E.avisos[E.avisos.findIndex(x => x.id === a.id)] = n; else E.avisos.push(n); salvar(); pintar(); verAviso(n);
  } }, desde.length ? h('label', {}, 'Partir de', h('select', { onchange: e => { const o = desde[e.target.value]; if (!o) return; Object.assign(b, { t: o.t, p: o.p, ficticio: o.ficticio }); cs.forEach(([k, i]) => { if (k !== 'redacta') i.value = o[k] || ''; }); conf.value = o.confianza; pon(); } }, h('option', { value: '' }, 'En blanco'), ...desde.map((o, i) => h('option', { value: String(i) }, o.titulo)))) : null,
    donde, ...cs.slice(0, 3).map(c => c[2]), h('label', {}, 'Confianza', conf), ...cs.slice(3).map(c => c[2]), h('div.fila', {}, h('button.b.p', {}, 'Guardar borrador'))));
}
const fichaAviso = a => [h('p', {}, a.que), h('dl.cifras', {}, ...[['Cuándo', hora(a.t)], ['Dónde', coord(a.p)], ['Confianza', CONFIANZA[a.confianza]], ['Evidencia', a.evidencia], ['Qué no se sabe', a.falta], ['Acción sugerida', a.accion], ['Redacta', a.redacta], ['Aprueba', a.aprueba ? `${a.aprueba.nombre}, ${hora(a.aprueba.t)}` : 'Pendiente']].map(([t, v]) => h('div.t', {}, h('dt', {}, t), h('dd', {}, v || 'Sin dato')))), a.ficticio ? h('p.nota.media', {}, 'Aviso ficticio de demostración.') : null];
function verAviso(a) {
  const quien = h('input', { maxLength: 80 });
  dialogo(a.titulo, h('section.sec', {}, ...fichaAviso(a), h('div.fila', {}, a.aprueba ? h('button.b.p', { type: 'button', onclick: () => print() }, 'Imprimir o guardar PDF') : h('button.b', { type: 'button', onclick: () => editarAviso(a) }, 'Editar'),
    a.p ? h('button.b', { type: 'button', onclick: () => { $('#dlg').close(); ir(a.p); } }, 'Ver en el mapa') : null, h('button.b.x', { type: 'button', onclick: () => { if (confirm('¿Borrar este aviso? No se puede deshacer.')) { E.avisos = E.avisos.filter(x => x.id !== a.id); $('#dlg').close(); salvar(); pintar(); } } }, 'Borrar'))),
  a.aprueba ? null : h('form.sec', { onsubmit: ev => { ev.preventDefault(); const m = problemaAprobar(a, quien.value); if (m) return aviso(m); a.aprueba = { nombre: quien.value.trim(), t: Date.now() }; salvar(); pintar(); verAviso(a); } },
    h('label', {}, 'Quién aprueba', quien), h('p.nota', {}, 'Un aviso aprobado ya no se edita. El nombre es una declaración: este MVP no comprueba la identidad.'), h('div.fila', {}, h('button.b.p', {}, 'Aprobar'))));
}
function verSemana() {
  const s = sitio(), r = semana(s, E.avisos, E.rondas), f = C().hallazgos || [], d = t => new Date(t).toLocaleDateString('es-CL');
  dialogo('Informe semanal', h('section.sec', {}, h('p', {}, `${s.nombre}, del ${d(r.desde)} al ${d(r.hasta)}`), r.ficticio ? h('p.nota.media', {}, 'Incluye registros ficticios o simulados.') : null,
    h('dl.cifras', {}, ...[['Avisos aprobados', r.aprobados.length], ['Rondas terminadas', `${r.terminadas} de ${r.rondas}`], ['Reportes directos', r.directos], ['Usaron dron', r.conDron], ['Novedades o incidencias', r.novedades], ['Ítems sin cumplir', r.faltas], ['Perímetro visible', n0(C().cob.pctBorde) + ' %']].map(([t, v]) => h('div', {}, h('dt', {}, t), h('dd', {}, String(v))))),
    r.borradores ? h('p.nota', {}, `${r.borradores} aviso(s) en borrador quedan fuera de este informe.`) : null, h('div.fila', {}, h('button.b.p', { type: 'button', onclick: () => print() }, 'Imprimir o guardar PDF'))),
  ...(r.aprobados.length ? r.aprobados.map(a => h('section.sec', {}, h('h3', {}, a.titulo), ...fichaAviso(a))) : [h('p.nota', {}, 'No hubo avisos aprobados esta semana.')]),
  h('section.sec', {}, h('h3', {}, 'Posibles fallas vigentes'), lista(f.filter(x => x.nivel !== 'bajo').map(x => h('li', {}, h('p', {}, x.titulo), h('p.nota', {}, x.detalle))), 'Ninguna de nivel alto o medio.')));
}
function marcarVivos() {
  g.vivo.clearLayers();
  for (const [id, v] of vivos) { const r = E.rondas.find(x => x.id === id), p = r?.traza.at(-1); if (!p || r.fin) continue; const vieja = Date.now() - v.t > 60000;
    L.polyline(r.traza.slice(-500).map(q => [q[0], q[1]]), { color: '#7CC79B', weight: 3, dashArray: '4 6', interactive: false }).addTo(g.vivo);
    if (p[2] > 5) L.circle([p[0], p[1]], { radius: p[2], color: '#7CC79B', weight: 1, fillOpacity: .08, interactive: false }).addTo(g.vivo);
    L.marker([p[0], p[1]], { icon: icono('gente' + (vieja ? ' vieja' : '')), title: r.guardia, alt: 'Guardia ' + r.guardia }).bindTooltip(`${r.guardia}${r.simulada ? ' (simulado)' : ''}${vieja ? ', sin señal hace ' + duracion(Date.now() - v.t) : ''}`, { permanent: true, direction: 'top', offset: [0, -12] }).on('click', () => verRonda(r)).addTo(g.vivo); }
}
let conexiones = new Set(), cerrar = null, porSalvar;
const difundirSitio = (c = null) => { const s = sitio(); if (s) for (const x of c ? [c] : conexiones) if (x.open) x.send({ t: 'sitio', nombre: s.nombre, poligono: s.poligono }); };
function recibir(d, c) {
  if (d?.t === 'ronda') {
    const r = limpiarRonda(d.ronda); if (!r) return; const i = E.rondas.findIndex(x => x.id === r.id), antes = E.rondas[i];
    if (i < 0) E.rondas.push(r); else E.rondas[i] = r;
    if (r.fin) vivos.delete(r.id); else vivos.set(r.id, { t: Date.now(), c });
    const ok = guardar(CLAVE, E); if (ok) c.send({ t: 'ok', id: r.id, n: r.eventos.length, fin: !!r.fin }); else salvar();
    const nueva = r.eventos.at(-1); if (r.eventos.length > (antes?.eventos.length || 0) && esNovedad(nueva)) aviso(`${nueva.tipo} ${nueva.gravedad} de ${r.guardia}: ${nueva.texto.slice(0, 120)}`);
  } else if (d?.t === 'pos') {
    const r = E.rondas.find(x => x.id === d.id), p = punto(d.p); if (!r || r.fin || !p) return; r.traza.push(p); vivos.set(r.id, { t: Date.now(), c });
    clearTimeout(porSalvar); porSalvar = setTimeout(salvar, 2000);
  } else return;
  marcarVivos(); if (tab === 'Rondas') pintar();
}
function conectar() {
  cerrar?.(); conexiones.clear(); vivos.clear(); const e = $('#red'), pon = (c, t) => { e.className = c; e.replaceChildren(h('span', {}, t)); };
  pon('', 'Conectando');
  cerrar = abrirCentro(E.sala, {
    estado: x => pon(x === 'listo' ? 'on' : 'mal', { listo: 'Recibiendo rondas', reconectando: 'Reconectando', duplicado: 'El centro ya está abierto en otra ventana' }[x]),
    conexion: c => { conexiones.add(c); difundirSitio(c); c.on('close', () => { conexiones.delete(c); for (const [id, v] of vivos) if (v.c === c) v.t = Math.min(v.t, Date.now() - 60001); marcarVivos(); }); }, mensaje: recibir,
    video: (k, s) => { if (s) videos.set(k, s); else videos.delete(k); muro(); if (s) aviso(`Video en vivo de ${nombreVideo(k)}.`); },
  });
}
const nombreVideo = k => String(k.metadata?.nombre || 'equipo en terreno').slice(0, 80);

// ---------- muro de video ----------
const abiertos = new Map(); // se reutilizan los cuadros para no cortar el video al repintar
async function muro() {
  const m = $('#muro'); if (m.hidden) { for (const q of abiertos.values()) q.apagar?.(); abiertos.clear(); m.replaceChildren(); return; }
  const quiero = new Map(); for (const [k, s] of videos) quiero.set(k, () => cuadroVivo(k, s)); for (const c of (sitio()?.camaras || []).filter(c => c.url)) quiero.set(c.id + c.url + c.enlace + c.nombre, () => cuadroCamara(c)); if (E.publicas) for (const c of PUBLICAS) quiero.set(c.url, () => cuadroPublica(c));
  m.querySelector(':scope>p')?.remove(); for (const [k, q] of abiertos) if (!quiero.has(k)) { q.apagar?.(); q.el.remove(); abiertos.delete(k); }
  for (const [k, f] of quiero) if (!abiertos.has(k)) { const q = f(); abiertos.set(k, q); m.append(q.el); }
  if (!quiero.size) m.replaceChildren(h('p', {}, 'Todavía no hay cámaras con señal ni transmisiones.'));
}
function cuadroVivo(k, s) { const v = h('video', { autoplay: true, muted: true, playsInline: true, controls: true }); v.srcObject = s; return { el: h('figure.video', { style: 'margin:0' }, v, h('p', {}, nombreVideo(k), h('span.enVivo', {}, 'En vivo'))), apagar: () => { v.srcObject = null; } }; }
function cuadroPublica(c) {
  const clip = c.url.endsWith('.mp4'), mal = () => { v.hidden = true; nada.hidden = false; }, bien = () => { v.hidden = false; nada.hidden = true; }, nada = h('div.nada', { hidden: true }, h('p', {}, 'Esta cámara no responde por ahora.'));
  const v = clip ? h('video', { autoplay: true, muted: true, loop: true, playsInline: true, onerror: mal, onloadeddata: bien }) : h('img', { alt: 'Imagen pública de ' + c.nombre, onerror: mal, onload: bien });
  const nueva = () => { v.src = `${c.url}?_=${Math.floor(Date.now() / 6e4)}`; }; nueva(); const t = setInterval(nueva, clip ? 3e5 : 6e4);
  return { el: h('figure.video', { style: 'margin:0' }, v, nada, h('p', {}, h('span', {}, c.nombre, h('a.fuente', { href: c.web, target: '_blank', rel: 'noopener' }, c.fuente)), h('span.nota', {}, clip ? 'Pública, clip reciente' : 'Pública, foto reciente'))), apagar: () => clearInterval(t) };
}
function cuadroCamara(c) {
  const est = h('span.nota', {}, 'Sin señal'), q = { el: null }; let v;
  if (c.enlace === 'web') { v = h('iframe', { src: c.url, title: c.nombre, allow: 'autoplay; fullscreen', sandbox: 'allow-scripts allow-same-origin', referrerpolicy: 'no-referrer' }); est.textContent = 'Página externa'; }
  else if (c.enlace === 'foto') { const nueva = () => { const u = new URL(c.url); u.searchParams.set('_', Date.now()); v.src = u.href; }; v = h('img', { alt: 'Última imagen de ' + c.nombre, onload: () => { est.textContent = 'Actualizada ' + new Date().toLocaleTimeString('es-CL'); }, onerror: () => { est.textContent = 'No responde'; } }); nueva(); const t = setInterval(nueva, 3000); q.apagar = () => clearInterval(t); }
  else {
    v = h('video', { autoplay: true, muted: true, playsInline: true, controls: true, onplaying: () => { est.textContent = 'Reproduciendo'; } }); est.textContent = 'Conectando';
    let hls, fin = false; q.apagar = () => { fin = true; hls?.destroy(); };
    (async () => {
      if (!window.Hls) await new Promise((ok, mal) => document.head.append(h('script', { src: 'lib/hls.light.min.js', onload: ok, onerror: mal })));
      if (fin) return;
      if (Hls.isSupported()) { hls = new Hls(); hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) est.textContent = 'No responde'; }); hls.loadSource(c.url); hls.attachMedia(v); } else { v.src = c.url; v.onerror = () => { est.textContent = 'No responde'; }; }
    })().catch(() => { est.textContent = 'No responde'; });
  }
  q.el = h('figure.video', { style: 'margin:0' }, v, h('p', {}, c.nombre, est)); return q;
}

// ---------- respaldo ----------
function exportar() { const u = URL.createObjectURL(new Blob([JSON.stringify({ vigia: 1, sitios: E.sitios, rondas: E.rondas, avisos: E.avisos })], { type: 'application/json' })); h('a', { href: u, download: `vigia-respaldo-${new Date().toISOString().slice(0, 10)}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
async function importar(ev) {
  try {
    const d = JSON.parse(await ev.target.files[0].text()); if (d.vigia !== 1) throw 0; let s = 0, r = 0, v = 0;
    for (const x of d.sitios || []) {
      const pol = x.poligono?.map(punto).map(p => p && [p[0], p[1]]); if (!/^[a-z0-9]{6,40}$/.test(x.id) || !(pol?.length > 2) || pol.includes(null) || E.sitios.some(y => y.id === x.id)) continue;
      const N = (v, a, b, def) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : def;
      E.sitios.push({ id: x.id, nombre: String(x.nombre).slice(0, 120), poligono: pol, camaras: (x.camaras || []).filter(c => punto(c.p)).map(c => ({ id: uid(), nombre: String(c.nombre).slice(0, 80), modelo: CAMARAS[c.modelo] ? c.modelo : 'bala4', tipo: ['fija', '360', 'ptz'].includes(c.tipo) ? c.tipo : 'fija', fov: N(c.fov, 5, 360, 84), az: N(c.az, 0, 359, 0), alcance: N(c.alcance, 5, 500, 50), px: N(c.px, 320, 40000, 1920), p: punto(c.p).slice(0, 2), enlace: ['hls', 'web', 'foto'].includes(c.enlace) ? c.enlace : 'hls', url: c.url && !problemaUrl(c.url, c.enlace) ? c.url : '' })) }); s++;
    }
    for (const x of d.rondas || []) { const y = limpiarRonda(x); if (y && !E.rondas.some(z => z.id === y.id)) { E.rondas.push(y); r++; } }
    for (const x of d.avisos || []) { const y = limpiarAviso(x); if (y && E.sitios.some(z => z.id === y.sitio) && !E.avisos.some(z => z.id === y.id)) { E.avisos.push(y); v++; } }
    salvar(); activar(E.activo); aviso(`Se agregaron ${s} sitios, ${r} rondas y ${v} avisos.`);
  } catch { aviso('Ese archivo no es un respaldo de Vigía.'); }
}

salvar(); activar(E.activo); abrir(tab); conectar(); setInterval(marcarVivos, 15000);
