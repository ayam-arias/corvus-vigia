import { abrirMovil } from './red.js';
import { EPP, DRON, BITACORA, TIPOS, TAREAS, HECHA, POL_DEMO, uid, leer, guardar, faltas, punto, esNovedad } from './datos.js';
import { $, h, aviso, hora, coord, duracion } from './ui.js';

const K = 'vigia.guardia.v1', lista = l => l.map(n => ({ n, ok: false, obs: '' }));
const A = leer(K, { rondas: [], nombre: '' });
const sala = (location.hash.match(/sala=([a-z0-9]{10,40})/) || [])[1] || A.sala;
const salvar = () => { if (!guardar(K, A)) aviso('El teléfono no tiene espacio para guardar el registro. Avisa a la central por radio.'); };
const nuevo = () => ({ epp: lista(EPP), bitacora: lista(BITACORA), dron: null, turno: 'Día', simulada: false });
if (sala !== A.sala) { A.sala = sala; salvar(); } // la aplicación instalada abre sin el código en la dirección
let vista = 'inicio', cerrando = null, b = nuevo(), sitio = A.sitio || null, enLinea = false, gps = null, vigia = null, despierto = null, sim = null, video = null, ultimoEnvio = 0;
const actual = () => A.rondas.find(r => !r.fin);

const red = sala ? abrirMovil(sala, {
  estado: v => { const e = $('#red'); e.className = v ? 'on' : 'mal'; e.replaceChildren(h('span', {}, v ? 'Con la central' : 'Sin central')); if (v) A.rondas.filter(r => !r.recibida).forEach(enviar); if (v !== enLinea) { enLinea = v; estadoEnvio(); verVideo(); } },
  mensaje: d => {
    if (d?.t === 'sitio' && typeof d.nombre === 'string') { const antes = sitio?.nombre; sitio = A.sitio = { nombre: d.nombre.slice(0, 120), poligono: (Array.isArray(d.poligono) ? d.poligono : []).slice(0, 500).map(punto).filter(Boolean).map(p => p.slice(0, 2)) }; salvar(); mapear(); if (antes !== sitio.nombre && !actual()) { const c = $('#sitio'); if (c && !c.value) c.value = sitio.nombre; } }
    if (d?.t === 'ok') { const r = A.rondas.find(x => x.id === d.id); if (r) { r.nRecibidos = d.n; if (d.fin && r.fin && d.n === r.eventos.length) r.recibida = true; salvar(); estadoEnvio(); } }
  },
}) : null;
if (!red) { $('#red').className = 'mal'; $('#red').append(h('span', {}, 'Sin enlace')); }
const enviar = r => red?.enviar({ t: 'ronda', ronda: r });
const envios = h('div');
function estadoEnvio() {
  envios.replaceChildren(...(A.rondas.length ? [h('ul.lista', {}, ...A.rondas.slice(-30).reverse().map(r => h('li', {}, h('h3', {}, r.directo ? r.eventos[0].tipo : 'Ronda', h('span.nota', {}, r.recibida ? 'Recibido por la central' : 'Por enviar')), h('p.nota', {}, `${hora(r.inicio)}, ${r.sitio}`))))] : [h('p.nota', {}, 'Todavía no envías nada desde este teléfono.')]));
  const e = $('#envio'), r = actual(); if (!e || !r) return; const p = r.eventos.length - (r.nRecibidos || 0); e.textContent = enLinea && !p ? 'La central tiene todos tus registros.' : `${p} registro(s) por enviar. Están guardados en este teléfono y se envían al recuperar la conexión.`; }

