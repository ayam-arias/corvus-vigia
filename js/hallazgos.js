// Posibles fallas del sitio. Cada regla dice qué dato la activó; un dato que no llegó nunca cuenta como "sin riesgo".
const n = (v, d = 0) => v.toLocaleString('es-CL', { maximumFractionDigits: d });
export const metros = m => m >= 1000 ? n(m / 1000, 1) + ' km' : n(m) + ' m';

export function hallazgos({ camaras, cob, ctx, sat, radar }) {
  const H = [], add = (nivel, titulo, detalle, punto) => H.push({ nivel, titulo, detalle, punto });
  if (!camaras.length) add('alto', 'Sitio sin cámaras', 'No hay ninguna cámara ubicada, así que todo el terreno depende de las rondas.');
  else if (cob) {
    if (cob.pctBorde < 90) add(cob.pctBorde < 60 ? 'alto' : 'medio', `Perímetro cubierto en ${n(cob.pctBorde)} %`, `Quedan ${metros(cob.perimetro * (1 - cob.pctBorde / 100))} de borde sin ninguna cámara encima.`);
    cob.zonas.slice(0, 3).forEach((z, i) => add(z.m2 > cob.m2 * .15 ? 'alto' : 'medio', `Espacio ciego ${i + 1}: ${n(z.m2)} m²`, 'Ninguna cámara lo alcanza, por distancia, ángulo o un edificio que tapa la vista.', z.ll));
    const ptz = camaras.filter(c => c.tipo === 'ptz').length;
    if (ptz) add('bajo', `${ptz} cámara(s) PTZ`, 'Cubren todo su giro, pero no al mismo tiempo. Conviene sumar una fija donde el punto sea crítico.');
    const sin = camaras.filter(c => !c.url).length;
    if (sin) add('bajo', `${sin} cámara(s) sin señal conectada`, 'Están en el plano, pero el centro de mando todavía no recibe su imagen.');
  }
  if (ctx) {
    const lejos = (k, nombre, max) => { const c = ctx.cerca?.[k]; if (c === null) add('medio', `Sin ${nombre} a menos de 10 km`, 'Según OpenStreetMap, que puede estar incompleto. Verificar en terreno.'); else if (c && c.m > max) add('medio', `${nombre[0].toUpperCase() + nombre.slice(1)} a ${metros(c.m)}`, `${c.nombre}. Distancia en línea recta: la respuesta puede demorar.`, c.p); };
    lejos('police', 'unidad policial', 3000); lejos('fire_station', 'cuartel de bomberos', 5000);
    if (ctx.viaCercana) add(ctx.viaCercana.m < 20 ? 'medio' : 'bajo', `Vía pública a ${metros(ctx.viaCercana.m)} del borde`, `${ctx.viaCercana.nombre}. Es un acceso posible para vehículos.`, ctx.viaCercana.p);
    if (ctx.pegados > 0) add('medio', `${ctx.pegados} edificio(s) a menos de 10 m del cierre`, 'Pueden servir de apoyo para saltar el cierre o de punto de observación.');
    if (ctx.urbano === false && ctx.edificiosKm2 !== undefined && ctx.edificiosKm2 < 50) add('medio', 'Entorno aislado', 'Fuera del límite urbano y con pocos edificios alrededor: hay menos testigos y menos luz.');
    if (ctx.incendios > 0) add('medio', `${ctx.incendios} incendio(s) forestal(es) a menos de 5 km`, 'Temporada 2024-2025, registro de CONAF publicado por CIREN.');
  }
  if (sat?.borde && sat.borde.veg >= 15) add(sat.borde.veg >= 40 ? 'medio' : 'bajo', `Vegetación en ${n(sat.borde.veg)} % de la franja del perímetro`, 'Puede ocultar a una persona y tapar cámaras. Sentinel-2 ve manchas de 10 m, no arbustos sueltos.');
  sat?.cambios?.slice(0, 3).forEach((c, i) => add(c.m < 100 ? 'medio' : 'bajo', `Cambio de superficie ${i + 1}: ${n(c.m2)} m²`, `A ${metros(c.m)} del sitio, entre ${sat.antes} y ${sat.fecha}. Puede ser obra, acopio, riego o estación del año.`, c.p));
  radar?.cambios?.filter(c => c.m <= 100).slice(0, 3).forEach((c, i) => add('medio', `Cambio en el radar ${i + 1}: ${n(c.m2)} m²`, `${c.m ? `A ${metros(c.m)} del borde` : 'Dentro del sitio'}, en la pasada del ${radar.fecha}. Se sale de lo habitual del lugar; la causa se confirma en terreno.`, c.p));
  const o = { alto: 0, medio: 1, bajo: 2 };
  return H.sort((a, b) => o[a.nivel] - o[b.nivel]);
}
