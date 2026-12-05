/* CONEXIONES: gráficos de relaciones entre personajes (libre o árbol genealógico) */
'use strict';
(window.Views ||= {}).connections = (() => {
  const { h, icon } = U;
  const NS = 'http://www.w3.org/2000/svg';
  const REL_TYPES = [
    { key: 'amigo', label: 'Amigo', color: '#10b981', bg: '#e8faf3', icon: 'users' },
    { key: 'enemigo', label: 'Enemigo', color: '#ef4444', bg: '#fdecec', icon: 'swords' },
    { key: 'amante', label: 'Amante', color: '#ec4899', bg: '#fdebf4', icon: 'heart' },
    { key: 'familia', label: 'Familia', color: '#3b82f6', bg: '#eaf1fe', icon: 'house' },
    { key: 'rival', label: 'Rival', color: '#f59e0b', bg: '#fef5e4', icon: 'flame' },
    { key: 'mentor', label: 'Mentor', color: '#8b5cf6', bg: '#f2edfe', icon: 'scroll' },
    { key: 'estudiante', label: 'Estudiante', color: '#6366f1', bg: '#ecedfd', icon: 'book-open' },
    { key: 'aliado', label: 'Aliado', color: '#06b6d4', bg: '#e6f9fc', icon: 'shield' }
  ];
  const LEGACY = { amigo: 'amigo', aliado: 'aliado', familia: 'familia', enemigo: 'enemigo', mentor: 'mentor', alumno: 'estudiante', amante: 'amante', rival: 'rival' };
  /** Tipos de relación personalizados (guardados para todos los libros). */
  const customTypes = () => (Store.data.customRelTypes ||= []);
  const softBg = color => `color-mix(in srgb, ${color} 12%, #fff)`;
  const typeOf = r => {
    const k = LEGACY[U.normalize(r.type || '')] || r.type;
    const base = REL_TYPES.find(t => t.key === k);
    if (base) return base;
    const ct = customTypes().find(t => t.key === r.type);
    if (ct) return { ...ct, bg: softBg(ct.color) };
    return { key: 'custom', label: r.label || r.type || 'Relación', color: r.color || '#a0472f', icon: r.icon || 'link', bg: softBg(r.color || '#a0472f') };
  };
  /** Relaciones entre dos personajes (estén guardadas en uno u otro). */
  const pairRels = (a, z) => [
    ...(a.relations || []).filter(r => r.targetId === z.id).map(r => ({ owner: a, r })),
    ...(z.relations || []).filter(r => r.targetId === a.id).map(r => ({ owner: z, r }))
  ];
  const view = {}; // transformaciones por gráfico
  const ui = {};   // estado de interacción por libro

  /* ---------- Modal "Definir relación" ----------
     edit = { owner, r } para editar una relación concreta; sin edit se crea una nueva. */
  function defineRelation(b, from, to, done, edit = null) {
    if (edit && edit.owner === to) [from, to] = [to, from];
    let directional = edit ? !!edit.r.directional : false;
    const current = edit && typeOf(edit.r);
    const apply = props => {
      if (edit) edit.owner.relations = (edit.owner.relations || []).filter(r => r !== edit.r);
      from.relations ||= [];
      from.relations.push({ id: edit?.r.id || U.uid(), targetId: to.id, ...props, directional });
      Store.commit(b); UI.sound('success'); m.close(); done && done();
    };
    const dirSeg = UI.seg([{ value: false, label: 'Mutua', icon: 'users' }, { value: true, label: 'Direccional', icon: 'link' }], directional, v => { directional = v; subEl.textContent = sub(); });
    dirSeg.style.width = '100%'; dirSeg.style.display = 'grid'; dirSeg.style.gridTemplateColumns = '1fr 1fr';
    const sub = () => `${from.name || '?'} ${directional ? '→' : '↔'} ${to.name || '?'}`;
    const typeBtn = t => h('div.rel-type' + (current && current.key === t.key ? '.sel' : ''), { style: { background: t.bg || softBg(t.color), color: t.color }, onclick: () => apply({ type: t.key }) }, h('span.ri', icon(t.icon)), h('span.rt-name', t.label));

    // Personalizadas: lista con editar / eliminar y formulario para crear o actualizar
    const customBox = h('div');
    let editing = null, cColor = '#a0472f', cIcon = 'link';
    const nameIn = h('input', { placeholder: 'Nueva relación personalizada…', style: { flex: 1, minWidth: 0 } });
    const colorBtn = h('label.swatch.rel-color', { title: 'Color' }, h('input', { type: 'color', value: cColor, oninput: e => { cColor = e.target.value; colorBtn.style.background = cColor; } }));
    colorBtn.style.background = cColor;
    const iconBtn = h('button.tool-btn', { title: 'Icono' }, icon(cIcon));
    const setIcon = ic => { cIcon = ic || 'link'; iconBtn.innerHTML = ''; iconBtn.appendChild(icon(cIcon)); U.refreshIcons(iconBtn); };
    iconBtn.onclick = () => UI.popover(iconBtn, UI.iconPicker(cIcon, ic => { setIcon(ic); UI.closePopover(); }, { none: false, cols: 6 }));
    const submit = h('button.btn.primary.sm', 'Crear');
    const cancel = h('button.btn.ghost.sm', { style: { display: 'none' } }, 'Cancelar');
    const resetForm = () => { editing = null; nameIn.value = ''; submit.textContent = 'Crear'; cancel.style.display = 'none'; };
    const drawCustom = () => {
      customBox.innerHTML = '';
      const list = customTypes();
      if (list.length) customBox.append(h('div.lbl.accent', { style: { margin: '4px 0 8px' } }, 'Mis relaciones'),
        h('div.rel-types', list.map(t => {
          const el = typeBtn({ ...t, bg: softBg(t.color) });
          el.classList.add('custom');
          el.appendChild(h('span.rt-acts',
            h('button', { title: 'Editar', onclick: e => { e.stopPropagation(); editing = t; nameIn.value = t.label; cColor = t.color; colorBtn.style.background = t.color; colorBtn.querySelector('input').value = t.color; setIcon(t.icon); submit.textContent = 'Guardar'; cancel.style.display = ''; nameIn.focus(); } }, icon('pencil')),
            h('button', { title: 'Eliminar', onclick: async e => {
              e.stopPropagation();
              if (!(await UI.confirm(`Se eliminará el tipo “${t.label}”. Las relaciones que lo usan se conservan con el mismo nombre y color.`, { title: '¿Eliminar relación personalizada?' }))) return;
              for (const bk of Store.data.books) for (const ch of bk.characters) for (const r of ch.relations || []) if (r.type === t.key) Object.assign(r, { type: 'custom', label: t.label, color: t.color, icon: t.icon });
              Store.data.customRelTypes = customTypes().filter(x => x !== t);
              if (editing === t) resetForm();
              Store.commit(); drawCustom(); done && done();
            } }, icon('trash-2'))));
          return el;
        })));
      U.refreshIcons(customBox);
    };
    submit.onclick = () => {
      const v = nameIn.value.trim();
      if (!v) { nameIn.focus(); return; }
      if (editing) { Object.assign(editing, { label: v, color: cColor, icon: cIcon }); Store.commit(); resetForm(); drawCustom(); done && done(); return; }
      const t = { key: 'c_' + U.uid(), label: v, color: cColor, icon: cIcon };
      customTypes().push(t);
      apply({ type: t.key });
    };
    cancel.onclick = resetForm;
    nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') submit.click(); });
    drawCustom();
    const m = UI.modal({
      title: edit ? 'Editar Relación' : 'Definir Relación', sub: sub(), size: 'sm', cls: 'centered.rel-modal',
      body: h('div.stack',
        h('p.italic.muted', { style: { textAlign: 'center', marginTop: '-10px' } }, 'Elige cómo se vinculan estas almas…'),
        h('div', h('div.lbl.accent', { style: { marginBottom: '8px' } }, 'Direccionalidad'), dirSeg),
        h('div.rel-types', REL_TYPES.map(typeBtn)),
        customBox,
        h('div.panel.pad.rel-custom-form', nameIn, colorBtn, iconBtn, cancel, submit),
        edit && h('button.btn.ghost.danger.sm', { onclick: () => {
          edit.owner.relations = (edit.owner.relations || []).filter(r => r !== edit.r);
          Store.commit(b); UI.sound('delete'); m.close(); done && done();
        } }, icon('trash-2'), 'Eliminar esta relación')),
      footer: [h('button.btn.ghost.plain', { style: { margin: '0 auto', fontStyle: 'italic' }, onclick: () => m.close() }, 'Cancelar')]
    });
    const subEl = m.box.querySelector('.modal-head .sub');
    U.refreshIcons(m.box);
  }

  /* ---------- Disposición automática ---------- */
  function autoLayout(b, g) {
    const ids = g.nodes.map(n => n.charId);
    const pos = {};
    if (g.type === 'tree') {
      // Generaciones a partir de relaciones familiares direccionales (padre → hijo)
      const parents = {}; ids.forEach(id => parents[id] = []);
      for (const id of ids) {
        const c = b.characters.find(x => x.id === id);
        for (const r of c?.relations || []) if (typeOf(r).key === 'familia' && r.directional && ids.includes(r.targetId)) parents[r.targetId].push(id);
      }
      const level = {};
      const depth = (id, seen = new Set()) => { if (level[id] !== undefined) return level[id]; if (seen.has(id)) return 0; seen.add(id); return level[id] = parents[id].length ? 1 + Math.max(...parents[id].map(p => depth(p, seen))) : 0; };
      ids.forEach(id => depth(id));
      const rows = {};
      ids.forEach(id => (rows[level[id]] ||= []).push(id));
      Object.entries(rows).forEach(([lv, list]) => list.forEach((id, i) => { pos[id] = { x: 160 + i * 190 - (list.length - 1) * 95 + 400, y: 100 + Number(lv) * 170 }; }));
    } else {
      const cols = Math.ceil(Math.sqrt(ids.length * 1.6)) || 1;
      ids.forEach((id, i) => { pos[id] = { x: 120 + (i % cols) * 210 + (Math.floor(i / cols) % 2) * 60, y: 100 + Math.floor(i / cols) * 170 }; });
    }
    g.nodes.forEach(n => { if (pos[n.charId]) Object.assign(n, pos[n.charId]); });
  }

  /** Dibuja un icono de lucide como SVG anidado (para las etiquetas del gráfico). */
  function svgIcon(name, color, x, y, size) {
    const pascal = String(name || 'link').split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('');
    const lib = window.lucide || {};
    const node = (lib.icons || lib)[pascal] || (lib.icons || lib).Link;
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ x, y, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
    const kids = Array.isArray(node?.[0]) ? node : (node?.[2] || []);
    for (const [tag, attrs] of kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); svg.appendChild(e); }
    return svg;
  }

  /* ---------- Exportar PNG ---------- */
  async function exportPng(svg, name) {
    const clone = svg.cloneNode(true);
    const world = clone.querySelector('.world');
    world.setAttribute('transform', '');
    // Incrusta imágenes como data URL para poder dibujarlas en un canvas
    for (const im of clone.querySelectorAll('image')) {
      try {
        const blob = await (await fetch(im.getAttribute('href'))).blob();
        const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        im.setAttribute('href', url);
      } catch { im.remove(); }
    }
    const bb = svg.querySelector('.world').getBBox();
    const pad = 40, W = Math.ceil(bb.width + pad * 2), H = Math.ceil(bb.height + pad * 2);
    clone.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad} ${W} ${H}`);
    clone.setAttribute('width', W * 2); clone.setAttribute('height', H * 2);
    const cs = getComputedStyle(document.documentElement);
    const resolve = s => s.replace(/var\((--[\w-]+)\)/g, (_, v) => cs.getPropertyValue(v).trim() || '#888');
    clone.querySelectorAll('*').forEach(el => { for (const a of ['fill', 'stroke']) { const v = el.getAttribute(a); if (v && v.includes('var(')) el.setAttribute(a, resolve(v)); } });
    clone.insertBefore(Object.assign(document.createElementNS(NS, 'rect'), {}), clone.firstChild);
    const bg = clone.firstChild; bg.setAttribute('x', bb.x - pad); bg.setAttribute('y', bb.y - pad); bg.setAttribute('width', W); bg.setAttribute('height', H); bg.setAttribute('fill', cs.getPropertyValue('--surface').trim() || '#fff');
    const style = document.createElementNS(NS, 'style');
    style.textContent = `text{font-family:Georgia,serif}`;
    clone.insertBefore(style, clone.firstChild);
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = W * 2; canvas.height = H * 2;
    canvas.getContext('2d').drawImage(img, 0, 0);
    canvas.toBlob(blob => {
      const a = h('a', { href: URL.createObjectURL(blob), download: `${name}.png` });
      document.body.appendChild(a); a.click(); a.remove();
      UI.toast('Imagen del gráfico exportada');
    }, 'image/png');
  }

  /* ---------- Árbol genealógico: tipos de parentesco ---------- */
  const KIN = {
    up: [
      { key: 'padre', label: 'Padre', color: '#2563eb', icon: 'user-round' },
      { key: 'madre', label: 'Madre', color: '#db2777', icon: 'user-round' },
      { key: 'padrastro', label: 'Padrastro', color: '#475569', icon: 'user-round' },
      { key: 'madrastra', label: 'Madrastra', color: '#9333ea', icon: 'user-round' },
      { key: 'abuelo', label: 'Abuelo/a', color: '#b45309', icon: 'crown' },
      { key: 'tutor', label: 'Tutor/a', color: '#0d9488', icon: 'shield' }
    ],
    side: [
      { key: 'conyuge', label: 'Cónyuge', color: '#e11d48', icon: 'heart-handshake' },
      { key: 'pareja', label: 'Pareja', color: '#ea580c', icon: 'heart' },
      { key: 'prometido', label: 'Prometido/a', color: '#6366f1', icon: 'gem' },
      { key: 'exconyuge', label: 'Ex-cónyuge', color: '#6b7280', icon: 'heart-crack' },
      { key: 'hermano', label: 'Hermano/a', color: '#16a34a', icon: 'users' },
      { key: 'mediohermano', label: 'Medio hermano/a', color: '#0d9488', icon: 'users' },
      { key: 'hermanastro', label: 'Hermanastro/a', color: '#c026d3', icon: 'users' },
      { key: 'gemelo', label: 'Gemelo/a', color: '#d97706', icon: 'users' }
    ],
    down: [
      { key: 'hijo', label: 'Hijo/a', color: '#16a34a', icon: 'baby' },
      { key: 'hijastro', label: 'Hijastro/a', color: '#475569', icon: 'baby' },
      { key: 'adoptivo', label: 'Hijo/a adoptivo/a', color: '#7c3aed', icon: 'hand-heart' },
      { key: 'nieto', label: 'Nieto/a', color: '#b45309', icon: 'baby' }
    ]
  };
  const ALL_KIN = [...KIN.up, ...KIN.side, ...KIN.down];
  /** Parentescos personalizados (guardados para todos los libros). */
  const customKin = () => (Store.data.customKinTypes ||= []);
  const kinOf = r => ALL_KIN.find(k => k.key === r.kinKey) || customKin().find(k => k.key === r.kinKey) || { key: 'otro', label: r.kin || 'Familia', color: r.kinColor || '#3b82f6', icon: r.kinIcon || 'house' };
  const isFamilyRel = r => !!r.kin || typeOf(r).key === 'familia';

  /** Familias de la wiki (categoría Familias) y sus miembros. */
  function families(b) {
    const cat = b.wikiCategories.find(x => x.key === 'families');
    if (!cat) return [];
    return b.wiki.filter(w => w.categoryId === cat.id).map(w => {
      const members = b.characters.filter(c => (w.links || []).some(l => l.id === c.id) || (w.body || '').includes(`data-id="${c.id}"`) || (w.sections || []).some(sc => (sc.content || '').includes(`data-id="${c.id}"`)));
      return { id: w.id, name: w.title || 'Sin título', members };
    });
  }

  /**
   * Modal "Añadir relación" del árbol: 1) tipo de parentesco, 2) personaje.
   * opts: { dir: 'up'|'side'|'down', source, target? (si se arrastró a otra tarjeta), edit? {owner, r}, onDone(char, kin) }
   */
  function kinModal(b, g, opts) {
    const box = h('div');
    let m;
    // Al editar se muestran los mismos tipos con los que se creó la relación (arriba, lados o abajo)
    const dir = opts.edit ? (opts.edit.r.kinDir || (KIN.up.some(k => k.key === opts.edit.r.kinKey) ? 'up' : KIN.down.some(k => k.key === opts.edit.r.kinKey) ? 'down' : 'side')) : (opts.dir || 'side');
    const kinList = KIN[dir];
    const currentKey = opts.edit?.r.kinKey;
    const step1 = () => {
      box.innerHTML = '';
      const choose = kin => {
        if (opts.edit || opts.target) { m.close(); opts.onDone(opts.target || null, { ...kin, dir }); return; }
        step2({ ...kin, dir });
      };
      const typeBtn = k => h('div.rel-type' + (k.key === currentKey ? '.sel' : ''), { style: { background: softBg(k.color), color: k.color, borderColor: `color-mix(in srgb, ${k.color} 22%, transparent)` }, onclick: () => choose(k) }, h('span.ri', icon(k.icon)), h('span.rt-name', k.label));
      // Personalizados: lista con editar / eliminar y formulario de creación (como en Conexiones)
      const customBox = h('div');
      let editing = null, cColor = '#a0472f', cIcon = 'link';
      const nameIn = h('input', { placeholder: 'Nuevo parentesco personalizado…', style: { flex: 1, minWidth: 0 } });
      const colorBtn = h('label.swatch.rel-color', { title: 'Color' }, h('input', { type: 'color', value: cColor, oninput: e => { cColor = e.target.value; colorBtn.style.background = cColor; } }));
      colorBtn.style.background = cColor;
      const iconBtn = h('button.tool-btn', { title: 'Icono' }, icon(cIcon));
      const setIcon = ic => { cIcon = ic || 'link'; iconBtn.innerHTML = ''; iconBtn.appendChild(icon(cIcon)); U.refreshIcons(iconBtn); };
      iconBtn.onclick = () => UI.popover(iconBtn, UI.iconPicker(cIcon, ic => { setIcon(ic); UI.closePopover(); }, { none: false, cols: 6 }));
      const submit = h('button.btn.primary.sm', 'Crear');
      const cancel = h('button.btn.ghost.sm', { style: { display: 'none' } }, 'Cancelar');
      const resetForm = () => { editing = null; nameIn.value = ''; submit.textContent = 'Crear'; cancel.style.display = 'none'; };
      const drawCustom = () => {
        customBox.innerHTML = '';
        if (customKin().length) customBox.append(h('div.lbl.accent', { style: { margin: '2px 0 8px' } }, 'Mis parentescos'),
          h('div.rel-types.kin-types', customKin().map(k => {
            const el = typeBtn(k); el.classList.add('custom');
            el.appendChild(h('span.rt-acts',
              h('button', { title: 'Editar', onclick: e => { e.stopPropagation(); editing = k; nameIn.value = k.label; cColor = k.color; colorBtn.style.background = k.color; colorBtn.querySelector('input').value = k.color; setIcon(k.icon); submit.textContent = 'Guardar'; cancel.style.display = ''; nameIn.focus(); } }, icon('pencil')),
              h('button', { title: 'Eliminar', onclick: async e => {
                e.stopPropagation();
                if (!(await UI.confirm(`Se eliminará el parentesco “${k.label}”. Las relaciones que lo usan se conservan con el mismo nombre y color.`, { title: '¿Eliminar parentesco personalizado?' }))) return;
                for (const bk of Store.data.books) for (const ch of bk.characters) for (const r of ch.relations || []) if (r.kinKey === k.key) Object.assign(r, { kinKey: 'otro', kin: k.label, kinColor: k.color, kinIcon: k.icon });
                Store.data.customKinTypes = customKin().filter(x => x !== k);
                if (editing === k) resetForm();
                Store.commit(); drawCustom(); opts.onRefresh && opts.onRefresh();
              } }, icon('trash-2'))));
            return el;
          })));
        U.refreshIcons(customBox);
      };
      submit.onclick = () => {
        const v = nameIn.value.trim();
        if (!v) { nameIn.focus(); return; }
        if (editing) {
          Object.assign(editing, { label: v, color: cColor, icon: cIcon });
          for (const bk of Store.data.books) for (const ch of bk.characters) for (const r of ch.relations || []) if (r.kinKey === editing.key) Object.assign(r, { kin: v, kinColor: cColor, kinIcon: cIcon });
          Store.commit(); resetForm(); drawCustom(); opts.onRefresh && opts.onRefresh(); return;
        }
        const k = { key: 'ck_' + U.uid(), label: v, color: cColor, icon: cIcon };
        customKin().push(k); Store.commit();
        choose(k);
      };
      cancel.onclick = resetForm;
      nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') submit.click(); });
      drawCustom();
      box.append(
        h('p.kin-sub', opts.edit ? 'Cambiar el tipo de parentesco' : 'Seleccionar tipo de relación'),
        h('div.rel-types.kin-types', kinList.map(typeBtn)),
        customBox,
        h('div.panel.pad.rel-custom-form', nameIn, colorBtn, iconBtn, cancel, submit),
        opts.edit && h('button.btn.ghost.danger.sm', { style: { width: '100%', marginTop: '10px' }, onclick: () => { m.close(); opts.onDelete && opts.onDelete(); } }, icon('trash-2'), 'Eliminar esta relación'));
      setTitle(opts.edit ? 'Editar relación' : 'Añadir relación', '');
      U.refreshIcons(box);
    };
    const step2 = kin => {
      box.innerHTML = '';
      const onTree = new Set(g.nodes.map(n => n.charId));
      const q = h('input', { placeholder: 'Buscar personajes…' });
      const grid = h('div.kin-pick');
      const draw = () => {
        grid.innerHTML = '';
        const nq = U.normalize(q.value);
        for (const c of b.characters.filter(x => U.normalize(x.name || '').includes(nq))) {
          const off = onTree.has(c.id);
          grid.appendChild(h('div.kin-char' + (off ? '.off' : ''), { onclick: () => { if (off) return; m.close(); opts.onDone(c, kin); } },
            h('span.avatar', { style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name)),
            h('div.grow', { style: { minWidth: 0 } }, h('b', c.name || 'Sin nombre'), h('span', off ? 'Ya está en el árbol' : (c.role || '')))));
        }
        if (!grid.children.length) grid.appendChild(h('p.small.muted.italic', 'No hay personajes con ese nombre.'));
      };
      q.addEventListener('input', draw);
      box.append(h('label.kin-search', icon('search'), q), grid);
      draw();
      setTitle('Elegir un personaje', kin.label, true);
      U.refreshIcons(box);
      setTimeout(() => q.focus(), 40);
    };
    let backBtn;
    const setTitle = (t, sub, back = false) => {
      m.box.querySelector('.modal-head h2').textContent = t;
      let s = m.box.querySelector('.modal-head .sub');
      if (!s) { s = h('div.sub'); m.box.querySelector('.modal-head > div').appendChild(s); }
      s.textContent = sub || ''; s.style.display = sub ? '' : 'none';
      backBtn.style.display = back ? '' : 'none';
    };
    m = UI.modal({ title: 'Añadir relación', size: 'sm', cls: 'centered.kin-modal', body: box,
      footer: [h('button.btn.ghost.plain', { style: { margin: '0 auto', fontStyle: 'italic' }, onclick: () => m.close() }, 'Cancelar')] });
    backBtn = h('button.kin-back', { title: 'Volver', onclick: step1 }, icon('chevron-left'));
    m.box.querySelector('.modal-head').appendChild(backBtn);
    step1();
    U.refreshIcons(m.box);
  }

  /** "Elegir un personaje" (mismo modal que el árbol genealógico, sin subtítulo de relación). */
  function pickMember(b, taken, onPick) {
    const box = h('div');
    const q = h('input', { placeholder: 'Buscar personajes…' });
    const grid = h('div.kin-pick');
    const used = new Set(taken || []);
    const draw = () => {
      grid.innerHTML = '';
      const nq = U.normalize(q.value);
      for (const c of b.characters.filter(x => U.normalize(x.name || '').includes(nq))) {
        const off = used.has(c.id);
        grid.appendChild(h('div.kin-char' + (off ? '.off' : ''), { onclick: () => { if (off) return; m.close(); onPick(c); } },
          h('span.avatar', { style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name)),
          h('div.grow', { style: { minWidth: 0 } }, h('b', c.name || 'Sin nombre'), h('span', off ? 'Ya es miembro' : (c.role || '')))));
      }
      if (!grid.children.length) grid.appendChild(h('p.small.muted.italic', b.characters.length ? 'No hay personajes con ese nombre.' : 'Aún no hay personajes en este libro.'));
    };
    q.addEventListener('input', draw);
    box.append(h('label.kin-search', icon('search'), q), grid);
    draw();
    const m = UI.modal({ title: 'Elegir un personaje', size: 'sm', cls: 'centered.kin-modal', body: box,
      footer: [h('button.btn.ghost.plain', { style: { margin: '0 auto', fontStyle: 'italic' }, onclick: () => m.close() }, 'Cancelar')] });
    U.refreshIcons(m.box);
    setTimeout(() => q.focus(), 40);
  }

  /* ---------- Vista ---------- */
  /**
   * embed: { famId, graph, onNavigate } muestra solo el árbol de una familia (modal de la Wiki),
   * con la misma pizarra, tarjetas y botones que Conexiones; las posiciones se comparten.
   */
  function render(viewEl, route, embed = null) {
    const b = Store.book(route.bookId);
    const S = embed ? { graphId: embed.graph.id, collapsed: false, sel: null, connectFrom: null, edgeSel: null, famOpen: false } : (ui[b.id] ||= { graphId: b.graphs[0].id, collapsed: false, sel: null, connectFrom: null, edgeSel: null, famOpen: false });
    if (!embed && route.graph && b.graphs.some(x => x.id === route.graph)) { S.graphId = route.graph; S.sel = S.edgeSel = S.connectFrom = null; } delete route.graph;
    let g = embed ? embed.graph : (b.graphs.find(x => x.id === S.graphId) || b.graphs[0]);
    S.graphId = g.id;
    const isTree = g.type === 'tree';
    g.families ||= [];
    const T = embed ? { x: 0, y: 0, k: 1 } : (view[g.id] ||= { x: 0, y: 0, k: 1 });

    const stage = h('div.conn-stage' + (isTree ? '.tree' : ''));
    const svg = document.createElementNS(NS, 'svg');
    const el = (tag, attrs = {}, ...kids) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) x.setAttribute(k, v); kids.forEach(k => k && x.appendChild(typeof k === 'string' ? document.createTextNode(k) : k)); return x; };
    stage.appendChild(svg);
    const castBox = h('div.cast');
    const layout = h('div.conn-layout' + (S.collapsed ? '.collapsed' : ''), castBox, stage);
    const overlay = h('div');
    const famBox = h('div.fam-select');

    const charOf = id => b.characters.find(c => c.id === id);
    const applyT = () => svg.querySelector('.world')?.setAttribute('transform', `translate(${T.x},${T.y}) scale(${T.k})`);
    const stageCenter = () => { const rect = stage.getBoundingClientRect(); return { x: (rect.width / 2 - T.x) / T.k, y: (rect.height / 2 - T.y) / T.k }; };

    /* ----- Reparto ----- */
    function drawCast() {
      castBox.innerHTML = '';
      const onGraph = new Set(g.nodes.map(n => n.charId));
      const free = b.characters.filter(c => !onGraph.has(c.id));
      castBox.append(h('div.row', { style: { gap: '8px', marginBottom: '6px' } }, h('span', { style: { color: 'var(--accent)' } }, icon('users')), h('span.spaced.sm', { style: { letterSpacing: '.12em', fontSize: '13px' } }, 'Reparto')),
        free.length ? free.map(c => h('div.cast-item',
          h('div.avatar', { style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name)),
          h('div.grow', { style: { minWidth: 0 } }, h('b', c.name || 'Sin nombre'), h('span', c.role || '')),
          h('button.add', { title: isTree ? 'Añadir al árbol' : 'Añadir al tablero', onclick: e => {
            const btn = e.currentTarget;
            const place = famId => {
              const p = stageCenter();
              g.nodes.push({ charId: c.id, x: p.x + (Math.random() * 120 - 60), y: p.y + (Math.random() * 80 - 40), ...(famId ? { fam: famId } : {}) });
              if (famId) linkToFamily(c, famId);
              Store.commit(b); UI.sound('create'); drawAll();
            };
            if (!isTree) return place(null);
            if (embed) return place(embed.famId);
            if (!g.families.length) { UI.toast('Primero elige una familia en “Seleccionar familias a mostrar”', 'err'); S.famOpen = true; drawFamilies(); return; }
            if (g.families.length === 1) return place(g.families[0]);
            const fams = families(b).filter(x => g.families.includes(x.id));
            UI.menu(btn, fams.map(x => ({ label: x.name, icon: 'git-fork', onclick: () => place(x.id) })), { plain: true, title: 'Añadir a la familia' });
          } }, icon('plus'))))
          : h('p.small.muted.italic', { style: { textAlign: 'center', padding: '20px 0' } }, b.characters.length ? (isTree ? 'Todos los personajes están en el árbol.' : 'Todos los personajes están en el tablero.') : 'Aún no hay personajes.'),
        !isTree && free.length > 1 && h('button.btn.sm', { onclick: () => { free.forEach(c => g.nodes.push({ charId: c.id, x: 0, y: 0 })); autoLayout(b, g); Store.commit(b); drawAll(); } }, icon('users'), 'Añadir todos'),
        h('div.cast-hint', isTree ? 'Haz clic en una tarjeta para ver sus botones +. Pulsa uno para añadir un pariente, o mantenlo pulsado y arrástralo hasta otra tarjeta para relacionarlas.' : 'Haz clic en un personaje del tablero y luego en otro para crear una relación.'));
      U.refreshIcons(castBox);
    }

    /* ----- Selector de familias (árbol) ----- */
    function drawFamilies() {
      famBox.innerHTML = '';
      if (!isTree || embed) return;
      const fams = families(b);
      const btn = h('button.fam-btn', { onclick: () => { S.famOpen = !S.famOpen; drawFamilies(); } }, `Seleccionar familias a mostrar (${g.families.length})`, icon(S.famOpen ? 'chevron-up' : 'chevron-down'));
      famBox.appendChild(btn);
      if (S.famOpen) famBox.appendChild(h('div.fam-list', fams.length ? fams.map(f => h('label.fam-opt',
        h('input', { type: 'checkbox', checked: g.families.includes(f.id), onchange: e => toggleFamily(f, e.target.checked) }),
        h('span', f.name), h('small', f.members.length === 1 ? '1 miembro' : f.members.length + ' miembros')))
        : h('div.fam-empty', h('p', 'Aún no hay familias. Créalas en la Wiki, en la categoría Familias, y vincula a sus miembros.'), h('button.btn.sm', { onclick: () => App.go({ name: 'wiki', bookId: b.id }) }, icon('book-open'), 'Ir a la Wiki'))));
      U.refreshIcons(famBox);
    }
    function toggleFamily(f, on) {
      if (on) g.families.push(f.id); else g.families = g.families.filter(x => x !== f.id);
      if (!on && S.sel && !shownNodes().some(n => n.charId === S.sel)) S.sel = null;
      Store.commit(b); UI.sound('click'); drawAll();
      if (on && shownNodes().length) setTimeout(fit, 20);
    }
    /** Familia de cada tarjeta: la que se le asignó al añadirla al árbol. */
    const nodeFamily = n => {
      const fams = families(b);
      if (n.fam) return fams.find(x => x.id === n.fam) || null;
      const c = charOf(n.charId);
      return fams.find(x => g.families.includes(x.id) && x.members.includes(c)) || null;
    };
    /** En el árbol solo se ven las tarjetas de las familias seleccionadas. */
    const shownNodes = () => isTree ? g.nodes.filter(n => { const f = nodeFamily(n); return f && (embed ? f.id === embed.famId : g.families.includes(f.id)); }) : g.nodes;
    /** Vincula / desvincula al personaje con la familia de la wiki (se ve en "Linaje familiar" de su ficha). */
    function linkToFamily(c, famId) {
      const w = b.wiki.find(x => x.id === famId);
      if (!w || !c) return;
      w.links ||= [];
      if (!w.links.some(l => l.id === c.id)) w.links.push({ id: c.id, type: 'character' });
    }
    function unlinkFromFamily(c, famId) {
      const w = b.wiki.find(x => x.id === famId);
      if (w && c) w.links = (w.links || []).filter(l => l.id !== c.id);
    }

    /* ----- Crear parientes y relaciones en el árbol ----- */
    const CW = 200, CH = 300; // tamaño de la tarjeta
    const freeSpot = (x, y, dx) => { let n = 0; while (g.nodes.some(o => Math.abs(o.x - x) < CW + 20 && Math.abs(o.y - y) < CH - 20) && n++ < 20) x += dx || (CW + 60); return { x, y }; };
    const addKinRel = (src, dst, kin) => {
      src.relations ||= [];
      src.relations.push({ id: U.uid(), targetId: dst.id, type: 'familia', kin: kin.label, kinKey: kin.key, kinColor: kin.color, kinIcon: kin.icon, kinDir: kin.dir, graphId: g.id });
    };
    function startAdd(node, dir) {
      const src = charOf(node.charId);
      const kdir = dir === 'top' ? 'up' : dir === 'bottom' ? 'down' : 'side';
      kinModal(b, g, { dir: kdir, source: src, onDone: (c, kin) => {
        const off = { top: [0, -(CH + 90)], bottom: [0, CH + 90], left: [-(CW + 100), 0], right: [CW + 100, 0] }[dir];
        const p = freeSpot(node.x + off[0], node.y + off[1], dir === 'left' ? -(CW + 60) : CW + 60);
        const fam = nodeFamily(node);
        g.nodes.push({ charId: c.id, x: p.x, y: p.y, ...(fam ? { fam: fam.id } : {}) });
        if (fam) linkToFamily(c, fam.id);
        addKinRel(src, c, kin);
        S.sel = c.id; Store.commit(b); UI.sound('create'); drawAll();
      } });
    }
    function linkCards(node, target, dir) {
      const src = charOf(node.charId), dst = charOf(target.charId);
      kinModal(b, g, { dir: dir === 'top' ? 'up' : dir === 'bottom' ? 'down' : 'side', source: src, target: dst, onDone: (_c, kin) => { addKinRel(src, dst, kin); Store.commit(b); UI.sound('success'); drawAll(); } });
    }
    async function removeCard(node) {
      const c = charOf(node.charId);
      const own = b.characters.flatMap(x => (x.relations || []).filter(r => r.graphId === g.id && (x.id === c.id || r.targetId === c.id)));
      const fam = nodeFamily(node);
      if (!(await UI.confirm(`Se quitará a ${c?.name || 'este personaje'} del árbol${fam ? ` y de la familia ${fam.name}` : ''}${own.length ? `, y se eliminarán ${own.length === 1 ? 'la relación creada' : 'las ' + own.length + ' relaciones creadas'} aquí` : ''}. El personaje no se borra.`, { title: '¿Quitar del árbol?' }))) return;
      for (const x of b.characters) x.relations = (x.relations || []).filter(r => !(r.graphId === g.id && (x.id === c.id || r.targetId === c.id)));
      if (fam) unlinkFromFamily(c, fam.id);
      g.nodes = g.nodes.filter(n => n !== node);
      S.sel = null; Store.commit(b); UI.sound('delete'); drawAll();
    }

    /* ----- Dibujo ----- */
    function drawGraph() {
      svg.innerHTML = '';
      const defs = el('defs');
      defs.appendChild(el('filter', { id: 'cardShadow', x: '-20%', y: '-20%', width: '140%', height: '140%' }, el('feDropShadow', { dx: 0, dy: 6, stdDeviation: 8, 'flood-color': '#3c2819', 'flood-opacity': .18 })));
      svg.appendChild(defs);
      const world = el('g', { class: 'world' });
      svg.appendChild(world);
      const shown = shownNodes();
      const ids = new Set(shown.map(n => n.charId));
      const pos = Object.fromEntries(shown.map(n => [n.charId, n]));
      const edgeLayer = el('g'), nodeLayer = el('g'), labelLayer = el('g'), handleLayer = el('g');
      world.append(edgeLayer, nodeLayer, labelLayer, handleLayer);

      // Relaciones agrupadas por pareja: una recta o varias curvas separadas
      const pairs = new Map(), seenIds = new Set();
      for (const c of b.characters) {
        if (!ids.has(c.id)) continue;
        for (const r of c.relations || []) {
          if (!ids.has(r.targetId) || seenIds.has(r.id)) continue;
          if (isTree && !isFamilyRel(r)) continue;
          seenIds.add(r.id);
          const key = [c.id, r.targetId].sort().join('|');
          if (!pairs.has(key)) pairs.set(key, []);
          pairs.get(key).push({ owner: c, r });
        }
      }
      const labelOf = r => isTree ? (r.kin ? kinOf(r) : { label: 'Familia', color: '#3b82f6', icon: 'house' }) : (() => { const t = typeOf(r); return { label: r.label || t.label, color: r.color && t.key === 'custom' ? r.color : t.color, icon: r.icon || t.icon, key: t.key }; })();
      for (const [key, list] of pairs) {
        const [idA, idB] = key.split('|');
        const pA = pos[idA], pB = pos[idB];
        const len = Math.hypot(pB.x - pA.x, pB.y - pA.y) || 1;
        const perp = { x: -(pB.y - pA.y) / len, y: (pB.x - pA.x) / len };
        const estW = x => labelOf(x.r).label.length * 6.4 + 40;
        const maxW = Math.max(...list.map(estW));
        const sep = list.length > 1 ? Math.max(Math.min(70, len * .22), ((maxW + 14) * Math.abs(perp.x) + 34 * Math.abs(perp.y)) / 1) : 0;
        list.forEach(({ owner: c, r }, i) => {
          const L = labelOf(r);
          const color = L.color;
          const a = pos[c.id], z = pos[r.targetId];
          const off = list.length > 1 ? (i - (list.length - 1) / 2) * sep : 0;
          // La dirección de la curva no depende de quién guarda la relación
          const sgn = c.id === idA ? 1 : -1;
          const mid = { x: (pA.x + pB.x) / 2 + perp.x * off, y: (pA.y + pB.y) / 2 + perp.y * off };
          const ctrl = { x: 2 * mid.x - (a.x + z.x) / 2, y: 2 * mid.y - (a.y + z.y) / 2 };
          void sgn;
          const dim = S.sel && S.sel !== c.id && S.sel !== r.targetId;
          const selE = S.edgeSel === r.id;
          const markerId = 'm' + r.id;
          const directional = !isTree && r.directional;
          if (directional) defs.appendChild(el('marker', { id: markerId, viewBox: '0 0 10 10', refX: 30, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, el('path', { d: 'M0,0 L10,5 L0,10 z', fill: color })));
          const student = !isTree && L.key === 'estudiante';
          const line = el('path', { d: off ? `M${a.x},${a.y} Q${ctrl.x},${ctrl.y} ${z.x},${z.y}` : `M${a.x},${a.y} L${z.x},${z.y}`, fill: 'none', stroke: color, 'stroke-width': selE ? 4 : (isTree ? 2.6 : 2.2), class: 'cedge' + (dim ? ' dim' : '') + (student ? ' flow' : ''), 'stroke-dasharray': student ? '7 6' : null, 'marker-end': directional ? `url(#${markerId})` : null });
          const pick = e => { e.stopPropagation(); S.edgeSel = S.edgeSel === r.id ? null : r.id; S.sel = null; S.connectFrom = null; drawAll(); };
          line.addEventListener('mousedown', e => e.stopPropagation());
          line.addEventListener('click', pick);
          edgeLayer.appendChild(line);
          if (g.hideLabels) return;
          // Etiqueta con icono y ancho medido
          const lg = el('g', { class: 'cedge-label' + (dim ? ' dim' : '') + (selE ? ' sel' : ''), style: 'cursor:pointer' });
          const rect = el('rect', { height: 20, rx: 10, fill: 'var(--surface)', stroke: color, 'stroke-width': 1.1 });
          const label = L.label.toUpperCase();
          const txt = el('text', { x: 26, y: 13.5, fill: color }, label);
          lg.append(rect, svgIcon(L.icon, color, 9, 4, 12), txt);
          labelLayer.appendChild(lg);
          const tw = txt.getComputedTextLength ? txt.getComputedTextLength() : label.length * 5.6;
          const w = 26 + tw + 11;
          rect.setAttribute('width', w);
          lg.setAttribute('transform', `translate(${mid.x - w / 2},${mid.y - 10})`);
          lg.addEventListener('mousedown', e => e.stopPropagation());
          lg.addEventListener('click', e => {
            e.stopPropagation();
            const to = charOf(r.targetId); if (!to) return;
            if (isTree && r.kin) kinModal(b, g, { edit: { owner: c, r }, onRefresh: drawAll, onDone: (_c, kin) => { Object.assign(r, { kin: kin.label, kinKey: kin.key, kinColor: kin.color, kinIcon: kin.icon, kinDir: kin.dir || r.kinDir }); Store.commit(b); drawAll(); }, onDelete: () => { c.relations = c.relations.filter(x => x !== r); Store.commit(b); UI.sound('delete'); drawAll(); } });
            else defineRelation(b, c, to, drawAll, { owner: c, r });
          });
          if (dim) lg.style.opacity = .3;
        });
      }

      // Nodos
      for (const n of shown) {
        const c = charOf(n.charId);
        if (!c) continue;
        const gN = isTree ? drawCard(n, c) : drawCircle(n, c);
        nodeLayer.appendChild(gN);
        gN._fit && gN._fit();
        bindNode(gN, n, c);
        if (isTree && S.sel === c.id) handleLayer.appendChild(drawHandles(n));
      }
      if (!shown.length) {
        const r = stage.getBoundingClientRect();
        svg.appendChild(el('text', { x: (r.width || 600) / 2, y: (r.height || 400) / 2, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-style': 'italic', 'font-size': 14 }, isTree ? (g.families.length ? 'Esta familia aún no tiene personajes en el árbol. Añádelos desde el reparto con +.' : 'Selecciona una familia y añade personajes desde el reparto para empezar el árbol.') : 'Añade personajes desde el reparto para empezar a dibujar sus vínculos.'));
      }
      applyT();
    }

    function drawCircle(n, c) {
      const R = 28;
      const gN = el('g', { class: 'cnode' + (S.sel === c.id || S.connectFrom === c.id ? ' sel' : '') + (S.sel && S.sel !== c.id && !(c.relations || []).some(r => r.targetId === S.sel) && !(charOf(S.sel)?.relations || []).some(r => r.targetId === c.id) ? ' dim' : ''), transform: `translate(${n.x},${n.y})` });
      const defs = svg.querySelector('defs');
      const clip = 'cl' + c.id;
      defs.appendChild(el('clipPath', { id: clip }, el('circle', { r: R })));
      gN.appendChild(el('circle', { r: R + 6, class: 'ring', stroke: 'var(--accent)', fill: 'none', 'stroke-opacity': .6 }));
      gN.appendChild(el('circle', { r: R + 1.5, fill: 'var(--surface)', stroke: 'var(--line-strong)' }));
      if (c.image) gN.appendChild(el('image', { href: c.image, x: -R, y: -R, width: R * 2, height: R * 2, 'clip-path': `url(#${clip})`, preserveAspectRatio: 'xMidYMid slice' }));
      else { gN.appendChild(el('circle', { r: R, fill: c.color || 'var(--accent)' })); gN.appendChild(el('text', { 'text-anchor': 'middle', y: 6, fill: '#fff', 'font-size': 16, 'font-weight': 700 }, U.initials(c.name))); }
      const nm = c.name || 'Sin nombre', rl = (c.role || '').toUpperCase();
      const lbl = el('rect', { y: R + 6, height: rl ? 30 : 20, rx: 4, class: 'lblbg', fill: 'var(--surface)', stroke: 'var(--line)' });
      const tNm = el('text', { class: 'nm', 'text-anchor': 'middle', y: R + 20 }, nm);
      const tRl = rl ? el('text', { class: 'rl', 'text-anchor': 'middle', y: R + 30 }, rl) : null;
      gN.append(lbl, tNm, tRl);
      gN._fit = () => {
        const tw = Math.max(tNm.getComputedTextLength?.() || nm.length * 6, tRl?.getComputedTextLength?.() || 0);
        const lw = tw + 28;
        lbl.setAttribute('x', -lw / 2); lbl.setAttribute('width', lw);
      };
      return gN;
    }

    /** Tarjeta del árbol: cabecera con la familia, retrato, nombre y rol. */
    function drawCard(n, c) {
      const sel = S.sel === c.id;
      const gN = el('g', { class: 'tcard' + (sel ? ' sel' : ''), transform: `translate(${n.x - CW / 2},${n.y - CH / 2})` });
      const defs = svg.querySelector('defs');
      const clip = 'tc' + c.id;
      const HH = 34, IH = 190;
      defs.appendChild(el('clipPath', { id: clip }, el('rect', { width: CW, height: CH, rx: 14 })));
      const inner = el('g', { 'clip-path': `url(#${clip})` });
      inner.append(
        el('rect', { width: CW, height: CH, fill: 'var(--surface)' }),
        el('rect', { width: CW, height: HH, fill: 'var(--accent)' }),
        el('text', { class: 'tc-fam', x: CW / 2, y: 22, 'text-anchor': 'middle', fill: 'var(--accent-ink)' }, (nodeFamily(n)?.name || 'Sin linaje').toUpperCase()));
      if (c.image) inner.appendChild(el('image', { href: c.image, x: 0, y: HH, width: CW, height: IH, preserveAspectRatio: 'xMidYMid slice' }));
      else inner.append(el('rect', { x: 0, y: HH, width: CW, height: IH, fill: c.color || 'var(--accent)', opacity: .85 }), el('text', { x: CW / 2, y: HH + IH / 2 + 12, 'text-anchor': 'middle', fill: '#fff', 'font-size': 34, 'font-weight': 700 }, U.initials(c.name)));
      const nm = el('text', { class: 'tc-name', x: CW / 2, y: HH + IH + 32, 'text-anchor': 'middle' }, c.name || 'Sin nombre');
      const rl = el('text', { class: 'tc-role', x: CW / 2, y: HH + IH + 54, 'text-anchor': 'middle' }, (c.role || '').toUpperCase());
      inner.append(nm, rl);
      gN.append(el('rect', { width: CW, height: CH, rx: 14, fill: 'var(--surface)', filter: 'url(#cardShadow)' }), inner,
        el('rect', { width: CW, height: CH, rx: 14, fill: 'none', stroke: sel ? 'var(--accent)' : 'var(--line)', 'stroke-width': sel ? 3 : 1 }));
      // Acorta textos largos para que no se salgan de la tarjeta
      gN._fit = () => {
        for (const [t, max] of [[nm, CW - 24], [rl, CW - 24]]) {
          let s = t.textContent;
          while (s.length > 3 && t.getComputedTextLength?.() > max) { s = s.slice(0, -1); t.textContent = s.trimEnd() + '…'; }
        }
      };
      return gN;
    }

    /** Botones + (arriba, abajo, izquierda, derecha) y x de la tarjeta seleccionada. */
    function drawHandles(n) {
      const hg = el('g', { class: 'tc-handles' });
      const spots = { top: [n.x, n.y - CH / 2], bottom: [n.x, n.y + CH / 2], left: [n.x - CW / 2, n.y], right: [n.x + CW / 2, n.y] };
      for (const [dir, [x, y]] of Object.entries(spots)) {
        const btn = el('g', { class: 'tc-plus', transform: `translate(${x},${y})` });
        btn.append(el('circle', { r: 20, fill: 'var(--surface)', stroke: 'var(--line)', filter: 'url(#cardShadow)' }), el('path', { d: 'M-7,0 H7 M0,-7 V7', stroke: 'var(--ink-soft)', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
        btn.appendChild(el('title', {}, dir === 'top' ? 'Añadir padre o madre' : dir === 'bottom' ? 'Añadir hijo o hija' : 'Añadir pareja o hermano · arrastra para unir con otra tarjeta'));
        btn.addEventListener('mousedown', e => {
          e.stopPropagation();
          // Clic: modal; mantener y arrastrar: línea hasta otra tarjeta
          const world = svg.querySelector('.world');
          let line = null;
          UI.dragMove(e, {
            onMove: (dx, dy, ev) => {
              if (!line && Math.hypot(dx, dy) < 6) return;
              const r = stage.getBoundingClientRect();
              const px = (ev.clientX - r.left - T.x) / T.k, py = (ev.clientY - r.top - T.y) / T.k;
              if (!line) { line = el('line', { x1: x, y1: y, x2: px, y2: py, class: 'tc-drag' }); world.appendChild(line); }
              line.setAttribute('x2', px); line.setAttribute('y2', py);
              stage.querySelectorAll('.tcard.drop').forEach(x => x.classList.remove('drop'));
              const over = targetAt(px, py, n);
              if (over) svg.querySelector(`[data-char="${over.charId}"]`)?.classList.add('drop');
            },
            onEnd: (dx, dy, ev) => {
              if (!line) { startAdd(n, dir); return; }
              line.remove();
              const r = stage.getBoundingClientRect();
              const over = targetAt((ev.clientX - r.left - T.x) / T.k, (ev.clientY - r.top - T.y) / T.k, n);
              stage.querySelectorAll('.tcard.drop').forEach(x => x.classList.remove('drop'));
              if (over) linkCards(n, over, dir); else UI.toast('Suelta la línea sobre otra tarjeta para relacionarlas', 'err');
            }
          });
        });
        hg.appendChild(btn);
      }
      const x = el('g', { class: 'tc-x', transform: `translate(${n.x + CW / 2},${n.y - CH / 2})` });
      x.append(el('circle', { r: 17, fill: '#ef4444', filter: 'url(#cardShadow)' }), el('path', { d: 'M-6,-6 L6,6 M6,-6 L-6,6', stroke: '#fff', 'stroke-width': 2.6, 'stroke-linecap': 'round' }), el('title', {}, 'Quitar del árbol'));
      x.addEventListener('mousedown', e => e.stopPropagation());
      x.addEventListener('click', e => { e.stopPropagation(); removeCard(n); });
      hg.appendChild(x);
      return hg;
    }
    const targetAt = (px, py, except) => shownNodes().find(o => o !== except && Math.abs(o.x - px) <= CW / 2 && Math.abs(o.y - py) <= CH / 2);

    function bindNode(gN, n, c) {
      gN.dataset.char = c.id;
      gN.addEventListener('mousedown', e => {
        e.stopPropagation();
        const ox = n.x, oy = n.y; let moved = false;
        UI.dragMove(e, {
          onMove: (dx, dy) => {
            if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
            n.x = ox + dx / T.k; n.y = oy + dy / T.k;
            gN.setAttribute('transform', isTree ? `translate(${n.x - CW / 2},${n.y - CH / 2})` : `translate(${n.x},${n.y})`);
            if (moved) drawGraphSoon();
          },
          onEnd: () => {
            if (moved) { Store.commit(b); drawAll(); return; }
            if (isTree) { S.sel = S.sel === c.id ? null : c.id; S.edgeSel = null; drawAll(); return; }
            // Gráfico libre: clic para seleccionar y conectar
            if (S.connectFrom && S.connectFrom !== c.id) { const from = charOf(S.connectFrom); S.connectFrom = null; S.sel = null; defineRelation(b, from, c, drawAll); drawAll(); }
            else if (S.connectFrom === c.id) { S.connectFrom = null; S.sel = null; drawAll(); }
            else { S.sel = c.id; S.connectFrom = c.id; S.edgeSel = null; drawAll(); }
          }
        });
      });
      gN.addEventListener('dblclick', e => { e.stopPropagation(); embed?.onNavigate?.(); App.go({ name: 'characters', bookId: b.id, id: c.id }); });
    }

    let raf = 0;
    const drawGraphSoon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawGraph(); }); };

    function drawOverlay() {
      overlay.innerHTML = '';
      if (!isTree && S.connectFrom) {
        overlay.appendChild(h('div.conn-banner', icon('link'), 'Haz clic en otro personaje para conectar', h('button', { onclick: () => { S.connectFrom = null; S.sel = null; drawAll(); } }, icon('x'))));
      }
      if ((!isTree && S.sel) || S.edgeSel) {
        overlay.appendChild(h('button.conn-del', { onclick: () => {
          if (S.edgeSel) for (const c of b.characters) c.relations = (c.relations || []).filter(r => r.id !== S.edgeSel);
          else if (S.sel) g.nodes = g.nodes.filter(n => n.charId !== S.sel);
          S.sel = S.edgeSel = S.connectFrom = null;
          Store.commit(b); UI.sound('delete'); drawAll();
        } }, icon('trash-2'), S.edgeSel ? 'Eliminar relación' : 'Quitar del tablero'));
      }
      U.refreshIcons(overlay);
    }

    function drawAll() { drawCast(); drawFamilies(); drawGraph(); drawOverlay(); }

    // Pan y zoom
    stage.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('.fam-select')) return;
      const ox = T.x, oy = T.y;
      stage.classList.add('panning');
      let moved = false;
      UI.dragMove(e, { onMove: (dx, dy) => { if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; T.x = ox + dx; T.y = oy + dy; applyT(); }, onEnd: () => { stage.classList.remove('panning'); if (!moved && (S.sel || S.edgeSel || S.connectFrom)) { S.sel = S.edgeSel = S.connectFrom = null; drawAll(); } } });
    });
    stage.addEventListener('wheel', e => {
      if (e.target.closest('.fam-select')) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = U.clamp(T.k * (e.deltaY < 0 ? 1.1 : 0.9), 0.2, 3);
      T.x = mx - (mx - T.x) * (k / T.k); T.y = my - (my - T.y) * (k / T.k); T.k = k;
      applyT();
    }, { passive: false });
    const zoom = f => { const r = stage.getBoundingClientRect(); const k = U.clamp(T.k * f, 0.2, 3); T.x = r.width / 2 - (r.width / 2 - T.x) * (k / T.k); T.y = r.height / 2 - (r.height / 2 - T.y) * (k / T.k); T.k = k; applyT(); };
    const fit = () => {
      const fitNodes = shownNodes();
      if (!fitNodes.length) { T.x = T.y = 0; T.k = 1; applyT(); return; }
      const xs = fitNodes.map(n => n.x), ys = fitNodes.map(n => n.y);
      const r = stage.getBoundingClientRect();
      const padW = isTree ? CW + 120 : 200, padH = isTree ? CH + 140 : 220;
      const w = Math.max(...xs) - Math.min(...xs) + padW, hh = Math.max(...ys) - Math.min(...ys) + padH;
      T.k = U.clamp(Math.min(r.width / w, r.height / hh), 0.25, isTree ? 1 : 1.4);
      T.x = r.width / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * T.k;
      T.y = r.height / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2 + (isTree ? 0 : 20)) * T.k;
      applyT();
    };

    /** Eliminar un gráfico; si es un árbol, también las relaciones creadas en él. */
    async function deleteGraph(x) {
      const created = b.characters.reduce((a, c) => a + (c.relations || []).filter(r => r.graphId === x.id).length, 0);
      const msg = x.type === 'tree'
        ? `Se eliminará el árbol "${x.name}"${created ? ` y ${created === 1 ? 'la relación familiar creada' : 'las ' + created + ' relaciones familiares creadas'} en él` : ''}. Sus personajes saldrán también de esas familias en su linaje familiar.`
        : `Se eliminará el gráfico "${x.name}". Las relaciones entre personajes se conservan.`;
      if (!(await UI.confirm(msg, { title: x.type === 'tree' ? '¿Eliminar árbol genealógico?' : '¿Eliminar gráfico?' }))) return;
      if (x.type === 'tree') {
        for (const c of b.characters) c.relations = (c.relations || []).filter(r => r.graphId !== x.id);
        for (const n of x.nodes) if (n.fam) { const w = b.wiki.find(y => y.id === n.fam); if (w) w.links = (w.links || []).filter(l => l.id !== n.charId); }
      }
      b.graphs.splice(b.graphs.indexOf(x), 1); S.graphId = b.graphs[0].id; S.sel = S.edgeSel = null;
      Store.commit(b); UI.sound('delete'); App.refresh();
    }

    // Pestañas de gráficos
    const tabs = h('div.graph-tabs',
      b.graphs.map((x, xi) => {
        const tab = h('button.graph-tab' + (x.id === g.id ? '.active' : ''), { onclick: e => {
          if (e.target.closest('.tab-x')) return;
          if (x.id !== g.id) { S.graphId = x.id; S.sel = S.edgeSel = S.connectFrom = null; S.famOpen = false; App.refresh(); return; }
          UI.menu(tab, [
            { label: 'Renombrar', icon: 'pencil', onclick: async () => { const nm = await UI.prompt('Nombre del gráfico', { value: x.name }); if (nm) { x.name = nm; Store.commit(b); App.refresh(); } } },
            x.type !== 'tree' && { label: 'Ordenar automáticamente', icon: 'wand-sparkles', onclick: () => { autoLayout(b, x); Store.commit(b); App.refresh(); } },
            xi > 0 && { label: x.type === 'tree' ? 'Eliminar árbol' : 'Eliminar gráfico', icon: 'trash-2', onclick: () => deleteGraph(x) }
          ].filter(Boolean), { plain: true });
        } }, icon(x.type === 'tree' ? 'git-fork' : (xi === 0 ? 'house' : 'share-2')), h('span.tab-name', x.name), x.id === g.id && icon('pencil'),
          x.id === g.id && xi > 0 && h('span.tab-x', { title: x.type === 'tree' ? 'Eliminar árbol' : 'Eliminar gráfico', onclick: e => { e.stopPropagation(); deleteGraph(x); } }, icon('x')));
        return tab;
      }),
      h('button.graph-tab', { onclick: () => {
        const m = UI.modal({ title: 'Tipo de Gráfico', size: 'sm', body: h('div',
          [['free', 'network', 'Gráfico Libre', 'Relaciones entre personajes'], ['tree', 'users', 'Árboles Genealógicos', 'Conexiones entre familias']].map(([type, ic, t, d]) =>
            h('div.type-opt', { onclick: async () => {
              m.close();
              const name = await UI.prompt('Nombre del gráfico', { value: type === 'tree' ? 'Árboles genealógicos' : 'Nuevo gráfico' });
              if (!name) return;
              const ng = { id: U.uid(), name, type, nodes: [], families: [] };
              b.graphs.push(ng); S.graphId = ng.id; S.famOpen = type === 'tree'; Store.commit(b); App.refresh();
            } }, h('span.ti', icon(ic)), h('div', h('b', t), h('span', d))))) });
        U.refreshIcons(m.box);
      } }, icon('plus'), 'Nuevo gráfico'));

    stage.appendChild(famBox);
    const controls = () => [
        h('button.conn-collapse', { style: { left: S.collapsed ? '6px' : '238px', transform: `translateY(-50%) rotate(${S.collapsed ? 180 : 0}deg)` }, title: 'Mostrar u ocultar el reparto', onclick: e => {
          S.collapsed = !S.collapsed; layout.classList.toggle('collapsed', S.collapsed);
          e.currentTarget.style.left = S.collapsed ? '6px' : '238px';
          e.currentTarget.style.transform = `translateY(-50%) rotate(${S.collapsed ? 180 : 0}deg)`;
          e.currentTarget.parentElement.querySelector('.conn-zoom').style.left = S.collapsed ? '16px' : '266px';
        } }, icon('chevron-left')),
        h('div.conn-zoom', { style: { left: S.collapsed ? '16px' : '266px' } },
          h('button.icon-btn', { title: 'Acercar', onclick: () => zoom(1.2) }, icon('plus')),
          h('button.icon-btn', { title: 'Alejar', onclick: () => zoom(1 / 1.2) }, icon('minus')),
          h('button.icon-btn', { title: 'Encajar', onclick: fit }, icon('scan'))),
        h('button.conn-eye' + (g.hideLabels ? '.on' : ''), { title: g.hideLabels ? 'Mostrar nombres de las relaciones' : 'Ocultar nombres de las relaciones', onclick: e => { g.hideLabels = !g.hideLabels; Store.commit(b); e.currentTarget.classList.toggle('on', g.hideLabels); e.currentTarget.innerHTML = ''; e.currentTarget.appendChild(icon(g.hideLabels ? 'eye' : 'eye-off')); U.refreshIcons(e.currentTarget); drawGraph(); } }, icon(g.hideLabels ? 'eye' : 'eye-off')),
        h('button.btn.primary.icon.conn-export', { title: 'Exportar como imagen PNG', onclick: () => exportPng(svg, `${b.title} - ${embed ? (b.wiki.find(w => w.id === embed.famId)?.title || 'Familia') : g.name}`).catch(e => UI.toast('No se pudo exportar: ' + e.message, 'err')) }, icon('download')),
        overlay];
    if (embed) {
      viewEl.appendChild(h('div.conn-embed', layout, controls()));
      drawAll(); setTimeout(fit, 30);
      return { refresh: drawAll, fit };
    }
    viewEl.appendChild(h('div.page', { style: { maxWidth: '1400px' } },
      UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Fichas de Personajes', route: { name: 'characters', bookId: b.id } }], title: 'Fichas de Personajes', help: 'characters' }),
      h('div.row.between', { style: { marginBottom: '14px' } }, tabs,
        UI.seg([{ value: 'registro', label: 'Registro' }, { value: 'conexiones', label: 'Conexiones' }], 'conexiones', v => { if (v === 'registro') App.go({ name: 'characters', bookId: b.id }); }, 'solid')),
      h('div', { style: { position: 'relative' } },
        layout,
        h('button.conn-collapse', { style: { left: S.collapsed ? '6px' : '238px', transform: `translateY(-50%) rotate(${S.collapsed ? 180 : 0}deg)` }, title: 'Mostrar u ocultar el reparto', onclick: e => {
          S.collapsed = !S.collapsed; layout.classList.toggle('collapsed', S.collapsed);
          e.currentTarget.style.left = S.collapsed ? '6px' : '238px';
          e.currentTarget.style.transform = `translateY(-50%) rotate(${S.collapsed ? 180 : 0}deg)`;
          e.currentTarget.parentElement.querySelector('.conn-zoom').style.left = S.collapsed ? '16px' : '266px';
        } }, icon('chevron-left')),
        h('div.conn-zoom', { style: { left: S.collapsed ? '16px' : '266px' } },
          h('button.icon-btn', { title: 'Acercar', onclick: () => zoom(1.2) }, icon('plus')),
          h('button.icon-btn', { title: 'Alejar', onclick: () => zoom(1 / 1.2) }, icon('minus')),
          h('button.icon-btn', { title: 'Encajar', onclick: fit }, icon('scan'))),
        h('button.conn-eye' + (g.hideLabels ? '.on' : ''), { title: g.hideLabels ? 'Mostrar nombres de las relaciones' : 'Ocultar nombres de las relaciones', onclick: e => { g.hideLabels = !g.hideLabels; Store.commit(b); e.currentTarget.classList.toggle('on', g.hideLabels); e.currentTarget.innerHTML = ''; e.currentTarget.appendChild(icon(g.hideLabels ? 'eye' : 'eye-off')); U.refreshIcons(e.currentTarget); drawGraph(); } }, icon(g.hideLabels ? 'eye' : 'eye-off')),
        h('button.btn.primary.icon.conn-export', { title: 'Exportar como imagen PNG', onclick: () => exportPng(svg, `${b.title} - ${g.name}`).catch(e => UI.toast('No se pudo exportar: ' + e.message, 'err')) }, icon('download')),
        overlay)));
    drawAll();
    if (!view[g.id].fitted) { view[g.id].fitted = true; setTimeout(fit, 30); }
  }

  return { render, REL_TYPES, typeOf, defineRelation, customTypes, pairRels, KIN, pickMember, kinModal };
})();
