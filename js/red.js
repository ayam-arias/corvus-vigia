// Conexión directa entre el centro de mando y los celulares (WebRTC). El servidor público de PeerJS solo
// presenta a los equipos; rondas y video viajan cifrados entre ellos.
// shortcut: sin servidor propio, el centro debe estar abierto para recibir; cambiar por una base de datos al operar en serio.
const ID = s => 'corvus-vigia-' + s;

export function abrirCentro(sala, { estado, mensaje, video, conexion }) {
  let peer, fin = false, espera, doble;
  const iniciar = () => {
    if (fin) return; doble = false;
    peer = new Peer(ID(sala));
    peer.on('open', () => estado('listo'));
    peer.on('connection', c => {
      c.on('open', () => conexion(c));
      c.on('data', d => d?.t === 'pulso' ? c.send(d) : mensaje(d, c));
    });
    peer.on('call', k => { k.answer(); k.on('stream', s => video(k, s)); k.on('close', () => video(k, null)); k.on('error', () => video(k, null)); });
    peer.on('disconnected', () => { if (!doble) estado('reconectando'); otra(); });
    peer.on('error', e => { if (e.type === 'unavailable-id') { doble = true; estado('duplicado'); } else if (e.type !== 'peer-unavailable') estado('reconectando'); otra(); });
  };
  const otra = () => { clearTimeout(espera); espera = setTimeout(() => { if (fin || peer.open) return; peer.destroy(); iniciar(); }, 5000); };
  iniciar();
  return () => { fin = true; clearTimeout(espera); peer.destroy(); };
}

export function abrirMovil(sala, { estado, mensaje }) {
  let peer, con, espera, latido, visto = 0; // visto: última respuesta al pulso; 0 si este centro todavía no responde pulsos
  const otra = () => { clearTimeout(espera); espera = setTimeout(iniciar, 5000); };
  const iniciar = () => {
    clearInterval(latido); visto = 0; peer?.destroy(); estado(false);
    const este = peer = new Peer();
    este.on('open', () => {
      con = este.connect(ID(sala), { reliable: true });
      // WebRTC puede tardar minutos en notar que el centro se cerró; sin el pulso, un reporte enviado en ese rato se perdería de vista
      con.on('open', () => { estado(true); latido = setInterval(() => { if (visto && Date.now() - visto > 15000) return iniciar(); con.send({ t: 'pulso' }); }, 5000); });
      con.on('data', d => { if (d?.t === 'pulso') visto = Date.now(); else mensaje(d); });
      con.on('close', () => { if (este === peer) { estado(false); otra(); } });
    });
    este.on('error', () => { if (este === peer) { estado(false); otra(); } });
    este.on('disconnected', () => { if (este === peer && !con?.open) otra(); });
  };
  iniciar();
  return {
    enviar: d => { if (con?.open) { con.send(d); return true; } return false; },
    llamar: (s, nombre) => con?.open ? peer.call(ID(sala), s, { metadata: { nombre } }) : null,
  };
}
