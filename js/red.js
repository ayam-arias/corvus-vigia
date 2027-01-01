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
      c.on('data', d => mensaje(d, c));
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
  let peer, con, espera;
  const otra = () => { clearTimeout(espera); espera = setTimeout(iniciar, 5000); };
  const iniciar = () => {
    peer?.destroy(); estado(false);
    const este = peer = new Peer();
    este.on('open', () => {
      con = este.connect(ID(sala), { reliable: true });
      con.on('open', () => estado(true));
      con.on('data', mensaje);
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
