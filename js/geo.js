// Cálculo geométrico puro: sin mapa ni red, para poder probarlo con node --test.
const R = 6371008.8, rad = Math.PI / 180;

export const distancia = (a, b) => {
  const s = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};

// Plano local en metros alrededor de un origen. Sirve para sitios de pocos kilómetros.
export const plano = o => {
  const kx = rad * R * Math.cos(o[0] * rad), ky = rad * R;
  return { xy: p => [(p[1] - o[1]) * kx, (p[0] - o[0]) * ky], ll: p => [o[0] + p[1] / ky, o[1] + p[0] / kx] };
};

export const centro = pol => {
  const la = pol.map(p => p[0]), ln = pol.map(p => p[1]);
  return [(Math.min(...la) + Math.max(...la)) / 2, (Math.min(...ln) + Math.max(...ln)) / 2];
};

export const dentro = ([x, y], pol) => {
  let d = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
  }
  return d;
};

// Distancia de un punto al borde de un polígono.
export const alBorde = ([x, y], pol) => Math.min(...pol.map((a, i) => { const b = pol[(i + 1) % pol.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }));

export const area = pol => Math.abs(pol.reduce((s, [x, y], i) => {
  const [u, v] = pol[(i + 1) % pol.length];
  return s + x * v - u * y;
}, 0) / 2);

// Distancia a la que la cámara entrega cierta densidad de píxeles por metro (criterio DORI, IEC 62676-4:
// 25 px/m detectar, 125 reconocer, 250 identificar). Sobre 120° se usa el arco, porque la imagen es panorámica.
export const distanciaPx = (px, fov, ppm) => fov <= 120 ? px / (2 * ppm * Math.tan(fov * rad / 2)) : px / (ppm * fov * rad);
export const alcanceUtil = c => Math.min(c.alcance, distanciaPx(c.px, c.fov, 25));

// Distancia libre en cada grado del campo visual, cortada por el primer edificio.
// shortcut: no considera relieve, vegetación ni altura del edificio; sumar un modelo de superficie cuando haya vuelo propio.
export function rayos(c, edificios) {
  const n = Math.max(2, Math.ceil(c.fov)), paso = c.fov / n, max = alcanceUtil(c), ini = c.az - c.fov / 2;
  const muros = [];
  for (const e of edificios) {
    if (dentro([c.x, c.y], e)) continue; // cámara montada sobre ese edificio
    for (let i = 0; i < e.length; i++) {
      const a = e[i], b = e[(i + 1) % e.length];
      if (Math.min(a[0], b[0]) < c.x + max && Math.max(a[0], b[0]) > c.x - max && Math.min(a[1], b[1]) < c.y + max && Math.max(a[1], b[1]) > c.y - max) muros.push([a, b]);
    }
  }
  const d = [];
  for (let i = 0; i <= n; i++) {
    const t = (ini + i * paso) * rad, dx = Math.sin(t), dy = Math.cos(t);
    let m = max;
    for (const [a, b] of muros) {
      const ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const ax = a[0] - c.x, ay = a[1] - c.y, r = (ax * ey - ay * ex) / den, s = (ax * dy - ay * dx) / den;
      if (r > 0.3 && r < m && s >= 0 && s <= 1) m = r;
    }
    d.push(m);
  }
  return { x: c.x, y: c.y, ini, paso, fov: c.fov, d };
}

export const ve = (r, [x, y]) => {
  const dx = x - r.x, dy = y - r.y, rel = (((Math.atan2(dx, dy) / rad - r.ini) % 360) + 360) % 360;
  return rel <= r.fov && Math.hypot(dx, dy) <= r.d[Math.round(rel / r.paso)];
};

export const contorno = r => {
  const p = r.d.map((d, i) => { const t = (r.ini + i * r.paso) * rad; return [r.x + d * Math.sin(t), r.y + d * Math.cos(t)]; });
  return r.fov >= 360 ? p : [[r.x, r.y], ...p];
};

// Grupos de celdas vecinas marcadas en una grilla de ancho w. Devuelve listas de índices, de mayor a menor.
export function grupos(marca, w) {
  const visto = new Uint8Array(marca.length), out = [];
  for (let i = 0; i < marca.length; i++) {
    if (!marca[i] || visto[i]) continue;
    const g = [], pila = [i]; visto[i] = 1;
    while (pila.length) {
      const k = pila.pop(), x = k % w; g.push(k);
      for (const v of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w])
        if (v >= 0 && v < marca.length && marca[v] && !visto[v]) { visto[v] = 1; pila.push(v); }
    }
    out.push(g);
  }
  return out.sort((a, b) => b.length - a.length);
}

