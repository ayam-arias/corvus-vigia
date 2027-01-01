// Crea elementos con texto plano: nada que venga de afuera se interpreta como HTML.
export const $ = s => document.querySelector(s);
export function h(tag, at = {}, ...hijos) {
  const [t, ...cl] = tag.split('.'), e = document.createElement(t); if (cl.length) e.className = cl.join(' ');
  for (const [k, v] of Object.entries(at || {})) if (v === false || v == null) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v);
  e.append(...hijos.flat(3).filter(x => x != null && x !== false)); return e;
}
let t; export function aviso(m) { const a = $('#aviso'); a.textContent = m; a.hidden = false; a.popover = 'manual'; a.hidePopover?.(); a.showPopover?.(); clearTimeout(t); t = setTimeout(() => { a.hidden = true; }, 6000); }
export const hora = v => new Date(v).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const coord = p => p ? `${p[0].toFixed(6)}, ${p[1].toFixed(6)}` : 'sin ubicación';
export const duracion = ms => { const s = Math.max(0, Math.floor(ms / 1000)), f = n => String(n).padStart(2, '0'); return `${f(Math.floor(s / 3600))}:${f(Math.floor(s / 60) % 60)}:${f(s % 60)}`; };
