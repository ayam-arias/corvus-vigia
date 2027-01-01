import { abrirMovil } from './red.js';
import { EPP, DRON, BITACORA, TIPOS, POL_DEMO, uid, leer, guardar, faltas } from './datos.js';
import { $, h, aviso, hora, coord, duracion } from './ui.js';

const K = 'vigia.guardia.v1', lista = l => l.map(n => ({ n, ok: false, obs: '' }));
const A = leer(K, { rondas: [], nombre: '' });
const sala = (location.hash.match(/sala=([a-z0-9]{10,40})/) || [])[1] || A.sala; A.sala = sala;
const salvar = () => { if (!guardar(K, A)) aviso('El teléfono no tiene espacio para guardar el registro. Avisa a la central por radio.'); };
const nuevo = () => ({ epp: lista(EPP), bitacora: lista(BITACORA), dron: null, turno: 'Día', simulada: false });
let b = nuevo(), sitio = null, enLinea = false, gps = null, vigia = null, despierto = null, sim = null, video = null, ultimoEnvio = 0;
const actual = () => A.rondas.find(r => !r.fin);

const red = sala ? abrirMovil(sala, {
  estado: v => { const e = $('#red'); e.className = v ? 'on' : 'mal'; e.replaceChildren(h('span', {}, v ? 'Con la central' : 'Sin central')); if (v) A.rondas.filter(r => !r.recibida).forEach(enviar); if (v !== enLinea) { enLinea = v; estadoEnvio(); verVideo(); } },
  mensaje: d => {
    if (d?.t === 'sitio' && typeof d.nombre === 'string') { const antes = sitio?.nombre; sitio = { nombre: d.nombre.slice(0, 120), poligono: d.poligono }; if (antes !== sitio.nombre && !actual()) { const c = $('#sitio'); if (c && !c.value) c.value = sitio.nombre; } }
    if (d?.t === 'ok') { const r = A.rondas.find(x => x.id === d.id); if (r) { r.nRecibidos = d.n; if (d.fin && r.fin && d.n === r.eventos.length) r.recibida = true; salvar(); estadoEnvio(); } }
  },
}) : null;
if (!red) { $('#red').className = 'mal'; $('#red').append(h('span', {}, 'Sin enlace')); }
const enviar = r => red?.enviar({ t: 'ronda', ronda: r });
function estadoEnvio() { const e = $('#envio'), r = actual(); if (!e || !r) return; const p = r.eventos.length - (r.nRecibidos || 0); e.textContent = enLinea && !p ? 'La central tiene todos tus registros.' : `${p} registro(s) por enviar. Están guardados en este teléfono y se envían al recuperar la conexión.`; }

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
function pintarGps() { const g = $('#gps'); if (g && gps) g.textContent = `${coord(gps)}, precisión ${Math.round(gps[2])} m`; }

