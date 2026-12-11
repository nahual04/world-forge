/* SILUETAS: separa al personaje del fondo y traza su contorno en vector.
 * Todo ocurre en el dispositivo: transparencia del PNG, color de fondo liso o el modelo local «silueta»
 * (U²-Net reducido, rembg, Apache 2.0) ejecutado con onnxruntime-web. La imagen nunca sale del equipo. */
'use strict';
window.Silhouette = (() => {
  const GRID = 640;           // lado mayor de la rejilla de trazado
  const SIZE = 320;           // entrada del modelo
  const VERSION = 3;          // sube cuando mejora el trazado: las siluetas anteriores se rehacen solas
  let sessP = null;

  const loadScript = src => new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
    document.head.appendChild(s);
  });

  /** Sesión del modelo (se carga una vez; en la PWA queda guardada para usarla sin conexión). */
  function session() {
    sessP ||= (async () => {
      if (!window.ort) await loadScript('vendor/ort/ort.wasm.min.js');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = true; // inferencia en un worker: la interfaz no se congela
      ort.env.wasm.wasmPaths = new URL('vendor/ort/', location.href).href;
      const r = await fetch('models/silueta.onnx');
      if (!r.ok) throw new Error('modelo no disponible');
      return ort.InferenceSession.create(await r.arrayBuffer(), { executionProviders: ['wasm'] });
    })().catch(e => { sessP = null; throw e; });
    return sessP;
  }
  const ready = () => !!sessP;

  const dataBlob = u => { const [head, body] = u.split(','); const bin = /;base64/.test(head) ? atob(body) : decodeURIComponent(body); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: head.slice(5).split(';')[0] }); };
  /** Contenido de una imagen: data URL, archivo de la biblioteca (App o PWA) o enlace con CORS. */
  async function blobOf(src) {
    if (src.startsWith('data:')) return dataBlob(src);
    if (!/^https?:/i.test(src) && window.native?.readMedia) {
      const buf = await window.native.readMedia(src);
      if (buf) return new Blob([buf]);
    }
    const r = await fetch(src);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.blob();
  }
  async function bitmap(src) {
    let blob;
    try { blob = await blobOf(src); }
    catch { throw new Error('Esta imagen viene de un enlace externo que no permite leerla. Súbela como archivo o pégala para poder trazarla.'); }
    try { return await createImageBitmap(blob); }
    catch { throw new Error('No se pudo leer la imagen'); }
  }

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  /** Máscara (Uint8Array 0/1, w×h) a partir de la transparencia, si la imagen la tiene. */
  function alphaMask(px, w, h) {
    let clear = 0, border = 0;
    for (let x = 0; x < w; x++) { border += 2; if (px[(x) * 4 + 3] < 30) clear++; if (px[((h - 1) * w + x) * 4 + 3] < 30) clear++; }
    for (let y = 0; y < h; y++) { border += 2; if (px[(y * w) * 4 + 3] < 30) clear++; if (px[(y * w + w - 1) * 4 + 3] < 30) clear++; }
    if (clear / border < 0.5) return null;
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) m[i] = px[i * 4 + 3] > 110 ? 1 : 0;
    return m;
  }

  /** Máscara por color de fondo: relleno desde los bordes con tolerancia. */
  function colorMask(px, w, h, tol = 38, creep = 5) {
    const bord = [];
    for (let x = 0; x < w; x += 2) bord.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y += 2) bord.push(y * w, y * w + w - 1);
    const ref = [0, 1, 2].map(k => { const v = bord.map(i => px[i * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1]; });
    const diff = (i, c) => Math.abs(px[i * 4] - c[0]) + Math.abs(px[i * 4 + 1] - c[1]) + Math.abs(px[i * 4 + 2] - c[2]);
    const rgb = i => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    // Admite degradados suaves: cada paso compara con el vecino y, de lejos, con el color de los bordes
    const near = (j, i) => diff(j, ref) < tol * 1.6 || (i !== undefined && diff(j, rgb(i)) < tol * 0.35 && diff(j, ref) < tol * creep);
    const bg = new Uint8Array(w * h), stack = [];
    for (const i of bord) if (!bg[i] && near(i)) { bg[i] = 1; stack.push(i); }
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !bg[j] && near(j, i)) { bg[j] = 1; stack.push(j); }
    }
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) m[i] = bg[i] ? 0 : 1;
    // Figura segura aunque el modelo dude: más clara que el fondo o de color vivo (las sombras son grises más oscuros)
    const lum = (r, g, b) => (r * 3 + g * 6 + b) / 10, L0 = lum(...ref);
    m.far = i => { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], L = lum(r, g, b); return L > L0 + 25 || Math.max(r, g, b) - Math.min(r, g, b) > 70; };
    // Color exacto del fondo (con su ruido real): distingue un hueco de fondo de una tela gris parecida
    const noise = bord.map(i => diff(i, ref)).sort((a, b) => a - b)[Math.floor(bord.length * 0.9)] || 0;
    const tight = Math.min(tol * 1.6, Math.max(18, noise * 2 + 8));
    m.bgLike = i => diff(i, ref) < tight;
    return m;
  }

  /**
   * Huecos interiores: se conservan solo los que muestran el color del fondo (p. ej. entre el brazo y el torso);
   * los que tienen el color del personaje (pliegues, sombras de la ropa) se rellenan.
   */
  function fillHoles(m, w, h, C) {
    const n = w * h, seen = new Uint8Array(n), stack = [];
    for (let s0 = 0; s0 < n; s0++) {
      if (m[s0] || seen[s0]) continue;
      const comp = []; let border = false, bgPx = 0;
      seen[s0] = 1; stack.push(s0);
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i / w) | 0;
        comp.push(i);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
        if (C.bgLike(i)) bgPx++;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !m[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
      if (!border && bgPx / comp.length < 0.6) for (const i of comp) m[i] = 1;
    }
    return m;
  }

  /** Zonas interiores del color exacto del fondo (encerradas, el relleno desde los bordes no llega): se recortan. */
  function carveBg(m, w, h, C) {
    const n = w * h, seen = new Uint8Array(n), stack = [];
    let area = 0;
    for (let i = 0; i < n; i++) area += m[i];
    const min = Math.max(30, area * 0.002);
    for (let s0 = 0; s0 < n; s0++) {
      if (!m[s0] || seen[s0] || !C.bgLike(s0)) continue;
      const comp = [];
      seen[s0] = 1; stack.push(s0);
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i / w) | 0;
        comp.push(i);
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && m[j] && !seen[j] && C.bgLike(j)) { seen[j] = 1; stack.push(j); }
      }
      if (comp.length >= min) for (const i of comp) m[i] = 0;
    }
    return m;
  }

  /** Probabilidad (0-255) de que cada píxel sea figura según el modelo local, en una rejilla w×h. */
  async function modelProb(bmp, w, h) {
    const sess = await session();
    const c = canvas(SIZE, SIZE), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, SIZE, SIZE);
    const d = g.getImageData(0, 0, SIZE, SIZE).data;
    let max = 1;
    for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225], n = SIZE * SIZE;
    const x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (d[i * 4 + k] / max - mean[k]) / std[k];
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) });
    const p = out[sess.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity;
    for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const gray = new ImageData(SIZE, SIZE);
    for (let i = 0; i < n; i++) { const v = Math.round((p[i] - lo) / ((hi - lo) || 1) * 255); gray.data.set([v, v, v, 255], i * 4); }
    c.getContext('2d').putImageData(gray, 0, 0);
    const big = canvas(w, h), bg = big.getContext('2d', { willReadFrequently: true });
    bg.imageSmoothingQuality = 'high';
    bg.drawImage(c, 0, 0, w, h);
    const r = bg.getImageData(0, 0, w, h).data, P = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) P[i] = r[i * 4];
    return P;
  }

  /**
   * Combina el modelo (sabe qué es figura y qué es sombra, pero a baja resolución) con el color del fondo
   * (bordes nítidos a la resolución de la imagen): el modelo decide, el color recorta el contorno y recupera
   * las partes finas o claras (armaduras, armas) que el modelo apenas marca.
   */
  function refine(P, C, w, h) {
    const n = w * h, m = new Uint8Array(n);
    let cf = 0;
    for (let i = 0; i < n; i++) cf += C[i];
    if (cf / n > 0.8) { for (let i = 0; i < n; i++) m[i] = P[i] > 110 ? 1 : 0; return close(m, w, h, 1); }
    const stack = [];
    for (let i = 0; i < n; i++) if (P[i] > 150 || (P[i] > 40 && C[i])) { m[i] = 1; stack.push(i); }
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !m[j] && C[j] && (P[j] > 10 || C.far(j))) { m[j] = 1; stack.push(j); }
    }
    for (let i = 0; i < n; i++) if (!C[i] && P[i] < 235) m[i] = 0;
    return fillHoles(carveBg(close(m, w, h, 2), w, h, C), w, h, C);
  }

  /** Cierre morfológico (dilata y luego erosiona r píxeles): sella grietas y motas sin engordar la figura. */
  function close(m, w, h, r) {
    const pass = (src, grow) => {
      const hit = grow ? 1 : 0, a = new Uint8Array(w * h), b = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = 1 - hit;
        for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w && src[y * w + xx] === hit) { v = hit; break; } }
        a[y * w + x] = v;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = 1 - hit;
        for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h && a[yy * w + x] === hit) { v = hit; break; } }
        b[y * w + x] = v;
      }
      return b;
    };
    return pass(pass(m, true), false);
  }

  /** Contornos sobre los bordes de los píxeles (exteriores en sentido horario, huecos al revés). */
  function contours(m, w, h) {
    const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
    const W1 = w + 1, out = new Map(); // vértice -> lista de vértices destino
    const add = (ax, ay, bx, by) => { const k = ay * W1 + ax; const l = out.get(k); const v = by * W1 + bx; l ? l.push(v) : out.set(k, [v]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(x, y, x + 1, y);
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) add(x, y + 1, x, y);
    }
    const loops = [];
    for (const [start] of out) {
      while (out.get(start)?.length) {
        const pts = [];
        let cur = start, prev = null;
        for (let guard = 0; guard < 4e6; guard++) {
          const l = out.get(cur);
          if (!l?.length) break;
          let idx = 0;
          if (l.length > 1 && prev !== null) {
            // En los cruces en diagonal se gira a la derecha para no mezclar contornos
            const dx = cur % W1 - prev % W1, dy = ((cur / W1) | 0) - ((prev / W1) | 0);
            idx = l.findIndex(v => { const ex = v % W1 - cur % W1, ey = ((v / W1) | 0) - ((cur / W1) | 0); return dx * ey - dy * ex > 0; });
            if (idx < 0) idx = 0;
          }
          const next = l.splice(idx, 1)[0];
          if (!l.length) out.delete(cur);
          pts.push([cur % W1, (cur / W1) | 0]);
          prev = cur; cur = next;
          if (cur === start) break;
        }
        if (pts.length > 2) loops.push(pts);
      }
    }
    return loops;
  }

  const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % n]; a += x1 * y2 - x2 * y1; } return a / 2; };

  /** Ramer-Douglas-Peucker sobre un contorno cerrado. */
  function simplify(pts, eps) {
    const rdp = (a, b, keep) => {
      const [x1, y1] = pts[a], [x2, y2] = pts[b % pts.length];
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      let best = -1, dist = eps;
      for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len; if (d > dist) { dist = d; best = i; } }
      if (best < 0) return;
      rdp(a, best, keep); keep.push(best); rdp(best, b, keep);
    };
    // Se parte por el punto más lejano al primero para que el cierre no se pierda
    let far = 0, fd = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
    const keep = [0];
    rdp(0, far, keep); keep.push(far); rdp(far, pts.length, keep);
    return keep.map(i => pts[i]);
  }

  /** Trazado suave: curvas cuadráticas por los puntos medios. */
  function smoothPath(p) {
    const f = v => Math.round(v * 10) / 10;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const n = p.length;
    let m = mid(p[n - 1], p[0]);
    let d = `M${f(m[0])} ${f(m[1])}`;
    for (let i = 0; i < n; i++) { m = mid(p[i], p[(i + 1) % n]); d += `Q${f(p[i][0])} ${f(p[i][1])} ${f(m[0])} ${f(m[1])}`; }
    return d + 'Z';
  }

  /** Máscara → { d, w, h, box }. Se descartan motas y huecos diminutos. */
  function vectorize(m, w, h) {
    const loops = contours(m, w, h).map(p => ({ p, a: area(p) }));
    const outer = loops.filter(l => l.a > 0);
    if (!outer.length) return null;
    const biggest = Math.max(...outer.map(l => l.a));
    const keep = loops.filter(l => l.a > 0 ? l.a >= biggest * 0.04 : -l.a >= biggest * 0.004);
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (const l of keep) if (l.a > 0) for (const [x, y] of l.p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const d = keep.map(l => smoothPath(simplify(l.p, 1.1))).join('');
    return { d, w, h, box: [x0, y0, x1, y1] };
  }

  /**
   * Traza la silueta de una imagen. method: 'auto' (transparencia → modelo), 'ai' o 'color'.
   * Devuelve { d, w, h, box, method } en coordenadas de una rejilla w×h con la proporción de la imagen.
   */
  async function trace(src, method = 'auto') {
    const bmp = await bitmap(src);
    const k = GRID / Math.max(bmp.width, bmp.height);
    const w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k));
    const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    let mask = null, used = method;
    if (method === 'auto') { mask = alphaMask(px, w, h); used = mask ? 'alpha' : 'ai'; }
    if (!mask && used === 'ai') {
      try { mask = refine(await modelProb(bmp, w, h), colorMask(px, w, h, 38, 2.2), w, h); }
      catch (e) { if (method === 'ai') throw new Error('No se pudo usar el detector de siluetas: ' + e.message); used = 'color'; }
    }
    if (!mask) { mask = colorMask(px, w, h); used = 'color'; }
    bmp.close?.();
    const v = vectorize(mask, w, h);
    if (!v) throw new Error('No se encontró ninguna figura en la imagen');
    return { ...v, method: used, v: VERSION };
  }

  /** Figura genérica para personajes sin imagen. */
  const GENERIC = {
    d: 'M50 4a18 18 0 1 0 .01 0ZM42 42H58Q60 50 70 52Q82 55 84 68L88 140Q88 148 82 148Q78 148 77 140L72 80L70 150L68 290Q68 298 60 298Q54 298 54 290L52 170H48L46 290Q46 298 40 298Q32 298 32 290L30 150L28 80L23 140Q22 148 18 148Q12 148 12 140L16 68Q18 55 30 52Q40 50 42 42Z',
    w: 100, h: 300, box: [12, 4, 88, 298], method: 'generic'
  };

  /** Altura en cm a partir de texto libre: «1,75 m», «175 cm», «5'9"», «6 pies»… */
  function parseHeight(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v > 0 ? v : null;
    const s = String(v).toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
    let m = s.match(/(\d+(?:\.\d+)?)\s*(?:'|′|ft\b|pies?\b|foot\b|feet\b)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|″|''|in\b|pulgadas?\b)?)?/);
    if (m) return Math.round((+m[1] * 30.48 + (+m[2] || 0) * 2.54) * 10) / 10;
    m = s.match(/(\d+(?:\.\d+)?)\s*(km|cm|mm|m(?:etros?)?\b)?/);
    if (!m) return null;
    let n = +m[1];
    const u = m[2] || '';
    if (u === 'mm') n /= 10; else if (u === 'km') n *= 100000; else if (u.startsWith('m') && u !== 'mm') n *= 100; else if (!u && n <= 3) n *= 100;
    return n > 0 ? Math.round(n * 10) / 10 : null;
  }
  function formatHeight(cm, unit = 'cm') {
    if (!cm) return '—';
    if (unit === 'ft') { const inch = cm / 2.54; let ft = Math.floor(inch / 12), i = Math.round(inch - ft * 12); if (i === 12) { ft++; i = 0; } return `${ft}′ ${i}″`; }
    return cm >= 100 ? (cm / 100).toFixed(2).replace('.', ',') + ' m' : Math.round(cm) + ' cm';
  }

  return { VERSION, trace, blobOf, session, ready, GENERIC, parseHeight, formatHeight };
})();
