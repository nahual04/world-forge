/* Componentes de interfaz reutilizables */
'use strict';
window.UI = (() => {
  const { h, icon, refreshIcons } = U;

  /* ----- Sonidos sintetizados (sin archivos) ----- */
  let actx = null;
  // Sonidos grabados (carpeta src/sounds); el resto se sintetiza.
  // Se decodifican al arrancar y el audio se "despierta" con el primer toque del ratón o teclado:
  // así el primer sonido (p. ej. abrir libro) suena al instante y no se pierde mientras carga.
  const FILE_SOUNDS = { open: 'sounds/open-book.mp3', close: 'sounds/close-book.mp3', page: 'sounds/page-turn.mp3', forge: 'sounds/forge.mp3', metal: 'sounds/metal.mp3' };
  // "Forja" al guardar y "Metal" al volver o salir: mandan sobre los demás sonidos del mismo clic
  let exclusiveUntil = 0;
  const buffers = {};
  const audioCache = {};
  const WEB = !!window.native?.web;
  let needFresh = false;
  const ctx = () => { if (actx && actx.state === 'closed') actx = null; return (actx ||= new AudioContext()); };
  /** Ejecuta fn con el contexto de audio en marcha (lo reanuda o lo recrea si se quedó suspendido). */
  const withCtx = fn => {
    const c = ctx();
    if (c.state === 'running') { fn(c); return; }
    // iPad (web): el audio solo se desbloquea dentro de un toque; recrear el contexto fuera de él lo deja mudo
    // Si iPadOS dejó el audio «interrumpido» (pantalla bloqueada, otra app, mucho rato en silencio), la reanudación
    // puede no llegar nunca: se espera poco y el siguiente toque crea un contexto nuevo
    if (WEB) {
      let done = false;
      c.resume().then(() => { if (!done) { done = true; fn(c); } }, () => {});
      setTimeout(() => { if (!done) { done = true; needFresh = true; } }, 300);
      return;
    }
    let done = false;
    const t = setTimeout(() => { if (done) return; done = true; try { c.close(); } catch { } actx = null; const n = ctx(); preloadSounds(); n.resume().then(() => fn(n), () => {}); }, 400);
    c.resume().then(() => { if (done) return; done = true; clearTimeout(t); fn(c); }, () => {});
  };
  async function preloadSounds() {
    try {
      const c = ctx();
      await Promise.all(Object.entries(FILE_SOUNDS).map(async ([k, url]) => {
        try { buffers[k] = await c.decodeAudioData(await (await fetch(url)).arrayBuffer()); } catch { /* se usa <audio> */ }
      }));
    } catch { /* sin audio */ }
  }
  // Chromium apaga la salida de audio tras unos segundos de silencio; al volver a encenderla se pierde el
  // principio del siguiente sonido (p. ej. el primer "abrir libro" de la sesión). Mientras la ventana está
  // activa y los sonidos encendidos, una señal continua inaudible mantiene la salida despierta.
  let keep = null;
  const keepAlive = () => {
    try {
      const on = !WEB && !!Store.data?.settings?.sound && document.hasFocus() && !document.hidden;
      const c = ctx();
      if (keep && (!on || keep.context !== c)) { try { keep.stop(); keep.disconnect(); } catch { } keep = null; }
      if (on && !keep) { keep = c.createConstantSource(); keep.offset.value = 0.00003; keep.connect(c.destination); keep.start(); }
    } catch { /* sin audio */ }
  };
  const wake = () => { try { if (ctx().state !== 'running') ctx().resume(); } catch { } keepAlive(); };
  window.addEventListener('focus', keepAlive); window.addEventListener('blur', keepAlive);
  document.addEventListener('visibilitychange', keepAlive);
  setTimeout(keepAlive, 1500);
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, wake, { capture: true, passive: true }));
  // iPadOS: el audio se desbloquea al soltar el dedo (touchend/click) reproduciendo algo dentro del gesto
  if (WEB) {
    // En iPad, si el modo silencio está activo, Safari calla el audio web (el iPhone con el timbre activado sí suena).
    // Una sesión de audio de reproducción y un <audio> silencioso dentro del toque hacen que los efectos suenen igual.
    let silentEl = null;
    // Al volver a la app (o si el audio quedó atascado), el siguiente toque crea un contexto de audio nuevo
    document.addEventListener('visibilitychange', () => { if (!document.hidden) needFresh = true; });
    const unlock = () => {
      try {
        if (actx && (needFresh || actx.state === 'interrupted' || actx.state === 'suspended')) {
          try { actx.close(); } catch { /* ya cerrado */ }
          actx = null; needFresh = false;
        }
        try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { /* no disponible */ }
        if (!silentEl) {
          silentEl = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=');
          silentEl.setAttribute('playsinline', ''); silentEl.preload = 'auto';
        }
        if (silentEl.paused) silentEl.play().catch(() => {});
        const c = ctx();
        c.resume();
        const b = c.createBuffer(1, 1, 22050), src = c.createBufferSource();
        src.buffer = b; src.connect(c.destination); src.start(0);
        if (!Object.keys(buffers).length) preloadSounds();
      } catch { /* sin audio */ }
    };
    ['touchend', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { capture: true, passive: true }));
  }
  preloadSounds();
  document.addEventListener('click', e => {
    const el = e.target.closest?.('button, .back, .gc-back, a');
    if (!el || el.disabled) return;
    const txt = (el.textContent || '').trim();
    // Forja en todos los botones de guardar ("Guardar", "Guardar cambios", "Guardar versión actual"…)
    if (el.classList.contains('save-btn') || el.dataset.save != null || /(^|\s)guardar\b/i.test(txt)) sound('forge');
    // Botones de guardar de las fichas y plantillas: se ponen en verde al guardar
    if (el.classList.contains('save-btn')) setTimeout(() => {
      if (el.classList.contains('dirty') || !el.isConnected) return;
      el.classList.add('saved'); clearTimeout(el._savedT); el._savedT = setTimeout(() => el.classList.remove('saved'), 1800);
    }, 0);
    // El metal se decide tras el clic: si ese clic sale del proyecto suena "Cerrar libro" en su lugar
    else if (el.matches('.back, .gc-back, .close-x, .ph-crumbs .back') || /^(volver|salir)\b/i.test(txt)) { clearTimeout(pendingMetal); pendingMetal = setTimeout(() => { pendingMetal = 0; sound('metal'); }, 0); }
  }, true);
  let pendingMetal = 0;
  function sound(kind = 'click') {
    keepAlive();
    if (kind === 'close' && pendingMetal) { clearTimeout(pendingMetal); pendingMetal = 0; }
    const s = Store.data?.settings;
    if (!s?.sound) return;
    if (kind === 'forge' || kind === 'metal') exclusiveUntil = Date.now() + 450;
    else if (Date.now() < exclusiveUntil) return;
    const gainMul = ((s.volume ?? 80) / 100) * ((s.sfxVolume ?? 30) / 30);
    if (gainMul <= 0) return;
    if (FILE_SOUNDS[kind]) {
      const vol = Math.min(1, gainMul * 0.8);
      try {
        if (buffers[kind] && !(WEB && ctx().state !== 'running')) {
          const play = c => {
            const src = c.createBufferSource(); const g = c.createGain();
            src.buffer = buffers[kind]; g.gain.value = vol;
            src.connect(g).connect(c.destination); src.start();
          };
          withCtx(play);
          return;
        }
        const base = audioCache[kind] ||= new Audio(FILE_SOUNDS[kind]);
        const a = base.paused ? base : base.cloneNode();
        a.currentTime = 0;
        a.volume = vol;
        a.play().catch(() => {});
      } catch { /* sin audio */ }
      return;
    }
    try {
      const presets = {
        click: [[660, 0, .05, .05]],
        create: [[523, 0, .09, .07], [784, .07, .12, .07]],
        delete: [[330, 0, .09, .07], [220, .07, .14, .06]],
        success: [[523, 0, .1, .06], [659, .08, .1, .06], [784, .16, .18, .06]],
        page: [[420, 0, .04, .03]],
        notify: [[880, 0, .14, .07], [660, .13, .14, .07], [880, .26, .2, .07]],
        drop: [[300, 0, .06, .06]]
      };
      withCtx(actx => { const now = actx.currentTime;
      for (const [freq, start, dur, vol] of presets[kind] || presets.click) {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0, now + start);
        g.gain.linearRampToValueAtTime(Math.min(.4, vol * gainMul), now + start + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        o.connect(g).connect(actx.destination);
        o.start(now + start);
        o.stop(now + start + dur + 0.02);
      } });
    } catch { /* sin audio */ }
  }

  /* ----- Toast ----- */
  function toast(msg, type = 'ok', ms) {
    ms ??= type === 'err' ? 4600 : 2600; // los avisos rojos duran 2 s más para poder leerlos
    const t = h('div.toast' + (type === 'err' ? '.err' : ''), icon(type === 'err' ? 'circle-alert' : 'check-circle-2'), h('span', msg));
    document.getElementById('toast-root').appendChild(t);
    refreshIcons(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, ms);
  }

  /* ----- Modal ----- */
  function modal({ title, sub, body, footer, size = '', onClose, closable = true, head = true, cls = '', outside = true } = {}) {
    const root = document.getElementById('modal-root');
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      onClose && onClose();
    };
    const onKey = e => { if (e.key === 'Escape' && closable && outside && root.lastElementChild === backdrop) close(); };
    const box = h('div.modal' + (size ? '.' + size : '') + (cls ? '.' + cls.trim().split(/\s+/).join('.') : ''),
      head && h('div.modal-head', h('div', h('h2', title || ''), sub && h('div.sub', sub)), closable && h('button.icon-btn', { onclick: close, title: 'Cerrar' }, icon('x'))),
      h('div.modal-body', body),
      footer && h('div.modal-foot', footer)
    );
    // Un toque que abre el modal (doble tap en iPad) genera después un mousedown de compatibilidad: no debe cerrarlo
    const openedAt = performance.now();
    const backdrop = h('div.modal-backdrop', { onmousedown: e => { if (e.target === backdrop && closable && outside && performance.now() - openedAt > 400) close(); } }, box);
    root.appendChild(backdrop);
    document.addEventListener('keydown', onKey);
    refreshIcons(backdrop);
    setTimeout(() => box.querySelector('input:not([type=checkbox]):not([type=color]), textarea')?.focus(), 30);
    return { close, box, body: box.querySelector('.modal-body') };
  }

  function confirm(message, { title = '¿Estás seguro?', ok = 'Eliminar', danger = true } = {}) {
    return new Promise(resolve => {
      let result = false;
      const m = modal({
        title,
        body: h('p', message),
        footer: [
          h('button.btn', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn' + (danger ? '.primary' : '.primary'), { onclick: () => { result = true; m.close(); } }, ok)
        ],
        onClose: () => resolve(result)
      });
    });
  }

  function prompt(title, { value = '', label = '', placeholder = '', ok = 'Guardar', multiline = false } = {}) {
    return new Promise(resolve => {
      let result = null;
      const inp = multiline ? h('textarea', { rows: 5, placeholder }, value) : h('input', { value, placeholder });
      if (multiline) inp.value = value;
      const submit = () => { result = inp.value.trim(); m.close(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !multiline) submit(); });
      const m = modal({
        title,
        body: h('label.field', label && h('span', label), inp),
        footer: [h('button.btn', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.primary', { onclick: submit }, ok)],
        onClose: () => resolve(result)
      });
      setTimeout(() => inp.select && inp.select(), 40);
    });
  }

  /* ----- Toggle ----- */
  const toggle = (checked, onchange) => h('label.toggle', h('input', { type: 'checkbox', checked, onchange: e => { sound('click'); onchange(e.target.checked); } }), h('span.track'));

  /* ----- Selector de etiquetas ----- */
  function tagPicker(selected, onchange) {
    const wrap = h('div.multi-select');
    const render = () => {
      wrap.innerHTML = '';
      for (const id of selected) {
        const t = Store.tag(id);
        if (!t) continue;
        wrap.appendChild(h('span.chip', { style: { borderColor: t.color, color: t.color } }, h('span.dot', { style: { background: t.color } }), t.name,
          h('span.x', { onclick: () => { selected.splice(selected.indexOf(id), 1); onchange(selected); render(); } }, '×')));
      }
      const sel = h('select', { onchange: async e => {
        let v = e.target.value;
        if (v === '__new') {
          const name = await prompt('Nueva etiqueta', { label: 'Nombre' });
          if (!name) { render(); return; }
          const t = { id: U.uid(), name, color: ['#a8322a', '#b5852c', '#24527a', '#5b3a8e', '#3f6b3a', '#b24f6e'][Store.data.tags.length % 6] };
          Store.data.tags.push(t); Store.commit(); v = t.id;
        }
        if (v && !selected.includes(v)) { selected.push(v); onchange(selected); }
        render();
      } },
        h('option', { value: '' }, '+ Añadir etiqueta'),
        Store.data.tags.filter(t => !selected.includes(t.id)).map(t => h('option', { value: t.id }, t.name)),
        h('option', { value: '__new' }, '✚ Crear etiqueta nueva…'));
      wrap.appendChild(sel);
    };
    render();
    return wrap;
  }

  const tagChips = ids => (ids || []).map(id => Store.tag(id)).filter(Boolean)
    .map(t => h('span.chip', { style: { borderColor: t.color, color: t.color } }, h('span.dot', { style: { background: t.color } }), t.name));

  /* ----- Multi-selección genérica (personajes, enlaces) ----- */
  function multiPick(options, selected, onchange, placeholder = '+ Añadir') {
    const wrap = h('div.multi-select');
    const render = () => {
      wrap.innerHTML = '';
      for (const id of selected) {
        const o = options.find(x => x.id === id);
        if (!o) continue;
        wrap.appendChild(h('span.chip', o.icon && icon(o.icon), o.label, h('span.x', { onclick: () => { selected.splice(selected.indexOf(id), 1); onchange(selected); render(); } }, '×')));
      }
      const free = options.filter(o => !selected.includes(o.id));
      if (free.length) {
        wrap.appendChild(h('select', { onchange: e => { if (e.target.value) { selected.push(e.target.value); onchange(selected); render(); } } },
          h('option', { value: '' }, placeholder), free.map(o => h('option', { value: o.id }, (o.group ? o.group + ' · ' : '') + o.label))));
      } else if (!selected.length) wrap.appendChild(h('span.muted.small', 'No hay elementos disponibles'));
      refreshIcons(wrap);
    };
    render();
    return wrap;
  }

  /* ----- Galería de imágenes editable ----- */
  function imageStrip(list, onchange) {
    const wrap = h('div.img-strip');
    const render = () => {
      wrap.innerHTML = '';
      list.forEach((src, i) => wrap.appendChild(h('div.im', { style: { backgroundImage: U.bg(src) }, ondblclick: () => lightbox(src) },
        h('button', { title: 'Quitar', onclick: () => { list.splice(i, 1); onchange(list); render(); } }, icon('x')))));
      const add = h('div.add', { title: 'Añadir imágenes (o suéltalas aquí)', onclick: async () => { const srcs = await U.pickImages(); if (srcs.length) { list.push(...srcs); onchange(list); render(); } } }, icon('image-plus'));
      add.addEventListener('dragover', e => { e.preventDefault(); add.classList.add('over'); });
      add.addEventListener('dragleave', () => add.classList.remove('over'));
      add.addEventListener('drop', async e => {
        e.preventDefault(); add.classList.remove('over');
        const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
        const srcs = []; for (const f of files) srcs.push(await U.fileToMedia(f));
        const u = !files.length && imageFromData(e.dataTransfer);
        if (typeof u === 'string') { const s = await imageToMedia(await imageFromUrl(u)); if (s) srcs.push(s); }
        if (srcs.length) { list.push(...srcs); onchange(list); render(); }
      });
      wrap.appendChild(add);
      refreshIcons(wrap);
    };
    render();
    return wrap;
  }

  function lightbox(src) {
    modal({ title: '', size: 'xwide', body: h('div', { style: { textAlign: 'center' } }, h('img.lightbox', { src })) });
  }

  /* ----- Editor de texto enriquecido ----- */
  function richText({ html = '', placeholder = 'Escribe aquí…', onchange, linkOptions, onLinkClick }) {
    const ed = h('div.rte', { contenteditable: 'true', 'data-placeholder': placeholder, spellcheck: 'true' });
    ed.innerHTML = U.sanitize(html);
    const emit = U.debounce(() => onchange && onchange(U.sanitize(ed.innerHTML)), 350);
    ed.addEventListener('input', emit);
    ed.addEventListener('blur', () => onchange && onchange(U.sanitize(ed.innerHTML)));
    ed.addEventListener('paste', e => {
      e.preventDefault();
      const htmlData = e.clipboardData.getData('text/html');
      const text = e.clipboardData.getData('text/plain');
      if (htmlData) document.execCommand('insertHTML', false, U.sanitize(htmlData));
      else document.execCommand('insertText', false, text);
    });
    ed.addEventListener('click', e => {
      const a = e.target.closest('a[data-link]');
      if (a && onLinkClick) { e.preventDefault(); onLinkClick(a.dataset.type, a.dataset.id); }
    });
    const cmd = (c, v) => () => { ed.focus(); document.execCommand(c, false, v); emit(); };
    const b = (ic, title, fn) => h('button.btn.icon.sm.ghost', { title, onmousedown: e => e.preventDefault(), onclick: fn }, icon(ic));
    const toolbar = h('div.rte-toolbar',
      b('heading-2', 'Título', cmd('formatBlock', 'H2')),
      b('heading-3', 'Subtítulo', cmd('formatBlock', 'H3')),
      b('pilcrow', 'Párrafo', cmd('formatBlock', 'P')),
      h('span.sep'),
      b('bold', 'Negrita', cmd('bold')),
      b('italic', 'Cursiva', cmd('italic')),
      b('underline', 'Subrayado', cmd('underline')),
      b('strikethrough', 'Tachado', cmd('strikeThrough')),
      h('span.sep'),
      b('list', 'Lista', cmd('insertUnorderedList')),
      b('list-ordered', 'Lista numerada', cmd('insertOrderedList')),
      b('quote', 'Cita', cmd('formatBlock', 'BLOCKQUOTE')),
      b('minus', 'Separador', cmd('insertHorizontalRule')),
      b('table', 'Tabla', () => {
        ed.focus();
        document.execCommand('insertHTML', false, '<table><tr><th>Columna</th><th>Columna</th></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><p></p>');
        emit();
      }),
      b('image', 'Insertar imagen', async () => {
        const sel = window.getSelection();
        const range = sel.rangeCount ? sel.getRangeAt(0) : null;
        const src = await U.pickImage();
        if (!src) return;
        ed.focus();
        if (range) { sel.removeAllRanges(); sel.addRange(range); }
        document.execCommand('insertHTML', false, `<img src="${src}">`);
        emit();
      }),
      linkOptions && h('span.sep'),
      linkOptions && b('link', 'Enlazar a la wiki o a un personaje', () => {
        const sel = window.getSelection();
        const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        const selectedText = sel.toString();
        pickLink(linkOptions(), opt => {
          ed.focus();
          if (range) { sel.removeAllRanges(); sel.addRange(range); }
          const label = U.esc(selectedText || opt.label);
          document.execCommand('insertHTML', false, `<a data-link="1" data-type="${opt.type}" data-id="${opt.id}" href="#">${label}</a>&nbsp;`);
          emit();
        });
      }),
      b('remove-formatting', 'Quitar formato', cmd('removeFormat'))
    );
    return { toolbar, editor: ed, el: h('div', toolbar, ed) };
  }

  function pickLink(options, onpick) {
    const list = h('div.stack', { style: { gap: '4px', maxHeight: '50vh', overflowY: 'auto' } });
    const inp = h('input', { placeholder: 'Buscar entrada o personaje…' });
    const render = () => {
      const q = U.normalize(inp.value);
      list.innerHTML = '';
      const items = options.filter(o => U.normalize(o.label).includes(q));
      if (!items.length) list.appendChild(h('p.muted.small', 'Sin resultados'));
      for (const o of items) list.appendChild(h('div.search-item', { onclick: () => { m.close(); onpick(o); } },
        h('span.ic', icon(o.icon || 'link')), h('div.grow', h('div.ttl', o.label), h('div.meta', o.group || ''))));
      refreshIcons(list);
    };
    inp.addEventListener('input', render);
    const m = modal({ title: 'Insertar enlace', body: h('div.stack', inp, list) });
    render();
  }

  /** Opciones de enlace dentro de un libro (wiki + personajes). */
  function linkOptionsFor(book) {
    return [
      ...book.wiki.map(w => ({ id: w.id, type: 'wiki', label: w.title || 'Sin título', icon: book.wikiCategories.find(c => c.id === w.categoryId)?.icon || 'book-open', group: book.wikiCategories.find(c => c.id === w.categoryId)?.name || 'Wiki' })),
      ...book.characters.map(c => ({ id: c.id, type: 'character', label: c.name || 'Sin nombre', icon: 'user-round', group: 'Personaje' }))
    ];
  }

  /* ----- Paleta de colores simple ----- */
  const PALETTE = ['#8e3b1f', '#b5852c', '#3f6b3a', '#24527a', '#5b3a8e', '#b24f6e', '#2f6f6a', '#6b4f2a', '#a8322a', '#4b4b4b'];
  function colorChoices(value, onpick) {
    const wrap = h('div.row.wrap', { style: { gap: '6px' } });
    const render = () => {
      wrap.innerHTML = '';
      for (const c of PALETTE) wrap.appendChild(h('span.swatch', { style: { background: c, outline: c === value ? '2px solid var(--ink)' : '', outlineOffset: '2px' }, onclick: () => { value = c; onpick(c); render(); } }));
      wrap.appendChild(h('input', { type: 'color', value, oninput: e => { value = e.target.value; onpick(value); } }));
    };
    render();
    return wrap;
  }

  function emptyState(ic, title, text, action) {
    const el = h('div.empty', icon(ic), h('h3', title), h('p', text), action && h('div', { style: { marginTop: '16px' } }, action));
    return el;
  }

  /** Arrastre genérico con el ratón (para tableros/moodboard). */
  function dragMove(e, { onMove, onEnd }) {
    const sx = e.clientX, sy = e.clientY;
    const move = ev => onMove(ev.clientX - sx, ev.clientY - sy, ev);
    const up = ev => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); onEnd && onEnd(ev.clientX - sx, ev.clientY - sy, ev); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  /* ----- Encabezado de página estilo "‹ VOLVER · Sección" ----- */
  function pageHead({ back, crumbs = [], title, sub, actions = [], help } = {}) {
    const crumbRow = (back || crumbs.length) ? h('div.ph-crumbs',
      back && h('span.back', { onclick: () => { back === true ? App.back() : App.go(back); } }, icon('chevron-left'), 'Volver'),
      crumbs.map(c => [h('span.dotsep'), h('span' + (c.route ? '.c' : ''), { onclick: () => c.route && App.go(c.route) }, c.label)])) : null;
    return h('div.ph',
      h('div', crumbRow, title && h('h1', title), sub && h('div.sub', sub)),
      h('div.ph-actions', actions, help !== false && h('button.help-dot', { title: 'Ayuda', onclick: () => App.showHelp(help) }, '?')));
  }

  /* ----- Popover anclado a un elemento ----- */
  let openPop = null;
  function popover(anchor, content, { align = 'left', width, onClose } = {}) {
    closePopover();
    const pop = h('div.popover', { style: width ? { width: width + 'px' } : {} }, content);
    document.body.appendChild(pop);
    refreshIcons(pop);
    // Se coloca junto al control y lo sigue al hacer scroll (en cualquier contenedor) o al cambiar el tamaño
    let above = null;
    const place = () => {
      if (!anchor.isConnected) { closePopover(); return; }
      const r = anchor.getBoundingClientRect();
      const pw = pop.offsetWidth, ph = pop.offsetHeight;
      let left = align === 'right' ? r.right - pw : r.left;
      left = U.clamp(left, 8, window.innerWidth - pw - 8);
      if (above === null) above = r.bottom + 6 + ph > window.innerHeight - 8 && r.top - ph - 6 >= 8;
      const top = above ? r.top - ph - 6 : r.bottom + 6;
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
    };
    place();
    const onScroll = e => { if (!pop.contains(e.target)) place(); };
    const away = e => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
    const esc = e => { if (e.key === 'Escape') closePopover(); };
    // Si el popover se cierra antes de que se registren estos oyentes, no se registran (si no, quedarían
    // sueltos y cerrarían cualquier otro desplegable al hacer clic)
    let closed = false;
    setTimeout(() => { if (closed) return; document.addEventListener('mousedown', away, true); document.addEventListener('keydown', esc); });
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    openPop = { pop, cleanup: () => { closed = true; document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', place); onClose && onClose(); } };
    return { el: pop, close: closePopover };
  }
  function closePopover() { if (openPop) { const p = openPop; openPop = null; p.pop.remove(); p.cleanup(); } }

  /** Menú simple: items [{label, icon, sel, onclick}] */
  function menu(anchor, items, opts = {}) {
    const p = popover(anchor, [
      opts.title && h('div.menu-title.lbl', opts.title),
      items.map(it => it === '-' ? h('div.snav-sep') : h('div.menu-item' + (it.sel ? '.sel' : '') + (opts.plain ? '.plain' : ''), { onclick: () => { closePopover(); it.onclick && it.onclick(); } },
        it.sel !== undefined ? h('span', { style: { width: '14px', display: 'inline-grid' } }, it.sel ? icon('check') : '') : null, it.icon && icon(it.icon), it.label))
    ], opts);
    return p;
  }

  /* ----- Desplegable propio para todos los <select> -----
     El menú nativo de Windows se cerraba solo y había que pulsar varias veces;
     se intercepta el clic y se muestra la lista en un popover de la app. */
  let selOpen = null;
  function openSelect(sel) {
    const row = (o, indent) => h('div.menu-item.plain' + (o.selected ? '.sel' : '') + (o.disabled ? '.disabled' : ''), {
      style: indent ? { paddingLeft: '22px' } : {},
      onclick: () => {
        if (o.disabled) return;
        closePopover();
        if (sel.value !== o.value || sel.selectedIndex !== o.index) {
          sel.selectedIndex = o.index;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        sel.focus();
      }
    }, h('span.sel-check', o.selected ? icon('check') : ''), o.dataset.icon && h('span.sel-ic', icon(o.dataset.icon)), h('span', o.text || ' '));
    const items = [];
    for (const ch of sel.children) {
      if (ch.tagName === 'OPTGROUP') {
        items.push(h('div.menu-title.lbl', ch.label));
        for (const o of ch.children) if (!o.hidden) items.push(row(o, true));
      } else if (ch.tagName === 'OPTION' && !ch.hidden) {
        // «+ Nueva opción…»: un campo al final de la lista; Enter crea la opción y la elige (sin abrir otra ventana)
        if (ch.value === '__new') {
          const inp = h('input.sel-new-in', { placeholder: 'Nueva opción…', onkeydown: e => {
            e.stopPropagation();
            if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); const v = inp.value.trim(); closePopover(); sel.dispatchEvent(new CustomEvent('wf-newoption', { detail: v })); }
            if (e.key === 'Escape') closePopover();
          } });
          const add = h('button.sel-new-add', { title: 'Añadir', onclick: () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } closePopover(); sel.dispatchEvent(new CustomEvent('wf-newoption', { detail: v })); } }, icon('plus'));
          items.push(h('div.sel-new', { onmousedown: e => e.stopPropagation(), onclick: e => e.stopPropagation() }, inp, add));
        } else items.push(row(ch, false));
      }
    }
    if (!items.length) return;
    const p = popover(sel, items, { width: Math.max(sel.offsetWidth, 170), onClose: () => { if (selOpen === sel) selOpen = null; selClosedAt = Date.now(); } });
    p.el.classList.add('select-pop');
    selOpen = sel;
    p.el.querySelector('.menu-item.sel')?.scrollIntoView({ block: 'nearest' });
  }
  // Tras un toque, Safari envía después un mousedown «fantasma» al elemento que queda debajo del dedo:
  // si es un selector (p. ej. al elegir una opción de la lista), se ignora para no abrir otra lista
  let lastTouch = 0;
  window.addEventListener('touchend', () => { lastTouch = Date.now(); }, { capture: true, passive: true });
  let selClosedAt = 0;
  document.addEventListener('click', e => { if (Date.now() - lastTouch < 800 && e.target.closest?.('select')) e.preventDefault(); }, true);
  document.addEventListener('focusin', e => { if (e.target.tagName === 'SELECT' && Date.now() - lastTouch < 800 && !selOpen) e.target.blur(); }, true);
  document.addEventListener('mousedown', e => {
    const sel = e.target.closest?.('select');
    if (!sel || e.button !== 0 || sel.multiple || sel.size > 1 || sel.disabled) return;
    e.preventDefault();
    if (!e.__wfTouch && Date.now() - lastTouch < 800) return;
    if (selOpen === sel) { closePopover(); return; }
    sel.focus();
    openSelect(sel);
  }, true);
  // Táctil (iPad): al tocar un selector se abre solo la lista de la app, no también la nativa de Safari
  document.addEventListener('touchend', e => {
    const sel = e.target.closest?.('select');
    if (!sel || sel.multiple || sel.size > 1 || sel.disabled) return;
    e.preventDefault();
    if (Date.now() - selClosedAt < 500) return;
    if (selOpen === sel) { closePopover(); return; }
    openSelect(sel);
  }, { capture: true, passive: false });

  /* ----- Iconos disponibles ----- */
  const ICONS = ['star', 'swords', 'skull', 'shield', 'users', 'book-open', 'bird', 'calendar', 'wand-sparkles', 'flame', 'anchor', 'castle', 'heart', 'cog', 'moon', 'feather',
    'compass', 'map', 'book', 'sparkles', 'sword', 'crown', 'ghost', 'gem', 'hammer', 'key', 'scroll', 'leaf', 'mountain', 'waves', 'bell', 'flower', 'coins', 'tent',
    'tree-pine', 'sun', 'axe', 'wine', 'beer', 'cloud', 'zap', 'eye', 'target', 'trophy', 'flag', 'lock', 'scale', 'crosshair', 'house', 'quote', 'paw-print', 'church', 'ship', 'landmark'];
  function iconPicker(value, onpick, { none = true, cols = 8 } = {}) {
    const wrap = h('div.icon-grid', { style: { gridTemplateColumns: 'repeat(auto-fill, minmax(34px, 1fr))' } });
    const render = () => {
      wrap.innerHTML = '';
      if (none) wrap.appendChild(h('div.icon-cell' + (!value ? '.sel' : ''), { title: 'Sin icono', onclick: () => { value = null; onpick(null); render(); } }, icon('ban')));
      for (const ic of ICONS) wrap.appendChild(h('div.icon-cell' + (value === ic ? '.sel' : ''), { onclick: () => { value = ic; onpick(ic); render(); } }, icon(ic)));
      refreshIcons(wrap);
    };
    render();
    return wrap;
  }

  /** Muestras de color + selector libre */
  function swatches(colors, value, onpick) {
    const wrap = h('div.swatches');
    const render = () => {
      wrap.innerHTML = '';
      for (const c of colors) wrap.appendChild(h('span.swatch' + (c === value ? '.sel' : ''), { style: { background: c }, onclick: () => { value = c; onpick(c); render(); } }));
      wrap.appendChild(h('label.swatch.custom', { title: 'Color personalizado' }, h('input', { type: 'color', value: value || '#a0472f', oninput: e => { value = e.target.value; onpick(value); } })));
    };
    render();
    return wrap;
  }

  /** Control segmentado */
  function seg(options, value, onchange, cls = '') {
    const wrap = h('div.seg' + (cls ? '.' + cls : ''));
    const render = () => {
      wrap.innerHTML = '';
      for (const o of options) wrap.appendChild(h('button' + (o.value === value ? '.active' : ''), { title: o.title || '', onclick: () => { value = o.value; sound('click'); render(); onchange(o.value); } }, o.icon && icon(o.icon), o.label));
      refreshIcons(wrap);
    };
    render();
    return wrap;
  }

  /** Cualquier slider (también los creados sin UI.range) pinta la parte rellena hasta el círculo */
  const paintRange = r => { const min = +r.min || 0, max = r.max === '' ? 100 : +r.max; r.style.setProperty('--fill', ((r.value - min) / ((max - min) || 1) * 100) + '%'); };
  document.addEventListener('input', e => { if (e.target?.type === 'range') paintRange(e.target); }, true);
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches('input[type=range]') ? [n] : n.querySelectorAll('input[type=range]')).forEach(paintRange); })
    .observe(document.documentElement, { childList: true, subtree: true });

  /** Slider con relleno de color */
  function range({ min = 0, max = 100, step = 1, value = 50, oninput, onchange, style } = {}) {
    const inp = h('input', { type: 'range', min, max, step, value, style });
    const paint = () => inp.style.setProperty('--fill', ((inp.value - min) / (max - min) * 100) + '%');
    inp.addEventListener('input', () => { paint(); oninput && oninput(Number(inp.value)); });
    inp.addEventListener('change', () => onchange && onchange(Number(inp.value)));
    paint();
    return inp;
  }

  /** Fila de panel de ajustes */
  const prow = ({ icon: ic, title, desc, right, onclick, cls = '' }) =>
    h('div.prow' + (cls ? '.' + cls : ''), { onclick, style: onclick ? { cursor: 'pointer' } : {} },
      ic && h('span.pic', icon(ic)), h('div.grow', h('div.pt', title), desc && h('div.pd', desc)), right);

  /** Selector de personajes en cuadrícula (modal) */
  function pickCharacters(book, selected, onDone) {
    const sel = new Set(selected);
    const grid = h('div.pick-grid');
    const q = h('input', { placeholder: 'Buscar…', style: { width: '100%', marginBottom: '14px' } });
    const render = () => {
      grid.innerHTML = '';
      const nq = U.normalize(q.value);
      for (const c of book.characters.filter(c => U.normalize(c.name).includes(nq))) {
        grid.appendChild(h('div.pick-card' + (sel.has(c.id) ? '.sel' : ''), { onclick: () => { sel.has(c.id) ? sel.delete(c.id) : sel.add(c.id); render(); } },
          h('div.img', { style: { backgroundImage: U.bg(c.image) } }, !c.image && icon('user-round')),
          h('div.n', c.name || 'Sin nombre'),
          sel.has(c.id) && h('span.ck', icon('check'))));
      }
      if (!book.characters.length) grid.appendChild(h('p.muted.small', 'Aún no hay personajes en este libro.'));
      refreshIcons(grid);
    };
    q.addEventListener('input', render);
    render();
    const m = modal({ title: 'Personajes', size: 'wide', body: h('div', q, grid),
      footer: [h('button.btn.primary', { onclick: () => { onDone([...sel]); m.close(); } }, 'Listo')] });
  }

  /** Selector de entradas de wiki (modal con lista) */
  function pickWiki(book, selected, onDone, categoryId = null) {
    const sel = new Set(selected);
    const list = h('div.stack', { style: { gap: '4px', minHeight: '240px' } });
    const q = h('input', { placeholder: 'Buscar…', style: { width: '100%', marginBottom: '10px' } });
    const render = () => {
      list.innerHTML = '';
      const nq = U.normalize(q.value);
      const items = book.wiki.filter(w => (!categoryId || w.categoryId === categoryId) && U.normalize(w.title).includes(nq));
      if (!items.length) list.appendChild(h('p.muted.small.italic', { style: { textAlign: 'center', padding: '40px 0' } }, 'No se ha encontrado nada'));
      for (const w of items) {
        const cat = book.wikiCategories.find(c => c.id === w.categoryId);
        list.appendChild(h('div.search-item' + (sel.has(w.id) ? '.sel' : ''), { onclick: () => { sel.has(w.id) ? sel.delete(w.id) : sel.add(w.id); render(); } },
          h('span.ic', icon(cat?.icon || 'book-open')), h('div.grow', h('div.ttl', w.title || 'Sin título'), h('div.meta', cat?.name || 'Wiki')), sel.has(w.id) && icon('check')));
      }
      refreshIcons(list);
    };
    q.addEventListener('input', render);
    render();
    const m = modal({ title: 'Wiki', body: h('div', q, list), footer: [h('button.btn.primary', { onclick: () => { onDone([...sel]); m.close(); } }, 'Listo')] });
  }

  /** Recorte de imagen a pantalla completa: marco con tiradores, cuadrícula de tercios y Cancelar / Aplicar.
      aspect: proporción fija (ancho / alto) o null para recorte libre. Devuelve la ruta guardada o null. */
  async function cropImage(file, { aspect = null, max = 2400, edit = false } = {}) {
    // iPad: si quedó un campo activo (enlace o pegar), el teclado taparía «Aplicar»; se cierra antes de recortar
    document.activeElement?.blur?.();
    const url = URL.createObjectURL(file);
    const img = h('img.crop-img', { src: url, draggable: false });
    await new Promise(r => { img.onload = r; img.onerror = r; });
    if (!img.naturalWidth) { URL.revokeObjectURL(url); toast('No se pudo leer la imagen', 'err'); return null; }
    const keepAlpha = /png|webp|svg|gif/i.test(file.type);
    const clamp = U.clamp;
    return new Promise(resolve => {
      const shade = h('div.crop-shade');
      const frame = h('div.crop-frame', h('i.g.v1'), h('i.g.v2'), h('i.g.h1'), h('i.g.h2'), ['nw', 'ne', 'sw', 'se'].map(k => h('span.crop-h.' + k, { 'data-h': k })));
      const stage = h('div.crop-stage2', img, h('div.crop-clip', shade), frame);
      let W = 0, H = 0, r = null, done = false;
      // Modo edición (Moodboard): el recorte es opcional y se puede voltear la imagen
      let fx = 1, fy = 1, cropping = !edit;
      const showCrop = () => { frame.style.display = shade.style.display = cropping ? '' : 'none'; };
      const paint = () => {
        for (const el of [shade, frame]) Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      };
      const layout = () => {
        const old = W ? { ...r, W, H } : null;
        const vh = Math.min(window.innerHeight, window.visualViewport?.height || window.innerHeight);
        const sc = Math.min(window.innerWidth * .9 / img.naturalWidth, Math.max(120, vh - (edit ? 250 : 190)) / img.naturalHeight);
        W = Math.round(img.naturalWidth * sc); H = Math.round(img.naturalHeight * sc);
        Object.assign(stage.style, { width: W + 'px', height: H + 'px' });
        if (old) { const f = W / old.W; r = { x: old.x * f, y: old.y * f, w: old.w * f, h: old.h * f }; }
        else if (aspect) { let w = W, hh = w / aspect; if (hh > H) { hh = H; w = hh * aspect; } r = { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh }; }
        else r = { x: 0, y: 0, w: W, h: H };
        paint();
      };
      const finish = v => {
        if (done) return; done = true;
        window.removeEventListener('resize', layout); window.visualViewport?.removeEventListener('resize', layout); document.removeEventListener('keydown', onKey, true);
        ov.classList.add('out'); setTimeout(() => ov.remove(), 160);
        URL.revokeObjectURL(url); resolve(v);
      };
      const apply = async () => {
        if (edit && !cropping && fx === 1 && fy === 1) { finish(null); return; }
        try {
        const nw = img.naturalWidth, nh = img.naturalHeight;
        const rr = cropping ? r : { x: 0, y: 0, w: W, h: H };
        const f = nw / W;
        const sx = rr.x * f, sy = rr.y * f, sw = rr.w * f, sh = rr.h * f;
        const k = Math.min(1, max / Math.max(sw, sh));
        const canvas = h('canvas', { width: Math.max(1, Math.round(sw * k)), height: Math.max(1, Math.round(sh * k)) });
        const c2 = canvas.getContext('2d');
        c2.imageSmoothingQuality = 'high';
        // Se dibuja directamente la zona elegida (con el volteo): un lienzo del tamaño original agota la memoria del iPad con imágenes grandes
        const ox = fx < 0 ? nw - sx - sw : sx, oy = fy < 0 ? nh - sy - sh : sy;
        c2.translate(fx < 0 ? canvas.width : 0, fy < 0 ? canvas.height : 0); c2.scale(fx, fy);
        c2.drawImage(img, ox, oy, sw, sh, 0, 0, canvas.width, canvas.height);
        const type = keepAlpha ? 'image/png' : 'image/jpeg';
        let blob = await new Promise(res => { try { canvas.toBlob(res, type, .92); } catch { res(null); } });
        if (!blob) blob = await (await fetch(canvas.toDataURL(type, .92))).blob();
        const src = await window.native.saveMedia(await blob.arrayBuffer(), keepAlpha ? 'png' : 'jpg');
        finish(src);
        } catch (err) { console.error(err); toast('No se pudo guardar la imagen recortada', 'err'); }
      };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); apply(); }
      };
      // Mover el marco o redimensionarlo desde una esquina (manteniendo la proporción si la hay)
      frame.addEventListener('pointerdown', e => {
        e.preventDefault();
        const hk = e.target.dataset?.h;
        const sr = stage.getBoundingClientRect();
        const start = { ...r }, mx = e.clientX, my = e.clientY;
        const ax = hk ? (hk.includes('w') ? start.x + start.w : start.x) : 0;
        const ay = hk ? (hk.includes('n') ? start.y + start.h : start.y) : 0;
        const dx = hk && hk.includes('w') ? -1 : 1, dy = hk && hk.includes('n') ? -1 : 1;
        const move = ev => {
          if (!hk) {
            r.x = clamp(start.x + ev.clientX - mx, 0, W - start.w); r.y = clamp(start.y + ev.clientY - my, 0, H - start.h);
          } else {
            const px = clamp(ev.clientX - sr.left, 0, W), py = clamp(ev.clientY - sr.top, 0, H);
            const maxW = dx > 0 ? W - ax : ax, maxH = dy > 0 ? H - ay : ay;
            let w = Math.max(24, (px - ax) * dx), hh = Math.max(24, (py - ay) * dy);
            if (aspect) { w = Math.max(w, hh * aspect); hh = w / aspect; if (w > maxW) { w = maxW; hh = w / aspect; } if (hh > maxH) { hh = maxH; w = hh * aspect; } }
            else { w = Math.min(w, maxW); hh = Math.min(hh, maxH); }
            r = { x: dx > 0 ? ax : ax - w, y: dy > 0 ? ay : ay - hh, w, h: hh };
          }
          paint();
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
      const tool = (ic, label, fn) => h('button.crop-tool', { title: label, onclick: e => fn(e.currentTarget) }, icon(ic), h('span', label));
      const tools = edit && h('div.crop-tools',
        tool('crop', 'Recortar', btn => { cropping = !cropping; btn.classList.toggle('on', cropping); if (cropping) r = { x: 0, y: 0, w: W, h: H }; showCrop(); paint(); }),
        h('span.crop-sep'), h('span.crop-lbl', 'Editar'),
        tool('flip-horizontal-2', 'Voltear horizontal', () => { fx = -fx; img.style.transform = `scale(${fx},${fy})`; }),
        tool('flip-vertical-2', 'Voltear vertical', () => { fy = -fy; img.style.transform = `scale(${fx},${fy})`; }));
      const ov = h('div.crop-ov',
        h('button.crop-x', { title: 'Cancelar', onclick: () => finish(null) }, icon('x')),
        tools,
        stage,
        h('div.crop-foot',
          h('button.crop-cancel', { onclick: () => finish(null) }, 'Cancelar'),
          h('button.crop-apply', { onclick: apply }, icon('check'), edit ? 'Guardar' : 'Aplicar')));
      document.body.appendChild(ov);
      U.refreshIcons(ov);
      layout(); showCrop();
      window.addEventListener('resize', layout); window.visualViewport?.addEventListener('resize', layout);
      document.addEventListener('keydown', onKey, true);
    });
  }
  /** Vista previa de una imagen ya guardada con recorte y volteo. Devuelve la nueva ruta o null. */
  async function editImage(src) {
    try {
      let blob;
      if (/^media:/.test(src)) {
        const buf = await window.native.readMedia(src);
        if (!buf) throw new Error('no media');
        const ext = (src.split('.').pop() || 'png').toLowerCase();
        blob = new Blob([buf], { type: ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/' + ext });
      } else blob = await (await fetch(src)).blob();
      return cropImage(blob, { edit: true });
    } catch { toast('No se pudo abrir la imagen', 'err'); return null; }
  }
  /** Elegir una imagen y recortarla antes de usarla. */
  /* ----- Imágenes: archivo, arrastrar, pegar o enlace ----- */
  const IMG_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp' };
  /** Enlaces de resultados de Google («imgres?imgurl=…») y similares: la dirección real de la imagen. */
  function realImageUrl(raw) {
    let url = String(raw || '').trim();
    try {
      const u = new URL(url);
      const inner = u.searchParams.get('imgurl') || u.searchParams.get('mediaurl') || u.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner) && /google\.|bing\./i.test(u.hostname)) url = inner;
    } catch { /* no es una URL */ }
    return url;
  }
  /** ¿Se puede mostrar esta dirección como imagen? (sin enviar la página de origen, que algunos sitios bloquean) */
  const loadsAsImage = url => new Promise(res => { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = url; setTimeout(() => res(false), 12000); });
  /**
   * Imagen desde un enlace: en la app de Windows se descarga (también desde páginas como Pinterest, leyendo su imagen
   * principal); en la web, si el sitio no deja descargarla, se usa el enlace directo. Devuelve File, una URL o null.
   */
  const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
  async function imageFromUrl(raw) {
    let url = realImageUrl(raw);
    if (!/^https?:\/\//i.test(url)) { toast('El enlace debe empezar por https://', 'err'); return null; }
    if (window.native.fetchImage) {
      try {
        const r = await window.native.fetchImage(url);
        return new File([r.buf], 'imagen.' + (IMG_EXT[r.type] || 'png'), { type: r.type });
      } catch (e) {
        const msg = String(e?.message || e);
        toast(/NO_IMAGE/.test(msg) ? 'En esa página no hay ninguna imagen que se pueda usar. Prueba con «Copiar dirección de la imagen».' : 'No se pudo descargar la imagen de ese enlace', 'err', 6000);
        return null;
      }
    }
    // Web (iPad): las páginas de Pinterest no se pueden leer, pero sí los datos públicos del pin
    if (/(^|\.)pin\.it$/i.test(hostOf(url))) {
      toast('Los enlaces cortos de Pinterest (pin.it) no se pueden abrir desde la web. Abre el pin, mantén pulsada la imagen, elige «Copiar» y pulsa «Pegar».', 'err', 8000);
      return null;
    }
    const pin = /pinterest\.[a-z.]+\/pin\/(?:[^/?#]*--)?(\d+)/i.exec(url)?.[1];
    if (pin) {
      try {
        const j = await (await fetch('https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=' + pin, { referrerPolicy: 'no-referrer' })).json();
        const best = j.data?.[0]?.images?.['564x']?.url || Object.values(j.data?.[0]?.images || {}).pop()?.url;
        if (best) { const orig = best.replace(/\/\d+x\//, '/originals/'); url = (await loadsAsImage(orig)) ? orig : best; }
      } catch { /* sin datos del pin */ }
    } else if (/google\.[a-z.]+\/(search|imgres)/i.test(url) && url === String(raw).trim()) {
      toast('Ese es el enlace de la búsqueda de Google, no el de la imagen. Mantén pulsada la imagen, elige «Copiar» y pulsa «Pegar».', 'err', 8000);
      return null;
    }
    try {
      const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
      const type = (r.headers.get('content-type') || '').split(';')[0];
      if (r.ok && type.startsWith('image/')) return new File([await r.blob()], 'imagen.' + (IMG_EXT[type] || 'png'), { type });
    } catch { /* el sitio no permite descargarla: se usa el enlace */ }
    if (await loadsAsImage(url)) return url;
    toast('Ese enlace no es una imagen. En Pinterest o Google, mantén pulsada la imagen y elige «Copiar dirección de la imagen».', 'err', 7000);
    return null;
  }
  /** Imagen del portapapeles (o el enlace de una imagen copiada desde una página). */
  async function clipboardImage() {
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = item.types.find(t => t.startsWith('image/'));
          if (type) { const blob = await item.getType(type); return new File([blob], 'pegada.' + (IMG_EXT[type] || 'png'), { type }); }
        }
        for (const item of items) {
          for (const t of ['text/html', 'text/uri-list', 'text/plain']) {
            if (!item.types.includes(t)) continue;
            const txt = await (await item.getType(t)).text();
            const src = /<img[^>]+src=["']([^"']+)["']/i.exec(txt)?.[1] || /(https?:\/\/[^\s"'<>]+)/i.exec(txt)?.[1];
            if (src) return imageFromUrl(src.replace(/&amp;/g, '&'));
          }
        }
      } else if (navigator.clipboard?.readText) {
        const txt = await navigator.clipboard.readText();
        const src = /(https?:\/\/[^\s"'<>]+)/i.exec(txt || '')?.[1];
        if (src) return imageFromUrl(src);
      }
      toast('No hay ninguna imagen en el portapapeles', 'err');
    } catch { toast('No se pudo leer el portapapeles. Copia la imagen de nuevo y pulsa «Pegar».', 'err', 5000); }
    return null;
  }
  /** Convierte lo elegido (archivo o enlace) en una imagen guardada de World Forge. */
  const imageToMedia = async it => !it ? null : typeof it === 'string' ? it : U.fileToMedia(it);

  /** Lo que trae un evento de pegar o soltar: un archivo de imagen o la dirección de una imagen. */
  function imageFromData(dt) {
    if (!dt) return null;
    const f = [...(dt.files || [])].find(x => x.type.startsWith('image/'))
      || [...(dt.items || [])].filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).find(Boolean);
    if (f) return f;
    const html = dt.getData('text/html') || '', txt = dt.getData('text/uri-list') || dt.getData('text/plain') || '';
    const src = /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1] || /(https?:\/\/[^\s"'<>]+)/i.exec(txt)?.[1];
    return src && !/^data:|^blob:|^webkit-fake-url:/i.test(src) ? src.replace(/&amp;/g, '&') : null;
  }

  /**
   * Recuadro punteado para añadir imágenes, sin ventanas: clic para elegir un archivo, soltar una imagen,
   * «Pegar» (portapapeles) y «Usar un enlace» (campo en el propio recuadro).
   * onPick recibe la imagen ya guardada (o una lista si multiple). crop: opciones de recorte ({ aspect }) o null.
   */
  function imageDrop({ onPick, crop = null, multiple = false, title, sub, cls = '' } = {}) {
    title ??= multiple ? 'Añadir imágenes' : 'Añadir una imagen';
    sub ??= multiple ? 'Suelta imágenes aquí o haz clic para elegirlas.' : 'Suelta una imagen aquí o haz clic para elegir una.';
    const busy = on => box.classList.toggle('busy', on);
    // Archivo o enlace → imagen guardada (recortada si hace falta)
    const toSrc = async it => {
      if (!it) return null;
      if (typeof it === 'string') {
        const r = await imageFromUrl(it); if (!r) return null;
        it = r; if (typeof it === 'string') return it; // enlace que solo se puede mostrar (no recortar)
      }
      if (crop && !/gif/i.test(it.type)) return cropImage(it, crop);
      return U.fileToMedia(it);
    };
    const use = async items => {
      items = items.filter(Boolean); if (!items.length) return;
      document.activeElement?.blur?.(); urlRow.classList.add('hidden'); pasteZone.classList.add('hidden');
      busy(true);
      try {
        const out = [];
        for (const it of multiple ? items : items.slice(0, 1)) { const s = await toSrc(it); if (s) out.push(s); }
        if (out.length) onPick(multiple ? out : out[0]);
      } finally { busy(false); }
    };
    const pickFile = () => U.pickFiles({ multiple }).then(fs => use(fs.filter(f => f.type.startsWith('image/'))));

    // Campo para el enlace
    const urlIn = h('input', { placeholder: 'https://… (también sirve el enlace de Pinterest o de Google)', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); useUrl(); } if (e.key === 'Escape') { e.stopPropagation(); urlRow.classList.add('hidden'); } } });
    const useUrl = () => { const v = urlIn.value.trim(); if (!v) { urlIn.focus(); return; } use([v]); };
    const urlRow = h('div.imgdrop-url.hidden', urlIn, h('button.btn.primary.sm', { onclick: useUrl }, 'Usar'));
    // Zona para pegar a mano (iPad: mantener pulsado y «Pegar»; teclado: Ctrl/Cmd+V) cuando no se puede leer el portapapeles
    const pasteZone = h('div.imgdrop-paste.hidden', { contenteditable: 'true', 'data-ph': matchMedia('(hover: none)').matches ? 'Mantén pulsado aquí y elige «Pegar»' : 'Pulsa Ctrl+V (⌘+V) aquí para pegar la imagen' });
    pasteZone.addEventListener('paste', e => {
      const it = imageFromData(e.clipboardData);
      if (it) { e.preventDefault(); pasteZone.innerHTML = ''; pasteZone.classList.add('hidden'); use([it]); return; }
      // Safari a veces solo inserta la imagen en el campo: se lee de ahí
      setTimeout(async () => {
        const img = pasteZone.querySelector('img'); const src = img?.getAttribute('src') || '';
        pasteZone.innerHTML = '';
        if (/^(data|blob):/i.test(src)) { try { const blob = await (await fetch(src)).blob(); pasteZone.classList.add('hidden'); use([new File([blob], 'pegada.' + (IMG_EXT[blob.type] || 'png'), { type: blob.type || 'image/png' })]); return; } catch { /* sigue */ } }
        if (/^https?:/i.test(src)) { pasteZone.classList.add('hidden'); use([src]); return; }
        toast('No hay ninguna imagen en el portapapeles', 'err');
      }, 60);
    });
    pasteZone.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); pasteZone.classList.add('hidden'); } else if (!(e.ctrlKey || e.metaKey)) e.preventDefault(); });
    const paste = async () => {
      urlRow.classList.add('hidden');
      let got = null, failed = false;
      try {
        if (navigator.clipboard?.read) {
          const items = await navigator.clipboard.read();
          for (const item of items) { const type = item.types.find(t => t.startsWith('image/')); if (type) { const blob = await item.getType(type); got = new File([blob], 'pegada.' + (IMG_EXT[type] || 'png'), { type }); break; } }
          if (!got) for (const item of items) for (const t of ['text/html', 'text/uri-list', 'text/plain']) {
            if (got || !item.types.includes(t)) continue;
            const txt = await (await item.getType(t)).text();
            got = /<img[^>]+src=["']([^"']+)["']/i.exec(txt)?.[1]?.replace(/&amp;/g, '&') || /(https?:\/\/[^\s"'<>]+)/i.exec(txt)?.[1] || null;
          }
        } else failed = true;
      } catch { failed = true; }
      if (got) return use([got]);
      if (failed) { pasteZone.classList.remove('hidden'); pasteZone.focus(); return; }
      toast('No hay ninguna imagen en el portapapeles', 'err');
    };
    const link = (ic, label, fn) => h('button.imgdrop-link', { type: 'button', onclick: e => { e.stopPropagation(); fn(); } }, icon(ic), label);
    const box = h('div.imgdrop' + (cls ? '.' + cls : ''), {
      onclick: e => { if (!e.target.closest('button, input, .imgdrop-url, .imgdrop-paste')) pickFile(); }
    },
      icon('image-plus'), h('div.imgdrop-t', title), h('div.imgdrop-s', sub),
      h('div.imgdrop-links',
        link('clipboard', 'Pegar', paste),
        link('link', 'Usar un enlace', () => { pasteZone.classList.add('hidden'); urlRow.classList.toggle('hidden'); if (!urlRow.classList.contains('hidden')) urlIn.focus(); })),
      urlRow, pasteZone, h('div.imgdrop-wait', icon('loader-circle'), 'Cargando la imagen…'));
    box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); box.classList.add('over'); });
    box.addEventListener('dragleave', () => box.classList.remove('over'));
    box.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation(); box.classList.remove('over');
      const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
      use(files.length ? files : [imageFromData(e.dataTransfer)]);
    });
    refreshIcons(box);
    return box;
  }

  /** Elegir un archivo de imagen y recortarlo antes de usarlo. */
  async function pickCropped(opts = {}) {
    const [f] = await U.pickFiles();
    if (!f) return null;
    if (/gif/i.test(f.type)) return U.fileToMedia(f); // los GIF animados se usan tal cual
    return cropImage(f, opts);
  }

  /** Entrada de chips (etiquetas libres de texto) */
  function chipInput(list, onchange, placeholder = '+ Añadir…', cls = '') {
    const wrap = h('div.chip-input' + (cls ? '.' + cls : ''));
    const render = () => {
      wrap.innerHTML = '';
      list.forEach((t, i) => wrap.appendChild(h('span.chip', t, h('span.x', { onclick: () => { list.splice(i, 1); onchange(list); render(); } }, '×'))));
      const inp = h('input', { placeholder });
      inp.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === 'Tab' || e.key === ',') && inp.value.trim()) { e.preventDefault(); if (list.some(x => U.normalize(x) === U.normalize(inp.value.trim()))) { inp.value = ''; UI.toast('Esa opción ya existe', 'err'); return; } list.push(inp.value.trim()); onchange(list); render(); wrap.querySelector('input').focus(); }
        else if (e.key === 'Backspace' && !inp.value && list.length) { list.pop(); onchange(list); render(); wrap.querySelector('input').focus(); }
      });
      inp.addEventListener('blur', () => { if (inp.value.trim() && !list.some(x => U.normalize(x) === U.normalize(inp.value.trim()))) { list.push(inp.value.trim()); onchange(list); render(); } });
      wrap.appendChild(inp);
    };
    render();
    return wrap;
  }

  return { imageDrop, imageFromData, imageFromUrl, clipboardImage, imageToMedia, sound, toast, modal, confirm, prompt, toggle, tagPicker, tagChips, multiPick, imageStrip, lightbox, richText, pickLink, linkOptionsFor, colorChoices, PALETTE, emptyState, dragMove,
    pageHead, popover, closePopover, menu, ICONS, iconPicker, swatches, seg, range, prow, pickCharacters, pickWiki, chipInput, cropImage, pickCropped, editImage };
})();