// ---------- pantallas ----------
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
  h('section.sec', {}, h('h2', {}, 'Antes de salir'), h('p.nota', {}, 'Marca lo que llevas. Si algo falta, escribe el motivo: queda en el informe.'), h('label', {}, 'Nombre', nombre), h('label', {}, 'Sitio', lugar), h('label', {}, 'Turno', h('select', { onchange: e => { b.turno = e.target.value; } }, ...['Día', 'Tarde', 'Noche'].map(t => h('option', { selected: t === b.turno }, t))))),
  h('section.sec', {}, h('h2', {}, 'Elementos de protección'), chequeo(b.epp)), h('section.sec', {}, h('h2', {}, 'Entrega de turno'), chequeo(b.bitacora)),
  h('section.sec', {}, h('h2', {}, 'Dron'), h('ul.chk', {}, h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: !!b.dron, onchange: e => { b.dron = e.target.checked ? { equipo: '', bateria: null, lista: lista(DRON) } : null; dron(); } }), 'Esta ronda lleva dron'))), caja),
  h('section.sec', {}, h('ul.chk', {}, h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: b.simulada, onchange: e => { b.simulada = e.target.checked; } }), 'Ensayo: simular el recorrido, sin usar GPS'))), h('button.b.p.g', {}, 'Empezar ronda'), h('p.nota', {}, 'Tu ubicación se comparte con la central solo durante la ronda.')),
  A.rondas.length ? h('section.sec', {}, h('h2', {}, 'Rondas en este teléfono'), h('ul.lista', {}, ...A.rondas.slice().reverse().map(r => h('li', {}, h('h3', {}, r.sitio, h('span.nota', {}, r.recibida ? 'Recibida' : 'Por enviar')), h('p.nota', {}, `${hora(r.inicio)}, ${r.eventos.length} registros`))))) : null);
}
function durante() {
  const r = actual(), tipo = h('select', { onchange: () => { grav.parentElement.hidden = tipo.value !== 'Novedad'; } }, ...TIPOS.slice(0, 3).map(t => h('option', {}, t))), grav = h('select', {}, ...['baja', 'media', 'alta'].map(t => h('option', { value: t }, t[0].toUpperCase() + t.slice(1)))), texto = h('textarea', { rows: 3, required: true, maxLength: 2000, placeholder: 'Qué viste o qué hiciste' });
  const sube = anotar => { r.eventos.push(anotar); salvar(); enviar(r); };
  return h('div', {}, h('section.sec', {}, h('p.reloj', { id: 'reloj' }, duracion(Date.now() - r.inicio)), h('p', {}, `${r.guardia}, ${r.sitio}`), h('p.nota.num', { id: 'gps' }, r.simulada ? 'Recorrido simulado' : 'Buscando señal GPS…'), h('p.nota', { id: 'envio' }), h('p.nota', {}, 'Deja esta pantalla abierta: si bloqueas el teléfono, la ubicación se detiene.')),
    h('form.sec', { onsubmit: ev => { ev.preventDefault(); const fresca = gps && Date.now() - gps[3] < 30000; sube({ t: Date.now(), tipo: tipo.value, gravedad: tipo.value === 'Novedad' ? grav.value : '', texto: texto.value.trim(), p: fresca ? gps : null }); aviso(fresca ? 'Registrado con el punto exacto.' : 'Registrado sin ubicación, porque el GPS no responde.'); pintar(); } },
      h('h2', {}, 'Registrar en este punto'), h('label', {}, 'Tipo', tipo), h('label', { hidden: true }, 'Gravedad', grav), h('label', {}, 'Detalle', texto), h('button.b.p.g', {}, 'Marcar punto')),
    h('section.sec', {}, h('h2', {}, 'Bitácora'), r.eventos.length ? h('ul.lista', {}, ...r.eventos.slice().reverse().map(e => h('li', {}, h('h3', {}, e.tipo, e.gravedad ? h('span.nivel.' + e.gravedad, {}, e.gravedad) : null), h('p', {}, e.texto), h('p.nota.num', {}, `${hora(e.t)}, ${coord(e.p)}`)))) : h('p.nota', {}, 'Todavía no hay registros.')),
    h('section.sec', {}, h('button.b.g', { type: 'button', onclick: () => { if (!confirm('¿Terminar la ronda? Después no podrás agregar registros.')) return; r.eventos.push({ t: Date.now(), tipo: 'Cierre de ronda', gravedad: '', texto: 'Ronda terminada por el guardia.', p: gps }); r.fin = Date.now(); parar(); salvar(); enviar(r); pintar(); aviso(enLinea ? 'Ronda terminada y enviada.' : 'Ronda terminada. Se enviará al recuperar la conexión.'); } }, 'Terminar ronda')));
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

function pintar() { $('#app').replaceChildren(actual() ? durante() : antes(), zona); verVideo(); pintarGps(); estadoEnvio(); }
setInterval(() => { const r = actual(), e = $('#reloj'); if (r && e) e.textContent = duracion(Date.now() - r.inicio); }, 1000);
pintar(); setTimeout(seguir, 1500); // espera breve: en un ensayo, el borde del sitio llega desde la central
