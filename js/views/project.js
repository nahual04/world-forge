/* NUEVO / EDITAR PROYECTO: título, género, colores, lomo y tamaño */
'use strict';
(window.Views ||= {}).project = (() => {
  const { h, icon } = U;
  const GENRES = ['Fantasía', 'Ciencia Ficción', 'Misterio', 'Romance', 'Terror', 'Suspense', 'Histórico', 'Aventura', 'D&D', 'Rol', 'Worldbuilding', 'Lore', 'Fanfiction', 'Poesía'];

  function render(view, route) {
    view.className = 'flush-scroll';
    const existing = route.bookId && Store.book(route.bookId);
    const draft = existing
      ? { title: existing.title, genre: existing.genre || '', synopsis: existing.synopsis || '', cover: existing.cover, design: { ...existing.design }, hideStats: !!existing.hideStats }
      : { title: '', genre: '', synopsis: '', cover: null, design: Store.defaultDesign(Store.data.books.length), hideStats: false };
    let previewMode = 'cover';
    const makeSeg = () => UI.seg([{ value: 'spine', label: 'Lomo' }, { value: 'cover', label: 'Portada' }], previewMode, v => { previewMode = v; renderPreview(); });
    let seg = makeSeg();

    const preview = h('div.book-3d');
    const renderPreview = () => {
      preview.innerHTML = '';
      const sw = (draft.design.w || 100) / 100, sh = (draft.design.h || 100) / 100;
      if (previewMode === 'spine') preview.appendChild(Views.home.spine({ title: draft.title || 'Sin título' }, { design: draft.design, scale: 1.1 }));
      else {
        // Misma proporción que la imagen de portada del resumen del proyecto (2:3), más pequeña
        const classic = existing?.coverMode === 'classic' || !draft.cover;
        preview.appendChild(h('div.cover-preview.rect' + (classic ? '.framed' : ''), {
          title: draft.cover ? 'Cambiar imagen de portada' : 'Subir imagen de portada',
          style: { backgroundImage: U.bg(draft.cover), backgroundColor: classic ? draft.design.color : '', color: draft.design.text },
          onclick: async () => { const src = await UI.pickCropped({ aspect: 2 / 3 }); if (src) { draft.cover = src; renderPreview(); } }
        }, draft.cover && classic && h('div.shade'), !draft.cover && h('span.upl', icon('camera'), ' Subir portada'),
          draft.cover && h('button.rm', { title: 'Quitar portada', onclick: e => { e.stopPropagation(); draft.cover = null; renderPreview(); } }, icon('x')),
          classic && h('div.ct', draft.title || 'Sin título'),
          h('div.ov', icon('image-plus'), draft.cover ? 'Cambiar imagen' : 'Subir imagen')));
      }
      U.refreshIcons(preview);
    };

    const genreBox = h('div.genre-grid');
    const renderGenres = () => {
      genreBox.innerHTML = '';
      const isCustom = draft.genre && !GENRES.includes(draft.genre);
      for (const g of GENRES) genreBox.appendChild(h('button.genre-btn' + (draft.genre === g ? '.sel' : ''), { onclick: () => { draft.genre = draft.genre === g ? '' : g; renderGenres(); } }, g));
      genreBox.appendChild(h('button.genre-btn' + (isCustom ? '.sel' : ''), { onclick: async () => {
        const v = await UI.prompt('Género personalizado', { value: isCustom ? draft.genre : '', placeholder: 'ej. Grimdark, Cozy fantasy…' });
        if (v) { draft.genre = v; renderGenres(); }
      } }, isCustom ? draft.genre : 'Personalizado'));
    };

    const colorBox = h('div');
    const renderColors = () => {
      colorBox.innerHTML = '';
      const hex = (key, label) => {
        const txt = h('input.hex', { value: draft.design[key].toUpperCase(), maxlength: 7, onchange: e => { const v = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) { draft.design[key] = v; draft.design.preset = ''; renderColors(); renderPreview(); renderSpines(); } } });
        return h('label.field', h('span', label), h('div.hex-field',
          h('span.sw', { style: { background: draft.design[key] } }, h('input', { type: 'color', value: draft.design[key], oninput: e => { draft.design[key] = e.target.value; draft.design.preset = ''; txt.value = e.target.value.toUpperCase(); e.target.parentElement.style.background = e.target.value; renderPreview(); renderSpines(); } })),
          txt));
      };
      colorBox.append(
        h('div.preset-grid', Store.BOOK_PRESETS.map(p => h('button.preset-btn' + (draft.design.preset === p.key ? '.sel' : ''), {
          style: { background: p.color, color: p.text },
          onclick: () => { Object.assign(draft.design, { preset: p.key, color: p.color, text: p.text }); renderColors(); renderPreview(); renderSpines(); }
        }, h('span.ball', { style: { background: p.text } }), p.name))),
        h('div.hex-row', hex('color', 'Color del libro'), hex('text', 'Color del texto')));
    };

    const spineBox = h('div.spine-grid');
    const renderSpines = () => {
      spineBox.innerHTML = '';
      for (const [k, label] of Views.home.SPINE_STYLES) {
        spineBox.appendChild(h('div.spine-opt' + (draft.design.spine === k ? '.sel' : ''), { onclick: () => { draft.design.spine = k; renderSpines(); renderPreview(); } },
          h('div.thumb', Views.home.spine({ title: '' }, { design: { ...draft.design, spine: k, h: 100, w: 100 }, scale: .6 })), h('span', label)));
      }
      // Lomo con imagen propia (PNG con transparencia: el color del libro se ve detrás)
      const pickSpine = async () => {
        const src = await U.pickImage();
        if (!src) return;
        draft.design.spineImg = src; draft.design.spine = 'image';
        renderSpines(); previewMode = 'spine'; seg.replaceWith(seg = makeSeg()); renderPreview();
      };
      const img = draft.design.spineImg;
      spineBox.appendChild(h('div.spine-opt.upload' + (draft.design.spine === 'image' && img ? '.sel' : ''), {
        title: img ? 'Usar tu imagen (doble clic para cambiarla)' : 'Cargar imagen PNG para el lomo',
        onclick: () => { if (!img) return pickSpine(); draft.design.spine = 'image'; renderSpines(); renderPreview(); },
        ondblclick: () => img && pickSpine()
      },
        img ? h('div.thumb', Views.home.spine({ title: '' }, { design: { ...draft.design, spine: 'image', h: 100, w: 100 }, scale: .6 }),
          h('button.rm', { title: 'Quitar imagen', onclick: e => { e.stopPropagation(); delete draft.design.spineImg; if (draft.design.spine === 'image') draft.design.spine = 'tomo'; renderSpines(); renderPreview(); } }, icon('x')))
          : h('div.thumb.empty', h('span.rot', icon('image-up'), h('small', 'Cargar PNG'))),
        h('span', img ? 'Imagen' : 'Cargar imagen')));
      U.refreshIcons(spineBox);
    };

    const sizeRow = (key, label) => {
      const v = h('span.v', draft.design[key] + '%');
      return h('div.slider-row', h('span.t', label), UI.range({ min: 70, max: 130, value: draft.design[key], oninput: x => { draft.design[key] = x; v.textContent = x + '%'; renderPreview(); } }), v);
    };

    const titleInp = h('input.big-title-input', { value: draft.title, placeholder: 'ej. Las Crónicas de…', oninput: e => { draft.title = e.target.value; renderPreview(); } });
    const synopsis = h('textarea', { rows: 4, placeholder: 'Una corrupción oscura se extiende desde el bosque…', style: { width: '100%' }, oninput: e => draft.synopsis = e.target.value });
    synopsis.value = draft.synopsis;

    // Cambios sin guardar: marca en el botón y aviso al salir (como en las fichas de personaje)
    const snap = () => JSON.stringify(draft);
    let baseline = snap();
    let saveBtn = null;
    const isDirty = () => snap() !== baseline;
    const checkDirty = () => saveBtn?.classList.toggle('dirty', !!existing && isDirty());
    const save = () => {
      const title = draft.title.trim() || 'Historia sin título';
      if (existing) {
        Object.assign(existing, { title, genre: draft.genre, synopsis: draft.synopsis, cover: draft.cover, design: { ...draft.design }, hideStats: draft.hideStats });
        Store.commit(existing); UI.sound('success'); UI.toast('Proyecto guardado');
        baseline = snap(); checkDirty(); App.renderSidebar();
      } else {
        const b = Store.newBook(title, Store.data.books.length);
        Object.assign(b, { genre: draft.genre, synopsis: draft.synopsis, cover: draft.cover, design: { ...draft.design }, hideStats: draft.hideStats });
        Store.data.books.push(b);
        Store.commit(b); UI.sound('create');
        App.setLeaveGuard(null);
        App.go({ name: 'book', bookId: b.id }, { push: false });
      }
    };
    const confirmLeave = () => new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
      const m = UI.modal({
        title: 'Cambios sin guardar', size: 'sm', cls: 'centered',
        body: h('p', { style: { textAlign: 'center' } }, `Has hecho cambios en “${existing.title || 'este proyecto'}” que aún no se han guardado. ¿Qué quieres hacer?`),
        footer: [
          h('button.btn.danger', { onclick: () => { baseline = snap(); finish(true); } }, icon('trash-2'), 'Descartar'),
          h('button.btn.primary.save-btn', { onclick: () => { save(); finish(true); } }, icon('save'), 'Guardar')
        ],
        onClose: () => finish(false)
      });
      U.refreshIcons(m.box);
    });
    if (existing) App.setLeaveGuard(() => isDirty() ? confirmLeave() : null);
    view.addEventListener('input', () => setTimeout(checkDirty));
    view.addEventListener('click', () => setTimeout(checkDirty));
    saveBtn = h('button.btn.primary' + (existing ? '.save-btn' : ''), { onclick: save }, icon(existing ? 'save' : 'castle'), existing ? 'Guardar' : 'Crear mundo');

    view.appendChild(h('div',
      h('div.fullpage-head',
        h('button.close', { title: 'Cerrar', onclick: () => App.back() }, icon('x')),
        h('h1', existing ? 'Editar Proyecto' : 'Nuevo Proyecto'),
        existing && h('button.btn.ghost.danger', { onclick: () => { App.setLeaveGuard(null); Views.book.remove(existing); } }, icon('trash-2'), 'Eliminar'),
        saveBtn),
      h('div.project-layout',
        h('div.project-preview',
          seg,
          preview),
        h('div.stack', { style: { gap: '22px' } },
          h('label.field', h('span', 'Título del proyecto'), titleInp),
          h('div.field', h('span.lbl', 'Género'), h('div.panel', genreBox)),
          h('div.field', h('span.lbl', 'Sinopsis'), synopsis),
          h('div.field', h('span.lbl', 'Colores'), h('div.panel', colorBox)),
          h('div.field', h('span.lbl', 'Estilo del lomo'), h('div.panel', spineBox)),
          h('div.field', h('span.lbl', 'Tamaño del libro'), h('div.panel.panel-rows', sizeRow('h', 'Altura del libro'), sizeRow('w', 'Ancho del libro')))))));

    renderPreview(); renderGenres(); renderColors(); renderSpines();
    setTimeout(() => !existing && titleInp.focus(), 50);
  }

  return { render, GENRES };
})();