// Cobertura del terreno y del perímetro. Todo en metros sobre el plano local.
export function cobertura(sitio, camaras, edificios) {
  const xs = sitio.map(p => p[0]), ys = sitio.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const paso = Math.max(2, Math.sqrt((x1 - x0) * (y1 - y0) / 6000)), w = Math.ceil((x1 - x0) / paso), h = Math.ceil((y1 - y0) / paso);
  const cerca = edificios.filter(e => e.some(p => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1));
  const rs = camaras.map(c => rayos(c, edificios)), marca = new Uint8Array(w * h);
  const punto = k => [x0 + (k % w + .5) * paso, y0 + (Math.floor(k / w) + .5) * paso];
  let total = 0, vistas = 0;
  for (let k = 0; k < w * h; k++) {
    const p = punto(k);
    if (!dentro(p, sitio) || cerca.some(e => dentro(p, e))) continue;
    total++;
    if (rs.some(r => ve(r, p))) vistas++; else marca[k] = 1;
  }
  const zonas = grupos(marca, w).map(g => {
    const pts = g.map(punto), m = [0, 1].map(i => pts.reduce((s, p) => s + p[i], 0) / pts.length);
    // celda real más cercana al promedio: el promedio de una zona en L puede caer fuera de ella
    const c = pts.reduce((a, b) => Math.hypot(a[0] - m[0], a[1] - m[1]) <= Math.hypot(b[0] - m[0], b[1] - m[1]) ? a : b);
    return { m2: g.length * paso * paso, c };
  }).filter(z => z.m2 >= Math.max(25, paso * paso * 2));
  let borde = 0, bordeVisto = 0; const ciego = [];
  sitio.forEach((a, i) => {
    const b = sitio[(i + 1) % sitio.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 5));
    for (let j = 0; j < n; j++) {
      const en = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      borde += L / n;
      if (rs.some(r => ve(r, en((j + .5) / n)))) bordeVisto += L / n; else ciego.push([en(j / n), en((j + 1) / n)]);
    }
  });
  const filas = []; // celdas ciegas unidas por fila para dibujar pocos rectángulos
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (marca[y * w + x]) {
    const a = x; while (x < w && marca[y * w + x]) x++;
    filas.push([x0 + a * paso, y0 + y * paso, x0 + x * paso, y0 + (y + 1) * paso]);
  }
  return { rayos: rs, m2: area(sitio), perimetro: borde, pct: total ? 100 * vistas / total : 0, pctBorde: borde ? 100 * bordeVisto / borde : 0, zonas, filas, ciego };
}

// WGS84 a UTM (Snyder). zona 18 o 19 en Chile continental.
export function utm([la, ln], zona, sur = true) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep = e2 / (1 - e2), k0 = .9996;
  const p = la * rad, l = (ln - (zona * 6 - 183)) * rad, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2;
  const N = a / Math.sqrt(1 - e2 * s * s), C = ep * c * c, A = l * c;
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  return [500000 + k0 * N * (A + (1 - t + C) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * C - 58 * ep) * A ** 5 / 120),
    (sur ? 1e7 : 0) + k0 * (M + N * Math.tan(p) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * C - 330 * ep) * A ** 6 / 720))];
}
