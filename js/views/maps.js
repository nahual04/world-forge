/* MAPAS: lista de mapas (con carpetas) y editor por capas sobre un lienzo.
 * El mapa se guarda como datos vectoriales: tierra (máscara comprimida), capas con objetos (estampas, trazos,
 * formas, textos, pintura) y notas. Todo se dibuja con MapArt, sin imágenes externas. */
'use strict';
(window.Views ||= {}).maps = (() => {
  const { h, icon } = U;
  const A = MapArt;
  const state = {};
  const st = b => (state[b.id] ||= { q: '', sort: 'recent', view: 'all', kind: 'all', kinds: [], withNotes: false, groupId: null });
  const KINDS = [['all', 'library-big', 'Todos los mapas'], ['world', 'globe', 'Mundos'], ['city', 'castle', 'Ciudades'], ['region', 'tree-pine', 'Regiones']];
  const KIND_LABEL = { world: 'Mundo', city: 'Ciudad', region: 'Región' };
  const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Trama'], ['overlay', 'Superponer'], ['darken', 'Oscurecer'], ['lighten', 'Aclarar'],
    ['color-dodge', 'Sobreexponer color'], ['color-burn', 'Subexponer color'], ['hard-light', 'Luz fuerte'], ['soft-light', 'Luz suave'], ['difference', 'Diferencia'],
    ['exclusion', 'Exclusión'], ['hue', 'Tono'], ['saturation', 'Saturación'], ['color', 'Color'], ['luminosity', 'Luminosidad']];
  const FONTS = ['Cinzel', 'Cormorant Garamond', 'Playfair Display', 'Alegreya', 'Libre Baskerville', 'Lato', 'Montserrat'];
  const SHADOWS = [['none', 'Ninguna'], ['soft', 'Suave'], ['hard', 'Dura'], ['long', 'Larga']];
  const WATER = '#528c9d', LANDC = '#a9c999';

  const data = b => { b.maps ||= []; b.mapGroups ||= []; return b.maps; };
  const prefs = b => {
    const p = (b.mapPrefs ||= {});
    p.recent ||= {}; p.favs ||= []; p.assets ||= [];
    return p;
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const now = () => new Date().toISOString();
  const rad = d => (d || 0) * Math.PI / 180;
  const download = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const safeName = s => String(s || 'Mapa').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Mapa';

  function newDoc(o = {}) {
    return {
      id: U.uid(), name: o.name || '', kind: o.kind || 'world', description: o.description || '', groupId: o.groupId || null,
      water: WATER, waterTex: null, w: 2400, h: 1600,
      land: { name: 'Layer 0', rle: '', color: LANDC, tex: null, hidden: false, locked: false, lockPos: false, opacity: 100, fill: 100, blend: 'source-over' },
      layers: [], notes: [], v: 1
    };
  }

  /* =====================================================================
   *  Dibujo de un mapa (lo usan el editor, las miniaturas y la exportación)
   * ===================================================================== */
  const pool = new Map();
  // Lienzos auxiliares reutilizables. Solo se crea el índice que se pide (cada lienzo del tamaño del mundo pesa
  // ~15 MB) y al descartar un tamaño se liberan sus lienzos: Safari/iPad tiene un límite total de memoria de lienzo
  function tmp(w, h, i) {
    const key = w + 'x' + h;
    let arr = pool.get(key);
    if (!arr) {
      arr = []; pool.set(key, arr);
      if (pool.size > 4) { const [k0, a0] = pool.entries().next().value; a0.forEach(c => { if (c) c.width = c.height = 0; }); pool.delete(k0); }
    }
    return arr[i] ||= A.canvas(w, h);
  }
  const freeCanvas = c => { if (c) c.width = c.height = 0; };
  const reset = g => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetX = g.shadowOffsetY = 0; };

  // Estampas propias (imágenes cargadas por el usuario)
  const assetImgs = new Map();
  function assetImg(b, id, onload) {
    const a = prefs(b).assets.find(x => x.id === id);
    if (!a) return null;
    let im = assetImgs.get(id);
    if (im === undefined) {
      assetImgs.set(id, 'loading');
      (async () => {
        try {
          const blob = await Silhouette.blobOf(a.src);
          const img = new Image();
          img.src = URL.createObjectURL(blob);
          await img.decode();
          assetImgs.set(id, img);
        } catch { assetImgs.set(id, 'error'); }
        onload && onload();
      })();
      return null;
    }
    return im instanceof HTMLImageElement ? im : null;
  }

  function visible(doc, L) {
    if (L.hidden) return false;
    const p = L.parent && doc.layers.find(x => x.id === L.parent);
    return !p || !p.hidden;
  }
  const locked = (doc, L) => L === 'land' ? doc.land.locked : !!(L.locked || (L.parent && doc.layers.find(x => x.id === L.parent)?.locked));

  /** Tamaño de una estampa en el mundo. */
  function stampSize(R, o) {
    if (o.set === 'asset') {
      const im = assetImg(R.b, o.asset, R.onAsset);
      const w = 100 * (o.s || 1);
      return [w, im ? w * im.naturalHeight / im.naturalWidth : w];
    }
    const def = A.stampDef(o.set) || A.STAMPS[0];
    const w = def.size * (o.s || 1);
    return [w, w / def.aspect];
  }
  function drawStamp(g, o, R, ks) {
    const [w, hh] = stampSize(R, o);
    let img;
    if (o.set === 'asset') img = assetImg(R.b, o.asset, R.onAsset);
    else img = A.sprite(o.set, o.v || 0, w * ks * 1.3);
    g.save();
    g.translate(o.x, o.y); g.rotate(rad(o.r)); g.scale(o.fx ? -1 : 1, o.fy ? -1 : 1);
    const S = { soft: [9, 4, 5, .38], hard: [0, 3, 4, .5], long: [3, 12, 12, .32] }[o.shadow];
    if (S) { g.shadowColor = `rgba(25,20,15,${S[3]})`; g.shadowBlur = S[0] * ks; g.shadowOffsetX = S[1] * ks; g.shadowOffsetY = S[2] * ks; }
    if (img) g.drawImage(img, -w / 2, -hh / 2, w, hh);
    else { g.strokeStyle = 'rgba(0,0,0,.4)'; g.setLineDash([4 / ks, 4 / ks]); g.strokeRect(-w / 2, -hh / 2, w, hh); }
    g.restore();
  }

  /* ----- Texto ----- */
  const meas = A.canvas(4, 4).getContext('2d');
  const fontOf = o => `${o.bold ? '700 ' : ''}${o.size}px "${o.font || 'Cinzel'}", Georgia, serif`;
  function textMetrics(o) {
    meas.font = fontOf(o);
    const lines = String(o.text || '').split('\n');
    const sp = (o.spacing || 0) * o.size / 100;
    const widths = lines.map(l => meas.measureText(l).width + Math.max(0, l.length - 1) * sp);
    const lh = o.size * (o.lh || 1) * 1.2;
    return { lines, widths, lh, w: Math.max(4, ...widths), h: Math.max(o.size, lh * lines.length), sp };
  }
  function drawText(g, o, ks) {
    const m = textMetrics(o);
    g.save();
    g.translate(o.x, o.y); g.rotate(rad(o.r)); g.scale(o.fx ? -1 : 1, o.fy ? -1 : 1);
    g.font = fontOf(o); g.textBaseline = 'middle'; g.lineJoin = 'round';
    const lw = (o.outline?.w || 1) * Math.max(1, o.size / 12);
    const paint = (txt, x, y) => {
      if (o.outline?.on) { g.save(); g.shadowColor = 'transparent'; g.strokeStyle = o.outline.color || '#000'; g.lineWidth = lw * 2; g.strokeText(txt, x, y); g.restore(); }
      g.fillText(txt, x, y);
    };
    if (o.shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = o.size * .18 * ks; g.shadowOffsetX = o.size * .05 * ks; g.shadowOffsetY = o.size * .07 * ks; }
    g.fillStyle = o.color || '#fff';
    m.lines.forEach((line, i) => {
      const y = (i - (m.lines.length - 1) / 2) * m.lh;
      const w = m.widths[i];
      const x0 = o.align === 'left' ? -m.w / 2 : o.align === 'right' ? m.w / 2 - w : -w / 2;
      const curve = o.curve || 0;
      if (!curve && !m.sp) { g.textAlign = 'left'; paint(line, x0, y); return; }
      g.textAlign = 'center';
      if (!curve) { let x = x0; for (const ch of line) { const cw = g.measureText(ch).width; paint(ch, x + cw / 2, y); x += cw + m.sp; } return; }
      // Texto en arco: radio inverso a la curvatura (positiva = arco hacia arriba)
      const Rr = Math.max(o.size * 1.5, m.w * 100 / (Math.abs(curve) * 3.2));
      const dir = curve > 0 ? 1 : -1;
      let x = x0;
      for (const ch of line) {
        const cw = g.measureText(ch).width, cx = x + cw / 2, a = cx / Rr;
        g.save();
        g.translate(Math.sin(a) * Rr, y + dir * (Rr - Math.cos(a) * Rr));
        g.rotate(a * dir);
        paint(ch, 0, 0);
        g.restore();
        x += cw + m.sp;
      }
    });
    g.restore();
  }

  /* ----- Trazos y formas ----- */
  // Puntos de control de la curva suave (Catmull-Rom convertida a Bézier), igual para dibujar y para muestrear
  function curveSegs(pts, closed) {
    const n = pts.length / 2, segs = [];
    if (n < 2) return segs;
    const P = i => closed ? [pts[((i % n + n) % n) * 2], pts[((i % n + n) % n) * 2 + 1]] : [pts[Math.max(0, Math.min(n - 1, i)) * 2], pts[Math.max(0, Math.min(n - 1, i)) * 2 + 1]];
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const [x0, y0] = P(i - 1), [x1, y1] = P(i), [x2, y2] = P(i + 1), [x3, y3] = P(i + 2);
      segs.push([x1, y1, x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6, x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6, x2, y2]);
    }
    return segs;
  }
  function smoothPath(pts, closed) {
    const p = new Path2D(), n = pts.length / 2;
    if (n < 2) { p.moveTo(pts[0], pts[1]); p.lineTo(pts[0] + .01, pts[1]); return p; }
    p.moveTo(pts[0], pts[1]);
    for (const s of curveSegs(pts, closed)) p.bezierCurveTo(s[2], s[3], s[4], s[5], s[6], s[7]);
    if (closed) p.closePath();
    return p;
  }
  function polyPath(pts, smooth) {
    if (smooth) return smoothPath(pts, true);
    const p = new Path2D();
    for (let i = 0; i < pts.length; i += 2) i ? p.lineTo(pts[i], pts[i + 1]) : p.moveTo(pts[i], pts[i + 1]);
    p.closePath();
    return p;
  }
  /** Muestrea un trazo (suave o recto, abierto o cerrado) en puntos separados unas «step» unidades. */
  function samplePath(pts, closed, smooth, step) {
    const out = [];
    const n = pts.length / 2;
    if (n < 2) return [[pts[0], pts[1]]];
    if (smooth) {
      for (const [ax, ay, b1x, b1y, b2x, b2y, cx, cy] of curveSegs(pts, closed)) {
        const len = Math.hypot(b1x - ax, b1y - ay) + Math.hypot(b2x - b1x, b2y - b1y) + Math.hypot(cx - b2x, cy - b2y);
        const k = Math.max(1, Math.ceil(len / step));
        for (let i = out.length ? 1 : 0; i <= k; i++) {
          const t = i / k, u = 1 - t;
          out.push([u * u * u * ax + 3 * u * u * t * b1x + 3 * u * t * t * b2x + t * t * t * cx, u * u * u * ay + 3 * u * u * t * b1y + 3 * u * t * t * b2y + t * t * t * cy]);
        }
      }
      return out;
    }
    const m = closed ? n + 1 : n;
    for (let i = 0; i < m - 1; i++) {
      const ax = pts[(i % n) * 2], ay = pts[(i % n) * 2 + 1], bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
      const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let j = out.length ? 1 : 0; j <= k; j++) out.push([ax + (bx - ax) * j / k, ay + (by - ay) * j / k]);
    }
    return out;
  }
  function styleOf(g, s) {
    if (!s || s.mode === 'none') return null;
    if (s.mode === 'texture') return A.pattern(g, s.tex || 'wall', { scale: s.scale || 100, rot: s.rot || 0, adj: s.adj, flipX: s.fx, flipY: s.fy });
    return s.color || '#000';
  }
  /** Patrón anclado a un punto y un giro (la textura acompaña al objeto al moverlo o girarlo). */
  function patternAt(g, s, ox, oy, rot) {
    const p = g.createPattern(A.texture(s.tex || 'sand', s.adj), 'repeat');
    const sc = Math.max(.05, (s.scale || 100) / 100);
    p.setTransform(new DOMMatrix().translateSelf(ox, oy).rotateSelf((rot || 0) + (s.rot || 0)).scaleSelf(sc * (s.fx ? -1 : 1), sc * (s.fy ? -1 : 1)));
    return p;
  }
  const pathWidth = o => Math.max(.5, (o.size || 100) / 100 * 8);
  function dashOf(o, w) {
    const st = o.style;
    if (st === 'dashed') return [w * (o.dash ?? 170) / 100, w * (o.gap ?? 230) / 100];
    if (st === 'dotted') return [.01, w * (o.gap ?? 200) / 100];
    return [];
  }
  /**
   * Traza una línea con color o con una textura que sigue el recorrido (las filas de la textura van a lo largo
   * del trazo, como un muro o un camino). g debe tener ya la transformación del mundo.
   */
  function strokeStyled(g, pts, { closed = false, smooth = true, lw, s, dash = [], cap = 'round' }) {
    if (!s || s.mode === 'none' || pts.length < 2) return;
    const path = closed ? polyPath(pts, smooth) : smoothPath(pts, false);
    const lineCap = cap === 'square' ? 'square' : cap === 'butt' ? 'butt' : 'round';
    if (s.mode !== 'texture') {
      g.save(); g.lineWidth = lw; g.lineCap = lineCap; g.lineJoin = 'round'; g.setLineDash(dash); g.strokeStyle = s.color || '#000'; g.stroke(path); g.restore();
      return;
    }
    const W = g.canvas.width, H = g.canvas.height, T = g.getTransform();
    const sc = tmp(W, H, 8), sg = sc.getContext('2d');
    reset(sg); sg.clearRect(0, 0, W, H); sg.setTransform(T);
    const tex = A.texture(s.tex || 'wall', s.adj), pat = sg.createPattern(tex, 'repeat');
    const k = Math.max(.05, (s.scale || 100) / 100);
    const samples = samplePath(pts, closed, smooth, Math.max(2, lw * .5));
    let dist = 0;
    // Cada tira se alarga media anchura por los dos lados para cubrir las esquinas (uniones en ángulo)
    const ext = lw / 2;
    for (let i = 0; i < samples.length - 1; i++) {
      const [ax, ay] = samples[i], [bx, by] = samples[i + 1], len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-6) continue;
      sg.save(); sg.translate(ax, ay); sg.rotate(Math.atan2(by - ay, bx - ax));
      pat.setTransform(new DOMMatrix().translateSelf(-dist, -lw / 2).scaleSelf(k * (s.fx ? -1 : 1), k * (s.fy ? -1 : 1)));
      sg.fillStyle = pat; // se asigna después de transformar el patrón (si no, la escala no se aplica)
      sg.fillRect(-ext, -lw / 2, len + ext * 2, lw);
      sg.restore();
      dist += len;
    }
    // Recorta la tira con la forma exacta del trazo (puntas, uniones y guiones)
    reset(sg); sg.globalCompositeOperation = 'destination-in'; sg.setTransform(T);
    sg.lineWidth = lw; sg.lineCap = lineCap; sg.lineJoin = 'round'; sg.setLineDash(dash); sg.strokeStyle = '#000'; sg.stroke(path);
    reset(sg);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(sc, 0, 0); g.restore();
  }
  function drawPath(g, o) {
    const w = pathWidth(o);
    strokeStyled(g, o.pts, { closed: false, smooth: true, lw: w, s: o.mode === 'texture' ? { mode: 'texture', tex: o.tex, scale: o.scale, adj: o.adj } : { mode: 'color', color: o.color }, dash: dashOf(o, w), cap: o.cap || 'round' });
  }

  /** Partes de una forma: la principal y las añadidas (unión), excluidas (xor: se quita lo superpuesto) o restadas. */
  const shapeParts = o => [{ pts: o.pts, smooth: o.smooth, mode: 'add' }, ...(o.parts || [])];
  // Una parte puede ser un grupo (otra forma completa con sus propias partes) que se combina con el modo indicado
  const flatParts = parts => parts.flatMap(p => p.group ? flatParts(p.group) : [p]);
  // Modos como en Illustrator: unión (add), sustraer (sub), intersecar (int) y excluir (xor)
  const PART_OP = { add: 'source-over', sub: 'destination-out', int: 'destination-in', xor: 'xor' };
  const strokeScale = o => (o.stroke?.w || 14) / 14 * 100;
  function shapeBounds(o) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of flatParts(shapeParts(o))) if (p.mode !== 'sub') for (let i = 0; i < p.pts.length; i += 2) { x0 = Math.min(x0, p.pts[i]); y0 = Math.min(y0, p.pts[i + 1]); x1 = Math.max(x1, p.pts[i]); y1 = Math.max(y1, p.pts[i + 1]); }
    return [x0, y0, x1, y1];
  }
  /** Rellena la máscara de una forma aplicando sus partes en orden (los grupos se calculan aparte). */
  function fillParts(ug, parts, T, W, H, depth = 0) {
    for (const p of parts) {
      ug.globalCompositeOperation = PART_OP[p.mode] || 'source-over';
      if (p.group) {
        const gc = tmp(W, H, 10 + depth), gg = gc.getContext('2d');
        reset(gg); gg.clearRect(0, 0, W, H); gg.setTransform(T); gg.fillStyle = '#000';
        fillParts(gg, p.group, T, W, H, depth + 1);
        reset(gg);
        ug.save(); ug.setTransform(1, 0, 0, 1, 0, 0); ug.drawImage(gc, 0, 0); ug.restore();
      } else ug.fill(polyPath(p.pts, p.smooth));
    }
    ug.globalCompositeOperation = 'source-over';
  }
  /** Dibuja una forma completa: relleno anclado a la forma y contorno por fuera que sigue la silueta (también alrededor de los huecos). */
  function drawShapeItem(g, o, L) {
    const W = g.canvas.width, H = g.canvas.height, T = g.getTransform();
    const parts = shapeParts(o), flat = flatParts(parts);
    const uc = tmp(W, H, 3), ug = uc.getContext('2d');
    reset(ug); ug.clearRect(0, 0, W, H); ug.setTransform(T); ug.fillStyle = '#000';
    fillParts(ug, parts, T, W, H);
    reset(ug);
    const out = tmp(W, H, 2), og = out.getContext('2d');
    reset(og); og.clearRect(0, 0, W, H);
    if (o.fill?.on && o.fill.mode !== 'none') {
      const [bx, by] = shapeBounds(o);
      og.drawImage(uc, 0, 0);
      og.globalCompositeOperation = 'source-in'; og.setTransform(T);
      og.fillStyle = o.fill.mode === 'texture' ? patternAt(og, o.fill, bx, by, o.frot || 0) : (o.fill.color || '#ccc');
      const [x0, y0, x1, y1] = shapeBounds(o);
      og.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
      reset(og);
    }
    if (o.stroke?.on && o.stroke.mode !== 'none') {
      const sw = o.stroke.w || 14;
      // El grosor también escala la textura del contorno
      const ss = { ...o.stroke, scale: strokeScale(o) };
      const kc = tmp(W, H, 4), kg = kc.getContext('2d');
      reset(kg); kg.clearRect(0, 0, W, H); kg.setTransform(T);
      for (const p of flat) strokeStyled(kg, p.pts, { closed: true, smooth: p.smooth, lw: sw * 2, s: ss });
      reset(kg);
      if (flat.length > 1) {
        // Con partes combinadas, el contorno solo se conserva junto a la silueta final (máscara dilatada)
        const dc = tmp(W, H, 5), dg = dc.getContext('2d'), r = sw * Math.hypot(T.a, T.b) + 1;
        reset(dg); dg.clearRect(0, 0, W, H);
        dg.drawImage(uc, 0, 0);
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; dg.drawImage(uc, Math.cos(a) * r, Math.sin(a) * r); dg.drawImage(uc, Math.cos(a) * r * .5, Math.sin(a) * r * .5); }
        kg.globalCompositeOperation = 'destination-in'; kg.drawImage(dc, 0, 0); reset(kg);
      }
      kg.globalCompositeOperation = 'destination-out'; kg.drawImage(uc, 0, 0); reset(kg);
      og.drawImage(kc, 0, 0);
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(out, 0, 0); g.restore();
  }
  /** Convierte las formas antiguas (fusión y resta dentro de una misma capa) al modelo de partes. */
  function migrateShapes(doc) {
    for (const L of doc.layers || []) {
      if (!L.items?.some(o => o.t === 'shape' && (o.mode === 'sub' || o.merge))) continue;
      const out = [];
      let prev = null;
      for (const o of L.items) {
        if (o.t !== 'shape') { out.push(o); prev = null; continue; }
        if (prev && (o.mode === 'sub' || (o.merge && prev.merge))) { (prev.parts ||= []).push({ pts: o.pts, smooth: o.smooth, mode: o.mode === 'sub' ? 'sub' : 'add' }); continue; }
        if (o.mode === 'sub') continue;
        delete o.mode; out.push(o); prev = o;
      }
      L.items = out;
    }
    return doc;
  }

  /* ----- Pintura (capas de pincel) ----- */
  function strokeBox(it) {
    if (it.t === 'fill') return [0, 0, A.W, A.H];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < it.pts.length; i += 2) { x0 = Math.min(x0, it.pts[i]); y0 = Math.min(y0, it.pts[i + 1]); x1 = Math.max(x1, it.pts[i]); y1 = Math.max(y1, it.pts[i + 1]); }
    const m = it.size * 1.2 + 4;
    return [Math.max(0, Math.floor(x0 - m)), Math.max(0, Math.floor(y0 - m)), Math.min(A.W, Math.ceil(x1 + m)), Math.min(A.H, Math.ceil(y1 + m))];
  }
  function strokeMask(mg, it) {
    const pts = it.pts, lw = Math.max(1, it.size), soft = (it.soft ?? 50) / 100;
    if (it.tip === 'spray') {
      const R = A.mulberry(it.seed || 1);
      const dens = Math.max(4, Math.round((it.scatter ?? 50) / 100 * 40));
      mg.fillStyle = '#fff';
      const dot = Math.max(.7, lw * .035);
      for (let i = 0; i < pts.length; i += 2) {
        const [ax, ay] = [pts[i], pts[i + 1]], [bx, by] = i + 2 < pts.length ? [pts[i + 2], pts[i + 3]] : [ax, ay];
        const segs = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (lw * .25)));
        for (let s = 0; s < segs; s++) {
          const cx = ax + (bx - ax) * s / segs, cy = ay + (by - ay) * s / segs;
          for (let k = 0; k < dens; k++) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * lw / 2; mg.globalAlpha = .4 + R() * .6; mg.beginPath(); mg.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, dot, 0, 7); mg.fill(); }
        }
      }
      mg.globalAlpha = 1;
      return;
    }
    const p = smoothPath(pts, false);
    mg.lineCap = it.tip === 'square' ? 'square' : 'round'; mg.lineJoin = it.tip === 'square' ? 'miter' : 'round';
    mg.strokeStyle = '#fff';
    const core = lw * (1 - soft * .6), blur = lw * soft * .42;
    if ((it.capStart === 'taper' || it.capEnd === 'taper') && pts.length >= 4) {
      // Puntas angostas: el grosor crece desde el inicio y/o se afina hacia el final
      const sm = samplePath(pts, false, true, Math.max(1, lw * .12));
      const cum = [0];
      for (let i = 1; i < sm.length; i++) cum.push(cum[i - 1] + Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]));
      const total = cum.at(-1) || 1, tl = Math.min(total * .4, lw * 4);
      const fOf = d => Math.max(.06, Math.min(1, it.capStart === 'taper' ? d / tl : 1, it.capEnd === 'taper' ? (total - d) / tl : 1));
      mg.save();
      if (blur > .5) { mg.shadowColor = '#fff'; mg.shadowBlur = blur; mg.shadowOffsetX = 20000; mg.translate(-20000, 0); }
      mg.lineCap = 'round';
      for (let i = 0; i < sm.length - 1; i++) { mg.lineWidth = Math.max(.5, (blur > .5 ? core : lw) * fOf((cum[i] + cum[i + 1]) / 2)); mg.beginPath(); mg.moveTo(sm[i][0], sm[i][1]); mg.lineTo(sm[i + 1][0], sm[i + 1][1]); mg.stroke(); }
      mg.restore();
      return;
    }
    if (blur > .5) {
      mg.save(); mg.shadowColor = '#fff'; mg.shadowBlur = blur; mg.shadowOffsetX = 20000; mg.translate(-20000, 0);
      mg.lineWidth = Math.max(.5, core); mg.stroke(p); mg.restore();
    } else { mg.lineWidth = lw; mg.stroke(p); }
  }
  function applyPaint(cv, it) {
    const g = cv.getContext('2d');
    reset(g);
    if (it.t === 'fill') {
      if (it.mode === 'erase') { g.clearRect(0, 0, A.W, A.H); return; }
      g.globalAlpha = (it.op ?? 100) / 100; g.fillStyle = styleOf(g, it.mode === 'texture' ? { mode: 'texture', tex: it.tex, scale: it.tscale, rot: it.trot, adj: it.adj } : { mode: 'color', color: it.color }); g.fillRect(0, 0, A.W, A.H);
      reset(g); return;
    }
    const [x0, y0, x1, y1] = strokeBox(it);
    if (x1 <= x0 || y1 <= y0) return;
    const m = tmp(A.W, A.H, 6), mg = m.getContext('2d');
    reset(mg); mg.clearRect(x0, y0, x1 - x0, y1 - y0);
    mg.save(); mg.beginPath(); mg.rect(x0, y0, x1 - x0, y1 - y0); mg.clip();
    strokeMask(mg, it);
    mg.restore();
    if (it.mode === 'erase') { g.globalAlpha = (it.op ?? 100) / 100; g.globalCompositeOperation = 'destination-out'; g.drawImage(m, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); reset(g); return; }
    mg.globalCompositeOperation = 'source-in';
    mg.fillStyle = styleOf(mg, it.mode === 'texture' ? { mode: 'texture', tex: it.tex, scale: it.tscale, rot: it.trot, adj: it.adj } : { mode: 'color', color: it.color });
    mg.fillRect(x0, y0, x1 - x0, y1 - y0);
    reset(mg);
    g.globalAlpha = (it.op ?? 100) / 100;
    g.drawImage(m, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    reset(g);
  }
  function paintCache(R, L) {
    let c = R.paint.get(L.id);
    if (!c) { c = { cv: A.canvas(A.W, A.H), n: 0, items: null }; R.paint.set(L.id, c); }
    if (c.items !== L.items || c.n > L.items.length) { reset(c.cv.getContext('2d')); c.cv.getContext('2d').clearRect(0, 0, A.W, A.H); c.n = 0; c.items = L.items; }
    for (; c.n < L.items.length; c.n++) applyPaint(c.cv, L.items[c.n]);
    return c.cv;
  }

  /* ----- Escena completa ----- */
  function paintScene(g, w, hgt, view, R) {
    const T = [view.k, 0, 0, view.k, -view.x * view.k, -view.y * view.k];
    const doc = R.doc;
    reset(g);
    g.fillStyle = doc.water || WATER; g.fillRect(0, 0, w, hgt);
    const base = doc.land;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (!base.hidden) {
      g.setTransform(...T);
      g.globalAlpha = (base.opacity ?? 100) / 100; g.globalCompositeOperation = base.blend || 'source-over';
      g.drawImage(R.land.img, 0, 0, A.MW * A.CELL, A.MH * A.CELL);
      reset(g);
    }
    const lc = tmp(w, hgt, 0), lg = lc.getContext('2d');
    for (const L of doc.layers) {
      if (L.type === 'folder' || !visible(doc, L)) continue;
      // Rendimiento: una capa opaca y normal se dibuja directamente (sin lienzo intermedio a pantalla completa)
      if ((L.opacity ?? 100) >= 100 && (!L.blend || L.blend === 'source-over') && !(L.items || []).some(o => o.blend && o.blend !== 'source-over')) {
        g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.setTransform(...T);
        drawLayer(g, L, R, view, w, hgt, T);
        g.restore(); reset(g);
        continue;
      }
      reset(lg); lg.clearRect(0, 0, w, hgt);
      lg.imageSmoothingEnabled = true; lg.imageSmoothingQuality = 'high';
      lg.setTransform(...T);
      drawLayer(lg, L, R, view, w, hgt, T);
      reset(g);
      g.globalAlpha = (L.opacity ?? 100) / 100; g.globalCompositeOperation = L.blend || 'source-over';
      g.drawImage(lc, 0, 0);
      reset(g);
    }
  }
  function drawLayer(lg, L, R, view, w, hgt, T) {
    const ks = view.k;
    if (L.type === 'paint') {
      let cv = paintCache(R, L);
      if (R.live && R.live.layer === L.id) {
        const lv = tmp(A.W, A.H, 7), lvg = lv.getContext('2d');
        reset(lvg); lvg.clearRect(0, 0, A.W, A.H); lvg.drawImage(cv, 0, 0);
        applyPaint(lv, R.live.item);
        cv = lv;
      }
      lg.globalAlpha = (L.fill ?? 100) / 100;
      lg.drawImage(cv, 0, 0, A.W, A.H);
      lg.globalAlpha = 1;
      return;
    }
    let items = L.items.length > 1 && L.items.some(o => o.sub) ? L.items.map((o, i) => [o, i]).sort((a, b) => (a[0].sub || 0) - (b[0].sub || 0) || a[1] - b[1]).map(x => x[0]) : L.items;
    if (R.live && R.live.layer === L.id && R.live.item.t !== 'stroke' && R.live.show !== false) items = [...items, R.live.item];
    // Zona visible en coordenadas del mundo (con margen): lo que queda fuera no se dibuja
    const vx0 = view.x - 200, vy0 = view.y - 200, vx1 = view.x + w / ks + 200, vy1 = view.y + hgt / ks + 200;
    for (const o of items) {
      if ((o.t === 'stamp' || o.t === 'text') && (o.x < vx0 - 300 * (o.s || 1) || o.x > vx1 + 300 * (o.s || 1) || o.y < vy0 - 300 * (o.s || 1) || o.y > vy1 + 300 * (o.s || 1))) continue;
      const fn = g => o.t === 'stamp' ? drawStamp(g, o, R, ks) : o.t === 'text' ? drawText(g, o, ks) : o.t === 'path' ? drawPath(g, o) : o.t === 'shape' ? drawShapeItem(g, o, L) : null;
      if (o.clip) {
        const cc = tmp(w, hgt, 1), cg = cc.getContext('2d');
        reset(cg); cg.clearRect(0, 0, w, hgt); cg.setTransform(...T);
        cg.imageSmoothingEnabled = true;
        fn(cg);
        cg.globalCompositeOperation = 'destination-in';
        cg.drawImage(R.land.alpha, 0, 0, A.MW * A.CELL, A.MH * A.CELL);
        reset(lg);
        lg.globalAlpha = (o.op ?? 100) / 100 * (L.fill ?? 100) / 100; lg.globalCompositeOperation = o.blend || 'source-over';
        if (o.blur) lg.filter = `blur(${Math.max(1, 2 * ks)}px)`;
        lg.drawImage(cc, 0, 0);
        reset(lg); lg.setTransform(...T);
      } else {
        lg.save();
        lg.globalAlpha = (o.op ?? 100) / 100 * (L.fill ?? 100) / 100; lg.globalCompositeOperation = o.blend || 'source-over';
        if (o.blur) lg.filter = `blur(${Math.max(1, 2 * ks)}px)`;
        fn(lg);
        lg.restore();
      }
    }
  }
  function makeR(b, doc, land) { return { b, doc, land, paint: new Map(), live: null, onAsset: null }; }
  const lookOf = doc => ({ water: doc.water, color: doc.land.color, tex: doc.land.tex, wtex: doc.waterTex || null });
  function loadLand(doc) {
    A.setSize(doc.w || 2400, doc.h || 1600);
    migrateShapes(doc);
    const land = new A.Land();
    land.decode(doc.land.rle);
    land.setLook(lookOf(doc));
    land.update();
    return land;
  }
  function renderImage(R, scale = 1) {
    const w = Math.round(A.W * scale), hh = Math.round(A.H * scale);
    const cv = A.canvas(w, hh);
    paintScene(cv.getContext('2d'), w, hh, { k: scale, x: 0, y: 0 }, R);
    return cv;
  }
  const thumbOf = R => { const c = renderImage(R, 480 / A.W), url = c.toDataURL('image/jpeg', .82); freeCanvas(c); return url; };
  async function waitFonts(doc) {
    const fams = new Set();
    for (const L of doc.layers) for (const o of L.items || []) if (o.t === 'text') fams.add(fontOf(o));
    try { await Promise.all([...fams].map(f => document.fonts.load(f))); } catch { }
  }

  /* =====================================================================
   *  Generador y «Forjar con IA» (interpreta la descripción en el equipo)
   * ===================================================================== */
  // Elementos que se pueden forjar según el tipo de mapa (se muestran y editan en «Se forjará con»)
  const FORGE_TAGS = {
    world: ['Continente', 'Archipiélago', 'Isla', 'Mar', 'Montañas', 'Colinas', 'Bosques', 'Desierto', 'Nieve', 'Pantano', 'Llanuras', 'Volcanes', 'Tropical', 'Ciudades'],
    city: ['Casas', 'Castillo', 'Caminos', 'Muralla', 'Campos arados', 'Árboles', 'Río', 'Costa', 'Mercado', 'Iglesia', 'Molinos'],
    region: ['Ciudades', 'Aldeas', 'Castillos', 'Caminos', 'Bosques', 'Montañas', 'Colinas', 'Campos arados', 'Mar', 'Nieve', 'Desierto']
  };
  const FORGE_DEFAULT = {
    world: ['Continente', 'Mar', 'Montañas', 'Bosques'],
    city: ['Casas', 'Castillo', 'Caminos', 'Muralla', 'Campos arados', 'Árboles'],
    region: ['Ciudades', 'Aldeas', 'Caminos', 'Bosques', 'Montañas']
  };
  /** Interpreta la descripción (en el equipo, por palabras clave) y propone los elementos del mapa. */
  function readDescription(text, kind = 'world') {
    const t = U.normalize(text);
    const has = (...w) => w.some(x => t.includes(x));
    const tags = new Set();
    const add = (...ts) => ts.forEach(x => FORGE_TAGS[kind]?.includes(x) && tags.add(x));
    if (has('archipielago', 'islas', 'islotes')) add('Archipiélago', 'Mar');
    else if (has('isla')) add('Isla', 'Mar');
    else if (has('continente', 'reino', 'imperio', 'tierras', 'pais')) add('Continente');
    if (has('oceano', 'mar ', 'mares', 'costa', 'bahia', 'golfo', 'puerto', 'playa')) add('Mar', 'Costa');
    if (has('desierto', 'arena', 'dunas', 'arido')) add('Desierto');
    if (has('nieve', 'hielo', 'helad', 'glaciar', 'tundra', 'invierno', 'frio')) add('Nieve');
    if (has('pantano', 'cienaga', 'marisma')) add('Pantano');
    if (has('pradera', 'llanura', 'planicie', 'estepa')) add('Llanuras');
    if (has('montan', 'cordillera', 'sierra', 'picos', 'cumbre', 'macizo')) add('Montañas');
    if (has('colina', 'lomas', 'cerros')) add('Colinas');
    if (has('volcan', 'lava')) add('Volcanes');
    if (has('bosque', 'selva', 'arboleda', 'jungla', 'foresta')) add('Bosques', 'Árboles');
    if (has('arbol', 'jardin', 'huerto', 'parque')) add('Árboles');
    if (has('tropical', 'palmera', 'caribe', 'paraiso')) add('Tropical');
    if (has('ciudad', 'ciudades', 'capital', 'urbe')) add('Ciudades', 'Casas');
    if (has('aldea', 'pueblo', 'villa', 'caserio')) add('Aldeas', 'Casas');
    if (has('casa', 'casas', 'barrio', 'calle')) add('Casas');
    if (has('castillo', 'fortaleza', 'ciudadela', 'alcazar')) add('Castillo', 'Castillos');
    if (has('camino', 'carretera', 'sendero', 'calzada', 'ruta')) add('Caminos');
    if (has('muralla', 'muro', 'amurallad')) add('Muralla');
    if (has('campo', 'cultivo', 'granja', 'arado', 'trigo', 'siembra')) add('Campos arados');
    if (has('rio ', 'rio,', 'rio.', 'arroyo', 'rios')) add('Río');
    if (has('mercado', 'plaza', 'feria')) add('Mercado');
    if (has('iglesia', 'templo', 'catedral', 'capilla')) add('Iglesia');
    if (has('molino')) add('Molinos');
    return { tags: [...tags], water: has('tropical', 'caribe') ? '#2f8f86' : has('helad', 'hielo', 'glaciar') ? '#4a7f93' : WATER };
  }
  function stampLayer(name, list, extra = {}) {
    return { id: U.uid(), type: 'stamps', name, hidden: false, locked: false, lockPos: false, opacity: 100, fill: 100, blend: 'source-over', parent: null,
      items: list.map(d => ({ id: U.uid(), t: 'stamp', set: d.set, v: d.v || 0, x: d.x, y: d.y, s: d.s || 1, r: d.r || 0, fx: !!d.fx, fy: false, sub: d.sub || 0, op: 100, shadow: d.shadow || 'none', blend: 'source-over', blur: false, clip: d.clip ?? true, ...extra })) };
  }
  const baseLayer = (type, name, items) => ({ id: U.uid(), type, name, hidden: false, locked: false, lockPos: false, opacity: 100, fill: 100, blend: 'source-over', parent: null, items });
  const roadItem = (pts, { tex = 'road', size = 260, sub = 0 } = {}) => ({ id: U.uid(), t: 'path', pts, mode: 'texture', tex, color: '#8a6a48', scale: 100, size, style: 'solid', cap: 'round', dash: 170, gap: 230, clip: true, sub, op: 100, blend: 'source-over', blur: false });
  const shapeObj = (pts, { stroke = null, fill = null, smooth = false } = {}) => ({ id: U.uid(), t: 'shape', pts, smooth,
    stroke: { on: !!stroke, mode: 'texture', tex: 'wall', color: '#ffffff', scale: 100, fx: false, fy: false, w: 14, ...(stroke || {}) },
    fill: { on: !!fill, mode: 'texture', tex: 'field', color: '#d9c9a0', scale: 100, ...(fill || {}) }, clip: false, sub: 0, op: 100, blend: 'source-over', blur: false });
  const textObj = (x, y, text, size = 30) => ({ id: U.uid(), t: 'text', x, y, text, font: 'Cinzel', bold: true, size, r: 0, fx: false, fy: false, sub: 3, color: '#ffffff', outline: { on: true, color: '#2a2420', w: 1 }, shadow: true, curve: 0, spacing: 2, lh: 1, align: 'center', op: 95, blend: 'source-over', blur: false });
  // Nombres de lugares inventados (sílabas)
  function placeName(R) {
    const A1 = ['Al', 'Bel', 'Cor', 'Dun', 'El', 'Fen', 'Gal', 'Har', 'Ist', 'Kar', 'Lor', 'Mor', 'Nor', 'Os', 'Ral', 'Sel', 'Tor', 'Val', 'Vel', 'Zar'];
    const A2 = ['a', 'e', 'i', 'o', 'ar', 'en', 'ir', 'or', 'ia', 'el'];
    const A3 = ['dor', 'mar', 'via', 'lis', 'nor', 'rad', 'heim', 'gard', 'mont', 'vale', 'ford', 'ria'];
    const pick = a => a[Math.floor(R() * a.length)];
    return pick(A1) + (R() < .5 ? pick(A2) : '') + pick(A3);
  }
  const segDist = (px, py, pts) => { let best = Infinity; for (let i = 0; i < pts.length - 2; i += 2) { const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3], l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2)); best = Math.min(best, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))); } return best; };
  const wobbly = (R, x0, y0, x1, y1, n = 7, amp = .12) => { const out = [], len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / (len || 1), ny = (x1 - x0) / (len || 1); let off = 0; for (let i = 0; i <= n; i++) { const t = i / n; if (i && i < n) off = off * .5 + (R() - .5) * len * amp; else off = 0; out.push(x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off); } return out; };

  /**
   * Analiza una imagen de referencia en el equipo (sin conexión): agua por el color azul (o por contraste si no
   * hay azules) y, en la tierra, zonas de bosque, pradera, montaña, nieve y arena según el tono de cada celda.
   * Clases: 0 agua · 1 pradera · 2 bosque · 3 montaña · 4 nieve · 5 arena.
   */
  function imageAnalyze(img) {
    const w = A.MW, hh = A.MH, c = A.canvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.max(w / iw, hh / ih);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh);
    g.drawImage(img, (w - iw * k) / 2, (hh - ih * k) / 2, iw * k, ih * k);
    const d = g.getImageData(0, 0, w, hh).data;
    freeCanvas(c);
    const n = w * hh, cls = new Uint8Array(n), lum = new Uint8Array(n);
    const H = new Float32Array(n), S = new Float32Array(n), L = new Float32Array(n);
    let blues = 0;
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2, dd = mx - mn;
      let hu = 0; if (dd) hu = mx === r ? ((gg - b) / dd + 6) % 6 : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4;
      H[i] = hu * 60; S[i] = dd ? dd / (1 - Math.abs(2 * l - 1) || 1) : 0; L[i] = l; lum[i] = Math.round(l * 255);
      if (H[i] >= 175 && H[i] <= 255 && S[i] > .18 && l > .12 && l < .85) blues++;
    }
    const byBlue = blues > n * .04;
    let thr = 128, waterLight = true;
    if (!byBlue) {
      const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[lum[i]]++;
      let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
      let wB = 0, sB = 0, best = 0;
      for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; thr = t; } }
      let light = 0, tot = 0;
      for (let x = 0; x < w; x++) for (const y of [0, hh - 1]) { tot++; if (lum[y * w + x] > thr) light++; }
      for (let y = 0; y < hh; y++) for (const x of [0, w - 1]) { tot++; if (lum[y * w + x] > thr) light++; }
      waterLight = light > tot / 2;
    }
    let ar = 0, ag = 0, ab = 0, an = 0;
    for (let i = 0; i < n; i++) {
      const hu = H[i], s = S[i], l = L[i];
      const water = byBlue ? (hu >= 170 && hu <= 260 && s > .12 && l < .9) : ((lum[i] > thr) === waterLight);
      if (water) { cls[i] = 0; continue; }
      ar += d[i * 4]; ag += d[i * 4 + 1]; ab += d[i * 4 + 2]; an++;
      if (l > .84 && s < .25) cls[i] = 4;
      else if (s < .16 || (hu >= 10 && hu < 42 && l < .5 && s < .55)) cls[i] = 3;
      else if (hu >= 38 && hu < 65 && l > .5) cls[i] = 5;
      else if (hu >= 65 && hu < 175 && l < .36) cls[i] = 2;
      else cls[i] = 1;
    }
    // Filtro de mayoría para quitar ruido
    const out = cls.slice();
    for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
      const cnt = [0, 0, 0, 0, 0, 0];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) cnt[cls[(y + j) * w + x + i]]++;
      let bi = cls[y * w + x], bv = 0; for (let q = 0; q < 6; q++) if (cnt[q] > bv) { bv = cnt[q]; bi = q; }
      if (bv >= 5) out[y * w + x] = bi;
    }
    const counts = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < n; i++) counts[out[i]]++;
    const landN = n - counts[0] || 1, frac = q => counts[q] / landN;
    const tags = [];
    if (counts[0] > n * .03) tags.push('Mar');
    if (frac(2) > .04) tags.push('Bosques');
    if (frac(3) > .04) tags.push('Montañas');
    if (frac(4) > .04) tags.push('Nieve');
    if (frac(5) > .06) tags.push('Desierto');
    const avg = an ? [ar / an, ag / an, ab / an] : [169, 201, 153];
    return { cls: out, counts, tags, color: A.toHex(avg.map(Math.round)), tex: frac(5) > .45 ? 'sand' : frac(4) > .45 ? 'snow' : 'meadow' };
  }
  /** Traza la tierra con la imagen y coloca estampas solo donde la imagen muestra cada cosa. */
  function applyImage(doc, land, an, tags, seed) {
    for (let i = 0; i < an.cls.length; i++) land.mask[i] = an.cls[i] ? 1 : 0;
    land.smooth([0, 0, A.MW, A.MH], 2);
    doc.land.tex = an.tex; doc.land.color = an.color;
    land.setLook(lookOf(doc)); land.update();
    const R = A.mulberry(seed + 11), C = A.CELL, out = [];
    const at = (x, y) => an.cls[Math.min(A.MH - 1, Math.floor(y / C)) * A.MW + Math.min(A.MW - 1, Math.floor(x / C))];
    const placed = [];
    const free = (x, y, dd) => placed.every(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 > dd * dd);
    const mtn = [], trees = [];
    for (let i = 0; i < 14000; i++) {
      const x = 30 + R() * (A.W - 60), y = 40 + R() * (A.H - 70), q = at(x, y);
      if (q === 3 && tags.includes('Montañas') && at(x, y + 30) === 3 && free(x, y, 64)) { placed.push([x, y]); mtn.push({ set: tags.includes('Nieve') && R() < .3 ? 'snowmtn' : 'mountain', x, y, s: .8 + R() * .4, v: Math.floor(R() * 9) }); }
      else if (q === 4 && tags.includes('Nieve') && tags.includes('Montañas') && free(x, y, 70)) { placed.push([x, y]); mtn.push({ set: 'snowmtn', x, y, s: .8 + R() * .4, v: Math.floor(R() * 9) }); }
      else if (q === 2 && tags.includes('Bosques') && free(x, y, 30)) { placed.push([x, y]); trees.push({ set: R() < .3 ? 'pine' : 'tree', x, y, s: .9 + R() * .4, v: Math.floor(R() * 9) }); }
    }
    if (mtn.length) out.push(stampLayer('Montañas', mtn.sort((a, b) => a.y - b.y)));
    if (trees.length) out.push(stampLayer('Bosques', trees.sort((a, b) => a.y - b.y)));
    return out;
  }
  // Generador del panel (sin imagen): tierra aleatoria y, si se pide, montañas y bosques
  function generateInto(doc, land, { ocean, type, seed, add = false, decorate = true, baseTex = true, landTex = null, mountains = .8, forests = .7, snow = false }) {
    const old = add ? land.mask.slice() : null;
    const res = A.generate(land, { ocean, type, seed });
    if (old) for (let i = 0; i < old.length; i++) if (old[i]) land.mask[i] = 1;
    doc.land.tex = baseTex ? (landTex || 'meadow') : null;
    land.setLook(lookOf(doc));
    land.update();
    const out = [];
    if (decorate && (mountains || forests)) {
      const dec = A.decorate(land, res, { seed, mountains, forests, snow });
      if (dec.mountains.length || dec.hills.length) out.push(stampLayer('Montañas', [...dec.hills, ...dec.mountains].sort((a, b) => a.y - b.y)));
      if (dec.forests.length) out.push(stampLayer('Bosques', dec.forests));
    }
    return out;
  }
  // Puntos de tierra separados entre sí (lejos de la costa)
  function landSpots(land, R, n, minD, margin = 120) {
    const pts = [];
    for (let i = 0; i < 6000 && pts.length < n; i++) {
      const x = margin + R() * (A.W - margin * 2), y = margin + R() * (A.H - margin * 2);
      if (![[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]].every(([dx, dy]) => land.isLand(x + dx, y + dy))) continue;
      if (pts.every(p => Math.hypot(p[0] - x, p[1] - y) > minD)) pts.push([x, y]);
    }
    return pts;
  }
  const noHills = layers => layers.forEach(L => { if (L.name === 'Montañas') L.items = L.items.filter(o => o.set !== 'hills'); });
  // Con «Colinas» y sin «Montañas» solo quedan colinas (no se añaden picos que no se pidieron)
  const noPeaks = layers => layers.forEach(L => { if (L.name === 'Montañas') { L.items = L.items.filter(o => o.set === 'hills'); L.name = 'Colinas'; } });
  /** Mundo: mapa general de continentes. */
  function genWorld(doc, land, tags, seed, an) {
    const has = t => tags.includes(t);
    const type = has('Archipiélago') ? 'archipelago' : has('Isla') ? 'island' : 'continent';
    const ocean = type === 'archipelago' ? 74 : type === 'island' ? 70 : has('Mar') ? 55 : 40;
    const landTex = has('Desierto') ? 'sand' : has('Nieve') ? 'snow' : has('Pantano') ? 'swamp' : 'meadow';
    const layers = an ? applyImage(doc, land, an, tags, seed)
      : generateInto(doc, land, { ocean, type, seed, decorate: true, landTex, mountains: has('Montañas') ? 1 : has('Colinas') ? .35 : 0, forests: has('Bosques') ? (has('Desierto') ? .2 : 1) : 0, snow: has('Nieve') });
    if (!has('Colinas')) noHills(layers); else if (!has('Montañas')) noPeaks(layers);
    const R = A.mulberry(seed + 5), extra = [];
    if (has('Volcanes')) landSpots(land, R, 3, 300, 90).forEach(([x, y]) => extra.push({ set: 'volcano', x, y, s: .9, v: Math.floor(R() * 9) }));
    if (has('Tropical')) for (let i = 0; i < 5000 && extra.filter(e => e.set === 'palm').length < 16; i++) { const x = 60 + R() * (A.W - 120), y = 80 + R() * (A.H - 140); if (land.isLand(x, y) && (!land.isLand(x + 40, y) || !land.isLand(x - 40, y))) extra.push({ set: 'palm', x, y, s: 1, v: Math.floor(R() * 9) }); }
    if (extra.length) layers.push(stampLayer('Detalles', extra.sort((a, b) => a.y - b.y)));
    if (has('Ciudades')) {
      const spots = landSpots(land, R, 5, 380);
      layers.forEach(L => { L.items = L.items.filter(o => spots.every(([x, y]) => Math.hypot(o.x - x, o.y - y) > 90)); });
      layers.push(stampLayer('Ciudades', spots.map(([x, y], i) => ({ set: i ? 'village' : 'city', x, y, s: i ? .9 : 1, v: Math.floor(R() * 9), clip: false }))));
      layers.push(baseLayer('text', 'Nombres', spots.map(([x, y]) => textObj(x, y + 58, placeName(R), 26))));
    }
    return layers;
  }
  function rectShape(cx, cy, w, hh, a, opts = {}) {
    const c = Math.cos(a), s = Math.sin(a), pts = [];
    for (const [dx, dy] of [[-w / 2, -hh / 2], [w / 2, -hh / 2], [w / 2, hh / 2], [-w / 2, hh / 2]]) pts.push(cx + dx * c - dy * s, cy + dx * s + dy * c);
    return shapeObj(pts, { fill: { tex: 'field', scale: 45 }, stroke: { tex: 'road', w: 3 }, ...opts });
  }
  /** Región: tierra con varias ciudades y aldeas conectadas por caminos. */
  function genRegion(doc, land, tags, seed, an) {
    const has = t => tags.includes(t);
    const R = A.mulberry(seed + 21);
    const layers = an ? applyImage(doc, land, an, tags, seed)
      : generateInto(doc, land, { ocean: has('Mar') ? 30 : 6, type: 'continent', seed, decorate: true, landTex: has('Desierto') ? 'sand' : has('Nieve') ? 'snow' : 'meadow', mountains: has('Montañas') ? .55 : has('Colinas') ? .25 : 0, forests: has('Bosques') ? .55 : 0, snow: has('Nieve') });
    if (!has('Colinas')) noHills(layers); else if (!has('Montañas')) noPeaks(layers);
    const nC = has('Ciudades') ? 3 + Math.floor(R() * 2) : 0, nV = has('Aldeas') ? 4 + Math.floor(R() * 3) : 0, nK = has('Castillos') ? 1 + Math.floor(R() * 2) : 0;
    const spots = landSpots(land, R, Math.max(2, nC + nV + nK), 300);
    const sets = spots.map((_, i) => i < nC ? 'city' : i < nC + nK ? 'castle' : 'village');
    // Espacio libre alrededor de los lugares: se quitan montañas y árboles que los tapen
    layers.forEach(L => { L.items = L.items.filter(o => spots.every(([x, y]) => Math.hypot(o.x - x, o.y - y) > 110)); });
    if (has('Caminos') && spots.length > 1) {
      // Árbol de expansión mínima: caminos curvos entre los lugares que no cruzan el agua
      const inT = [0], edges = [];
      while (inT.length < spots.length) {
        let best = null;
        for (const a of inT) for (let b = 0; b < spots.length; b++) if (!inT.includes(b)) { const dd = Math.hypot(spots[a][0] - spots[b][0], spots[a][1] - spots[b][1]); if (!best || dd < best[2]) best = [a, b, dd]; }
        inT.push(best[1]); edges.push(best);
      }
      const roads = [];
      for (const [a, b] of edges) for (let k = 0; k < 6; k++) {
        const pts = wobbly(R, spots[a][0], spots[a][1], spots[b][0], spots[b][1], 8, .1 + k * .03);
        let ok = true; for (let i = 0; i < pts.length; i += 2) if (!land.isLand(pts[i], pts[i + 1])) { ok = false; break; }
        if (ok) { roads.push(roadItem(pts, { size: 200 })); break; }
      }
      if (roads.length) {
        layers.forEach(L => { L.items = L.items.filter(o => roads.every(r => segDist(o.x, o.y, r.pts) > 34)); });
        layers.push(baseLayer('path', 'Caminos', roads));
      }
    }
    if (has('Campos arados')) {
      const fields = [];
      for (const [x, y] of spots) for (let i = 0; i < 3; i++) { const a = R() * Math.PI * 2, d = 90 + R() * 60, fx = x + Math.cos(a) * d, fy = y + Math.sin(a) * d; if (land.isLand(fx, fy)) fields.push(rectShape(fx, fy, 60 + R() * 40, 36 + R() * 24, R() * Math.PI)); }
      if (fields.length) layers.push(baseLayer('shape', 'Campos', fields));
    }
    layers.push(stampLayer('Lugares', spots.map(([x, y], i) => ({ set: sets[i], x, y, s: sets[i] === 'city' ? 1 : .85, v: Math.floor(R() * 9), clip: false }))));
    layers.push(baseLayer('text', 'Nombres', spots.map(([x, y], i) => textObj(x, y + (sets[i] === 'city' ? 62 : 46), placeName(R), sets[i] === 'city' ? 28 : 22))));
    return layers;
  }
  /** Ciudad: plano cenital con casas, castillo, caminos, muralla, campos arados y árboles. */
  function genCity(doc, land, tags, seed) {
    const has = t => tags.includes(t);
    const R = A.mulberry(seed + 31), W = A.W, H = A.H;
    const cx = W / 2 + (R() - .5) * 140, cy = H / 2 + (R() - .5) * 90, rw = Math.min(W, H) * .3;
    land.fill(1);
    if (has('Costa')) { const side = R() < .5 ? 1 : -1; for (let y = 0; y < A.MH; y++) { const edge = (side > 0 ? A.MW * .86 : A.MW * .14) + Math.sin(y / 23) * 9 + Math.sin(y / 7) * 3; for (let x = 0; x < A.MW; x++) if (side > 0 ? x > edge : x < edge) land.mask[y * A.MW + x] = 0; } }
    doc.land.tex = 'grass'; doc.land.color = '#9cbb79';
    land.setLook(lookOf(doc)); land.update();
    const layers = [], roads = [];
    const n = 4 + Math.floor(R() * 2), a0 = R() * Math.PI;
    if (has('Caminos') || has('Casas')) for (let i = 0; i < n; i++) {
      const a = a0 + i / n * Math.PI * 2 + (R() - .5) * .3, dx = Math.cos(a), dy = Math.sin(a);
      const t = Math.min(dx > 0 ? (W - cx) / dx : dx < 0 ? -cx / dx : Infinity, dy > 0 ? (H - cy) / dy : dy < 0 ? -cy / dy : Infinity);
      roads.push(wobbly(R, cx, cy, cx + dx * t, cy + dy * t, 9, .05));
    }
    // Calle de ronda dentro de la muralla
    const ring = []; for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2; ring.push(cx + Math.cos(a) * rw * .78 * 1.25, cy + Math.sin(a) * rw * .78); }
    const river = has('Río') ? wobbly(R, -40, R() * H, W + 40, R() * H, 12, .06) : null;
    if (river) layers.push(baseLayer('path', 'Río', [roadItem(river, { tex: 'water', size: 520, sub: -2 })]));
    const fieldsAt = [];
    if (has('Campos arados')) {
      const fields = [];
      for (let i = 0; i < 900 && fields.length < 26; i++) {
        const a = R() * Math.PI * 2, d = rw * (1.45 + R() * 1.6), fx = cx + Math.cos(a) * d * 1.25, fy = cy + Math.sin(a) * d;
        if (fx < 60 || fy < 60 || fx > W - 60 || fy > H - 60 || !land.isLand(fx, fy)) continue;
        const fw = 120 + R() * 110, fh = 70 + R() * 60, rad0 = Math.max(fw, fh) * .55;
        if (roads.some(r => segDist(fx, fy, r) < rad0 + 14) || (river && segDist(fx, fy, river) < 120)) continue;
        if (fieldsAt.some(([x, y, r]) => Math.hypot(x - fx, y - fy) < r + rad0)) continue;
        fieldsAt.push([fx, fy, rad0]);
        let near = null, nd = Infinity; for (const r of roads) { const dd = segDist(fx, fy, r); if (dd < nd) { nd = dd; near = r; } }
        const ang = near ? Math.atan2(near.at(-1) - near[1], near.at(-2) - near[0]) : R() * Math.PI;
        fields.push(rectShape(fx, fy, fw, fh, ang + (R() < .5 ? 0 : Math.PI / 2)));
      }
      if (fields.length) layers.push(baseLayer('shape', 'Campos arados', fields));
    }
    const streets = has('Muralla') || has('Casas') ? [...roads, ring] : roads;
    if (roads.length) layers.push(baseLayer('path', 'Caminos', [...roads.map(p => roadItem(p, { size: 340 })), ...(streets.includes(ring) ? [roadItem(ring, { size: 240 })] : [])]));
    if (has('Muralla')) {
      const wall = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; wall.push(cx + Math.cos(a) * rw * 1.25, cy + Math.sin(a) * rw); }
      layers.push(baseLayer('shape', 'Muralla', [shapeObj(wall, { stroke: { tex: 'wall', w: 18 }, smooth: true })]));
    }
    const houses = [], keep = [];
    const castleAt = has('Castillo') ? [cx, cy, 130] : null, marketAt = has('Mercado') ? [cx + rw * .45, cy + rw * .12, 62] : null, churchAt = has('Iglesia') ? [cx - rw * .45, cy - rw * .08, 58] : null;
    for (const k of [castleAt, marketAt, churchAt]) if (k) keep.push(k);
    const okHouse = (x, y) => x > 20 && y > 20 && x < W - 20 && y < H - 20 && land.isLand(x, y) && (!river || segDist(x, y, river) > 50) && keep.every(([kx, ky, kr]) => Math.hypot(kx - x, ky - y) > kr) && houses.every(o => Math.hypot(o.x - x, o.y - y) > 25) && fieldsAt.every(([fx, fy, fr]) => Math.hypot(fx - x, fy - y) > fr + 10);
    if (has('Casas')) {
      // A lo largo de las calles, orientadas hacia ellas
      for (const r of streets) for (let i = 0; i < r.length - 2; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
        for (let t = 0; t < len; t += 27 + R() * 8) {
          const px = ax + (bx - ax) * t / len, py = ay + (by - ay) * t / len, dc = Math.hypot((px - cx) / 1.25, py - cy);
          if (dc > rw * (has('Muralla') ? 1.6 : 1.9) || R() < (dc > rw ? .55 : .1)) continue;
          for (const side of [-1, 1]) { const off = 30 + R() * 6, hx = px - Math.sin(ang) * off * side, hy = py + Math.cos(ang) * off * side; if (okHouse(hx, hy) && streets.every(rr => segDist(hx, hy, rr) > 24)) houses.push({ set: 'house', x: hx, y: hy, s: .9 + R() * .45, r: ang * 180 / Math.PI + (R() < .2 ? 90 : 0), v: Math.floor(R() * 12) }); }
        }
      }
      // Manzanas dentro de la muralla
      for (let i = 0; i < 2500 && houses.length < 340; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * rw * .95, x = cx + Math.cos(a) * d * 1.25, y = cy + Math.sin(a) * d;
        if (okHouse(x, y) && streets.every(rr => segDist(x, y, rr) > 26)) houses.push({ set: 'house', x, y, s: .85 + R() * .4, r: (a0 * 180 / Math.PI) + (R() < .5 ? 0 : 90) + (R() - .5) * 14, v: Math.floor(R() * 12) });
      }
      if (houses.length) layers.push(stampLayer('Casas', houses.map(o => ({ ...o, r: ((o.r + 540) % 360) - 180 })).sort((a, b) => a.y - b.y), { clip: false }));
    }
    const pois = [];
    if (castleAt) pois.push({ set: 'castle', x: castleAt[0], y: castleAt[1], s: 1.25, clip: false });
    if (marketAt) pois.push({ set: 'market', x: marketAt[0], y: marketAt[1], s: 1, clip: false });
    if (churchAt) pois.push({ set: 'church', x: churchAt[0], y: churchAt[1], s: 1, clip: false });
    if (has('Molinos')) for (let i = 0; i < 3; i++) { const a = R() * Math.PI * 2, x = cx + Math.cos(a) * rw * 1.7, y = cy + Math.sin(a) * rw * 1.3; if (land.isLand(x, y)) pois.push({ set: 'windmill', x, y, s: .9, clip: false }); }
    if (has('Costa')) for (let i = 0; i < 300 && pois.filter(p => p.set === 'ship').length < 3; i++) { const x = R() * W, y = R() * H; if (!land.isLand(x, y) && !land.isLand(x + 60, y) && !land.isLand(x - 60, y)) pois.push({ set: 'ship', x, y, s: .9, clip: false }); }
    if (has('Árboles')) {
      const trees = [];
      const busy = (x, y) => houses.some(o => Math.hypot(o.x - x, o.y - y) < 26) || roads.some(r => segDist(x, y, r) < 28) || (river && segDist(x, y, river) < 46) || keep.some(([kx, ky, kr]) => Math.hypot(kx - x, ky - y) < kr) || Math.hypot((x - cx) / 1.25, y - cy) < rw * 1.05 || fieldsAt.some(([fx, fy, fr]) => Math.hypot(fx - x, fy - y) < fr);
      const centers = Array.from({ length: 9 }, () => [R() * W, R() * H]);
      for (let i = 0; i < 9000 && trees.length < 420; i++) {
        const c = centers[i % centers.length], a = R() * Math.PI * 2, d = Math.sqrt(R()) * 230, x = c[0] + Math.cos(a) * d, y = c[1] + Math.sin(a) * d * .8;
        if (x < 10 || y < 10 || x > W - 10 || y > H - 10 || !land.isLand(x, y) || busy(x, y) || trees.some(t => Math.hypot(t.x - x, t.y - y) < 22)) continue;
        trees.push({ set: 'canopy', x, y, s: .8 + R() * .6, v: Math.floor(R() * 9), clip: false });
      }
      if (trees.length) layers.push(stampLayer('Árboles', trees.sort((a, b) => a.y - b.y)));
    }
    if (pois.length) layers.push(stampLayer('Edificios', pois));
    return layers;
  }
  /** Forja un mapa a partir de los elementos elegidos (y de la imagen de referencia, si la hay). */
  function forge(b, { name, kind, description, seed, tags, image = null }) {
    const p = readDescription(description + ' ' + name, kind);
    const doc = newDoc({ name: name || ({ world: 'Mundo forjado', city: 'Ciudad forjada', region: 'Región forjada' }[kind] || 'Mapa forjado'), kind, description });
    doc.water = p.water;
    A.setSize(doc.w, doc.h);
    const land = new A.Land();
    land.setLook(lookOf(doc));
    const an = image && kind !== 'city' && tags.includes('Costa desde la imagen') ? imageAnalyze(image) : null;
    const layers = kind === 'city' ? genCity(doc, land, tags, seed) : kind === 'region' ? genRegion(doc, land, tags, seed, an) : genWorld(doc, land, tags, seed, an);
    doc.layers.push(...layers.filter(L => L.items.length));
    doc.layers.push(baseLayer('text', 'Título', [{ ...textObj(A.W / 2, 80, doc.name, 64), spacing: 6 }]));
    doc.layers.push(stampLayer('Rosa de los vientos', [{ set: 'compass', x: A.W - 150, y: A.H - 150, s: 1.2, v: 0 }], { clip: false }));
    doc.land.rle = land.encode();
    return { doc, land };
  }

  /* =====================================================================
   *  Lista de mapas
   * ===================================================================== */
  function filtered(b) {
    const s = st(b), q = U.normalize(s.q);
    const list = data(b).filter(m => (!s.groupId || m.groupId === s.groupId) && (s.kind === 'all' || m.kind === s.kind) && (!s.kinds.length || s.kinds.includes(m.kind))
      && (!s.withNotes || (m.notes || []).length) && (!q || U.normalize([m.name, m.description, ...(m.notes || []).map(n => n.title)].join(' ')).includes(q)));
    const by = { recent: (a, z) => (z.updatedAt || '').localeCompare(a.updatedAt || ''), old: (a, z) => (a.createdAt || '').localeCompare(z.createdAt || ''),
      az: (a, z) => (a.name || '').localeCompare(z.name || ''), za: (a, z) => (z.name || '').localeCompare(a.name || '') };
    return [...list].sort(by[s.sort] || by.recent);
  }
  const open = (b, id) => { UI.sound('page'); App.go({ name: 'maps', bookId: b.id, id }); };

  function card(b, m, rerender) {
    const act = (ic, title, fn) => h('button', { title, onclick: e => { e.stopPropagation(); fn(); } }, icon(ic));
    const n = (m.notes || []).length;
    return h('div.mp-card', { onclick: () => open(b, m.id) },
      h('div.mp-card-img', { style: { backgroundImage: U.bg(m.thumb) } }, !m.thumb && icon('map')),
      h('div.mp-card-info',
        h('span.mp-card-kind', KIND_LABEL[m.kind] || 'Mapa'),
        h('h3', m.name || 'Sin título'),
        h('p', m.description ? m.description.slice(0, 140) : 'Sin descripción.'),
        h('div.mp-card-meta', icon('map-pin'), n === 1 ? '1 nota' : n + ' notas', h('span.dotsep'), m.updatedAt ? U.relTime(Date.parse(m.updatedAt)) : '')),
      h('div.hc-card-acts.mp-card-acts',
        act('pencil', 'Editar', () => open(b, m.id)),
        act('copy', 'Duplicar', () => {
          const c = clone(m);
          delete c.versions; // la copia empieza su propio historial de versiones
          Object.assign(c, { id: U.uid(), name: (m.name || 'Mapa') + ' (copia)', createdAt: now(), updatedAt: now() });
          b.maps.splice(b.maps.indexOf(m) + 1, 0, c); Store.commit(b); UI.sound('create'); rerender();
        }),
        act('trash-2', 'Eliminar', async () => {
          if (!(await UI.confirm(`Se eliminará el mapa “${m.name || 'Sin título'}” con sus capas y notas.`, { title: '¿Eliminar mapa?' }))) return;
          b.maps.splice(b.maps.indexOf(m), 1); Store.commit(b); UI.sound('delete'); rerender();
        })));
  }

  function list(view, b) {
    const s = st(b);
    s.kind = 'all'; // sin filtros flotantes por tipo
    const content = h('div');
    const rerender = () => {
      content.innerHTML = '';
      const groups = b.mapGroups;
      if (s.groupId && !groups.some(g => g.id === s.groupId)) s.groupId = null;
      const grp = s.groupId && groups.find(g => g.id === s.groupId);
      const q = U.normalize(s.q);
      const openNew = () => { UI.sound('page'); App.go({ name: 'maps', bookId: b.id, id: 'new', inGroup: grp?.id || null, kind: s.kind !== 'all' ? s.kind : null }); };
      const newCard = !s.q && h('div.char-new.mp-new', { onclick: openNew }, h('div.plus', icon('plus')), 'Nuevo mapa');
      if (grp) {
        const n = data(b).filter(x => x.groupId === grp.id).length;
        content.appendChild(h('div.group-crumbs',
          h('div.gc-row',
            h('button.gc-back', { title: 'Volver', onclick: () => { s.groupId = null; UI.sound('page'); App.refresh(); } }, icon('arrow-left'), s.view === 'groups' ? 'Volver a los grupos' : 'Volver a todo'),
            h('span.gc-sep'),
            h('span.gc-thumb', { style: grp.image ? { backgroundImage: U.bg(grp.image) } : { backgroundColor: grp.folder, color: grp.accent } }, !grp.image && icon(grp.icon || 'folder')),
            h('h2.gc-name', grp.name || 'Sin nombre'),
            h('span.gc-count', n === 1 ? '1 mapa' : n + ' mapas'),
            h('button.btn.sm.ghost', { title: 'Editar grupo', onclick: () => App.go({ name: 'maps', bookId: b.id, group: grp.id, editGroup: true }) }, icon('pencil'))),
          grp.description && h('p.gc-desc', grp.description)));
      }
      const items = filtered(b);
      const groupCell = g => h('div.group-cell',
        Views.characters.folder(b, g, () => { s.groupId = g.id; UI.sound('page'); App.refresh(); }, 'maps'),
        h('button.btn.sm.edit-g', { title: 'Editar grupo', onclick: e => { e.stopPropagation(); App.go({ name: 'maps', bookId: b.id, group: g.id, editGroup: true }); } }, icon('pencil')));
      if (s.view === 'groups' && !grp) {
        content.appendChild(h('div.char-grid',
          h('div.char-new', { onclick: () => App.go({ name: 'maps', bookId: b.id, group: 'new' }) }, h('div.plus', icon('folder-plus')), 'Crear grupo'),
          groups.filter(g => !q || U.normalize(g.name + ' ' + (g.description || '')).includes(q)).map(groupCell)));
      } else {
        const shownGroups = !grp && s.view === 'all' ? groups.filter(g => !q || U.normalize(g.name + ' ' + (g.description || '')).includes(q)) : [];
        content.appendChild(h('div.char-grid.mp-grid', newCard, shownGroups.map(groupCell), items.map(x => card(b, x, rerender))));
      }
      if (!items.length && (s.q || s.kinds.length || s.withNotes) && !(s.view === 'groups' && !grp)) content.appendChild(h('p.muted.italic', { style: { marginTop: '16px' } }, 'Ningún mapa coincide.'));
      U.refreshIcons(content);
    };

    const filterBtn = h('button.tool-btn' + (s.kinds.length || s.withNotes ? '.on' : ''), { title: 'Filtrar' }, icon('filter'));
    filterBtn.onclick = () => {
      const body = h('div.hc-filter',
        h('div.row.between', { style: { padding: '4px 0 8px', gap: '20px' } }, h('span.lbl.accent', 'Tipo de mapa'),
          h('button.link-btn', { onclick: () => { s.kinds = []; s.withNotes = false; UI.closePopover(); filterBtn.classList.remove('on'); rerender(); } }, 'Limpiar')),
        Object.entries(KIND_LABEL).map(([k, l]) => h('label.opt', h('input', { type: 'checkbox', checked: s.kinds.includes(k), onchange: e => {
          e.target.checked ? s.kinds.push(k) : s.kinds.splice(s.kinds.indexOf(k), 1); filterBtn.classList.toggle('on', !!(s.kinds.length || s.withNotes)); rerender();
        } }), l)),
        h('span.lbl.accent', { style: { padding: '10px 0 6px' } }, 'Contenido'),
        h('label.opt', h('input', { type: 'checkbox', checked: s.withNotes, onchange: e => { s.withNotes = e.target.checked; filterBtn.classList.toggle('on', !!(s.kinds.length || s.withNotes)); rerender(); } }), 'Con notas'));
      UI.popover(filterBtn, body);
    };
    const sortBtn = h('button.tool-btn', { title: 'Ordenar' }, icon('arrow-up-down'));
    sortBtn.onclick = () => UI.menu(sortBtn, [['recent', 'Editados recientemente'], ['old', 'Más antiguos primero'], ['az', 'Nombre A-Z'], ['za', 'Nombre Z-A']]
      .map(([k, l]) => ({ label: l, sel: s.sort === k, onclick: () => { s.sort = k; rerender(); } })), { title: 'Ordenar por' });
    const viewBtn = (k, ic, title) => h('button.tool-btn' + (s.view === k ? '.on' : ''), { title, onclick: () => { s.view = k; s.groupId = null; App.refresh(); } }, icon(ic));
    const exportJson = l => download(new Blob([JSON.stringify({ type: 'worldforge-maps', maps: l.map(m => { const c = clone(m); delete c.thumb; return c; }) })], { type: 'application/json' }), `${safeName(b.title || 'Proyecto')} - Mapas.json`);
    const dlBtn = h('button.tool-btn', { title: 'Descargar mapas (JSON)', onclick: () => { const l = filtered(b); if (!l.length) return UI.toast('No hay mapas que descargar', 'err'); exportJson(l); UI.toast(l.length === 1 ? 'Mapa descargado' : `${l.length} mapas descargados`); } }, icon('download'));
    const upBtn = h('button.tool-btn', { title: 'Cargar mapas (JSON)', onclick: () => importJson(b, rerender) }, icon('upload'));
    const shareBtn = h('button.icon-btn', { title: 'Exportar' }, icon('external-link'));
    shareBtn.onclick = () => UI.menu(shareBtn, [
      { label: 'Exportar los visibles como PNG', icon: 'image-down', onclick: async () => {
        const l = filtered(b); if (!l.length) return UI.toast('No hay mapas que exportar', 'err');
        UI.toast('Preparando imágenes…');
        for (const m of l) { const R = makeR(b, m, loadLand(m)); await waitFonts(m); renderImage(R).toBlob(bl => download(bl, safeName(m.name) + '.png'), 'image/png'); }
      } },
      { label: 'Descargar como JSON', icon: 'file-json', onclick: () => dlBtn.click() }
    ], { align: 'right', plain: true });
    const kindPill = h('div.mp-kinds', KINDS.map(([k, ic, title]) => h('button' + (s.kind === k ? '.on' : ''), { title, onclick: () => { s.kind = k; UI.sound('click'); App.refresh(); } }, icon(ic))));
    const forgeBtn = h('button.btn.primary.mp-forge', { onclick: () => forgeDialog(b) }, icon('sparkles'), 'Forjar con IA');

    const head = UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Mapas' }], title: 'Mapas', help: 'maps', actions: [shareBtn] });

    view.appendChild(h('div.page.chars-page.mp-page',
      head,
      h('div.toolbar.chars-toolbar.mp-toolbar',
        h('div.search-in', icon('search'), h('input', { placeholder: 'Buscar…', value: s.q, oninput: U.debounce(e => { s.q = e.target.value; rerender(); }, 150) })),
        filterBtn, sortBtn,
        h('button.tool-btn', { title: 'Crear grupo', onclick: () => App.go({ name: 'maps', bookId: b.id, group: 'new' }) }, icon('folder-plus')),
        h('div.tool-group', viewBtn('all', 'layout-grid', 'Ver todo: grupos y mapas'), viewBtn('maps', 'globe', 'Solo mapas'), viewBtn('groups', 'folder', 'Grupos')),
        upBtn, dlBtn,
        h('span.grow'),
        forgeBtn),
      content));
    rerender();
  }

  async function importJson(b, rerender) {
    const [f] = await U.pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const listIn = d.maps || (Array.isArray(d) ? d : [d]);
      let n = 0;
      for (const m of listIn) {
        if (!m || !Array.isArray(m.layers) || !m.land) continue;
        const c = { ...newDoc(), ...clone(m), id: U.uid(), groupId: null, createdAt: now(), updatedAt: now() };
        try { const R = makeR(b, c, loadLand(c)); await waitFonts(c); c.thumb = thumbOf(R); } catch { }
        data(b).unshift(c); n++;
      }
      if (!n) throw new Error('el archivo no contiene mapas');
      Store.commit(b); UI.toast(n === 1 ? 'Mapa cargado' : `${n} mapas cargados`); rerender();
    } catch (e) { UI.toast('No se pudo cargar: ' + e.message, 'err'); }
  }

  // Mapa forjado que aún no se ha guardado: se abre en el editor y solo se guarda al pulsar «Guardar»
  let pendingForge = null;
  function forgeDialog(b) {
    const s = st(b);
    let kind = s.kind !== 'all' && FORGE_TAGS[s.kind] ? s.kind : 'world';
    const name = h('input', { placeholder: 'Aldara, el Reino de las Brumas…' });
    const desc = h('textarea', { rows: 5, placeholder: 'Describe el lugar: un archipiélago tropical con volcanes, una ciudad amurallada junto a un río con campos de trigo, una región de aldeas unidas por caminos…' });
    let refImg = null, imgTags = [];
    // Elementos: los propone la descripción (y la imagen); se pueden quitar y añadir a mano
    const removed = new Set(), added = new Set();
    const autoTags = () => {
      const p = readDescription(desc.value + ' ' + name.value, kind).tags;
      const base = new Set(p.length ? p : FORGE_DEFAULT[kind]);
      // Lo esencial de cada tipo: una región son ciudades unidas por caminos; una ciudad, casas y calles
      ({ region: ['Ciudades', 'Caminos'], city: ['Casas', 'Caminos'] }[kind] || []).forEach(t => base.add(t));
      if (refImg && kind !== 'city') { base.add('Costa desde la imagen'); imgTags.forEach(t => FORGE_TAGS[kind].includes(t) && base.add(t)); }
      return base;
    };
    const tags = () => { const t = autoTags(); removed.forEach(x => t.delete(x)); added.forEach(x => FORGE_TAGS[kind].includes(x) && t.add(x)); return [...t]; };
    const chips = h('div.mp-forge-tags');
    const paintTags = () => {
      const list = tags();
      const addBtn = h('button.mp-tag.add', { type: 'button', title: 'Añadir un elemento', onclick: e => {
        const rest = FORGE_TAGS[kind].filter(t => !list.includes(t));
        if (!rest.length) return UI.toast('Ya están todos los elementos de este tipo de mapa');
        UI.menu(e.currentTarget, rest.map(t => ({ label: t, onclick: () => { removed.delete(t); added.add(t); paintTags(); } })), { plain: true });
      } }, icon('plus'), 'Añadir');
      chips.replaceChildren(...list.map(t => h('span.mp-tag.edit', t, h('button', { type: 'button', title: 'Quitar «' + t + '»', onclick: () => { added.delete(t); removed.add(t); paintTags(); } }, icon('x')))),
        ...(list.length ? [] : [h('span.small.muted', 'Sin elementos: añade al menos uno.')]), addBtn);
      U.refreshIcons(chips);
    };
    // Imagen de referencia: subir, pegar o enlace (igual que en Personajes y Wiki); se analiza en el equipo
    const refBox = h('div.mp-forge-ref');
    const loadRef = async src => {
      try {
        const blob = await Silhouette.blobOf(src);
        const im = new Image(); im.src = URL.createObjectURL(blob);
        await im.decode();
        if (refImg) URL.revokeObjectURL(refImg.src);
        refImg = im;
        imgTags = kind === 'city' ? [] : imageAnalyze(im).tags;
        paintRef(); paintTags();
      } catch { UI.toast('No se pudo leer la imagen (si es un enlace, prueba a descargarla y subirla)', 'err', 6000); }
    };
    const paintRef = () => {
      refBox.replaceChildren(refImg
        ? h('div.mp-ref-prev', h('img', { src: refImg.src, alt: '' }), h('div.grow', h('b.small', 'Imagen de referencia'), h('p.small.muted', { style: { margin: '2px 0 0' } }, kind === 'city' ? 'En los mapas de ciudad la imagen no se usa: elige Mundo o Región para trazar la costa con ella.' : 'La costa, el terreno, los bosques y las montañas se toman de la imagen.')),
          h('button.btn.sm.ghost', { title: 'Quitar la imagen', onclick: () => { URL.revokeObjectURL(refImg.src); refImg = null; imgTags = []; removed.delete('Costa desde la imagen'); paintRef(); paintTags(); } }, icon('x')))
        : UI.imageDrop({ cls: 'mp-forge-drop', title: 'Imagen de referencia (opcional)', sub: 'Suelta una imagen, haz clic para elegirla, pégala o usa un enlace.', onPick: loadRef }));
      U.refreshIcons(refBox);
    };
    paintRef();
    desc.addEventListener('input', paintTags); name.addEventListener('input', paintTags);
    const wiki = (b.wiki || []).filter(w => w.title);
    const wikiSel = !!wiki.length && h('select', { onchange: e => {
      const w = wiki.find(x => x.id === e.target.value);
      if (!w) return;
      if (!name.value.trim()) name.value = w.title;
      const txt = [w.summary, U.stripHtml(w.html || w.content || ''), ...(w.sections || []).map(x => U.stripHtml(x.html || x.text || x.value || ''))].filter(Boolean).join('\n').trim();
      desc.value = (desc.value ? desc.value + '\n' : '') + txt.slice(0, 1500);
      paintTags();
    } }, h('option', { value: '' }, 'Elegir una entrada…'), wiki.map(w => h('option', { value: w.id }, w.title)));
    const kindHint = h('p.small.muted', { style: { margin: '6px 0 0' } });
    const paintHint = () => { kindHint.textContent = { world: 'Mapa general de continentes, mares y relieve.', city: 'Plano de una ciudad: casas, castillo, calles, muralla, campos arados y árboles.', region: 'Mapa de una región con ciudades y aldeas conectadas por caminos.' }[kind]; };
    paintHint();
    const kindSeg = UI.seg(Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })), kind, v => { kind = v; removed.clear(); added.clear(); if (refImg) imgTags = v === 'city' ? [] : imageAnalyze(refImg).tags; paintHint(); paintRef(); paintTags(); }, 'full');
    paintTags();
    const m = UI.modal({
      title: 'Forjar con IA', sub: 'Describe el lugar y la app genera un mapa editable a partir de tu descripción.',
      body: h('div.stack', { style: { gap: '16px' } },
        h('label.field', h('span', 'Nombre del mapa'), name),
        h('div.field', h('span.lbl', 'Tipo'), kindSeg, kindHint),
        wikiSel && h('label.field', h('span', 'Usar una entrada de la Wiki'), wikiSel),
        h('label.field', h('span', 'Descripción'), desc),
        h('div.field', h('span.lbl', 'Referencia visual'), refBox),
        h('div.field', h('span.lbl', 'Se forjará con'), chips),
        h('p.small.muted.italic', { style: { margin: 0 } }, 'Se interpreta en tu equipo, sin conexión. El mapa se abre en el editor y se guarda cuando pulses «Guardar».')),
      onClose: () => { if (refImg) URL.revokeObjectURL(refImg.src); },
      footer: [h('button.btn', { onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: async e => {
          const list = tags();
          if (!list.length) return UI.toast('Añade al menos un elemento', 'err');
          e.currentTarget.disabled = true;
          UI.toast('Forjando el mapa…');
          await new Promise(r => setTimeout(r, 30));
          const seed = Math.floor(Math.random() * 1e9);
          const { doc } = forge(b, { name: name.value.trim(), kind, description: desc.value.trim(), seed, tags: list, image: refImg });
          doc.groupId = s.groupId || null;
          pendingForge = doc;
          m.close(); UI.sound('success');
          App.go({ name: 'maps', bookId: b.id, id: 'new', forged: true });
        } }, icon('sparkles'), 'Forjar')]
    });
    U.refreshIcons(m.box);
  }

  /* =====================================================================
   *  Editor
   * ===================================================================== */
  // Opciones de las herramientas (se recuerdan durante la sesión)
  const O = {
    select: { filter: 'all', layerOnly: false },
    land: { add: true, size: 80, rough: 6, smooth: true },
    brush: { tip: 'round', capStart: 'round', capEnd: 'round', size: 100, op: 100, soft: 100, mode: 'texture', tex: 'water', color: WATER, tscale: 100, trot: 0, scatter: 50, adj: { hue: 0, sat: 0, bright: 0 } },
    stamp: { set: 'mountain', asset: null, v: 0, rand: false, s: 100, r: 0, sub: 0, fx: false, fy: false, op: 100, shadow: 'none', blend: 'source-over', blur: false, clip: false, place: 'many', autosel: 'auto', more: false, area: 0, density: 100, rangle: 'off', rflip: false },
    path: { prec: 100, mode: 'color', tex: 'road', color: '#2233bb', scale: 100, size: 100, style: 'dashed', cap: 'round', dash: 170, gap: 230, clip: false, sub: 0, op: 100, blend: 'source-over', blur: false, guides: false },
    shape: { geom: 'rect', stroke: { on: true, mode: 'texture', tex: 'wall', color: '#ffffff', scale: 100, fx: false, fy: false, w: 14 }, fill: { on: false, mode: 'color', tex: 'sand', color: '#d9c9a0', scale: 100 }, clip: false, sub: 0, op: 100, blend: 'source-over', blur: false, guides: false },
    text: { text: 'Texto', font: 'Cinzel', bold: false, size: 56, r: 0, sub: 3, fx: false, fy: false, color: '#ffffff', outline: { on: true, color: '#000000', w: 1 }, shadow: false, curve: 0, spacing: 0, lh: 1, align: 'center', op: 90, blend: 'source-over', blur: false },
    gen: { target: 'land', baseTex: true, ocean: 65, type: 'continent', decorate: true, clearAll: false, seed: 0 },
    zoom: { mode: 'in' }
  };
  const TOOLS = [
    ['select', 'navigation', 'Seleccionar (V)'], ['land', 'mountain', 'Tierra (L)'], ['brush', 'brush', 'Pincel (B)'], ['stamp', 'castle', 'Estampas (E)'],
    ['path', 'spline', 'Trazo libre (P)'], ['shape', 'squares-unite', 'Forma (F)'], ['text', 'type', 'Texto (T)'], ['notes', 'file-text', 'Notas (N)'],
    ['gen', 'earth', 'Generador (G)'], ['zoom', 'zoom-in', 'Zoom (Z)'], ['hand', 'hand', 'Mano: mover el mapa (H)']
  ];
  // Buscatrazos como en Illustrator: se aplica a las formas seleccionadas (o a la seleccionada y las que toca)
  const SHAPE_MODES = [
    { value: 'union', icon: 'squares-unite', label: 'Unión', title: 'Unión: une las formas en una sola' },
    { value: 'sub', icon: 'squares-subtract', label: 'Sustraer', title: 'Sustraer: las formas de delante recortan a la de atrás' },
    { value: 'int', icon: 'squares-intersect', label: 'Intersecar', title: 'Intersecar: conserva solo la zona común' },
    { value: 'xor', icon: 'squares-exclude', label: 'Excluir', title: 'Excluir: elimina la zona donde se superponen' }
  ];
  const KEYS = { v: 'select', l: 'land', b: 'brush', e: 'stamp', p: 'path', f: 'shape', t: 'text', n: 'notes', g: 'gen', z: 'zoom', h: 'hand' };
  const kindOf = o => o.t;
  const TYPE_NAME = { stamp: 'Estampa', text: 'Texto', path: 'Trazo', shape: 'Forma', stroke: 'Pincel' };

  function editor(view, b, route) {
    const orig = route.id === 'new' ? null : data(b).find(x => x.id === route.id);
    if (route.id !== 'new' && !orig) return App.go({ name: 'maps', bookId: b.id }, { push: false });
    const forged = !orig && route.forged && pendingForge ? pendingForge : null;
    let doc = orig ? clone(orig) : forged || newDoc({ groupId: route.inGroup, kind: route.kind || 'world' });
    delete doc.thumb;
    // Historial de versiones (como en Figma): vive en el mapa guardado, fuera del documento que se edita
    const versions = orig?.versions ? clone(orig.versions) : [];
    delete doc.versions;
    doc.layers ||= []; doc.notes ||= [];
    let land = loadLand(doc);
    const R = makeR(b, doc, land);
    const S = (state['ed'] ||= { right: window.innerWidth >= 1100, acc: 'desc' });
    let tool = 'select', panelOpen = false, active = doc.layers.at(-1)?.id || 'land';
    let lsel = new Set([active]);
    let sel = new Set(), selNote = null, dirty = false;
    const V = { k: 1, x: 0, y: 0, fitK: 1 };
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);

    /* ----- Guardar y salir ----- */
    const saveBtn = h('button.btn.primary.save-btn.hc-save', { onclick: () => save() }, 'Guardar');
    const touch = () => { const was = dirty; dirty = true; saveBtn.classList.add('dirty'); saveBtn.classList.remove('saved'); if (!was && S.acc === 'versions') setTimeout(() => drawVersions(), 0); };
    const titleIn = h('input.hc-title', { value: doc.name, placeholder: 'Nuevo mapa', maxlength: 80, oninput: e => { doc.name = e.target.value; touch(); } });
    const MAX_VERSIONS = 30; // versiones sin nombre que se conservan (las que tienen nombre no se borran solas)
    const verSig = d => { const c = clone(d); delete c.updatedAt; delete c.name; return JSON.stringify(c); };
    /** Guarda el mapa y añade una versión al historial (con nombre si se indica). */
    async function save(auto = false, named = null) {
      doc.name = doc.name.trim() || 'Mapa sin título';
      titleIn.value = doc.name;
      doc.land.rle = land.encode();
      doc.updatedAt = now();
      await waitFonts(doc);
      const copy = clone(doc);
      try { copy.thumb = thumbOf(R); } catch { }
      // Nueva versión: cada guardado crea una; si nada cambió desde la última, solo se le pone nombre
      const last = versions[0], sig = verSig(doc);
      if (last && verSig(last.doc) === sig) { if (named) Object.assign(last, named); }
      else {
        versions.unshift({ id: U.uid(), at: doc.updatedAt, by: 'Tú', thumb: copy.thumb || null, doc: clone(doc), ...(named || {}) });
        const unnamed = versions.filter(v => !v.name);
        if (unnamed.length > MAX_VERSIONS) for (const v of unnamed.slice(MAX_VERSIONS)) versions.splice(versions.indexOf(v), 1);
      }
      copy.versions = versions;
      const listM = data(b);
      const i = listM.findIndex(x => x.id === doc.id);
      if (i >= 0) { copy.createdAt = listM[i].createdAt; listM[i] = copy; } else { copy.createdAt = doc.updatedAt; listM.unshift(copy); }
      Store.commit(b);
      dirty = false; route.id = doc.id;
      saveBtn.classList.remove('dirty'); saveBtn.classList.add('saved');
      setTimeout(() => saveBtn.classList.remove('saved'), 1400);
      if (!auto) { UI.sound('success'); UI.toast(named ? 'Versión «' + named.name + '» guardada' : 'Mapa guardado'); }
      if (pendingForge === doc) pendingForge = null;
      if (S.acc === 'versions') drawVersions();
    }
    // Persistir cambios del historial (nombres, borrados) sin tocar el resto del mapa guardado
    const commitVersions = () => { const m = data(b).find(x => x.id === doc.id); if (m) { m.versions = versions; Store.commit(b); } };
    const confirmLeave = () => new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
      const m = UI.modal({
        title: 'Cambios sin guardar', size: 'sm', cls: 'centered',
        body: h('p', { style: { textAlign: 'center' } }, 'Has hecho cambios en este mapa que aún no se han guardado. ¿Qué quieres hacer?'),
        footer: [
          h('button.btn.danger', { onclick: () => { dirty = false; finish(true); } }, icon('trash-2'), 'Descartar'),
          h('button.btn.primary', { onclick: async () => { await save(); finish(true); } }, icon('save'), 'Guardar')
        ],
        onClose: () => finish(false)
      });
      U.refreshIcons(m.box);
    });
    App.setLeaveGuard(() => dirty ? confirmLeave() : null);
    const close = () => App.go({ name: 'maps', bookId: b.id }, { push: false });

    /* ----- Historial (deshacer / rehacer) ----- */
    const hist = [];
    let hi = -1, maskRef = land.mask.slice(), landChanged = false;
    function snap(label) {
      if (landChanged) { maskRef = land.mask.slice(); landChanged = false; }
      const json = JSON.stringify(doc);
      if (hist[hi] && hist[hi].json === json && hist[hi].mask === maskRef) return;
      hist.splice(hi + 1);
      hist.push({ label, at: Date.now(), json, mask: maskRef });
      if (hist.length > 80) hist.shift();
      hi = hist.length - 1;
      if (hist.length > 1) touch();
      paintUndo();
    }
    const snapSoon = U.debounce(label => snap(label), 450);
    function restore(i) {
      const s = hist[i];
      if (!s) return;
      hi = i;
      const keepName = doc.name;
      doc = JSON.parse(s.json); doc.name = keepName;
      R.doc = doc; R.paint.clear();
      const resized = (doc.w || 2400) !== A.W || (doc.h || 1600) !== A.H;
      if (resized) { A.setSize(doc.w || 2400, doc.h || 1600); land = new A.Land(); R.land = land; maskRef = null; }
      if (s.mask !== maskRef) { land.mask.set(s.mask); maskRef = s.mask; }
      land.setLook(lookOf(doc));
      land.update();
      if (resized) fit();
      sel.clear();
      if (active !== 'land' && !doc.layers.some(L => L.id === active)) active = doc.layers.at(-1)?.id || 'land';
      lsel = new Set([active]);
      touch(); paintUndo(); render(); drawLayers(); rebuildUI(); drawPins(); drawNotesList();
    }
    const undo = () => { if (hi > 0) { restore(hi - 1); UI.sound('click'); } };
    const redo = () => { if (hi < hist.length - 1) { restore(hi + 1); UI.sound('click'); } };

    /* ----- Capas ----- */
    const layerById = id => doc.layers.find(L => L.id === id);
    const activeL = () => active === 'land' ? null : layerById(active);
    const LAYER_TYPE = { stamp: 'stamps', text: 'text', path: 'path', shape: 'shape', stroke: 'paint' };
    // Cada elemento vectorial (estampa, texto, trazo, forma) vive en su propia capa; el pincel pinta en la capa de pintura activa
    function ensureLayer(type, name) {
      const L = activeL();
      if (type === 'paint' && L && L.type === 'paint' && !locked(doc, L) && visible(doc, L)) return L;
      return newLayer(type, name);
    }
    function newLayer(type, name, from = activeL()) {
      const L = from;
      const nl = { id: U.uid(), type, name, hidden: false, locked: false, opacity: 100, fill: 100, blend: 'source-over', parent: L?.type === 'folder' ? L.id : (L?.parent || null), items: [] };
      const at = L ? doc.layers.indexOf(L) + 1 : 0;
      doc.layers.splice(L?.type === 'folder' ? doc.layers.indexOf(L) : at, 0, nl);
      active = nl.id; lsel = new Set([active]);
      drawLayersSoon();
      return nl;
    }
    // Quita una capa recién creada que se quedó vacía (gesto cancelado)
    function dropIfEmpty(L) {
      if (!L || L.items.length) return;
      const i = doc.layers.indexOf(L);
      if (i < 0) return;
      doc.layers.splice(i, 1);
      active = doc.layers[Math.min(i, doc.layers.length) - 1]?.id || doc.layers.at(-1)?.id || 'land';
      lsel = new Set([active]);
      drawLayersSoon();
    }
    const stampName = o => o.set === 'asset' ? (prefs(b).assets.find(a => a.id === o.asset)?.name || 'Estampa') : (A.stampDef(o.set)?.name || 'Estampa');
    const layerNameOf = o => o.t === 'stamp' ? stampName(o) : o.t === 'text' ? (String(o.text || 'Texto').split('\n')[0].slice(0, 28) || 'Texto') : o.t === 'path' ? 'Trazo' : o.t === 'shape' ? 'Forma' : 'Capa';
    function findObj(id) {
      for (const L of doc.layers) { if (L.type === 'folder') continue; const o = L.items.find(x => x.id === id); if (o) return { o, L }; }
      return null;
    }
    const selObj = () => sel.size === 1 ? findObj([...sel][0]) : null;

    /* ----- Geometría de objetos ----- */
    // Todas las listas de puntos de un objeto (una forma puede tener partes unidas o restadas)
    const ptsLists = o => o.t === 'shape' ? flatParts(shapeParts(o)).map(p => p.pts) : o.pts ? [o.pts] : [];
    const inPoly = (p, x, y) => { let inside = false; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = p[i * 2], yi = p[i * 2 + 1], xj = p[j * 2], yj = p[j * 2 + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; } return inside; };
    function bbox(o) {
      if (o.t === 'stamp') { const [w, hh] = stampSize(R, o); return { cx: o.x, cy: o.y, w, h: hh, r: o.r || 0 }; }
      if (o.t === 'text') { const m = textMetrics(o); const extra = Math.abs(o.curve || 0) / 100 * m.w * .35; return { cx: o.x, cy: o.y, w: m.w + 8, h: m.h + extra + 6, r: o.r || 0 }; }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      if (o.t === 'shape') [x0, y0, x1, y1] = shapeBounds(o);
      else for (let i = 0; i < o.pts.length; i += 2) { x0 = Math.min(x0, o.pts[i]); y0 = Math.min(y0, o.pts[i + 1]); x1 = Math.max(x1, o.pts[i]); y1 = Math.max(y1, o.pts[i + 1]); }
      const m = o.t === 'path' ? pathWidth(o) / 2 + 2 : (o.stroke?.on ? (o.stroke.w || 14) / 2 : 2);
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0 + m * 2, h: y1 - y0 + m * 2, r: 0 };
    }
    function hit(o, x, y) {
      const bb = bbox(o);
      if (o.t === 'stamp' || o.t === 'text') {
        const c = Math.cos(-rad(bb.r)), s = Math.sin(-rad(bb.r)), dx = x - bb.cx, dy = y - bb.cy;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        return Math.abs(lx) <= bb.w / 2 && Math.abs(ly) <= bb.h / 2;
      }
      if (Math.abs(x - bb.cx) > bb.w / 2 + 6 / V.k || Math.abs(y - bb.cy) > bb.h / 2 + 6 / V.k) return false;
      const tol = (o.t === 'path' ? pathWidth(o) / 2 : (o.stroke?.w || 14)) + 6 / V.k;
      const near = (p, open) => {
        const n = p.length / 2;
        for (let i = 0; i < n - (open ? 1 : 0); i++) {
          const j = (i + 1) % n, ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1];
          const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = U.clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2, 0, 1);
          if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= tol) return true;
        }
        return false;
      };
      if (o.t === 'path') return near(o.pts, true);
      const parts = flatParts(shapeParts(o));
      if (parts.some(p => near(p.pts, false))) return true;
      if (o.fill?.on) return inShape(o, x, y);
      return false;
    }
    // Punto dentro del área de la forma, aplicando sus partes en orden (unión, exclusión y resta)
    function inShape(o, x, y) { return inParts(shapeParts(o), x, y); }
    function inParts(parts, x, y) {
      let inside = false;
      for (const p of parts) {
        const v = p.group ? inParts(p.group, x, y) : inPoly(p.pts, x, y);
        if (p.mode === 'sub') { if (v) inside = false; }
        else if (p.mode === 'xor') { if (v) inside = !inside; }
        else if (p.mode === 'int') inside = inside && v;
        else if (v) inside = true;
      }
      return inside;
    }
    function pick(x, y, filter = O.select.filter) {
      const layers = O.select.layerOnly && activeL() ? [activeL()] : [...doc.layers].reverse();
      for (const L of layers) {
        if (L.type === 'folder' || L.type === 'paint' || !visible(doc, L) || locked(doc, L)) continue;
        const items = L.items.map((o, i) => [o, i]).sort((a, b) => (b[0].sub || 0) - (a[0].sub || 0) || b[1] - a[1]);
        for (const [o] of items) if ((filter === 'all' || filter === o.t) && !o.locked && hit(o, x, y)) return { o, L };
      }
      return null;
    }
    function moveObj(o, dx, dy) {
      if (o.pts) { for (const p of ptsLists(o)) for (let i = 0; i < p.length; i += 2) { p[i] += dx; p[i + 1] += dy; } }
      else if (Number.isFinite(o.x)) { o.x += dx; o.y += dy; }
    }
    function scaleObj(o, f) {
      if (o.t === 'stamp') o.s = U.clamp((o.s || 1) * f, .05, 20);
      else if (o.t === 'text') o.size = U.clamp(Math.round(o.size * f * 10) / 10, 4, 600);
      else {
        const bb = bbox(o);
        for (const p of ptsLists(o)) for (let i = 0; i < p.length; i += 2) { p[i] = bb.cx + (p[i] - bb.cx) * f; p[i + 1] = bb.cy + (p[i + 1] - bb.cy) * f; }
        if (o.t === 'shape') { if (o.stroke) o.stroke.w = U.clamp(Math.round((o.stroke.w || 14) * f * 10) / 10, 1, 240); if (o.fill) o.fill.scale = U.clamp((o.fill.scale || 100) * f, 5, 800); }
      }
    }
    function rotateObj(o, da) {
      if (o.t === 'stamp' || o.t === 'text') o.r = ((o.r || 0) + da + 540) % 360 - 180;
      else {
        const bb = bbox(o), c = Math.cos(rad(da)), s = Math.sin(rad(da));
        for (const p of ptsLists(o)) for (let i = 0; i < p.length; i += 2) { const dx = p[i] - bb.cx, dy = p[i + 1] - bb.cy; p[i] = bb.cx + dx * c - dy * s; p[i + 1] = bb.cy + dx * s + dy * c; }
        if (o.t === 'shape') o.frot = ((o.frot || 0) + da) % 360;
      }
    }
    function corners(bb) {
      const c = Math.cos(rad(bb.r)), s = Math.sin(rad(bb.r));
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b2]) => [bb.cx + a * bb.w / 2 * c - b2 * bb.h / 2 * s, bb.cy + a * bb.w / 2 * s + b2 * bb.h / 2 * c]);
    }
    const toScreen = (x, y) => [(x - V.x) * V.k, (y - V.y) * V.k];

    /* ----- DOM principal ----- */
    const cv = h('canvas.mp-canvas');
    const ctx = cv.getContext('2d');
    const pins = h('div.mp-pins');
    const selMenuBtn = h('button.mp-sel-menu', { title: 'Opciones', onclick: e => { e.stopPropagation(); contextMenu(selMenuBtn); } }, icon('menu'));
    const panel = h('div.mp-panel');
    const stage = h('div.mp-stage', cv, pins, selMenuBtn, panel);
    const zoomBox = h('div.conn-zoom.mp-zoom',
      h('button.icon-btn', { title: 'Acercar', onclick: () => zoomBy(1.25) }, icon('plus')),
      h('button.icon-btn', { title: 'Alejar', onclick: () => zoomBy(1 / 1.25) }, icon('minus')),
      h('button.icon-btn', { title: 'Encajar', onclick: () => { fit(); render(); } }, icon('scan')));
    stage.appendChild(zoomBox);
    const toolsCol = h('div.mp-tools');
    const quick = h('div.mp-quick');
    const undoBtn = h('button.mp-ib', { title: 'Deshacer (Ctrl+Z)', onclick: undo }, icon('undo-2'));
    const redoBtn = h('button.mp-ib', { title: 'Rehacer (Ctrl+Y)', onclick: redo }, icon('redo-2'));
    const histBtn = h('button.mp-ib', { title: 'Historial' }, icon('history'));
    const paintUndo = () => { undoBtn.disabled = hi <= 0; redoBtn.disabled = hi >= hist.length - 1; };
    histBtn.onclick = () => {
      const items = hist.map((s, i) => ({ s, i })).reverse().slice(0, 40);
      const body = h('div.mp-hist', h('div.menu-title.lbl', 'Historial'), items.map(({ s, i }) => h('div.menu-item.plain' + (i === hi ? '.sel' : '') + (i > hi ? '.mp-future' : ''), { onclick: () => { UI.closePopover(); restore(i); } },
        h('span.grow', s.label), h('span.small.muted', new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })))));
      UI.popover(histBtn, body, { width: 260 });
    };
    const menuBtn = h('button.mp-ib', { title: 'Menú' }, icon('menu'));
    menuBtn.onclick = () => UI.menu(menuBtn, [
      { label: 'Encajar el mapa', icon: 'scan', onclick: () => { fit(); render(); } },
      { label: 'Preferencias de mapa…', icon: 'ratio', onclick: mapPrefs },
      { label: 'Color del agua…', icon: 'droplet', onclick: () => pickColor(doc.water, c => { doc.water = c; doc.waterTex = null; land.setLook(lookOf(doc)); land.update(); render(); snapSoon('Color del agua'); }, menuBtn) },
      { label: 'Exportar imagen PNG', icon: 'image-down', onclick: () => exportPng(1) },
      { label: 'Exportar en alta resolución (×2)', icon: 'image-down', onclick: () => exportPng(2) },
      { label: 'Descargar mapa (JSON)', icon: 'file-json', onclick: exportJsonOne },
      '-',
      { label: 'Guardar versión con nombre…', icon: 'bookmark-plus', onclick: () => nameVersion() },
      { label: 'Historial de versiones', icon: 'history', onclick: () => { S.acc = 'versions'; if (!S.right) collapse.click(); drawSide(); } },
      '-',
      { label: 'Atajos de teclado', icon: 'keyboard', onclick: shortcuts }
    ], { plain: true });
    const prefsBtn = h('button.mp-ib', { title: 'Preferencias de mapa', onclick: () => mapPrefs() }, icon('ratio'));

    const shareBtn = h('button.mp-ib', { title: 'Exportar' }, icon('share'));
    /* Preferencias de mapa: agrandar o recortar el lienzo */
    function mapPrefs() {
      let w = A.W, hh = A.H, ax = 1, ay = 1, keep = false;
      const ow = A.W, oh = A.H, ratio = ow / oh;
      const thumb = renderImage(R, 220 / Math.max(ow, oh));
      const prev = h('canvas.mp-prefs-prev', { width: 260, height: 190 });
      const paintPrev = () => {
        const g = prev.getContext('2d');
        g.clearRect(0, 0, 260, 190);
        const k = Math.min(240 / Math.max(w, ow), 170 / Math.max(hh, oh));
        const cw = w * k, ch = hh * k, cx = 130 - cw / 2, cy = 95 - ch / 2;
        const mx = cx + (w - ow) * ax / 2 * k, my = cy + (hh - oh) * ay / 2 * k;
        g.fillStyle = doc.water || WATER; g.fillRect(cx, cy, cw, ch);
        g.save(); g.beginPath(); g.rect(cx, cy, cw, ch); g.clip(); g.globalAlpha = .95; g.drawImage(thumb, mx, my, ow * k, oh * k); g.restore();
        g.strokeStyle = '#e0a030'; g.lineWidth = 2; g.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2);
        g.setLineDash([4, 3]); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1; g.strokeRect(mx, my, ow * k, oh * k); g.setLineDash([]);
        info.textContent = `${w} × ${hh} px · ${w >= ow && hh >= oh ? (w === ow && hh === oh ? 'sin cambios' : 'se agrega espacio') : 'se recorta el mapa'}`;
      };
      const info = h('span.small.muted');
      const num = (get, set) => { const inp = h('input', { type: 'number', min: 400, max: 8000, step: 10, value: get() }); inp.addEventListener('change', () => { set(U.clamp(Math.round(+inp.value || get()), 400, 8000)); sync2(); }); return inp; };
      const wIn = num(() => w, v => { w = v; if (keep) hh = Math.round(v / ratio); });
      const hIn = num(() => hh, v => { hh = v; if (keep) w = Math.round(v * ratio); });
      const sync2 = () => { wIn.value = w; hIn.value = hh; grid.querySelectorAll('button').forEach((bt, i) => bt.classList.toggle('on', i === ay * 3 + ax)); paintPrev(); };
      const grid = h('div.mp-anchor', [0, 1, 2].flatMap(y => [0, 1, 2].map(x => h('button', { title: 'Anclar ' + ['arriba', 'al centro', 'abajo'][y] + ' ' + ['a la izquierda', 'al centro', 'a la derecha'][x], onclick: () => { ax = x; ay = y; sync2(); } }, h('i')))));
      const presets = [['Actual', ow, oh], ['3:2', 2400, 1600], ['16:9', 2560, 1440], ['4:3', 2400, 1800], ['1:1', 2000, 2000], ['Vertical', 1600, 2400], ['Panorámico', 3200, 1400]];
      const m = UI.modal({
        title: 'Preferencias de mapa', sub: 'Agranda o recorta el espacio del mapa. El ancla indica hacia dónde se queda el contenido actual.', cls: 'mp-prefs-modal',
        body: h('div.mp-prefs',
          h('div.mp-prefs-left',
            h('div.mp-prefs-presets', presets.map(([l, pw, ph]) => h('button.btn.sm', { onclick: () => { w = pw; hh = ph; sync2(); } }, l))),
            h('div.mp-prefs-dims', h('label.field', h('span', 'Ancho (px)'), wIn), h('span.mp-prefs-x', '×'), h('label.field', h('span', 'Alto (px)'), hIn)),
            h('label.mp-check', h('input', { type: 'checkbox', onchange: e => { keep = e.target.checked; } }), h('span', 'Mantener la proporción')),
            h('div.field', h('span.lbl', 'Ancla'), grid)),
          h('div.mp-prefs-right', prev, info)),
        footer: [h('button.btn', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn.primary', { onclick: () => { m.close(); if (w !== ow || hh !== oh) resizeMap(w, hh, ax, ay); } }, 'Aplicar')]
      });
      U.refreshIcons(m.box);
      sync2();
    }
    function resizeMap(nw, nh, ax, ay) {
      const oMW = A.MW, oMH = A.MH, old = land.mask;
      const cdx = Math.round((nw - A.W) * ax / 2 / A.CELL), cdy = Math.round((nh - A.H) * ay / 2 / A.CELL);
      const dx = cdx * A.CELL, dy = cdy * A.CELL;
      for (const L of doc.layers) if (L.type !== 'folder') for (const o of L.items) moveObj(o, dx, dy);
      for (const n of doc.notes) { n.x = U.clamp(n.x + dx, 0, nw); n.y = U.clamp(n.y + dy, 0, nh); }
      doc.w = nw; doc.h = nh;
      A.setSize(nw, nh);
      land = new A.Land(); R.land = land;
      for (let y = 0; y < oMH; y++) { const ny = y + cdy; if (ny < 0 || ny >= A.MH) continue; for (let x = 0; x < oMW; x++) { const nx = x + cdx; if (nx >= 0 && nx < A.MW && old[y * oMW + x]) land.mask[ny * A.MW + nx] = 1; } }
      land.setLook(lookOf(doc)); land.update();
      R.paint.clear(); landChanged = true;
      fit(); snap('Tamaño del mapa'); render(); drawPins(); drawLayers();
      UI.toast(`El mapa ahora mide ${nw} × ${nh} px`);
    }
    shareBtn.onclick = () => UI.menu(shareBtn, [
      { label: 'Imagen PNG', icon: 'image-down', onclick: () => exportPng(1) },
      { label: 'Imagen PNG (×2)', icon: 'image-down', onclick: () => exportPng(2) },
      { label: 'Mapa editable (JSON)', icon: 'file-json', onclick: exportJsonOne }
    ], { plain: true });
    async function exportPng(scale) {
      try {
        UI.toast('Preparando imagen…');
        await waitFonts(doc);
        renderImage(R, scale).toBlob(bl => { download(bl, safeName(doc.name) + '.png'); UI.toast('Mapa exportado como imagen'); }, 'image/png');
      } catch (e) { UI.toast('No se pudo exportar: ' + e.message, 'err'); }
    }
    function exportJsonOne() {
      const c = clone(doc); c.land.rle = land.encode();
      download(new Blob([JSON.stringify({ type: 'worldforge-maps', maps: [c] })], { type: 'application/json' }), safeName(doc.name) + '.json');
    }
    function shortcuts() {
      UI.modal({ title: 'Atajos del editor de mapas', body: h('div.panel.panel-rows', [
        ['V · L · B · E · P · F · T · N · G · Z', 'Herramientas'], ['Ctrl + Z / Ctrl + Y', 'Deshacer / rehacer'], ['Supr', 'Eliminar la selección'], ['Ctrl + C / Ctrl + V', 'Copiar / pegar'],
        ['Ctrl + D', 'Duplicar'], ['Ctrl + L', 'Bloquear la selección'], ['Espacio + arrastrar', 'Mover el mapa'], ['Rueda / pellizco', 'Zoom'], ['Flechas', 'Mover la selección'], ['Esc', 'Quitar la selección']
      ].map(([k, d]) => h('div.prow', h('span.kbd', k), h('div.grow.ui.small', d)))) });
    }
    // Siempre el mismo selector de color que la muestra de color del moodboard
    function pickColor(value, onpick, anchor) {
      Views.moodboard.colorPicker(value || '#000000', c => onpick(c, true), c => onpick(c, false), anchor || null);
    }

    /* ----- Panel derecho: descripción y capas ----- */
    const side = h('aside.mp-side');
    const layerList = h('div.mp-layer-list');
    const layerCtl = h('div.mp-layer-ctl');
    const descBox = h('textarea.mp-desc', { placeholder: 'Información de tu mundo…', oninput: e => { doc.description = e.target.value; touch(); } });
    descBox.value = doc.description || '';
    const kindSeg = () => UI.seg(Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })), doc.kind || 'world', v => { doc.kind = v; touch(); }, 'full.mp-kind-seg');
    function drawSide() {
      side.innerHTML = '';
      const acc = (key, ic, title, body) => h('section.mp-acc.mp-acc-' + key + (S.acc === key ? '.open' : ''),
        h('button.mp-acc-head', { onclick: () => { S.acc = S.acc === key ? null : key; UI.sound('click'); drawSide(); } }, icon(ic), h('span', title), icon('chevron-down', 'mp-acc-caret')),
        S.acc === key && h('div.mp-acc-body', body));
      side.append(
        acc('desc', 'info', 'Descripción', [descBox]),
        acc('layers', 'layers', 'Capas del mapa', [layerCtl, layerList,
          h('div.mp-layer-foot',
            h('span.mp-layer-hint.small.muted', 'Shift / Ctrl para elegir varias'),
            h('button.mp-ib', { title: 'Crear carpeta (con las capas elegidas)', onclick: newFolder }, icon('folder-plus')),
            h('button.mp-ib', { title: 'Eliminar capa', onclick: deleteLayer }, icon('trash-2')))]),
        acc('versions', 'history', 'Historial de versiones', [verBox]));
      U.refreshIcons(side);
      if (S.acc === 'layers') drawLayers();
      if (S.acc === 'versions') drawVersions();
    }

    /* ----- Historial de versiones (como en Figma) ----- */
    const verBox = h('div.mp-versions');
    let verNamedOnly = false;
    const dayLabel = d => { const t = new Date(); t.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0); const diff = Math.round((t - x) / 864e5); return diff === 0 ? 'Hoy' : diff === 1 ? 'Ayer' : new Date(d).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: x.getFullYear() === t.getFullYear() ? undefined : 'numeric' }); };
    const timeOf = d => new Date(d).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    /** Pide nombre y descripción y guarda una versión con nombre (si el mapa no cambió, nombra la última). */
    async function nameVersion(v = null) {
      const name = h('input', { value: v?.name || '', placeholder: 'Ej.: Costa terminada', maxlength: 60 });
      const desc = h('textarea', { rows: 3, placeholder: 'Qué cambió en esta versión (opcional)' }); desc.value = v?.desc || '';
      const ok = await new Promise(res => {
        let done = false; const fin = r => { if (done) return; done = true; m.close(); res(r); };
        const m = UI.modal({ title: v ? (v.name ? 'Editar versión' : 'Ponerle nombre a la versión') : 'Guardar versión con nombre', size: 'sm',
          sub: v ? 'Guardada ' + dayLabel(v.at).toLowerCase() + ' a las ' + timeOf(v.at) : 'Guarda el mapa y marca este punto en el historial.',
          body: h('div.stack', { style: { gap: '12px' } }, h('label.field', h('span', 'Nombre'), name), h('label.field', h('span', 'Descripción'), desc)),
          footer: [h('button.btn', { onclick: () => fin(false) }, 'Cancelar'), h('button.btn.primary', { onclick: () => { if (!name.value.trim()) { name.focus(); return UI.toast('Escribe un nombre', 'err'); } fin(true); } }, icon('bookmark-check'), 'Guardar')],
          onClose: () => fin(false) });
        U.refreshIcons(m.box); setTimeout(() => name.focus(), 50);
      });
      if (!ok) return;
      const info = { name: name.value.trim(), desc: desc.value.trim() };
      if (v) { Object.assign(v, info); commitVersions(); drawVersions(); UI.toast('Versión actualizada'); }
      else await save(false, info);
    }
    /** Vuelve a una versión: se carga en el editor como un cambio más (se puede deshacer) y se guarda como versión nueva. */
    async function restoreVersion(v) {
      if (!(await UI.confirm(`El mapa volverá a como estaba ${v.name ? '«' + v.name + '»' : dayLabel(v.at).toLowerCase() + ' a las ' + timeOf(v.at)}. El estado actual queda en el historial, así que no se pierde nada.`, { title: '¿Restaurar esta versión?', ok: 'Restaurar' }))) return;
      if (dirty) await save(true); // lo actual queda como versión antes de volver atrás
      const d = clone(v.doc);
      const W0 = A.W, H0 = A.H, resized = (d.w || 2400) !== W0 || (d.h || 1600) !== H0;
      if (resized) A.setSize(d.w || 2400, d.h || 1600);
      const tl = new A.Land(); tl.decode(d.land.rle); const mask = tl.mask.slice();
      if (resized) A.setSize(W0, H0);
      d.name = doc.name;
      hist.splice(hi + 1); hist.push({ label: 'Restaurar versión', at: Date.now(), json: JSON.stringify(d), mask }); hi = hist.length - 1;
      restore(hi);
      await save(true, { name: 'Restaurada: ' + (v.name || dayLabel(v.at) + ' ' + timeOf(v.at)), restored: v.id });
      UI.sound('success'); UI.toast('Versión restaurada');
    }
    function previewVersion(v) {
      const m = UI.modal({ title: v.name || 'Versión sin nombre', sub: dayLabel(v.at) + ' · ' + timeOf(v.at), size: 'wide', cls: 'mp-ver-modal',
        body: h('div.mp-ver-prev', v.thumb ? h('img', { src: v.thumb, alt: '' }) : h('p.muted', 'Sin vista previa'), v.desc && h('p.small', v.desc),
          h('p.small.muted', v.doc.layers.filter(L => L.type !== 'folder').length + ' capas · ' + (v.doc.notes || []).length + ' notas · ' + (v.doc.w || 2400) + ' × ' + (v.doc.h || 1600) + ' px')),
        footer: [h('button.btn', { onclick: () => m.close() }, 'Cerrar'), h('button.btn.primary', { onclick: () => { m.close(); restoreVersion(v); } }, icon('rotate-ccw'), 'Restaurar esta versión')] });
      U.refreshIcons(m.box);
    }
    function versionMenu(v, anchor, isCurrent) {
      UI.menu(anchor, [
        { label: 'Ver esta versión', icon: 'eye', onclick: () => previewVersion(v) },
        !isCurrent && { label: 'Restaurar esta versión', icon: 'rotate-ccw', onclick: () => restoreVersion(v) },
        { label: v.name ? 'Editar nombre y descripción' : 'Ponerle nombre', icon: 'pencil', onclick: () => nameVersion(v) },
        { label: 'Duplicar como mapa nuevo', icon: 'copy', onclick: () => {
          const c = clone(v.doc); Object.assign(c, { id: U.uid(), name: (v.name || doc.name) + ' (copia)', createdAt: now(), updatedAt: now(), thumb: v.thumb });
          data(b).unshift(c); Store.commit(b); UI.sound('create'); UI.toast('Se creó «' + c.name + '» en tus mapas');
        } },
        '-',
        { label: 'Eliminar del historial', icon: 'trash-2', danger: true, onclick: async () => {
          if (!(await UI.confirm('Esta versión desaparecerá del historial. El mapa actual no cambia.', { title: '¿Eliminar versión?' }))) return;
          versions.splice(versions.indexOf(v), 1); commitVersions(); drawVersions();
        } }
      ].filter(Boolean), { plain: true });
    }
    function drawVersions() {
      if (!verBox.isConnected && S.acc !== 'versions') return;
      const list = verNamedOnly ? versions.filter(v => v.name) : versions;
      const head = h('div.mp-ver-head',
        h('button.btn.sm', { onclick: () => nameVersion() }, icon('bookmark-plus'), 'Guardar versión'),
        h('label.mp-check.small', h('input', { type: 'checkbox', checked: verNamedOnly, onchange: e => { verNamedOnly = e.target.checked; drawVersions(); } }), 'Solo con nombre'));
      const rows = [];
      if (dirty || !versions.length) rows.push(h('div.mp-ver.current', h('span.mp-ver-dot'), h('div.grow', h('b', 'Versión actual'), h('small.muted', versions.length ? 'Cambios sin guardar' : 'Pulsa «Guardar» para empezar el historial'))));
      let day = null;
      list.forEach(v => {
        const dl = dayLabel(v.at);
        if (dl !== day) { day = dl; rows.push(h('div.mp-ver-day.lbl', dl)); }
        const isCurrent = !dirty && v === versions[0];
        const row = h('div.mp-ver' + (v.name ? '.named' : '') + (isCurrent ? '.current' : ''), { title: 'Ver opciones de esta versión', onclick: e => versionMenu(v, row, isCurrent), ondblclick: () => previewVersion(v) },
          v.thumb ? h('img.mp-ver-thumb', { src: v.thumb, alt: '' }) : h('span.mp-ver-thumb'),
          h('div.grow',
            h('b', v.name || (isCurrent ? 'Versión actual' : 'Guardado ' + timeOf(v.at))),
            v.desc && h('small.mp-ver-desc', v.desc),
            h('small.muted', (v.name || isCurrent ? timeOf(v.at) + ' · ' : '') + (v.by || 'Tú'))),
          h('button.mp-ib.mp-ver-more', { title: 'Opciones', onclick: e => { e.stopPropagation(); versionMenu(v, e.currentTarget, isCurrent); } }, icon('ellipsis')));
        rows.push(row);
      });
      if (verNamedOnly && !list.length) rows.push(h('p.small.muted', 'Aún no hay versiones con nombre.'));
      verBox.replaceChildren(head, h('div.mp-ver-list', rows));
      U.refreshIcons(verBox);
    }
    // Miniaturas de capa en caché (se rehacen solo si cambia lo que muestran)
    const thumbCache = new Map();
    function layerThumb(L) {
      if (L !== 'land' && L.type !== 'folder') {
        const o = L.items[0];
        const key = L.type + '|' + (o ? JSON.stringify(o.t === 'stamp' ? [o.t, o.set, o.v, o.asset] : o.t === 'shape' ? [o.t, o.stroke, o.fill] : o.t === 'text' ? [o.t] : [o.t, o.mode, o.tex, o.color]) : '');
        const hit = thumbCache.get(L.id);
        if (hit && hit.key === key) { const c = A.canvas(64, 64); c.getContext('2d').drawImage(hit.c, 0, 0); return c; }
        const c = makeThumb(L);
        if (c && (o?.t !== 'stamp' || o.set !== 'asset' || assetImg(b, o.asset))) thumbCache.set(L.id, { key, c });
        if (!c) return c;
        const out = A.canvas(64, 64); out.getContext('2d').drawImage(c, 0, 0); return out;
      }
      return makeThumb(L);
    }
    function makeThumb(L) {
      const c = A.canvas(64, 64), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
      if (L === 'land') { if (land.any()) { g.drawImage(land.img, 0, 0, land.img.width, land.img.height, 0, 10, 64, 43); } return c; }
      if (L.type === 'folder') return null;
      const o = L.items[0];
      if (!o) return c;
      if (L.type === 'text' || o.t === 'text') { g.fillStyle = '#111'; g.font = '700 46px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('T', 32, 34); return c; }
      if (o.t === 'stamp') { const im = o.set === 'asset' ? assetImg(b, o.asset, render) : A.sprite(o.set, o.v || 0, 64); if (im) { const ar = (im.naturalWidth || im.width) / (im.naturalHeight || im.height); const w = ar > 1 ? 56 : 56 * ar, hh = ar > 1 ? 56 / ar : 56; g.drawImage(im, 32 - w / 2, 32 - hh / 2, w, hh); } return c; }
      if (o.t === 'path') { g.strokeStyle = styleOf(g, o) || '#333'; g.lineWidth = 3; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(8, 10); g.bezierCurveTo(40, 10, 20, 50, 56, 54); g.stroke(); return c; }
      const s = o.t === 'shape' ? (o.stroke?.on ? o.stroke : o.fill) : o;
      const st2 = o.t === 'stroke' || o.t === 'fill' ? (o.mode === 'texture' ? { mode: 'texture', tex: o.tex } : { mode: 'color', color: o.color }) : s;
      const ss = st2 && styleOf(g, { ...st2, scale: 40 });
      if (ss) { g.fillStyle = ss; g.fillRect(4, 4, 56, 56); }
      return c;
    }
    let drag = null;
    // Orden de las filas tal como se ven (de arriba abajo)
    function rowOrder() {
      const out = [];
      for (const L of [...doc.layers].reverse().filter(L => !L.parent || !layerById(L.parent))) {
        out.push(L.id);
        if (L.type === 'folder' && L.open !== false) for (const c of [...doc.layers].reverse().filter(x => x.parent === L.id)) out.push(c.id);
      }
      out.push('land');
      return out;
    }
    // Clic en una capa: Ctrl/Cmd suma o quita capas sueltas, Shift elige un tramo; además selecciona sus elementos en el mapa
    function clickLayer(e, id) {
      if ((e.ctrlKey || e.metaKey) && id !== 'land') {
        lsel.delete('land');
        if (lsel.has(id) && lsel.size > 1) { lsel.delete(id); if (active === id) active = [...lsel].at(-1); }
        else { lsel.add(id); active = id; }
      } else if (e.shiftKey && active) {
        const ord = rowOrder(), a = ord.indexOf(active), z = ord.indexOf(id);
        lsel = new Set(ord.slice(Math.min(a, z), Math.max(a, z) + 1).filter(x => x !== 'land' || id === 'land' && a === z));
        if (!lsel.size) lsel.add(id);
      } else { lsel = new Set([id]); active = id; }
      const ids = [];
      const addItems = L => { if (!L || L.type === 'paint' || locked(doc, L) || !visible(doc, L)) return; if (L.type === 'folder') { doc.layers.filter(x => x.parent === L.id).forEach(addItems); return; } for (const o of L.items) if (!o.locked) ids.push(o.id); };
      for (const lid of lsel) addItems(layerById(lid));
      sel = new Set(ids);
      UI.sound('click'); drawLayers();
      // Se abre la herramienta que edita lo elegido
      const kinds = new Set([...sel].map(findObj).filter(Boolean).map(f => f.o.t));
      const one = lsel.size === 1 ? (id === 'land' ? 'land' : layerById(id)) : null;
      const want = kinds.size === 1 ? [...kinds][0] : !sel.size && one === 'land' ? 'land' : !sel.size && one?.type === 'paint' ? 'brush' : null;
      if (want && tool !== want) { setTool(want, true); return; }
      if (want && PANEL_TITLE[want]) panelOpen = true;
      rebuildUI(); render();
    }
    function toggleLock(meta) {
      meta.locked = !meta.locked;
      if (meta.locked) {
        const Ls = meta === doc.land ? [] : meta.type === 'folder' ? doc.layers.filter(x => x.parent === meta.id) : [meta];
        for (const L of Ls) for (const o of L.items) sel.delete(o.id);
      }
      UI.sound('click'); snap(meta.locked ? 'Bloquear capa' : 'Desbloquear capa'); drawLayers(); rebuildUI(); render();
    }
    function drawLayers() {
      if (!layerList.isConnected && S.acc !== 'layers') return;
      layerList.innerHTML = '';
      const row = (L, depth) => {
        const isLand = L === 'land', id = isLand ? 'land' : L.id;
        const meta = isLand ? doc.land : L;
        const th = layerThumb(L);
        const el = h('div.mp-layer' + (lsel.has(id) ? '.active' : '') + (active === id ? '.focus' : '') + (meta.hidden ? '.off' : '') + (meta.locked ? '.locked' : '') + (!isLand && L.type === 'folder' ? '.folder' : ''), {
          style: { paddingLeft: (8 + depth * 18) + 'px' }, 'data-id': id,
          onclick: e => { if (e.target.closest('button') || drag?.moved) return; clickLayer(e, id); },
          ondblclick: async e => { if (e.target.closest('button')) return; const n = await UI.prompt('Nombre de la capa', { value: meta.name }); if (n) { meta.name = n; snap('Renombrar capa'); drawLayers(); } }
        },
          h('button.mp-eye', { title: meta.hidden ? 'Mostrar' : 'Ocultar', onclick: e => { e.stopPropagation(); meta.hidden = !meta.hidden; render(); snap(meta.hidden ? 'Ocultar capa' : 'Mostrar capa'); drawLayers(); } }, icon(meta.hidden ? 'eye-off' : 'eye')),
          !isLand && L.type === 'folder'
            ? [h('button.mp-caret', { title: L.open === false ? 'Desplegar carpeta' : 'Plegar carpeta', onclick: e => { e.stopPropagation(); L.open = L.open === false; UI.sound('click'); drawLayers(); } }, icon(L.open === false ? 'chevron-right' : 'chevron-down')),
              h('button.mp-fold', { onclick: e => { e.stopPropagation(); L.open = L.open === false; drawLayers(); } }, icon(L.open === false ? 'folder' : 'folder-open'))]
            : h('span.mp-thumb', th),
          h('span.mp-lname', meta.name || 'Capa'),
          h('button.mp-lock' + (meta.locked ? '.on' : ''), { title: meta.locked ? 'Capa bloqueada: clic para desbloquear' : 'Bloquear capa', onclick: e => { e.stopPropagation(); toggleLock(meta); } }, icon(meta.locked ? 'lock' : 'lock-open')));
        if (!isLand) el.addEventListener('pointerdown', e => startLayerDrag(e, id));
        return el;
      };
      const byId = new Map(doc.layers.map(L => [L.id, L])), kidsOf = new Map();
      for (const L of [...doc.layers].reverse()) if (L.parent && byId.has(L.parent)) { if (!kidsOf.has(L.parent)) kidsOf.set(L.parent, []); kidsOf.get(L.parent).push(L); }
      const top = [...doc.layers].reverse().filter(L => !L.parent || !byId.has(L.parent));
      const frag = document.createDocumentFragment();
      for (const L of top) {
        if (L.type !== 'folder') { frag.appendChild(row(L, 0)); continue; }
        // La carpeta es un contenedor a todo el ancho con sus capas dentro; se pliega con la flecha
        const kids = kidsOf.get(L.id) || [];
        const box = h('div.mp-folder-box' + (L.open === false ? '.closed' : ''), row(L, 0));
        if (L.open !== false) { for (const c of kids) box.appendChild(row(c, 1)); if (!kids.length) box.appendChild(h('div.mp-folder-empty.small.muted', 'Carpeta vacía: arrastra capas aquí')); }
        frag.appendChild(box);
      }
      frag.appendChild(row('land', 0));
      layerList.appendChild(frag);
      U.refreshIcons(layerList); // una sola pasada de iconos para toda la lista
      drawLayerCtl();
    }
    // Arrastrar capas (una o todas las elegidas) para ordenarlas o meterlas en una carpeta
    function startLayerDrag(e, id) {
      if (e.button !== 0 || e.target.closest('button')) return;
      const sx = e.clientX, sy = e.clientY;
      const ids = lsel.has(id) ? rowOrder().filter(x => x !== 'land' && lsel.has(x)) : [id];
      drag = { moved: false, target: null, how: null };
      const clear = () => layerList.querySelectorAll('.drop-above,.drop-below,.drop-into').forEach(x => x.classList.remove('drop-above', 'drop-below', 'drop-into'));
      let scrollT = 0;
      const mv = ev => {
        if (!drag.moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        if (!drag.moved) { drag.moved = true; layerList.classList.add('dragging-layers'); ids.forEach(x => layerList.querySelector(`[data-id="${x}"]`)?.classList.add('dragging')); }
        clear();
        const lr = layerList.getBoundingClientRect();
        clearInterval(scrollT);
        if (ev.clientY < lr.top + 26) scrollT = setInterval(() => { layerList.scrollTop -= 10; }, 30);
        else if (ev.clientY > lr.bottom - 26) scrollT = setInterval(() => { layerList.scrollTop += 10; }, 30);
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mp-layer');
        if (!over || !layerList.contains(over) || ids.includes(over.dataset.id)) { drag.target = null; return; }
        const tid = over.dataset.id, T = tid === 'land' ? null : layerById(tid);
        const r = over.getBoundingClientRect(), y = (ev.clientY - r.top) / r.height;
        const how = !T ? 'above' : T.type === 'folder' && y > .28 && y < .72 && !ids.some(x => layerById(x)?.type === 'folder') ? 'into' : y < .5 ? 'above' : 'below';
        over.classList.add('drop-' + how);
        drag.target = tid; drag.how = how;
      };
      const up = () => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        clearInterval(scrollT);
        layerList.classList.remove('dragging-layers'); clear();
        const d = drag;
        setTimeout(() => { drag = null; }, 0);
        if (d.moved && d.target) moveLayers(ids, d.target, d.how);
        else if (d.moved) drawLayers();
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    }
    function moveLayers(ids, target, how) {
      const list = ids.map(layerById).filter(Boolean);
      // Las filas vienen de arriba abajo; se colocan una tras otra conservando su orden
      let t = target, hw = how;
      if (how === 'above') { for (const L of [...list].reverse()) { moveLayer(L.id, t, hw, true); t = L.id; } }
      else if (how === 'below') { for (const L of list) { moveLayer(L.id, t, hw, true); t = L.id; } }
      else for (const L of [...list].reverse()) moveLayer(L.id, t, 'into', true);
      snap(list.length > 1 ? 'Mover capas' : 'Mover capa'); render(); drawLayers();
    }
    function moveLayer(fromId, toId, how, quiet = false) {
      const L = layerById(fromId);
      if (!L) return;
      const block = L.type === 'folder' ? doc.layers.filter(x => x.parent === L.id || x === L) : [L];
      doc.layers = doc.layers.filter(x => !block.includes(x));
      let at;
      if (toId === 'land') { at = 0; L.parent = null; }
      else {
        const T = layerById(toId);
        if (how === 'into') { L.parent = T.id; at = doc.layers.indexOf(T); }
        else {
          // Encima en la lista = más arriba en el dibujo (índice mayor)
          const anchor = T.type === 'folder' && how === 'below' && T.open !== false ? (doc.layers.find(x => x.parent === T.id) || T) : T;
          at = doc.layers.indexOf(how === 'above' ? T : anchor) + (how === 'above' ? 1 : 0);
          if (how === 'below' && T.type === 'folder') { const kids = doc.layers.filter(x => x.parent === T.id); at = kids.length ? doc.layers.indexOf(kids[0]) : doc.layers.indexOf(T); }
          L.parent = L.type === 'folder' ? null : (how === 'below' && T.type === 'folder' && T.open !== false ? T.id : T.parent || null);
        }
      }
      doc.layers.splice(Math.max(0, at), 0, ...block);
      R.doc = doc;
      if (!quiet) { snap('Mover capa'); render(); drawLayers(); }
    }
    function newFolder() {
      const picked = [...lsel].map(layerById).filter(x => x && x.type !== 'folder');
      if (picked.length > 1) {
        const topL = picked.reduce((a, c) => doc.layers.indexOf(c) > doc.layers.indexOf(a) ? c : a);
        const f = { id: U.uid(), type: 'folder', name: 'Carpeta ' + (doc.layers.filter(x => x.type === 'folder').length + 1), hidden: false, locked: false, open: true, parent: null, items: [] };
        doc.layers.splice(doc.layers.indexOf(topL) + 1, 0, f);
        picked.forEach(x => { x.parent = f.id; });
        active = f.id; lsel = new Set([f.id]);
        UI.sound('create'); snap('Agrupar en carpeta'); drawLayers();
        return;
      }
      const L = activeL();
      const f = { id: U.uid(), type: 'folder', name: 'Carpeta ' + (doc.layers.filter(x => x.type === 'folder').length + 1), hidden: false, locked: false, open: true, parent: null, items: [] };
      if (L && L.type !== 'folder') {
        const i = doc.layers.indexOf(L);
        doc.layers.splice(i + 1, 0, f);
        if (!L.parent) L.parent = f.id;
      } else doc.layers.push(f);
      active = f.id; lsel = new Set([f.id]);
      UI.sound('create'); snap('Crear carpeta'); drawLayers();
    }
    async function deleteLayer() {
      const Ls = [...lsel].map(layerById).filter(Boolean);
      if (!Ls.length) return UI.toast('La capa base de tierra no se puede eliminar; puedes ocultarla o limpiarla con la herramienta Tierra', 'err');
      const kids = Ls.flatMap(L => L.type === 'folder' ? doc.layers.filter(x => x.parent === L.id && !Ls.includes(x)) : []);
      const all = [...Ls, ...kids];
      const n = all.reduce((a, L) => a + (L.type === 'folder' ? 0 : L.items.length), 0);
      if (all.length > 1 || n) {
        const one = Ls.length === 1 ? Ls[0] : null;
        const msg = one && one.type !== 'folder' ? `Se eliminará la capa “${one.name}”${n ? ` con ${n === 1 ? '1 elemento' : n + ' elementos'}` : ''}.` : one ? `Se eliminará la carpeta “${one.name}” y sus ${kids.length} capas.` : `Se eliminarán ${Ls.length} capas${kids.length ? ` y ${kids.length} capas de sus carpetas` : ''}.`;
        if (!(await UI.confirm(msg, { title: Ls.length > 1 ? '¿Eliminar capas?' : '¿Eliminar capa?' }))) return;
      }
      doc.layers = doc.layers.filter(x => !all.includes(x));
      R.doc = doc;
      for (const id of [...sel]) if (!findObj(id)) sel.delete(id);
      active = doc.layers.at(-1)?.id || 'land'; lsel = new Set([active]);
      UI.sound('delete'); snap(Ls.length > 1 ? 'Eliminar capas' : 'Eliminar capa'); render(); drawLayers(); rebuildUI();
    }
    function drawLayerCtl() {
      layerCtl.innerHTML = '';
      const L = active === 'land' ? doc.land : activeL();
      if (!L) return;
      const isFolder = L.type === 'folder';
      // Los cambios se aplican a todas las capas elegidas
      const targets = () => { const t = [...lsel].map(id => id === 'land' ? doc.land : layerById(id)).filter(x => x && x.type !== 'folder'); return t.length ? t : [L]; };
      const blend = h('select.mp-blend', { disabled: isFolder, onchange: e => { targets().forEach(T => { T.blend = e.target.value; }); render(); snap('Modo de capa'); } }, BLENDS.map(([v, l]) => h('option', { value: v, selected: (L.blend || 'source-over') === v }, l)));
      const pct = (key, label) => {
        const inp = h('input', { type: 'text', inputmode: 'numeric', value: (L[key] ?? 100), disabled: isFolder });
        const put = v => { v = U.clamp(Math.round(+v), 0, 100); if (!Number.isFinite(v)) return; targets().forEach(T => { T[key] = v; }); inp.value = v; render(); snapSoon(label); };
        inp.onchange = () => put(parseFloat(inp.value));
        const box = h('div.mp-pct-box', inp, h('i.suf', '%'));
        const open = e => {
          e?.stopPropagation();
          if (isFolder) return;
          const val = h('b', (L[key] ?? 100) + ' %');
          const rg = UI.range({ min: 0, max: 100, value: L[key] ?? 100, oninput: v => { put(v); val.textContent = v + ' %'; } });
          UI.popover(box, h('div.mp-slider-pop', h('div.mp-slider-head', h('span', label), val), rg), { width: 230 });
        };
        const dd = h('button', { title: label, disabled: isFolder, onclick: open }, icon('chevron-down'));
        box.appendChild(dd);
        inp.addEventListener('dblclick', open);
        return h('div.mp-pct', h('span.mp-pct-lbl', { onclick: open }, label + ':'), box);
      };
      const lockBtn = h('button.mp-ib' + (L.locked ? '.on' : ''), { title: L.locked ? 'Desbloquear capa' : 'Bloquear capa', onclick: () => { const v = !L.locked; targets().forEach(T => { if (!!T.locked !== v) toggleLock(T); }); if (isFolder) toggleLock(L); } }, icon(L.locked ? 'lock' : 'lock-open'));
      const hasStamps = stampsIn([...lsel]).length > 0;
      layerCtl.append(
        h('div.mp-ctl-row', blend, pct('opacity', 'Opacidad')),
        h('div.mp-ctl-row', h('div.mp-locks', lockBtn, hasStamps && h('button.mp-ib', { title: 'Sustituir las estampas de la capa, grupo o carpeta', onclick: () => replaceStamps(stampsIn([...lsel])) }, icon('replace'))), pct('fill', 'Relleno')));
      U.refreshIcons(layerCtl);
    }

    /* ----- Controles enlazados (barra rápida y panel) ----- */
    let refreshers = new Set();
    const sync = except => { for (const f of refreshers) if (f !== except) f(); };
    const deep = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
    const setDeep = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ||= {}), o); t[last] = v; };
    // Destino de un control: el objeto seleccionado del mismo tipo, o las opciones de la herramienta
    // Elementos seleccionados del mismo tipo: se editan todos a la vez (los controles muestran el primero)
    const selOfKind = kind => { if (!sel.size) return null; const objs = [...sel].map(findObj).filter(Boolean); return objs.length && objs.every(f => kindOf(f.o) === kind) ? objs : null; };
    const tgt = kind => selOfKind(kind)?.[0].o || O[kind];
    const bind = (kind, path, after) => ({
      get: () => deep(tgt(kind), path),
      set: v => {
        const objs = selOfKind(kind);
        if (objs) {
          if (objs.some(f => f.o.locked || locked(doc, f.L))) { UI.toast('La capa está bloqueada: desbloquéala para editar', 'err'); sync(); return; }
          for (const f of objs) { setDeep(f.o, path, v); if (kind === 'text' && path === 'text' && f.L.auto) f.L.name = layerNameOf(f.o); }
          // El estilo editado también queda para los siguientes elementos de la herramienta
          if (!['text', 's', 'x', 'y', 'pts'].includes(path) && O[kind]) setDeep(O[kind], path, clone(v));
          render(); snapSoon('Editar ' + (objs.length > 1 ? objs.length + ' elementos' : (TYPE_NAME[kind] || 'elemento').toLowerCase())); drawLayersSoon();
        } else setDeep(O[kind], path, v);
        after && after(v);
      }
    });
    // Selector de fuente con vista previa de cada tipografía
    function fontCtl(bd, cls = '') {
      const bt = h('button.mp-fontbtn' + cls, { type: 'button', title: 'Fuente' });
      const show = () => { const f = bd.get(); bt.replaceChildren(h('span', { style: { fontFamily: `'${f}', serif` } }, f), icon('chevron-down')); U.refreshIcons(bt); };
      bt.onclick = () => {
        FONTS.forEach(f => document.fonts.load(`24px '${f}'`).catch(() => { }));
        UI.popover(bt, h('div.mp-fontlist', FONTS.map(f => h('button.mp-fontitem' + (bd.get() === f ? '.on' : ''), { style: { fontFamily: `'${f}', serif` }, onclick: () => { bd.set(f); UI.closePopover(); sync(show); show(); } },
          h('span.mp-fontname', f)))), { width: 260 });
      };
      refreshers.add(show); show();
      return bt;
    }
    const drawLayersSoon = U.debounce(() => drawLayers(), 300);
    const fmtN = v => (Math.round(v * 10) / 10).toString();
    function numRow({ icon: ic, label, min, max, step = 1, suffix = '', get, set }) {
      const inp = h('input.mp-num', { type: 'text', inputmode: 'decimal' });
      const rg = h('input', { type: 'range', min, max, step });
      const show = () => { const v = +get() || 0; if (document.activeElement !== inp) inp.value = fmtN(v); rg.value = v; rg.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%'); };
      const put = v => { if (!Number.isFinite(v)) return show(); v = U.clamp(Math.round(v / step) * step, min, max); set(v); sync(show); show(); };
      rg.addEventListener('input', () => put(+rg.value));
      inp.addEventListener('change', () => put(parseFloat(String(inp.value).replace(',', '.'))));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
      const stepBtn = (d, ic2) => h('button', { tabindex: -1, onclick: () => put((+get() || 0) + d * step) }, icon(ic2));
      refreshers.add(show); show();
      return h('div.mp-row',
        h('div.mp-row-head', ic && icon(ic), h('span', label), h('span.grow'), h('div.mp-val', inp, suffix && h('span.suf', suffix), h('div.mp-step', stepBtn(1, 'chevron-up'), stepBtn(-1, 'chevron-down')))),
        rg);
    }
    function quickNum({ icon: ic, title, min, max, step = 1, get, set }) {
      const inp = h('input', { type: 'text', inputmode: 'decimal', title });
      const show = () => { if (document.activeElement !== inp) inp.value = fmtN(+get() || 0); };
      inp.addEventListener('change', () => { const v = parseFloat(String(inp.value).replace(',', '.')); if (Number.isFinite(v)) { set(U.clamp(v, min, max)); sync(show); } show(); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(U.clamp((+get() || 0) + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1), min, max)); sync(show); show(); } });
      refreshers.add(show); show();
      return h('label.mp-qnum', { title }, ic && icon(ic), inp);
    }
    function check(label, { get, set }, cls = '') {
      const inp = h('input', { type: 'checkbox' });
      const show = () => { inp.checked = !!get(); };
      inp.addEventListener('change', () => { set(inp.checked); UI.sound('click'); sync(show); });
      refreshers.add(show); show();
      return h('label.mp-check' + cls, inp, h('span', label));
    }
    function seg(options, { get, set }, cls = '') {
      const wrap = h('div.mp-seg' + cls);
      const show = () => { wrap.querySelectorAll('button').forEach((bt, i) => bt.classList.toggle('on', options[i].value === get())); };
      options.forEach(o => wrap.appendChild(h('button', { title: o.title || o.label || '', onclick: () => { set(o.value); UI.sound('click'); sync(show); show(); } }, o.icon && icon(o.icon), o.label && h('span', o.label))));
      refreshers.add(show); show();
      return wrap;
    }
    function selectCtl(options, { get, set }, cls = '') {
      const s = h('select' + cls, { onchange: e => { set(e.target.value); sync(show); } }, options.map(([v, l]) => h('option', { value: v }, l)));
      const show = () => { s.value = get(); };
      refreshers.add(show); show();
      return s;
    }
    function colorCtl({ get, set }, cls = '') {
      const box = h('button.mp-color' + cls, { type: 'button', title: 'Elegir color' });
      const show = () => { box.style.background = get() || '#000000'; };
      box.onclick = e => { e.stopPropagation(); pickColor(get(), (c, final) => { set(c); box.style.background = c; sync(show); if (final) addRecent('color', c); }, box); };
      refreshers.add(show); show();
      return box;
    }
    // Textura / Color y, en lugar de «Ninguno», el «Clip de máscara» (solo se dibuja sobre la tierra)
    function modeTabs(kind, path, clipPath = 'clip') {
      const P = bind(kind, path), C = bind(kind, clipPath);
      const bts = [['texture', 'brick-wall', 'Textura'], ['color', 'palette', 'Color']].map(([v, ic, t]) => h('button', { title: t, onclick: () => { if (P.get() === v) return; P.set(v); UI.sound('click'); rebuildUI(); } }, icon(ic)));
      const clipB = h('button.mp-clipbtn', { title: 'Clip de máscara: solo se dibuja sobre la tierra' }, icon('scissors'));
      const show = () => { bts[0].classList.toggle('on', P.get() === 'texture'); bts[1].classList.toggle('on', P.get() === 'color'); clipB.classList.toggle('on', !!C.get()); };
      clipB.onclick = () => { C.set(!C.get()); UI.sound('click'); sync(show); show(); render(); };
      refreshers.add(show); show();
      return h('div.mp-seg.mp-tabs.mp-modetabs', ...bts, clipB);
    }
    function toggleBtn(ic, title, { get, set }) {
      const bt = h('button.mp-tbtn', { title, onclick: () => { set(!get()); UI.sound('click'); sync(show); show(); } }, icon(ic));
      const show = () => bt.classList.toggle('on', !!get());
      refreshers.add(show); show();
      return bt;
    }
    const card = (...kids) => h('div.mp-card-box', kids);
    // Sección plegable dentro de un panel (se recuerda abierta o cerrada durante la sesión)
    const openSecs = { landTex: false, waterTex: false }; // las texturas empiezan plegadas
    function collSec(key, label, make) {
      const body = h('div.mp-coll-body');
      const head = h('button.mp-coll-head', { type: 'button' }, h('span', label), icon('chevron-down', 'mp-coll-caret'));
      const wrap = h('div.mp-coll' + (openSecs[key] ? '.open' : ''), head, body);
      const fill = () => { body.innerHTML = ''; if (openSecs[key]) body.appendChild(make()); };
      head.onclick = () => { openSecs[key] = !openSecs[key]; wrap.classList.toggle('open', openSecs[key]); UI.sound('click'); fill(); };
      fill();
      return wrap;
    }
    // Vistas previas de punta y terminaciones del pincel
    function tipPreview(tip) {
      const c = A.canvas(64, 40), g = c.getContext('2d'); g.fillStyle = '#3a2b22';
      if (tip === 'round') { g.beginPath(); g.arc(32, 20, 13, 0, 7); g.fill(); }
      else if (tip === 'square') g.fillRect(19, 7, 26, 26);
      else { const R = A.mulberry(5); for (let i = 0; i < 90; i++) { const a = R() * 7, r = Math.sqrt(R()) * 15; g.globalAlpha = .4 + R() * .6; g.beginPath(); g.arc(32 + Math.cos(a) * r, 20 + Math.sin(a) * r, .9, 0, 7); g.fill(); } }
      return c;
    }
    function capPreview(start, end) {
      const c = A.canvas(96, 30), g = c.getContext('2d'); g.strokeStyle = '#3a2b22'; g.lineCap = 'round';
      const N = 40, x0 = 10, x1 = 86;
      for (let i = 0; i < N; i++) {
        const t = (i + .5) / N, f = Math.max(.08, Math.min(1, start === 'taper' ? t / .4 : 1, end === 'taper' ? (1 - t) / .4 : 1));
        g.lineWidth = 12 * f; g.beginPath(); g.moveTo(x0 + (x1 - x0) * i / N, 15 + Math.sin(t * 3.2) * 4); g.lineTo(x0 + (x1 - x0) * (i + 1) / N, 15 + Math.sin((i + 1) / N * 3.2) * 4); g.stroke();
      }
      return c;
    }
    function optGrid(options, get, set) {
      const wrap = h('div.mp-optgrid');
      const paint = () => { wrap.innerHTML = ''; for (const o of options) wrap.appendChild(h('button.mp-optbtn' + (get() === o.value ? '.on' : ''), { type: 'button', title: o.label, onclick: () => { set(o.value); UI.sound('click'); paint(); } }, o.preview(), h('span', o.label))); };
      paint();
      return wrap;
    }

    /* Recientes y favoritos */
    function addRecent(kind, value) {
      const r = (prefs(b).recent[kind] ||= []);
      const key = JSON.stringify(value);
      const i = r.findIndex(x => JSON.stringify(x) === key);
      if (i >= 0) r.splice(i, 1);
      r.unshift(value); r.splice(10);
      Store.commit(b);
      refreshRecents.forEach(f => f());
    }
    let refreshRecents = new Set();
    function recents(kind, renderItem, onpick, current) {
      const box = h('div.mp-recent-list');
      const p = prefs(b);
      const favBtn = h('button.mp-fav', { title: 'Añadir a favoritos' }, icon('star'));
      const key = v => kind + ':' + JSON.stringify(v);
      favBtn.onclick = () => {
        const k = key(current());
        const i = p.favs.indexOf(k);
        if (i >= 0) p.favs.splice(i, 1); else p.favs.unshift(k);
        Store.commit(b); UI.sound('click'); paint();
      };
      const paint = () => {
        box.innerHTML = '';
        const favs = p.favs.filter(k => k.startsWith(kind + ':')).map(k => JSON.parse(k.slice(kind.length + 1)));
        const rec = (p.recent[kind] || []);
        const cur = current();
        favBtn.classList.toggle('on', p.favs.includes(key(cur)));
        const item = v => h('button.mp-recent' + (JSON.stringify(v) === JSON.stringify(cur) ? '.sel' : ''), { onclick: () => { onpick(v); UI.sound('click'); paint(); } }, renderItem(v));
        if (favs.length) box.append(h('div.mp-recent-sub', icon('star'), 'Favoritos'), h('div.mp-recent-row', favs.map(item)));
        box.append(h('div.mp-recent-row', rec.length ? rec.map(item) : h('span.small.muted.italic', 'Aún no hay elementos recientes')));
        U.refreshIcons(box);
      };
      refreshRecents.add(paint); refreshers.add(paint);
      paint();
      return card(h('div.mp-card-head', h('span.mp-tab-u', 'Recientes'), h('span.grow'), favBtn), box);
    }
    const texSwatch = (id, size = 44) => { const c = A.canvas(size, size), g = c.getContext('2d'); g.fillStyle = A.pattern(g, id, { scale: size / 128 * 100 }); g.fillRect(0, 0, size, size); return c; };
    /** Biblioteca de texturas en un modal. kind: 'all' | 'land' | 'water'. */
    function textureLibrary(anchor, current, onpick, kind = 'all') {
      UI.closePopover();
      const groups = [['land', 'Tierra y materiales'], ['water', 'Agua']].filter(([k]) => kind === 'all' || kind === k);
      const m = UI.modal({
        title: kind === 'water' ? 'Texturas de agua' : kind === 'land' ? 'Texturas de tierra' : 'Texturas', size: 'wide', cls: 'mp-lib-modal',
        body: h('div.mp-lib', groups.map(([k, label]) => [
          groups.length > 1 && h('div.mp-lib-cat', label),
          h('div.mp-lib-grid', A.TEXTURES.filter(t => (k === 'water') === A.isWaterTex(t.id)).map(t => h('button.mp-lib-item' + (t.id === current ? '.sel' : ''), { title: t.name, onclick: () => { m.close(); onpick(t.id); } }, texSwatch(t.id, 84), h('span', t.name))))]))
      });
    }
    function adjustPopover(anchor, target) {
      target.adj ||= { hue: 0, sat: 0, bright: 0 };
      const row = (label, key, min, max) => h('label.field', h('span', label), UI.range({ min, max, value: target.adj[key] || 0, oninput: v => { target.adj[key] = v; render(); sync(); }, onchange: () => snapSoon('Ajustar textura') }));
      UI.popover(anchor, h('div.mp-adjust', h('div.menu-title.lbl', 'Ajustes de textura'), row('Tono', 'hue', -180, 180), row('Saturación', 'sat', -100, 100), row('Brillo', 'bright', -60, 60),
        h('button.btn.sm.ghost', { onclick: () => { target.adj = { hue: 0, sat: 0, bright: 0 }; UI.closePopover(); render(); sync(); } }, 'Restablecer')), { width: 260 });
    }
    const blendSel = kind => selectCtl(BLENDS, bind(kind, 'blend'));

    /* ----- Paneles de herramientas ----- */
    const PANEL_TITLE = { land: 'Tierra', brush: 'Pincel', stamp: 'Estampas', path: 'Trazo libre', shape: 'Forma', text: 'Texto', notes: 'Notas', gen: 'Generador' };
    let notesBox = null;
    function rebuildUI() {
      refreshers = new Set(); refreshRecents = new Set();
      buildQuick(); buildPanel(); drawTools();
    }
    function drawTools() {
      toolsCol.innerHTML = '';
      for (const [k, ic, title] of TOOLS) toolsCol.appendChild(h('button.mp-tool' + (tool === k ? '.on' : ''), { title, onclick: () => setTool(k) }, icon(ic)));
      U.refreshIcons(toolsCol);
    }
    function setTool(k, keepSel = false) {
      if (tool === k) { if (PANEL_TITLE[k]) { panelOpen = !panelOpen; buildPanel(); } return; }
      cancelAction();
      tool = k; panelOpen = !!PANEL_TITLE[k];
      if (!keepSel && k !== 'select') { const objs = [...sel].map(findObj).filter(Boolean); if (!(objs.length && objs.every(f => f.o.t === k))) sel.clear(); }
      UI.sound('click');
      cv.style.cursor = k === 'zoom' ? (O.zoom.mode === 'in' ? 'zoom-in' : 'zoom-out') : k === 'hand' ? 'grab' : k === 'select' || k === 'gen' ? 'default' : k === 'text' ? 'text' : 'crosshair';
      rebuildUI(); render(); drawPins();
    }
    function buildQuick() {
      quick.innerHTML = '';
      const sep = () => h('span.mp-vsep');
      const q = [];
      if (tool === 'select') {
        const f = { get: () => O.select.filter, set: v => { O.select.filter = v; } };
        q.push(h('span.mp-qlbl', 'Seleccionar:'),
          seg([{ value: 'all', label: 'All', title: 'Todo' }], f, '.mp-qseg.solo'),
          seg([{ value: 'stamp', icon: 'castle', title: 'Estampas' }, { value: 'text', icon: 'type', title: 'Textos' }, { value: 'path', icon: 'signature', title: 'Trazos' }, { value: 'shape', icon: 'copy', title: 'Formas' }, { value: 'note', icon: 'map-pin', title: 'Notas' }], f, '.mp-qseg'),
          toggleBtn('layers', 'Solo la capa activa', { get: () => O.select.layerOnly, set: v => { O.select.layerOnly = v; } }));
      } else if (tool === 'land') {
        const p = O.land;
        q.push(quickNum({ icon: 'move-diagonal', title: 'Tamaño de pincel', min: 4, max: 600, get: () => p.size, set: v => { p.size = v; } }),
          quickNum({ icon: 'star', title: 'Rugosidad de costa', min: 0, max: 10, step: .1, get: () => p.rough, set: v => { p.rough = v; } }),
          check('Suavizar', { get: () => p.smooth, set: v => { p.smooth = v; } }, '.mp-qcheck'),
          h('button.mp-qbtn', { onclick: () => fillLand(true) }, icon('paint-bucket'), 'Rellenar'),
          h('button.mp-qbtn', { onclick: () => fillLand(false) }, icon('eraser'), 'Limpiar'));
      } else if (tool === 'brush') {
        const p = O.brush;
        q.push(quickNum({ icon: 'move-diagonal', title: 'Tamaño', min: 1, max: 600, get: () => p.size, set: v => { p.size = v; } }),
          quickNum({ icon: 'droplet', title: 'Opacidad', min: 1, max: 100, get: () => p.op, set: v => { p.op = v; } }),
          h('span.mp-qlbl', 'Suavidad:'), quickNum({ title: 'Suavidad', min: 0, max: 100, get: () => p.soft, set: v => { p.soft = v; } }),
          h('button.mp-qbtn', { onclick: fillPaint }, icon('paint-bucket'), 'Rellenar'));
      } else if (tool === 'stamp') {
        q.push(quickNum({ icon: 'move-diagonal', title: 'Escala (%)', min: 5, max: 1000, ...bindPct('stamp', 's') }),
          quickNum({ icon: 'droplet', title: 'Opacidad', min: 0, max: 100, ...bind('stamp', 'op') }),
          quickNum({ icon: 'rotate-ccw', title: 'Rotación', min: -180, max: 180, ...bind('stamp', 'r') }),
          quickNum({ icon: 'layers', title: 'Subcapa', min: -10, max: 10, ...bind('stamp', 'sub') }));
      } else if (tool === 'path') {
        const t = tgt('path');
        q.push(h('span.mp-qlbl', 'Trazo:'), modeTabs('path', 'mode'),
          t.mode === 'color' ? colorCtl(bind('path', 'color'), '.lg') : h('button.mp-tbtn', { title: 'Textura del trazo', onclick: e => textureLibrary(e.currentTarget, tgt('path').tex, id => { bind('path', 'tex').set(id); addRecent('path', { style: tgt('path').style, tex: id }); sync(); }) }, icon('brick-wall')),
          h('button.mp-tbtn', { title: 'Opciones del trazo', onclick: e => pathOptions(e.currentTarget) }, icon('sliders-horizontal')));
      } else if (tool === 'shape') {
        const t = tgt('shape');
        q.push(check('Trazo', bind('shape', 'stroke.on'), '.mp-qcheck'),
          modeTabs('shape', 'stroke.mode'),
          t.stroke.mode === 'color' ? colorCtl(bind('shape', 'stroke.color'), '.lg') : h('button.mp-tbtn', { title: 'Textura del trazo', onclick: e => textureLibrary(e.currentTarget, tgt('shape').stroke.tex, id => { bind('shape', 'stroke.tex').set(id); addRecent('shape', { which: 'stroke', tex: id }); sync(); }) }, icon('brick-wall')),
          sep(), check('Relleno', bind('shape', 'fill.on', () => buildPanel()), '.mp-qcheck'),
          sep(), h('span.mp-qlbl', 'Modo:'), modeButtons(false));
      } else if (tool === 'text') {
        q.push(fontCtl(bind('text', 'font', () => loadFont()), '.mp-font'),
          toggleBtn('bold', 'Negrita', bind('text', 'bold', () => loadFont())),
          quickNum({ icon: 'a-large-small', title: 'Tamaño', min: 4, max: 600, ...bind('text', 'size') }),
          h('span.mp-qic', icon('palette')), colorCtl(bind('text', 'color')),
          toggleBtn('square-dashed', 'Sombra', bind('text', 'shadow')),
          quickNum({ icon: 'droplet', title: 'Opacidad', min: 0, max: 100, ...bind('text', 'op') }),
          quickNum({ icon: 'rotate-ccw', title: 'Rotación', min: -180, max: 180, ...bind('text', 'r') }),
          quickNum({ icon: 'layers', title: 'Subcapa', min: -10, max: 10, ...bind('text', 'sub') }));
      } else if (tool === 'zoom') {
        q.push(seg([{ value: 'in', icon: 'zoom-in', title: 'Acercar' }, { value: 'out', icon: 'zoom-out', title: 'Alejar' }], { get: () => O.zoom.mode, set: v => { O.zoom.mode = v; cv.style.cursor = v === 'in' ? 'zoom-in' : 'zoom-out'; } }, '.mp-qseg'));
      }
      quick.append(...q);
      U.refreshIcons(quick);
    }
    // Escala en % (el objeto la guarda como factor)
    const bindPct = (kind, key) => { const bd = bind(kind, key); return { get: () => kind === 'stamp' && tgt(kind) !== O[kind] ? Math.round((bd.get() || 1) * 100) : bd.get(), set: v => bd.set(kind === 'stamp' && tgt(kind) !== O[kind] ? v / 100 : v) }; };
    const loadFont = () => { const t = tgt('text'); document.fonts.load(fontOf({ ...t, size: 24 })).then(render, () => { }); };

    function buildPanel() {
      panel.innerHTML = '';
      const title = PANEL_TITLE[tool];
      panel.classList.toggle('open', !!title && panelOpen);
      if (!title || !panelOpen) return;
      const body = h('div.mp-panel-body');
      panel.append(h('div.mp-panel-head', h('h3', title), h('button.mp-x', { title: 'Cerrar', onclick: () => { panelOpen = false; buildPanel(); } }, icon('x'))), body);
      const B = PANELS[tool];
      body.append(...[B()].flat().filter(Boolean));
      U.refreshIcons(panel);
    }
    const PANELS = {
      land() {
        const p = O.land;
        const look = label => { land.setLook(lookOf(doc)); land.update(); render(); drawLayersSoon(); snapSoon(label || 'Apariencia de la tierra'); };
        // Cuadrícula de miniaturas: la primera opción es «Color» (sin textura)
        const texGrid = (kind, get, set, colorOf) => {
          const wrap = h('div.mp-texgrid');
          const paint = () => {
            wrap.innerHTML = '';
            wrap.appendChild(h('button.mp-texopt' + (!get() ? '.sel' : ''), { title: 'Color sólido', onclick: () => { set(null); paint(); } }, h('i.mp-texcol', { style: { background: colorOf() } }), h('span', 'Color')));
            for (const t of A.TEXTURES.filter(t => (kind === 'water') === A.isWaterTex(t.id)))
              wrap.appendChild(h('button.mp-texopt' + (get() === t.id ? '.sel' : ''), { title: t.name, onclick: () => { set(t.id); paint(); } }, texSwatch(t.id, 64), h('span', t.name)));
          };
          refreshers.add(paint); paint();
          return wrap;
        };
        return [
          seg([{ value: true, icon: 'circle-plus', label: 'Añadir Tierra' }, { value: false, icon: 'circle-minus', label: 'Sustraer Agua' }], { get: () => p.add, set: v => { p.add = v; } }, '.mp-big'),
          numRow({ label: 'Tamaño de Pincel', min: 4, max: 600, suffix: 'px', get: () => p.size, set: v => { p.size = v; } }),
          numRow({ label: 'Rugosidad de Costa', min: 0, max: 10, step: .1, get: () => p.rough, set: v => { p.rough = v; } }),
          check('Suavizado de Costa', { get: () => p.smooth, set: v => { p.smooth = v; } }),
          h('div.mp-sect', 'Apariencia'),
          card(h('div.mp-line', h('span', 'Color de la tierra'), h('span.grow'), colorCtl({ get: () => doc.land.color, set: v => { doc.land.color = v; look(); } })),
            collSec('landTex', 'Textura de la tierra', () => texGrid('land', () => doc.land.tex, v => { doc.land.tex = v || null; look('Textura de la tierra'); }, () => doc.land.color))),
          card(h('div.mp-line', h('span', 'Color del agua'), h('span.grow'), colorCtl({ get: () => doc.water, set: v => { doc.water = v; doc.waterTex = null; look('Color del agua'); } })),
            collSec('waterTex', 'Tipo de agua', () => texGrid('water', () => doc.waterTex, v => { doc.waterTex = v || null; if (v) doc.water = A.texMean(v); look('Tipo de agua'); }, () => doc.water)))
        ];
      },
      brush() {
        const p = O.brush;
        const tipBtn = h('button.mp-tip', { title: 'Punta del pincel' }, h('i.mp-dot.' + p.tip), icon('chevron-down'));
        tipBtn.onclick = () => UI.menu(tipBtn, [['round', 'Redondo'], ['square', 'Cuadrado'], ['spray', 'Spray']].map(([v, l]) => ({ label: l, sel: p.tip === v, onclick: () => { p.tip = v; buildPanel(); } })), { plain: true });
        const capSeg = key => optGrid([{ value: 'round', label: 'Redonda' }, { value: 'taper', label: 'Angosta' }].map(o => ({ ...o, preview: () => key === 'capStart' ? capPreview(o.value, p.capEnd) : capPreview(p.capStart, o.value) })), () => p[key] || 'round', v => { p[key] = v; });
        const editBrush = e => UI.popover(e.currentTarget, h('div.mp-adjust', h('div.menu-title.lbl', 'Editar pincel'),
          h('div.field', h('span.lbl', 'Tipo de punta'), optGrid([['round', 'Redonda'], ['square', 'Cuadrada'], ['spray', 'Spray']].map(([value, label]) => ({ value, label, preview: () => tipPreview(value) })), () => p.tip, v => { p.tip = v; tipBtn.querySelector('.mp-dot').className = 'mp-dot ' + v; })),
          h('div.field', h('span.lbl', 'Terminación al inicio'), capSeg('capStart')),
          h('div.field', h('span.lbl', 'Terminación al final'), capSeg('capEnd')),
          h('p.small.muted', { style: { margin: 0 } }, 'Angosta afina el trazo en esa punta (no se aplica al spray).'),
          h('label.field', h('span', 'Densidad del spray'), UI.range({ min: 5, max: 100, value: p.scatter, oninput: v => { p.scatter = v; } }))), { width: 300 });
        const name = () => p.mode === 'texture' ? A.texById(p.tex).name : p.mode === 'color' ? 'Color' : 'Borrador';
        const nameEl = h('b', name());
        const preview = h('div.mp-preview');
        const paintPrev = () => {
          nameEl.textContent = name();
          preview.style.background = ''; preview.innerHTML = '';
          if (p.mode === 'texture') { const c = A.canvas(420, 140), g = c.getContext('2d'); g.fillStyle = A.pattern(g, p.tex, { scale: p.tscale * .7, rot: p.trot, adj: p.adj }); g.fillRect(0, 0, 420, 140); preview.appendChild(c); }
          else if (p.mode === 'color') preview.style.background = p.color;
          else preview.appendChild(h('div.mp-erase-prev', icon('eraser'), 'Borra la pintura de la capa'));
          U.refreshIcons(preview);
        };
        refreshers.add(paintPrev); paintPrev();
        preview.onclick = () => { if (p.mode === 'color') pickColor(p.color, (c, fin) => { p.color = c; sync(); if (fin) addRecent('brush', { color: c }); }, preview); else if (p.mode === 'texture') textureLibrary(preview, p.tex, id => { p.tex = id; addRecent('brush', { tex: id }); sync(); }); };
        // Al cambiar de modo se rehace el panel: el borrador no tiene vista previa ni opciones de textura y el color no tiene escala ni rotación
        const modeSeg = seg([{ value: 'texture', icon: 'brick-wall', title: 'Textura' }, { value: 'color', icon: 'palette', title: 'Color' }, { value: 'erase', icon: 'eraser', title: 'Borrador' }], { get: () => p.mode, set: v => { if (p.mode === v) return; p.mode = v; setTimeout(buildPanel); } }, '.mp-tabs');
        const isTex = p.mode === 'texture', isErase = p.mode === 'erase';
        return [
          card(h('div.mp-line', tipBtn, h('button.mp-wide', { onclick: editBrush }, 'Editar Pincel'), h('button.mp-tbtn', { title: 'Ajustes del pincel', onclick: editBrush }, icon('sliders-horizontal')))),
          card(numRow({ icon: 'move-diagonal', label: 'Tamaño', min: 1, max: 600, get: () => p.size, set: v => { p.size = v; } }),
            numRow({ icon: 'droplet', label: 'Opacidad', min: 1, max: 100, suffix: '%', get: () => p.op, set: v => { p.op = v; } }),
            numRow({ label: 'Suavidad', min: 0, max: 100, get: () => p.soft, set: v => { p.soft = v; } })),
          card(h('div.mp-card-head', nameEl, h('span.grow'), modeSeg), !isErase && preview,
            !isErase && h('div.mp-line.end',
              h('button.mp-tbtn', { title: 'Cuentagotas: toma un color del mapa', onclick: () => { eyedrop = true; cv.style.cursor = 'copy'; UI.toast('Haz clic en el mapa para tomar un color'); } }, icon('pipette')),
              isTex && h('button.mp-tbtn', { title: 'Ajustes de textura', onclick: e => adjustPopover(e.currentTarget, p) }, icon('sliders-horizontal')),
              h('button.mp-tbtn', { title: 'Biblioteca de texturas', onclick: e => textureLibrary(e.currentTarget, p.tex, id => { p.tex = id; p.mode = 'texture'; addRecent('brush', { tex: id }); buildPanel(); }) }, icon('palette'))),
            isTex && numRow({ label: 'Escala de Textura', min: 10, max: 400, suffix: '%', get: () => p.tscale, set: v => { p.tscale = v; } }),
            isTex && numRow({ label: 'Rotación', min: 0, max: 360, suffix: '°', get: () => p.trot, set: v => { p.trot = v; } })),
          recents('brush', v => v.tex ? texSwatch(v.tex) : h('i.mp-sw', { style: { background: v.color } }), v => { const m0 = p.mode; if (v.tex) { p.mode = 'texture'; p.tex = v.tex; } else { p.mode = 'color'; p.color = v.color; } if (m0 !== p.mode) setTimeout(buildPanel); else sync(); },
            () => p.mode === 'texture' ? { tex: p.tex } : { color: p.color })
        ];
      },
      stamp() {
        const p = tgt('stamp');
        const isObj = p !== O.stamp;
        const setName = () => p.set === 'asset' ? (prefs(b).assets.find(a => a.id === p.asset)?.name || 'Estampa propia') : (A.stampDef(p.set)?.name || 'Estampa');
        const big = h('div.mp-stamp-big');
        const counter = h('span');
        const grid = h('div.mp-variants');
        const paintStamp = () => {
          big.querySelector('canvas')?.remove();
          const c = A.canvas(150, 120), g = c.getContext('2d');
          const im = p.set === 'asset' ? assetImg(b, p.asset, () => paintStamp()) : A.sprite(p.set, p.v || 0, 256);
          if (im) { const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, f = Math.min(130 / iw, 100 / ih); g.drawImage(im, 75 - iw * f / 2, 60 - ih * f / 2, iw * f, ih * f); }
          big.prepend(c);
          counter.textContent = p.set === 'asset' ? '1 / 1' : `${(p.v || 0) + 1} / 9`;
          grid.innerHTML = '';
          if (p.set !== 'asset') for (let v = 0; v < 9; v++) {
            const t = A.canvas(52, 52), tg = t.getContext('2d'), im2 = A.sprite(p.set, v, 128), f = Math.min(46 / im2.width, 46 / im2.height);
            tg.drawImage(im2, 26 - im2.width * f / 2, 26 - im2.height * f / 2, im2.width * f, im2.height * f);
            grid.appendChild(h('button.mp-var' + ((p.v || 0) === v ? '.sel' : ''), { title: 'Variante ' + (v + 1), onclick: () => { p.v = v; changed(); } }, t, h('span', v + 1)));
          }
          nameEl.textContent = setName();
        };
        const nameEl = h('b', setName());
        const changed = () => {
          paintStamp();
          if (isObj) { for (const f of selOfKind('stamp') || []) { f.o.set = p.set; f.o.asset = p.asset; f.o.v = p.v; } render(); snapSoon('Cambiar estampa'); drawLayersSoon(); }
          else addRecent('stamp', p.set === 'asset' ? { set: 'asset', asset: p.asset } : { set: p.set, v: p.v || 0 });
        };
        const step = d => { if (p.set === 'asset') return; p.v = ((p.v || 0) + d + 9) % 9; changed(); };
        big.append(h('div.mp-stamp-nav', h('button', { onclick: () => step(-1) }, icon('chevron-left')), counter, h('button', { onclick: () => step(1) }, icon('chevron-right'))));
        refreshers.add(paintStamp); paintStamp();
        const lib = e => stampLibrary(e.currentTarget, p, () => { changed(); });
        const more = O.stamp.more;
        const P = k => bind('stamp', k);
        return [
          card(h('div.mp-card-head', nameEl, h('span.grow'),
            !isObj && toggleBtn('dices', 'Variante al azar al colocar', { get: () => O.stamp.rand, set: v => { O.stamp.rand = v; } }),
            h('button.mp-tbtn', { title: 'Biblioteca de estampas', onclick: lib }, icon('palette'))),
            h('div.mp-stamp-row', big, grid)),
          !isObj && recents('stamp', v => { const c = A.canvas(44, 44), g = c.getContext('2d'); const im = v.set === 'asset' ? assetImg(b, v.asset) : A.sprite(v.set, v.v || 0, 64); if (im) { const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, f = Math.min(40 / iw, 40 / ih); g.drawImage(im, 22 - iw * f / 2, 22 - ih * f / 2, iw * f, ih * f); } return c; },
            v => { O.stamp.set = v.set; O.stamp.asset = v.asset || null; O.stamp.v = v.v || 0; paintStamp(); }, () => O.stamp.set === 'asset' ? { set: 'asset', asset: O.stamp.asset } : { set: O.stamp.set, v: O.stamp.v || 0 }),
          card(numRow({ icon: 'move-diagonal', label: 'Escala', min: 5, max: 1000, suffix: '%', ...bindPct('stamp', 's') }),
            numRow({ icon: 'rotate-ccw', label: 'Rotación', min: -180, max: 180, suffix: '°', ...P('r') }),
            numRow({ icon: 'layers', label: 'Subcapa', min: -10, max: 10, ...P('sub') }),
            h('div.mp-flips', toggleBtn('flip-horizontal-2', 'Voltear horizontal', P('fx')), toggleBtn('flip-vertical-2', 'Voltear vertical', P('fy')))),
          card(numRow({ icon: 'droplet', label: 'Opacidad', min: 0, max: 100, suffix: '%', ...P('op') }),
            h('div.mp-line', icon('contrast'), h('span', 'Sombra'), h('span.grow'), selectCtl(SHADOWS, P('shadow'))),
            h('div.mp-line', icon('layers'), h('span', 'Modo de fusión'), h('span.grow'), blendSel('stamp')),
            check('Desenfoque', P('blur')),
            check('Máscara de recorte (solo sobre tierra)', P('clip'))),
          !isObj && card(
            h('div.mp-line', h('span', 'Colocar'), h('span.grow'), seg([{ value: 'one', label: 'Uno' }, { value: 'many', label: 'Muchos' }, { value: 'auto', label: 'Auto' }], { get: () => O.stamp.place, set: v => { O.stamp.place = v; } }, '.mp-mini')),
            h('div.mp-line', h('span', 'Selección automática'), h('span.grow'), seg([{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }, { value: 'auto', label: 'Auto' }], { get: () => O.stamp.autosel, set: v => { O.stamp.autosel = v; } }, '.mp-mini'))),
          !isObj && h('button.mp-more', { onclick: () => { O.stamp.more = !more; buildPanel(); } }, more ? 'Menos opciones' : 'Más opciones', icon(more ? 'chevron-up' : 'chevron-down')),
          !isObj && more && card(
            numRow({ label: 'Área', min: 0, max: 600, get: () => O.stamp.area, set: v => { O.stamp.area = v; } }),
            numRow({ label: 'Densidad', min: 1, max: 200, get: () => O.stamp.density, set: v => { O.stamp.density = v; } }),
            h('div.mp-line', h('span', 'Aleatorizar ángulo'), h('span.grow'), selectCtl([['off', 'Off'], ['15', '±15°'], ['45', '±45°'], ['180', '360°']], { get: () => O.stamp.rangle, set: v => { O.stamp.rangle = v; } })),
            check('Volteo aleatorio', { get: () => O.stamp.rflip, set: v => { O.stamp.rflip = v; } }))
        ];
      },
      path() {
        const P = k => bind('path', k);
        const t = tgt('path');
        const isObj = t !== O.path, isTex = t.mode === 'texture';
        const styleName = { solid: 'Línea continua', dotted: 'Línea punteada', dashed: 'Línea discontinua' };
        const nameEl = h('b'), prev = h('div.mp-dash-prev.mp-click');
        const paintPrev = () => {
          const o = tgt('path');
          // Con textura, el recuadro muestra el nombre de la textura elegida
          nameEl.textContent = o.mode === 'texture' ? A.texById(o.tex).name : (styleName[o.style] || 'Línea');
          prev.title = o.mode === 'texture' ? 'Clic para elegir la textura' : 'Clic para elegir el color';
          prev.innerHTML = '';
          const c = A.canvas(380, 60), g = c.getContext('2d');
          drawPath(g, { ...o, pts: [20, 30, 360, 30], size: Math.min(o.size, 160) });
          prev.appendChild(c);
        };
        refreshers.add(paintPrev); paintPrev();
        prev.onclick = () => {
          const o = tgt('path');
          if (o.mode === 'texture') textureLibrary(prev, o.tex, id => { P('tex').set(id); if (!isObj) addRecent('path', { style: tgt('path').style, tex: id }); sync(); });
          else pickColor(o.color, (c, fin) => { P('color').set(c); sync(); if (fin && !isObj) addRecent('path', { style: tgt('path').style, color: c }); }, prev);
        };
        return [
          !isObj && card(numRow({ label: 'Precisión', min: 1, max: 100, get: () => O.path.prec, set: v => { O.path.prec = v; } })),
          card(h('div.mp-line', modeTabs('path', 'mode'), h('span.grow'),
            !isTex && colorCtl(P('color'), '.lg'),
            h('button.mp-tbtn', { title: 'Opciones del trazo', onclick: e => pathOptions(e.currentTarget) }, icon('sliders-horizontal'))),
            nameEl, prev,
            numRow({ icon: 'move-diagonal', label: 'Tamaño', min: 5, max: 600, ...P('size') }),
            isTex && numRow({ label: 'Escala de textura', min: 10, max: 400, suffix: '%', ...P('scale') })),
          !isObj && recents('path', v => { const c = A.canvas(44, 44), g = c.getContext('2d'); drawPath(g, { mode: v.tex ? 'texture' : 'color', tex: v.tex, color: v.color || '#333', style: v.style, pts: [6, 22, 38, 22], size: 60 }); return c; },
            v => { const m0 = O.path.mode; O.path.style = v.style; if (v.tex) { O.path.mode = 'texture'; O.path.tex = v.tex; } else if (v.color) { O.path.mode = 'color'; O.path.color = v.color; } if (m0 !== O.path.mode) setTimeout(rebuildUI); else sync(); },
            () => O.path.mode === 'texture' ? { style: O.path.style, tex: O.path.tex } : { style: O.path.style, color: O.path.color }),
          card(numRow({ icon: 'layers', label: 'Subcapa', min: -10, max: 10, ...P('sub') }),
            numRow({ icon: 'droplet', label: 'Opacidad', min: 0, max: 100, suffix: '%', ...P('op') }),
            h('div.mp-line', icon('layers'), h('span', 'Modo de Fusión'), h('span.grow'), blendSel('path')),
            check('Desenfoque', P('blur'))),
          card(check('Mostrar Guías', { get: () => O.path.guides, set: v => { O.path.guides = v; render(); } }))
        ];
      },
      shape() {
        const P = k => bind('shape', k);
        const t = tgt('shape');
        const isObj = t !== O.shape;
        const texPrev = which => {
          const box = h('div.mp-strip.mp-click');
          const paint = () => {
            const s = tgt('shape')[which];
            box.innerHTML = ''; box.style.background = '';
            box.title = s.mode === 'texture' ? 'Clic para elegir la textura' : 'Clic para elegir el color';
            if (s.mode === 'texture') { const c = A.canvas(420, 60), g = c.getContext('2d'); g.fillStyle = A.pattern(g, s.tex, { scale: (s.scale || 100) * .5, flipX: s.fx, flipY: s.fy }); g.fillRect(0, 0, 420, 60); box.appendChild(c); }
            else box.style.background = s.color;
          };
          refreshers.add(paint); paint();
          box.onclick = () => {
            const s = tgt('shape')[which];
            if (s.mode === 'texture') textureLibrary(box, s.tex, id => { P(which + '.tex').set(id); if (!isObj) addRecent('shape', { which, tex: id }); sync(); });
            else pickColor(s.color, c => { P(which + '.color').set(c); sync(); }, box);
          };
          return box;
        };
        const nm = which => { const el = h('b'); const f = () => { const s = tgt('shape')[which]; el.textContent = s.mode === 'texture' ? A.texById(s.tex).name : 'Color sólido'; }; refreshers.add(f); f(); return el; };
        const sTex = t.stroke.mode === 'texture', fTex = t.fill.mode === 'texture';
        const strokeCard = card(check('Trazo', P('stroke.on')),
          h('div.mp-line', modeTabs('shape', 'stroke.mode'), h('span.grow'),
            isObj && !!t.parts?.length && h('button.mp-tbtn', { title: 'Separar partes', onclick: () => splitShape() }, icon('ungroup')),
            !sTex && colorCtl(P('stroke.color')),
            sTex && h('button.mp-tbtn', { title: 'Ajustes de textura', onclick: e => adjustPopover(e.currentTarget, tgt('shape').stroke) }, icon('sliders-horizontal'))),
          nm('stroke'), texPrev('stroke'),
          numRow({ icon: 'move-diagonal', label: 'Grosor', min: 1, max: 240, ...P('stroke.w') }),
          sTex && h('div.mp-flips', toggleBtn('flip-horizontal-2', 'Voltear textura', P('stroke.fx')), toggleBtn('flip-vertical-2', 'Voltear textura vertical', P('stroke.fy'))));
        const fillOn = t.fill.on;
        const fillCard = card(check('Relleno', { get: () => tgt('shape').fill.on, set: v => { P('fill.on').set(v); setTimeout(rebuildUI); } }),
          fillOn && h('div.mp-line', seg([{ value: 'texture', icon: 'brick-wall', title: 'Textura' }, { value: 'color', icon: 'palette', title: 'Color' }], { get: () => tgt('shape').fill.mode, set: v => { if (tgt('shape').fill.mode === v) return; P('fill.mode').set(v); setTimeout(buildPanel); } }, '.mp-tabs'), h('span.grow'), !fTex && colorCtl(P('fill.color'))),
          fillOn && nm('fill'), fillOn && texPrev('fill'),
          fillOn && fTex && numRow({ icon: 'move-diagonal', label: 'Escala', min: 10, max: 400, suffix: '%', ...P('fill.scale') }));
        return [
          card(h('div.mp-card-head', h('b', 'Modo')),
            modeButtons(true),
            h('div.mp-line', h('span', 'Figura'), h('span.grow'), seg([{ value: 'rect', icon: 'square', title: 'Rectángulo' }, { value: 'ellipse', icon: 'circle', title: 'Elipse' }, { value: 'poly', icon: 'pentagon', title: 'Polígono (doble clic para cerrar)' }, { value: 'free', icon: 'lasso', title: 'A mano alzada' }], { get: () => O.shape.geom, set: v => { O.shape.geom = v; } }, '.mp-mini'))),
          strokeCard, fillCard,
          !isObj && recents('shape', v => texSwatch(v.tex), v => { const w = v.which || 'stroke'; O.shape[w].mode = 'texture'; O.shape[w].tex = v.tex; O.shape[w].on = true; sync(); }, () => ({ which: 'stroke', tex: O.shape.stroke.tex })),
          card(numRow({ icon: 'layers', label: 'Subcapa', min: -10, max: 10, ...P('sub') }),
            numRow({ icon: 'droplet', label: 'Opacidad', min: 0, max: 100, suffix: '%', ...P('op') }),
            h('div.mp-line', icon('layers'), h('span', 'Modo de Fusión'), h('span.grow'), blendSel('shape')),
            check('Desenfoque', P('blur'))),
          card(check('Mostrar Guías', { get: () => O.shape.guides, set: v => { O.shape.guides = v; render(); } }))
        ];
      },
      text() {
        const P = k => bind('text', k);
        const ta = h('textarea.mp-text-in', { rows: 2, placeholder: 'Texto' });
        const showT = () => { if (document.activeElement !== ta) ta.value = tgt('text').text || ''; };
        ta.addEventListener('input', () => { P('text').set(ta.value); });
        refreshers.add(showT); showT();
        setTimeout(() => { if (selObj()?.o.t === 'text' && justCreated) { ta.focus(); ta.select(); justCreated = false; } });
        return [
          card(ta),
          card(h('div.mp-card-head', h('b', 'Fuente')), h('div.mp-line', fontCtl(P('font', () => loadFont()), '.grow'), toggleBtn('bold', 'Negrita', P('bold')))),
          card(numRow({ icon: 'move-diagonal', label: 'Tamaño', min: 4, max: 600, ...P('size') }),
            numRow({ icon: 'rotate-ccw', label: 'Rotación', min: -180, max: 180, suffix: '°', ...P('r') }),
            numRow({ icon: 'layers', label: 'Subcapa', min: -10, max: 10, ...P('sub') }),
            h('div.mp-flips', toggleBtn('flip-horizontal-2', 'Voltear horizontal', P('fx')), toggleBtn('flip-vertical-2', 'Voltear vertical', P('fy')))),
          card(h('div.mp-line', h('span', 'Color'), colorCtl(P('color'), '.wide')),
            h('div.mp-line', check('Contorno', P('outline.on')), h('span.grow'), check('Sombra', P('shadow'))),
            h('div.mp-line', colorCtl(P('outline.color'), '.wide'), quickNum({ title: 'Grosor del contorno', min: 0, max: 20, step: .5, ...P('outline.w') }))),
          card(numRow({ label: 'Curvatura', min: -100, max: 100, ...P('curve') }),
            numRow({ label: 'Espaciado', min: -20, max: 100, ...P('spacing') }),
            numRow({ label: 'Interlineado', min: .5, max: 3, step: .1, ...P('lh') }),
            h('div.mp-line', h('span', 'Alineación'), h('span.grow'), seg([{ value: 'left', icon: 'align-left' }, { value: 'center', icon: 'align-center' }, { value: 'right', icon: 'align-right' }], P('align'), '.mp-mini'))),
          card(numRow({ icon: 'droplet', label: 'Opacidad', min: 0, max: 100, suffix: '%', ...P('op') }),
            h('div.mp-line', icon('contrast'), h('span', 'Modo de Fusión'), h('span.grow'), blendSel('text')),
            check('Desenfoque', P('blur')))
        ];
      },
      notes() {
        const q = h('input', { placeholder: `${doc.notes.length} ${doc.notes.length === 1 ? 'nota' : 'notas'}…`, oninput: () => drawNotesList() });
        notesBox = { q, list: h('div.mp-notes') };
        drawNotesList();
        return [h('div.search-in.mp-notes-q', icon('search'), q), notesBox.list,
          !doc.notes.length && h('p.small.muted.italic.mp-hint', 'Haz clic en el mapa para colocar una nota. Doble clic sobre el icono para escribirla.')];
      },
      gen() {
        const p = O.gen;
        return [
          h('label.field', h('span.mp-flbl', 'Crear tierra en'), selectCtl([['land', 'Tierra (Pincel)'], ['add', 'Añadir a la tierra actual']], { get: () => p.target, set: v => { p.target = v; } })),
          h('label.field', h('span.mp-flbl', 'Tipo de mundo'), selectCtl([['continent', 'Continente'], ['archipelago', 'Archipiélago'], ['island', 'Isla']], { get: () => p.type, set: v => { p.type = v; } })),
          check('Rellenar capa con textura base', { get: () => p.baseTex, set: v => { p.baseTex = v; } }),
          check('Añadir montañas y bosques', { get: () => p.decorate, set: v => { p.decorate = v; } }),
          check('Eliminar todos los elementos agregados al mapa', { get: () => p.clearAll, set: v => { p.clearAll = v; } }),
          numRow({ label: 'Océano', min: 5, max: 95, suffix: '%', get: () => p.ocean, set: v => { p.ocean = v; } }),
          h('button.btn.primary.mp-gen-btn', { onclick: generateWorld }, 'Generar Mundo')
        ];
      }
    };
    // Opciones del trazo libre: color, estilo de línea, tipo de punta, guion, separación y opacidad
    function pathOptions(anchor) {
      const P = k => bind('path', k);
      const o = tgt('path');
      const slider = (label, key, min, max, def, suf = '') => {
        const val = h('b', (P(key).get() ?? def) + suf);
        const rg = UI.range({ min, max, value: P(key).get() ?? def, oninput: v => { P(key).set(v); val.textContent = v + suf; sync(); render(); } });
        return h('div.mp-slider-pop', h('div.mp-slider-head', h('span', label), val), rg);
      };
      const segU = (opts, key, def) => UI.seg(opts, P(key).get() || def, v => { P(key).set(v); sync(); render(); }, 'full');
      UI.popover(anchor, h('div.mp-adjust', h('div.menu-title.lbl', 'Opciones del trazo'),
        o.mode === 'color' && h('div.mp-line', h('span', 'Color'), h('span.grow'), colorCtl(P('color'), '.wide')),
        h('label.field', h('span', 'Estilo de línea'), segU([{ value: 'solid', label: 'Continua' }, { value: 'dotted', label: 'Punteada' }, { value: 'dashed', label: 'Guiones' }], 'style', 'solid')),
        h('label.field', h('span', 'Tipo de trazo'), segU([{ value: 'square', label: 'Cuadrado' }, { value: 'round', label: 'Circular' }], 'cap', 'round')),
        slider('Longitud del guion (dash length)', 'dash', 10, 800, 170, ' %'),
        slider('Separación (gap length)', 'gap', 10, 800, 230, ' %'),
        slider('Opacidad', 'op', 0, 100, 100, ' %')), { width: 300 });
    }
    // Unión y resta de formas: la forma de más abajo se queda con las demás como partes
    /** Botones de buscatrazos (siempre visibles): actúan sobre las formas seleccionadas. */
    function modeButtons(labels) {
      return h('div' + (labels ? '.mp-modes' : '.mp-qseg.mp-qmodes'), SHAPE_MODES.map(m =>
        h('button', { title: m.title, onclick: () => combineShapes(m.value) }, icon(m.icon), labels && m.label)));
    }
    /*
     * Buscatrazos (como en Illustrator), en orden de apilamiento: Unión, Sustraer (las de delante recortan a la de
     * atrás), Intersecar (zona común) y Excluir (quita lo superpuesto). Con una sola forma elegida se combina con
     * las que toca. El resultado queda seleccionado y los botones siguen disponibles.
     */
    function combineShapes(op) {
      let objs = [...sel].map(findObj).filter(f => f && f.o.t === 'shape' && !f.o.locked && !locked(doc, f.L));
      if (objs.length === 1) objs = [...overlapping(objs[0].o).filter(f => f.o !== objs[0].o), objs[0]];
      if (objs.length < 2) return UI.toast('Selecciona dos o más formas superpuestas (Shift + clic) o una forma que toque a otra', 'err');
      const order = f => doc.layers.indexOf(f.L) * 1e5 + f.L.items.indexOf(f.o);
      objs.sort((a, c) => order(a) - order(c));
      const back = objs[0].o, front = objs.at(-1).o;
      const mode = op === 'union' ? 'add' : op;
      const style = op === 'sub' ? null : clone({ stroke: front.stroke, fill: front.fill, op: front.op, blend: front.blend, blur: front.blur, sub: front.sub, clip: front.clip });
      back.parts ||= [];
      for (const f of objs.slice(1)) {
        back.parts.push(f.o.parts?.length ? { mode, group: shapeParts(f.o).map(p => clone(p)) } : { pts: f.o.pts, smooth: !!f.o.smooth, mode });
        f.L.items.splice(f.L.items.indexOf(f.o), 1);
        if (!f.L.items.length) doc.layers.splice(doc.layers.indexOf(f.L), 1);
      }
      if (style) Object.assign(back, style);
      R.doc = doc;
      sel = new Set([back.id]); active = objs[0].L.id; lsel = new Set([active]);
      UI.sound('success'); snap({ union: 'Unir formas', sub: 'Sustraer formas', int: 'Intersecar formas', xor: 'Excluir formas' }[op]); render(); drawLayers(); rebuildUI();
    }
    // Deshace una unión o resta: cada parte añadida vuelve a ser una forma en su capa
    function splitShape() {
      const f = selObj();
      if (!f || f.o.t !== 'shape' || !f.o.parts?.length) return;
      if (locked(doc, f.L)) return UI.toast('La capa está bloqueada', 'err');
      const ns = new Set([f.o.id]);
      let at = doc.layers.indexOf(f.L);
      for (const p of f.o.parts) {
        const g0 = p.group ? p.group[0] : p;
        const o = { ...clone(f.o), id: U.uid(), pts: g0.pts, smooth: g0.smooth, parts: p.group ? clone(p.group.slice(1)) : [] };
        const L = { id: U.uid(), type: 'shape', name: 'Forma', hidden: false, locked: false, opacity: 100, fill: 100, blend: 'source-over', parent: f.L.parent || null, items: [o] };
        doc.layers.splice(++at, 0, L);
        ns.add(o.id);
      }
      f.o.parts = [];
      sel = ns; UI.sound('click'); snap('Separar partes'); render(); drawLayers(); rebuildUI();
    }
    /** Biblioteca de estampas en un modal, con categorías y buscador. */
    function stampLibrary(anchor, target, onpick) {
      UI.closePopover();
      const assets = prefs(b).assets;
      let cat = target.set === 'asset' ? 'mine' : (A.stampDef(target.set)?.cat || 'all');
      const cats = [['all', 'Todas'], ...A.CATS, ['mine', 'Mis estampas']];
      const count = k => k === 'all' ? A.STAMPS.length + assets.length : k === 'mine' ? assets.length : A.STAMPS.filter(s => s.cat === k).length;
      const q = h('input', { placeholder: 'Buscar estampa…' });
      const tabs = h('div.mp-lib-tabs'), grid = h('div.mp-lib-grid.mp-stamp-grid');
      const thumb = im => { const c = A.canvas(76, 76), g = c.getContext('2d'); if (im) { const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, f = Math.min(70 / iw, 70 / ih); g.drawImage(im, 38 - iw * f / 2, 38 - ih * f / 2, iw * f, ih * f); } return c; };
      const pickIt = fn => { m.close(); fn(); onpick(); };
      const draw = () => {
        tabs.innerHTML = '';
        for (const [k, l] of cats) { const n = count(k); if (!n && k !== 'mine') continue; tabs.appendChild(h('button' + (cat === k ? '.on' : ''), { onclick: () => { cat = k; draw(); } }, h('span', l), h('i', n))); }
        grid.innerHTML = '';
        const nq = U.normalize(q.value || '');
        if (cat !== 'mine') for (const s of A.STAMPS) {
          if ((cat !== 'all' && s.cat !== cat) || (nq && !U.normalize(s.name).includes(nq))) continue;
          grid.appendChild(h('button.mp-lib-item' + (target.set === s.id ? '.sel' : ''), { title: s.name, onclick: () => pickIt(() => { target.set = s.id; target.asset = null; target.v = 0; }) }, thumb(A.sprite(s.id, 0, 128)), h('span', s.name)));
        }
        if (cat === 'mine' || cat === 'all') {
          for (const a of assets) {
            if (nq && !U.normalize(a.name).includes(nq)) continue;
            grid.appendChild(h('button.mp-lib-item' + (target.set === 'asset' && target.asset === a.id ? '.sel' : ''), { title: a.name, onclick: () => pickIt(() => { target.set = 'asset'; target.asset = a.id; target.v = 0; }) }, thumb(assetImg(b, a.id, () => draw())), h('span', a.name),
              h('i.mp-lib-del', { title: 'Quitar de la biblioteca', onclick: async e => { e.stopPropagation(); if (await UI.confirm(`Se quitará “${a.name}” de tus estampas. Las ya colocadas en mapas dejarán de verse.`, { title: '¿Quitar estampa?' })) { assets.splice(assets.indexOf(a), 1); Store.commit(b); draw(); } } }, '×')));
          }
          grid.appendChild(h('button.mp-lib-add', { onclick: async () => {
            const files = await U.pickFiles({ accept: 'image/png,image/svg+xml,image/webp,image/jpeg', multiple: true });
            for (const f of files) { const src = await U.fileToMedia(f); assets.push({ id: U.uid(), name: (f.name || 'Estampa').replace(/\.[a-z0-9]+$/i, ''), src }); }
            if (files.length) { Store.commit(b); const a = assets.at(-1); UI.toast(files.length === 1 ? 'Estampa añadida a tu biblioteca' : `${files.length} estampas añadidas`); pickIt(() => { target.set = 'asset'; target.asset = a.id; target.v = 0; }); }
          } }, icon('upload'), h('span', 'Cargar estampa (PNG o SVG)')));
        }
        if (!grid.children.length) grid.appendChild(h('p.small.muted.italic', 'No hay estampas que coincidan'));
        U.refreshIcons(grid);
      };
      q.addEventListener('input', U.debounce(draw, 150));
      const m = UI.modal({ title: 'Estampas', size: 'wide', cls: 'mp-lib-modal mp-stamp-modal', body: h('div.mp-stamplib', h('div.search-in', icon('search'), q), h('div.mp-stamplib-cols', tabs, grid)) });
      draw();
      U.refreshIcons(m.box);
      setTimeout(() => grid.querySelector('.sel')?.scrollIntoView({ block: 'center' }), 30);
    }
    let justCreated = false, eyedrop = false;

    /* ----- Notas ----- */
    function drawNotesList() {
      if (!notesBox) return;
      const q = U.normalize(notesBox.q.value);
      notesBox.q.placeholder = `${doc.notes.length} ${doc.notes.length === 1 ? 'nota' : 'notas'}…`;
      notesBox.list.innerHTML = '';
      for (const n of doc.notes.filter(n => !q || U.normalize(n.title + ' ' + U.stripHtml(n.html || '')).includes(q))) {
        notesBox.list.appendChild(h('div.mp-note' + (selNote === n.id ? '.sel' : ''), {
          onclick: () => { selNote = n.id; centerOn(n.x, n.y); drawNotesList(); drawPins(); },
          ondblclick: () => editNote(n)
        }, h('h4', n.title || '(Sin título)'), n.html && h('p', U.stripHtml(n.html).slice(0, 120))));
      }
    }
    function drawPins() {
      pins.innerHTML = '';
      for (const n of doc.notes) {
        const [x, y] = toScreen(n.x, n.y);
        const pin = h('div.mp-pin' + (selNote === n.id ? '.sel' : ''), { style: { left: x + 'px', top: y + 'px' }, title: n.title || 'Nota sin título' });
        pin.innerHTML = '<svg viewBox="0 0 24 32" width="30" height="40"><path d="M12 31s10-11.2 10-18.5C22 6.2 17.5 2 12 2S2 6.2 2 12.5C2 19.8 12 31 12 31z" fill="#f5a623" stroke="#5a3a10" stroke-width="1.6"/><circle cx="12" cy="12.5" r="4.2" fill="#fff7e6" stroke="#5a3a10" stroke-width="1.4"/></svg>';
        bindPin(pin, n);
        pins.appendChild(pin);
      }
    }
    function bindPin(pin, n) {
      let last = 0;
      pin.addEventListener('pointerdown', e => {
        if (e.button === 2) return;
        e.stopPropagation(); e.preventDefault();
        const t = performance.now();
        if (t - last < 350) { last = 0; editNote(n); return; }
        last = t;
        selNote = n.id; drawNotesList();
        pins.querySelectorAll('.mp-pin').forEach(p => p.classList.toggle('sel', p === pin));
        if (!(tool === 'notes' || tool === 'select')) return;
        const sx = e.clientX, sy = e.clientY, ox = n.x, oy = n.y;
        let moved = false;
        const mv = ev => {
          const dx = (ev.clientX - sx) / V.k, dy = (ev.clientY - sy) / V.k;
          if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
          moved = true; n.x = U.clamp(ox + dx, 0, A.W); n.y = U.clamp(oy + dy, 0, A.H);
          const [x, y] = toScreen(n.x, n.y); pin.style.left = x + 'px'; pin.style.top = y + 'px';
        };
        const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (moved) snap('Mover nota'); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      });
      pin.addEventListener('dblclick', e => { e.stopPropagation(); editNote(n); });
      pin.addEventListener('contextmenu', e => {
        e.preventDefault(); e.stopPropagation();
        UI.menu(pin, [{ label: 'Editar', icon: 'pencil', onclick: () => editNote(n) }, { label: 'Eliminar', icon: 'trash-2', onclick: () => removeNote(n) }], { plain: true });
      });
    }
    function removeNote(n) {
      doc.notes.splice(doc.notes.indexOf(n), 1);
      if (selNote === n.id) selNote = null;
      UI.sound('delete'); snap('Eliminar nota'); drawPins(); drawNotesList(); if (tool === 'notes') buildPanel();
    }
    function editNote(n) {
      const titleN = h('input.mp-note-title', { value: n.title || '', placeholder: 'Título de la nota…' });
      const ed = h('div.rte.mp-note-body', { contenteditable: 'true', 'data-placeholder': 'Escribe trasfondo, notas del director o cualquier otra cosa…' });
      ed.innerHTML = U.sanitize(n.html || '');
      const cmd = (c, v) => () => { ed.focus(); document.execCommand(c, false, v); };
      const tb = (content, title, fn) => h('button.mp-rte-btn', { title, onmousedown: e => e.preventDefault(), onclick: fn }, content);
      const linkBtn = tb(icon('link'), 'Enlazar', () => {
        const sel2 = window.getSelection(), range = sel2.rangeCount ? sel2.getRangeAt(0).cloneRange() : null, txt = sel2.toString();
        const insert = (html) => { ed.focus(); if (range) { sel2.removeAllRanges(); sel2.addRange(range); } document.execCommand('insertHTML', false, html); };
        UI.menu(linkBtn, [
          { label: 'Enlace web…', icon: 'globe', onclick: async () => { const url = await UI.prompt('Dirección del enlace', { placeholder: 'https://…' }); if (url && /^https?:\/\//i.test(url)) insert(`<a href="${U.esc(url)}" target="_blank" rel="noopener">${U.esc(txt || url)}</a>&nbsp;`); } },
          (b.wiki || []).length && { label: 'Entrada de la Wiki…', icon: 'book-open', onclick: () => UI.pickWiki(b, [], ids => { const w = b.wiki.find(x => x.id === ids[0]); if (w) insert(`<a data-link="1" data-type="wiki" data-id="${w.id}" href="#">${U.esc(txt || w.title)}</a>&nbsp;`); }) },
          b.characters.length && { label: 'Personaje…', icon: 'user', onclick: () => UI.pickCharacters(b, [], ids => { const c = b.characters.find(x => x.id === ids[0]); if (c) insert(`<a data-link="1" data-type="character" data-id="${c.id}" href="#">${U.esc(txt || c.name)}</a>&nbsp;`); }) }
        ].filter(Boolean), { plain: true });
      });
      const toolbar = h('div.mp-rte-bar',
        tb('H1', 'Título 1', cmd('formatBlock', 'H1')), tb('H2', 'Título 2', cmd('formatBlock', 'H2')), tb('H3', 'Título 3', cmd('formatBlock', 'H3')), h('span.sep'),
        tb(icon('list'), 'Lista', cmd('insertUnorderedList')), tb(icon('list-ordered'), 'Lista numerada', cmd('insertOrderedList')), h('span.sep'),
        tb(icon('bold'), 'Negrita', cmd('bold')), tb(icon('italic'), 'Cursiva', cmd('italic')), tb(icon('underline'), 'Subrayado', cmd('underline')), tb(icon('strikethrough'), 'Tachado', cmd('strikeThrough')), h('span.sep'),
        linkBtn);
      ed.addEventListener('click', e => { const a = e.target.closest('a[data-link]'); if (a) e.preventDefault(); });
      const m = UI.modal({
        head: false, cls: 'mp-note-modal', size: 'wide',
        body: h('div', toolbar, h('div.mp-note-paper', titleN, ed)),
        footer: [
          h('button.btn', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn.ghost.danger', { title: 'Eliminar nota', onclick: async () => { if (await UI.confirm('Se eliminará esta nota del mapa.', { title: '¿Eliminar nota?' })) { m.close(); removeNote(n); } } }, icon('trash-2')),
          h('span.grow'),
          h('button.btn.primary', { onclick: () => { n.title = titleN.value.trim(); n.html = U.sanitize(ed.innerHTML); m.close(); UI.sound('success'); snap('Editar nota'); drawNotesList(); drawPins(); } }, 'Guardar')
        ]
      });
      U.refreshIcons(m.box);
      setTimeout(() => (n.title ? ed : titleN).focus(), 40);
    }

    /* ----- Acciones sobre la tierra y la pintura ----- */
    function fillLand(v) {
      if (doc.land.locked) return UI.toast('La capa de tierra está bloqueada', 'err');
      land.fill(v); land.update(); landChanged = true;
      render(); drawLayersSoon(); snap(v ? 'Rellenar de tierra' : 'Limpiar tierra');
    }
    function fillPaint() {
      const cur = activeL();
      if (cur?.type === 'paint' && !canEditLayer(cur)) return;
      const L = ensureLayer('paint', 'Pincel');
      const p = O.brush;
      L.items.push({ t: 'fill', mode: p.mode, tex: p.tex, color: p.color, op: p.op, tscale: p.tscale, trot: p.trot, adj: clone(p.adj) });
      render(); drawLayersSoon(); snap('Rellenar capa');
    }
    async function generateWorld() {
      const p = O.gen;
      if (p.clearAll && (doc.layers.length || doc.notes.length)) {
        if (!(await UI.confirm(`Se eliminarán todos los elementos del mapa (estampas, textos, trazos, formas, pintura y notas) antes de generar. Puedes deshacerlo.`, { title: '¿Eliminar todos los elementos?', ok: 'Eliminar y generar' }))) return;
        doc.layers = []; doc.notes = []; selNote = null; R.paint.clear(); sel.clear(); drawPins(); drawNotesList();
      } else if (p.target === 'land' && (land.any() || doc.layers.some(L => L.name === 'Montañas' || L.name === 'Bosques'))) {
        if (!(await UI.confirm('Se reemplazará la tierra actual por un mundo nuevo. Las capas de montañas y bosques generadas antes se sustituyen; el resto de tus capas se conserva. Puedes deshacerlo.', { title: '¿Generar un mundo nuevo?', ok: 'Generar' }))) return;
        doc.layers = doc.layers.filter(L => !(L.gen));
      }
      UI.toast('Generando mundo…');
      await new Promise(r => setTimeout(r, 30));
      p.seed = Math.floor(Math.random() * 1e9);
      const layers = generateInto(doc, land, { ocean: p.ocean, type: p.type, seed: p.seed, add: p.target === 'add', decorate: p.decorate, baseTex: p.baseTex });
      layers.forEach(L => { L.gen = true; });
      doc.layers.unshift(...layers);
      R.doc = doc;
      landChanged = true;
      active = layers.at(-1)?.id || active;
      UI.sound('success');
      snap('Generar mundo'); render(); drawLayers();
    }

    /* ----- Vista: encuadre y zoom ----- */
    function fit() {
      const W = stage.clientWidth, H = stage.clientHeight;
      if (!W || !H) return;
      V.k = V.fitK = Math.min(W / A.W, H / A.H) * .98;
      V.x = (A.W - W / V.k) / 2; V.y = (A.H - H / V.k) / 2;
    }
    function clampView() {
      const W = stage.clientWidth / V.k, H = stage.clientHeight / V.k;
      const mx = W * .5, my = H * .5;
      // Se puede mover el espacio de trabajo aunque el mapa quepa entero (hasta media pantalla más allá del borde)
      V.x = U.clamp(V.x, Math.min(-mx, A.W - W - mx), Math.max(A.W - W + mx, -mx)); V.y = U.clamp(V.y, Math.min(-my, A.H - H - my), Math.max(A.H - H + my, -my));
    }
    function zoomAt(f, sx, sy) {
      const k = U.clamp(V.k * f, V.fitK * .5, V.fitK * 14);
      const wx = V.x + sx / V.k, wy = V.y + sy / V.k;
      V.k = k; V.x = wx - sx / k; V.y = wy - sy / k;
      clampView(); render();
    }
    const zoomBy = f => zoomAt(f, stage.clientWidth / 2, stage.clientHeight / 2);
    function centerOn(x, y) { V.x = x - stage.clientWidth / 2 / V.k; V.y = y - stage.clientHeight / 2 / V.k; clampView(); render(); }

    /* ----- Dibujo en pantalla ----- */
    let raf = 0, hover = null, marquee = null, polyDraft = null, curD = 1;
    function render() { if (!raf) raf = requestAnimationFrame(paint); }
    function paint() {
      raf = 0;
      if (!cv.isConnected) return;
      // En pantallas de alta densidad se limita el tamaño del lienzo (memoria de iPad / PWA)
      const D = curD = Math.min(dpr(), Math.sqrt(4.5e6 / Math.max(1, stage.clientWidth * stage.clientHeight))), W = Math.round(stage.clientWidth * D), H = Math.round(stage.clientHeight * D);
      if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      paintScene(ctx, W, H, { k: V.k * D, x: V.x, y: V.y }, R);
      outside(D, W, H);
      overlay(D);
      placePins();
    }
    /** Lo que queda fuera del mundo editable se ve como margen (no como mar), con un borde que marca el límite. */
    function outside(D, W, H) {
      const k = V.k * D, x0 = -V.x * k, y0 = -V.y * k, ww = A.W * k, hh = A.H * k;
      if (x0 <= 0 && y0 <= 0 && x0 + ww >= W && y0 + hh >= H) return;
      reset(ctx);
      ctx.fillStyle = stageBg ||= getComputedStyle(stage).getPropertyValue('--panel').trim() || '#ece6dc';
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(x0, y0, ww, hh); ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(40,28,18,.35)'; ctx.lineWidth = Math.max(1, D);
      ctx.strokeRect(x0 - .5 * D, y0 - .5 * D, ww + D, hh + D);
    }
    let stageBg = '';
    function placePins() {
      const els = pins.children;
      doc.notes.forEach((n, i) => { const el = els[i]; if (!el) return; const [x, y] = toScreen(n.x, n.y); el.style.left = x + 'px'; el.style.top = y + 'px'; });
      if (els.length !== doc.notes.length) drawPins();
    }
    function overlay(D) {
      const g = ctx;
      reset(g);
      g.setTransform(D, 0, 0, D, 0, 0);
      const sp = (x, y) => toScreen(x, y);
      // Guías de trazos y formas
      if ((tool === 'path' && O.path.guides) || (tool === 'shape' && O.shape.guides)) {
        g.fillStyle = '#fff'; g.strokeStyle = '#2a6fdb'; g.lineWidth = 1;
        for (const L of doc.layers) if (L.type !== 'folder' && visible(doc, L)) for (const o of L.items) if (o.pts && o.t === tool) {
          g.beginPath(); for (let i = 0; i < o.pts.length; i += 2) { const [x, y] = sp(o.pts[i], o.pts[i + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); } if (o.t === 'shape') g.closePath(); g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]);
          for (let i = 0; i < o.pts.length; i += 2) { const [x, y] = sp(o.pts[i], o.pts[i + 1]); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); g.stroke(); }
        }
      }
      // Forma en curso sin vista previa, o polígono a medio trazar
      const live = R.live?.item;
      if (live && live.t === 'shape' && R.live.show === false) {
        g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.setLineDash([6, 4]);
        g.beginPath(); for (let i = 0; i < live.pts.length; i += 2) { const [x, y] = sp(live.pts[i], live.pts[i + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.stroke();
        g.strokeStyle = '#222'; g.lineDashOffset = 5; g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
      }
      if (polyDraft) {
        g.strokeStyle = '#fff'; g.lineWidth = 1.5;
        g.beginPath(); for (let i = 0; i < polyDraft.length; i += 2) { const [x, y] = sp(polyDraft[i], polyDraft[i + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
        if (hover) { const [x, y] = sp(hover[0], hover[1]); g.lineTo(x, y); }
        g.stroke();
        for (let i = 0; i < polyDraft.length; i += 2) { const [x, y] = sp(polyDraft[i], polyDraft[i + 1]); g.fillStyle = i ? '#fff' : '#e0a030'; g.beginPath(); g.arc(x, y, i ? 3 : 5, 0, 7); g.fill(); g.strokeStyle = '#222'; g.stroke(); }
      }
      // Selección
      selMenuBtn.style.display = 'none';
      if (sel.size) {
        let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
        g.strokeStyle = '#e0a030'; g.lineWidth = 1.5;
        for (const id of sel) {
          const f = findObj(id); if (!f) continue;
          const cs = corners(bbox(f.o)).map(([x, y]) => sp(x, y));
          g.beginPath(); cs.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke();
          for (const [x, y] of cs) { ux0 = Math.min(ux0, x); uy0 = Math.min(uy0, y); ux1 = Math.max(ux1, x); uy1 = Math.max(uy1, y); }
        }
        const one = selObj();
        if (one && !one.o.locked && !locked(doc, one.L)) {
          const cs = corners(bbox(one.o)).map(([x, y]) => sp(x, y));
          g.fillStyle = '#fff'; g.strokeStyle = '#b07a20';
          for (const [x, y] of cs) { g.beginPath(); g.rect(x - 4.5, y - 4.5, 9, 9); g.fill(); g.stroke(); }
          const [rx, ry] = rotHandle(one.o);
          const tc = [(cs[0][0] + cs[1][0]) / 2, (cs[0][1] + cs[1][1]) / 2];
          g.beginPath(); g.moveTo(tc[0], tc[1]); g.lineTo(rx, ry); g.stroke();
          g.beginPath(); g.arc(rx, ry, 6, 0, 7); g.fillStyle = '#e0a030'; g.fill(); g.stroke();
        }
        if (Number.isFinite(ux1)) { selMenuBtn.style.display = ''; selMenuBtn.style.left = (ux1 + 8) + 'px'; selMenuBtn.style.top = Math.max(4, uy0 - 30) + 'px'; }
      }
      if (marquee) {
        const [x0, y0] = sp(marquee[0], marquee[1]), [x1, y1] = sp(marquee[2], marquee[3]);
        g.fillStyle = 'rgba(224,160,48,.12)'; g.strokeStyle = '#e0a030'; g.setLineDash([5, 4]);
        g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); g.setLineDash([]);
      }
      // Cursor de pincel
      if (hover && (tool === 'land' || tool === 'brush')) {
        const r = (tool === 'land' ? O.land.size : O.brush.size) / 2 * V.k;
        const [x, y] = sp(hover[0], hover[1]);
        g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x, y, r - 1, 0, 7); g.stroke();
      }
      if (hover && tool === 'stamp' && O.stamp.area > 0) {
        const [x, y] = sp(hover[0], hover[1]);
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.setLineDash([4, 4]); g.beginPath(); g.arc(x, y, O.stamp.area * V.k, 0, 7); g.stroke(); g.setLineDash([]);
      }
    }
    function rotHandle(o) {
      const bb = bbox(o), c = Math.cos(rad(bb.r)), s = Math.sin(rad(bb.r));
      const d = bb.h / 2 + 26 / V.k;
      return toScreen(bb.cx + s * d, bb.cy - c * d);
    }
    function handleAt(sx, sy) {
      const one = selObj();
      if (!one || one.o.locked || locked(doc, one.L)) return null;
      const [rx, ry] = rotHandle(one.o);
      if (Math.hypot(sx - rx, sy - ry) < 10) return 'rot';
      const cs = corners(bbox(one.o)).map(([x, y]) => toScreen(x, y));
      for (const [x, y] of cs) if (Math.abs(sx - x) < 8 && Math.abs(sy - y) < 8) return 'scale';
      return null;
    }

    /* ----- Menú contextual ----- */
    let clipboard = null;
    function contextMenu(anchor) {
      const one = selObj();
      const objs = [...sel].map(findObj).filter(Boolean);
      if (!objs.length) return;
      const L = objs[0].L;
      const menuAt = (items, title) => UI.menu(anchor, items, { plain: true, title });
      menuAt([
        { label: 'Seleccionar ›', icon: 'mouse-pointer-2', onclick: () => setTimeout(() => menuAt([
          { label: 'Todo en esta capa', onclick: () => { sel = new Set(L.items.filter(o => !o.locked).map(o => o.id)); render(); } },
          { label: 'Todo del mismo tipo', onclick: () => { const t = objs[0].o.t; sel = new Set(doc.layers.flatMap(x => x.type === 'folder' || locked(doc, x) ? [] : x.items.filter(o => o.t === t && !o.locked).map(o => o.id))); render(); } },
          { label: 'Todo el mapa', onclick: () => { sel = new Set(doc.layers.flatMap(x => x.type === 'folder' || x.type === 'paint' || locked(doc, x) ? [] : x.items.filter(o => !o.locked).map(o => o.id))); render(); } },
          { label: 'Quitar selección', onclick: () => { sel.clear(); render(); rebuildUI(); } }
        ], 'Seleccionar'), 30) },
        one && { label: 'Editar', icon: 'pencil', onclick: () => setTool(one.o.t, true) },
        objs.some(f => f.o.t === 'stamp') && { label: 'Sustituir estampa…', icon: 'replace', onclick: () => replaceStamps(objs.filter(f => f.o.t === 'stamp')) },
        objs.length > 1 && objs.every(f => f.o.t === 'shape') && { label: 'Unir formas', icon: 'squares-unite', onclick: () => combineShapes('union') },
        objs.length > 1 && objs.every(f => f.o.t === 'shape') && { label: 'Sustraer formas', icon: 'squares-subtract', onclick: () => combineShapes('sub') },
        { label: 'Duplicar', icon: 'copy', onclick: duplicateSel },
        { label: 'Copiar   Ctrl + C', icon: 'clipboard-copy', onclick: copySel },
        { label: (objs.every(f => f.o.locked) ? 'Desbloquear' : 'Bloquear selección') + '   Ctrl + L', icon: 'lock', onclick: lockSel },
        { label: 'Mover ›', icon: 'move', onclick: () => setTimeout(() => menuAt([
          { label: 'Al frente', icon: 'bring-to-front', onclick: () => order('front') },
          { label: 'Hacia delante', icon: 'arrow-up', onclick: () => order('up') },
          { label: 'Hacia atrás', icon: 'arrow-down', onclick: () => order('down') },
          { label: 'Al fondo', icon: 'send-to-back', onclick: () => order('back') },
          '-',
          ...doc.layers.filter(x => x.type !== 'folder' && x.type !== 'paint' && x !== L && !locked(doc, x)).reverse().map(x => ({ label: 'A la capa «' + x.name + '»', icon: 'layers', onclick: () => moveToLayer(x) }))
        ], 'Mover'), 30) },
        { label: 'Acoplar ›', icon: 'download', onclick: () => setTimeout(() => menuAt([
          { label: 'Acoplar con la capa inferior', onclick: () => mergeDown(L) },
          { label: 'Acoplar todas las capas visibles del mismo tipo', onclick: () => mergeSameType(L) }
        ], 'Acoplar'), 30) },
        { label: 'Eliminar   Supr', icon: 'trash-2', onclick: deleteSel }
      ].filter(Boolean));
    }
    function ctxMenuAt(clientX, clientY) {
      const a = h('div', { style: { position: 'fixed', left: clientX + 'px', top: clientY + 'px', width: '1px', height: '1px' } });
      document.body.appendChild(a);
      contextMenu(a);
      setTimeout(() => a.remove(), 60000);
    }
    // Estampas de unas capas (las carpetas incluyen sus capas)
    function stampsIn(ids) {
      const out = [];
      const add = L => { if (!L || locked(doc, L)) return; if (L.type === 'folder') { doc.layers.filter(x => x.parent === L.id).forEach(add); return; } for (const o of L.items || []) if (o.t === 'stamp' && !o.locked) out.push({ o, L }); };
      for (const id of ids) add(layerById(id));
      return out;
    }
    /** Sustituye las estampas elegidas (o las de las capas y carpetas elegidas) por otra estampa de la biblioteca. */
    function replaceStamps(list) {
      list = list.filter(f => !f.o.locked && !locked(doc, f.L));
      if (!list.length) return UI.toast('No hay estampas editables para sustituir', 'err');
      const first = list[0].o, target = { set: first.set, asset: first.asset, v: first.v || 0 };
      stampLibrary(null, target, () => {
        const oldNames = new Set(list.map(f => stampName(f.o)));
        for (const f of list) { f.o.set = target.set; f.o.asset = target.set === 'asset' ? target.asset : undefined; if (target.set === 'asset') f.o.v = 0; }
        const nn = stampName(list[0].o);
        for (const L of new Set(list.map(f => f.L))) { const m = /^(.*?)( \(\d+\))?$/.exec(L.name || ''); if (m && oldNames.has(m[1])) L.name = nn + (m[2] || ''); }
        UI.sound('success'); render(); snap(list.length === 1 ? 'Sustituir estampa' : `Sustituir ${list.length} estampas`); drawLayers(); rebuildUI();
        UI.toast(list.length === 1 ? 'Estampa sustituida' : `${list.length} estampas sustituidas`);
      });
    }
    function deleteSel() {
      if (!sel.size) return;
      for (const id of sel) { const f = findObj(id); if (f && !locked(doc, f.L) && !f.o.locked) f.L.items.splice(f.L.items.indexOf(f.o), 1); }
      sel.clear(); UI.sound('delete'); snap('Eliminar'); render(); rebuildUI(); drawLayersSoon();
    }
    function duplicateSel() {
      const ns = new Set();
      for (const id of [...sel]) { const f = findObj(id); if (!f || locked(doc, f.L)) continue; const c = clone(f.o); c.id = U.uid(); c.locked = false; moveObj(c, 20, 20); newLayer(f.L.type, f.L.items.length > 1 ? layerNameOf(c) : f.L.name, f.L).items.push(c); ns.add(c.id); }
      sel = ns; UI.sound('create'); snap('Duplicar'); render(); drawLayersSoon();
    }
    function copySel() { clipboard = [...sel].map(findObj).filter(Boolean).map(f => ({ o: clone(f.o), type: f.L.type, name: f.L.name })); if (clipboard.length) UI.toast(clipboard.length === 1 ? 'Copiado' : clipboard.length + ' elementos copiados'); }
    function pasteSel() {
      if (!clipboard?.length) return;
      const ns = new Set();
      for (const c of clipboard) { const o = clone(c.o); o.id = U.uid(); o.locked = false; moveObj(o, 24, 24); c.o = clone(o); const L = newLayer(c.type, layerNameOf(o)); L.items.push(o); ns.add(o.id); }
      sel = ns; UI.sound('create'); snap('Pegar'); render(); drawLayersSoon();
    }
    function lockSel() {
      const objs = [...sel].map(findObj).filter(Boolean);
      const v = !objs.every(f => f.o.locked);
      objs.forEach(f => { f.o.locked = v; });
      if (v) sel.clear();
      UI.toast(v ? 'Selección bloqueada: ya no se puede mover ni seleccionar con clic' : 'Selección desbloqueada');
      snap(v ? 'Bloquear' : 'Desbloquear'); render();
    }
    function order(how) {
      for (const id of sel) {
        const f = findObj(id); if (!f) continue;
        const it = f.L.items, i = it.indexOf(f.o);
        it.splice(i, 1);
        const j = how === 'front' ? it.length : how === 'back' ? 0 : how === 'up' ? Math.min(it.length, i + 1) : Math.max(0, i - 1);
        it.splice(j, 0, f.o);
        if (how === 'front') f.o.sub = Math.max(f.o.sub || 0, ...it.map(o => o.sub || 0));
        if (how === 'back') f.o.sub = Math.min(f.o.sub || 0, ...it.map(o => o.sub || 0));
      }
      snap('Ordenar'); render();
    }
    function moveToLayer(T) {
      for (const id of sel) { const f = findObj(id); if (!f) continue; f.L.items.splice(f.L.items.indexOf(f.o), 1); T.items.push(f.o); }
      active = T.id; snap('Mover a otra capa'); render(); drawLayers();
    }
    function mergeDown(L) {
      const i = doc.layers.indexOf(L);
      const below = doc.layers.slice(0, i).reverse().find(x => x.type !== 'folder');
      if (!below) return UI.toast('No hay ninguna capa debajo', 'err');
      if ((below.type === 'paint') !== (L.type === 'paint')) return UI.toast('Las capas de pincel solo se acoplan con otras capas de pincel', 'err');
      below.items.push(...L.items);
      doc.layers.splice(i, 1);
      active = below.id; R.paint.delete(below.id);
      UI.sound('success'); snap('Acoplar capas'); render(); drawLayers();
    }
    function mergeSameType(L) {
      const same = doc.layers.filter(x => x.type === L.type && x !== L && visible(doc, x) && !locked(doc, x));
      if (!same.length) return UI.toast('No hay otras capas visibles de este tipo', 'err');
      for (const x of same) L.items.unshift(...x.items);
      doc.layers = doc.layers.filter(x => !same.includes(x));
      R.doc = doc; R.paint.delete(L.id); active = L.id;
      UI.sound('success'); snap('Acoplar capas'); render(); drawLayers();
    }

    /* ----- Interacción con el lienzo ----- */
    const ptrs = new Map();
    let action = null, space = false;
    const world = e => { const r = cv.getBoundingClientRect(); return [V.x + (e.clientX - r.left) / V.k, V.y + (e.clientY - r.top) / V.k]; };
    const local = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function cancelAction() {
      if (action?.cancel) action.cancel();
      action = null; R.live = null; marquee = null; polyDraft = null;
      render();
    }
    function panAction(e) {
      const sx = e.clientX, sy = e.clientY, ox = V.x, oy = V.y;
      stage.classList.add('panning');
      return { move: ev => { V.x = ox - (ev.clientX - sx) / V.k; V.y = oy - (ev.clientY - sy) / V.k; clampView(); render(); }, up: () => stage.classList.remove('panning'), cancel: () => stage.classList.remove('panning') };
    }
    const canEditLayer = L => { if (L && locked(doc, L)) { UI.toast('La capa activa está bloqueada', 'err'); return false; } return true; };

    cv.addEventListener('pointerdown', e => {
      try { cv.setPointerCapture(e.pointerId); } catch { }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      UI.closePopover();
      if (ptrs.size === 2) {
        cancelAction();
        const [a, c] = [...ptrs.values()];
        const r = cv.getBoundingClientRect();
        const st0 = { d: Math.hypot(a.x - c.x, a.y - c.y), mx: (a.x + c.x) / 2 - r.left, my: (a.y + c.y) / 2 - r.top, k: V.k, x: V.x, y: V.y };
        action = { pinch: true, move: () => {
          const [p1, p2] = [...ptrs.values()];
          const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2 - r.left, my = (p1.y + p2.y) / 2 - r.top;
          const k = U.clamp(st0.k * d / (st0.d || 1), V.fitK * .5, V.fitK * 14);
          const wx = st0.x + st0.mx / st0.k, wy = st0.y + st0.my / st0.k;
          V.k = k; V.x = wx - mx / k; V.y = wy - my / k; clampView(); render();
        } };
        return;
      }
      if (ptrs.size > 2) return;
      if (e.button === 2) return;
      if (e.button === 1 || space) { action = panAction(e); return; }
      const [x, y] = world(e), [sx, sy] = local(e);
      if (eyedrop) {
        eyedrop = false; cv.style.cursor = 'crosshair';
        const D = curD, px = ctx.getImageData(Math.round(sx * D), Math.round(sy * D), 1, 1).data;
        O.brush.color = A.toHex([px[0], px[1], px[2]]); O.brush.mode = 'color'; addRecent('color', O.brush.color); sync();
        UI.toast('Color tomado del mapa');
        return;
      }
      action = startTool(e, x, y, sx, sy);
    });
    cv.addEventListener('pointermove', e => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      hover = world(e);
      if (action) action.move?.(e, ...hover);
      else if (tool === 'land' || tool === 'brush' || polyDraft || (tool === 'stamp' && O.stamp.area)) render();
      if (!action && tool === 'select') { const [sx, sy] = local(e); const hnd = handleAt(sx, sy); cv.style.cursor = hnd === 'rot' ? 'grab' : hnd === 'scale' ? 'nwse-resize' : 'default'; }
    });
    const endPtr = e => {
      ptrs.delete(e.pointerId);
      if (action?.pinch) { if (!ptrs.size) action = null; return; }
      if (action) { const a = action; action = null; a.up?.(e, ...world(e)); }
    };
    cv.addEventListener('pointerup', endPtr);
    cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); cancelAction(); });
    cv.addEventListener('pointerleave', () => { if (!action) { hover = null; render(); } });
    cv.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (polyDraft) { finishPoly(); return; }
      const [x, y] = world(e);
      const f = pick(x, y, 'all');
      if (!f) return;
      if (!sel.has(f.o.id)) { sel = new Set([f.o.id]); rebuildUI(); }
      render();
      ctxMenuAt(e.clientX, e.clientY);
    });
    cv.addEventListener('dblclick', e => {
      if (polyDraft) { finishPoly(); return; }
      if (tool !== 'select') return;
      const [x, y] = world(e);
      const f = pick(x, y);
      if (f) { sel = new Set([f.o.id]); setTool(f.o.t, true); }
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const [sx, sy] = local(e);
      const pinchy = e.ctrlKey || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 40);
      if (pinchy) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), sx, sy);
      else { V.x += (e.shiftKey ? e.deltaY : e.deltaX) / V.k; V.y += (e.shiftKey ? 0 : e.deltaY) / V.k; clampView(); render(); }
    }, { passive: false });

    function startTool(e, x, y, sx, sy) {
      // Con un elemento seleccionado, sus tiradores (escalar y rotar) funcionan desde cualquier herramienta de dibujo;
      // arrastrar sobre un sello seleccionado lo mueve (con Forma y Trazo se dibuja uno nuevo encima, para poder superponer)
      if (['shape', 'path', 'text', 'stamp'].includes(tool) && sel.size && !polyDraft) {
        if (handleAt(sx, sy)) return selectAction(e, x, y, sx, sy);
        const f = pick(x, y, 'all');
        if (f && sel.has(f.o.id) && tool === 'stamp') return moveAction(e, x, y);
      }
      switch (tool) {
        case 'select': return selectAction(e, x, y, sx, sy);
        case 'zoom': {
          const p = panAction(e); let moved = false; const x0 = e.clientX, y0 = e.clientY;
          return { move: ev => { if (moved || Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { moved = true; p.move(ev); } }, up: ev => { p.up(); if (!moved) zoomAt((O.zoom.mode === 'in') !== ev.altKey ? 1.6 : 1 / 1.6, sx, sy); } };
        }
        case 'land': return landAction(x, y);
        case 'brush': return brushAction(x, y);
        case 'stamp': return stampAction(x, y);
        case 'path': return pathAction(x, y);
        case 'shape': return shapeAction(e, x, y);
        case 'text': {
          const f = pick(x, y, 'text');
          if (f) { sel = new Set([f.o.id]); rebuildUI(); render(); return moveAction(e, x, y); }
          const o = { id: U.uid(), t: 'text', x, y, ...clone(O.text) };
          if (!o.text?.trim()) o.text = 'Texto';
          const tl = newLayer('text', layerNameOf(o));
          tl.auto = true;
          tl.items.push(o);
          sel = new Set([o.id]); justCreated = true;
          loadFont();
          UI.sound('create'); snap('Añadir texto'); panelOpen = true; rebuildUI(); render(); drawLayersSoon();
          return null;
        }
        case 'notes': {
          const n = { id: U.uid(), x, y, title: '', html: '' };
          doc.notes.push(n); selNote = n.id;
          UI.sound('create'); snap('Añadir nota'); drawPins(); drawNotesList();
          if (panelOpen) buildPanel();
          return null;
        }
        case 'hand': return panAction(e);
        default: return panAction(e);
      }
    }
    function moveAction(e, x, y) {
      const objs = [...sel].map(findObj).filter(f => f && !f.o.locked && !locked(doc, f.L));
      if (!objs.length) return null;
      const orig = objs.map(f => clone(f.o));
      let moved = false;
      return {
        move: (ev, wx, wy) => {
          let dx = wx - x, dy = wy - y;
          if (!moved && Math.hypot(dx, dy) * V.k < 3) return;
          moved = true;
          if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
          objs.forEach((f, i) => { Object.assign(f.o, clone(orig[i])); moveObj(f.o, dx, dy); });
          render();
        },
        up: () => { if (moved) snap('Mover'); },
        cancel: () => { objs.forEach((f, i) => Object.assign(f.o, orig[i])); }
      };
    }
    function selectAction(e, x, y, sx, sy) {
      const hnd = handleAt(sx, sy);
      if (hnd) {
        const one = selObj(); const o = one.o, orig = clone(o), bb = bbox(o);
        const [cx, cy] = toScreen(bb.cx, bb.cy);
        const d0 = Math.hypot(sx - cx, sy - cy) || 1, a0 = Math.atan2(sy - cy, sx - cx);
        return {
          move: ev => {
            const [mx, my] = local(ev);
            Object.assign(o, clone(orig));
            if (hnd === 'scale') scaleObj(o, Math.max(.05, Math.hypot(mx - cx, my - cy) / d0));
            else { let da = (Math.atan2(my - cy, mx - cx) - a0) * 180 / Math.PI; if (ev.shiftKey) da = Math.round(da / 15) * 15; rotateObj(o, da); }
            render(); sync();
          },
          up: () => snap(hnd === 'scale' ? 'Escalar' : 'Rotar'),
          cancel: () => Object.assign(o, orig)
        };
      }
      const f = pick(x, y);
      if (f) {
        if (e.shiftKey || e.ctrlKey || e.metaKey) { if (sel.has(f.o.id)) sel.delete(f.o.id); else sel.add(f.o.id); lsel.delete('land'); lsel.add(f.L.id); }
        else if (!sel.has(f.o.id)) { sel = new Set([f.o.id]); lsel = new Set([f.L.id]); }
        active = f.L.id;
        rebuildUI(); render(); drawLayers();
        return moveAction(e, x, y);
      }
      if (O.select.filter === 'note' || !e.shiftKey) { if (sel.size) { sel.clear(); rebuildUI(); } }
      marquee = [x, y, x, y];
      return {
        move: (ev, wx, wy) => { marquee[2] = wx; marquee[3] = wy; render(); },
        up: () => {
          const [x0, y0, x1, y1] = marquee; marquee = null;
          if (Math.abs(x1 - x0) * V.k > 4 || Math.abs(y1 - y0) * V.k > 4) {
            const a = Math.min(x0, x1), bq = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1);
            const layers = O.select.layerOnly && activeL() ? [activeL()] : doc.layers;
            for (const L of layers) {
              if (L.type === 'folder' || L.type === 'paint' || !visible(doc, L) || locked(doc, L)) continue;
              for (const o of L.items) { if (o.locked || (O.select.filter !== 'all' && O.select.filter !== o.t)) continue; const bb = bbox(o); if (bb.cx >= a && bb.cx <= bq && bb.cy >= c && bb.cy <= d) sel.add(o.id); }
            }
            rebuildUI();
          }
          render();
        },
        cancel: () => { marquee = null; }
      };
    }
    function landAction(x, y) {
      if (doc.land.locked) { UI.toast('La capa de tierra está bloqueada', 'err'); return null; }
      if (doc.land.hidden) { doc.land.hidden = false; drawLayers(); }
      const p = O.land, r = p.size / 2;
      let lx = x, ly = y, U0 = null;
      const unite = rc => { U0 = U0 ? [Math.min(U0[0], rc[0]), Math.min(U0[1], rc[1]), Math.max(U0[2], rc[2]), Math.max(U0[3], rc[3])] : rc; return rc; };
      const dabTo = (tx, ty) => {
        let rc = null;
        const steps = Math.max(1, Math.ceil(Math.hypot(tx - lx, ty - ly) / Math.max(2, r * .3)));
        for (let i = 1; i <= steps; i++) {
          const d = land.dab(lx + (tx - lx) * i / steps, ly + (ty - ly) * i / steps, r, p.add, p.rough, 7);
          rc = rc ? [Math.min(rc[0], d[0]), Math.min(rc[1], d[1]), Math.max(rc[2], d[2]), Math.max(rc[3], d[3])] : d;
        }
        lx = tx; ly = ty;
        land.update(unite(rc)); render();
      };
      land.update(unite(land.dab(x, y, r, p.add, p.rough, 7))); render();
      return {
        move: (ev, wx, wy) => dabTo(wx, wy),
        up: () => {
          if (p.smooth && U0) land.update(land.smooth(U0, 1));
          landChanged = true; render(); drawLayersSoon();
          snap(p.add ? 'Añadir tierra' : 'Sustraer tierra');
        }
      };
    }
    function brushAction(x, y) {
      const cur = activeL();
      if (cur?.type === 'paint' && !canEditLayer(cur)) return null;
      const L = ensureLayer('paint', 'Pincel');
      const p = O.brush;
      const item = { t: 'stroke', pts: [x, y], size: p.size, op: p.op, soft: p.soft, tip: p.tip, capStart: p.capStart, capEnd: p.capEnd, mode: p.mode, tex: p.tex, color: p.color, tscale: p.tscale, trot: p.trot, adj: clone(p.adj), scatter: p.scatter, seed: Math.floor(Math.random() * 1e9) };
      R.live = { layer: L.id, item };
      render();
      return {
        move: (ev, wx, wy) => { const n = item.pts.length; if (Math.hypot(wx - item.pts[n - 2], wy - item.pts[n - 1]) * V.k < 2) return; item.pts.push(wx, wy); render(); },
        up: () => {
          R.live = null;
          L.items.push(item);
          if (p.mode === 'texture') addRecent('brush', { tex: p.tex }); else if (p.mode === 'color') addRecent('brush', { color: p.color });
          render(); drawLayersSoon(); snap(p.mode === 'erase' ? 'Borrar pintura' : 'Pincel');
        },
        cancel: () => { R.live = null; }
      };
    }
    function stampAction(x, y) {
      const p = O.stamp;
      const name = stampName(p);
      // Cada estampa (o cada gesto de «Muchos» / «Auto») crea su propia capa
      const L = newLayer('stamps', name);
      const placed = [];
      const make = (px, py) => {
        const ra = p.rangle === 'off' ? 0 : (Math.random() * 2 - 1) * +p.rangle;
        const o = { id: U.uid(), t: 'stamp', set: p.set, asset: p.set === 'asset' ? p.asset : undefined, v: p.rand ? Math.floor(Math.random() * 9) : (p.v || 0),
          x: px, y: py, s: p.s / 100, r: U.clamp((p.r || 0) + ra, -180, 180), fx: p.rflip ? Math.random() < .5 : p.fx, fy: p.fy, sub: p.sub, op: p.op, shadow: p.shadow, blend: p.blend, blur: p.blur, clip: p.clip };
        // Orden por altura: lo de abajo tapa a lo de arriba
        let i = L.items.length;
        while (i > 0 && (L.items[i - 1].sub || 0) === (o.sub || 0) && L.items[i - 1].t === 'stamp' && L.items[i - 1].y > o.y) i--;
        L.items.splice(i, 0, o);
        placed.push(o);
        return o;
      };
      const [w] = stampSize(R, { set: p.set, asset: p.asset, s: p.s / 100 });
      const scatter = (cx, cy) => { if (!p.area) return [cx, cy]; const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * p.area; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
      if (p.place === 'auto') {
        const n = Math.round(3 + p.density / 100 * 12), area = p.area || w * 1.6, pts = [];
        for (let k = 0; k < n * 30 && pts.length < n; k++) {
          const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * area, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
          if (p.clip && !land.isLand(px, py)) continue;
          if (pts.every(([qx, qy]) => Math.hypot(qx - px, qy - py) > w * .45)) pts.push([px, py]);
        }
        pts.forEach(([px, py]) => make(px, py));
      } else make(...scatter(x, y));
      addRecent('stamp', p.set === 'asset' ? { set: 'asset', asset: p.asset } : { set: p.set, v: p.v || 0 });
      render();
      const finish = () => {
        if (!placed.length) { dropIfEmpty(L); render(); return; }
        if (placed.length > 1) L.name = `${name} (${placed.length})`;
        if (p.autosel === 'on' || (p.autosel === 'auto' && placed.length === 1)) sel = new Set(placed.map(o => o.id));
        UI.sound('create'); snap(placed.length === 1 ? 'Colocar estampa' : `Colocar ${placed.length} estampas`); render(); drawLayersSoon();
        if (sel.size) rebuildUI();
      };
      if (p.place !== 'many') { finish(); return null; }
      const spacing = Math.max(4, w * (1.25 - Math.min(200, p.density) / 200 * 1.05));
      let lx = x, ly = y;
      return {
        move: (ev, wx, wy) => {
          let d = Math.hypot(wx - lx, wy - ly);
          while (d >= spacing) { lx += (wx - lx) * spacing / d; ly += (wy - ly) * spacing / d; make(...scatter(lx, ly)); d = Math.hypot(wx - lx, wy - ly); }
          render();
        },
        up: finish
      };
    }
    // Simplificación de Ramer–Douglas–Peucker
    function simplify(pts, eps) {
      const n = pts.length / 2;
      if (n < 3) return pts;
      const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
      const stack = [[0, n - 1]];
      while (stack.length) {
        const [a, z] = stack.pop();
        let md = 0, mi = -1;
        const ax = pts[a * 2], ay = pts[a * 2 + 1], zx = pts[z * 2], zy = pts[z * 2 + 1], L2 = Math.hypot(zx - ax, zy - ay) || 1;
        for (let i = a + 1; i < z; i++) { const d = Math.abs((zx - ax) * (ay - pts[i * 2 + 1]) - (ax - pts[i * 2]) * (zy - ay)) / L2; if (d > md) { md = d; mi = i; } }
        if (md > eps && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, z]); }
      }
      const out = [];
      for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
      return out;
    }
    const epsOf = prec => ((101 - prec) / 100 * 14 + .7);
    function pathAction(x, y) {
      const L = newLayer('path', 'Trazo');
      const p = O.path;
      const item = { id: U.uid(), t: 'path', pts: [x, y], mode: p.mode, tex: p.tex, color: p.color, scale: p.scale, size: p.size, style: p.style, cap: p.cap, dash: p.dash, gap: p.gap, clip: p.clip, sub: p.sub, op: p.op, blend: p.blend, blur: p.blur };
      R.live = { layer: L.id, item };
      return {
        move: (ev, wx, wy) => { const n = item.pts.length; if (Math.hypot(wx - item.pts[n - 2], wy - item.pts[n - 1]) * V.k < 3) return; item.pts.push(wx, wy); render(); },
        up: () => {
          R.live = null;
          if (item.pts.length >= 4) {
            item.pts = simplify(item.pts, epsOf(O.path.prec) / Math.max(.4, V.k));
            L.items.push(item);
            sel = new Set([item.id]); active = L.id; lsel = new Set([L.id]);
            addRecent('path', p.mode === 'texture' ? { style: p.style, tex: p.tex } : { style: p.style, color: p.color });
            UI.sound('create'); snap('Trazo libre'); drawLayersSoon(); rebuildUI();
          } else { dropIfEmpty(L); if (sel.size) { sel.clear(); rebuildUI(); } }
          render();
        },
        cancel: () => { R.live = null; dropIfEmpty(L); }
      };
    }
    function shapeItem(pts) {
      const p = O.shape;
      return { id: U.uid(), t: 'shape', pts, smooth: p.geom === 'ellipse' || p.geom === 'free', stroke: clone(p.stroke), fill: clone(p.fill), clip: p.clip, sub: p.sub, op: p.op, blend: p.blend, blur: p.blur };
    }
    // Formas visibles y editables que se superponen con una forma (de abajo arriba, en orden de creación)
    function overlapping(item) {
      const [a0, b0, a1, b1] = shapeBounds(item);
      const ring = samplePath(item.pts, true, item.smooth, 12);
      const out = [];
      for (const L of doc.layers) {
        if (L.type !== 'shape' || !visible(doc, L) || locked(doc, L)) continue;
        for (const o of L.items) {
          if (o.t !== 'shape' || o.locked) continue;
          const [x0, y0, x1, y1] = shapeBounds(o);
          if (a1 < x0 || a0 > x1 || b1 < y0 || b0 > y1) continue;
          if (o === item) continue;
          const hitIt = ring.some(([x, y]) => inShape(o, x, y)) || flatParts(shapeParts(o)).some(p => p.mode !== 'sub' && samplePath(p.pts, true, p.smooth, 12).some(([x, y]) => inPoly(item.pts, x, y)));
          if (hitIt) out.push({ o, L });
        }
      }
      return out;
    }
    /** Cada forma nueva va en su capa y queda seleccionada (los botones de buscatrazos siguen a mano). */
    function commitShape(L, item) {
      L ||= newLayer('shape', 'Forma');
      L.items.push(item);
      sel = new Set([item.id]); active = L.id; lsel = new Set([L.id]);
      if (item.stroke.on && item.stroke.mode === 'texture') addRecent('shape', { which: 'stroke', tex: item.stroke.tex });
      UI.sound('create'); snap('Añadir forma'); render(); drawLayersSoon(); rebuildUI();
    }
    function finishPoly() {
      if (!polyDraft) return;
      const pts = polyDraft; polyDraft = null;
      if (pts.length >= 6) commitShape(null, shapeItem(pts));
      R.live = null; render();
    }
    function shapeAction(e, x, y) {
      const p = O.shape;
      if (p.geom === 'poly') {
        if (!polyDraft) polyDraft = [x, y];
        else if (Math.hypot(x - polyDraft[0], y - polyDraft[1]) * V.k < 10 && polyDraft.length >= 6) finishPoly();
        else polyDraft.push(x, y);
        render();
        return null;
      }
      const L = newLayer('shape', 'Forma');
      const item = shapeItem([x, y]);
      R.live = { layer: L.id, item };
      const geom = (x1, y1, sq) => {
        if (p.geom === 'free') return;
        let w = x1 - x, hh = y1 - y;
        if (sq) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
        if (p.geom === 'rect') item.pts = [x, y, x + w, y, x + w, y + hh, x, y + hh];
        else { const cx = x + w / 2, cy = y + hh / 2, pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push(cx + Math.cos(a) * w / 2, cy + Math.sin(a) * hh / 2); } item.pts = pts; }
      };
      return {
        move: (ev, wx, wy) => {
          if (p.geom === 'free') { const n = item.pts.length; if (Math.hypot(wx - item.pts[n - 2], wy - item.pts[n - 1]) * V.k < 3) return; item.pts.push(wx, wy); }
          else geom(wx, wy, ev.shiftKey);
          render();
        },
        up: () => {
          R.live = null;
          if (p.geom === 'free') item.pts = simplify(item.pts, 1.5 / Math.max(.4, V.k));
          const bb = bbox({ ...item, stroke: { on: false } });
          if (item.pts.length >= 6 && bb.w * V.k > 4 && bb.h * V.k > 4) commitShape(L, item);
          else { dropIfEmpty(L); if (sel.size) { sel.clear(); rebuildUI(); } } // clic sin arrastrar: quita la selección
          render();
        },
        cancel: () => { R.live = null; dropIfEmpty(L); }
      };
    }

    /* ----- Teclado ----- */
    const onKey = e => {
      if (!stage.isConnected) { document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); return; }
      if (document.querySelector('.modal-backdrop')) return;
      const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'c') { if (sel.size) { e.preventDefault(); copySel(); } return; }
      if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteSel(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (sel.size) duplicateSel(); return; }
      if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); if (sel.size) lockSel(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (sel.size) { e.preventDefault(); deleteSel(); } else if (selNote) { const n = doc.notes.find(x => x.id === selNote); if (n) { e.preventDefault(); removeNote(n); } } return; }
      if (e.key === 'Escape') { if (polyDraft) { polyDraft = null; render(); } else if (sel.size) { sel.clear(); rebuildUI(); render(); } return; }
      if (e.key === 'Enter' && polyDraft) { finishPoly(); return; }
      if (e.key === ' ') { if (!space) { space = true; stage.classList.add('space'); } e.preventDefault(); return; }
      if (e.key.startsWith('Arrow') && sel.size) {
        e.preventDefault();
        const d = (e.shiftKey ? 10 : 1) / Math.max(.25, V.k);
        const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
        for (const id of sel) { const f = findObj(id); if (f && !f.o.locked && !locked(doc, f.L)) moveObj(f.o, dx, dy); }
        render(); snapSoon('Mover');
        return;
      }
      if (e.key === 'Alt') { if (tool === 'zoom') { e.preventDefault(); zoomCursor(true); } return; }
      if (!mod && !e.altKey && KEYS[e.key.toLowerCase()]) setTool(KEYS[e.key.toLowerCase()]);
    };
    // Zoom: mientras se mantiene Alt la herramienta aleja (o acerca, si está en modo alejar)
    const zoomCursor = alt => { if (tool === 'zoom') cv.style.cursor = (O.zoom.mode === 'in') !== alt ? 'zoom-in' : 'zoom-out'; };
    const onKeyUp = e => { if (e.key === ' ') { space = false; stage.classList.remove('space'); } if (e.key === 'Alt') { e.preventDefault(); zoomCursor(false); } };
    window.addEventListener('blur', () => zoomCursor(false));
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);

    /* ----- Montaje ----- */
    const collapse = h('button.mp-collapse', { title: 'Mostrar u ocultar el panel', onclick: () => { S.right = !S.right; body.classList.toggle('right-off', !S.right); UI.sound('click'); setTimeout(render, 360); } }, icon('chevron-right'));
    const body = h('div.mp-body' + (S.right ? '' : '.right-off'), toolsCol, stage, collapse, side);
    view.classList.add('flush');
    view.appendChild(h('div.hc-editor.mp-editor',
      h('div.hc-top', titleIn,
        h('div.hc-top-acts',
          h('button.sq-btn', { title: 'Descargar como imagen PNG', onclick: () => exportPng(1) }, icon('download')),
          saveBtn,
          h('button.close-x', { title: 'Cerrar', onclick: close }, icon('x')))),
      h('div.mp-bar', menuBtn, h('span.mp-vsep'), prefsBtn, shareBtn, h('span.mp-vsep'), undoBtn, redoBtn, histBtn, h('span.mp-vsep'), quick),
      body));
    U.refreshIcons(view);
    if (!orig) setTimeout(() => titleIn.focus(), 60);
    R.onAsset = () => render();
    drawSide(); rebuildUI(); drawPins();
    snap('Abrir mapa');
    if (forged) touch(); // sin guardar todavía: al salir se pregunta
    // Las fuentes de los textos pueden tardar en cargar: se vuelve a dibujar cuando están
    waitFonts(doc).then(render);
    requestAnimationFrame(() => { fit(); render(); });
    let lastW = 0, lastH = 0;
    const ro = new ResizeObserver(() => {
      if (!stage.isConnected) return ro.disconnect();
      const W = stage.clientWidth, H = stage.clientHeight;
      if (!lastW) fit();
      else { V.x += (lastW - W) / 2 / V.k; V.y += (lastH - H) / 2 / V.k; const fk = Math.min(W / A.W, H / A.H) * .98; const ratio = V.k / V.fitK; V.fitK = fk; if (Math.abs(ratio - 1) < .001) fit(); else clampView(); }
      lastW = W; lastH = H; render();
    });
    ro.observe(stage);
  }

  /** Selector de mapas (miembros de un grupo). */
  function pickMaps(b, selected, onDone) {
    const sel = new Set(selected);
    const listBox = h('div.stack', { style: { gap: '4px', minHeight: '240px' } });
    const q = h('input', { placeholder: 'Buscar…', style: { width: '100%', marginBottom: '10px' } });
    const draw = () => {
      listBox.innerHTML = '';
      const nq = U.normalize(q.value);
      const items = data(b).filter(x => U.normalize(x.name || '').includes(nq));
      if (!items.length) listBox.appendChild(h('p.muted.small.italic', { style: { textAlign: 'center', padding: '40px 0' } }, 'No se ha encontrado nada'));
      for (const x of items) listBox.appendChild(h('div.search-item' + (sel.has(x.id) ? '.sel' : ''), { onclick: () => { sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id); draw(); } },
        h('span.ic', icon('map')), h('div.grow', h('div.ttl', x.name || 'Sin título'), h('div.meta', KIND_LABEL[x.kind] || 'Mapa')), sel.has(x.id) && icon('check')));
      U.refreshIcons(listBox);
    };
    q.addEventListener('input', draw);
    draw();
    const m = UI.modal({ title: 'Mapas', body: h('div', q, listBox), footer: [h('button.btn.primary', { onclick: () => { onDone([...sel]); m.close(); } }, 'Listo')] });
  }
  const showGroups = b => { const s = st(b); s.view = 'groups'; s.groupId = null; };

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    data(b);
    if (route.group === 'new' || route.editGroup) return Views.characters.groupEditor(view, b, route.group, { maps: true });
    if (route.id) return editor(view, b, route);
    list(view, b);
  }

  return { render, pickMaps, showGroups, readDescription };
})();
