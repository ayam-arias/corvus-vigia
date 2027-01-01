// Estado guardado, limpieza de lo que llega de afuera y datos ficticios de demostración.
export const EPP = ['Casco', 'Chaleco reflectante', 'Zapatos de seguridad', 'Lentes de seguridad', 'Guantes', 'Linterna', 'Radio o teléfono cargado'];
export const DRON = ['Hélices sin daño', 'Control remoto cargado', 'Tarjeta de memoria', 'Clima apto para volar', 'Autorización de vuelo vigente'];
export const BITACORA = ['Bitácora del turno anterior leída', 'Llaves y credenciales recibidas'];
export const TIPOS = ['Punto de control', 'Novedad', 'Incidencia', 'Vuelo de dron', 'Reporte', 'Cierre de ronda'];
export const esNovedad = e => e.tipo === 'Novedad' || e.tipo === 'Incidencia';
export const TAREAS = ['Perímetro recorrido', 'Accesos y candados revisados', 'Cierre perimetral revisado', 'Luminarias revisadas', 'Cámaras revisadas a la vista', 'Visitas o vehículos controlados', 'Vuelo de dron'];
export const HECHA = { completa: 'Sí, completa', parcial: 'Solo una parte', no: 'No' };
export const CAMARAS = {
  bala28: { n: 'Bala 2,8 mm', tipo: 'fija', fov: 105, alcance: 30, px: 2560 },
  bala4: { n: 'Bala 4 mm', tipo: 'fija', fov: 84, alcance: 50, px: 2560 },
  bala12: { n: 'Teleobjetivo 12 mm', tipo: 'fija', fov: 28, alcance: 120, px: 2560 },
  domo360: { n: 'Panorámica 360°', tipo: '360', fov: 360, alcance: 25, px: 7680 },
  ptz: { n: 'PTZ (giro completo)', tipo: 'ptz', fov: 360, alcance: 150, px: 23040 },
  termica: { n: 'Térmica 25°', tipo: 'fija', fov: 25, alcance: 60, px: 640 },
};

