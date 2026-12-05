/* ALTURAS: comparativas de estatura entre personajes.
 * Cada personaje se vectoriza una vez (silueta guardada en la ficha, c.sil) y se coloca sobre una regla
 * con la base en 0 cm. Las alturas se leen y escriben en el atributo «Altura» de la ficha. */
'use strict';
(window.Views ||= {}).heights = (() => {
  const { h, icon } = U;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, ...kids) => {
    const x = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) x.setAttribute(k, v);
    kids.flat().forEach(k => k && x.appendChild(typeof k === 'string' ? document.createTextNode(k) : k));
    return x;
  };
  const COLORS = ['#e07155', '#e5c376', '#7baa92', '#4e8a47', '#4f81b9', '#2b3a55', '#8c5db9', '#a63a47'];
  const DEFAULT_CM = 170;
  const busy = new Set();   // personajes vectorizándose
  const failed = new Map(); // personaje -> error
  const listeners = new Set();
  const notify = () => listeners.forEach(f => f());
  const state = {};
  const st = b => (state[b.id] ||= { q: '', sort: 'recent', view: 'all', chars: [] });

  /* ---------- Datos ---------- */
  function data(b) {
    b.heights ||= [];
    // Versión anterior: una sola comparativa en b.lineup con la silueta en cada figura
    if (b.lineup) {
      const L = b.lineup; delete b.lineup;
      for (const it of L.items || []) {
        const c = b.characters.find(x => x.id === it.charId);
        if (c && it.sil && it.src && !c.sil) c.sil = { src: it.src, ...it.sil };
      }
      if (L.items?.length) b.heights.push({ id: U.uid(), name: 'Comparativa', spacing: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        items: L.items.map((it, i) => ({ id: it.id || U.uid(), charId: it.charId, color: COLORS[i % COLORS.length], mode: L.mode === 'img' ? 'img' : 'sil' })) });
      Store.commit(b);
    }
    return b.heights;
  }
  const imagesOf = c => [...new Set([c.image, ...(c.sections || []).flatMap(s => s.type === 'image' ? [s.src] : s.type === 'gallery' ? (s.images || []) : [])]
    .filter(x => typeof x === 'string' && x))];
  const srcOf = c => imagesOf(c)[0] || null;
  const heightAttr = c => Store.findAttr(c, 'Altura', 'Estatura');
  const heightOf = c => Silhouette.parseHeight(heightAttr(c)?.value) ?? (c.height > 0 ? c.height : null);
  const fmt = cm => cm >= 1000 ? (Math.round(cm) / 100).toString().replace('.', ',') + ' m' : Math.round(cm) + ' cm';
  function setHeight(c, cm) {
    const a = heightAttr(c);
    if (a && a.kind !== 'tags') a.value = fmt(cm);
    c.height = Math.round(cm * 10) / 10;
    c.updatedAt = new Date().toISOString();
  }
  /** Silueta guardada del personaje (si corresponde a su imagen actual). */
  const silOf = c => { const src = srcOf(c); return src && c.sil && c.sil.src === src ? c.sil : null; };

  /** Vectoriza al personaje si aún no tiene silueta para su imagen. */
  function ensureSil(b, c, method = 'auto') {
    const src = srcOf(c);
    const cur = silOf(c), fresh = cur && (cur.v >= Silhouette.VERSION || cur.method === 'alpha' || cur.method === 'generic');
    if (!src || busy.has(c.id) || (method === 'auto' && (fresh || failed.has(c.id)))) return;
    busy.add(c.id); failed.delete(c.id);
    if (!Silhouette.ready() && method !== 'color') UI.toast('Preparando el detector de siluetas… la primera vez tarda unos segundos');
    notify();
    Silhouette.trace(src, method)
      .then(s => { if (srcOf(c) === src) { c.sil = { src, ...s }; Store.commit(b); } })
      .catch(e => { failed.set(c.id, e.message); UI.toast(`${c.name || 'Personaje'}: ${e.message}`, 'err'); })
      .finally(() => { busy.delete(c.id); notify(); });
  }

  /* ---------- Dibujo ---------- */
  /** Coloca las figuras (en cm): centro x de cada una, con el espaciado elegido (-100 % a 100 %). */
  function layout(figs, spacing) {
    let x = 0, prev = null;
    for (const f of figs) {
      if (prev) x += ((prev.w + f.w) / 2 + 20) * (1 + spacing / 100);
      f.cx = x; prev = f;
    }
    return figs;
  }
  function figures(b, comp, heights = {}) {
    return comp.items.map(it => {
      const c = b.characters.find(x => x.id === it.charId);
      if (!c) return null;
      const sil = silOf(c) || Silhouette.GENERIC;
      const known = heights[c.id] ?? heightOf(c);
      const cm = known || DEFAULT_CM;
      const [x0, y0, x1, y1] = sil.box;
      const s = cm / Math.max(1, y1 - y0);
      return { it, c, sil, cm, known: !!known, s, w: (x1 - x0) * s, img: it.mode === 'img' && !!silOf(c) };
    }).filter(Boolean);
  }
  /** Figura en coordenadas de mundo (cm; la base en y = 0, hacia arriba negativo). */
  function figureNode(f, { selected = false, pending = false, uid = '' } = {}) {
    const [x0, , , y1] = f.sil.box;
    const left = f.cx - f.w / 2;
    const g = el('g', { transform: `translate(${left - x0 * f.s} ${-y1 * f.s}) scale(${f.s})` });
    if (f.img) {
      const cid = 'hc' + uid + f.it.id;
      g.appendChild(el('clipPath', { id: cid, clipPathUnits: 'userSpaceOnUse' }, el('path', { d: f.sil.d, 'clip-rule': 'evenodd' })));
      g.appendChild(el('image', { href: f.sil.src, x: 0, y: 0, width: f.sil.w, height: f.sil.h, preserveAspectRatio: 'none', 'clip-path': `url(#${cid})` }));
      g.appendChild(el('path', { d: f.sil.d, 'fill-rule': 'evenodd', fill: 'transparent', stroke: selected ? f.it.color : 'none', 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke' }));
    } else {
      g.appendChild(el('path', { d: f.sil.d, 'fill-rule': 'evenodd', fill: f.it.color, 'fill-opacity': pending ? .15 : selected ? .6 : .4, stroke: f.it.color, 'stroke-width': selected ? 3 : 2.5, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': pending ? '6 5' : null }));
    }
    return g;
  }
  function rulerSteps(k) {
    let minor = 1;
    for (const m of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]) { minor = m; if (m * k >= 16) break; }
    return { minor, major: minor * 5 };
  }
  /** SVG de una comparativa ajustado a w×h (vista previa de la tarjeta o PNG). */
  function staticSvg(b, comp, { w = 1200, h = 760, ruler = true, labels = true, bg = null, font = {} } = {}) {
    const figs = layout(figures(b, comp), comp.spacing || 0);
    const cs = getComputedStyle(document.documentElement);
    const C = k => cs.getPropertyValue(k).trim();
    const top = Math.max(...figs.map(f => f.cm), 100) * 1.15;
    const minX = figs.length ? Math.min(...figs.map(f => f.cx - f.w / 2)) : -50, maxX = figs.length ? Math.max(...figs.map(f => f.cx + f.w / 2)) : 50;
    const L = ruler ? 80 : 10, B = labels ? 70 : 8, T = 20;
    const k = Math.min((h - B - T) / top, (w - L - 30) / Math.max(1, maxX - minX + 40));
    const gy = h - B, ox = L + ((w - L) - (maxX - minX) * k) / 2 - minX * k;
    const svg = el('svg', { xmlns: NS, viewBox: `0 0 ${w} ${h}`, width: w, height: h });
    if (bg) svg.appendChild(el('rect', { x: 0, y: 0, width: w, height: h, fill: bg }));
    if (ruler) {
      const { minor, major } = rulerSteps(k);
      for (let v = 0; gy - v * k > 4; v += minor) {
        const y = gy - v * k, maj = v % major === 0;
        svg.appendChild(el('line', { x1: L, x2: w - 10, y1: y, y2: y, stroke: C('--line-strong') || '#d8cfc4', 'stroke-width': maj ? 1.2 : .6, opacity: maj ? 1 : .6 }));
        if (maj) svg.appendChild(el('text', { x: L - 12, y: y + 4, 'text-anchor': 'end', 'font-size': 13, fill: C('--muted') || '#8a7a6a', 'font-family': font.ui || 'sans-serif' }, fmt(v)));
      }
    }
    const world = el('g', { transform: `translate(${ox} ${gy}) scale(${k})` });
    figs.forEach(f => world.appendChild(figureNode(f, { uid: 's' + comp.id })));
    svg.appendChild(world);
    if (labels) figs.forEach(f => {
      const x = ox + f.cx * k;
      svg.appendChild(el('text', { x, y: gy + 26, 'text-anchor': 'middle', 'font-size': 17, fill: C('--ink-soft') || '#5a4a3a', 'font-family': font.display || 'serif' }, f.c.name || 'Sin nombre'));
      svg.appendChild(el('text', { x, y: gy + 48, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: C('--ink') || '#2a2018', 'font-family': font.ui || 'sans-serif' }, fmt(f.cm)));
    });
    return svg;
  }
  async function toPng(b, comp) {
    const cs = getComputedStyle(document.documentElement);
    const svg = staticSvg(b, comp, { w: 1600, h: 1000, bg: cs.getPropertyValue('--surface').trim() || '#fff', font: { ui: 'Montserrat, Arial, sans-serif', display: 'Georgia, serif' } });
    for (const im of svg.querySelectorAll('image')) {
      const src = im.getAttribute('href');
      if (src.startsWith('data:')) continue;
      try {
        const blob = await Silhouette.blobOf(src);
        im.setAttribute('href', await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }));
      } catch { im.remove(); }
    }
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 1000;
    cv.getContext('2d').drawImage(img, 0, 0);
    return new Promise(r => cv.toBlob(r, 'image/png'));
  }
  const download = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); a.remove(); };
  async function exportPng(b, comp) {
    try { download(await toPng(b, comp), `${comp.name || 'Alturas'}.png`); UI.toast('Comparativa exportada como imagen'); }
    catch (e) { UI.toast('No se pudo exportar: ' + e.message, 'err'); }
  }

  /* ---------- Lista de comparativas ---------- */
  function filtered(b) {
    const s = st(b), q = U.normalize(s.q);
    const nameOf = id => b.characters.find(c => c.id === id)?.name || '';
    const list = data(b).filter(x => (!s.groupId || x.groupId === s.groupId) && (!q || U.normalize([x.name, ...x.items.map(i => nameOf(i.charId))].join(' ')).includes(q)) && (!s.chars.length || s.chars.every(id => x.items.some(i => i.charId === id))));
    const by = { recent: (a, z) => (z.updatedAt || '').localeCompare(a.updatedAt || ''), old: (a, z) => (a.createdAt || '').localeCompare(z.createdAt || ''),
      az: (a, z) => (a.name || '').localeCompare(z.name || ''), za: (a, z) => (z.name || '').localeCompare(a.name || '') };
    return [...list].sort(by[s.sort] || by.recent);
  }
  const open = (b, id) => { UI.sound('page'); App.go({ name: 'heights', bookId: b.id, id }); };

  /** Fila de avatares que cabe en el ancho de la tarjeta: los que entran y, al final, «+N» con el resto. */
  function avatarRow(chars) {
    const box = h('div.hc-avatars');
    const AV = 42, STEP = 34; // diámetro y paso (se solapan 8 px)
    let last = -1;
    const paint = () => {
      const W = box.clientWidth;
      if (!W) return;
      const fit = Math.max(1, Math.floor((W - 8 - AV) / STEP) + 1);
      const show = chars.length > fit ? fit - 1 : chars.length;
      if (show === last) return;
      last = show;
      box.replaceChildren(...chars.slice(0, show).map(c => h('span.avatar', { title: c.name, style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name))),
        ...(chars.length > show ? [h('span.avatar.more', { title: chars.slice(show).map(c => c.name).join(', ') }, '+' + (chars.length - show))] : []));
    };
    const ro = new ResizeObserver(() => { if (!box.isConnected && last >= 0) return ro.disconnect(); paint(); });
    ro.observe(box); box._ro = ro;
    requestAnimationFrame(paint);
    return box;
  }

  function card(b, comp, rerender) {
    const chars = comp.items.map(i => b.characters.find(c => c.id === i.charId)).filter(Boolean);
    const act = (ic, title, fn) => h('button', { title, onclick: e => { e.stopPropagation(); fn(); } }, icon(ic));
    return h('div.hc-card', { onclick: () => open(b, comp.id) },
      h('h3.hc-card-title', comp.name || 'Sin título'),
      h('div.hc-card-count', chars.length === 1 ? '1 personaje' : chars.length + ' personajes'),
      avatarRow(chars),
      h('div.hc-card-prev', chars.length ? (() => { const v = staticSvg(b, comp, { w: 400, h: 300, ruler: false, labels: false }); v.setAttribute('preserveAspectRatio', 'xMidYMax meet'); return v; })() : null),
      h('div.hc-card-acts',
        act('pencil', 'Editar', () => open(b, comp.id)),
        act('copy', 'Duplicar', () => {
          const copy = JSON.parse(JSON.stringify(comp));
          Object.assign(copy, { id: U.uid(), name: (comp.name || 'Comparativa') + ' (copia)', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
          copy.items.forEach(i => { i.id = U.uid(); });
          b.heights.splice(b.heights.indexOf(comp) + 1, 0, copy); Store.commit(b); UI.sound('create'); rerender();
        }),
        act('trash-2', 'Eliminar', async () => {
          if (!(await UI.confirm(`Se eliminará la comparativa “${comp.name || 'Sin título'}”. Las fichas de los personajes no cambian.`, { title: '¿Eliminar comparativa?' }))) return;
          b.heights.splice(b.heights.indexOf(comp), 1); Store.commit(b); UI.sound('delete'); rerender();
        })));
  }

  /** Fila de la vista «A escala»: las figuras a escala, a todo el ancho. */
  function row(b, comp) {
    const n = comp.items.length;
    return h('div.hc-row', { onclick: () => open(b, comp.id) },
      h('div.hc-row-info', h('h3.hc-card-title', comp.name || 'Sin título'), h('div.hc-card-count', n === 1 ? '1 personaje' : n + ' personajes')),
      h('div.hc-row-prev', n ? staticSvg(b, comp, { w: 900, h: 240, labels: false }) : h('span.muted.italic.small', 'Sin personajes')));
  }

  function list(view, b) {
    const s = st(b);
    const content = h('div');
    const rerender = () => {
      content.innerHTML = '';
      const groups = b.heightGroups ||= [];
      if (s.groupId && !groups.some(g => g.id === s.groupId)) s.groupId = null;
      const grp = s.groupId && groups.find(g => g.id === s.groupId);
      const openNew = () => { UI.sound('page'); App.go({ name: 'heights', bookId: b.id, id: 'new', inGroup: grp?.id || null }); };
      const newCard = !s.q && !s.chars.length && h('div.char-new.hc-new', { onclick: openNew }, h('div.plus', icon('plus')), 'Nueva altura');
      // Como en Personajes y Wiki: dentro de un grupo, migas con volver · carpeta · nombre · nº de comparativas
      if (grp) {
        const n = data(b).filter(x => x.groupId === grp.id).length;
        content.appendChild(h('div.group-crumbs',
          h('div.gc-row',
            h('button.gc-back', { title: 'Volver', onclick: () => { s.groupId = null; UI.sound('page'); App.refresh(); } }, icon('arrow-left'), s.view === 'groups' ? 'Volver a los grupos' : 'Volver a todo'),
            h('span.gc-sep'),
            h('span.gc-thumb', { style: grp.image ? { backgroundImage: U.bg(grp.image) } : { backgroundColor: grp.folder, color: grp.accent } }, !grp.image && icon(grp.icon || 'folder')),
            h('h2.gc-name', grp.name || 'Sin nombre'),
            h('span.gc-count', n === 1 ? '1 comparativa' : n + ' comparativas'),
            h('button.btn.sm.ghost', { title: 'Editar grupo', onclick: () => App.go({ name: 'heights', bookId: b.id, group: grp.id, editGroup: true }) }, icon('pencil'))),
          grp.description && h('p.gc-desc', grp.description)));
      }
      const items = filtered(b);
      const q = U.normalize(s.q);
      const groupCell = g => h('div.group-cell',
        Views.characters.folder(b, g, () => { s.groupId = g.id; UI.sound('page'); App.refresh(); }, 'heights'),
        h('button.btn.sm.edit-g', { title: 'Editar grupo', onclick: e => { e.stopPropagation(); App.go({ name: 'heights', bookId: b.id, group: g.id, editGroup: true }); } }, icon('pencil')));
      if (s.view === 'groups' && !grp) {
        content.appendChild(h('div.char-grid.hc-grid',
          h('div.char-new', { onclick: () => App.go({ name: 'heights', bookId: b.id, group: 'new' }) }, h('div.plus', icon('folder-plus')), 'Crear grupo'),
          groups.filter(g => !q || U.normalize(g.name + ' ' + (g.description || '')).includes(q)).map(groupCell)));
      } else if (s.view === 'rows') {
        content.appendChild(h('div.hc-rows', newCard && h('button.hc-row-new', { onclick: openNew }, icon('plus'), 'Nueva altura'), items.map(x => row(b, x))));
      } else {
        const shownGroups = !grp && s.view === 'all' && !s.chars.length ? groups.filter(g => !q || U.normalize(g.name + ' ' + (g.description || '')).includes(q)) : [];
        content.appendChild(h('div.char-grid.hc-grid', newCard, shownGroups.map(groupCell), items.map(x => card(b, x, rerender))));
      }
      if (!items.length && (s.q || s.chars.length) && !(s.view === 'groups' && !grp)) content.appendChild(h('p.muted.italic', { style: { marginTop: '16px' } }, 'Ninguna comparativa coincide.'));
      U.refreshIcons(content);
    };

    const filterBtn = h('button.tool-btn' + (s.chars.length ? '.on' : ''), { title: 'Filtrar por personaje' }, icon('filter'));
    filterBtn.onclick = () => {
      const body = h('div');
      const draw = () => {
        body.innerHTML = '';
        body.append(h('div.row.between', { style: { padding: '4px 10px 8px', gap: '20px' } }, h('span.lbl.accent', 'Con estos personajes'),
          h('button.link-btn', { onclick: () => { s.chars = []; draw(); filterBtn.classList.remove('on'); rerender(); } }, 'Limpiar')),
          h('div.hc-filter', b.characters.length ? b.characters.map(c => h('label.opt', h('input', { type: 'checkbox', checked: s.chars.includes(c.id), onchange: e => {
            e.target.checked ? s.chars.push(c.id) : s.chars.splice(s.chars.indexOf(c.id), 1);
            filterBtn.classList.toggle('on', !!s.chars.length); rerender();
          } }), c.name || 'Sin nombre')) : h('span.small.muted.italic', 'Sin personajes')));
      };
      draw(); UI.popover(filterBtn, body);
    };
    const sortBtn = h('button.tool-btn', { title: 'Ordenar' }, icon('arrow-up-down'));
    sortBtn.onclick = () => UI.menu(sortBtn, [['recent', 'Editadas recientemente'], ['old', 'Más antiguas primero'], ['az', 'Nombre A-Z'], ['za', 'Nombre Z-A']]
      .map(([k, l]) => ({ label: l, sel: s.sort === k, onclick: () => { s.sort = k; rerender(); } })), { title: 'Ordenar por' });
    if (s.view === 'chars') s.view = 'groups'; // la antigua vista «Por personaje» pasa a ser la de grupos
    const viewBtn = (k, ic, title) => h('button.tool-btn' + (s.view === k ? '.on' : ''), { title, onclick: () => { s.view = k; s.groupId = null; App.refresh(); } }, icon(ic));
    const exportJson = l => download(new Blob([JSON.stringify({ type: 'worldforge-heights', heights: l.map(x => ({ ...x, chars: x.items.map(i => b.characters.find(c => c.id === i.charId)?.name || '') })) }, null, 2)], { type: 'application/json' }), `${b.title || 'Proyecto'} - Alturas.json`);
    const dlBtn = h('button.tool-btn', { title: 'Descargar comparativas (JSON)', onclick: () => { const l = filtered(b); if (!l.length) return UI.toast('No hay comparativas que descargar', 'err'); exportJson(l); UI.toast(l.length === 1 ? 'Comparativa descargada' : `${l.length} comparativas descargadas`); } }, icon('download'));
    const upBtn = h('button.tool-btn', { title: 'Cargar comparativas (JSON)', onclick: () => importJson(b, rerender) }, icon('upload'));
    const shareBtn = h('button.icon-btn', { title: 'Exportar como imágenes' }, icon('external-link'));
    shareBtn.onclick = () => UI.menu(shareBtn, [
      { label: 'Exportar las visibles como PNG', icon: 'image-down', onclick: async () => { const l = filtered(b); if (!l.length) return UI.toast('No hay comparativas que exportar', 'err'); for (const x of l) await exportPng(b, x); } },
      { label: 'Descargar como JSON', icon: 'file-json', onclick: () => dlBtn.click() }
    ], { align: 'right', plain: true });

    view.appendChild(h('div.page.chars-page.hc-page',
      UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Alturas' }], title: 'Alturas', help: 'heights', actions: [shareBtn] }),
      h('div.toolbar.chars-toolbar.hc-toolbar',
        h('div.search-in', icon('search'), h('input', { placeholder: 'Buscar…', value: s.q, oninput: U.debounce(e => { s.q = e.target.value; rerender(); }, 150) })),
        filterBtn, sortBtn,
        h('div.tool-group', viewBtn('all', 'layout-grid', 'Ver todo: grupos y comparativas'), viewBtn('rows', 'height-ruler', 'A escala'), viewBtn('groups', 'folder', 'Grupos')),
        upBtn, dlBtn),
      content));
    rerender();
  }

  async function importJson(b, rerender) {
    const [f] = await U.pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const list = d.heights || (Array.isArray(d) ? d : [d]);
      let n = 0;
      for (const x of list) {
        if (!Array.isArray(x.items)) continue;
        const items = x.items.map((i, k) => {
          const c = b.characters.find(y => y.id === i.charId) || b.characters.find(y => x.chars?.[k] && U.normalize(y.name) === U.normalize(x.chars[k]));
          return c && { id: U.uid(), charId: c.id, color: i.color || COLORS[k % COLORS.length], mode: i.mode === 'img' ? 'img' : 'sil' };
        }).filter(Boolean);
        data(b).push({ id: U.uid(), name: x.name || 'Comparativa', spacing: U.clamp(+x.spacing || 0, -100, 100), items, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        n++;
      }
      if (!n) throw new Error('el archivo no contiene comparativas');
      Store.commit(b); UI.toast(n === 1 ? 'Comparativa cargada' : `${n} comparativas cargadas`); rerender();
    } catch (e) { UI.toast('No se pudo cargar: ' + e.message, 'err'); }
  }

  /* ---------- Editor ---------- */
  function editor(view, b, route) {
    const orig = route.id === 'new' ? null : data(b).find(x => x.id === route.id);
    if (route.id !== 'new' && !orig) return App.go({ name: 'heights', bookId: b.id }, { push: false });
    const draft = orig ? JSON.parse(JSON.stringify(orig)) : { id: U.uid(), name: '', spacing: 0, items: [], groupId: route.inGroup || null };
    const heights = {}; // alturas cambiadas (pasan a la ficha al guardar)
    let dirty = false, sel = null;
    const V = { k: 2.6, ox: 0, gy: 0 };
    const charOf = id => b.characters.find(c => c.id === id);

    const saveBtn = h('button.btn.primary.save-btn.hc-save', { onclick: () => save() }, 'Guardar');
    const touch = () => { dirty = true; saveBtn.classList.add('dirty'); saveBtn.classList.remove('saved'); };
    const titleIn = h('input.hc-title', { value: draft.name, placeholder: 'Nueva estatura', maxlength: 80, oninput: e => { draft.name = e.target.value; touch(); } });
    function save() {
      draft.name = draft.name.trim() || 'Comparativa sin título';
      titleIn.value = draft.name;
      draft.updatedAt = new Date().toISOString();
      for (const [id, cm] of Object.entries(heights)) { const c = charOf(id); if (c) setHeight(c, cm); delete heights[id]; }
      const list = data(b);
      const i = list.findIndex(x => x.id === draft.id);
      const copy = JSON.parse(JSON.stringify(draft));
      if (i >= 0) list[i] = copy; else { copy.createdAt = draft.updatedAt; list.unshift(copy); }
      Store.commit(b);
      dirty = false; route.id = draft.id;
      saveBtn.classList.remove('dirty'); saveBtn.classList.add('saved');
      setTimeout(() => saveBtn.classList.remove('saved'), 1400);
      UI.sound('success'); UI.toast('Comparativa guardada');
      drawCast(); draw();
    }
    const confirmLeave = () => new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
      const m = UI.modal({
        title: 'Cambios sin guardar', size: 'sm', cls: 'centered',
        body: h('p', { style: { textAlign: 'center' } }, 'Has hecho cambios en esta comparativa que aún no se han guardado. ¿Qué quieres hacer?'),
        footer: [
          h('button.btn.danger', { onclick: () => { dirty = false; finish(true); } }, icon('trash-2'), 'Descartar'),
          h('button.btn.primary', { onclick: () => { save(); finish(true); } }, icon('save'), 'Guardar')
        ],
        onClose: () => finish(false)
      });
      U.refreshIcons(m.box);
    });
    App.setLeaveGuard(() => dirty ? confirmLeave() : null);
    const close = () => App.go({ name: 'heights', bookId: b.id }, { push: false });

    /* ----- Reparto ----- */
    const castBox = h('div.hc-cast');
    function drawCast() {
      castBox.innerHTML = '';
      const on = new Set(draft.items.map(i => i.charId));
      const free = b.characters.filter(c => !on.has(c.id));
      castBox.append(h('div.hc-cast-head', icon('users'), 'Reparto'),
        h('div.hc-cast-list', free.length ? free.map(c => {
          const cm = heights[c.id] ?? heightOf(c);
          return h('div.hc-cast-item', { title: 'Añadir al tablero', onclick: () => addChar(c) },
            h('span.avatar', { style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name)),
            h('div.grow', { style: { minWidth: 0 } }, h('b', c.name || 'Sin nombre'), h('span', c.role || 'Personaje'), h('span', cm ? fmt(cm) : 'Sin altura')),
            h('span.hc-add', icon('plus')));
        }) : h('p.hc-cast-empty', b.characters.length ? 'Todos los personajes están en el tablero' : 'Aún no hay personajes en este proyecto')),
        h('p.hc-cast-hint', 'Haz clic en un personaje para agregarlo. Después, haz doble clic sobre él para editar sus propiedades.'));
      U.refreshIcons(castBox);
    }
    function addChar(c) {
      const used = new Set(draft.items.map(i => i.color));
      const it = { id: U.uid(), charId: c.id, color: COLORS.find(x => !used.has(x)) || COLORS[draft.items.length % COLORS.length], mode: 'sil' };
      draft.items.push(it); sel = it.id;
      touch(); UI.sound('create'); drawCast(); ensureSil(b, c);
      fit(); draw();
    }

    /* ----- Tablero ----- */
    const stage = h('div.hc-stage');
    const svg = el('svg', { class: 'hc-svg' });
    const ctrl = h('div.hc-ctrl');
    const spacingVal = h('input.hc-spacing-in', { type: 'text', inputmode: 'numeric', title: 'Escribe un valor entre -100 y 100' });
    const setSpacing = v => { draft.spacing = Math.round(U.clamp(v, -100, 100)); spacing.value = draft.spacing; paintSpacing(); touch(); draw(); };
    spacingVal.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { paintSpacing(); e.target.blur(); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setSpacing((draft.spacing || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); } });
    spacingVal.addEventListener('change', () => { const n = parseFloat(String(spacingVal.value).replace(',', '.').replace(/[^0-9.+-]/g, '')); if (Number.isFinite(n)) setSpacing(n); else paintSpacing(); });
    spacingVal.addEventListener('focus', () => spacingVal.select());
    spacingVal.addEventListener('blur', () => setTimeout(paintSpacing));
    const spacing = h('input', { type: 'range', min: -100, max: 100, step: 1, value: draft.spacing || 0 });
    const paintSpacing = () => { if (document.activeElement !== spacingVal) spacingVal.value = (draft.spacing || 0) + '%'; spacing.style.setProperty('--fill', ((+spacing.value + 100) / 2) + '%'); };
    spacing.oninput = () => { draft.spacing = +spacing.value; paintSpacing(); touch(); draw(); };
    paintSpacing();
    const spacingBox = h('div.hc-spacing', h('div.hc-spacing-lbl', h('span', 'Espacio entre personajes'), spacingVal), spacing);
    const empty = h('div.hc-empty', icon('height-ruler'), h('p', 'Agrega personajes desde el reparto para comparar sus alturas.'));
    stage.append(svg, ctrl, empty);
    // El control de espaciado va en su propia franja, encima del tablero
    const board = h('div.hc-board', spacingBox, stage);
    const zoomBox = h('div.conn-zoom.hc-zoom',
      h('button.icon-btn', { title: 'Acercar', onclick: () => zoomAt(1.2) }, icon('plus')),
      h('button.icon-btn', { title: 'Alejar', onclick: () => zoomAt(1 / 1.2) }, icon('minus')),
      h('button.icon-btn', { title: 'Encajar', onclick: () => { fit(); draw(); } }, icon('scan')));

    let figs = [];
    function compute() { figs = layout(figures(b, draft, heights), draft.spacing || 0); return figs; }
    const LEFT = 120; // columna de la regla
    const RIGHT = 30; // margen derecho del rayado
    const PAD = 24;   // aire entre la regla y la primera silueta
    const LANE = 48;  // alto de cada carril de nombres
    // La base (0 cm) queda fija abajo, a la distancia que piden los carriles de nombres: no hay desplazamiento vertical
    const baseFor = lanes => 40 + 50 * Math.max(1, lanes);
    const measure = (() => { const g = document.createElement('canvas').getContext('2d'); return (txt, font) => { g.font = font; return g.measureText(txt).width; }; })();
    function labelW(f) {
      const cs = getComputedStyle(document.documentElement);
      const name = measure(f.c.name || 'Sin nombre', '17px ' + cs.getPropertyValue('--font-display'));
      const hgt = measure(f.known ? fmt(f.cm) : 'Sin altura', '700 14px ' + cs.getPropertyValue('--font-ui'));
      return Math.max(name, hgt) + 14;
    }
    /** Como en la línea de tiempo: los nombres que se tocarían bajan a otro carril. */
    function labelLanes(k) {
      const ends = [], lane = new Map();
      for (const f of [...figs].sort((a, z) => a.cx - z.cx)) {
        const w = labelW(f), x = f.cx * k;
        let i = ends.findIndex(end => end < x - w / 2);
        if (i < 0) { i = ends.length; ends.push(-Infinity); }
        ends[i] = x + w / 2; lane.set(f.it.id, i);
      }
      return { lane, count: ends.length };
    }
    /** Extremos de la fila en pantalla (figuras y nombres), relativos a V.ox. */
    function extents(k) {
      let lo = Infinity, hi = -Infinity;
      for (const f of figs) { const half = Math.max(f.w * k / 2, labelW(f) / 2); lo = Math.min(lo, f.cx * k - half); hi = Math.max(hi, f.cx * k + half); }
      return [lo, hi];
    }
    /** Desplazamiento horizontal limitado: la primera silueta no se separa de la regla y la última no se va del todo. */
    function clampX() {
      if (!figs.length) return;
      const W = stage.clientWidth || 900;
      const [lo, hi] = extents(V.k);
      const maxOx = LEFT + PAD - lo, minOx = W - RIGHT - PAD - hi;
      V.ox = minOx > maxOx ? maxOx : U.clamp(V.ox, minOx, maxOx);
    }
    function fit() {
      V.manual = false;
      const W = stage.clientWidth || 900, H = stage.clientHeight || 600;
      compute();
      const top = Math.max(250, ...figs.map(f => f.cm * 1.25));
      const minX = figs.length ? Math.min(...figs.map(f => f.cx - f.w / 2)) : 0, maxX = figs.length ? Math.max(...figs.map(f => f.cx + f.w / 2)) : 0;
      // La escala depende de cuántos carriles de nombres hagan falta, y estos de la escala: dos pasadas bastan
      const avail = W - LEFT - RIGHT - 2 * PAD;
      let base = baseFor(1);
      for (let i = 0; i < 2; i++) {
        V.k = Math.min((H - base - 40) / top, avail / Math.max(1, maxX - minX));
        // Los nombres no escalan: si con ellos la fila no cabe, se reduce hasta que quepa entera
        for (let j = 0; j < 6 && figs.length; j++) { const [lo, hi] = extents(V.k); if (hi - lo <= avail + 0.5) break; V.k *= avail / (hi - lo) * 0.995; }
        base = baseFor(figs.length ? labelLanes(V.k).count : 1);
      }
      V.gy = H - base;
      V.fitK = V.k;
      // Alineadas a la izquierda, junto a la regla
      V.ox = Infinity; clampX(); // la primera silueta, completa, junto a la regla
      if (!figs.length) V.ox = LEFT + PAD;
    }
    // El zoom crece desde la base: la línea de 0 cm no se mueve
    function zoomAt(f, sx) {
      const W = stage.clientWidth;
      sx ??= (LEFT + W - RIGHT) / 2;
      const k2 = U.clamp(V.k * f, Math.max(0.02, (V.fitK || 0) * 0.35), 60);
      V.ox = sx - (sx - V.ox) * (k2 / V.k);
      V.k = k2; V.manual = true; draw();
    }

    function draw() {
      if (!stage.isConnected) return;
      const W = stage.clientWidth || 900, H = stage.clientHeight || 600;
      compute();
      const lanes = labelLanes(V.k);
      V.gy = H - baseFor(lanes.count); clampX();
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.innerHTML = '';
      empty.style.display = draft.items.length ? 'none' : '';
      spacingBox.classList.toggle('off', draft.items.length < 2);
      // Regla: líneas en pantalla y medidas a la izquierda
      const { minor, major } = rulerSteps(V.k);
      const grid = el('g');
      for (let v = 0; V.gy - v * V.k > -2; v += minor) {
        const y = V.gy - v * V.k;
        if (y > H + 2) continue;
        const maj = v % major === 0;
        grid.appendChild(el('line', { class: 'hc-line' + (v === 0 ? ' base' : maj ? ' major' : ''), x1: LEFT, x2: W - RIGHT, y1: y, y2: y }));
        if (maj) grid.appendChild(el('text', { x: LEFT - 16, y: y + 5, 'text-anchor': 'end', class: 'hc-tick' }, fmt(v)));
      }
      svg.appendChild(grid);
      // Figuras y nombres solo dentro del rayado: no pisan las medidas ni salen del tablero
      const clipId = 'hc-board-clip';
      svg.appendChild(el('defs', {}, el('clipPath', { id: clipId }, el('rect', { x: LEFT, y: 0, width: Math.max(0, W - RIGHT - LEFT), height: H }))));
      const inside = el('g', { 'clip-path': `url(#${clipId})` });
      svg.appendChild(inside);
      const world = el('g', { transform: `translate(${V.ox} ${V.gy}) scale(${V.k})` });
      // La seleccionada pasa al frente
      for (const f of [...figs.filter(x => x.it.id !== sel), ...figs.filter(x => x.it.id === sel)]) {
        const node = el('g', { class: 'hc-fig' + (f.it.id === sel ? ' sel' : ''), 'data-id': f.it.id });
        node.appendChild(figureNode(f, { selected: f.it.id === sel, pending: busy.has(f.c.id) }));
        world.appendChild(node);
        bindFig(node, f);
      }
      inside.appendChild(world);
      // Nombre y altura bajo la base; si se tocarían, bajan a otro carril con una guía hasta su figura
      for (const f of figs) {
        const x = V.ox + f.cx * V.k, dy = (lanes.lane.get(f.it.id) || 0) * LANE;
        if (dy) inside.appendChild(el('line', { class: 'hc-leader', x1: x, x2: x, y1: V.gy + 6, y2: V.gy + 14 + dy }));
        inside.appendChild(el('text', { x, y: V.gy + 34 + dy, 'text-anchor': 'middle', class: 'hc-name' }, f.c.name || 'Sin nombre'));
        inside.appendChild(el('text', { x, y: V.gy + 56 + dy, 'text-anchor': 'middle', class: 'hc-h' + (f.known ? '' : ' unknown') }, f.known ? fmt(f.cm) : 'Sin altura'));
        if (busy.has(f.c.id)) inside.appendChild(el('text', { x, y: V.gy - f.cm * V.k / 2, 'text-anchor': 'middle', class: 'hc-busy' }, 'Vectorizando…'));
      }
      drawCtrl();
    }

    /* ----- Control sobre la figura seleccionada: mover, altura y escalar ----- */
    function drawCtrl() {
      const f = figs.find(x => x.it.id === sel);
      ctrl.innerHTML = '';
      const fx = f && V.ox + f.cx * V.k;
      const visible = f && fx > LEFT + 20 && fx < (stage.clientWidth || 900) - RIGHT - 20;
      ctrl.style.display = visible ? '' : 'none';
      if (!visible) return;
      const i = figs.indexOf(f);
      const inp = h('input', { value: fmt(f.cm), title: 'Altura', onkeydown: e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = fmt(f.cm); e.target.blur(); } },
        onchange: e => { const cm = Silhouette.parseHeight(e.target.value); if (!cm) { UI.toast('Escribe una altura válida, por ejemplo 180 cm o 1,80 m', 'err'); e.target.value = fmt(f.cm); return; } heights[f.c.id] = cm; touch(); draw(); drawCast(); } });
      const move = d => { const j = i + d; if (j < 0 || j >= draft.items.length) return; const it = draft.items.splice(i, 1)[0]; draft.items.splice(j, 0, it); touch(); UI.sound('click'); draw(); };
      const grip = h('button.hc-grip', { title: 'Arrastra hacia arriba o abajo para escalar' }, icon('move-vertical'));
      ctrl.append(
        h('button.hc-arrow', { title: 'Mover a la izquierda', disabled: i === 0, onclick: () => move(-1) }, icon('arrow-left')),
        inp,
        h('button.hc-arrow', { title: 'Mover a la derecha', disabled: i === figs.length - 1, onclick: () => move(1) }, icon('arrow-right')),
        grip);
      const top = V.gy - f.cm * V.k;
      ctrl.style.left = (V.ox + f.cx * V.k) + 'px';
      ctrl.style.top = Math.max(8, top - 62) + "px";
      U.refreshIcons(ctrl);
      // Escala con origen en la base: la figura nunca se separa de 0 cm
      grip.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const y0 = e.clientY, cm0 = f.cm;
        const mv = ev => { heights[f.c.id] = Math.max(5, Math.round(cm0 + (y0 - ev.clientY) / V.k)); touch(); draw(); };
        const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); drawCast(); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      });
    }

    /* ----- Figuras: seleccionar, arrastrar y doble clic ----- */
    let lastTap = { id: null, t: 0 };
    function bindFig(node, f) {
      node.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const now = Date.now();
        if (lastTap.id === f.it.id && now - lastTap.t < 380) {
          lastTap = { id: null, t: 0 };
          if (e.pointerType !== 'mouse') e.preventDefault(); // sin eventos de ratón de compatibilidad tras el toque
          return openFig(f);
        }
        lastTap = { id: f.it.id, t: now };
        if (sel !== f.it.id) { sel = f.it.id; draw(); }
        const sx = e.clientX; let moved = false;
        const g = svg.querySelector(`.hc-fig[data-id="${f.it.id}"]`);
        const mv = ev => {
          const dx = ev.clientX - sx;
          if (!moved && Math.abs(dx) < 5) return;
          moved = true; lastTap = { id: null, t: 0 };
          g?.setAttribute('transform', `translate(${dx / V.k} 0)`); g?.classList.add('dragging');
          ctrl.style.marginLeft = dx + 'px';
        };
        const up = ev => {
          window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
          ctrl.style.marginLeft = '';
          if (!moved) return;
          // Como en la estantería: al soltar ocupa el hueco más cercano
          const cur = figs.find(o => o.it.id === f.it.id) || f;
          const cx = cur.cx + (ev.clientX - sx) / V.k;
          const others = figs.filter(o => o.it.id !== f.it.id);
          let idx = others.findIndex(o => cx < o.cx);
          if (idx < 0) idx = others.length;
          const items = others.map(o => o.it); items.splice(idx, 0, f.it);
          draft.items = items; touch(); draw();
        };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      });
    }
    // Fondo: deseleccionar y desplazar la vista; rueda o pellizco para el zoom
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      if (sel) { sel = null; draw(); }
      const sx = e.clientX, ox = V.ox;
      stage.classList.add('panning');
      const mv = ev => { V.ox = ox + ev.clientX - sx; V.manual = true; draw(); };
      const up = () => { stage.classList.remove('panning'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      // Desplazamiento lateral (trackpad o Mayús + rueda); la rueda normal acerca o aleja
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      if (Math.abs(dx) > Math.abs(e.deltaY) || e.shiftKey) { V.ox -= dx; V.manual = true; draw(); return; }
      const r = stage.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left);
    }, { passive: false });

    /* ----- Modal del personaje ----- */
    function openFig(f) {
      const { it, c } = f;
      const loc = { mode: it.mode || 'sil', color: it.color };
      const hasImg = !!srcOf(c);
      const hIn = h('input.input', { value: f.known ? fmt(f.cm) : '', placeholder: 'Ej. 180 cm o 1,80 m' });
      const area = h('div.hc-m-area');
      const drawArea = () => {
        area.innerHTML = '';
        if (loc.mode === 'img') {
          area.appendChild(hasImg ? h('div.hc-m-img', h('img', { src: srcOf(c), alt: '' }))
            : h('p.muted.small.italic', { style: { textAlign: 'center' } }, 'Este personaje no tiene imagen. Añádela en su ficha para usarla aquí.'));
          if (hasImg) {
            const again = h('button.link-btn', 'Volver a vectorizar');
            again.onclick = () => retraceMenu(again, c);
            area.appendChild(h('div.hc-m-retrace', h('span', 'La silueta recorta la imagen y elimina el fondo.'), again));
          }
        } else area.append(h('div.hc-m-lbl', 'Color de la silueta'), Views.plots.colorRow(COLORS, 'heightColors', () => loc.color, v => { loc.color = v; }));
        U.refreshIcons(area);
      };
      const modeSeg = UI.seg([{ value: 'sil', label: 'Silueta', icon: 'user-round' }, { value: 'img', label: 'Imagen', icon: 'user-round' }], loc.mode, v => { loc.mode = v; drawArea(); }, 'hc-m-seg');
      drawArea();
      const m = UI.modal({
        head: false, cls: 'hc-modal',
        body: h('div',
          h('button.hc-m-x', { title: 'Cerrar', onclick: () => m.close() }, icon('x')),
          h('h2.hc-m-name', c.name || 'Sin nombre'),
          h('div.hc-m-role', c.role || 'Personaje'),
          h('div.hc-m-row', h('label', 'Altura'), hIn),
          modeSeg, area),
        footer: [
          h('button.hc-m-del.left', { onclick: () => { draft.items.splice(draft.items.indexOf(it), 1); if (sel === it.id) sel = null; touch(); m.close(); drawCast(); draw(); } }, icon('trash-2'), 'Eliminar del tablero'),
          h('button.hc-m-cancel', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn.primary.hc-m-save', { onclick: () => {
            const raw = hIn.value.trim();
            if (raw) { const cm = Silhouette.parseHeight(raw); if (!cm) return UI.toast('Escribe una altura válida, por ejemplo 180 cm o 1,80 m', 'err'); if (cm !== f.cm || !f.known) heights[c.id] = cm; }
            if (loc.mode === 'img' && !hasImg) return UI.toast('Este personaje no tiene imagen', 'err');
            it.mode = loc.mode; it.color = loc.color;
            touch(); m.close(); drawCast(); draw();
            if (it.mode === 'img') ensureSil(b, c);
          } }, 'Guardar')]
      });
      U.refreshIcons(m.box);
    }
    function retraceMenu(anchor, c) {
      UI.menu(anchor, [
        { label: 'Con el detector', icon: 'scan-face', onclick: () => ensureSil(b, c, 'ai') },
        { label: 'Por color de fondo (fondos lisos)', icon: 'paint-bucket', onclick: () => ensureSil(b, c, 'color') }
      ], { title: 'Volver a vectorizar' });
    }
    // Clic derecho sobre una figura: más opciones
    svg.addEventListener('contextmenu', e => {
      const id = e.target.closest?.('.hc-fig')?.getAttribute('data-id');
      const it = id && draft.items.find(i => i.id === id);
      if (!it) return;
      e.preventDefault();
      sel = it.id; draw();
      const c = charOf(it.charId);
      UI.menu(ctrl, [
        { label: 'Propiedades…', icon: 'sliders-horizontal', onclick: () => openFig(figs.find(f => f.it === it)) },
        srcOf(c) && { label: 'Volver a vectorizar (detector)', icon: 'scan-face', onclick: () => ensureSil(b, c, 'ai') },
        srcOf(c) && { label: 'Vectorizar por color de fondo', icon: 'paint-bucket', onclick: () => ensureSil(b, c, 'color') },
        { label: 'Eliminar del tablero', icon: 'trash-2', onclick: () => { draft.items.splice(draft.items.indexOf(it), 1); sel = null; touch(); drawCast(); draw(); } }
      ].filter(Boolean), { title: c?.name || 'Personaje' });
    });

    /* ----- Montaje ----- */
    const S = (state['ed' + b.id] ||= { collapsed: window.innerWidth < 900 });
    const layoutEl = h('div.hc-layout' + (S.collapsed ? '.collapsed' : ''), castBox, board);
    const collapse = h('button.hc-collapse', { title: 'Mostrar u ocultar el reparto', onclick: () => {
      S.collapsed = !S.collapsed; layoutEl.parentElement.classList.toggle('collapsed', S.collapsed); layoutEl.classList.toggle('collapsed', S.collapsed); UI.sound('click');
      setTimeout(() => { fit(); draw(); }, 360);
    } }, icon('chevron-left'));
    view.classList.add('flush');
    view.appendChild(h('div.hc-editor',
      h('div.hc-top', titleIn,
        h('div.hc-top-acts',
          h('button.sq-btn', { title: 'Descargar como imagen PNG', onclick: () => draft.items.length ? exportPng(b, draft) : UI.toast('Agrega personajes primero', 'err') }, icon('download')),
          saveBtn,
          h('button.close-x', { title: 'Cerrar', onclick: close }, icon('x')))),
      h('div.hc-body' + (S.collapsed ? '.collapsed' : ''), layoutEl, collapse, zoomBox)));
    if (!orig) setTimeout(() => titleIn.focus(), 60);

    drawCast();
    const redraw = () => { if (!stage.isConnected) { listeners.delete(redraw); return; } drawCast(); if (!V.manual) fit(); draw(); };
    listeners.add(redraw);
    requestAnimationFrame(() => {
      fit(); draw();
      for (const it of draft.items) { const c = charOf(it.charId); if (c) ensureSil(b, c); }
    });
    let lastW = 0, lastH = 0;
    const ro = new ResizeObserver(() => {
      if (!stage.isConnected) return ro.disconnect();
      const W = stage.clientWidth, H = stage.clientHeight;
      lastW = W; lastH = H; draw();
    });
    ro.observe(stage);
  }

  /** Selector de comparativas (miembros de un grupo). */
  function pickComparisons(b, selected, onDone) {
    const sel = new Set(selected);
    const listBox = h('div.stack', { style: { gap: '4px', minHeight: '240px' } });
    const q = h('input', { placeholder: 'Buscar…', style: { width: '100%', marginBottom: '10px' } });
    const draw = () => {
      listBox.innerHTML = '';
      const nq = U.normalize(q.value);
      const items = data(b).filter(x => U.normalize(x.name || '').includes(nq));
      if (!items.length) listBox.appendChild(h('p.muted.small.italic', { style: { textAlign: 'center', padding: '40px 0' } }, 'No se ha encontrado nada'));
      for (const x of items) {
        const n = x.items.length;
        listBox.appendChild(h('div.search-item' + (sel.has(x.id) ? '.sel' : ''), { onclick: () => { sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id); draw(); } },
          h('span.ic', icon('height-ruler')), h('div.grow', h('div.ttl', x.name || 'Sin título'), h('div.meta', n === 1 ? '1 personaje' : n + ' personajes')), sel.has(x.id) && icon('check')));
      }
      U.refreshIcons(listBox);
    };
    q.addEventListener('input', draw);
    draw();
    const m = UI.modal({ title: 'Comparativas', body: h('div', q, listBox), footer: [h('button.btn.primary', { onclick: () => { onDone([...sel]); m.close(); } }, 'Listo')] });
  }
  const showGroups = b => { const s = st(b); s.view = 'groups'; s.groupId = null; };

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    data(b);
    if (route.group === 'new' || route.editGroup) return Views.characters.groupEditor(view, b, route.group, { heights: true });
    if (route.id) return editor(view, b, route);
    list(view, b);
  }

  return { render, heightOf, imagesOf, pickComparisons, showGroups };
})();