// ---------- ubicación ----------
function posicion(p) {
  const r = actual(); if (!r) return; gps = p; const u = r.traza.at(-1);
  if (u && p[3] - u[3] < 4000) return pintarGps();
  r.traza.push(p); red?.enviar({ t: 'pos', id: r.id, p });
  if (p[3] - ultimoEnvio > 20000) { ultimoEnvio = p[3]; salvar(); }
  pintarGps();
}
function seguir() {
  const r = actual(); if (!r || vigia !== null || sim) return;
  if (r.simulada) {
    const pol = Array.isArray(sitio?.poligono) && sitio.poligono.length > 2 ? sitio.poligono : POL_DEMO; let i = 0;
    const paso = () => { const k = Math.floor(i / 10) % pol.length, a = pol[k], z = pol[(k + 1) % pol.length], f = (i % 10) / 10; i++; posicion([a[0] + (z[0] - a[0]) * f, a[1] + (z[1] - a[1]) * f, 5, Date.now()]); };
    paso(); sim = setInterval(paso, 4000);
  } else if (navigator.geolocation) vigia = navigator.geolocation.watchPosition(p => posicion([p.coords.latitude, p.coords.longitude, p.coords.accuracy, Date.now()]), e => { const g = $('#gps'); if (g) g.textContent = e.code === 1 ? 'Sin permiso de ubicación. Actívalo en los ajustes del navegador para este sitio.' : 'Buscando señal GPS…'; }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  bloqueo();
}
function parar() { if (vigia !== null) navigator.geolocation.clearWatch(vigia); clearInterval(sim); vigia = sim = null; gps = null; despierto?.release().catch(() => {}); despierto = null; }
async function bloqueo() { try { despierto = await navigator.wakeLock?.request('screen'); } catch { /* el aviso en pantalla ya pide no bloquear el teléfono */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && actual()) bloqueo(); else salvar(); });
function pintarGps() { if (gps && mapa) { yo.setLatLng(gps.slice(0, 2)).addTo(mapa); if (!marca && !centrado) { centrado = true; mapa.setView(gps.slice(0, 2), 17); } } const g = $('#gps'); if (g && gps) g.textContent = `${coord(gps)}, precisión ${Math.round(gps[2])} m`; }

