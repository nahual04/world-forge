/* MAPAS: motor de dibujo procedural (sin imágenes externas).
 * - Ruido y números aleatorios con semilla.
 * - Texturas que se repiten sin costuras (agua, hierba, arena, muro de piedra…).
 * - Estampas vectoriales dibujadas por código (montañas, árboles, castillos…) con 9 variantes cada una.
 * - Tierra: máscara por celdas, distancia a la costa y franjas de agua alrededor (como en un mapa ilustrado).
 * - Generador de mundos aleatorios. */
'use strict';
window.MapArt = (() => {
  let W = 2400, H = 1600;              // tamaño del mundo (unidades); cada mapa puede tener el suyo
  const CELL = 3;                      // unidades por celda de la máscara de tierra
  let MW = Math.ceil(W / CELL), MH = Math.ceil(H / CELL);
  /** Cambia el tamaño del mundo activo (se llama antes de cargar o dibujar un mapa). */
  function setSize(w = 2400, h = 1600) { W = Math.round(w); H = Math.round(h); MW = Math.ceil(W / CELL); MH = Math.ceil(H / CELL); }
  const PX = 1 / CELL * 3;             // píxeles de la imagen de tierra por unidad (3 px por celda = 1 px por unidad)

  /* ---------- Azar y ruido ---------- */
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hashStr = s => { let x = 2166136261; for (const c of String(s)) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s, period = 0) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const P = period ? a => ((a % period) + period) % period : a => a;
    const x0 = P(xi), x1 = P(xi + 1), y0 = P(yi), y1 = P(yi + 1);
    const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct = 5, period = 0) {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, s + o * 101, period ? period * f : 0); norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  }

  /* ---------- Color ---------- */
  const hex = c => { c = String(c || '#000').replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); const n = parseInt(c, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mixHex = (a, b, t) => toHex(mix(hex(a), hex(b), t));
  function rgb2hsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hsl2rgb([h, s, l]) {
    if (!s) return [l * 255, l * 255, l * 255];
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  /* ---------- Texturas ---------- */
  const T = 256;
  // kind decide el dibujo; c = colores (oscuro, medio, claro)
  const TEXTURES = [
    { id: 'water', name: 'Agua azul', kind: 'water', c: ['#4a8193', '#528c9d', '#62a0b0'] },
    { id: 'deep', name: 'Agua profunda', kind: 'water', c: ['#24546a', '#2d6379', '#3b7890'] },
    { id: 'teal', name: 'Agua turquesa', kind: 'water', c: ['#237a73', '#2d8a82', '#45a69a'] },
    { id: 'lagoon', name: 'Laguna', kind: 'water', c: ['#3f8f8a', '#4fa59c', '#73c2b3'] },
    { id: 'arctic', name: 'Agua ártica', kind: 'water', c: ['#5d8597', '#7298a8', '#9bbac6'] },
    { id: 'murky', name: 'Agua turbia', kind: 'water', c: ['#4c5e4a', '#5c6f55', '#73866a'] },
    { id: 'night', name: 'Mar nocturno', kind: 'water', c: ['#16263a', '#1f3350', '#2e4a6c'] },
    { id: 'parch', name: 'Mar de pergamino', kind: 'water', c: ['#b9a57f', '#cbb892', '#dccba8'] },
    { id: 'meadow', name: 'Pradera', kind: 'grass', c: ['#93b884', '#a9c999', '#bcd8ad'] },
    { id: 'grass', name: 'Hierba', kind: 'grass', c: ['#5f8a4c', '#729c5c', '#8db574'] },
    { id: 'forest', name: 'Bosque denso', kind: 'canopy', c: ['#2c4a37', '#3e654a', '#5a8562'] },
    { id: 'sand', name: 'Arena', kind: 'sand', c: ['#c9ad78', '#dcc48e', '#ead7a8'] },
    { id: 'dirt', name: 'Tierra', kind: 'noise', c: ['#6e5038', '#8a6a4a', '#a3825e'] },
    { id: 'field', name: 'Campo arado', kind: 'field', c: ['#6f5545', '#8c6e5c', '#a3897a'] },
    { id: 'rock', name: 'Roca', kind: 'rock', c: ['#6b6762', '#8b8780', '#a9a59d'] },
    { id: 'snow', name: 'Nieve', kind: 'noise', c: ['#d4e0e8', '#e9f0f4', '#ffffff'] },
    { id: 'ice', name: 'Hielo', kind: 'rock', c: ['#9cc4d6', '#b9d9e6', '#e2f1f7'] },
    { id: 'swamp', name: 'Pantano', kind: 'swamp', c: ['#4b5a3a', '#5f6e47', '#7d8a5b'] },
    { id: 'lava', name: 'Lava', kind: 'lava', c: ['#3a1d14', '#c2451c', '#ffb347'] },
    { id: 'wall', name: 'Muro de piedra', kind: 'wall', c: ['#4b4740', '#8a8174', '#b4ab9b'] },
    { id: 'cobble', name: 'Adoquines', kind: 'cobble', c: ['#5d574f', '#8f877b', '#b9b1a2'] },
    { id: 'wood', name: 'Madera', kind: 'wood', c: ['#5e3d26', '#85593a', '#a87650'] },
    { id: 'road', name: 'Camino de tierra', kind: 'noise', c: ['#b9a27e', '#cdb894', '#ddcbab'] },
    { id: 'jungle', name: 'Selva', kind: 'canopy', c: ['#1f4a2c', '#2f6a3c', '#4f8f4a'] },
    { id: 'dunes', name: 'Dunas', kind: 'field', c: ['#c99f63', '#dcb67a', '#ecd09c'] },
    { id: 'tundra', name: 'Tundra', kind: 'grass', c: ['#7f8c74', '#97a38a', '#b5bea6'] },
    { id: 'ash', name: 'Ceniza volcánica', kind: 'rock', c: ['#3b3936', '#55524d', '#76726b'] },
    { id: 'autumn', name: 'Bosque otoñal', kind: 'canopy', c: ['#7a3f1d', '#b0642a', '#d99a45'] },
    { id: 'parchland', name: 'Pergamino', kind: 'noise', c: ['#d9c7a0', '#e6d6b2', '#f1e6c9'] }
  ];
  const texById = id => TEXTURES.find(t => t.id === id) || TEXTURES[0];
  const isWaterTex = id => texById(id).kind === 'water';
  const meanCache = new Map();
  /** Color medio de una textura (para derivar las franjas de costa del agua). */
  function texMean(id) {
    if (meanCache.has(id)) return meanCache.get(id);
    const d = texture(id).getContext('2d').getImageData(0, 0, T, T).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4, out = toHex([r / n, g / n, b / n]);
    meanCache.set(id, out);
    return out;
  }
  const texCache = new Map();
  function paintTexture(def) {
    const cv = canvas(T, T), g = cv.getContext('2d');
    const [c0, c1, c2] = def.c.map(hex);
    const seed = hashStr(def.id);
    const img = g.createImageData(T, T), d = img.data;
    const put = (i, c) => { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
    const base = (x, y, f, contrast = 1) => { const n = fbm(x / T * f, y / T * f, seed, 5, f); const t = Math.max(0, Math.min(1, .5 + (n - .5) * 2.2 * contrast)); return t < .5 ? mix(c0, c1, t * 2) : mix(c1, c2, (t - .5) * 2); };
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = (y * T + x) * 4;
      let col;
      switch (def.kind) {
        case 'water': {
          col = base(x, y, 4, .45);
          const r = fbm(x / T * 8, y / T * 8, seed + 7, 3, 8);
          const w = Math.sin((y / T * 12 + r * 3.2) * Math.PI * 2);
          if (w > .93) col = mix(col, c2, (w - .93) * 7);
          break;
        }
        case 'rock': {
          col = base(x, y, 6, 1.1);
          const cr = Math.abs(fbm(x / T * 5, y / T * 5, seed + 3, 4, 5) - .5);
          if (cr < .025) col = mix(col, c0, .75 - cr * 18);
          break;
        }
        case 'lava': {
          const n = fbm(x / T * 6, y / T * 6, seed, 5, 6), cr = Math.abs(n - .5);
          col = cr < .05 ? mix(c2, c1, cr * 20) : cr < .09 ? mix(c1, c0, (cr - .05) * 25) : mix(c0, [20, 10, 8], Math.min(1, (cr - .09) * 4));
          break;
        }
        case 'field': {
          col = base(x, y, 4, .5);
          const f = Math.sin((x / T * 22 + fbm(x / T * 2, y / T * 2, seed + 5, 2, 2) * 1.5) * Math.PI * 2);
          if (f > .55) col = mix(col, c0, (f - .55) * 1.4);
          break;
        }
        default: col = base(x, y, def.kind === 'sand' ? 8 : 5, def.kind === 'noise' ? .8 : .6);
      }
      put(i, col);
    }
    g.putImageData(img, 0, 0);
    const R = mulberry(seed);
    // Dibuja algo repetido en las 9 copias vecinas para que la textura no tenga costuras
    const wrap = fn => { for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
    if (def.kind === 'grass') {
      const items = Array.from({ length: 420 }, () => [R() * T, R() * T, R(), R()]);
      wrap(() => { for (const [x, y, a, b] of items) { g.strokeStyle = toHex(a < .5 ? c0 : c2); g.globalAlpha = .45; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (b - .5) * 4, y - 3 - a * 4); g.stroke(); } });
    } else if (def.kind === 'sand') {
      const items = Array.from({ length: 700 }, () => [R() * T, R() * T, R()]);
      wrap(() => { for (const [x, y, a] of items) { g.fillStyle = toHex(a < .5 ? c0 : c2); g.globalAlpha = .5; g.fillRect(x, y, 1.3, 1.3); } });
    } else if (def.kind === 'swamp') {
      const items = Array.from({ length: 60 }, () => [R() * T, R() * T, 4 + R() * 12, R()]);
      wrap(() => { for (const [x, y, r] of items) { g.fillStyle = '#3d5a5a'; g.globalAlpha = .55; g.beginPath(); g.ellipse(x, y, r, r * .55, 0, 0, Math.PI * 2); g.fill(); } });
      const reeds = Array.from({ length: 160 }, () => [R() * T, R() * T, R()]);
      wrap(() => { for (const [x, y, a] of reeds) { g.strokeStyle = toHex(c0); g.globalAlpha = .7; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (a - .5) * 3, y - 5 - a * 4); g.stroke(); } });
    } else if (def.kind === 'canopy') {
      const items = Array.from({ length: 70 }, () => [R() * T, R() * T, 9 + R() * 9, R()]);
      wrap(() => {
        g.globalAlpha = 1;
        for (const [x, y, r] of items) { g.fillStyle = 'rgba(20,35,25,.45)'; g.beginPath(); g.arc(x + 3, y + 3, r, 0, 7); g.fill(); }
        for (const [x, y, r, a] of items) { g.fillStyle = toHex(mix(c1, c0, a * .5)); g.strokeStyle = toHex(mix(c0, [0, 0, 0], .35)); g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); }
        for (const [x, y, r] of items) { g.fillStyle = toHex(c2); g.globalAlpha = .55; g.beginPath(); g.arc(x - r * .3, y - r * .3, r * .45, 0, 7); g.fill(); g.globalAlpha = 1; }
      });
    } else if (def.kind === 'wall' || def.kind === 'cobble') {
      g.fillStyle = toHex(mix(c0, [0, 0, 0], .25)); g.fillRect(0, 0, T, T);
      const rows = [];
      let y = 0;
      const rowH = def.kind === 'wall' ? [26, 34] : [20, 26];
      while (y < T) { const hh = Math.min(T - y, rowH[0] + R() * (rowH[1] - rowH[0])); rows.push([y, T - y - hh < rowH[0] ? T - y : hh]); y += rows.at(-1)[1]; }
      const stones = [];
      for (const [ry, rh] of rows) {
        let x = R() * 40;
        const start = x;
        while (x < start + T) { const w = def.kind === 'wall' ? 32 + R() * 42 : 18 + R() * 14; stones.push([x, ry, Math.min(w, start + T - x), rh, R()]); x += w; }
      }
      wrap(() => {
        for (const [x, y, w, hh, a] of stones) {
          const col = mix(mix(c1, c2, a * .6), c0, R() * .3);
          g.globalAlpha = 1;
          g.fillStyle = toHex(col);
          const r = def.kind === 'wall' ? 5 : 7;
          g.beginPath(); g.roundRect(x + 1.5, y + 1.5, w - 3, hh - 3, r); g.fill();
          g.strokeStyle = toHex(mix(col, [255, 255, 255], .35)); g.lineWidth = 1.5; g.globalAlpha = .7;
          g.beginPath(); g.moveTo(x + 3, y + hh - 4); g.lineTo(x + 3, y + 3); g.lineTo(x + w - 4, y + 3); g.stroke();
          g.strokeStyle = toHex(mix(col, [0, 0, 0], .4));
          g.beginPath(); g.moveTo(x + w - 3, y + 4); g.lineTo(x + w - 3, y + hh - 3); g.lineTo(x + 4, y + hh - 3); g.stroke();
        }
      });
    } else if (def.kind === 'wood') {
      for (let x = 0; x < T; x += 32) { g.strokeStyle = toHex(c0); g.globalAlpha = .9; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, T); g.stroke(); }
      const items = Array.from({ length: 50 }, () => [Math.floor(R() * 8) * 32, R() * T]);
      wrap(() => { for (const [x, y] of items) { g.strokeStyle = toHex(c0); g.globalAlpha = .8; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 32, y); g.stroke(); } });
    }
    g.globalAlpha = 1;
    return cv;
  }
  /** Textura (canvas 256×256) con ajuste opcional de tono, saturación y brillo. */
  function texture(id, adj) {
    const key = id + (adj ? `|${adj.hue || 0}|${adj.sat || 0}|${adj.bright || 0}` : '');
    if (texCache.has(key)) return texCache.get(key);
    let cv;
    if (adj && (adj.hue || adj.sat || adj.bright)) {
      cv = canvas(T, T);
      const g = cv.getContext('2d');
      g.drawImage(texture(id), 0, 0);
      const img = g.getImageData(0, 0, T, T), d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const [hh, s, l] = rgb2hsl([d[i], d[i + 1], d[i + 2]]);
        const o = hsl2rgb([(hh + (adj.hue || 0) / 360 + 1) % 1, Math.max(0, Math.min(1, s * (1 + (adj.sat || 0) / 100))), Math.max(0, Math.min(1, l + (adj.bright || 0) / 200))]);
        d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
      }
      g.putImageData(img, 0, 0);
    } else cv = paintTexture(texById(id));
    texCache.set(key, cv);
    return cv;
  }
  /** Patrón para rellenar o trazar, anclado al mundo (escala en %, rotación en grados). */
  function pattern(g, id, { scale = 100, rot = 0, adj, flipX, flipY } = {}) {
    const p = g.createPattern(texture(id, adj), 'repeat');
    const s = Math.max(.05, scale / 100);
    p.setTransform(new DOMMatrix().rotateSelf(rot).scaleSelf(s * (flipX ? -1 : 1), s * (flipY ? -1 : 1)));
    return p;
  }

  /* ---------- Estampas ---------- */
  const OUT = '#3b2a20';
  // Dibuja varios círculos como una sola nube con contorno (las líneas internas quedan tapadas)
  function blob(g, circles, fill, stroke, lw) {
    g.lineWidth = lw * 2; g.strokeStyle = stroke; g.lineJoin = 'round';
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = fill;
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  }
  function poly(g, pts, fill, stroke, lw) {
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
  }
  function peak(g, cx, base, pw, ph, R, cols, lw, snow) {
    const ax = cx + (R() - .5) * pw * .18, ay = base - ph;
    const L = cx - pw / 2, Rt = cx + pw / 2;
    // Cresta irregular
    const ridgeL = [[L, base]], ridgeR = [];
    for (let i = 1; i < 4; i++) { const t = i / 4; ridgeL.push([L + (ax - L) * t + (R() - .5) * pw * .05, base - ph * t * (0.85 + R() * .25)]); }
    for (let i = 1; i < 4; i++) { const t = i / 4; ridgeR.push([ax + (Rt - ax) * t + (R() - .5) * pw * .05, ay + ph * t * (0.85 + R() * .2)]); }
    const outline = [...ridgeL, [ax, ay], ...ridgeR, [Rt, base]];
    poly(g, outline, cols[1], null);
    // Cara clara (izquierda) separada por una línea en zigzag que baja desde la cima
    const split = [[ax, ay]];
    let sx = ax;
    for (let i = 1; i <= 4; i++) { sx += pw * (.02 + R() * .05) * (i % 2 ? 1 : -.6); split.push([sx, ay + ph * i / 4]); }
    poly(g, [...ridgeL, [ax, ay], ...split.slice(1), [split.at(-1)[0], base]], cols[2], null);
    g.save(); g.beginPath(); outline.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.clip();
    // Sombreado: trazos oscuros en la cara derecha
    g.strokeStyle = cols[0]; g.lineWidth = lw * .9; g.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const t = .25 + R() * .6; const x0 = ax + (Rt - ax) * (t * .6); const y0 = ay + ph * t * .7; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + pw * (.06 + R() * .08), y0 + ph * (.12 + R() * .15)); g.stroke(); }
    if (snow) {
      const sh = ph * (.28 + R() * .12);
      poly(g, [[ax, ay - 2], [ax - pw * .5 * sh / ph * 1.1, ay + sh], [ax - pw * .08, ay + sh * .75], [ax + pw * .02, ay + sh * 1.05], [ax + pw * .12, ay + sh * .7], [ax + pw * .5 * sh / ph, ay + sh]], snow, null);
    }
    g.restore();
    g.strokeStyle = cols[3]; g.lineWidth = lw; poly(g, outline, null, cols[3], lw);
    g.beginPath(); split.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = cols[0]; g.lineWidth = lw * .8; g.stroke();
  }
  /** Árbol de perfil: tronco con raíces y ramas, copa por capas (sombra, tono medio y luces) con hojas sueltas. */
  function sideTree(g, x, base, s, R, cols, lw) {
    // Sombra en el suelo
    g.fillStyle = 'rgba(40,30,20,.22)'; g.beginPath(); g.ellipse(x + s * .06, base - s * .01, s * .26, s * .05, 0, 0, 7); g.fill();
    // Tronco con raíces y dos ramas
    const tw = s * .075;
    g.fillStyle = cols.trunk; g.strokeStyle = OUT; g.lineWidth = lw; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x - tw * 1.9, base); g.quadraticCurveTo(x - tw * .9, base - s * .04, x - tw, base - s * .2);
    g.lineTo(x - tw * .8, base - s * .5); g.lineTo(x + tw * .8, base - s * .5); g.lineTo(x + tw, base - s * .2);
    g.quadraticCurveTo(x + tw * .9, base - s * .04, x + tw * 1.9, base); g.closePath(); g.fill(); g.stroke();
    g.lineCap = 'round';
    for (const d of [-1, 1]) { g.lineWidth = tw * .8; g.strokeStyle = OUT; g.beginPath(); g.moveTo(x, base - s * .38); g.quadraticCurveTo(x + d * s * .1, base - s * .45, x + d * s * .17, base - s * .56); g.stroke(); g.lineWidth = tw * .45; g.strokeStyle = cols.trunk; g.stroke(); }
    g.strokeStyle = 'rgba(40,25,15,.45)'; g.lineWidth = lw * .6; g.beginPath(); g.moveTo(x + tw * .3, base - s * .05); g.lineTo(x + tw * .2, base - s * .42); g.stroke();
    // Copa: grupos de lóbulos irregulares
    const cy = base - s * .66, circles = [];
    const n = 7 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R() * .4; circles.push([x + Math.cos(a) * s * (.2 + R() * .05), cy + Math.sin(a) * s * (.15 + R() * .04) - s * .02, s * (.13 + R() * .07)]); }
    circles.push([x - s * .05, cy - s * .08, s * .2], [x + s * .07, cy + s * .02, s * .19]);
    blob(g, circles, cols.leaf, OUT, lw);
    const dark = mixHex(cols.leaf, '#10231a', .35);
    g.save();
    g.beginPath(); for (const [cx, cy2, r] of circles) { g.moveTo(cx + r, cy2); g.arc(cx, cy2, r, 0, 7); } g.clip();
    // Sombra hacia abajo a la derecha
    g.fillStyle = dark;
    for (const [cx, cy2, r] of circles) { g.beginPath(); g.arc(cx + r * .35, cy2 + r * .45, r * .8, 0, 7); g.fill(); }
    g.fillStyle = cols.leaf;
    for (const [cx, cy2, r] of circles) { g.beginPath(); g.arc(cx - r * .12, cy2 - r * .12, r * .72, 0, 7); g.fill(); }
    // Luces y hojas
    g.fillStyle = cols.light;
    for (const [cx, cy2, r] of circles) if (cy2 < cy + s * .04) { g.beginPath(); g.arc(cx - r * .3, cy2 - r * .32, r * .42, 0, 7); g.fill(); }
    g.strokeStyle = mixHex(cols.leaf, '#0d1f16', .5); g.lineWidth = lw * .7;
    for (let i = 0; i < 14; i++) { const a = R() * Math.PI * 2, rr = R() * s * .26, px = x + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * .8; g.beginPath(); g.arc(px, py, s * .03, Math.PI * .15, Math.PI * .85); g.stroke(); }
    g.fillStyle = mixHex(cols.light, '#ffffff', .35);
    for (let i = 0; i < 8; i++) { const a = R() * Math.PI * 2, rr = R() * s * .2; g.beginPath(); g.arc(x - s * .06 + Math.cos(a) * rr, cy - s * .08 + Math.sin(a) * rr * .7, s * .018, 0, 7); g.fill(); }
    g.restore();
  }
  function pine(g, x, base, s, R, cols, lw) {
    g.fillStyle = cols.trunk; g.strokeStyle = OUT; g.lineWidth = lw;
    g.beginPath(); g.rect(x - s * .05, base - s * .18, s * .1, s * .18); g.fill(); g.stroke();
    const tiers = 3;
    for (let i = 0; i < tiers; i++) {
      const tb = base - s * .12 - i * s * .24, tw = s * (.42 - i * .1), th = s * .42;
      poly(g, [[x - tw / 2, tb], [x, tb - th], [x + tw / 2, tb]], cols.leaf, OUT, lw);
      poly(g, [[x, tb - th], [x + tw / 2, tb], [x + tw * .05, tb]], cols.dark, null);
      g.strokeStyle = OUT; g.lineWidth = lw; poly(g, [[x - tw / 2, tb], [x, tb - th], [x + tw / 2, tb]], null, OUT, lw);
    }
  }
  /** Casa de perfil: muro con entramado, tejado con tejas, chimenea, puerta y ventanas. */
  function sideHouse(g, x, base, w, hh, R, lw, roofCol) {
    const wall = ['#e8dcc2', '#dccba8', '#efe4cc', '#e4d2b4'][Math.floor(R() * 4)];
    g.fillStyle = wall; g.strokeStyle = OUT; g.lineWidth = lw;
    g.beginPath(); g.rect(x - w / 2, base - hh, w, hh); g.fill(); g.stroke();
    // Sombra del lado derecho y entramado de madera
    g.fillStyle = 'rgba(70,45,25,.16)'; g.fillRect(x + w * .18, base - hh, w * .32, hh);
    if (R() < .6) { g.strokeStyle = 'rgba(90,60,38,.75)'; g.lineWidth = lw * .7; g.beginPath(); g.moveTo(x - w / 2, base - hh * .55); g.lineTo(x + w / 2, base - hh * .55); g.moveTo(x - w * .5, base - hh); g.lineTo(x - w * .2, base - hh * .55); g.moveTo(x + w * .5, base - hh); g.lineTo(x + w * .2, base - hh * .55); g.stroke(); }
    // Chimenea
    if (R() < .7) { const cx = x + w * (R() < .5 ? -.3 : .28); g.fillStyle = '#9a8a7a'; g.strokeStyle = OUT; g.lineWidth = lw; g.beginPath(); g.rect(cx - w * .06, base - hh - w * .5, w * .12, w * .32); g.fill(); g.stroke(); }
    const top = [x, base - hh - w * .55];
    poly(g, [[x - w * .62, base - hh], top, [x + w * .62, base - hh]], roofCol, OUT, lw);
    poly(g, [top, [x + w * .62, base - hh], [x + w * .05, base - hh]], mixHex(roofCol, '#000000', .18), null);
    g.strokeStyle = mixHex(roofCol, '#000000', .35); g.lineWidth = lw * .55;
    for (let i = 1; i < 4; i++) { const t = i / 4, yy = top[1] + (base - hh - top[1]) * t, half = w * .62 * t; g.beginPath(); g.moveTo(x - half, yy); g.lineTo(x + half, yy); g.stroke(); }
    poly(g, [[x - w * .62, base - hh], top, [x + w * .62, base - hh]], null, OUT, lw);
    // Puerta y ventanas
    g.fillStyle = '#5b4030'; g.strokeStyle = OUT; g.lineWidth = lw * .7;
    g.beginPath(); g.rect(x - w * .12, base - hh * .55, w * .24, hh * .55); g.fill(); g.stroke();
    g.fillStyle = '#f3d28a';
    for (const wx of [x - w * .34, x + w * .22]) { g.beginPath(); g.rect(wx, base - hh * .8, w * .13, w * .13); g.fill(); g.stroke(); g.beginPath(); g.moveTo(wx + w * .065, base - hh * .8); g.lineTo(wx + w * .065, base - hh * .8 + w * .13); g.stroke(); }
  }
  const ROOFS = ['#a8533d', '#8e3d33', '#6f7f92', '#9b6b45', '#58677a'];
  /**
   * Tejados vistos desde arriba, variados según la variante: a dos aguas, a cuatro aguas, en L, de paja, torre
   * cónica y en cruz; tejas de barro, pizarra, madera o cobre, con chimenea en algunos.
   */
  const ROOF_TOP = [['#b0623f', '#c47a52'], ['#8e4a35', '#a65d44'], ['#5f6e80', '#75869a'], ['#7d5a3c', '#946f4c'], ['#c9a35a', '#dcb86e'], ['#5d8a78', '#73a08c'], ['#9a5640', '#b26a50']];
  function roofTop(g, w, h, R, v = 0) {
    const style = v % 6, [c1] = ROOF_TOP[style === 3 ? 4 : (Math.floor(v / 6) + style * 3) % ROOF_TOP.length], lw = w * .022;
    const dark = mixHex(c1, '#000000', .25), light = mixHex(c1, '#ffffff', .16), line = mixHex(c1, '#000000', .45);
    const x = w * .06, y = h * .1, rw = w * .88, rh = h * .8;
    const edge = () => { g.strokeStyle = '#2f2219'; g.lineWidth = lw; };
    const tiles = (x0, y0, x1, y1, vertical = true, n = 8) => { g.strokeStyle = line; g.lineWidth = lw * .5; for (let i = 1; i < n; i++) { g.beginPath(); if (vertical) { const xx = x0 + (x1 - x0) * i / n; g.moveTo(xx, y0); g.lineTo(xx, y1); } else { const yy = y0 + (y1 - y0) * i / n; g.moveTo(x0, yy); g.lineTo(x1, yy); } g.stroke(); } };
    // Sombra del edificio
    g.fillStyle = 'rgba(30,22,16,.28)'; g.fillRect(x + w * .04, y + h * .06, rw, rh);
    if (style === 0) { // dos aguas
      g.fillStyle = light; g.fillRect(x, y, rw, rh / 2); g.fillStyle = dark; g.fillRect(x, y + rh / 2, rw, rh / 2);
      tiles(x, y, x + rw, y + rh, true, 9); edge(); g.strokeRect(x, y, rw, rh); g.beginPath(); g.moveTo(x, y + rh / 2); g.lineTo(x + rw, y + rh / 2); g.stroke();
    } else if (style === 1) { // cuatro aguas
      const r0 = [x + rh * .45, y + rh / 2], r1 = [x + rw - rh * .45, y + rh / 2];
      poly(g, [[x, y], [x + rw, y], r1, r0], light, null); poly(g, [[x, y + rh], [x + rw, y + rh], r1, r0], dark, null);
      poly(g, [[x, y], r0, [x, y + rh]], c1, null); poly(g, [[x + rw, y], r1, [x + rw, y + rh]], mixHex(c1, '#000000', .12), null);
      edge(); g.strokeRect(x, y, rw, rh); g.beginPath(); g.moveTo(x, y); g.lineTo(...r0); g.lineTo(x, y + rh); g.moveTo(x + rw, y); g.lineTo(...r1); g.lineTo(x + rw, y + rh); g.moveTo(...r0); g.lineTo(...r1); g.stroke();
    } else if (style === 2) { // en L
      const a = [x, y, rw, rh * .5], b = [x + rw * .58, y, rw * .42, rh];
      g.fillStyle = light; g.fillRect(a[0], a[1], a[2], a[3] / 2); g.fillStyle = dark; g.fillRect(a[0], a[1] + a[3] / 2, a[2], a[3] / 2);
      g.fillStyle = c1; g.fillRect(b[0], b[1], b[2] / 2, b[3]); g.fillStyle = mixHex(c1, '#000000', .2); g.fillRect(b[0] + b[2] / 2, b[1], b[2] / 2, b[3]);
      tiles(a[0], a[1], b[0], a[1] + a[3], true, 6); tiles(b[0], b[1] + rh * .5, b[0] + b[2], b[1] + b[3], false, 4);
      edge(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rw, y); g.lineTo(x + rw, y + rh); g.lineTo(b[0], y + rh); g.lineTo(b[0], y + rh * .5); g.lineTo(x, y + rh * .5); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(x, y + rh * .25); g.lineTo(b[0] + b[2] / 2, y + rh * .25); g.moveTo(b[0] + b[2] / 2, y + rh * .25); g.lineTo(b[0] + b[2] / 2, y + rh); g.stroke();
    } else if (style === 3) { // paja
      g.beginPath(); g.roundRect(x, y, rw, rh, rh * .35); g.fillStyle = c1; g.fill();
      g.save(); g.clip(); g.fillStyle = mixHex(c1, '#000000', .2); g.fillRect(x, y + rh / 2, rw, rh / 2);
      g.strokeStyle = mixHex(c1, '#4a3518', .5); g.lineWidth = lw * .45;
      for (let i = 0; i < 46; i++) { const px = x + R() * rw, py = y + R() * rh; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (R() - .5) * w * .03, py + (py < y + rh / 2 ? -1 : 1) * h * .1); g.stroke(); }
      g.restore(); edge(); g.beginPath(); g.roundRect(x, y, rw, rh, rh * .35); g.stroke(); g.beginPath(); g.moveTo(x + rh * .3, y + rh / 2); g.lineTo(x + rw - rh * .3, y + rh / 2); g.stroke();
    } else if (style === 4) { // torre cónica
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * .44;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = c1; g.fill();
      g.save(); g.clip(); g.fillStyle = dark; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, -.3, Math.PI * .9); g.fill();
      g.strokeStyle = line; g.lineWidth = lw * .5; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); }
      for (const k of [.4, .7]) { g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.stroke(); }
      g.restore(); edge(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); g.fillStyle = '#d8b25a'; g.beginPath(); g.arc(cx, cy, r * .1, 0, 7); g.fill(); g.stroke();
    } else { // en cruz
      g.fillStyle = light; g.fillRect(x, y + rh * .25, rw, rh * .25); g.fillStyle = dark; g.fillRect(x, y + rh * .5, rw, rh * .25);
      const bx = x + rw * .36, bw = rw * .28;
      g.fillStyle = c1; g.fillRect(bx, y, bw / 2, rh); g.fillStyle = mixHex(c1, '#000000', .2); g.fillRect(bx + bw / 2, y, bw / 2, rh);
      tiles(x, y + rh * .25, bx, y + rh * .75, true, 4); tiles(bx + bw, y + rh * .25, x + rw, y + rh * .75, true, 4);
      edge(); g.beginPath(); g.moveTo(x, y + rh * .25); g.lineTo(bx, y + rh * .25); g.lineTo(bx, y); g.lineTo(bx + bw, y); g.lineTo(bx + bw, y + rh * .25); g.lineTo(x + rw, y + rh * .25); g.lineTo(x + rw, y + rh * .75); g.lineTo(bx + bw, y + rh * .75); g.lineTo(bx + bw, y + rh); g.lineTo(bx, y + rh); g.lineTo(bx, y + rh * .75); g.lineTo(x, y + rh * .75); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(x, y + rh / 2); g.lineTo(x + rw, y + rh / 2); g.moveTo(bx + bw / 2, y); g.lineTo(bx + bw / 2, y + rh); g.stroke();
    }
    // Chimenea en algunos tejados
    if (style !== 4 && R() < .55) { const cx = x + rw * (.15 + R() * .7), cy = y + rh * (R() < .5 ? .22 : .7); g.fillStyle = '#8f8172'; g.strokeStyle = '#2f2219'; g.lineWidth = lw * .8; g.beginPath(); g.rect(cx - w * .04, cy - h * .07, w * .08, h * .14); g.fill(); g.stroke(); g.fillStyle = '#3a2e26'; g.fillRect(cx - w * .02, cy - h * .035, w * .04, h * .07); }
  }
  const STAMPS = [
    { id: 'mountain', name: 'Montaña marrón', size: 120, aspect: 1.45, draw(g, w, h, R, v) {
      const lw = w * .012, n = 1 + (v % 3);
      const cols = ['#6e4630', '#a07255', '#c49a78', OUT];
      const ps = Array.from({ length: n }, (_, i) => ({ cx: w * (.5 + (i - (n - 1) / 2) * .26 + (R() - .5) * .06), pw: w * (.45 + R() * .2) * (n === 1 ? 1.5 : 1), ph: h * (.5 + R() * .35) }))
        .sort((a, b) => a.ph - b.ph);
      if (n > 1) ps[ps.length - 1].ph = h * .86;
      for (const p of ps) peak(g, p.cx, h * .97, Math.min(p.pw, w * .94), Math.min(p.ph, h * .92), R, cols, lw, null);
    } },
    { id: 'snowmtn', name: 'Montaña nevada', size: 120, aspect: 1.45, draw(g, w, h, R, v) {
      const lw = w * .012, n = 1 + (v % 3);
      const cols = ['#4e5868', '#7d8798', '#a6afbd', '#2c3440'];
      const ps = Array.from({ length: n }, (_, i) => ({ cx: w * (.5 + (i - (n - 1) / 2) * .26 + (R() - .5) * .06), pw: w * (.45 + R() * .2) * (n === 1 ? 1.5 : 1), ph: h * (.5 + R() * .35) })).sort((a, b) => a.ph - b.ph);
      if (n > 1) ps[ps.length - 1].ph = h * .86;
      for (const p of ps) peak(g, p.cx, h * .97, Math.min(p.pw, w * .94), Math.min(p.ph, h * .92), R, cols, lw, '#f4f8fb');
    } },
    { id: 'volcano', name: 'Volcán', size: 130, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .012, base = h * .97, top = h * (.38 + R() * .1), cw = w * (.12 + R() * .06);
      const L = w * .05, Rt = w * .95, cx = w * (.5 + (R() - .5) * .06);
      poly(g, [[L, base], [cx - cw, top], [cx + cw, top], [Rt, base]], '#6b4a3d', OUT, lw);
      poly(g, [[L, base], [cx - cw, top], [cx - cw * .2, top], [cx - w * .05, base]], '#8d6655', null);
      g.strokeStyle = '#e2572b'; g.lineWidth = lw * 2.2; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) { g.beginPath(); let x = cx + (R() - .5) * cw * 1.4, y = top; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - .5) * w * .08; y += (base - top) * .18; g.lineTo(x, y); } g.stroke(); }
      poly(g, [[cx - cw, top], [cx + cw, top], [cx + cw * .7, top + lw * 3], [cx - cw * .7, top + lw * 3]], '#ff9a3c', OUT, lw);
      g.fillStyle = 'rgba(110,105,100,.75)';
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(cx + (R() - .5) * cw * 2, top - h * (.06 + i * .07), w * (.05 + R() * .04), 0, 7); g.fill(); }
    } },
    { id: 'hills', name: 'Colinas', size: 90, aspect: 2, draw(g, w, h, R) {
      const lw = w * .012, n = 2 + Math.floor(R() * 2);
      for (let i = 0; i < n; i++) {
        const cx = w * (.25 + i / Math.max(1, n - 1) * .5 + (R() - .5) * .08), rw = w * (.24 + R() * .1), rh = h * (.45 + R() * .35);
        g.beginPath(); g.ellipse(cx, h * .96, rw, rh, 0, Math.PI, 0); g.closePath();
        g.fillStyle = ['#8fae6c', '#9cbb79', '#a8c483'][i % 3]; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
        g.save(); g.clip();
        g.fillStyle = 'rgba(60,80,40,.25)'; g.beginPath(); g.ellipse(cx + rw * .45, h * .96, rw * .7, rh * 1.05, 0, Math.PI, 0); g.fill();
        g.restore();
        g.strokeStyle = 'rgba(60,70,40,.6)'; g.lineWidth = lw * .8;
        for (let k = 0; k < 2; k++) { g.beginPath(); g.ellipse(cx - rw * .1, h * .96, rw * (.55 - k * .2), rh * (.6 - k * .2), 0, Math.PI * 1.15, Math.PI * 1.5); g.stroke(); }
      }
    } },
    { id: 'rocks', name: 'Rocas', size: 40, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .025, n = 2 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const cx = w * (.2 + R() * .6), r = w * (.12 + R() * .12), base = h * .95;
        const pts = Array.from({ length: 7 }, (_, k) => { const a = Math.PI + k / 6 * Math.PI; const rr = r * (.75 + R() * .35); return [cx + Math.cos(a) * rr, Math.min(base, base + Math.sin(a) * rr * 1.1)]; });
        poly(g, pts, '#8d8a84', OUT, lw);
        poly(g, [pts[0], pts[1], pts[2], pts[3], [cx, base]], '#a9a69f', null);
        poly(g, pts, null, OUT, lw);
      }
    } },
    { id: 'tree', name: 'Árbol', size: 34, aspect: .85, draw(g, w, h, R) {
      const greens = [['#5d8a4e', '#86b16f'], ['#4e7a45', '#79a463'], ['#6f9550', '#9cbf76'], ['#3f6b48', '#6c9a6a']][Math.floor(R() * 4)];
      sideTree(g, w / 2, h * .98, Math.min(w * 1.1, h), R, { trunk: '#7a5236', leaf: greens[0], light: greens[1] }, w * .03);
    } },
    { id: 'pine', name: 'Pino', size: 30, aspect: .7, draw(g, w, h, R) {
      const c = [['#3d6b4a', '#2c5038'], ['#4a7a52', '#335c3d'], ['#365f4c', '#26463a']][Math.floor(R() * 3)];
      pine(g, w / 2, h * .98, h * .98, R, { trunk: '#6b4a32', leaf: c[0], dark: c[1] }, w * .035);
    } },
    { id: 'palm', name: 'Palmera', size: 34, aspect: .8, draw(g, w, h, R) {
      const lw = w * .03, bx = w * .5, base = h * .98, tx = w * (.45 + R() * .2), ty = h * .3;
      g.strokeStyle = OUT; g.lineWidth = lw * 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(bx, base); g.quadraticCurveTo(bx - w * .1, h * .6, tx, ty); g.stroke();
      g.strokeStyle = '#9b7550'; g.lineWidth = lw * 2.4; g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i - 2.5) * .55 + (R() - .5) * .2, L = w * (.38 + R() * .1);
        const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * .7 + L * .3;
        g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * L * .6, ty + Math.sin(a) * L * .6 - L * .15, ex, ey);
        g.quadraticCurveTo(tx + Math.cos(a) * L * .5, ty + Math.sin(a) * L * .5, tx, ty);
        g.fillStyle = i % 2 ? '#5f9a4c' : '#4f8740'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw * .8; g.stroke();
      }
    } },
    { id: 'forest', name: 'Bosque', size: 110, aspect: 1.5, draw(g, w, h, R) {
      const rows = 3, trees = [];
      for (let r = 0; r < rows; r++) { const n = 4 + Math.floor(R() * 2) - r % 2; for (let i = 0; i < n; i++) trees.push([w * (.12 + (i + (r % 2) * .5) / n * .78 + (R() - .5) * .05), h * (.55 + r * .2 + (R() - .5) * .04), R() < .35]); }
      trees.sort((a, b) => a[1] - b[1]);
      const s = h * .5;
      for (const [x, y, isPine] of trees) {
        if (isPine) pine(g, x, y, s * .9, R, { trunk: '#6b4a32', leaf: '#3d6b4a', dark: '#2c5038' }, w * .008);
        else sideTree(g, x, y, s, R, { trunk: '#7a5236', leaf: ['#5d8a4e', '#4e7a45', '#6f9550'][Math.floor(R() * 3)], light: '#8ab673' }, w * .008);
      }
    } },
    { id: 'canopy', name: 'Copa de árbol (cenital)', size: 36, aspect: 1, draw(g, w, h, R) {
      const lw = w * .025, cx = w / 2, cy = h / 2, rr = w * .3;
      const base = ['#3f6b55', '#4a7a5e', '#36604d', '#56835f', '#5b7d3f', '#6e8a46'][Math.floor(R() * 6)];
      const n = 7 + Math.floor(R() * 4), circles = [[cx, cy, rr * .8]];
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R() * .3; circles.push([cx + Math.cos(a) * rr * .62, cy + Math.sin(a) * rr * .62, rr * (.42 + R() * .14)]); }
      g.fillStyle = 'rgba(25,30,20,.3)'; for (const [x, y, r] of circles) { g.beginPath(); g.arc(x + w * .06, y + h * .07, r, 0, 7); g.fill(); }
      blob(g, circles, base, '#203a2e', lw);
      g.save(); g.beginPath(); for (const [x, y, r] of circles) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.clip();
      g.fillStyle = mixHex(base, '#0f2018', .3); for (const [x, y, r] of circles) { g.beginPath(); g.arc(x + r * .3, y + r * .35, r * .75, 0, 7); g.fill(); }
      g.fillStyle = base; for (const [x, y, r] of circles) { g.beginPath(); g.arc(x - r * .1, y - r * .1, r * .66, 0, 7); g.fill(); }
      g.restore();
      g.fillStyle = mixHex(base, '#ffffff', .18);
      for (const [x, y, r] of circles.slice(1, 5)) { g.beginPath(); g.arc(x - r * .2, y - r * .2, r * .55, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(25,45,35,.55)'; g.lineWidth = lw * .7;
      for (const [x, y, r] of circles.slice(1)) { g.beginPath(); g.arc(x, y, r * .7, Math.PI * .1, Math.PI * .9); g.stroke(); }
    } },
    { id: 'house', name: 'Tejado (cenital)', size: 26, aspect: 1.6, draw(g, w, h, R, v) { roofTop(g, w, h, R, v); } },
    { id: 'village', name: 'Aldea', size: 70, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .01, n = 3 + Math.floor(R() * 3), hs = [];
      for (let i = 0; i < n; i++) hs.push([w * (.15 + R() * .7), h * (.62 + R() * .32), w * (.14 + R() * .06)]);
      hs.sort((a, b) => a[1] - b[1]);
      for (const [x, base, hw] of hs) sideHouse(g, x, base, hw, hw * .7, R, lw, ROOFS[Math.floor(R() * ROOFS.length)]);
    } },
    { id: 'city', name: 'Ciudad', size: 120, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .009, base = h * .96;
      const hs = [];
      for (let i = 0; i < 9; i++) hs.push([w * (.14 + R() * .72), h * (.45 + R() * .28), w * (.09 + R() * .05)]);
      hs.sort((a, b) => a[1] - b[1]);
      for (const [x, b2, hw] of hs) sideHouse(g, x, b2, hw, hw * (.7 + R() * .6), R, lw, ROOFS[Math.floor(R() * ROOFS.length)]);
      // Muralla
      g.fillStyle = '#b8ab95'; g.strokeStyle = OUT; g.lineWidth = lw;
      g.beginPath(); g.rect(w * .06, base - h * .2, w * .88, h * .2); g.fill(); g.stroke();
      for (let x = w * .06; x < w * .93; x += w * .05) { g.fillStyle = '#b8ab95'; g.beginPath(); g.rect(x, base - h * .25, w * .03, h * .05); g.fill(); g.stroke(); }
      for (const tx of [w * .08, w * .9]) { g.fillStyle = '#a99c86'; g.beginPath(); g.rect(tx - w * .05, base - h * .42, w * .1, h * .42); g.fill(); g.stroke(); poly(g, [[tx - w * .065, base - h * .42], [tx, base - h * .62], [tx + w * .065, base - h * .42]], '#8e3d33', OUT, lw); }
      g.fillStyle = '#4a3428'; g.beginPath(); g.arc(w / 2, base - h * .06, w * .04, Math.PI, 0); g.rect(w / 2 - w * .04, base - h * .06, w * .08, h * .06); g.fill();
    } },
    { id: 'castle', name: 'Castillo', size: 90, aspect: 1.25, draw(g, w, h, R) {
      const lw = w * .012, base = h * .97, stone = ['#c9bda6', '#b7aa92', '#d3c8b4'][Math.floor(R() * 3)], roof = ['#8e3d33', '#4f6b8a', '#6a4f7a'][Math.floor(R() * 3)];
      const wallTop = base - h * (.35 + R() * .08);
      g.fillStyle = stone; g.strokeStyle = OUT; g.lineWidth = lw;
      g.beginPath(); g.rect(w * .18, wallTop, w * .64, base - wallTop); g.fill(); g.stroke();
      for (let x = w * .18; x < w * .8; x += w * .07) { g.beginPath(); g.rect(x, wallTop - h * .05, w * .04, h * .05); g.fill(); g.stroke(); }
      const tower = (tx, tw, th, cone) => {
        const top = base - th;
        g.fillStyle = mixHex(stone, '#000000', .06); g.beginPath(); g.rect(tx - tw / 2, top, tw, th); g.fill(); g.stroke();
        g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(tx + tw * .1, top, tw * .4, th);
        if (cone) { poly(g, [[tx - tw * .62, top], [tx, top - tw * 1.2], [tx + tw * .62, top]], roof, OUT, lw); g.strokeStyle = OUT; g.beginPath(); g.moveTo(tx, top - tw * 1.2); g.lineTo(tx, top - tw * 1.55); g.stroke(); poly(g, [[tx, top - tw * 1.55], [tx + tw * .4, top - tw * 1.45], [tx, top - tw * 1.35]], '#d9a33b', OUT, lw * .6); }
        else for (let x = tx - tw / 2; x < tx + tw / 2 - 1; x += tw / 3) { g.fillStyle = stone; g.beginPath(); g.rect(x, top - h * .04, tw / 6, h * .04); g.fill(); g.stroke(); }
        g.fillStyle = '#3d2c22'; g.fillRect(tx - tw * .08, top + th * .2, tw * .16, th * .12);
      };
      const cone = R() < .7;
      tower(w * .17, w * .16, h * (.55 + R() * .1), cone);
      tower(w * .83, w * .16, h * (.55 + R() * .1), cone);
      tower(w * .5, w * .2, h * (.7 + R() * .08), true);
      g.fillStyle = '#3d2c22'; g.beginPath(); g.arc(w / 2, base - h * .1, w * .06, Math.PI, 0); g.rect(w / 2 - w * .06, base - h * .1, w * .12, h * .1); g.fill();
    } },
    { id: 'tower', name: 'Torre', size: 60, aspect: .55, draw(g, w, h, R) {
      const lw = w * .025, base = h * .98, tw = w * .5, top = base - h * (.55 + R() * .1), tx = w / 2;
      const stone = ['#c9bda6', '#9c968c', '#b7aa92'][Math.floor(R() * 3)];
      g.fillStyle = stone; g.strokeStyle = OUT; g.lineWidth = lw;
      g.beginPath(); g.moveTo(tx - tw * .55, base); g.lineTo(tx - tw / 2, top); g.lineTo(tx + tw / 2, top); g.lineTo(tx + tw * .55, base); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(tx + tw * .05, top, tw * .45, base - top);
      if (R() < .6) poly(g, [[tx - tw * .65, top], [tx, top - tw * 1.1], [tx + tw * .65, top]], ['#8e3d33', '#4f6b8a', '#5d4a7a'][Math.floor(R() * 3)], OUT, lw);
      else for (let x = tx - tw / 2; x < tx + tw / 2 - 1; x += tw / 3) { g.fillStyle = stone; g.beginPath(); g.rect(x, top - h * .05, tw / 6, h * .05); g.fill(); g.stroke(); }
      g.fillStyle = '#f3d28a'; g.fillRect(tx - tw * .1, top + (base - top) * .2, tw * .2, tw * .25);
      g.fillStyle = '#3d2c22'; g.beginPath(); g.arc(tx, base - tw * .3, tw * .16, Math.PI, 0); g.rect(tx - tw * .16, base - tw * .3, tw * .32, tw * .3); g.fill();
    } },
    { id: 'temple', name: 'Templo', size: 70, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .012, base = h * .97, marble = ['#ece5d6', '#e3d9c4', '#f2ede2'][Math.floor(R() * 3)];
      g.fillStyle = marble; g.strokeStyle = OUT; g.lineWidth = lw;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.rect(w * (.08 + i * .03), base - h * (.06 + i * .06), w * (.84 - i * .06), h * .06); g.fill(); g.stroke(); }
      const colTop = base - h * .68, colBase = base - h * .18, n = 4 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) { const x = w * (.2 + i / (n - 1) * .6); g.beginPath(); g.rect(x - w * .03, colTop, w * .06, colBase - colTop); g.fill(); g.stroke(); g.strokeStyle = 'rgba(60,40,30,.35)'; g.beginPath(); g.moveTo(x, colTop + 3); g.lineTo(x, colBase - 3); g.stroke(); g.strokeStyle = OUT; }
      g.beginPath(); g.rect(w * .12, colTop - h * .07, w * .76, h * .07); g.fill(); g.stroke();
      poly(g, [[w * .1, colTop - h * .07], [w / 2, colTop - h * .27], [w * .9, colTop - h * .07]], marble, OUT, lw);
      g.beginPath(); g.arc(w / 2, colTop - h * .14, w * .03, 0, 7); g.fillStyle = '#c9a24a'; g.fill(); g.stroke();
    } },
    { id: 'ruins', name: 'Ruinas', size: 60, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .014, base = h * .96, stone = '#a8a196';
      g.strokeStyle = OUT; g.lineWidth = lw;
      const n = 3 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const x = w * (.15 + i / (n - 1) * .7), ch = h * (.25 + R() * .55), cw = w * .07;
        poly(g, [[x - cw / 2, base], [x - cw / 2, base - ch], [x - cw * .1, base - ch - h * .05 * R()], [x + cw / 2, base - ch + h * .04], [x + cw / 2, base]], stone, OUT, lw);
        g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x, base - ch + h * .04, cw / 2, ch - h * .04);
      }
      for (let i = 0; i < 4; i++) { const x = w * (.1 + R() * .8); g.fillStyle = stone; g.beginPath(); g.roundRect(x, base - h * .06, w * .09, h * .06, 3); g.fill(); g.stroke(); }
      g.fillStyle = '#6f9550'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(w * (.1 + R() * .8), base - h * .02, w * .025, 0, 7); g.fill(); }
    } },
    { id: 'ship', name: 'Barco', size: 50, aspect: 1.1, draw(g, w, h, R) {
      const lw = w * .02, base = h * .82;
      poly(g, [[w * .08, base - h * .12], [w * .92, base - h * .12], [w * .78, base + h * .1], [w * .2, base + h * .1]], '#7a5236', OUT, lw);
      g.strokeStyle = OUT; g.lineWidth = lw * 1.5; g.beginPath(); g.moveTo(w * .5, base - h * .12); g.lineTo(w * .5, h * .06); g.stroke();
      const sail = ['#f3ecdc', '#e8d8b0', '#c94b3a'][Math.floor(R() * 3)];
      poly(g, [[w * .52, h * .1], [w * .52, base - h * .2], [w * .85, base - h * .2]], sail, OUT, lw);
      poly(g, [[w * .48, h * .16], [w * .48, base - h * .2], [w * .2, base - h * .2]], sail, OUT, lw);
      poly(g, [[w * .5, h * .06], [w * .62, h * .09], [w * .5, h * .12]], '#c94b3a', OUT, lw * .6);
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = lw; g.beginPath(); g.moveTo(w * .02, base + h * .14); g.quadraticCurveTo(w * .5, base + h * .2, w * .98, base + h * .14); g.stroke();
    } },
    { id: 'compass', name: 'Rosa de los vientos', size: 150, aspect: 1, draw(g, w, h, R, v) {
      const cx = w / 2, cy = h / 2, r = w * .46, lw = w * .006;
      const ink = ['#3b2a20', '#2c3440', '#5a2c24'][v % 3], light = ['#efe4cc', '#e8edf2', '#f3e1c8'][v % 3];
      g.strokeStyle = ink; g.lineWidth = lw;
      g.beginPath(); g.arc(cx, cy, r * .78, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, cy, r * .72, 0, 7); g.stroke();
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * .72, cy + Math.sin(a) * r * .72); g.lineTo(cx + Math.cos(a) * r * (i % 4 ? .75 : .78), cy + Math.sin(a) * r * (i % 4 ? .75 : .78)); g.stroke(); }
      const star = (n, R1, R2, rot) => { for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2, b = a + Math.PI / n, c = a - Math.PI / n; poly(g, [[cx, cy], [cx + Math.cos(c) * R2, cy + Math.sin(c) * R2], [cx + Math.cos(a) * R1, cy + Math.sin(a) * R1]], light, ink, lw); poly(g, [[cx, cy], [cx + Math.cos(a) * R1, cy + Math.sin(a) * R1], [cx + Math.cos(b) * R2, cy + Math.sin(b) * R2]], ink, ink, lw); } };
      star(4, r * .62, r * .14, -Math.PI / 4);
      star(4, r * .95, r * .16, -Math.PI / 2);
      g.fillStyle = ink; g.font = `700 ${w * .09}px Cinzel, Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('N', cx, cy - r * 1.04 + w * .045 + w * .005);
      g.beginPath(); g.arc(cx, cy, r * .05, 0, 7); g.fillStyle = light; g.fill(); g.stroke();
    } }
  ];
  const stampDef = id => STAMPS.find(s => s.id === id);
  const spriteCache = new Map();
  /** Imagen de una estampa con un ancho aproximado en píxeles (se guarda por tramos de tamaño). */
  /** Pase de detalle común a todas las estampas: volumen (luz y sombra), sombreado a plumilla y grano de papel. */
  function detail(cv, R) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    const gr = g.createLinearGradient(w * .15, h * .08, w * .85, h * .95);
    gr.addColorStop(0, 'rgba(255,248,228,.24)'); gr.addColorStop(.48, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(40,24,14,.28)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(59,42,32,.17)'; g.lineWidth = Math.max(.6, w / 200); g.lineCap = 'round';
    const step = Math.max(3, w / 38);
    g.beginPath();
    for (let x = w * .52; x < w * 1.5; x += step) { const j = (R() - .5) * step * .4; g.moveTo(x + j, h); g.lineTo(x + j - h * .55, h * .45); }
    g.stroke();
    const n = Math.round(w * h / 260), s = Math.max(1, w / 220);
    g.fillStyle = 'rgba(59,42,32,.12)';
    for (let i = 0; i < n; i++) g.fillRect(R() * w, R() * h, s, s);
    g.fillStyle = 'rgba(255,250,235,.14)';
    for (let i = 0; i < n / 2; i++) g.fillRect(R() * w, R() * h * .6, s, s);
    g.restore();
  }
  function sprite(id, v, px) {
    const def = stampDef(id);
    if (!def) return null;
    const bucket = Math.max(32, Math.min(1024, 2 ** Math.ceil(Math.log2(Math.max(1, px)))));
    const key = id + '|' + v + '|' + bucket;
    let cv = spriteCache.get(key);
    if (cv) return cv;
    const pad = .04;
    const w = bucket, h = Math.round(bucket / def.aspect);
    cv = canvas(w, h);
    const g = cv.getContext('2d');
    g.translate(w * pad, h * pad); g.scale(1 - pad * 2, 1 - pad * 2);
    g.lineCap = 'round'; g.lineJoin = 'round';
    def.draw(g, w, h, mulberry(hashStr(id) + v * 7919), v);
    if (!def.flat) detail(cv, mulberry(hashStr(id) + v * 31 + 1));
    if (spriteCache.size > 400) spriteCache.delete(spriteCache.keys().next().value);
    spriteCache.set(key, cv);
    return cv;
  }

  /* ---------- Tierra ---------- */
  const DMAX = Math.ceil(200 / CELL) + 1;
  // Franjas de agua alrededor de la costa (en unidades desde la orilla)
  function bands(water) {
    const w = hex(water), white = [234, 243, 243];
    const shallow = mix(w, [255, 255, 255], .07), shallow2 = mix(w, [255, 255, 255], .035);
    const ring1 = mix(w, [0, 0, 0], .05), ring2 = mix(w, [0, 0, 0], .085);
    return [[0, shallow], [9, white], [12, shallow2], [27, mix(white, w, .6)], [29, ring1], [100, ring2], [180, w]];
  }
  function buildLut(water, landCol) {
    const B = bands(water), land = hex(landCol);
    const N = Math.ceil((DMAX * CELL + 10) * 4);
    const col = new Uint8ClampedArray(N * 3), amt = new Float32Array(N);
    const bandAt = d => { let c = B[0][1]; for (const [t, cc] of B) if (d >= t) c = cc; return c; };
    for (let i = 0; i < N; i++) {
      const d = i / 4 - 6;
      let r = 0, g = 0, b = 0, la = 0;
      const S = 8;
      for (let k = 0; k < S; k++) {
        const dd = d + (k / (S - 1) - .5) * 1.1;
        if (dd < 0) { la++; continue; }
        const c = bandAt(dd); r += c[0]; g += c[1]; b += c[2];
      }
      const wc = S - la || 1;
      col[i * 3] = r / wc; col[i * 3 + 1] = g / wc; col[i * 3 + 2] = b / wc;
      if (la === S) { col[i * 3] = land[0]; col[i * 3 + 1] = land[1]; col[i * 3 + 2] = land[2]; }
      amt[i] = la / S;
    }
    return { col, amt, N };
  }

  class Land {
    constructor() {
      this.mask = new Uint8Array(MW * MH);
      this.S = new Float32Array(MW * MH).fill(DMAX);
      this.img = canvas(MW * 3, MH * 3);       // imagen final (1 px por unidad)
      this.alpha = canvas(MW, MH);             // máscara de tierra para recortes
      this.water = '#528c9d'; this.color = '#a9c999'; this.tex = null; this.wtex = null;
      this.version = 0;
      this.lut = null;
    }
    setLook({ water, color, tex, wtex }) {
      if (water) this.water = water;
      if (color) this.color = color;
      this.tex = tex || null;
      this.wtex = wtex || null;
      if (this.wtex) this.water = texMean(this.wtex);
      this.lut = null;
    }
    any() { for (let i = 0; i < this.mask.length; i += 7) if (this.mask[i]) return true; return this.mask.some(v => v); }
    /** Pinta (o borra) tierra con un pincel redondo de radio r y costa rugosa. Devuelve el rectángulo cambiado (en celdas). */
    dab(x, y, r, add, rough = 0, seed = 7) {
      const rr = r * (1 + rough * .09);
      const x0 = Math.max(0, Math.floor((x - rr) / CELL)), x1 = Math.min(MW - 1, Math.ceil((x + rr) / CELL));
      const y0 = Math.max(0, Math.floor((y - rr) / CELL)), y1 = Math.min(MH - 1, Math.ceil((y + rr) / CELL));
      const v = add ? 1 : 0;
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const wx = (cx + .5) * CELL, wy = (cy + .5) * CELL;
        const dx = wx - x, dy = wy - y, d = Math.sqrt(dx * dx + dy * dy);
        let lim = r;
        if (rough) lim = r * (1 + rough * .085 * ((fbm(wx / 55, wy / 55, seed, 4) - .5) * 2.4 + (fbm(wx / 16, wy / 16, seed + 3, 2) - .5) * .9));
        if (d <= lim) this.mask[cy * MW + cx] = v;
      }
      return [x0, y0, x1 + 1, y1 + 1];
    }
    fill(v) { this.mask.fill(v ? 1 : 0); }
    /** Suaviza la costa (filtro de mayoría) en un rectángulo de celdas. */
    smooth([x0, y0, x1, y1], iters = 2) {
      x0 = Math.max(1, x0 - 2); y0 = Math.max(1, y0 - 2); x1 = Math.min(MW - 1, x1 + 2); y1 = Math.min(MH - 1, y1 + 2);
      for (let it = 0; it < iters; it++) {
        const out = new Uint8Array((x1 - x0) * (y1 - y0));
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          let s = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += this.mask[(y + j) * MW + x + i];
          out[(y - y0) * (x1 - x0) + x - x0] = s >= 5 ? 1 : 0;
        }
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.mask[y * MW + x] = out[(y - y0) * (x1 - x0) + x - x0];
      }
      return [x0, y0, x1, y1];
    }
    /** Recalcula distancias e imagen en la zona afectada por el rectángulo de celdas (o todo). */
    update(rect) {
      const [rx0, ry0, rx1, ry1] = rect || [0, 0, MW, MH];
      // Zona de salida (afectada) y ventana de cálculo (con margen suficiente para las distancias)
      const ox0 = Math.max(0, rx0 - DMAX), oy0 = Math.max(0, ry0 - DMAX), ox1 = Math.min(MW, rx1 + DMAX), oy1 = Math.min(MH, ry1 + DMAX);
      const wx0 = Math.max(0, ox0 - DMAX), wy0 = Math.max(0, oy0 - DMAX), wx1 = Math.min(MW, ox1 + DMAX), wy1 = Math.min(MH, oy1 + DMAX);
      const ww = wx1 - wx0, wh = wy1 - wy0, n = ww * wh;
      const dOut = new Float32Array(n), dIn = new Float32Array(n);
      const INF = 1e6, SQ = Math.SQRT2;
      for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) {
        const m = this.mask[(y + wy0) * MW + x + wx0], i = y * ww + x;
        dOut[i] = m ? 0 : INF; dIn[i] = m ? INF : 0;
      }
      // Fuera del mundo cuenta como agua (la tierra que toca el borde no tiene franja interior falsa)
      const pass = D => {
        for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) {
          const i = y * ww + x; let v = D[i]; if (!v) continue;
          if (x > 0) v = Math.min(v, D[i - 1] + 1);
          if (y > 0) { v = Math.min(v, D[i - ww] + 1); if (x > 0) v = Math.min(v, D[i - ww - 1] + SQ); if (x < ww - 1) v = Math.min(v, D[i - ww + 1] + SQ); }
          D[i] = v;
        }
        for (let y = wh - 1; y >= 0; y--) for (let x = ww - 1; x >= 0; x--) {
          const i = y * ww + x; let v = D[i]; if (!v) continue;
          if (x < ww - 1) v = Math.min(v, D[i + 1] + 1);
          if (y < wh - 1) { v = Math.min(v, D[i + ww] + 1); if (x < ww - 1) v = Math.min(v, D[i + ww + 1] + SQ); if (x > 0) v = Math.min(v, D[i + ww - 1] + SQ); }
          D[i] = v;
        }
      };
      pass(dOut); pass(dIn);
      for (let y = oy0; y < oy1; y++) for (let x = ox0; x < ox1; x++) {
        const i = (y - wy0) * ww + x - wx0;
        this.S[y * MW + x] = this.mask[y * MW + x] ? -Math.min(DMAX, dIn[i] - .5) : Math.min(DMAX, dOut[i] - .5);
      }
      this.paint([ox0, oy0, ox1, oy1]);
      this.version++;
    }
    paint([x0, y0, x1, y1]) {
      if (!this.lut) this.lut = buildLut(this.water, this.color);
      const { col, amt, N } = this.lut;
      const tex = this.tex ? texture(this.tex).getContext('2d').getImageData(0, 0, T, T).data : null;
      const wt = this.wtex ? texture(this.wtex).getContext('2d').getImageData(0, 0, T, T).data : null;
      const wm = this.wtex ? hex(this.water) : null;
      const px0 = x0 * 3, py0 = y0 * 3, pw = (x1 - x0) * 3, ph = (y1 - y0) * 3;
      const g = this.img.getContext('2d');
      const img = g.createImageData(pw, ph), d = img.data, S = this.S;
      for (let py = 0; py < ph; py++) {
        const v = (py0 + py + .5) / 3 - .5, j0 = Math.max(0, Math.min(MH - 1, Math.floor(v))), j1 = Math.min(MH - 1, j0 + 1), fy = Math.max(0, Math.min(1, v - j0));
        for (let px = 0; px < pw; px++) {
          const u = (px0 + px + .5) / 3 - .5, i0 = Math.max(0, Math.min(MW - 1, Math.floor(u))), i1 = Math.min(MW - 1, i0 + 1), fx = Math.max(0, Math.min(1, u - i0));
          const a = S[j0 * MW + i0], b = S[j0 * MW + i1], c = S[j1 * MW + i0], e = S[j1 * MW + i1];
          const s = a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
          const li = Math.max(0, Math.min(N - 1, Math.round((s * CELL + 6) * 4)));
          const o = (py * pw + px) * 4;
          let r = col[li * 3], gg = col[li * 3 + 1], bb = col[li * 3 + 2];
          const la = amt[li];
          if (wt && la < 1) {
            // El agua toma el detalle de su textura sin perder las franjas de la costa
            const ti = ((((py0 + py) & 255) * T) + ((px0 + px) & 255)) * 4, k = 1 - la;
            r *= 1 + (wt[ti] / (wm[0] || 1) - 1) * k; gg *= 1 + (wt[ti + 1] / (wm[1] || 1) - 1) * k; bb *= 1 + (wt[ti + 2] / (wm[2] || 1) - 1) * k;
          }
          if (tex && la > 0) {
            const ti = ((((py0 + py) & 255) * T) + ((px0 + px) & 255)) * 4;
            if (la >= 1) { r = tex[ti]; gg = tex[ti + 1]; bb = tex[ti + 2]; }
            else { const bc = la; r = r + (tex[ti] - r) * bc; gg = gg + (tex[ti + 1] - gg) * bc; bb = bb + (tex[ti + 2] - bb) * bc; }
          }
          d[o] = r; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = 255;
        }
      }
      g.putImageData(img, px0, py0);
      // Máscara alfa (para recortar estampas a la tierra)
      const ga = this.alpha.getContext('2d'), ai = ga.createImageData(x1 - x0, y1 - y0), ad = ai.data;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = ((y - y0) * (x1 - x0) + x - x0) * 4; ad[o] = ad[o + 1] = ad[o + 2] = 0; ad[o + 3] = Math.max(0, Math.min(1, .5 - S[y * MW + x])) * 255; }
      ga.putImageData(ai, x0, y0);
    }
    encode() { return rle(this.mask); }
    decode(str) { this.mask = str ? unrle(str, MW * MH) : new Uint8Array(MW * MH); }
    isLand(x, y) { const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); return cx >= 0 && cy >= 0 && cx < MW && cy < MH && !!this.mask[cy * MW + cx]; }
  }

  /* ---------- Compresión de la máscara (longitudes de tramo) ---------- */
  function rle(mask) {
    const out = [];
    const push = n => { while (n >= 128) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); };
    let cur = 0, run = 0;
    for (let i = 0; i < mask.length; i++) { if (mask[i] === cur) run++; else { push(run); cur = mask[i]; run = 1; } }
    push(run);
    let s = '';
    for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode.apply(null, out.slice(i, i + 8192));
    return btoa(s);
  }
  function unrle(str, n) {
    const m = new Uint8Array(n);
    try {
      const bin = atob(str);
      let i = 0, p = 0, cur = 0;
      while (i < bin.length && p < n) {
        let v = 0, sh = 0, b;
        do { b = bin.charCodeAt(i++); v |= (b & 127) << sh; sh += 7; } while (b & 128 && i < bin.length);
        if (cur) m.fill(1, p, Math.min(n, p + v));
        p += v; cur ^= 1;
      }
    } catch { /* máscara dañada: queda en agua */ }
    return m;
  }

  /* ---------- Generador ---------- */
  /** Crea tierra al azar. ocean: % de agua; type: continent | archipelago | island. Devuelve elevación y umbral. */
  function generate(land, { ocean = 65, type = 'continent', seed = 1 } = {}) {
    const e = new Float32Array(MW * MH);
    const asp = MH / MW;
    const freq = type === 'archipelago' ? 5.5 : type === 'island' ? 2.4 : 3;
    const R = mulberry(seed);
    const cx = .5 + (R() - .5) * .15, cy = .5 + (R() - .5) * .15;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const nx = x / MW, ny = y / MH;
      // Deformación del dominio: costas menos redondas
      const qx = fbm(nx * 2, ny * 2 * asp, seed + 11, 3) - .5, qy = fbm(nx * 2 + 5, ny * 2 * asp + 5, seed + 13, 3) - .5;
      let v = fbm((nx + qx * .35) * freq, (ny + qy * .35) * freq * asp, seed, 6);
      const dx = (nx - cx) * 2, dy = (ny - cy) * 2, r = Math.sqrt(dx * dx + dy * dy * .9);
      if (type === 'continent') v += .28 * (1 - r * 1.15);
      else if (type === 'island') v += .55 * (1 - r * 1.5);
      else v += .08 * (1 - r);
      const edge = Math.min(nx, ny, 1 - nx, 1 - ny);
      v -= Math.max(0, .09 - edge) * 5;
      e[y * MW + x] = v;
    }
    const sample = [];
    for (let i = 0; i < e.length; i += 17) sample.push(e[i]);
    sample.sort((a, b) => a - b);
    const thr = sample[Math.min(sample.length - 1, Math.floor(sample.length * U.clamp(ocean, 5, 97) / 100))];
    for (let i = 0; i < e.length; i++) land.mask[i] = e[i] > thr ? 1 : 0;
    land.smooth([0, 0, MW, MH], 2);
    // Islotes de pocas celdas fuera
    return { e, thr, max: sample.at(-1) };
  }
  /** Coloca montañas, colinas y bosques sobre la tierra generada (objetos de estampa). */
  function decorate(land, { e, thr, max }, { seed = 1, mountains = 1, forests = 1, snow = false } = {}) {
    const R = mulberry(seed + 99);
    const out = { mountains: [], hills: [], forests: [] };
    const at = (x, y) => e[Math.min(MH - 1, Math.floor(y / CELL)) * MW + Math.min(MW - 1, Math.floor(x / CELL))];
    const span = max - thr || 1;
    const placed = [];
    const free = (x, y, d) => placed.every(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 > d * d);
    const tries = 9000;
    for (let i = 0; i < tries; i++) {
      const x = 40 + R() * (W - 80), y = 60 + R() * (H - 100);
      if (!land.isLand(x, y) || !land.isLand(x, y + 40) || !land.isLand(x - 30, y) || !land.isLand(x + 30, y)) continue;
      const h = (at(x, y) - thr) / span;
      if (mountains && h > .42 && R() < mountains && free(x, y, 62)) {
        placed.push([x, y]);
        const sn = snow || (h > .75 && R() < .6);
        out.mountains.push({ set: sn ? 'snowmtn' : 'mountain', x, y, s: .7 + h * .6 + R() * .15, v: Math.floor(R() * 9) });
      } else if (mountains && h > .28 && h <= .42 && R() < .35 * mountains && free(x, y, 55)) {
        placed.push([x, y]);
        out.hills.push({ set: 'hills', x, y, s: .75 + R() * .3, v: Math.floor(R() * 9) });
      } else if (forests && h > .04 && h < .36 && fbm(x / 260, y / 260, seed + 50, 3) > .52 && R() < forests && free(x, y, 46)) {
        placed.push([x, y]);
        out.forests.push({ set: R() < .3 ? 'pine' : R() < .5 ? 'forest' : 'tree', x, y, s: .8 + R() * .5, v: Math.floor(R() * 9) });
      }
    }
    for (const k in out) out[k].sort((a, b) => a.y - b.y);
    return out;
  }

  const CATS = [['core', 'Básicos'], ['terrain', 'Terreno'], ['foliage', 'Vegetación'], ['human', 'Asentamientos humanos'], ['dwarf', 'Enanos'], ['elf', 'Élficos'], ['eastern', 'Orientales'],
    ['desert', 'Desérticos'], ['nordic', 'Nórdicos'], ['orc', 'Orcos'], ['nomad', 'Nómadas'], ['poi', 'Puntos de interés'], ['decor', 'Decoraciones'], ['heraldry', 'Heráldica'], ['frames', 'Marcos y etiquetas'], ['holiday', 'Festividades']];
  const draw = { poly, blob, peak, sideTree, pine, sideHouse, OUT, ROOFS };
  return {
    get W() { return W; }, get H() { return H; }, get MW() { return MW; }, get MH() { return MH; }, CELL, setSize,
    TEXTURES, texById, isWaterTex, texMean, texture, pattern, STAMPS, CATS, draw, stampDef, sprite, Land, generate, decorate, mulberry, hashStr, fbm, hex, toHex, mixHex, canvas, rle, unrle
  };
})();
