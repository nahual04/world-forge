/* MOODBOARD: lienzo libre con herramientas (texto, dibujo, imagen, color, personaje, cita, tabla,
   wiki, archivo, flecha y tableros anidados), selección con giro libre y exportación PNG / JPG / PDF */
'use strict';
(window.Views ||= {}).moodboard = (() => {
  const { h, icon } = U;
  const NOTE = ['#fff3b0', '#ffd8b5', '#ffd1dc', '#e4d6ff', '#cfe4ff', '#d4efcd'];
  const INK = ['#1f1a17', '#c4a021', '#e07b24', '#d6456a', '#8e5cc9', '#3b82c4', '#4f9a45'];
  const BOARD = [...INK, '#a89f8c'];
  const TOOLS = [
    ['text', 'type', 'Texto'], ['draw', 'pencil', 'Dibujo'], ['image', 'image', 'Imagen'], ['color', 'swatch-book', 'Muestra de color'],
    ['character', 'users', 'Personaje'], ['quote', 'quote', 'Cita'], ['table', 'table', 'Tabla'], ['wiki', 'globe', 'Nota de la wiki'],
    ['file', 'file-text', 'Archivo'], ['arrow', 'move-up-right', 'Flecha'], ['board', 'layout-grid', 'Tablero']
  ];
  const SIZE = { text: [280, 120], image: [280, 250], color: [220, 230], character: [230, 320], quote: [360, 200], table: [320, 170], wiki: [230, 320], file: [260, 180], board: [230, 230] };
  const views = {}; // pan/zoom por tablero (en memoria)
  const clipboard = { item: null }; // copiar / cortar / pegar entre tableros
  const state = {}; // ruta de tableros por libro

  /** Convierte elementos antiguos al formato actual. */
  function migrate(items) {
    for (const it of items) {
      if (it.type === 'text' && it.style === 'quote') { it.type = 'quote'; it.author ||= ''; delete it.style; }
      if (it.type === 'color' && it.label && !it.caption) { it.caption = it.label; delete it.label; }
      if (it.type === 'board') migrate(it.items ||= []);
    }
  }

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    const mb = b.moodboard;
    mb.items ||= [];
    migrate(mb.items);
    const S = (state[b.id] ||= { path: [] });
    let sel = null;          // id del elemento seleccionado
    let drawing = null;      // estado del modo dibujo
    const save = () => Store.commit(b);
    const saveSoon = U.debounce(save, 400);

    /* ----- Tablero actual (con tableros anidados) ----- */
    const current = () => {
      let items = mb.items; const crumbs = [{ title: 'Moodboard', path: [] }];
      for (let i = 0; i < S.path.length; i++) {
        const it = items.find(x => x.id === S.path[i] && x.type === 'board');
        if (!it) { S.path = S.path.slice(0, i); break; }
        it.items ||= []; items = it.items;
        crumbs.push({ title: it.title || 'Tablero sin título', path: S.path.slice(0, i + 1) });
      }
      return { items, crumbs };
    };
    const boardKey = () => b.id + ':' + S.path.join('/');
    const T = () => (views[boardKey()] ||= { x: 40, y: 30, k: 1, fitted: false });
    const items = () => current().items;
    const find = id => items().find(x => x.id === id);
    const topZ = () => Math.max(1, ...items().map(i => i.z || 1));

    /* ----- Estructura ----- */
    const stage = h('div.mb-stage');
    const world = h('div.mb-world');
    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs = {}) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) x.setAttribute(k, v); return x; };
    const ctx = h('div.mb-ctx');
    const crumbsBox = h('div.mb-crumbs');
    const empty = h('div.mb-empty', icon('images'), h('h3', 'Tu moodboard está vacío'), h('p', 'Usa las herramientas de la derecha o arrastra imágenes y archivos desde tu PC.'));
    stage.append(world, empty, crumbsBox, ctx);

    const applyT = () => {
      const t = T();
      world.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.k})`;
      stage.style.backgroundPosition = `${t.x}px ${t.y}px`;
      stage.style.backgroundSize = `${18 * t.k}px ${18 * t.k}px`;
    };
    const toWorld = (cx, cy) => { const r = stage.getBoundingClientRect(), t = T(); return { x: (cx - r.left - t.x) / t.k, y: (cy - r.top - t.y) / t.k }; };
    const centerWorld = () => { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); };

    /* ----- Crear elementos ----- */
    function add(type, extra = {}) {
      const [w, hh] = SIZE[type] || [240, 200];
      const c = centerWorld(), n = items().length % 6;
      const it = { id: U.uid(), type, x: Math.round(c.x - w / 2 + n * 18), y: Math.round(c.y - hh / 2 + n * 18), w, h: hh, rot: 0, z: topZ() + 1, caption: '', ...extra };
      if (type === 'table') it.rows = [['', ''], ['', '']];
      if (type === 'color') it.color ||= '#8B4513';
      if (type === 'board') { it.color ||= '#a89f8c'; it.items = []; it.title = ''; }
      if (type === 'arrow') { Object.assign(it, { x1: c.x - 120, y1: c.y, x2: c.x + 120, y2: c.y, color: '#1f1a17', width: 3, dash: 'solid', start: false, end: true, label: '' }); }
      items().push(it); sel = it.id; save(); UI.sound('create'); draw();
      if (type === 'text') setTimeout(() => focusEdit(it.id), 30);
      return it;
    }
    async function addFiles(files, at) {
      let i = 0;
      for (const f of files) {
        const src = await U.fileToMedia(f);
        const p = at || centerWorld();
        if (f.type.startsWith('image/')) {
          const img = new Image();
          await new Promise(r => { img.onload = r; img.onerror = r; img.src = src; });
          const w = 280, ih = img.naturalWidth ? Math.round(256 * img.naturalHeight / img.naturalWidth) : 200;
          items().push({ id: U.uid(), type: 'image', src, x: p.x - w / 2 + i * 24, y: p.y - ih / 2 + i * 24, w, h: ih + 56, rot: 0, z: topZ() + 1, caption: '', photo: '' });
        } else {
          items().push({ id: U.uid(), type: 'file', src, name: f.name, ext: (f.name.split('.').pop() || '').toLowerCase(), x: p.x - 130 + i * 24, y: p.y - 90 + i * 24, w: 260, h: 180, rot: 0, z: topZ() + 1, caption: '' });
        }
        i++;
      }
      save(); UI.sound('create'); draw();
    }

    /* ----- Selectores (personaje / wiki) ----- */
    function pickList(title, list, onPick) {
      const q = h('input', { placeholder: 'Buscar…' });
      const grid = h('div.kin-pick');
      let m;
      const draw2 = () => {
        grid.innerHTML = '';
        const nq = U.normalize(q.value);
        const rows = list.filter(x => U.normalize(x.name).includes(nq));
        for (const x of rows) grid.appendChild(h('div.kin-char', { onclick: () => { m.close(); onPick(x); } },
          h('span.avatar', { style: { backgroundImage: U.bg(x.image) } }, !x.image && U.initials(x.name)),
          h('div.grow', { style: { minWidth: 0 } }, h('b', x.name || 'Sin nombre'), h('span', x.sub || ''))));
        if (!rows.length) grid.appendChild(h('p.small.muted.italic', list.length ? 'Sin resultados.' : 'Aún no hay elementos para vincular.'));
      };
      q.addEventListener('input', draw2);
      m = UI.modal({ title, size: 'sm', cls: 'centered.kin-modal', body: h('div', h('label.kin-search', icon('search'), q), grid),
        footer: [h('button.btn.ghost.plain', { style: { margin: '0 auto', fontStyle: 'italic' }, onclick: () => m.close() }, 'Cancelar')] });
      draw2(); U.refreshIcons(m.box); setTimeout(() => q.focus(), 40);
    }
    const pickCharacter = it => pickList('Vincular personaje', b.characters.map(c => ({ id: c.id, name: c.name, image: c.image, sub: c.role })), x => { it.charId = x.id; save(); draw(); });
    const pickWiki = it => pickList('Vincular nota wiki', b.wiki.map(w => ({ id: w.id, name: w.title, image: w.image, sub: b.wikiCategories.find(c => c.id === w.categoryId)?.name || '' })), x => { it.wikiId = x.id; save(); draw(); });
    async function pickFileFor(it) {
      const [f] = await U.pickFiles({ accept: '' });
      if (!f) return;
      it.src = await U.fileToMedia(f); it.name = f.name; it.ext = (f.name.split('.').pop() || '').toLowerCase();
      save(); draw();
    }
    async function pickImageFor(it) { const src = await U.pickImage(); if (src) { it.src = src; save(); draw(); } }
    // Vista previa con recorte y volteo: Cancelar deja la imagen como estaba
    async function editImageFor(it) { const src = await UI.editImage(it.src); if (src) { it.src = src; save(); draw(); } }

    /* ----- Contenido de cada tipo ----- */
    const editable = (cls, value, ph, onInput, opts = {}) => {
      const e = h('div.mb-edit' + (cls ? '.' + cls : ''), { contenteditable: 'true', spellcheck: 'false', 'data-ph': ph, style: opts.style || {} });
      e.textContent = value || '';
      e.addEventListener('input', () => { onInput(e.innerText.replace(/\n$/, '')); saveSoon(); });
      e.addEventListener('keydown', ev => { if (ev.key === 'Escape') e.blur(); ev.stopPropagation(); });
      return e;
    };
    function body(it) {
      switch (it.type) {
        case 'text':
          return h('div.mb-text', { style: { background: it.bg || '' } }, editable('', it.text, 'Clic para editar…', v => it.text = v));
        case 'image':
          return h('div.mb-photo',
            h('div.ph-img' + (it.src ? '' : '.empty'), { style: { backgroundImage: U.bg(it.src) } },
              !it.src && h('div.ph-empty', icon('image'), h('button.mb-btn', { onclick: () => pickImageFor(it) }, 'Subir'), h('span', 'Subir imagen')),
              it.src && h('div.ph-acts',
                h('button.mb-btn', { title: 'Cambiar imagen', onmousedown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); pickImageFor(it); } }, icon('image-up'), 'Cambiar imagen'),
                h('button.mb-btn', { title: 'Vista previa y edición (recortar, voltear)', onmousedown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); editImageFor(it); } }, icon('crop'), 'Editar'))),
            editable('ph-cap', it.photo, 'Clic para añadir pie de foto…', v => it.photo = v));
        case 'color':
          return h('div.mb-swatch', h('div.sw', { style: { background: it.color } }), h('div.hex', (it.color || '').toUpperCase()));
        case 'character': {
          const c = b.characters.find(x => x.id === it.charId);
          return h('div.mb-card',
            h('div.cimg' + (c?.image ? '' : '.empty'), { style: { backgroundImage: U.bg(c?.image) } }, h('button.mb-btn.wide', { onclick: () => pickCharacter(it) }, c ? 'Cambiar personaje' : 'Vincular personaje')),
            h('div.cfoot', h('b' + (c ? '' : '.ph'), c?.name || 'Nombre…'), h('span' + (c ? '' : '.ph'), (c?.role || 'Rol…').toUpperCase())));
        }
        case 'wiki': {
          const w = b.wiki.find(x => x.id === it.wikiId);
          const cat = w && b.wikiCategories.find(x => x.id === w.categoryId);
          return h('div.mb-card',
            h('div.cimg' + (w?.image ? '' : '.empty'), { style: { backgroundImage: U.bg(w?.image) } }, h('button.mb-btn.wide', { onclick: () => pickWiki(it) }, w ? 'Cambiar nota' : 'Vincular nota wiki')),
            h('div.cfoot', h('b' + (w ? '' : '.ph'), w?.title || 'Título Wiki…'), h('span' + (w ? '' : '.ph'), (cat?.name || 'Categoría…').toUpperCase())));
        }
        case 'quote':
          return h('div.mb-quote', h('span.qmark.open', '“'),
            editable('q-text', it.text, 'Texto de la cita…', v => it.text = v),
            h('div.q-auth', h('span', '—'), editable('', it.author, 'Autor', v => it.author = v)), h('span.qmark.close', '”'));
        case 'table':
          return h('div.mb-table', h('table', it.rows.map((row, ri) => h('tr',
            row.map((cell, ci) => h(ri === 0 ? 'th' : 'td', editable('', cell, ri === 0 ? 'Cabecera…' : 'Celda…', v => it.rows[ri][ci] = v))),
            h('td.rowdel', it.rows.length > 1 && h('button', { title: 'Eliminar fila', onclick: () => { it.rows.splice(ri, 1); save(); draw(); } }, icon('trash-2')))))));
        case 'file':
          // Vacío: se elige el archivo con un clic sin arrastrar (ver onItemDown); se puede mover como los demás
          if (!it.src) return h('div.mb-file.empty', icon('paperclip'), h('span', 'Adjuntar archivo'));
          return h('div.mb-file', h('span.fi', icon(['pdf', 'doc', 'docx', 'txt', 'md'].includes(it.ext) ? 'file-text' : ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(it.ext) ? 'file-image' : ['mp3', 'wav', 'ogg'].includes(it.ext) ? 'file-audio' : 'file')),
            h('b', it.name || 'Archivo'), h('small', (it.ext || '').toUpperCase()),
            h('button.mb-btn', { onclick: () => viewFile(it) }, 'Abrir'));
        case 'board':
          return h('div.mb-boardtile', { style: { background: it.color } }, h('span.bt-ico', icon('layout-grid')), h('small', `${(it.items || []).length} elementos`));
        case 'drawing': {
          const s = svgEl('svg', { viewBox: `0 0 ${it.vw} ${it.vh}`, preserveAspectRatio: 'none', class: 'mb-drawing' });
          for (const st of it.strokes) s.appendChild(svgEl('path', { d: st.d, stroke: st.color, 'stroke-width': st.size, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
          return s;
        }
      }
      return h('div');
    }

    /* ----- Dibujo del tablero ----- */
    function draw() {
      const list = items();
      world.querySelectorAll('.mb-item').forEach(x => x.remove());
      for (const it of [...list].sort((a, z) => (a.z || 0) - (z.z || 0))) if (it.type !== 'arrow') world.appendChild(itemEl(it));
      drawArrows();
      drawCtx();
      drawCrumbs();
      empty.style.display = list.length || drawing ? 'none' : '';
      stage.querySelector('[data-tool="draw"]')?.classList.toggle('on', !!drawing);
      U.refreshIcons(world);
    }

    function itemEl(it) {
      const isSel = sel === it.id;
      const el = h('div.mb-item.t-' + it.type + (isSel ? '.sel' : '') + (it.locked ? '.locked' : ''), {
        'data-id': it.id,
        style: { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.h + 'px', zIndex: it.z || 1, transform: `rotate(${it.rot || 0}deg)` }
      }, h('div.mb-body', body(it)));
      // Leyenda (o título del tablero)
      const capKey = it.type === 'board' ? 'title' : 'caption';
      if (isSel || it[capKey]) el.appendChild(editable('mb-cap', it[capKey], it.type === 'board' ? 'Título del tablero…' : 'Añadir leyenda…', v => { it[capKey] = v; if (it.type === 'board') drawCrumbs(); }));
      if (isSel) {
        const frame = h('div.mb-frame');
        if (!it.locked) {
          for (const c of ['nw', 'ne', 'sw', 'se']) frame.appendChild(h('span.mb-h.' + c, { onmousedown: e => startResize(e, it, c) }));
          frame.appendChild(h('button.mb-rot', { title: 'Girar (Mayús: de 15 en 15°)', onmousedown: e => startRotate(e, it, el) }, icon('rotate-cw')));
        }
        frame.appendChild(h('div.mb-acts',
          h('button', { title: it.locked ? 'Desbloquear' : 'Bloquear', onclick: () => { it.locked = !it.locked; save(); draw(); } }, icon(it.locked ? 'lock' : 'lock-open')),
          h('button', { title: 'Eliminar', disabled: !!it.locked, onclick: () => removeItem(it) }, icon('trash-2'))));
        if (it.type === 'table') frame.appendChild(h('div.mb-tbl-acts',
          h('button', { onclick: () => { it.rows.push(it.rows[0].map(() => '')); it.h += 40; save(); draw(); } }, icon('plus'), 'Fila'),
          h('button', { onclick: () => { it.rows.forEach(r => r.push('')); it.w += 110; save(); draw(); } }, icon('plus'), 'Col')));
        el.appendChild(frame);
      }
      el.addEventListener('mousedown', e => onItemDown(e, it));
      el.addEventListener('contextmenu', e => contextMenu(e, it));
      el.addEventListener('dblclick', e => onItemDbl(e, it));
      return el;
    }

    function onItemDown(e, it) {
      if (e.button !== 0 || drawing) return;
      const t = e.target;
      if (t.closest('.mb-h, .mb-rot, .mb-acts, .mb-tbl-acts, .mb-btn, .rowdel')) { e.stopPropagation(); return; }
      const pickOnClick = it.type === 'file' && !it.src && !!t.closest('.mb-file.empty');
      const editing = t.closest('[contenteditable]');
      const was = sel === it.id;
      if (editing && was) { e.stopPropagation(); return; } // editar el texto del elemento seleccionado
      e.preventDefault(); e.stopPropagation();
      if (!was) { sel = it.id; it.z = topZ() + 1; draw(); }
      if (it.locked) return;
      const ox = it.x, oy = it.y, k = T().k;
      let moved = false;
      UI.dragMove(e, {
        onMove: (dx, dy) => {
          if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
          it.x = Math.round(ox + dx / k); it.y = Math.round(oy + dy / k);
          const node = world.querySelector(`.mb-item[data-id="${it.id}"]`);
          if (node) { node.style.left = it.x + 'px'; node.style.top = it.y + 'px'; }
        },
        onEnd: () => { if (moved) save(); else if (pickOnClick) pickFileFor(it); else if (was && editing) focusEdit(it.id, t.closest('[contenteditable]')); }
      });
    }
    function onItemDbl(e, it) {
      if (e.target.closest('[contenteditable]')) return;
      if (it.type === 'board') return openBoard(it);
      if (it.type === 'image' && it.src) return editImageFor(it);
      if (it.type === 'color') return pickColor(it);
      if (it.type === 'character') return it.charId ? App.go({ name: 'characters', bookId: b.id, id: it.charId }) : pickCharacter(it);
      if (it.type === 'wiki') return it.wikiId ? App.go({ name: 'wiki', bookId: b.id, id: it.wikiId }) : pickWiki(it);
      if (it.type === 'file' && it.src) return viewFile(it);
    }
    /** Visor del archivo adjunto a pantalla completa (imagen, PDF, audio, vídeo o texto). */
    async function viewFile(it) {
      const ext = (it.ext || '').toLowerCase();
      const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain', md: 'text/plain' };
      const stage = h('div.mb-fv-stage', h('p.muted.italic', 'Cargando…'));
      let url = null;
      const m = UI.modal({ head: false, cls: 'mb-fileview', body: h('div.mb-fv',
        h('div.mb-fv-head', h('span.mb-fv-name', it.name || 'Archivo'),
          h('button.btn.sm.ghost', { onclick: () => window.native.openMedia(it.src) }, icon('external-link'), 'Abrir con otra app'),
          h('button.mb-fv-x', { title: 'Cerrar', onclick: () => m.close() }, icon('x'))),
        stage), onClose: () => url && setTimeout(() => URL.revokeObjectURL(url), 1000) });
      U.refreshIcons(m.box);
      try {
        const raw = await Silhouette.blobOf(it.src);
        const blob = MIME[ext] ? new Blob([raw], { type: MIME[ext] }) : raw;
        url = URL.createObjectURL(blob);
        let view;
        if (MIME[ext]?.startsWith('image/')) view = h('img', { src: url, alt: it.name || '' });
        else if (ext === 'pdf') view = h('iframe', { src: url + '#toolbar=1&view=FitH', title: it.name || 'PDF' });
        else if (MIME[ext]?.startsWith('audio/')) view = h('div.mb-fv-audio', h('span.fi', icon('file-audio')), h('audio', { src: url, controls: true }));
        else if (MIME[ext]?.startsWith('video/')) view = h('video', { src: url, controls: true });
        else if (ext === 'txt' || ext === 'md') view = h('pre.mb-fv-text', await blob.text());
        else view = h('div.mb-fv-none', h('span.fi', icon('file')), h('p', 'Este tipo de archivo no tiene vista previa.'), h('button.btn.primary', { onclick: () => window.native.openMedia(it.src) }, icon('external-link'), 'Abrir con otra app'));
        stage.replaceChildren(view); U.refreshIcons(stage);
      } catch { stage.replaceChildren(h('p.muted.italic', 'No se pudo abrir el archivo.')); }
    }
    function focusEdit(id, target) {
      const node = world.querySelector(`.mb-item[data-id="${id}"]`);
      const ed = target && node?.contains(target) ? target : node?.querySelector('.mb-body .mb-edit');
      if (!ed) return;
      ed.focus();
      const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }

    /* ----- Redimensionar (esquinas, respetando el giro) y girar libremente ----- */
    function startResize(e, it, corner) {
      e.preventDefault(); e.stopPropagation();
      const sx = corner.includes('e') ? 1 : -1, sy = corner.includes('s') ? 1 : -1;
      const th = (it.rot || 0) * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th);
      const w0 = it.w, h0 = it.h, k = T().k, ratio = h0 / w0;
      const cx = it.x + w0 / 2, cy = it.y + h0 / 2;
      // Esquina opuesta (fija) en coordenadas del lienzo
      const ox = cx + cos * (-sx * w0 / 2) - sin * (-sy * h0 / 2), oy = cy + sin * (-sx * w0 / 2) + cos * (-sy * h0 / 2);
      const min = it.type === 'drawing' ? 30 : 80;
      UI.dragMove(e, {
        onMove: (dx, dy, ev) => {
          const lx = (dx * cos + dy * sin) / k, ly = (-dx * sin + dy * cos) / k;
          let w = Math.max(min, w0 + sx * lx), hh = Math.max(min * .6, h0 + sy * ly);
          if (ev.shiftKey || it.type === 'image' || it.type === 'drawing') hh = Math.max(min * .6, w * ratio);
          const ncx = ox + cos * (sx * w / 2) - sin * (sy * hh / 2), ncy = oy + sin * (sx * w / 2) + cos * (sy * hh / 2);
          Object.assign(it, { w: Math.round(w), h: Math.round(hh), x: Math.round(ncx - w / 2), y: Math.round(ncy - hh / 2) });
          const node = world.querySelector(`.mb-item[data-id="${it.id}"]`);
          if (node) Object.assign(node.style, { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.h + 'px' });
        },
        onEnd: () => save()
      });
    }
    function startRotate(e, it) {
      e.preventDefault(); e.stopPropagation();
      const node = world.querySelector(`.mb-item[data-id="${it.id}"]`);
      const r = node.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      UI.dragMove(e, {
        onMove: (_dx, _dy, ev) => {
          let a = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI + 90;
          if (ev.shiftKey) a = Math.round(a / 15) * 15;
          it.rot = Math.round(((a % 360) + 360) % 360);
          node.style.transform = `rotate(${it.rot}deg)`;
        },
        onEnd: () => save()
      });
    }
    /* ----- Portapapeles y orden de capas ----- */
    function copyItem(it) { clipboard.item = JSON.parse(JSON.stringify(it)); UI.toast('Elemento copiado'); }
    function cutItem(it) { if (it.locked) return UI.toast('Desbloquéalo para cortarlo', 'err'); clipboard.item = JSON.parse(JSON.stringify(it)); removeItem(it, true); UI.toast('Elemento cortado'); }
    function pasteItem(at) {
      if (!clipboard.item) return;
      const it = JSON.parse(JSON.stringify(clipboard.item));
      const reid = x => { x.id = U.uid(); (x.items || []).forEach(reid); };
      reid(it);
      const p = at || centerWorld();
      if (it.type === 'arrow') { const dx = p.x - (it.x1 + it.x2) / 2, dy = p.y - (it.y1 + it.y2) / 2; it.x1 += dx; it.x2 += dx; it.y1 += dy; it.y2 += dy; }
      else { it.x = Math.round(p.x - it.w / 2); it.y = Math.round(p.y - it.h / 2); }
      it.z = topZ() + 1; it.locked = false;
      items().push(it); sel = it.id; save(); UI.sound('create'); draw();
    }
    const toFront = it => { it.z = topZ() + 1; save(); draw(); };
    const toBack = it => { const min = Math.min(...items().map(i => i.z || 1)); if (min <= 1) items().forEach(i => { if (i !== it) i.z = (i.z || 1) + 1; }); it.z = Math.max(0, Math.min(...items().filter(i => i !== it).map(i => i.z || 1), 2) - 1); save(); draw(); };
    function contextMenu(e, it) {
      e.preventDefault(); e.stopPropagation();
      if (drawing) return;
      const at = toWorld(e.clientX, e.clientY);
      if (it && sel !== it.id) { sel = it.id; draw(); }
      const anchor = h('div', { style: { position: 'fixed', left: e.clientX + 'px', top: e.clientY + 'px', width: '1px', height: '1px' } });
      document.body.appendChild(anchor);
      const list = it ? [
        { label: 'Traer al frente', icon: 'bring-to-front', onclick: () => toFront(it) },
        { label: 'Enviar al fondo', icon: 'send-to-back', onclick: () => toBack(it) },
        '-',
        { label: 'Copiar', icon: 'copy', onclick: () => copyItem(it) },
        { label: 'Cortar', icon: 'scissors', onclick: () => cutItem(it) },
        { label: 'Pegar', icon: 'clipboard-paste', onclick: () => pasteItem(at) },
        { label: 'Duplicar', icon: 'copy-plus', onclick: () => { copyItem(it); pasteItem({ x: (it.type === 'arrow' ? (it.x1 + it.x2) / 2 : it.x + it.w / 2) + 30, y: (it.type === 'arrow' ? (it.y1 + it.y2) / 2 : it.y + it.h / 2) + 30 }); } },
        '-',
        { label: it.locked ? 'Desbloquear' : 'Bloquear', icon: it.locked ? 'lock-open' : 'lock', onclick: () => { it.locked = !it.locked; save(); draw(); } },
        { label: 'Eliminar', icon: 'trash-2', onclick: () => removeItem(it) }
      ] : [{ label: 'Pegar', icon: 'clipboard-paste', onclick: () => pasteItem(at) }];
      if (!it && !clipboard.item) { anchor.remove(); return; }
      UI.menu(anchor, list, { plain: true });
      setTimeout(() => anchor.remove(), 0);
    }
    function removeItem(it, silent) {
      if (it.locked) return;
      const list = items(); list.splice(list.indexOf(it), 1);
      sel = null; save(); if (!silent) UI.sound('delete'); draw();
    }
    function pickColor(it) {
      const anchorEl = world.querySelector(`.mb-item[data-id="${it.id}"]`);
      Views.moodboard.colorPicker(it.color, c => { it.color = c; save(); draw(); }, c => {
        const n = world.querySelector(`.mb-item[data-id="${it.id}"]`);
        if (n) { n.querySelector('.sw').style.background = c; n.querySelector('.hex').textContent = c.toUpperCase(); }
      }, anchorEl);
    }

    /* ----- Flechas ----- */
    function drawArrows() {
      world.querySelectorAll('.mb-arrows').forEach(x => x.remove());
      for (const it of items().filter(x => x.type === 'arrow')) {
        const isSel = sel === it.id;
        const arrows = svgEl('svg', { class: 'mb-arrows', width: 1, height: 1 });
        arrows.style.zIndex = it.z || 1;
        arrows.dataset.id = it.id;
        world.appendChild(arrows);
        const defs = svgEl('defs'); arrows.appendChild(defs);
        const g = svgEl('g', { class: 'mb-arrow' + (isSel ? ' sel' : '') });
        const mk = (id, dir) => { const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: dir }); m.appendChild(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: it.color })); defs.appendChild(m); };
        if (it.end) mk('ae' + it.id, 'auto');
        if (it.start) mk('as' + it.id, 'auto-start-reverse');
        const dash = it.dash === 'dashed' ? `${it.width * 3} ${it.width * 2.2}` : it.dash === 'dotted' ? `0.1 ${it.width * 2.2}` : null;
        const line = svgEl('line', { x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, stroke: it.color, 'stroke-width': it.width, 'stroke-linecap': 'round', 'stroke-dasharray': dash, 'marker-end': it.end ? `url(#ae${it.id})` : null, 'marker-start': it.start ? `url(#as${it.id})` : null });
        const hit = svgEl('line', { x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, stroke: 'transparent', 'stroke-width': Math.max(16, it.width + 12), class: 'hit' });
        g.append(line, hit);
        hit.addEventListener('contextmenu', e => contextMenu(e, it));
        const mx = (it.x1 + it.x2) / 2, my = (it.y1 + it.y2) / 2;
        if (it.label) {
          const t = svgEl('text', { x: mx, y: my - it.width - 8, 'text-anchor': 'middle', class: 'mb-arrow-label', fill: it.color }); t.textContent = it.label;
          g.appendChild(t);
        }
        hit.addEventListener('mousedown', e => {
          if (drawing) return;
          e.stopPropagation(); e.preventDefault();
          if (sel !== it.id) { sel = it.id; it.z = topZ() + 1; draw(); }
          if (it.locked) return;
          const o = { ...it }, k = T().k;
          let moved = false;
          UI.dragMove(e, { onMove: (dx, dy) => { moved = true; Object.assign(it, { x1: o.x1 + dx / k, y1: o.y1 + dy / k, x2: o.x2 + dx / k, y2: o.y2 + dy / k }); drawArrows(); }, onEnd: () => moved && save() });
        });
        if (isSel) {
          for (const end of [1, 2]) {
            const c = svgEl('circle', { cx: it['x' + end], cy: it['y' + end], r: 9, class: 'mb-end' });
            c.addEventListener('mousedown', e => {
              e.stopPropagation(); e.preventDefault();
              if (it.locked) return;
              UI.dragMove(e, { onMove: (_dx, _dy, ev) => { const p = toWorld(ev.clientX, ev.clientY); it['x' + end] = p.x; it['y' + end] = p.y; drawArrows(); }, onEnd: () => save() });
            });
            g.appendChild(c);
          }
          // Bloquear / eliminar sobre el centro de la flecha
          const fo = svgEl('foreignObject', { x: mx - 36, y: my - 58, width: 72, height: 34 });
          const acts = h('div.mb-acts.inline',
            h('button', { title: it.locked ? 'Desbloquear' : 'Bloquear', onclick: () => { it.locked = !it.locked; save(); draw(); } }, icon(it.locked ? 'lock' : 'lock-open')),
            h('button', { title: 'Eliminar', onclick: () => removeItem(it) }, icon('trash-2')));
          fo.appendChild(acts); g.appendChild(fo);
          U.refreshIcons(acts);
        }
        arrows.appendChild(g);
      }
    }

    /* ----- Barra contextual superior ----- */
    const dot = (color, on, onclick, title) => h('button.mb-dot' + (on ? '.on' : ''), { title: title || color, style: { background: color }, onclick });
    const customDot = (value, onpick) => {
      const inp = h('input', { type: 'color', value: value && value.startsWith('#') ? value : '#a0472f', oninput: e => onpick(e.target.value, false), onchange: e => onpick(e.target.value, true) });
      return h('label.mb-dot.custom', { title: 'Color personalizado' }, icon('palette'), inp);
    };
    const sep = () => h('span.mb-sep');
    function drawCtx() {
      ctx.innerHTML = '';
      if (drawing) { ctx.classList.remove('hidden'); ctx.appendChild(drawBar()); U.refreshIcons(ctx); return; }
      const it = sel && find(sel);
      if (!it) { ctx.classList.add('hidden'); return; }
      ctx.classList.remove('hidden');
      const redraw = () => { save(); draw(); };
      if (it.type === 'text') {
        ctx.append(h('button.mb-dot.none' + (!it.bg ? '.on' : ''), { title: 'Sin fondo', onclick: () => { it.bg = ''; redraw(); } }),
          ...NOTE.map(c => dot(c, it.bg === c, () => { it.bg = c; redraw(); })),
          customDot(it.bg, (c, done) => { it.bg = c; const n = world.querySelector(`.mb-item[data-id="${it.id}"] .mb-text`); if (n) n.style.background = c; if (done) redraw(); }));
      } else if (it.type === 'board') {
        ctx.append(...BOARD.map(c => dot(c, it.color === c, () => { it.color = c; redraw(); })),
          sep(), h('button.mb-tbtn', { title: 'Abrir tablero', onclick: () => openBoard(it) }, icon('layout-grid')));
      } else if (it.type === 'color') {
        ctx.append(h('button.mb-tbtn', { title: 'Elegir color', onclick: () => pickColor(it) }, icon('pipette')),
          h('input.mb-hex', { value: (it.color || '').toUpperCase(), maxlength: 7, onchange: e => { const v = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) { it.color = v; redraw(); } } }));
      } else if (it.type === 'arrow') {
        ctx.append(...INK.map(c => dot(c, it.color === c, () => { it.color = c; redraw(); })),
          customDot(it.color, (c, done) => { it.color = c; drawArrows(); if (done) redraw(); }), sep(),
          ...[2, 4, 7].map(w => h('button.mb-tbtn' + (it.width === w ? '.on' : ''), { title: 'Grosor ' + w, onclick: () => { it.width = w; redraw(); } }, h('span.thick', { style: { height: w + 'px' } }))), sep(),
          ...[['solid', 'Continua'], ['dashed', 'Discontinua'], ['dotted', 'Punteada']].map(([d, t]) => h('button.mb-tbtn' + (it.dash === d ? '.on' : ''), { title: t, onclick: () => { it.dash = d; redraw(); } }, h('span.dash.' + d))), sep(),
          h('button.mb-tbtn' + (it.start ? '.on' : ''), { title: 'Punta al inicio', onclick: () => { it.start = !it.start; redraw(); } }, icon('arrow-left')),
          h('button.mb-tbtn' + (it.end ? '.on' : ''), { title: 'Punta al final', onclick: () => { it.end = !it.end; redraw(); } }, icon('arrow-right')), sep(),
          h('label.mb-label', icon('type'), h('input', { value: it.label || '', placeholder: 'Añadir etiqueta…', oninput: e => { it.label = e.target.value; drawArrows(); saveSoon(); } })));
      } else if (it.type === 'image') {
        ctx.append(h('button.mb-tbtn.wide', { onclick: () => pickImageFor(it) }, icon('upload'), it.src ? 'Cambiar imagen' : 'Subir imagen'), it.src && h('button.mb-tbtn.wide', { onclick: () => editImageFor(it) }, icon('crop'), 'Editar'));
      } else if (it.type === 'character') {
        ctx.append(h('button.mb-tbtn.wide', { onclick: () => pickCharacter(it) }, icon('users'), it.charId ? 'Cambiar personaje' : 'Vincular personaje'));
      } else if (it.type === 'wiki') {
        ctx.append(h('button.mb-tbtn.wide', { onclick: () => pickWiki(it) }, icon('globe'), it.wikiId ? 'Cambiar nota' : 'Vincular nota wiki'));
      } else if (it.type === 'file') {
        ctx.append(h('button.mb-tbtn.wide', { onclick: () => pickFileFor(it) }, icon('paperclip'), it.src ? 'Reemplazar archivo' : 'Adjuntar archivo'));
      } else { ctx.classList.add('hidden'); return; }
      U.refreshIcons(ctx);
    }

    /* ----- Modo dibujo ----- */
    const overlay = svgEl('svg', { class: 'mb-draw-layer' });
    function startDrawing() {
      sel = null;
      drawing = { tool: 'pen', color: INK[0], size: 6, strokes: [], undo: [], redo: [] };
      stage.classList.add('drawing');
      stage.appendChild(overlay);
      renderStrokes(); draw();
    }
    function stopDrawing(accept) {
      if (accept && drawing.strokes.length) {
        const pts = drawing.strokes.flatMap(s => s.pts.map(p => [p[0], p[1], s.size]));
        const minX = Math.min(...pts.map(p => p[0] - p[2])), minY = Math.min(...pts.map(p => p[1] - p[2]));
        const maxX = Math.max(...pts.map(p => p[0] + p[2])), maxY = Math.max(...pts.map(p => p[1] + p[2]));
        const vw = Math.max(10, maxX - minX), vh = Math.max(10, maxY - minY);
        const strokes = drawing.strokes.map(s => ({ color: s.color, size: s.size, d: s.pts.map((p, i) => (i ? 'L' : 'M') + (p[0] - minX).toFixed(1) + ' ' + (p[1] - minY).toFixed(1)).join(' ') + (s.pts.length === 1 ? ' l0.1 0' : '') }));
        items().push({ id: U.uid(), type: 'drawing', x: Math.round(minX), y: Math.round(minY), w: Math.round(vw), h: Math.round(vh), vw, vh, rot: 0, z: topZ() + 1, caption: '', strokes });
        save(); UI.sound('success');
      }
      drawing = null; overlay.remove(); stage.classList.remove('drawing'); draw();
    }
    function renderStrokes() {
      const t = T();
      overlay.innerHTML = '';
      const g = svgEl('g', { transform: `translate(${t.x},${t.y}) scale(${t.k})` });
      for (const s of drawing.strokes) g.appendChild(svgEl('path', { d: s.pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ') + (s.pts.length === 1 ? ' l0.1 0' : ''), stroke: s.color, 'stroke-width': s.size, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      overlay.appendChild(g);
    }
    const snapshot = () => { drawing.undo.push(JSON.stringify(drawing.strokes)); drawing.redo = []; };
    overlay.addEventListener('mousedown', e => {
      if (!drawing || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      snapshot();
      const eraseAt = p => { const before = drawing.strokes.length; drawing.strokes = drawing.strokes.filter(s => !s.pts.some(q => Math.hypot(q[0] - p.x, q[1] - p.y) < drawing.size + s.size / 2)); if (before !== drawing.strokes.length) renderStrokes(); };
      if (drawing.tool === 'eraser') { eraseAt(toWorld(e.clientX, e.clientY)); UI.dragMove(e, { onMove: (_dx, _dy, ev) => eraseAt(toWorld(ev.clientX, ev.clientY)), onEnd: drawCtx }); return; }
      const p0 = toWorld(e.clientX, e.clientY);
      const st = { color: drawing.color, size: drawing.size, pts: [[+p0.x.toFixed(1), +p0.y.toFixed(1)]] };
      drawing.strokes.push(st); renderStrokes();
      UI.dragMove(e, { onMove: (_dx, _dy, ev) => { const p = toWorld(ev.clientX, ev.clientY); st.pts.push([+p.x.toFixed(1), +p.y.toFixed(1)]); renderStrokes(); }, onEnd: drawCtx });
    });
    function drawBar() {
      const d = drawing;
      const size = h('input', { type: 'range', min: 1, max: 40, value: d.size, oninput: e => { d.size = +e.target.value; num.textContent = d.size; } });
      const num = h('span.mb-num', String(d.size));
      return h('div.mb-drawbar',
        h('button.mb-tbtn' + (d.tool === 'pen' ? '.on' : ''), { title: 'Lápiz', onclick: () => { d.tool = 'pen'; drawCtx(); } }, icon('pencil')),
        h('button.mb-tbtn' + (d.tool === 'eraser' ? '.on' : ''), { title: 'Borrador', onclick: () => { d.tool = 'eraser'; drawCtx(); } }, icon('eraser')), sep(),
        ...INK.map(c => h('button.mb-dot.big' + (d.color === c && d.tool === 'pen' ? '.on' : ''), { style: { background: c }, onclick: () => { d.color = c; d.tool = 'pen'; drawCtx(); } })),
        // Más colores: el mismo selector (Cuadrícula / Espectro / Reguladores) que la muestra de color
        h('button.mb-dot.big.custom' + (!INK.includes(d.color) && d.tool === 'pen' ? '.on' : ''), {
          title: 'Más colores', style: !INK.includes(d.color) ? { background: d.color } : {},
          onclick: e => colorPicker(d.color, c => { d.color = c; d.tool = 'pen'; drawCtx(); }, null, e.currentTarget)
        }, INK.includes(d.color) && icon('palette')), sep(),
        size, num, sep(),
        h('button.mb-tbtn', { title: 'Deshacer (Ctrl+Z)', disabled: !d.undo.length, onclick: undoDraw }, icon('undo-2')),
        h('button.mb-tbtn', { title: 'Rehacer (Ctrl+Mayús+Z)', disabled: !d.redo.length, onclick: redoDraw }, icon('redo-2')),
        h('button.mb-tbtn', { title: 'Borrar todo el dibujo', disabled: !d.strokes.length, onclick: () => { snapshot(); d.strokes = []; renderStrokes(); drawCtx(); } }, icon('trash-2')), sep(),
        h('button.mb-tbtn.mb-accept', { title: 'Aceptar el dibujo', onclick: () => stopDrawing(true) }, icon('check')),
        h('button.mb-tbtn', { title: 'Cancelar', onclick: () => stopDrawing(false) }, icon('x')));
    }

    /* ----- Tableros anidados ----- */
    function openBoard(it) { S.path = [...S.path, it.id]; sel = null; UI.sound('page'); draw(); applyT(); if (!T().fitted) { T().fitted = true; fit(); } }
    function drawCrumbs() {
      crumbsBox.innerHTML = '';
      const { crumbs } = current();
      if (crumbs.length < 2) { crumbsBox.classList.add('hidden'); return; }
      crumbsBox.classList.remove('hidden');
      crumbs.forEach((c, i) => {
        if (i) crumbsBox.appendChild(h('span.cr-sep', icon('chevron-right')));
        if (i && i === crumbs.length - 1) {
          // Tablero actual: el nombre se edita aquí mismo
          const boardIt = (() => { let list = mb.items, it = null; for (const id of c.path) { it = list.find(x => x.id === id); list = it?.items || []; } return it; })();
          const name = h('span.cr-name', { contenteditable: 'true', spellcheck: 'false', 'data-ph': 'Tablero sin título', title: 'Clic para cambiar el nombre' });
          name.textContent = boardIt?.title || '';
          name.addEventListener('input', () => { if (boardIt) { boardIt.title = name.innerText.trim(); saveSoon(); } });
          name.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); name.blur(); } e.stopPropagation(); });
          crumbsBox.appendChild(h('span.cr.on', icon('layout-grid'), name));
        } else crumbsBox.appendChild(h('button.cr' + (i === crumbs.length - 1 ? '.on' : ''), { onclick: () => { if (i === crumbs.length - 1) return; S.path = c.path; sel = null; UI.sound('page'); draw(); applyT(); } }, icon(i ? 'layout-grid' : 'house'), c.title));
      });
      U.refreshIcons(crumbsBox);
    }

    /* ----- Pan, zoom y encuadre ----- */
    stage.addEventListener('mousedown', e => {
      if (e.button !== 0 || drawing || e.target.closest('.mb-ctx, .mb-crumbs, .mb-tools, .mb-zoom')) return;
      if (sel) { sel = null; draw(); }
      if (document.activeElement?.isContentEditable) document.activeElement.blur();
      const t = T(), ox = t.x, oy = t.y;
      stage.classList.add('panning');
      UI.dragMove(e, { onMove: (dx, dy) => { t.x = ox + dx; t.y = oy + dy; applyT(); }, onEnd: () => stage.classList.remove('panning') });
    });
    stage.addEventListener('wheel', e => {
      if (e.target.closest('.mb-ctx, .mb-table')) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect(), t = T();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = U.clamp(t.k * (e.deltaY < 0 ? 1.1 : 0.9), 0.2, 3);
      t.x = mx - (mx - t.x) * (k / t.k); t.y = my - (my - t.y) * (k / t.k); t.k = k;
      applyT(); if (drawing) renderStrokes();
    }, { passive: false });
    const zoom = f => { const r = stage.getBoundingClientRect(), t = T(); const k = U.clamp(t.k * f, 0.2, 3); t.x = r.width / 2 - (r.width / 2 - t.x) * (k / t.k); t.y = r.height / 2 - (r.height / 2 - t.y) * (k / t.k); t.k = k; applyT(); if (drawing) renderStrokes(); };
    const bounds = () => {
      const list = items();
      if (!list.length) return null;
      const xs = [], ys = [];
      for (const it of list) {
        if (it.type === 'arrow') { xs.push(it.x1, it.x2); ys.push(it.y1, it.y2); }
        else { const pad = (it.rot ? Math.max(it.w, it.h) * .25 : 0) + 30; xs.push(it.x - pad, it.x + it.w + pad); ys.push(it.y - pad, it.y + it.h + pad + (it.caption || it.title ? 30 : 0)); }
      }
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    };
    function fit(padding = 60) {
      const bb = bounds(), r = stage.getBoundingClientRect(), t = T();
      if (!bb) { t.x = 40; t.y = 30; t.k = 1; applyT(); return; }
      t.k = U.clamp(Math.min((r.width - padding * 2) / bb.w, (r.height - padding * 2) / bb.h), 0.2, 1.4);
      t.x = r.width / 2 - (bb.x + bb.w / 2) * t.k; t.y = r.height / 2 - (bb.y + bb.h / 2) * t.k;
      applyT();
    }

    /* ----- Soltar archivos ----- */
    stage.addEventListener('contextmenu', e => { if (!e.target.closest('.mb-item, .mb-ctx, .mb-tools, .mb-zoom, .mb-crumbs')) contextMenu(e, null); });
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', e => { e.preventDefault(); const files = [...e.dataTransfer.files]; if (files.length) addFiles(files, toWorld(e.clientX, e.clientY)); });

    /* ----- Teclado ----- */
    const undoDraw = () => { if (!drawing?.undo.length) return; drawing.redo.push(JSON.stringify(drawing.strokes)); drawing.strokes = JSON.parse(drawing.undo.pop()); renderStrokes(); drawCtx(); };
    const redoDraw = () => { if (!drawing?.redo.length) return; drawing.undo.push(JSON.stringify(drawing.strokes)); drawing.strokes = JSON.parse(drawing.redo.pop()); renderStrokes(); drawCtx(); };
    const onKey = e => {
      const typing = document.activeElement?.isContentEditable || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if (typing) return;
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if (drawing && mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redoDraw(); else undoDraw(); return; }
      if (drawing && mod && key === 'y') { e.preventDefault(); redoDraw(); return; }
      if (!drawing && mod && sel && (key === 'c' || key === 'x')) { e.preventDefault(); const it = find(sel); if (it) (key === 'c' ? copyItem : cutItem)(it); return; }
      if (!drawing && mod && key === 'v' && clipboard.item) { e.preventDefault(); pasteItem(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { const it = find(sel); if (it) removeItem(it); }
      if (e.key === 'Escape') { if (drawing) stopDrawing(false); else if (sel) { sel = null; draw(); } }
    };
    document.addEventListener('keydown', onKey);

    /* ----- Limpiar y exportar ----- */
    function clearAll() {
      let m;
      m = UI.modal({ head: false, size: 'sm', cls: 'mb-confirm', body: h('div',
        h('div.mbc-head', h('span.mbc-ic', icon('trash-2')), h('h2', '¿Limpiar lienzo?'), h('button.icon-btn', { onclick: () => m.close() }, icon('x'))),
        h('p', `¿Estás seguro de que quieres limpiar todo ${S.path.length ? 'este tablero' : 'el moodboard'}? Esto no se puede deshacer.`),
        h('div.mbc-foot', h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn.mbc-danger', { onclick: () => { items().splice(0); sel = null; save(); UI.sound('delete'); m.close(); draw(); } }, icon('trash-2'), 'Eliminar todo'))) });
      U.refreshIcons(m.box);
    }
    function exportDialog() {
      let m;
      const opt = (fmt, title, desc) => h('button.mbx-opt', { onclick: () => { m.close(); exportAs(fmt); } }, h('span.mbx-ic', icon('file-down')), h('div', h('b', title), h('span', desc)));
      m = UI.modal({ title: 'Exportar Moodboard', size: 'sm', cls: 'mb-export', body: h('div',
        h('p.mbx-sub', 'Elige un formato y después la carpeta donde quieres guardar el archivo.'),
        opt('png', 'PNG', 'Alta calidad, soporta transparencia'), opt('jpg', 'JPG', 'Tamaño de archivo reducido, universal'), opt('pdf', 'PDF', 'Formato documento, listo para imprimir')) });
      U.refreshIcons(m.box);
    }
    async function exportAs(fmt) {
      if (!items().length) return UI.toast('El lienzo está vacío', 'err');
      const t = T(), saved = { ...t }, wasSel = sel;
      sel = null; draw();
      stage.classList.add('exporting');
      fit(40);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))));
      const r = stage.getBoundingClientRect();
      let png;
      try { png = await window.native.captureRect({ x: r.left, y: r.top, width: r.width, height: r.height }); }
      finally { stage.classList.remove('exporting'); Object.assign(t, saved); applyT(); sel = wasSel; draw(); }
      const title = (current().crumbs.at(-1).title === 'Moodboard' ? `Moodboard - ${b.title}` : current().crumbs.at(-1).title).replace(/[\\/:*?"<>|]/g, '');
      let res;
      if (fmt === 'png') res = await window.native.saveAs(png, title + '.png', 'Imagen PNG', ['png']);
      else if (fmt === 'jpg') {
        const img = new Image(); img.src = png; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        const g2 = cv.getContext('2d'); g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, cv.width, cv.height); g2.drawImage(img, 0, 0);
        res = await window.native.saveAs(cv.toDataURL('image/jpeg', 0.92), title + '.jpg', 'Imagen JPG', ['jpg', 'jpeg']);
      } else {
        const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:0}html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100vh}</style></head><body><img src="${png}"></body></html>`;
        res = await window.native.exportPdf(html, title + '.pdf', { landscape: true });
      }
      if (res?.ok) { UI.sound('success'); UI.toast(`Guardado: ${res.filePath.split(/[\\/]/).pop()}`); }
      else if (res?.error) UI.toast('No se pudo exportar el moodboard', 'err');
    }

    /* ----- Herramientas (derecha) y zoom (izquierda) ----- */
    const tools = h('div.mb-tools',
      TOOLS.map(([type, ic, label]) => h('button.mb-tool' + (type === 'draw' && drawing ? '.on' : ''), { title: label, 'data-tool': type, onclick: () => {
        if (drawing) { const wasDrawing = true; stopDrawing(true); if (type === 'draw' && wasDrawing) return; }
        if (type === 'draw') { startDrawing(); return; }
        add(type);
      } }, icon(ic))),
      h('span.mb-tools-sep'),
      h('button.mb-tool.danger', { title: 'Limpiar lienzo', onclick: clearAll }, icon('trash-2')),
      h('button.mb-tool.primary', { title: 'Exportar', onclick: exportDialog }, icon('download')));
    const zoomBox = h('div.mb-zoom',
      h('button.icon-btn', { title: 'Acercar', onclick: () => zoom(1.2) }, icon('plus')),
      h('button.icon-btn', { title: 'Alejar', onclick: () => zoom(1 / 1.2) }, icon('minus')),
      h('button.icon-btn', { title: 'Encajar', onclick: () => fit() }, icon('scan')));
    stage.append(tools, zoomBox);

    view.classList.add('flush');
    view.appendChild(h('div.mb-page',
      UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Moodboard' }], title: 'Moodboard', help: 'moodboard',
        actions: [h('button.icon-btn', { title: 'Exportar', onclick: exportDialog }, icon('external-link'))] }),
      stage));
    draw();
    applyT();
    if (!T().fitted) { T().fitted = true; if (items().length) setTimeout(() => fit(), 30); }
    return () => { document.removeEventListener('keydown', onKey); };
  }

  /* ---------- Selector de color (Cuadrícula / Espectro / Reguladores) ---------- */
  const hex2rgb = hx => { const n = parseInt(String(hx).replace('#', ''), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(U.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase();
  const hsl2hex = (hh, ss, ll) => {
    ss /= 100; ll /= 100;
    const k = n => (n + hh / 30) % 12, a = ss * Math.min(ll, 1 - ll);
    const f = n => ll - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return rgb2hex(f(0) * 255, f(8) * 255, f(4) * 255);
  };
  const GRID_HUES = [200, 215, 240, 265, 300, 345, 8, 25, 38, 52, 66, 95];
  const GRID_LIGHT = [14, 22, 30, 38, 46, 55, 64, 73, 82];
  function colorPicker(value, onDone, onLive, anchorEl) {
    let color = /^#[0-9a-f]{6}$/i.test(value || '') ? value.toUpperCase() : '#8B4513';
    let tab = 'grid';
    const saved = () => (Store.data.savedColors ||= []);
    const body = h('div.cp-body');
    const swatch = h('div.cp-current');
    const savedBox = h('div.cp-saved');
    const set = (c, final) => { color = c.toUpperCase(); swatch.style.background = color; onLive && onLive(color); if (final) drawTab(); };
    const drawSaved = () => {
      savedBox.innerHTML = '';
      for (const c of saved()) savedBox.appendChild(h('button.cp-saved-dot', { title: c, style: { background: c }, onclick: () => set(c, true), oncontextmenu: e => { e.preventDefault(); Store.data.savedColors = saved().filter(x => x !== c); Store.commit(); drawSaved(); } }));
      savedBox.appendChild(h('button.cp-add', { title: 'Guardar este color', onclick: () => { if (!saved().includes(color)) { saved().push(color); Store.commit(); drawSaved(); } } }, icon('plus')));
      U.refreshIcons(savedBox);
    };
    const drawTab = () => {
      body.innerHTML = '';
      if (tab === 'grid') {
        const grid = h('div.cp-grid');
        for (let i = 0; i < 12; i++) { const v = Math.round(255 - i * 255 / 11); const c = rgb2hex(v, v, v); grid.appendChild(h('button.cp-cell' + (c === color ? '.on' : ''), { style: { background: c }, onclick: () => set(c, true) })); }
        for (const l of GRID_LIGHT) for (const hh of GRID_HUES) { const c = hsl2hex(hh, l < 20 ? 70 : 85, l); grid.appendChild(h('button.cp-cell' + (c === color ? '.on' : ''), { style: { background: c }, onclick: () => set(c, true) })); }
        body.appendChild(grid);
      } else if (tab === 'spectrum') {
        const cv = h('canvas.cp-spectrum', { width: 360, height: 220 });
        const g = cv.getContext('2d');
        const hue = g.createLinearGradient(0, 0, 360, 0);
        for (let i = 0; i <= 12; i++) hue.addColorStop(i / 12, `hsl(${i * 30}, 100%, 50%)`);
        g.fillStyle = hue; g.fillRect(0, 0, 360, 220);
        const shade = g.createLinearGradient(0, 0, 0, 220);
        shade.addColorStop(0, 'rgba(255,255,255,1)'); shade.addColorStop(.5, 'rgba(255,255,255,0)'); shade.addColorStop(.5, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,1)');
        g.fillStyle = shade; g.fillRect(0, 0, 360, 220);
        // Marcador circular: muestra qué punto del espectro está seleccionado
        const mark = h('span.cp-mark');
        const moveMark = (x, y) => { mark.style.left = (x / 360 * 100) + '%'; mark.style.top = (y / 220 * 100) + '%'; mark.style.background = color; };
        const pick = ev => { const r = cv.getBoundingClientRect(); const x = U.clamp((ev.clientX - r.left) * 360 / r.width, 0, 359), y = U.clamp((ev.clientY - r.top) * 220 / r.height, 0, 219); const d = g.getImageData(x, y, 1, 1).data; set(rgb2hex(d[0], d[1], d[2])); moveMark(x, y); };
        cv.addEventListener('mousedown', ev => { pick(ev); UI.dragMove(ev, { onMove: (_a, _b, e2) => pick(e2) }); });
        body.appendChild(h('div.cp-spec-wrap', cv, mark));
        // Posición inicial a partir del tono y la luminosidad del color actual
        { const [r0, g0, b0] = hex2rgb(color).map(v => v / 255); const mx = Math.max(r0, g0, b0), mn = Math.min(r0, g0, b0), dd = mx - mn;
          let hu = 0; if (dd) hu = mx === r0 ? ((g0 - b0) / dd) % 6 : mx === g0 ? (b0 - r0) / dd + 2 : (r0 - g0) / dd + 4;
          hu = (hu * 60 + 360) % 360; const li = (mx + mn) / 2;
          moveMark(U.clamp(hu, 0, 359), U.clamp((1 - li) * 220, 0, 219)); }
      } else {
        // Reguladores: cada barra muestra el degradado de su canal con los otros dos fijos
        const [r, g2, b2] = hex2rgb(color);
        const vals = { r, g: g2, b: b2 };
        const hexIn = h('input.cp-hex2', { value: color.slice(1), maxlength: 7, spellcheck: false, onchange: e => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) set(v, true); else e.target.value = color.slice(1); } });
        const rows = [];
        const paint = () => {
          const c = rgb2hex(vals.r, vals.g, vals.b);
          for (const { k, inp, num } of rows) {
            const at = v => rgb2hex(k === 'r' ? v : vals.r, k === 'g' ? v : vals.g, k === 'b' ? v : vals.b);
            inp.style.setProperty('--track', `linear-gradient(90deg, ${at(0)}, ${at(255)})`);
            inp.style.setProperty('--thumb', c);
            num.textContent = vals[k];
          }
          hexIn.value = c.slice(1);
          return c;
        };
        const row = (k, label) => {
          const num = h('span.cp-num2');
          const inp = h('input.cp-range2', { type: 'range', min: 0, max: 255, value: vals[k], oninput: e => { vals[k] = +e.target.value; set(paint()); } });
          rows.push({ k, inp, num });
          return h('div.cp-slider2', h('span.cp-lbl2', label), h('div.cp-srow', inp, num));
        };
        body.append(h('div.cp-sliders', row('r', 'Rojo'), row('g', 'Verde'), row('b', 'Azul'),
          h('label.cp-hexrow', h('span', 'No. hexadecimal para sRGB'), hexIn)));
        paint();
      }
    };
    const tabs = UI.seg([{ value: 'grid', label: 'Cuadrícula' }, { value: 'spectrum', label: 'Espectro' }, { value: 'sliders', label: 'Reguladores' }], tab, v => { tab = v; drawTab(); }, 'cp-tabs');
    const eyedrop = h('button.cp-eye', { title: 'Cuentagotas', onclick: async () => {
      if (!window.EyeDropper) return UI.toast('El cuentagotas no está disponible', 'err');
      try { const r = await new window.EyeDropper().open(); set(r.sRGBHex, true); } catch { /* cancelado */ }
    } }, icon('pipette'));
    // Panel flotante junto al elemento, sin fondo ni desenfoque (el cuentagotas toma el color real)
    document.querySelectorAll('.cpick-pop').forEach(x => x.remove());
    // El color solo se asigna con la palomita; cerrar de otro modo (clic fuera o Esc) lo descarta
    let closed = false;
    const original = color;
    const close = (apply = false) => {
      if (closed) return; closed = true; panel.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc, true);
      if (apply) onDone && onDone(color); else onLive && onLive(original);
    };
    const panel = h('div.cpick.cpick-pop',
      h('div.cp-head', eyedrop, h('h2', 'Colores'), h('button.cp-close', { title: 'Aplicar el color', onclick: () => close(true) }, icon('check'))),
      tabs, body, h('div.cp-foot', swatch, savedBox));
    document.body.appendChild(panel);
    // Se puede arrastrar desde la cabecera para que no tape lo que hay debajo
    panel.querySelector('.cp-head').addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      panel.classList.add('dragging');
      const mv = ev => {
        panel.style.left = U.clamp(ev.clientX - ox, 0, window.innerWidth - panel.offsetWidth) + 'px';
        panel.style.top = U.clamp(ev.clientY - oy, 0, window.innerHeight - panel.offsetHeight) + 'px';
      };
      const up = () => { panel.classList.remove('dragging'); document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
    const place = () => {
      const pw = panel.offsetWidth, ph = panel.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      const r = anchorEl?.getBoundingClientRect() || { left: vw / 2 - pw / 2, right: vw / 2 + pw / 2, top: vh / 2 - ph / 2, bottom: vh / 2 + ph / 2 };
      let left = r.right + 16;
      if (left + pw > vw - 12) left = r.left - pw - 16;
      if (left < 12) left = Math.max(12, Math.min(vw - pw - 12, r.left));
      const top = Math.max(12, Math.min(vh - ph - 12, r.top + (r.bottom - r.top) / 2 - ph / 2));
      Object.assign(panel.style, { left: left + 'px', top: top + 'px' });
    };
    const away = e => { if (!panel.contains(e.target) && !e.target.closest('.popover')) close(); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', esc, true); });
    swatch.style.background = color;
    drawTab(); drawSaved();
    U.refreshIcons(panel);
    place();
  }

  return { colorPicker, render, crumbs: r => [{ label: Store.book(r.bookId)?.title, route: { name: 'book', bookId: r.bookId } }, { label: 'Moodboard' }] };
})();