export const uid = (n = 12) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => (b % 36).toString(36)).join('');
export const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
// Devuelve false si el navegador no pudo guardar, para que la pantalla lo avise.
export const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => typeof v === 'number' && Number.isFinite(v);
export const punto = p => Array.isArray(p) && num(p[0]) && num(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [p[0], p[1], num(p[2]) ? p[2] : null, num(p[3]) ? p[3] : null] : null;

// Todo lo que llega por la red o por un archivo pasa por aquí: solo campos conocidos, con tipo y largo acotados.
export function limpiarRonda(r) {
  if (!r || typeof r !== 'object' || !/^[a-z0-9]{6,40}$/.test(r.id) || !num(r.inicio)) return null;
  const lista = l => (Array.isArray(l) ? l : []).slice(0, 40).map(c => ({ n: txt(c?.n, 80), ok: c?.ok === true, obs: txt(c?.obs, 300) }));
  return {
    id: r.id, guardia: txt(r.guardia, 80), sitio: txt(r.sitio, 120), turno: txt(r.turno, 40), simulada: r.simulada === true, ficticia: r.ficticia === true,
    inicio: r.inicio, fin: num(r.fin) ? r.fin : null, epp: lista(r.epp), bitacora: lista(r.bitacora),
    dron: r.dron && typeof r.dron === 'object' ? { equipo: txt(r.dron.equipo, 80), bateria: num(r.dron.bateria) ? Math.min(100, Math.max(0, r.dron.bateria)) : null, lista: lista(r.dron.lista) } : null,
    directo: r.directo === true, // reporte enviado sin iniciar una ronda en la aplicación
    cierre: r.cierre && typeof r.cierre === 'object' ? { hecha: Object.hasOwn(HECHA, r.cierre.hecha) ? r.cierre.hecha : 'no', motivo: txt(r.cierre.motivo, 300), otra: txt(r.cierre.otra, 300), tareas: lista(r.cierre.tareas) } : null,
    traza: (Array.isArray(r.traza) ? r.traza : []).slice(-20000).map(punto).filter(Boolean),
    eventos: (Array.isArray(r.eventos) ? r.eventos : []).slice(0, 2000).filter(e => num(e?.t)).map(e => ({ t: e.t, tipo: TIPOS.includes(e.tipo) ? e.tipo : 'Novedad', gravedad: ['baja', 'media', 'alta'].includes(e.gravedad) ? e.gravedad : '', texto: txt(e.texto, 2000), p: punto(e.p), manual: e.manual === true })),
  };
}
export const faltas = r => [...r.epp, ...r.bitacora, ...(r.dron?.lista || [])].filter(c => !c.ok);

// Solo https, sin usuario ni clave en la dirección. Devuelve un texto con el problema, o null.
export function problemaUrl(u, tipo) {
  let x; try { x = new URL(u); } catch { return 'La dirección no es válida.'; }
  if (x.protocol === 'rtsp:' || x.protocol === 'rtmp:') return 'El navegador no abre RTSP ni RTMP. Pásala por MediaMTX o go2rtc y pega aquí la dirección HLS o WebRTC.';
  if (x.username || x.password) return 'No pongas usuario ni clave en la dirección. Déjalos en el servidor de video.';
  if (x.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(x.hostname)) return 'Tiene que empezar con https://, porque esta página es segura y el navegador bloquea lo demás.';
  return tipo === 'hls' && !/\.m3u8/i.test(u) ? 'Una señal HLS termina en .m3u8.' : null;
}

// Cámaras que sus dueños publican para reutilizar. Son una muestra: no pertenecen a ningún sitio custodiado.
const TFL = ['Transport for London', 'https://tfl.gov.uk/info-for/open-data-users/'], HK = ['Transport Department, Hong Kong', 'https://data.gov.hk/en-data/dataset/hk-td-tis_2-traffic-snapshot-images'], USGS = ['USGS', 'https://www.usgs.gov/volcanoes/kilauea/webcams'], FIN = ['Fintraffic, CC BY 4.0', 'https://www.digitraffic.fi/en/road-traffic/'];
export const PUBLICAS = [
  ['Trafalgar Square, Londres', TFL, 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.06502.mp4'],
  ['Cráter del volcán Kilauea, Hawái', USGS, 'https://volcanoes.usgs.gov/cams/V1cam/images/M.jpg'],
  ['Cross-Harbour Tunnel, Hong Kong', HK, 'https://tdcctv.data.one.gov.hk/K107F.JPG'],
  ['Piccadilly Circus, Londres', TFL, 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.07450.mp4'],
  ['Autopista 51, Helsinki', FIN, 'https://weathercam.digitraffic.fi/C0167400.jpg'],
  ['Caldera del volcán Kilauea, Hawái', USGS, 'https://volcanoes.usgs.gov/cams/KWcam/images/M.jpg'],
  ['Wan Chai, Hong Kong', HK, 'https://tdcctv.data.one.gov.hk/H210F.JPG'],
  ['Autopista 4, Oulu', FIN, 'https://weathercam.digitraffic.fi/C1250301.jpg'],
].map(([nombre, [fuente, web], url]) => ({ nombre, fuente, web, url }));

export const POL_DEMO = [[-33.4658, -70.6628], [-33.4658, -70.6601], [-33.4681, -70.6601], [-33.4681, -70.6628]];
export function demo() {
  const cam = (id, nombre, mod, p, az, url) => ({ id, nombre, modelo: mod, ...CAMARAS[mod], p, az, url: url || '', enlace: 'hls' });
  const t0 = Date.now() - 26 * 36e5, ok = l => l.map(n => ({ n, ok: true, obs: '' }));
  const pasos = POL_DEMO.concat([POL_DEMO[0]]), traza = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 12; j++) traza.push([pasos[i][0] + (pasos[i + 1][0] - pasos[i][0]) * j / 12, pasos[i][1] + (pasos[i + 1][1] - pasos[i][1]) * j / 12, 6, t0 + (i * 12 + j) * 3e4]);
  const epp = ok(EPP); epp[3] = { n: EPP[3], ok: false, obs: 'Lentes rayados, se pidió reposición.' };
  return {
    sitios: [{
      id: 'demo0001', nombre: 'Sitio de demostración (ficticio)', poligono: POL_DEMO,
      camaras: [
        cam('camdemo1', 'Acceso norte', 'bala4', [-33.4658, -70.6613], 180),
        cam('camdemo2', 'Esquina suroriente', 'bala12', [-33.4681, -70.6601], 300),
        cam('camdemo3', 'Centro', 'ptz', [-33.4669, -70.6616], 0),
        cam('camdemo4', 'Esquina norponiente', 'bala28', [-33.4658, -70.6628], 135),
      ],
    }],
    rondas: [{
      id: 'rondademo01', guardia: 'Guardia de ejemplo', sitio: 'Sitio de demostración (ficticio)', turno: 'Noche', ficticia: true, simulada: true, inicio: t0, fin: t0 + 24 * 6e4, epp, bitacora: ok(BITACORA),
      dron: { equipo: 'Dron de ejemplo', bateria: 96, lista: ok(DRON) }, traza,
      eventos: [
        { t: t0 + 3e5, tipo: 'Punto de control', gravedad: '', texto: 'Acceso norte cerrado y con sello.', p: traza[10] },
        { t: t0 + 72e4, tipo: 'Novedad', gravedad: 'media', texto: 'Luminaria apagada en la esquina suroriente.', p: traza[24] },
        { t: t0 + 9e5, tipo: 'Vuelo de dron', gravedad: '', texto: 'Vuelo de 6 minutos sobre el borde sur, sin novedad.', p: traza[30] },
      ],
    }],
    avisos: [{
      id: 'avisodemo1', sitio: 'demo0001', t: t0 + 72e4, ficticio: true, titulo: 'Luminaria apagada en la esquina suroriente', que: 'El guardia informó una luminaria apagada durante la ronda de noche.', p: traza[24],
      evidencia: 'Ronda de Guardia de ejemplo (registro ficticio).', confianza: 'media', falta: 'No se sabe si falló la ampolleta o la alimentación eléctrica.', accion: 'Enviar mantención y sumar un punto de control en esa esquina.', redacta: 'Operador de ejemplo', aprueba: { nombre: 'Jefatura de ejemplo', t: t0 + 2 * 36e5 },
    }],
  };
}
