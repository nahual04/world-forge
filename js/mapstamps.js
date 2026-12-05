/* Catálogo ampliado de estampas del mapa (dibujos procedurales propios, sin imágenes externas).
 * Cada estampa: { id, name, cat, size (ancho en unidades del mundo), aspect (ancho/alto), draw(g, w, h, R, v) }. */
'use strict';
(() => {
  const A = MapArt, { poly, blob, peak, sideTree, pine, sideHouse, OUT, ROOFS } = A.draw;
  const mix = A.mixHex;
  const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
  const circle = (g, x, y, r, fill, stroke, lw) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const rect = (g, x, y, w, h, fill, stroke, lw) => { g.beginPath(); g.rect(x, y, w, h); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const ell = (g, x, y, rx, ry, fill, stroke, lw) => { g.beginPath(); g.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const door = (g, x, base, w, hh) => { g.fillStyle = '#3d2c22'; g.beginPath(); g.moveTo(x - w / 2, base); g.lineTo(x - w / 2, base - hh + w / 2); g.arc(x, base - hh + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w / 2, base); g.closePath(); g.fill(); };
  const win = (g, x, y, s) => { g.fillStyle = '#f3d28a'; g.fillRect(x - s / 2, y - s / 2, s, s); };
  const mtn = (cols, snow) => (g, w, h, R, v) => {
    const lw = w * .012, n = 1 + (v % 3);
    const ps = Array.from({ length: n }, (_, i) => ({ cx: w * (.5 + (i - (n - 1) / 2) * .26 + (R() - .5) * .06), pw: w * (.45 + R() * .2) * (n === 1 ? 1.5 : 1), ph: h * (.5 + R() * .35) })).sort((a, b) => a.ph - b.ph);
    if (n > 1) ps[ps.length - 1].ph = h * .86;
    for (const p of ps) peak(g, p.cx, h * .97, Math.min(p.pw, w * .94), Math.min(p.ph, h * .92), R, cols, lw, snow);
  };
  const tent = (g, x, base, w, hh, cloth, lw) => {
    poly(g, [[x - w / 2, base], [x, base - hh], [x + w / 2, base]], cloth, OUT, lw);
    poly(g, [[x, base - hh], [x + w / 2, base], [x + w * .08, base]], mix(cloth, '#000000', .22), null);
    poly(g, [[x - w / 2, base], [x, base - hh], [x + w / 2, base]], null, OUT, lw);
    g.fillStyle = '#3d2c22'; g.beginPath(); g.moveTo(x - w * .1, base); g.lineTo(x, base - hh * .45); g.lineTo(x + w * .1, base); g.fill();
  };
  const shieldPath = (g, x, y, w, h) => { g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.lineTo(x + w / 2, y + h * .45); g.quadraticCurveTo(x + w / 2, y + h * .85, x, y + h); g.quadraticCurveTo(x - w / 2, y + h * .85, x - w / 2, y + h * .45); g.closePath(); };

  const NEW = [
    /* ---------- Terreno ---------- */
    { id: 'redmtn', name: 'Montaña rojiza', cat: 'terrain', size: 120, aspect: 1.45, draw: mtn(['#7a3a24', '#b5603c', '#d48a5f', OUT]) },
    { id: 'greenmtn', name: 'Montaña verde', cat: 'terrain', size: 120, aspect: 1.45, draw: mtn(['#3f5a36', '#6a8a52', '#93b072', '#2b3324']) },
    { id: 'greymtn', name: 'Montaña gris', cat: 'terrain', size: 120, aspect: 1.45, draw: mtn(['#4c4b49', '#7b7973', '#a3a099', '#2a2927']) },
    { id: 'icemtn', name: 'Montaña de hielo', cat: 'terrain', size: 120, aspect: 1.45, draw: mtn(['#4f7f9a', '#88b6cc', '#cfe6ef', '#24485a'], '#ffffff') },
    { id: 'mesa', name: 'Meseta', cat: 'terrain', size: 110, aspect: 2, draw(g, w, h, R) {
      const lw = w * .01, base = h * .96, top = h * (.35 + R() * .15), L = w * (.08 + R() * .08), Rt = w * (.92 - R() * .08);
      poly(g, [[L, base], [L + w * .1, top], [Rt - w * .1, top], [Rt, base]], '#c0703f', OUT, lw);
      poly(g, [[L + w * .1, top], [Rt - w * .1, top], [Rt - w * .14, top + h * .08], [L + w * .14, top + h * .08]], '#d89a62', OUT, lw);
      g.strokeStyle = '#8a4a2a'; g.lineWidth = lw;
      for (let i = 1; i < 4; i++) { const y = top + (base - top) * i / 4; g.beginPath(); g.moveTo(L + (w * .1) * (1 - i / 4) + 4, y); g.lineTo(Rt - (w * .1) * (1 - i / 4) - 4, y); g.stroke(); }
    } },
    { id: 'crater', name: 'Cráter', cat: 'terrain', size: 90, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .012;
      ell(g, w / 2, h / 2, w * .46, h * .42, '#8d7a64', OUT, lw);
      ell(g, w / 2, h * .54, w * .32, h * .27, '#5b4a3a', OUT, lw);
      ell(g, w * .47, h * .5, w * .2, h * .15, 'rgba(0,0,0,.25)');
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; circle(g, w / 2 + Math.cos(a) * w * .4, h / 2 + Math.sin(a) * h * .37, w * .025, '#a89377', OUT, lw * .6); }
    } },
    { id: 'cliff', name: 'Acantilado', cat: 'terrain', size: 110, aspect: 2.2, draw(g, w, h, R) {
      const lw = w * .01, pts = [[w * .02, h * .95]];
      for (let i = 0; i <= 8; i++) pts.push([w * (.04 + i / 8 * .92), h * (.25 + R() * .2)]);
      pts.push([w * .98, h * .95]);
      poly(g, pts, '#8b8378', OUT, lw);
      g.strokeStyle = '#5c564e'; g.lineWidth = lw;
      for (let i = 1; i < 9; i++) { const [x, y] = pts[i]; g.beginPath(); g.moveTo(x, y + h * .05); g.lineTo(x + (R() - .5) * w * .03, h * .9); g.stroke(); }
    } },
    { id: 'dune', name: 'Dunas', cat: 'terrain', size: 110, aspect: 2.4, draw(g, w, h, R) {
      const lw = w * .009;
      for (let i = 0; i < 3; i++) {
        const cx = w * (.22 + i * .28 + (R() - .5) * .05), rw = w * (.22 + R() * .06), base = h * (.9 - i % 2 * .12);
        g.beginPath(); g.moveTo(cx - rw, base); g.quadraticCurveTo(cx - rw * .2, base - h * .7, cx + rw * .25, base - h * .55); g.quadraticCurveTo(cx + rw * .6, base - h * .3, cx + rw, base); g.closePath();
        g.fillStyle = '#e1c084'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
        g.beginPath(); g.moveTo(cx + rw * .25, base - h * .55); g.quadraticCurveTo(cx + rw * .2, base - h * .2, cx + rw * .45, base); g.lineTo(cx + rw, base); g.quadraticCurveTo(cx + rw * .6, base - h * .3, cx + rw * .25, base - h * .55); g.fillStyle = '#c49a5a'; g.fill();
      }
    } },
    { id: 'crystal', name: 'Cristales', cat: 'terrain', size: 50, aspect: 1, draw(g, w, h, R, v) {
      const lw = w * .02, cols = [['#9d5ad6', '#c99bf0'], ['#3fa7c9', '#9fe0f2'], ['#d6465a', '#f59aa6'], ['#47b36a', '#a6e8b8']][v % 4];
      const n = 4 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const x = w * (.2 + R() * .6), hh = h * (.35 + R() * .5), cw = w * (.07 + R() * .05), a = (R() - .5) * .6;
        g.save(); g.translate(x, h * .95); g.rotate(a);
        poly(g, [[-cw, 0], [-cw, -hh * .8], [0, -hh], [cw, -hh * .8], [cw, 0]], cols[0], OUT, lw);
        poly(g, [[-cw, 0], [-cw, -hh * .8], [0, -hh], [0, 0]], cols[1], null);
        poly(g, [[-cw, 0], [-cw, -hh * .8], [0, -hh], [cw, -hh * .8], [cw, 0]], null, OUT, lw);
        g.restore();
      }
    } },
    { id: 'waterfall', name: 'Cascada', cat: 'terrain', size: 60, aspect: .9, draw(g, w, h, R) {
      const lw = w * .018;
      poly(g, [[w * .05, h * .95], [w * .12, h * .1], [w * .88, h * .1], [w * .95, h * .95]], '#8b8378', OUT, lw);
      poly(g, [[w * .35, h * .1], [w * .65, h * .1], [w * .68, h * .85], [w * .32, h * .85]], '#9fd3e6', OUT, lw);
      g.strokeStyle = '#ffffff'; g.lineWidth = lw;
      for (let i = 0; i < 5; i++) { const x = w * (.38 + i * .06); g.beginPath(); g.moveTo(x, h * .15); g.lineTo(x + (R() - .5) * w * .02, h * .8); g.stroke(); }
      ell(g, w / 2, h * .88, w * .26, h * .07, '#e6f5fa', OUT, lw * .7);
    } },
    { id: 'icefloe', name: 'Témpano', cat: 'terrain', size: 60, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .015, pts = [];
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; pts.push([w / 2 + Math.cos(a) * w * (.34 + R() * .1), h / 2 + Math.sin(a) * h * (.32 + R() * .1)]); }
      poly(g, pts, '#eaf5fa', '#4d7f95', lw);
      poly(g, pts.slice(0, 5).map(([x, y]) => [x * .92 + w * .04, y * .92 + h * .04]), '#cfe6ef', null);
    } },
    { id: 'swamp', name: 'Ciénaga', cat: 'terrain', size: 70, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .01;
      for (let i = 0; i < 4; i++) ell(g, w * (.2 + R() * .6), h * (.3 + R() * .5), w * (.1 + R() * .08), h * (.07 + R() * .06), '#4d6a63', OUT, lw);
      g.strokeStyle = '#4a5a2a'; g.lineWidth = lw * 1.2;
      for (let i = 0; i < 18; i++) { const x = w * (.1 + R() * .8), y = h * (.4 + R() * .5); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - .5) * w * .03, y - h * (.1 + R() * .1)); g.stroke(); }
    } },

    /* ---------- Vegetación ---------- */
    { id: 'birch', name: 'Abedul', cat: 'foliage', size: 32, aspect: .7, draw(g, w, h, R) {
      const lw = w * .035;
      rect(g, w * .45, h * .45, w * .1, h * .53, '#efeae0', OUT, lw);
      g.fillStyle = '#333'; for (let i = 0; i < 4; i++) g.fillRect(w * .45, h * (.5 + i * .11), w * .06, h * .02);
      blob(g, [[w * .5, h * .3, w * .3], [w * .32, h * .4, w * .2], [w * .68, h * .4, w * .2]], pick(R, ['#c9b54a', '#9cbf5a', '#e0a83a']), OUT, lw);
    } },
    { id: 'deadtree', name: 'Árbol seco', cat: 'foliage', size: 34, aspect: .8, draw(g, w, h, R) {
      g.strokeStyle = OUT; g.lineCap = 'round';
      const br = (x, y, a, len, wd, d) => { const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineWidth = wd; g.strokeStyle = '#5a4030'; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); if (d > 0) { br(x2, y2, a - .5 - R() * .3, len * .7, wd * .65, d - 1); br(x2, y2, a + .4 + R() * .3, len * .65, wd * .65, d - 1); } };
      br(w / 2, h * .98, -Math.PI / 2, h * .35, w * .09, 3);
    } },
    { id: 'bush', name: 'Arbusto', cat: 'foliage', size: 26, aspect: 1.5, draw(g, w, h, R) {
      const c = pick(R, ['#5d8a4e', '#6f9550', '#4e7a45', '#7a9a55']);
      blob(g, [[w * .3, h * .62, h * .3], [w * .52, h * .48, h * .36], [w * .72, h * .62, h * .3]], c, OUT, w * .025);
      g.fillStyle = mix(c, '#ffffff', .25); circle(g, w * .45, h * .38, h * .12, mix(c, '#ffffff', .25));
    } },
    { id: 'cactus', name: 'Cactus', cat: 'foliage', size: 28, aspect: .7, draw(g, w, h, R) {
      const lw = w * .04, c = '#5f8f4a';
      g.lineCap = 'round'; g.strokeStyle = OUT; g.lineWidth = w * .26; g.beginPath(); g.moveTo(w / 2, h * .95); g.lineTo(w / 2, h * .12); g.stroke();
      g.strokeStyle = c; g.lineWidth = w * .26 - lw * 2; g.stroke();
      const arm = (dir, y0, y1) => { g.strokeStyle = OUT; g.lineWidth = w * .18; g.beginPath(); g.moveTo(w / 2, y0); g.lineTo(w / 2 + dir * w * .28, y0); g.lineTo(w / 2 + dir * w * .28, y1); g.stroke(); g.strokeStyle = c; g.lineWidth = w * .18 - lw * 2; g.stroke(); };
      arm(-1, h * .55, h * .3); arm(1, h * .45, h * .25);
    } },
    { id: 'mushroom', name: 'Seta gigante', cat: 'foliage', size: 30, aspect: 1, draw(g, w, h, R) {
      const lw = w * .03, cap = pick(R, ['#c0392b', '#8e5aa8', '#d4883a']);
      rect(g, w * .42, h * .45, w * .16, h * .5, '#efe4cc', OUT, lw);
      g.beginPath(); g.ellipse(w / 2, h * .48, w * .42, h * .34, 0, Math.PI, 0); g.closePath(); g.fillStyle = cap; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      for (let i = 0; i < 5; i++) circle(g, w * (.25 + R() * .5), h * (.25 + R() * .18), w * .04, '#fff7e6');
    } },
    { id: 'willow', name: 'Sauce', cat: 'foliage', size: 38, aspect: .9, draw(g, w, h, R) {
      const lw = w * .025;
      rect(g, w * .45, h * .5, w * .1, h * .48, '#6b4a32', OUT, lw);
      blob(g, [[w * .5, h * .32, w * .3], [w * .3, h * .45, w * .2], [w * .7, h * .45, w * .2]], '#7d9a55', OUT, lw);
      g.strokeStyle = '#5c7a3e'; g.lineWidth = lw;
      for (let i = 0; i < 10; i++) { const x = w * (.2 + i * .065); g.beginPath(); g.moveTo(x, h * .45); g.quadraticCurveTo(x + w * .02, h * .65, x - w * .01, h * .8); g.stroke(); }
    } },
    { id: 'cherry', name: 'Cerezo en flor', cat: 'foliage', size: 36, aspect: .9, draw(g, w, h, R) {
      sideTree(g, w / 2, h * .98, Math.min(w * 1.1, h), R, { trunk: '#6b4a32', leaf: '#e8a0b4', light: '#f7d3dd' }, w * .03);
    } },
    { id: 'jungle', name: 'Selva', cat: 'foliage', size: 100, aspect: 1.5, draw(g, w, h, R) {
      const trees = [];
      for (let i = 0; i < 12; i++) trees.push([w * (.1 + R() * .8), h * (.45 + R() * .5), R() < .4]);
      trees.sort((a, b) => a[1] - b[1]);
      for (const [x, y, palm] of trees) {
        if (palm) { const s = h * .4; g.strokeStyle = '#8a6a48'; g.lineWidth = w * .012; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * .02, y - s * .8); g.stroke(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * .6; poly(g, [[x + w * .02, y - s * .8], [x + w * .02 + Math.cos(a) * s * .5, y - s * .8 + Math.sin(a) * s * .3 + s * .15], [x + w * .02 + Math.cos(a) * s * .25, y - s * .8 + Math.sin(a) * s * .1]], '#3f7f3a', OUT, w * .006); } }
        else sideTree(g, x, y, h * .48, R, { trunk: '#5a3a26', leaf: pick(R, ['#2f6a3c', '#3c7a45', '#25583a']), light: '#5f9a55' }, w * .008);
      }
    } },
    { id: 'reeds', name: 'Juncos', cat: 'foliage', size: 26, aspect: 1, draw(g, w, h, R) {
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const x = w * (.2 + R() * .6), top = h * (.15 + R() * .35); g.strokeStyle = '#5f7a3a'; g.lineWidth = w * .03; g.beginPath(); g.moveTo(x, h * .95); g.quadraticCurveTo(x + (R() - .5) * w * .2, h * .6, x + (R() - .5) * w * .15, top); g.stroke(); if (R() < .5) ell(g, x, top + h * .05, w * .03, h * .09, '#6b4a32'); }
    } },
    { id: 'autumntree', name: 'Árbol otoñal', cat: 'foliage', size: 34, aspect: .85, draw(g, w, h, R) {
      const c = pick(R, [['#c0632b', '#e39a4c'], ['#b8452e', '#e07b55'], ['#d39a2c', '#f0c66a']]);
      sideTree(g, w / 2, h * .98, Math.min(w * 1.1, h), R, { trunk: '#6b4a32', leaf: c[0], light: c[1] }, w * .03);
    } },

    /* ---------- Asentamientos humanos ---------- */
    { id: 'windmill', name: 'Molino', cat: 'human', size: 46, aspect: .8, draw(g, w, h, R) {
      const lw = w * .02, base = h * .97;
      poly(g, [[w * .35, base], [w * .4, h * .42], [w * .6, h * .42], [w * .65, base]], '#e8dcc2', OUT, lw);
      poly(g, [[w * .36, h * .43], [w / 2, h * .3], [w * .64, h * .43]], '#8e3d33', OUT, lw);
      door(g, w / 2, base, w * .1, h * .12);
      g.save(); g.translate(w / 2, h * .38); g.rotate(R() * Math.PI);
      for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); poly(g, [[w * .02, 0], [w * .05, -h * .34], [w * .14, -h * .32], [w * .1, -h * .04]], '#f2ead6', OUT, lw * .7); }
      g.restore(); circle(g, w / 2, h * .38, w * .03, '#6b4a32', OUT, lw * .6);
    } },
    { id: 'lighthouse', name: 'Faro', cat: 'human', size: 46, aspect: .5, draw(g, w, h, R) {
      const lw = w * .03, base = h * .97;
      poly(g, [[w * .28, base], [w * .38, h * .3], [w * .62, h * .3], [w * .72, base]], '#f2ede2', OUT, lw);
      g.save(); g.beginPath(); g.moveTo(w * .28, base); g.lineTo(w * .38, h * .3); g.lineTo(w * .62, h * .3); g.lineTo(w * .72, base); g.closePath(); g.clip();
      g.fillStyle = '#c0392b'; for (let i = 0; i < 3; i++) g.fillRect(0, h * (.42 + i * .18), w, h * .08); g.restore();
      rect(g, w * .34, h * .2, w * .32, h * .1, '#f5d76e', OUT, lw);
      poly(g, [[w * .3, h * .2], [w / 2, h * .06], [w * .7, h * .2]], '#2c3440', OUT, lw);
    } },
    { id: 'farm', name: 'Granja', cat: 'human', size: 80, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .01;
      for (let i = 0; i < 3; i++) { const y = h * (.55 + i * .13); poly(g, [[w * .05, y], [w * .95, y - h * .05], [w * .95, y + h * .07], [w * .05, y + h * .12]], ['#c9b06a', '#9cb86a', '#b89060'][i], OUT, lw); }
      sideHouse(g, w * .3, h * .5, w * .2, w * .14, R, lw, '#8e3d33');
      rect(g, w * .55, h * .3, w * .25, h * .2, '#9b3a2e', OUT, lw); poly(g, [[w * .53, h * .3], [w * .675, h * .16], [w * .82, h * .3]], '#5a3a2a', OUT, lw);
    } },
    { id: 'bridge', name: 'Puente', cat: 'human', size: 80, aspect: 2.4, draw(g, w, h, R) {
      const lw = w * .009;
      g.fillStyle = '#b8ab95'; g.strokeStyle = OUT; g.lineWidth = lw;
      g.beginPath(); g.moveTo(w * .02, h * .4); g.lineTo(w * .98, h * .4); g.lineTo(w * .98, h * .95); g.lineTo(w * .82, h * .95);
      g.arc(w * .66, h * .95, w * .16, 0, Math.PI, true); g.lineTo(w * .5, h * .95); g.arc(w * .34, h * .95, w * .16, 0, Math.PI, true); g.lineTo(w * .02, h * .95); g.closePath(); g.fill(); g.stroke();
      for (let x = w * .04; x < w * .96; x += w * .06) rect(g, x, h * .3, w * .03, h * .1, '#b8ab95', OUT, lw);
    } },
    { id: 'church', name: 'Iglesia', cat: 'human', size: 56, aspect: .9, draw(g, w, h, R) {
      const lw = w * .015, base = h * .97, wall = '#ece5d6';
      rect(g, w * .12, h * .55, w * .5, base - h * .55, wall, OUT, lw);
      poly(g, [[w * .08, h * .55], [w * .37, h * .35], [w * .66, h * .55]], '#6f7f92', OUT, lw);
      rect(g, w * .6, h * .3, w * .24, base - h * .3, wall, OUT, lw);
      poly(g, [[w * .57, h * .3], [w * .72, h * .03], [w * .87, h * .3]], '#6f7f92', OUT, lw);
      door(g, w * .72, base, w * .1, h * .16); win(g, w * .3, h * .7, w * .07); win(g, w * .72, h * .42, w * .06);
    } },
    { id: 'fort', name: 'Fuerte', cat: 'human', size: 90, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .01, base = h * .96, top = h * .45;
      rect(g, w * .1, top, w * .8, base - top, '#a8865c', OUT, lw);
      for (let x = w * .1; x < w * .9; x += w * .04) poly(g, [[x, top], [x + w * .02, top - h * .07], [x + w * .04, top]], '#8a6a44', OUT, lw);
      for (const x of [w * .1, w * .9]) { rect(g, x - w * .06, h * .25, w * .12, base - h * .25, '#9a7a50', OUT, lw); poly(g, [[x - w * .08, h * .25], [x, h * .1], [x + w * .08, h * .25]], '#6b4a32', OUT, lw); }
      door(g, w / 2, base, w * .12, h * .25);
    } },
    { id: 'harbor', name: 'Muelle', cat: 'human', size: 80, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .01;
      rect(g, w * .05, h * .35, w * .5, h * .12, '#8a6440', OUT, lw);
      rect(g, w * .4, h * .35, w * .1, h * .55, '#8a6440', OUT, lw);
      for (let i = 0; i < 5; i++) rect(g, w * (.08 + i * .1), h * .47, w * .02, h * .12, '#5a3e26', OUT, lw * .6);
      sideHouse(g, w * .2, h * .35, w * .16, w * .1, R, lw, '#58677a');
      g.drawImage(A.sprite('ship', Math.floor(R() * 9), 256), w * .6, h * .15, w * .34, h * .5);
    } },
    { id: 'market', name: 'Mercado', cat: 'human', size: 70, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .012;
      for (let i = 0; i < 4; i++) {
        const x = w * (.15 + i * .23), base = h * (.65 + (i % 2) * .25), c = pick(R, ['#c94b3a', '#3d7fae', '#d9a33b', '#5f9a4c']);
        rect(g, x - w * .09, base - h * .25, w * .18, h * .25, '#d8c7a6', OUT, lw);
        g.save(); g.beginPath(); g.moveTo(x - w * .11, base - h * .25); g.lineTo(x, base - h * .42); g.lineTo(x + w * .11, base - h * .25); g.closePath(); g.clip();
        for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? c : '#f3ecdc'; g.fillRect(x - w * .11 + k * w * .037, base - h * .45, w * .037, h * .25); } g.restore();
        poly(g, [[x - w * .11, base - h * .25], [x, base - h * .42], [x + w * .11, base - h * .25]], null, OUT, lw);
      }
    } },
    { id: 'manor', name: 'Mansión', cat: 'human', size: 70, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .012, base = h * .96, roof = pick(R, ROOFS);
      rect(g, w * .1, h * .45, w * .8, base - h * .45, '#e6dcc6', OUT, lw);
      poly(g, [[w * .06, h * .45], [w * .2, h * .22], [w * .8, h * .22], [w * .94, h * .45]], roof, OUT, lw);
      rect(g, w * .4, h * .3, w * .2, base - h * .3, '#efe6d2', OUT, lw); poly(g, [[w * .37, h * .3], [w / 2, h * .12], [w * .63, h * .3]], roof, OUT, lw);
      for (let i = 0; i < 6; i++) win(g, w * (.17 + i * .13 + (i > 2 ? .03 : 0)), h * .62, w * .05);
      door(g, w / 2, base, w * .08, h * .18);
    } },

    /* ---------- Enanos ---------- */
    { id: 'dwarfhall', name: 'Fortaleza enana', cat: 'dwarf', size: 110, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .01;
      peak(g, w / 2, h * .97, w * .95, h * .9, R, ['#4c4b49', '#7b7973', '#a3a099', '#2a2927'], lw, null);
      poly(g, [[w * .3, h * .97], [w * .3, h * .55], [w * .5, h * .42], [w * .7, h * .55], [w * .7, h * .97]], '#6a645a', OUT, lw);
      door(g, w / 2, h * .97, w * .16, h * .3);
      g.strokeStyle = '#d9a33b'; g.lineWidth = lw * 1.4; g.beginPath(); g.moveTo(w * .36, h * .58); g.lineTo(w / 2, h * .48); g.lineTo(w * .64, h * .58); g.stroke();
      rect(g, w * .26, h * .5, w * .06, h * .47, '#7b7973', OUT, lw); rect(g, w * .68, h * .5, w * .06, h * .47, '#7b7973', OUT, lw);
    } },
    { id: 'mine', name: 'Mina', cat: 'dwarf', size: 50, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .02;
      peak(g, w / 2, h * .97, w * .9, h * .8, R, ['#5a4632', '#86684a', '#a8875f', OUT], lw * .7, null);
      g.fillStyle = '#1e1712'; g.beginPath(); g.moveTo(w * .38, h * .97); g.lineTo(w * .38, h * .65); g.lineTo(w * .62, h * .65); g.lineTo(w * .62, h * .97); g.fill();
      rect(g, w * .34, h * .6, w * .32, h * .06, '#8a6440', OUT, lw); rect(g, w * .35, h * .6, w * .04, h * .37, '#8a6440', OUT, lw); rect(g, w * .61, h * .6, w * .04, h * .37, '#8a6440', OUT, lw);
      g.strokeStyle = '#555'; g.lineWidth = lw; g.beginPath(); g.moveTo(w * .45, h * .97); g.lineTo(w * .2, h * .99); g.moveTo(w * .55, h * .97); g.lineTo(w * .8, h * .99); g.stroke();
    } },
    { id: 'forge', name: 'Forja', cat: 'dwarf', size: 50, aspect: 1.2, draw(g, w, h, R) {
      const lw = w * .02, base = h * .96;
      rect(g, w * .15, h * .45, w * .6, base - h * .45, '#7b7973', OUT, lw);
      poly(g, [[w * .1, h * .45], [w * .45, h * .25], [w * .8, h * .45]], '#4c4b49', OUT, lw);
      rect(g, w * .66, h * .12, w * .12, h * .35, '#8b5a3c', OUT, lw);
      for (let i = 0; i < 3; i++) circle(g, w * (.72 + (R() - .5) * .1), h * (.08 - i * .05), w * (.05 + i * .02), 'rgba(110,105,100,.6)');
      g.fillStyle = '#ff9a3c'; g.beginPath(); g.arc(w * .4, base - h * .12, w * .09, Math.PI, 0); g.fill();
    } },
    { id: 'gems', name: 'Vetas de gemas', cat: 'dwarf', size: 40, aspect: 1.2, draw(g, w, h, R) {
      const lw = w * .02;
      poly(g, [[w * .05, h * .95], [w * .2, h * .35], [w * .5, h * .2], [w * .82, h * .4], [w * .95, h * .95]], '#6b6762', OUT, lw);
      for (let i = 0; i < 6; i++) { const x = w * (.2 + R() * .6), y = h * (.45 + R() * .4), s = w * (.04 + R() * .04); poly(g, [[x, y - s], [x + s * .7, y], [x, y + s], [x - s * .7, y]], pick(R, ['#d6465a', '#3fa7c9', '#47b36a', '#9d5ad6', '#f0c040']), OUT, lw * .6); }
    } },

    /* ---------- Élficos ---------- */
    { id: 'elftree', name: 'Ciudad árbol', cat: 'elf', size: 90, aspect: .9, draw(g, w, h, R) {
      const lw = w * .01;
      poly(g, [[w * .42, h * .98], [w * .45, h * .4], [w * .55, h * .4], [w * .58, h * .98]], '#7a5a3a', OUT, lw);
      blob(g, [[w * .5, h * .22, w * .26], [w * .28, h * .34, w * .2], [w * .72, h * .34, w * .2], [w * .5, h * .4, w * .22]], '#4f8f5a', OUT, lw);
      for (const [x, y] of [[w * .3, h * .55], [w * .68, h * .62], [w * .5, h * .74]]) { ell(g, x, y, w * .1, h * .025, '#d9c9a0', OUT, lw); poly(g, [[x - w * .06, y - h * .02], [x, y - h * .1], [x + w * .06, y - h * .02]], '#3f8f8a', OUT, lw); }
      for (let i = 0; i < 8; i++) circle(g, w * (.25 + R() * .5), h * (.15 + R() * .3), w * .012, '#fff3b0');
    } },
    { id: 'elfspire', name: 'Aguja élfica', cat: 'elf', size: 50, aspect: .45, draw(g, w, h, R) {
      const lw = w * .03, base = h * .97, c = pick(R, ['#e8eef2', '#eaf2e6', '#f2ece0']);
      poly(g, [[w * .3, base], [w * .4, h * .25], [w * .6, h * .25], [w * .7, base]], c, OUT, lw);
      poly(g, [[w * .35, h * .26], [w / 2, h * .02], [w * .65, h * .26]], '#3f8f6a', OUT, lw);
      for (let i = 0; i < 3; i++) win(g, w / 2, h * (.38 + i * .17), w * .08);
    } },
    { id: 'elfhall', name: 'Palacio élfico', cat: 'elf', size: 100, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .009, base = h * .97, c = '#eef2ea', roof = '#3f8f6a';
      const spire = (x, tw, th) => { poly(g, [[x - tw / 2, base], [x - tw * .4, base - th], [x + tw * .4, base - th], [x + tw / 2, base]], c, OUT, lw); poly(g, [[x - tw * .5, base - th], [x, base - th - tw * 1.8], [x + tw * .5, base - th]], roof, OUT, lw); win(g, x, base - th * .6, tw * .2); };
      g.beginPath(); g.moveTo(w * .15, base); g.lineTo(w * .15, h * .7); g.quadraticCurveTo(w / 2, h * .55, w * .85, h * .7); g.lineTo(w * .85, base); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      spire(w * .15, w * .1, h * .45); spire(w * .85, w * .1, h * .45); spire(w * .5, w * .14, h * .55); spire(w * .32, w * .08, h * .35); spire(w * .68, w * .08, h * .35);
    } },
    { id: 'moonwell', name: 'Fuente lunar', cat: 'elf', size: 44, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .02;
      ell(g, w / 2, h * .65, w * .42, h * .25, '#d8d4c8', OUT, lw);
      ell(g, w / 2, h * .63, w * .32, h * .17, '#7fd4e6', OUT, lw);
      ell(g, w * .45, h * .6, w * .12, h * .05, 'rgba(255,255,255,.7)');
      for (let i = 0; i < 6; i++) circle(g, w * (.2 + R() * .6), h * (.1 + R() * .3), w * .015, '#d6f6ff');
    } },

    /* ---------- Orientales ---------- */
    { id: 'pagoda', name: 'Pagoda', cat: 'eastern', size: 60, aspect: .7, draw(g, w, h, R) {
      const lw = w * .015, base = h * .97, roof = pick(R, ['#a8332b', '#2f5f4f', '#3a3a52']);
      for (let i = 0; i < 4; i++) {
        const y = base - i * h * .2, ww = w * (.7 - i * .12);
        rect(g, w / 2 - ww * .35, y - h * .12, ww * .7, h * .12, '#e8d8b0', OUT, lw);
        g.beginPath(); g.moveTo(w / 2 - ww / 2 - w * .05, y - h * .1); g.quadraticCurveTo(w / 2 - ww * .3, y - h * .14, w / 2, y - h * .2); g.quadraticCurveTo(w / 2 + ww * .3, y - h * .14, w / 2 + ww / 2 + w * .05, y - h * .1); g.closePath(); g.fillStyle = roof; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      }
      g.beginPath(); g.moveTo(w / 2, base - h * .8); g.lineTo(w / 2, h * .03); g.stroke();
    } },
    { id: 'torii', name: 'Torii', cat: 'eastern', size: 44, aspect: 1.1, draw(g, w, h, R) {
      const lw = w * .02, c = '#c0392b';
      rect(g, w * .22, h * .25, w * .08, h * .73, c, OUT, lw); rect(g, w * .7, h * .25, w * .08, h * .73, c, OUT, lw);
      rect(g, w * .14, h * .35, w * .72, h * .06, c, OUT, lw);
      g.beginPath(); g.moveTo(w * .04, h * .2); g.quadraticCurveTo(w / 2, h * .26, w * .96, h * .2); g.lineTo(w * .92, h * .12); g.quadraticCurveTo(w / 2, h * .17, w * .08, h * .12); g.closePath(); g.fillStyle = '#2c2420'; g.fill(); g.stroke();
    } },
    { id: 'easthouse', name: 'Casa oriental', cat: 'eastern', size: 46, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .015, base = h * .96, roof = pick(R, ['#a8332b', '#4a4a5c', '#2f5f4f']);
      rect(g, w * .18, h * .5, w * .64, base - h * .5, '#efe4cc', OUT, lw);
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(w * (.18 + i * .16), h * .5); g.lineTo(w * (.18 + i * .16), base); g.stroke(); }
      g.beginPath(); g.moveTo(w * .02, h * .5); g.quadraticCurveTo(w * .25, h * .42, w * .3, h * .2); g.lineTo(w * .7, h * .2); g.quadraticCurveTo(w * .75, h * .42, w * .98, h * .5); g.closePath(); g.fillStyle = roof; g.fill(); g.stroke();
    } },
    { id: 'lantern', name: 'Farol de piedra', cat: 'eastern', size: 24, aspect: .6, draw(g, w, h, R) {
      const lw = w * .04, st = '#9c968c';
      rect(g, w * .4, h * .55, w * .2, h * .4, st, OUT, lw);
      rect(g, w * .25, h * .35, w * .5, h * .2, '#f5d76e', OUT, lw);
      poly(g, [[w * .1, h * .36], [w / 2, h * .12], [w * .9, h * .36]], st, OUT, lw);
      rect(g, w * .25, h * .92, w * .5, h * .06, st, OUT, lw);
    } },

    /* ---------- Desérticos ---------- */
    { id: 'domepalace', name: 'Palacio de cúpulas', cat: 'desert', size: 100, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .009, base = h * .97, wall = '#efe6d2', dome = pick(R, ['#d9a33b', '#3d7fae', '#2f8f86']);
      rect(g, w * .1, h * .55, w * .8, base - h * .55, wall, OUT, lw);
      const domeAt = (x, y, r) => { g.beginPath(); g.moveTo(x - r, y); g.bezierCurveTo(x - r, y - r * 1.2, x - r * .2, y - r * 1.3, x, y - r * 1.7); g.bezierCurveTo(x + r * .2, y - r * 1.3, x + r, y - r * 1.2, x + r, y); g.closePath(); g.fillStyle = dome; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke(); };
      rect(g, w * .35, h * .45, w * .3, h * .1, wall, OUT, lw); domeAt(w / 2, h * .45, w * .14);
      for (const x of [w * .14, w * .86]) { rect(g, x - w * .03, h * .2, w * .06, base - h * .2, wall, OUT, lw); domeAt(x, h * .2, w * .04); }
      for (let i = 0; i < 5; i++) door(g, w * (.22 + i * .14), h * .8, w * .05, h * .12);
      door(g, w / 2, base, w * .1, h * .2);
    } },
    { id: 'minaret', name: 'Minarete', cat: 'desert', size: 50, aspect: .35, draw(g, w, h, R) {
      const lw = w * .04, wall = '#efe6d2';
      rect(g, w * .32, h * .25, w * .36, h * .73, wall, OUT, lw);
      rect(g, w * .22, h * .4, w * .56, h * .04, wall, OUT, lw);
      g.beginPath(); g.moveTo(w * .3, h * .25); g.quadraticCurveTo(w * .3, h * .12, w / 2, h * .03); g.quadraticCurveTo(w * .7, h * .12, w * .7, h * .25); g.closePath(); g.fillStyle = '#d9a33b'; g.fill(); g.stroke();
      door(g, w / 2, h * .36, w * .14, h * .07);
    } },
    { id: 'adobe', name: 'Casa de adobe', cat: 'desert', size: 40, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .015, c = pick(R, ['#d7b48a', '#c9a074', '#e0c29a']);
      rect(g, w * .1, h * .45, w * .5, h * .52, c, OUT, lw); rect(g, w * .5, h * .3, w * .4, h * .67, mix(c, '#000000', .08), OUT, lw);
      for (let i = 0; i < 4; i++) rect(g, w * (.55 + i * .1), h * .36, w * .025, h * .04, '#6b4a32');
      door(g, w * .3, h * .97, w * .1, h * .22); win(g, w * .7, h * .55, w * .07);
    } },
    { id: 'oasis', name: 'Oasis', cat: 'desert', size: 70, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .01;
      ell(g, w / 2, h * .72, w * .4, h * .2, '#e1c084', OUT, lw);
      ell(g, w / 2, h * .72, w * .3, h * .13, '#3fa7a0', OUT, lw);
      for (const x of [w * .2, w * .78, w * .62]) { const s = A.sprite('palm', Math.floor(R() * 9), 128); g.drawImage(s, x - w * .1, h * .25, w * .2, h * .45); }
    } },

    /* ---------- Nórdicos ---------- */
    { id: 'longhouse', name: 'Casa larga', cat: 'nordic', size: 60, aspect: 1.8, draw(g, w, h, R) {
      const lw = w * .012, base = h * .96;
      rect(g, w * .1, h * .55, w * .8, base - h * .55, '#8a6440', OUT, lw);
      g.beginPath(); g.moveTo(w * .04, h * .58); g.quadraticCurveTo(w / 2, h * .1, w * .96, h * .58); g.closePath(); g.fillStyle = '#c9b06a'; g.fill(); g.stroke();
      g.strokeStyle = '#6b4a32'; g.lineWidth = lw * 1.4; g.beginPath(); g.moveTo(w * .1, h * .4); g.lineTo(w * .04, h * .2); g.moveTo(w * .9, h * .4); g.lineTo(w * .96, h * .2); g.stroke();
      door(g, w / 2, base, w * .08, h * .25);
    } },
    { id: 'stave', name: 'Iglesia de madera', cat: 'nordic', size: 50, aspect: .8, draw(g, w, h, R) {
      const lw = w * .015, base = h * .97, wood = '#6b4a32';
      for (let i = 0; i < 3; i++) { const y = base - i * h * .22, ww = w * (.8 - i * .2); rect(g, w / 2 - ww * .35, y - h * .2, ww * .7, h * .2, '#8a6440', OUT, lw); poly(g, [[w / 2 - ww / 2, y - h * .18], [w / 2, y - h * .34], [w / 2 + ww / 2, y - h * .18]], wood, OUT, lw); }
      poly(g, [[w * .44, h * .3], [w / 2, h * .03], [w * .56, h * .3]], wood, OUT, lw);
      door(g, w / 2, base, w * .1, h * .14);
    } },
    { id: 'runestone', name: 'Piedra rúnica', cat: 'nordic', size: 24, aspect: .6, draw(g, w, h, R) {
      const lw = w * .04;
      g.beginPath(); g.moveTo(w * .2, h * .97); g.lineTo(w * .15, h * .3); g.quadraticCurveTo(w / 2, h * .02, w * .85, h * .3); g.lineTo(w * .8, h * .97); g.closePath(); g.fillStyle = '#8b8780'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      g.strokeStyle = '#3f8f9a'; g.lineWidth = lw * .8;
      for (let i = 0; i < 4; i++) { const y = h * (.35 + i * .14); g.beginPath(); g.moveTo(w * .35, y); g.lineTo(w * .5, y + h * .06); g.lineTo(w * .65, y); g.stroke(); }
    } },
    { id: 'drakkar', name: 'Drakkar', cat: 'nordic', size: 56, aspect: 1.4, draw(g, w, h, R) {
      const lw = w * .015, base = h * .8;
      g.beginPath(); g.moveTo(w * .05, base - h * .25); g.quadraticCurveTo(w * .15, base + h * .1, w / 2, base + h * .08); g.quadraticCurveTo(w * .85, base + h * .1, w * .95, base - h * .25); g.lineTo(w * .85, base - h * .05); g.lineTo(w * .15, base - h * .05); g.closePath(); g.fillStyle = '#7a5236'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      g.beginPath(); g.moveTo(w / 2, base - h * .05); g.lineTo(w / 2, h * .08); g.stroke();
      rect(g, w * .3, h * .14, w * .4, h * .42, '#f3ecdc', OUT, lw);
      g.fillStyle = '#c0392b'; for (let i = 0; i < 4; i++) g.fillRect(w * (.3 + i * .1), h * .14, w * .05, h * .42);
      for (let i = 0; i < 5; i++) circle(g, w * (.22 + i * .14), base - h * .06, w * .035, pick(R, ['#d9a33b', '#3d7fae', '#c0392b']), OUT, lw * .6);
    } },

    /* ---------- Orcos ---------- */
    { id: 'orccamp', name: 'Campamento orco', cat: 'orc', size: 80, aspect: 1.5, draw(g, w, h, R) {
      const lw = w * .01;
      for (let i = 0; i < 4; i++) tent(g, w * (.18 + i * .22), h * (.6 + (i % 2) * .3), w * .22, h * .35, pick(R, ['#7a4a2a', '#5a3a2a', '#8a5a3a']), lw);
      for (let x = w * .02; x < w; x += w * .06) poly(g, [[x, h * .98], [x + w * .02, h * .82], [x + w * .04, h * .98]], '#6b4a32', OUT, lw);
    } },
    { id: 'spiketower', name: 'Torre de pinchos', cat: 'orc', size: 56, aspect: .6, draw(g, w, h, R) {
      const lw = w * .025, base = h * .97;
      poly(g, [[w * .25, base], [w * .35, h * .3], [w * .65, h * .3], [w * .75, base]], '#5a4632', OUT, lw);
      for (let i = 0; i < 5; i++) poly(g, [[w * (.3 + i * .1), h * .3], [w * (.3 + i * .1) + (R() - .5) * w * .1, h * (.05 + R() * .1)], [w * (.35 + i * .1), h * .3]], '#d8d0c0', OUT, lw * .8);
      g.fillStyle = '#c0392b'; g.fillRect(w * .42, h * .45, w * .16, h * .1);
      door(g, w / 2, base, w * .14, h * .18);
    } },
    { id: 'bonearch', name: 'Arco de huesos', cat: 'orc', size: 50, aspect: 1.1, draw(g, w, h, R) {
      const lw = w * .03;
      g.lineCap = 'round';
      for (const d of [-1, 1]) { g.strokeStyle = OUT; g.lineWidth = w * .1; g.beginPath(); g.moveTo(w / 2 + d * w * .35, h * .97); g.quadraticCurveTo(w / 2 + d * w * .4, h * .2, w / 2 + d * w * .02, h * .1); g.stroke(); g.strokeStyle = '#efe8d8'; g.lineWidth = w * .1 - lw * 1.5; g.stroke(); }
      circle(g, w / 2, h * .12, w * .07, '#efe8d8', OUT, lw);
    } },
    { id: 'warbanner', name: 'Estandarte de guerra', cat: 'orc', size: 30, aspect: .5, draw(g, w, h, R) {
      const lw = w * .05;
      g.strokeStyle = OUT; g.lineWidth = lw * 1.4; g.beginPath(); g.moveTo(w * .3, h * .98); g.lineTo(w * .3, h * .03); g.stroke();
      poly(g, [[w * .3, h * .08], [w * .9, h * .1], [w * .78, h * .3], [w * .9, h * .5], [w * .3, h * .48]], '#8e2a22', OUT, lw);
      circle(g, w * .58, h * .29, w * .1, '#efe8d8', OUT, lw * .6);
    } },

    /* ---------- Nómadas ---------- */
    { id: 'yurt', name: 'Yurta', cat: 'nomad', size: 40, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .02, base = h * .96, c = pick(R, ['#efe4cc', '#e2d2b0', '#d9c9a0']);
      rect(g, w * .12, h * .55, w * .76, base - h * .55, c, OUT, lw);
      g.beginPath(); g.moveTo(w * .08, h * .56); g.quadraticCurveTo(w / 2, h * .1, w * .92, h * .56); g.closePath(); g.fillStyle = mix(c, '#000000', .1); g.fill(); g.stroke();
      g.strokeStyle = '#c0392b'; g.lineWidth = lw * 1.5; g.beginPath(); g.moveTo(w * .12, h * .68); g.lineTo(w * .88, h * .68); g.stroke();
      door(g, w / 2, base, w * .14, h * .26);
    } },
    { id: 'caravan', name: 'Caravana', cat: 'nomad', size: 60, aspect: 1.8, draw(g, w, h, R) {
      const lw = w * .012;
      g.beginPath(); g.moveTo(w * .15, h * .7); g.lineTo(w * .15, h * .4); g.quadraticCurveTo(w * .45, h * .1, w * .75, h * .4); g.lineTo(w * .75, h * .7); g.closePath(); g.fillStyle = '#efe4cc'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      rect(g, w * .1, h * .68, w * .7, h * .1, '#8a6440', OUT, lw);
      for (const x of [w * .25, w * .65]) { circle(g, x, h * .82, h * .12, '#6b4a32', OUT, lw); circle(g, x, h * .82, h * .03, OUT); }
      g.strokeStyle = '#6b4a32'; g.lineWidth = lw * 1.5; g.beginPath(); g.moveTo(w * .8, h * .73); g.lineTo(w * .95, h * .7); g.stroke();
    } },
    { id: 'tents', name: 'Tiendas', cat: 'nomad', size: 60, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .01;
      for (let i = 0; i < 3; i++) tent(g, w * (.22 + i * .28), h * (.7 + (i % 2) * .25), w * .3, h * .45, pick(R, ['#e8d8b0', '#c94b3a', '#3d7fae', '#d9a33b']), lw);
    } },

    /* ---------- Puntos de interés ---------- */
    { id: 'portal', name: 'Portal', cat: 'poi', size: 50, aspect: .8, draw(g, w, h, R) {
      const lw = w * .02;
      g.beginPath(); g.moveTo(w * .15, h * .97); g.lineTo(w * .15, h * .4); g.arc(w / 2, h * .4, w * .35, Math.PI, 0); g.lineTo(w * .85, h * .97); g.closePath(); g.fillStyle = '#8b8780'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      const gr = g.createRadialGradient(w / 2, h * .55, 1, w / 2, h * .55, w * .3); gr.addColorStop(0, '#e6faff'); gr.addColorStop(1, pick(R, ['#3fa7c9', '#9d5ad6', '#47b36a']));
      g.beginPath(); g.moveTo(w * .27, h * .97); g.lineTo(w * .27, h * .45); g.arc(w / 2, h * .45, w * .23, Math.PI, 0); g.lineTo(w * .73, h * .97); g.closePath(); g.fillStyle = gr; g.fill(); g.stroke();
    } },
    { id: 'obelisk', name: 'Obelisco', cat: 'poi', size: 40, aspect: .35, draw(g, w, h, R) {
      const lw = w * .05;
      poly(g, [[w * .28, h * .97], [w * .36, h * .12], [w / 2, h * .03], [w * .64, h * .12], [w * .72, h * .97]], '#c9bda6', OUT, lw);
      poly(g, [[w / 2, h * .03], [w * .64, h * .12], [w * .72, h * .97], [w / 2, h * .97]], 'rgba(0,0,0,.15)', null);
      g.fillStyle = '#6b4a32'; for (let i = 0; i < 5; i++) g.fillRect(w * .44, h * (.25 + i * .12), w * .12, h * .03);
    } },
    { id: 'pyramid', name: 'Pirámide', cat: 'poi', size: 90, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .01;
      poly(g, [[w * .05, h * .96], [w / 2, h * .06], [w * .95, h * .96]], '#dcc48e', OUT, lw);
      poly(g, [[w / 2, h * .06], [w * .95, h * .96], [w * .55, h * .96]], '#b89a62', null);
      poly(g, [[w * .05, h * .96], [w / 2, h * .06], [w * .95, h * .96]], null, OUT, lw);
      g.strokeStyle = 'rgba(60,40,20,.4)'; g.lineWidth = lw * .7;
      for (let i = 1; i < 7; i++) { const t = i / 7, y = h * (.06 + .9 * t); g.beginPath(); g.moveTo(w / 2 - w * .45 * t, y); g.lineTo(w / 2 + w * .45 * t, y); g.stroke(); }
    } },
    { id: 'stonecircle', name: 'Círculo de piedras', cat: 'poi', size: 70, aspect: 1.6, draw(g, w, h, R) {
      const lw = w * .01, st = [];
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; st.push([w / 2 + Math.cos(a) * w * .36, h * .55 + Math.sin(a) * h * .3]); }
      st.sort((a, b) => a[1] - b[1]);
      ell(g, w / 2, h * .58, w * .4, h * .32, 'rgba(110,140,80,.35)');
      for (const [x, y] of st) { const hh = h * (.22 + R() * .1); rect(g, x - w * .03, y - hh, w * .06, hh, '#9c968c', OUT, lw); }
    } },
    { id: 'cave', name: 'Cueva', cat: 'poi', size: 50, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .02;
      peak(g, w / 2, h * .97, w * .95, h * .85, R, ['#5c564e', '#8b8378', '#aaa298', OUT], lw * .7, null);
      g.fillStyle = '#16110d'; g.beginPath(); g.ellipse(w / 2, h * .97, w * .16, h * .28, 0, Math.PI, 0); g.fill();
    } },
    { id: 'skull', name: 'Calavera', cat: 'poi', size: 30, aspect: 1, draw(g, w, h, R) {
      const lw = w * .04;
      g.beginPath(); g.arc(w / 2, h * .42, w * .34, Math.PI * .9, Math.PI * .1); g.lineTo(w * .7, h * .85); g.lineTo(w * .3, h * .85); g.closePath(); g.fillStyle = '#efe8d8'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      ell(g, w * .37, h * .45, w * .09, h * .1, OUT); ell(g, w * .63, h * .45, w * .09, h * .1, OUT);
      poly(g, [[w / 2, h * .58], [w * .45, h * .68], [w * .55, h * .68]], OUT, null);
    } },
    { id: 'tomb', name: 'Cripta', cat: 'poi', size: 50, aspect: 1.2, draw(g, w, h, R) {
      const lw = w * .015, base = h * .96, st = '#a8a196';
      rect(g, w * .15, h * .45, w * .7, base - h * .45, st, OUT, lw);
      poly(g, [[w * .1, h * .45], [w / 2, h * .15], [w * .9, h * .45]], '#8b8378', OUT, lw);
      door(g, w / 2, base, w * .2, h * .35);
      g.strokeStyle = OUT; g.lineWidth = lw * 1.4; g.beginPath(); g.moveTo(w / 2, h * .2); g.lineTo(w / 2, h * .38); g.moveTo(w * .44, h * .26); g.lineTo(w * .56, h * .26); g.stroke();
    } },
    { id: 'whirlpool', name: 'Remolino', cat: 'poi', size: 60, aspect: 1.4, draw(g, w, h, R) {
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = w * .015; g.lineCap = 'round';
      for (let k = 0; k < 3; k++) { g.beginPath(); for (let t = 0; t < 1; t += .01) { const a = t * Math.PI * 5 + k * 2.1, r = (1 - t) * w * .45; const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r * .6; t ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    } },
    { id: 'battlefield', name: 'Campo de batalla', cat: 'poi', size: 40, aspect: 1, draw(g, w, h, R) {
      const lw = w * .04;
      g.strokeStyle = OUT; g.lineWidth = lw * 1.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w * .2, h * .85); g.lineTo(w * .8, h * .15); g.moveTo(w * .8, h * .85); g.lineTo(w * .2, h * .15); g.stroke();
      g.strokeStyle = '#c9ccd0'; g.lineWidth = lw * .8; g.stroke();
      rect(g, w * .14, h * .72, w * .14, w * .06, '#6b4a32', OUT, lw * .5); rect(g, w * .72, h * .72, w * .14, w * .06, '#6b4a32', OUT, lw * .5);
    } },

    /* ---------- Decoraciones ---------- */
    { id: 'seaserpent', name: 'Serpiente marina', cat: 'decor', size: 90, aspect: 2, draw(g, w, h, R) {
      const lw = w * .01, c = pick(R, ['#2f8f6a', '#3d6fae', '#7a4a8a']);
      for (let i = 0; i < 3; i++) { const x = w * (.18 + i * .24); g.beginPath(); g.moveTo(x - w * .1, h * .75); g.quadraticCurveTo(x, h * (.2 - i * .02), x + w * .1, h * .75); g.lineTo(x + w * .06, h * .75); g.quadraticCurveTo(x, h * .38, x - w * .06, h * .75); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke(); }
      g.beginPath(); g.moveTo(w * .8, h * .75); g.quadraticCurveTo(w * .78, h * .3, w * .88, h * .2); g.lineTo(w * .98, h * .28); g.lineTo(w * .9, h * .34); g.quadraticCurveTo(w * .86, h * .5, w * .88, h * .75); g.closePath(); g.fillStyle = c; g.fill(); g.stroke();
      circle(g, w * .9, h * .25, w * .008, '#fff');
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = lw; g.beginPath(); g.moveTo(w * .02, h * .78); g.quadraticCurveTo(w / 2, h * .85, w * .98, h * .78); g.stroke();
    } },
    { id: 'kraken', name: 'Kraken', cat: 'decor', size: 80, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .012, c = '#a8473a';
      for (let i = 0; i < 6; i++) { const x = w * (.1 + i * .16); g.strokeStyle = OUT; g.lineWidth = w * .07; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, h * .95); g.bezierCurveTo(x + (R() - .5) * w * .2, h * .5, x + (R() - .5) * w * .3, h * .4, x + (R() - .5) * w * .1, h * (.2 + R() * .3)); g.stroke(); g.strokeStyle = c; g.lineWidth = w * .07 - lw * 2; g.stroke(); }
      g.beginPath(); g.ellipse(w / 2, h * .85, w * .2, h * .18, 0, Math.PI, 0); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      circle(g, w * .43, h * .76, w * .025, '#f5d76e', OUT, lw * .6); circle(g, w * .57, h * .76, w * .025, '#f5d76e', OUT, lw * .6);
    } },
    { id: 'whale', name: 'Ballena', cat: 'decor', size: 80, aspect: 2, draw(g, w, h, R) {
      const lw = w * .01;
      g.beginPath(); g.moveTo(w * .05, h * .6); g.quadraticCurveTo(w * .2, h * .15, w * .6, h * .3); g.quadraticCurveTo(w * .8, h * .38, w * .86, h * .5); g.lineTo(w * .98, h * .3); g.lineTo(w * .95, h * .65); g.quadraticCurveTo(w * .6, h * .85, w * .05, h * .6); g.closePath();
      g.fillStyle = '#5a7088'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      g.beginPath(); g.moveTo(w * .06, h * .62); g.quadraticCurveTo(w * .4, h * .78, w * .7, h * .68); g.quadraticCurveTo(w * .4, h * .9, w * .06, h * .62); g.fillStyle = '#d8dde2'; g.fill();
      circle(g, w * .18, h * .45, w * .01, OUT);
      g.strokeStyle = '#bfe6f2'; g.lineWidth = lw * 1.4; g.beginPath(); g.moveTo(w * .3, h * .22); g.quadraticCurveTo(w * .26, h * .05, w * .2, h * .02); g.moveTo(w * .3, h * .22); g.quadraticCurveTo(w * .34, h * .05, w * .4, h * .02); g.stroke();
    } },
    { id: 'dragon', name: 'Dragón', cat: 'decor', size: 90, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .01, c = pick(R, ['#a8332b', '#2f6a4f', '#3d4f8a', '#2a2a2a']);
      poly(g, [[w * .45, h * .45], [w * .1, h * .05], [w * .2, h * .3], [w * .02, h * .25], [w * .3, h * .5]], mix(c, '#ffffff', .2), OUT, lw);
      poly(g, [[w * .55, h * .45], [w * .9, h * .05], [w * .8, h * .3], [w * .98, h * .25], [w * .7, h * .5]], mix(c, '#ffffff', .2), OUT, lw);
      g.beginPath(); g.ellipse(w / 2, h * .55, w * .14, h * .2, 0, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      g.beginPath(); g.moveTo(w * .48, h * .38); g.quadraticCurveTo(w * .45, h * .2, w / 2, h * .12); g.quadraticCurveTo(w * .55, h * .2, w * .52, h * .38); g.fillStyle = c; g.fill(); g.stroke();
      g.strokeStyle = OUT; g.lineWidth = w * .05; g.lineCap = 'round'; g.beginPath(); g.moveTo(w / 2, h * .74); g.quadraticCurveTo(w * .6, h * .95, w * .78, h * .9); g.stroke(); g.strokeStyle = c; g.lineWidth = w * .05 - lw * 2; g.stroke();
    } },
    { id: 'galleon', name: 'Galeón', cat: 'decor', size: 70, aspect: 1, draw(g, w, h, R) {
      const lw = w * .015, base = h * .82;
      g.beginPath(); g.moveTo(w * .05, base - h * .15); g.lineTo(w * .95, base - h * .2); g.lineTo(w * .82, base + h * .08); g.lineTo(w * .15, base + h * .08); g.closePath(); g.fillStyle = '#6b4a32'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      for (const [x, top, sw] of [[w * .3, h * .2, w * .22], [w * .55, h * .08, w * .26], [w * .78, h * .25, w * .18]]) {
        g.beginPath(); g.moveTo(x, base - h * .15); g.lineTo(x, top); g.stroke();
        for (let k = 0; k < 2; k++) { const y = top + h * .06 + k * h * .2; g.beginPath(); g.moveTo(x - sw / 2, y); g.quadraticCurveTo(x, y + h * .22, x + sw / 2, y); g.lineTo(x + sw / 2, y + h * .15); g.quadraticCurveTo(x, y + h * .3, x - sw / 2, y + h * .15); g.closePath(); g.fillStyle = '#f3ecdc'; g.fill(); g.stroke(); }
        poly(g, [[x, top], [x + w * .08, top + h * .03], [x, top + h * .06]], '#c94b3a', OUT, lw * .6);
      }
    } },
    { id: 'seagulls', name: 'Gaviotas', cat: 'decor', size: 40, aspect: 1.6, draw(g, w, h, R) {
      g.strokeStyle = '#2c2420'; g.lineWidth = w * .02; g.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const x = w * (.15 + R() * .7), y = h * (.2 + R() * .6), s = w * (.06 + R() * .05); g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s / 2, y - s * .6, x, y); g.quadraticCurveTo(x + s / 2, y - s * .6, x + s, y); g.stroke(); }
    } },
    { id: 'clouds', name: 'Nubes', cat: 'decor', size: 90, aspect: 2.2, draw(g, w, h, R) {
      const cs = [];
      for (let i = 0; i < 7; i++) cs.push([w * (.15 + i * .12 + (R() - .5) * .05), h * (.55 + (R() - .5) * .2), h * (.18 + R() * .15)]);
      blob(g, cs, '#ffffff', 'rgba(70,90,110,.6)', w * .006);
      g.fillStyle = 'rgba(180,200,215,.5)'; for (const [x, y, r] of cs) { g.beginPath(); g.arc(x + r * .2, y + r * .3, r * .6, 0, Math.PI); g.fill(); }
    } },
    { id: 'sun', name: 'Sol', cat: 'decor', size: 70, aspect: 1, draw(g, w, h, R) {
      const lw = w * .012, cx = w / 2, cy = h / 2;
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r1 = w * .3, r2 = w * (i % 2 ? .4 : .48); poly(g, [[cx + Math.cos(a - .12) * r1, cy + Math.sin(a - .12) * r1], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2], [cx + Math.cos(a + .12) * r1, cy + Math.sin(a + .12) * r1]], '#e8b33a', OUT, lw); }
      circle(g, cx, cy, w * .3, '#f5cf5a', OUT, lw);
      g.strokeStyle = OUT; g.lineWidth = lw; g.beginPath(); g.arc(cx, cy + w * .04, w * .12, .2, Math.PI - .2); g.stroke();
      circle(g, cx - w * .09, cy - w * .05, w * .025, OUT); circle(g, cx + w * .09, cy - w * .05, w * .025, OUT);
    } },
    { id: 'moon', name: 'Luna', cat: 'decor', size: 50, aspect: 1, draw(g, w, h, R) {
      g.beginPath(); g.arc(w / 2, h / 2, w * .4, Math.PI * .3, Math.PI * 1.7); g.arc(w * .65, h * .42, w * .32, Math.PI * 1.55, Math.PI * .45, true); g.closePath();
      g.fillStyle = '#f2e6b8'; g.fill(); g.strokeStyle = OUT; g.lineWidth = w * .02; g.stroke();
    } },
    { id: 'windrose', name: 'Rosa sencilla', cat: 'decor', size: 90, aspect: 1, draw(g, w, h, R, v) {
      const cx = w / 2, cy = h / 2, r = w * .45, lw = w * .008, ink = ['#3b2a20', '#2c3440', '#5a2c24'][v % 3];
      circle(g, cx, cy, r * .55, null, ink, lw);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2, R1 = i % 2 ? r * .55 : r; poly(g, [[cx, cy], [cx + Math.cos(a - .18) * r * .15, cy + Math.sin(a - .18) * r * .15], [cx + Math.cos(a) * R1, cy + Math.sin(a) * R1]], '#efe4cc', ink, lw); poly(g, [[cx, cy], [cx + Math.cos(a) * R1, cy + Math.sin(a) * R1], [cx + Math.cos(a + .18) * r * .15, cy + Math.sin(a + .18) * r * .15]], ink, ink, lw); }
    } },

    /* ---------- Heráldica ---------- */
    { id: 'shield', name: 'Escudo', cat: 'heraldry', size: 40, aspect: .82, draw(g, w, h, R, v) {
      const lw = w * .035, [a, b] = [['#a8332b', '#f2e6b8'], ['#2f4f8a', '#f2e6b8'], ['#2f6a4f', '#e8d070'], ['#3a3a3a', '#d9a33b'], ['#6a3f8a', '#f2e6b8'], ['#c9a227', '#7a1f1a']][v % 6];
      shieldPath(g, w / 2, h * .05, w * .86, h * .9); g.fillStyle = a; g.fill();
      g.save(); g.clip(); g.fillStyle = b;
      const div = v % 3; if (div === 0) g.fillRect(w / 2, 0, w / 2, h); else if (div === 1) g.fillRect(0, h * .4, w, h * .18); else { g.beginPath(); g.moveTo(0, h * .2); g.lineTo(w, h * .95); g.lineTo(w, h * .7); g.lineTo(w * .2, 0); g.fill(); }
      g.restore();
      shieldPath(g, w / 2, h * .05, w * .86, h * .9); g.strokeStyle = '#d9a33b'; g.lineWidth = lw * 1.6; g.stroke(); g.strokeStyle = OUT; g.lineWidth = lw * .6; g.stroke();
    } },
    { id: 'banner', name: 'Estandarte', cat: 'heraldry', size: 34, aspect: .5, draw(g, w, h, R, v) {
      const lw = w * .05, c = ['#a8332b', '#2f4f8a', '#2f6a4f', '#6a3f8a', '#c9a227'][v % 5];
      rect(g, w * .12, h * .06, w * .76, h * .04, '#8a6440', OUT, lw * .6);
      poly(g, [[w * .18, h * .1], [w * .82, h * .1], [w * .82, h * .85], [w / 2, h * .72], [w * .18, h * .85]], c, OUT, lw);
      circle(g, w / 2, h * .38, w * .17, '#d9a33b', OUT, lw * .6);
    } },
    { id: 'crown', name: 'Corona', cat: 'heraldry', size: 40, aspect: 1.3, draw(g, w, h, R) {
      const lw = w * .03;
      poly(g, [[w * .1, h * .85], [w * .08, h * .3], [w * .3, h * .55], [w / 2, h * .15], [w * .7, h * .55], [w * .92, h * .3], [w * .9, h * .85]], '#e0b13a', OUT, lw);
      rect(g, w * .1, h * .72, w * .8, h * .13, '#c9962a', OUT, lw);
      for (const x of [.3, .5, .7]) circle(g, w * x, h * .78, w * .035, pick(R, ['#c0392b', '#2f6aa8', '#2f8f5a']), OUT, lw * .5);
      for (const [x, y] of [[.08, .3], [.5, .15], [.92, .3]]) circle(g, w * x, h * y, w * .035, '#f2e6b8', OUT, lw * .5);
    } },
    { id: 'swords', name: 'Espadas cruzadas', cat: 'heraldry', size: 40, aspect: 1, draw(g, w, h, R) {
      const lw = w * .03;
      for (const d of [-1, 1]) {
        g.save(); g.translate(w / 2, h / 2); g.rotate(d * Math.PI / 4);
        poly(g, [[-w * .04, h * .2], [-w * .04, -h * .38], [0, -h * .46], [w * .04, -h * .38], [w * .04, h * .2]], '#d0d4d8', OUT, lw);
        rect(g, -w * .14, h * .2, w * .28, h * .05, '#c9962a', OUT, lw); rect(g, -w * .03, h * .25, w * .06, h * .15, '#6b4a32', OUT, lw);
        g.restore();
      }
    } },
    { id: 'emblem', name: 'Emblema', cat: 'heraldry', size: 40, aspect: 1, draw(g, w, h, R, v) {
      const lw = w * .025, cx = w / 2, cy = h / 2, c = ['#a8332b', '#2f4f8a', '#2f6a4f', '#3a3a3a'][v % 4];
      circle(g, cx, cy, w * .44, '#d9a33b', OUT, lw); circle(g, cx, cy, w * .36, c, OUT, lw);
      const n = 5 + v % 3, pts = [];
      for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? w * .1 : w * .24; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      poly(g, pts, '#f2e6b8', OUT, lw * .7);
    } },

    /* ---------- Marcos y etiquetas ---------- */
    { id: 'scroll', name: 'Pergamino', cat: 'frames', size: 160, aspect: 3.2, draw(g, w, h, R) {
      const lw = w * .006;
      rect(g, w * .08, h * .2, w * .84, h * .6, '#efe0bc', OUT, lw);
      for (const d of [-1, 1]) { const x = w / 2 + d * w * .43; ell(g, x, h / 2, w * .04, h * .38, '#e0cc9c', OUT, lw); ell(g, x - d * w * .01, h / 2, w * .015, h * .3, '#c9b07c'); }
      g.strokeStyle = 'rgba(120,90,50,.3)'; g.lineWidth = lw; g.strokeRect(w * .12, h * .27, w * .76, h * .46);
    } },
    { id: 'ribbon', name: 'Cinta', cat: 'frames', size: 160, aspect: 4, draw(g, w, h, R, v) {
      const lw = w * .005, c = ['#a8332b', '#2f4f8a', '#2f6a4f', '#c9a227', '#6b4a32'][v % 5];
      for (const d of [-1, 1]) poly(g, [[w / 2 + d * w * .36, h * .35], [w / 2 + d * w * .49, h * .38], [w / 2 + d * w * .44, h * .6], [w / 2 + d * w * .49, h * .85], [w / 2 + d * w * .36, h * .82]], mix(c, '#000000', .2), OUT, lw);
      g.beginPath(); g.moveTo(w * .12, h * .2); g.quadraticCurveTo(w / 2, h * .05, w * .88, h * .2); g.lineTo(w * .88, h * .7); g.quadraticCurveTo(w / 2, h * .55, w * .12, h * .7); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
    } },
    { id: 'plaque', name: 'Placa', cat: 'frames', size: 140, aspect: 3, draw(g, w, h, R, v) {
      const lw = w * .006, c = ['#d9c9a0', '#c9ccd0', '#8a6440'][v % 3];
      g.beginPath(); g.roundRect(w * .04, h * .12, w * .92, h * .76, h * .2); g.fillStyle = c; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw * 2; g.stroke();
      g.beginPath(); g.roundRect(w * .07, h * .22, w * .86, h * .56, h * .14); g.strokeStyle = 'rgba(60,40,20,.5)'; g.lineWidth = lw; g.stroke();
      for (const x of [.09, .91]) circle(g, w * x, h / 2, h * .05, '#a88a4a', OUT, lw);
    } },
    { id: 'corner', name: 'Esquinero', cat: 'frames', size: 60, aspect: 1, draw(g, w, h, R) {
      const lw = w * .02;
      g.strokeStyle = OUT; g.lineWidth = lw * 2;
      g.beginPath(); g.moveTo(w * .05, h * .95); g.lineTo(w * .05, h * .05); g.lineTo(w * .95, h * .05); g.stroke();
      g.strokeStyle = '#c9962a'; g.lineWidth = lw; g.stroke();
      g.beginPath(); g.moveTo(w * .15, h * .7); g.quadraticCurveTo(w * .15, h * .15, w * .7, h * .15); g.strokeStyle = OUT; g.lineWidth = lw; g.stroke();
      circle(g, w * .2, h * .2, w * .08, '#c9962a', OUT, lw);
      for (const [x, y] of [[.15, .7], [.7, .15]]) circle(g, w * x, h * y, w * .035, '#c9962a', OUT, lw * .6);
    } },
    { id: 'cartouche', name: 'Cartela', cat: 'frames', size: 150, aspect: 2, draw(g, w, h, R) {
      const lw = w * .006;
      g.beginPath(); g.moveTo(w * .1, h * .2); g.quadraticCurveTo(w * .05, h / 2, w * .1, h * .8); g.lineTo(w * .9, h * .8); g.quadraticCurveTo(w * .95, h / 2, w * .9, h * .2); g.closePath();
      g.fillStyle = '#f1e6c9'; g.fill(); g.strokeStyle = OUT; g.lineWidth = lw * 2; g.stroke();
      for (const d of [-1, 1]) { g.beginPath(); g.arc(w / 2 + d * w * .43, h * .2, h * .1, 0, Math.PI * 2); g.fillStyle = '#c9962a'; g.fill(); g.stroke(); g.beginPath(); g.arc(w / 2 + d * w * .43, h * .8, h * .1, 0, Math.PI * 2); g.fill(); g.stroke(); }
      poly(g, [[w * .42, h * .2], [w / 2, h * .05], [w * .58, h * .2]], '#c9962a', OUT, lw);
    } },

    /* ---------- Festividades ---------- */
    { id: 'pumpkin', name: 'Calabaza', cat: 'holiday', size: 28, aspect: 1.2, draw(g, w, h, R) {
      const lw = w * .03;
      for (const [x, rx] of [[.3, .22], [.7, .22], [.5, .26]]) ell(g, w * x, h * .6, w * rx, h * .34, '#e07b25', OUT, lw);
      rect(g, w * .46, h * .12, w * .08, h * .16, '#5f7a3a', OUT, lw);
      poly(g, [[w * .35, h * .52], [w * .42, h * .44], [w * .45, h * .55]], '#3a1d0a', null); poly(g, [[w * .65, h * .52], [w * .58, h * .44], [w * .55, h * .55]], '#3a1d0a', null);
      g.beginPath(); g.moveTo(w * .33, h * .7); g.quadraticCurveTo(w / 2, h * .85, w * .67, h * .7); g.lineTo(w * .6, h * .74); g.lineTo(w * .4, h * .74); g.closePath(); g.fillStyle = '#3a1d0a'; g.fill();
    } },
    { id: 'xmastree', name: 'Árbol navideño', cat: 'holiday', size: 36, aspect: .7, draw(g, w, h, R) {
      pine(g, w / 2, h * .98, h * .95, R, { trunk: '#6b4a32', leaf: '#2f6a3c', dark: '#204a2a' }, w * .03);
      for (let i = 0; i < 9; i++) circle(g, w * (.3 + R() * .4), h * (.35 + R() * .5), w * .035, pick(R, ['#c0392b', '#f5d76e', '#3d7fae']));
      const s = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? w * .04 : w * .1; s.push([w / 2 + Math.cos(a) * r, h * .1 + Math.sin(a) * r]); } poly(g, s, '#f5d76e', OUT, w * .015);
    } },
    { id: 'gift', name: 'Regalo', cat: 'holiday', size: 24, aspect: 1, draw(g, w, h, R) {
      const lw = w * .04, c = pick(R, ['#c0392b', '#2f6aa8', '#2f8f5a', '#8e5aa8']);
      rect(g, w * .15, h * .4, w * .7, h * .55, c, OUT, lw); rect(g, w * .1, h * .3, w * .8, h * .14, mix(c, '#ffffff', .15), OUT, lw);
      g.fillStyle = '#f5d76e'; g.fillRect(w * .45, h * .3, w * .1, h * .65);
      ell(g, w * .38, h * .22, w * .12, h * .08, '#f5d76e', OUT, lw * .6); ell(g, w * .62, h * .22, w * .12, h * .08, '#f5d76e', OUT, lw * .6);
    } },
    { id: 'heart', name: 'Corazón', cat: 'holiday', size: 24, aspect: 1.1, draw(g, w, h, R) {
      g.beginPath(); g.moveTo(w / 2, h * .9); g.bezierCurveTo(w * .05, h * .55, w * .1, h * .1, w / 2, h * .3); g.bezierCurveTo(w * .9, h * .1, w * .95, h * .55, w / 2, h * .9); g.closePath();
      g.fillStyle = '#e0526a'; g.fill(); g.strokeStyle = OUT; g.lineWidth = w * .03; g.stroke();
      ell(g, w * .33, h * .35, w * .08, h * .05, 'rgba(255,255,255,.6)');
    } },
    { id: 'snowman', name: 'Muñeco de nieve', cat: 'holiday', size: 28, aspect: .7, draw(g, w, h, R) {
      const lw = w * .03;
      circle(g, w / 2, h * .75, w * .3, '#ffffff', OUT, lw); circle(g, w / 2, h * .42, w * .22, '#ffffff', OUT, lw);
      rect(g, w * .3, h * .1, w * .4, h * .08, '#2a2a2a', OUT, lw); rect(g, w * .37, h * .0, w * .26, h * .12, '#2a2a2a', OUT, lw);
      poly(g, [[w / 2, h * .42], [w * .7, h * .45], [w / 2, h * .47]], '#e07b25', null);
      circle(g, w * .43, h * .37, w * .025, OUT); circle(g, w * .57, h * .37, w * .025, OUT);
    } },
    { id: 'lanterns', name: 'Farolillos', cat: 'holiday', size: 50, aspect: 1.8, draw(g, w, h, R) {
      g.strokeStyle = OUT; g.lineWidth = w * .008; g.beginPath(); g.moveTo(w * .02, h * .15); g.quadraticCurveTo(w / 2, h * .45, w * .98, h * .15); g.stroke();
      for (let i = 0; i < 5; i++) { const t = (i + .5) / 5, x = w * (.02 + .96 * t), y = h * (.15 + .6 * t * (1 - t)) + h * .1; ell(g, x, y + h * .12, w * .045, h * .14, pick(R, ['#c0392b', '#e0a520', '#e0526a']), OUT, w * .008); }
    } }
  ];
  const BASE_CAT = { mountain: 'core', snowmtn: 'core', volcano: 'core', hills: 'core', rocks: 'core', compass: 'core', ship: 'core', tree: 'foliage', pine: 'foliage', palm: 'foliage', forest: 'foliage', canopy: 'foliage',
    house: 'human', village: 'human', city: 'human', castle: 'human', tower: 'human', temple: 'human', ruins: 'poi' };
  for (const s of A.STAMPS) s.cat ||= BASE_CAT[s.id] || 'core';
  A.STAMPS.push(...NEW);
})();