// ---------- punto en el mapa ----------
// Un solo mapa que se mueve entre formularios. marca: el punto elegido por la persona o pedido al GPS.
const cajaMapa = h('div.mapita', { role: 'application', 'aria-label': 'Mapa para marcar la ubicación' }), dicho = h('p.nota.num', { role: 'status' });
let mapa = null, yo, pin, borde, marca = null, centrado = false;
function mapear() {
  if (!cajaMapa.isConnected) return;
  if (!mapa) {
    mapa = L.map(cajaMapa, { attributionControl: true }).setView([-33.45, -70.66], 11); mapa.attributionControl.setPrefix('Leaflet');
    L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 18, attribution: 'Imagen: Esri, Maxar' }).addTo(mapa);
    yo = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2, fillColor: '#7CC79B', fillOpacity: 1, interactive: false }); pin = L.marker([0, 0], { icon: L.divIcon({ className: 'pin', iconSize: null }), interactive: false });
    mapa.on('click', e => marcar({ p: [e.latlng.lat, e.latlng.lng, null, Date.now()], manual: true }));
  }
  mapa.invalidateSize(); borde?.remove(); borde = null;
  if (sitio?.poligono?.length > 2) { borde = L.polygon(sitio.poligono, { color: '#fff', weight: 3, fill: false, interactive: false }).addTo(mapa); if (!marca && !centrado) { centrado = true; mapa.fitBounds(sitio.poligono, { padding: [20, 20] }); } }
  pintarGps(); marcar(marca);
}
function marcar(m) {
  marca = m; if (mapa) m ? pin.setLatLng(m.p.slice(0, 2)).addTo(mapa) : pin.remove();
  dicho.textContent = m ? `${m.manual ? 'Marcado en el mapa' : `GPS, precisión ${Math.round(m.p[2])} m`}: ${coord(m.p)}` : actual() ? 'Se usa tu GPS. Si ocurrió en otro lugar, toca ese punto en el mapa.' : 'Toca el mapa donde ocurrió o usa tu ubicación.';
}
function ubicador() {
  const pedir = h('button.b.g', { type: 'button', onclick: () => {
    if (!navigator.geolocation) return aviso('Este teléfono no entrega ubicación. Toca el punto en el mapa.');
    pedir.disabled = true; pedir.textContent = 'Buscando señal GPS…'; const fin = () => { pedir.disabled = false; pedir.textContent = 'Usar mi ubicación'; };
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { fin(); marcar({ p: [c.latitude, c.longitude, c.accuracy, Date.now()], manual: false }); mapa?.setView([c.latitude, c.longitude], 18); },
      e => { fin(); aviso(e.code === 1 ? 'Sin permiso de ubicación. Actívalo en los ajustes o toca el punto en el mapa.' : 'El GPS no responde. Toca el punto en el mapa.'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  } }, 'Usar mi ubicación');
  return h('fieldset', { style: 'display:grid;gap:10px' }, h('legend', {}, 'Ubicación'), cajaMapa, dicho, actual() ? h('button.b.g', { type: 'button', onclick: () => marcar(null) }, 'Volver a mi GPS') : pedir);
}

// ---------- pantallas ----------
const ir = v => { vista = v; marca = null; pintar(); scrollTo(0, 0); };
const volver = () => h('button.b.x', { type: 'button', style: 'justify-self:start', onclick: () => ir('inicio') }, 'Volver');
const opciones = (titulo, pares, valor, al) => { const n = uid(8); return h('fieldset', {}, h('legend', {}, titulo), h('div.ops', {}, ...pares.map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: n, required: true, checked: v === valor, onchange: () => al(v) }), t)))); };
const GRAVEDAD = [['baja', 'Baja'], ['media', 'Media'], ['alta', 'Alta']];
const turnos = o => opciones('Turno', ['Día', 'Tarde', 'Noche'].map(t => [t, t]), o.turno, v => { o.turno = v; });
const nuevoCierre = () => ({ hecha: '', motivo: '', otra: '', tareas: lista(TAREAS) });
function camposCierre(c) {
  const motivo = h('textarea', { rows: 2, maxLength: 300, value: c.motivo, oninput: e => { c.motivo = e.target.value; } }), caja = h('label', { hidden: !c.hecha || c.hecha === 'completa' }, 'Por qué no se completó', motivo);
  return [opciones('¿Hiciste la ronda?', Object.entries(HECHA), c.hecha, v => { c.hecha = v; caja.hidden = v === 'completa'; motivo.required = v !== 'completa'; }), caja,
    h('fieldset', {}, h('legend', {}, 'Qué hiciste'), h('ul.chk', {}, ...c.tareas.map(t => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: t.ok, onchange: e => { t.ok = e.target.checked; } }), t.n))))),
    h('label', {}, 'Otra tarea (opcional)', h('input', { maxLength: 300, value: c.otra, oninput: e => { c.otra = e.target.value; } }))];
}
let instalar = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; if (vista === 'inicio' && !actual()) pintar(); });
function inicio() {
  const pegar = h('input', { type: 'url', required: true, placeholder: 'https://…#sala=…' });
  return h('div', {}, sala ? null : h('form.sec', { onsubmit: e => { e.preventDefault(); const m = pegar.value.match(/sala=([a-z0-9]{10,40})/); if (!m) return aviso('Ese enlace no tiene el código de la central. Cópialo completo.'); A.sala = m[1]; salvar(); location.hash = 'sala=' + m[1]; location.reload(); } }, h('h2', {}, 'Conectar con la central'), h('p.nota', {}, 'Pega el enlace que te envió la central. Se hace una sola vez.'), h('label', {}, 'Enlace', pegar), h('button.b.p.g', {}, 'Conectar')),
    h('section.sec', {}, h('h2', {}, A.nombre ? `Hola, ${A.nombre}` : 'Qué vas a hacer'), h('button.b.p.g', { type: 'button', onclick: () => ir('ronda') }, 'Empezar ronda'), h('p.nota', {}, 'Comparte tu recorrido en vivo y registra puntos mientras caminas.'), h('button.b.g', { type: 'button', onclick: () => ir('reporte') }, 'Enviar un reporte'), h('p.nota', {}, 'Un formulario corto: novedades, ronda, dron y ubicación.')),
    h('section.sec', {}, h('h2', {}, 'Enviado desde este teléfono'), envios),
    matchMedia('(display-mode: standalone)').matches ? null : h('section.sec', {}, h('details', {}, h('summary', {}, 'Instalar en el celular'), h('p.nota', {}, 'Android: menú del navegador, Agregar a pantalla de inicio. iPhone: en Safari, Compartir, Agregar a inicio; al abrirla la primera vez, pega el enlace de la central.'), instalar ? h('button.b.g', { type: 'button', onclick: () => { instalar.prompt(); instalar = null; pintar(); } }, 'Instalar ahora') : null)));
}
function reporte() {
  const d = { tipo: '', gravedad: 'media', turno: 'Día', cierre: nuevoCierre(), dron: null };
  const nombre = h('input', { required: true, maxLength: 80, autocomplete: 'name', value: A.nombre || '' }), lugar = h('input', { id: 'sitio', required: true, maxLength: 120, value: sitio?.nombre || '' });
  const texto = h('textarea', { rows: 4, maxLength: 2000, placeholder: 'Qué pasó, a qué hora, quiénes estaban y qué hiciste' }), grav = opciones('Gravedad', GRAVEDAD, d.gravedad, v => { d.gravedad = v; }); grav.hidden = true;
  const equipo = h('input', { maxLength: 80, placeholder: 'Modelo o número interno' }), bat = h('input', { type: 'number', inputMode: 'numeric', min: '0', max: '100' }), cajaDron = h('div', { hidden: true, style: 'display:grid;gap:12px' }, h('label', {}, 'Qué dron usaste', equipo), h('label', {}, 'Batería al terminar (%, opcional)', bat));
  return h('form', { onsubmit: ev => {
    ev.preventDefault(); if (!marca && !confirm('El reporte no tiene ubicación. ¿Enviarlo igual?')) return;
    const t = Date.now(), c = d.cierre; A.nombre = nombre.value.trim(); if (c.hecha === 'completa') c.motivo = '';
    const r = { id: uid(20), directo: true, guardia: A.nombre, sitio: lugar.value.trim(), turno: d.turno, simulada: false, epp: [], bitacora: [], cierre: c, dron: d.dron ? { equipo: equipo.value.trim(), bateria: bat.value === '' ? null : +bat.value, lista: [] } : null, inicio: t, fin: t, traza: [],
      eventos: [{ t, tipo: d.tipo, gravedad: d.tipo === 'Reporte' ? '' : d.gravedad, texto: texto.value.trim() || 'Sin novedades ni incidencias.', p: marca?.p || null, manual: !!marca?.manual }] };
    A.rondas.push(r); salvar(); enviar(r); ir('inicio'); aviso(enLinea ? 'Reporte enviado a la central.' : 'Reporte guardado en este teléfono. Se enviará solo cuando haya conexión con la central.');
  } },
  h('section.sec', {}, volver(), h('h2', {}, 'Nuevo reporte'), h('label', {}, 'Nombre', nombre), h('label', {}, 'Sitio', lugar), turnos(d)),
  h('section.sec', {}, h('h2', {}, 'Qué pasó'), opciones('¿Hubo novedades o incidencias?', [['Reporte', 'Sin novedad'], ['Novedad', 'Novedad'], ['Incidencia', 'Incidencia']], '', v => { d.tipo = v; grav.hidden = v === 'Reporte'; texto.required = v !== 'Reporte'; }), h('p.nota', {}, 'Novedad: algo fuera de lo normal. Incidencia: daño, robo, intrusión o accidente.'), grav, h('label', {}, 'Detalle', texto), ubicador()),
  h('section.sec', {}, h('h2', {}, 'Ronda'), ...camposCierre(d.cierre)),
  h('section.sec', {}, h('h2', {}, 'Dron'), opciones('¿Usaste un dron?', [[false, 'No'], [true, 'Sí']], '', v => { d.dron = v; cajaDron.hidden = !v; equipo.required = v; bat.disabled = !v; }), cajaDron),
  h('section.sec', {}, h('button.b.p.g', {}, 'Enviar reporte'), h('p.nota', {}, 'Si hay una emergencia, avisa primero por radio o teléfono.')));
}
function cierre() {
  const r = actual(), sin = !r.eventos.some(esNovedad);
  return h('form', { onsubmit: ev => {
    ev.preventDefault(); const t = Date.now(); if (cerrando.hecha === 'completa') cerrando.motivo = ''; r.cierre = cerrando; cerrando = null;
    r.eventos.push({ t, tipo: 'Cierre de ronda', gravedad: '', texto: `¿Ronda hecha? ${HECHA[r.cierre.hecha]}.${sin ? ' Sin novedades ni incidencias.' : ''}`, p: gps }); r.fin = t; parar(); salvar(); enviar(r); ir('inicio'); aviso(enLinea ? 'Ronda terminada y enviada.' : 'Ronda terminada. Se enviará al recuperar la conexión.');
  } }, h('section.sec', {}, h('h2', {}, 'Terminar ronda'), ...camposCierre(cerrando),
    sin ? h('ul.chk', {}, h('li', {}, h('label', {}, h('input', { type: 'checkbox', required: true }), 'Confirmo que no hubo novedades ni incidencias'))) : null,
    h('button.b.p.g', {}, 'Terminar y enviar'), h('button.b.g', { type: 'button', onclick: () => { cerrando = null; pintar(); } }, 'Seguir en ronda'), h('p.nota', {}, 'Después de terminar no podrás agregar registros.')));
}
const chequeo = l => h('ul.chk', {}, ...l.map(c => { const o = h('input', { value: c.obs, placeholder: 'Por qué falta o qué medida tomaste', 'aria-label': 'Observación: ' + c.n, maxLength: 300, hidden: c.ok, oninput: e => { c.obs = e.target.value; } }); return h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: c.ok, onchange: e => { c.ok = e.target.checked; o.hidden = c.ok; if (c.ok) { c.obs = ''; o.value = ''; } } }), c.n), o); }));
function antes() {
  const caja = h('div', { style: 'display:grid;gap:12px' });
  const dron = () => caja.replaceChildren(...(b.dron ? [h('label', {}, 'Equipo', h('input', { value: b.dron.equipo, maxLength: 80, placeholder: 'Modelo o número interno', oninput: e => { b.dron.equipo = e.target.value; } })), h('label', {}, 'Batería del dron (%)', h('input', { type: 'number', inputMode: 'numeric', min: '0', max: '100', required: true, value: b.dron.bateria === null ? '' : String(b.dron.bateria), oninput: e => { b.dron.bateria = e.target.value === '' ? null : +e.target.value; } })), chequeo(b.dron.lista)] : []));
  dron();
  const nombre = h('input', { required: true, maxLength: 80, autocomplete: 'name', value: A.nombre || '' }), lugar = h('input', { id: 'sitio', required: true, maxLength: 120, value: sitio?.nombre || '' });
  return h('form', { onsubmit: ev => {
    ev.preventDefault(); if (b.dron) b.dron.bateria = Math.min(100, Math.max(0, b.dron.bateria ?? 0));
    const sin = faltas(b).find(c => !c.obs.trim()); if (sin) return aviso(`Marca "${sin.n}" o escribe por qué falta.`);
    if (b.dron && b.dron.bateria < 50 && !confirm(`El dron tiene ${b.dron.bateria} % de batería. ¿Empezar igual? Quedará registrado.`)) return;
    A.nombre = nombre.value.trim(); const r = { id: uid(20), guardia: A.nombre, sitio: lugar.value.trim(), ...b, inicio: Date.now(), fin: null, traza: [], eventos: [] };
    A.rondas.push(r); b = nuevo(); salvar(); enviar(r); pintar(); seguir();
  } },
  h('section.sec', {}, volver(), h('h2', {}, 'Antes de salir'), h('p.nota', {}, 'Marca lo que llevas. Si algo falta, escribe el motivo: queda en el informe.'), h('label', {}, 'Nombre', nombre), h('label', {}, 'Sitio', lugar), turnos(b)),
  h('section.sec', {}, h('h2', {}, 'Elementos de protección'), chequeo(b.epp)), h('section.sec', {}, h('h2', {}, 'Entrega de turno'), chequeo(b.bitacora)),
  h('section.sec', {}, h('h2', {}, 'Dron'), h('ul.chk', {}, h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: !!b.dron, onchange: e => { b.dron = e.target.checked ? { equipo: '', bateria: null, lista: lista(DRON) } : null; dron(); } }), 'Esta ronda lleva dron'))), caja),
  h('section.sec', {}, h('ul.chk', {}, h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: b.simulada, onchange: e => { b.simulada = e.target.checked; } }), 'Ensayo: simular el recorrido, sin usar GPS'))), h('button.b.p.g', {}, 'Empezar ronda'), h('p.nota', {}, 'Tu ubicación se comparte con la central solo durante la ronda.')));
}
function durante() {
  const r = actual(), texto = h('textarea', { rows: 3, required: true, maxLength: 2000, placeholder: 'Qué viste o qué hiciste' }); let gravedad = 'media', tipo = TIPOS[0];
  const grav = opciones('Gravedad', GRAVEDAD, gravedad, v => { gravedad = v; }); grav.hidden = true;
  const sube = anotar => { r.eventos.push(anotar); salvar(); enviar(r); };
  return h('div', {}, h('section.sec', {}, h('p.reloj', { id: 'reloj' }, duracion(Date.now() - r.inicio)), h('p', {}, `${r.guardia}, ${r.sitio}`), h('p.nota.num', { id: 'gps' }, r.simulada ? 'Recorrido simulado' : 'Buscando señal GPS…'), h('p.nota', { id: 'envio' }), h('p.nota', {}, 'Deja esta pantalla abierta: si bloqueas el teléfono, la ubicación se detiene.')),
    h('form.sec', { onsubmit: ev => { ev.preventDefault(); const p = marca?.p || (gps && Date.now() - gps[3] < 30000 ? gps : null), grave = esNovedad({ tipo }); sube({ t: Date.now(), tipo, gravedad: grave ? gravedad : '', texto: texto.value.trim(), p, manual: !!marca }); aviso(marca ? 'Registrado en el punto que marcaste.' : p ? 'Registrado con el punto exacto.' : 'Registrado sin ubicación, porque el GPS no responde.'); marca = null; pintar(); } },
      h('h2', {}, 'Registrar'), h('label', {}, 'Tipo', h('select', { onchange: e => { tipo = e.target.value; grav.hidden = !esNovedad({ tipo }); } }, ...TIPOS.slice(0, 4).map(t => h('option', {}, t)))), grav, h('label', {}, 'Detalle', texto), ubicador(), h('button.b.p.g', {}, 'Guardar registro')),
    h('section.sec', {}, h('h2', {}, 'Bitácora'), r.eventos.length ? h('ul.lista', {}, ...r.eventos.slice().reverse().map(e => h('li', {}, h('h3', {}, e.tipo, e.gravedad ? h('span.nivel.' + e.gravedad, {}, e.gravedad) : null), h('p', {}, e.texto), h('p.nota.num', {}, `${hora(e.t)}, ${coord(e.p)}`)))) : h('p.nota', {}, 'Todavía no hay registros.')),
    h('section.sec', {}, h('button.b.g', { type: 'button', onclick: () => { cerrando = nuevoCierre(); pintar(); scrollTo(0, 0); } }, 'Terminar ronda')));
}
// ---------- transmisión ----------
const zona = h('section.sec');
function verVideo() {
  if (video) { zona.replaceChildren(h('h2', {}, 'Transmitiendo'), video.el, h('p.nota', {}, video.llamada?.open ? 'La central está recibiendo la imagen.' : 'Conectando con la central…'), h('button.b.g', { type: 'button', onclick: cortar }, 'Detener transmisión')); return; }
  const de = f => async () => { try { const s = await f(); emitir(s); } catch (e) { aviso(e.name === 'NotAllowedError' ? 'No diste permiso para usar la imagen.' : 'No se encontró una fuente de video.'); } };
  const camara = id => navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id } } : { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  zona.replaceChildren(h('h2', {}, 'Transmitir video'), h('p.nota', {}, enLinea ? 'Muestra a la central la cámara de este equipo, una capturadora HDMI conectada al control del dron o la pantalla del computador.' : 'Necesitas conexión con la central. Revisa que el centro de mando esté abierto.'),
    h('div.fila', {}, h('button.b', { type: 'button', disabled: !enLinea || !navigator.mediaDevices, onclick: de(async () => { const s = await camara(); const l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); if (l.length > 1) video = { opciones: l }; return s; }) }, 'Cámara o capturadora'),
      navigator.mediaDevices?.getDisplayMedia ? h('button.b', { type: 'button', disabled: !enLinea, onclick: de(() => navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })) }, 'Pantalla') : null));
  function emitir(s) {
    const op = video?.opciones, v = h('video', { autoplay: true, muted: true, playsInline: true }); v.srcObject = s;
    const llamada = red.llamar(s, `${actual()?.guardia || A.nombre || 'Equipo en terreno'}`); if (!llamada) { s.getTracks().forEach(t => t.stop()); video = null; return aviso('Se perdió la conexión con la central.'); }
    const sel = op ? h('label', {}, 'Fuente', h('select', { onchange: async e => { try { const n = await camara(e.target.value), t = n.getVideoTracks()[0]; await llamada.peerConnection.getSenders().find(x => x.track?.kind === 'video' || !x.track).replaceTrack(t); video.s.getTracks().forEach(x => { x.onended = null; x.stop(); }); video.s = n; v.srcObject = n; t.onended = cortar; } catch { aviso('Esa fuente no está disponible.'); } } }, ...op.map((d, i) => h('option', { value: d.deviceId, selected: d.deviceId === s.getVideoTracks()[0].getSettings().deviceId }, d.label || `Cámara ${i + 1}`)))) : null;
    video = { s, llamada, el: h('div', { style: 'display:grid;gap:12px' }, v, sel) };
    s.getVideoTracks()[0].onended = cortar; llamada.on('close', () => { if (video?.llamada === llamada) { cortar(); aviso('La central dejó de recibir el video.'); } });
    llamada.peerConnection?.addEventListener('connectionstatechange', verVideo); verVideo();
  }
}
function cortar() { const v = video; if (!v) return; video = null; v.s?.getTracks().forEach(t => t.stop()); v.llamada?.close(); verVideo(); }

function pintar() { const r = actual(); $('#app').replaceChildren(r ? cerrando ? cierre() : durante() : { inicio, ronda: antes, reporte }[vista](), ...(r ? !cerrando : vista === 'inicio') ? [zona] : []); mapear(); verVideo(); pintarGps(); estadoEnvio(); }
setInterval(() => { const r = actual(), e = $('#reloj'); if (r && e) e.textContent = duracion(Date.now() - r.inicio); }, 1000);
pintar(); setTimeout(seguir, 1500); // espera breve: en un ensayo, el borde del sitio llega desde la central
navigator.serviceWorker?.register('sw.js', { scope: './ronda.html' }).catch(() => {}); // sin esto funciona igual, pero solo con señal
