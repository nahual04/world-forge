/* TRAMAS: tablero de eventos, cronología y calendario */
'use strict';
(window.Views ||= {}).plots = (() => {
  const { h, icon } = U;
  const state = {};
  const st = b => (state[b.id] ||= { tab: 'board', plotId: 'all', filterPlot: '', filterChar: '', inbox: true, sideTab: 'loose' });
  const flowTo = x => typeof x === 'string' ? x : x?.to;
  const IN_SIDES = ['left', 'top']; // entradas de una tarjeta del tablero (derecha y abajo son salidas)
  const EV_COLORS = ['#e07a5f', '#f2cc8f', '#81b29a', '#5a9e4b', '#4f8fd6', '#3d405b', '#9b72cf', '#c44e52'];

  /**
   * Fila de colores: los de siempre y los propios (guardados en settings[key] para todos los modales, con tachita
   * para quitarlos). El círculo punteado con + abre el mismo selector de color del Moodboard.
   */
  function colorRow(base, key, get, set) {
    const wrap = h('div.swatches.ev-swatches');
    const own = () => (Store.data.settings[key] ||= []);
    const same = (a, z) => String(a || '').toLowerCase() === String(z || '').toLowerCase();
    const render = () => {
      wrap.innerHTML = '';
      const cur = get() || base[0];
      const sw = (c, isOwn) => h('span.swatch' + (isOwn ? '.own' : '') + (same(c, cur) ? '.sel' : ''), { title: c, style: { background: c }, onclick: () => { set(c); render(); } },
        isOwn && h('button.sw-x', { title: 'Quitar este color', onclick: e => {
          e.stopPropagation();
          Store.data.settings[key] = own().filter(x => !same(x, c));
          if (same(get(), c)) set(base[0]);
          Store.commit(); render();
        } }, '×'));
      base.forEach(c => wrap.appendChild(sw(c, false)));
      own().forEach(c => wrap.appendChild(sw(c, true)));
      wrap.appendChild(h('span.swatch.custom', { title: 'Añadir un color', onclick: e => Views.moodboard.colorPicker(cur, c => {
        c = c.toLowerCase();
        if (!base.some(x => same(x, c)) && !own().some(x => same(x, c))) { own().push(c); Store.commit(); }
        set(c); render();
      }, null, e.currentTarget) }, icon('plus')));
      U.refreshIcons(wrap);
    };
    render();
    return wrap;
  }

  /* ---------- Editor de evento ---------- */
  function openEvent(b, ev, plot, onDone, presetDate, presetExtra = {}) {
    const isNew = !ev;
    const draft = ev ? JSON.parse(JSON.stringify(ev)) : {
      id: U.uid(), title: '', date: presetDate || null, endDate: null, dateType: presetDate ? 'exact' : 'none', approx: { start: '', startYear: '', end: '', endYear: '' },
      images: [], desc: '', characters: [], wikiLinks: [], eventLinks: [], tags: [], color: null, icon: null, favorite: false, placed: true, chapterId: '',
      createdAt: new Date().toISOString(), ...presetExtra
    };
    draft.images ||= []; draft.characters ||= []; draft.wikiLinks ||= []; draft.eventLinks ||= []; draft.tags ||= [];
    draft.dateType ||= draft.date ? 'exact' : 'none';
    draft.approx ||= { start: '', startYear: '', end: '', endYear: '' };
    if (draft.placed === undefined) draft.placed = true;
    let plotId = plot?.id || b.plots[0]?.id;
    let moreOpen = !isNew;

    /* Banner de imagen */
    const banner = h('div');
    const drawBanner = () => {
      banner.innerHTML = '';
      const src = draft.images[0];
      // Sin imagen: recuadro punteado (clic, soltar, Pegar o enlace); la imagen se recorta con la proporción del banner (3:1)
      const el = h('div.ev-banner' + (src ? '.has' : ''), { style: { backgroundImage: U.bg(src) } },
        !src && UI.imageDrop({ cls: 'ev-drop', crop: { aspect: 3, max: 1800 }, onPick: s => { draft.images.unshift(s); drawBanner(); } }),
        src && h('div.imgbtns',
          h('button', { onclick: e => { e.stopPropagation(); draft.images.shift(); drawBanner(); } }, icon('trash-2'), 'Quitar imagen')),
        h('button.xbtn', { title: 'Cerrar', onclick: e => { e.stopPropagation(); m.close(); } }, icon('x')));
      banner.appendChild(el);
      U.refreshIcons(banner);
    };

    /* Título, favorito y fecha */
    const title = h('input.ev-title', { value: draft.title, placeholder: '¿Qué ocurre?' });
    const favBtn = h('button.icon-btn.fav-btn' + (draft.favorite ? '.on' : ''), { title: 'Destacar', onclick: () => { draft.favorite = !draft.favorite; favBtn.classList.toggle('on', draft.favorite); } }, icon('star'));
    const dateLbl = h('span.dt');
    const drawDate = () => { dateLbl.textContent = draft.dateType === 'exact' && draft.date ? Cal.formatRange(b.calendar, draft.date, draft.endDate) : Cal.evLabel(b.calendar, { ...draft, date: draft.dateType === 'exact' ? draft.date : null }); };
    drawDate();
    dateLbl.onclick = () => datePopover(dateLbl);
    function datePopover(anchor) {
      const box = h('div');
      const drawBox = () => {
        box.innerHTML = '';
        const tabs = UI.seg([{ value: 'exact', label: 'Exacta', icon: 'calendar' }, { value: 'approx', label: 'Aproximada', icon: 'hourglass' }, { value: 'none', label: 'Sin fecha', icon: 'calendar-x' }], draft.dateType, v => {
          draft.dateType = v;
          if (v === 'exact' && !draft.date) draft.date = { y: b.calendar.view?.year ?? b.calendar.currentYear, m: b.calendar.view?.month || 0, d: 1 };
          if (v !== 'exact') { draft.date = null; draft.endDate = null; }
          drawDate(); drawBox();
        });
        box.appendChild(tabs);
        if (draft.dateType === 'exact') {
          if (!b.calendar.configured) box.appendChild(h('p.note', 'Usa el calendario por defecto o configura uno propio en la vista Calendario de Tramas.'));
          const hasEnd = h('input', { type: 'checkbox', checked: !!draft.endDate, onchange: e => { draft.endDate = e.target.checked ? { ...draft.date } : null; drawDate(); drawBox(); } });
          box.append(h('div.lbl', { style: { margin: '12px 0 6px' } }, 'Inicio'), Cal.dateInput(b.calendar, draft.date, v => { draft.date = v; drawDate(); }),
            h('label.row.small.ui', { style: { margin: '10px 0 6px' } }, hasEnd, 'Dura varios días'),
            draft.endDate && Cal.dateInput(b.calendar, draft.endDate, v => { draft.endDate = v; drawDate(); }));
        } else if (draft.dateType === 'approx') {
          const a = draft.approx;
          box.append(h('p.note', 'Para momentos que no tienen un día concreto: una estación, una época o un periodo.'),
            h('div.lbl', 'Inicio'), h('div.row', { style: { margin: '4px 0 10px' } },
              h('input.grow', { value: a.start, placeholder: 'p. ej. Invierno de la Larga Noche', oninput: e => { a.start = e.target.value; drawDate(); } }),
              h('input', { type: 'number', value: a.startYear, placeholder: 'Año', style: { width: '90px' }, oninput: e => { a.startYear = e.target.value === '' ? '' : Number(e.target.value); drawDate(); } })),
            h('div.lbl', 'Fin'), h('div.row', { style: { marginTop: '4px' } },
              h('input.grow', { value: a.end, placeholder: 'p. ej. Principios de primavera', oninput: e => { a.end = e.target.value; drawDate(); } }),
              h('input', { type: 'number', value: a.endYear, placeholder: 'Año', style: { width: '90px' }, oninput: e => { a.endYear = e.target.value === '' ? '' : Number(e.target.value); drawDate(); } })));
        } else box.appendChild(h('p.note', 'Conserva su lugar en el orden de los eventos. Dale una fecha cuando la sepas: también puedes arrastrarlo a un día del calendario.'));
        U.refreshIcons(box);
      };
      drawBox();
      UI.popover(anchor, h('div.date-pop', box));
    }

    /* Descripción con menciones @ */
    // Campo editable: las menciones quedan resaltadas como en el Atelier (sin la @) y su nombre se actualiza solo
    const desc = h('div.ev-desc.ev-rich', { contenteditable: 'true', spellcheck: 'true', lang: 'es', 'data-ph': 'Describe el evento… escribe @ para mencionar personajes, lugares u otros eventos' });
    desc.innerHTML = draft.descHtml ? U.sanitize(draft.descHtml) : Views.atelier.mentionsFromText(b, draft.desc || '');
    // Los nombres de las menciones se leen siempre del elemento actual
    desc.querySelectorAll('span[data-type][data-id]').forEach(el => {
      el.className = 'mention'; el.contentEditable = 'false';
      const cur = { character: () => b.characters.find(x => x.id === el.dataset.id)?.name, wiki: () => b.wiki.find(x => x.id === el.dataset.id)?.title, event: () => Store.allEvents(b).find(x => x.ev.id === el.dataset.id)?.ev.title }[el.dataset.type]?.();
      if (cur) el.textContent = cur;
    });
    const markEmpty = () => desc.classList.toggle('is-empty', !desc.textContent.trim() && !desc.querySelector('.mention'));
    markEmpty(); desc.addEventListener('input', markEmpty);
    desc.addEventListener('click', e => { const mm = e.target.closest('.mention'); if (mm) Views.atelier.mentionPreview(b, mm, { refresh: () => {}, select: id => { UI.closePopover(); m.close(); App.go({ name: 'atelier', bookId: b.id, id }); } }, () => markEmpty()); });
    // Mismo desplegable de menciones que el Atelier
    Views.atelier.richMention(desc, b, { exclude: [draft.id], onPick: it => {
      const list = it.type === 'character' ? draft.characters : it.type === 'wiki' ? draft.wikiLinks : it.type === 'event' ? (draft.eventLinks ||= []) : null;
      if (list && !list.includes(it.id)) list.push(it.id);
      drawMore();
    } });
    const descText = () => desc.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();

    /* Más detalles */
    const more = h('div');
    const moreToggle = h('div.ev-more-t' + (moreOpen ? '.open' : ''), { onclick: () => { moreOpen = !moreOpen; moreToggle.classList.toggle('open', moreOpen); more.classList.toggle('hidden', !moreOpen); } }, icon('chevron-right'), 'Más detalles');
    function drawMore() {
      more.innerHTML = '';
      more.classList.toggle('hidden', !moreOpen);
      const chips = draft.characters.map(id => b.characters.find(c => c.id === id)).filter(Boolean).map(c => h('span.ev-chip',
        h('span.avatar', { style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name)), c.name, h('span.x', { onclick: () => { draft.characters.splice(draft.characters.indexOf(c.id), 1); drawMore(); } }, '×')));
      const wchips = draft.wikiLinks.map(id => b.wiki.find(w => w.id === id)).filter(Boolean).map(w => h('span.ev-chip', { title: w.title },
        h('span.avatar.ev-wav', { style: { backgroundImage: U.bg(w.image) } }, !w.image && icon(b.wikiCategories.find(c => c.id === w.categoryId)?.icon || 'scroll-text')),
        h('span', { style: { cursor: 'pointer' }, onclick: () => { m.close(); App.go({ name: 'wiki', bookId: b.id, id: w.id }); } }, w.title), h('span.x', { onclick: () => { draft.wikiLinks.splice(draft.wikiLinks.indexOf(w.id), 1); drawMore(); } }, '×')));
      draft.flow ||= [];
      const allFound = Store.allEvents(b), allEvs = allFound.map(x => x.ev);
      const evChip = (e, onRemove) => h('span.ev-chip.flow', { style: { '--plot-color': e.color || allFound.find(x => x.ev === e)?.plot.color || 'var(--accent)' }, title: 'Ver este evento', onclick: () => goTo(e) },
        h('span.fdot'), e.title || 'Sin título', h('span.x', { title: 'Quitar la conexión', onclick: ev2 => { ev2.stopPropagation(); onRemove(); drawMore(); } }, '×'));
      // Lleva a: las conexiones que salen de este evento
      const flowChips = draft.flow.map(x => allEvs.find(e => e.id === flowTo(x))).filter(Boolean)
        .map(e => evChip(e, () => { draft.flow = draft.flow.filter(x => flowTo(x) !== e.id); }));
      // Viene de: los eventos que se conectan con este
      const fromEvs = allEvs.filter(e => e.id !== draft.id && (e.flow || []).some(x => flowTo(x) === draft.id));
      const fromChips = fromEvs.map(e => evChip(e, () => { e.flow = e.flow.filter(x => flowTo(x) !== draft.id); Store.commit(b); }));
      const plotSel = h('select', { style: { maxWidth: '330px' }, onchange: e => { plotId = e.target.value; } }, b.plots.map(p => h('option', { value: p.id }, p.name || 'Trama sin nombre')));
      plotSel.value = plotId;
      const chapterSel = h('select', { style: { maxWidth: '330px' }, onchange: e => draft.chapterId = e.target.value }, h('option', { value: '' }, 'Sin asignar'), (b.atelier.docs || []).filter(d => (!d.type || d.type === 'doc') && !d.trashed).map(d => h('option', { value: d.id }, d.title || 'Sin título')));
      chapterSel.value = draft.chapterId || '';
      const mentioned = (b.atelier.docs || []).filter(d => !d.trashed && d.content && (d.content.includes(`data-id="${draft.id}"`) || (draft.title && d.content.includes('@' + (title.value || draft.title)))));
      more.append(h('div.ev-grid',
        h('span.lb', 'Personajes'), h('div.row.wrap', { style: { gap: '6px' } }, chips, h('button.round-add', { title: 'Añadir personajes', onclick: () => UI.pickCharacters(b, draft.characters, ids => { draft.characters = ids; drawMore(); }) }, icon('plus'))),
        h('span.lb', 'Wiki'), h('div.row.wrap', { style: { gap: '6px' } }, wchips, h('button.round-add', { title: 'Enlazar entradas', onclick: () => UI.pickWiki(b, draft.wikiLinks, ids => { draft.wikiLinks = ids; drawMore(); }) }, icon('plus'))),
        ),
      h('div.ev-field', h('span.lb', 'Color'), colorField()),
      h('div.ev-field', h('span.lb', 'Icono'), UI.iconPicker(draft.icon, ic => draft.icon = ic)),
      h('div.ev-seg', UI.seg([{ value: true, label: 'En el tablero', icon: 'waypoints' }, { value: false, label: 'Sin colocar', icon: 'inbox' }], draft.placed !== false, v => draft.placed = v, 'light')),
      h('div.ev-sec', 'Trama'),
      h('div.ev-grid', h('span.lb', 'Asignar a tramas'), plotSel),
      h('div.ev-sec', 'En el manuscrito'),
      h('div.ev-grid', h('span.lb', 'Se narra en'), chapterSel,
        h('span.lb', 'Mencionado en'), mentioned.length ? h('div.row.wrap', mentioned.map(d => h('span.chip.clickable', { onclick: () => { m.close(); App.go({ name: 'atelier', bookId: b.id, id: d.id }); } }, icon('feather'), d.title)))
          : h('span.italic.small', 'Aún no se menciona en el manuscrito. Escribe @ en el Atelier para vincularlo a un capítulo.')),
      h('div.ev-sec', 'Conexiones'),
      h('div.ev-grid',
        h('span.lb', 'Viene de'), fromChips.length ? h('div.row.wrap', { style: { gap: '6px' } }, fromChips) : h('span.italic.small', 'Ningún evento llega a este. Únelos en el tablero con las flechas de entrada (arriba e izquierda).'),
        h('span.lb', 'Lleva a'), flowChips.length ? h('div.row.wrap', { style: { gap: '6px' } }, flowChips) : h('span.italic.small', 'Este evento no lleva a ningún otro. Únelos en el tablero con las flechas de salida (abajo y derecha).')));
      U.refreshIcons(more);
    }

    const colorField = () => colorRow(EV_COLORS, 'eventColors', () => draft.color, c => { draft.color = c; });

    /** Pasa al evento conectado: guarda este (si es válido) y abre aquel en su lugar. */
    function goTo(e) {
      if (persist() === false) return;
      const found = Store.allEvents(b).find(x => x.ev.id === e.id);
      m.close(); onDone && onDone();
      if (found) openEvent(b, found.ev, found.plot, onDone);
    }
    const persist = () => {
      draft.title = title.value.trim() || 'Evento sin título';
      draft.desc = descText(); draft.descHtml = desc.innerHTML;
      if (draft.dateType !== 'exact') { draft.date = null; draft.endDate = null; }
      if (draft.endDate && draft.date && Cal.compare(draft.endDate, draft.date) < 0) { UI.toast('La fecha final es anterior a la inicial', 'err'); return false; }
      const target = b.plots.find(p => p.id === plotId) || b.plots[0];
      if (isNew) target.events.push(draft);
      else {
        const from = b.plots.find(p => p.events.some(e => e.id === ev.id));
        const idx = from.events.findIndex(e => e.id === ev.id);
        if (from === target) from.events[idx] = draft;
        else { from.events.splice(idx, 1); target.events.push(draft); }
      }
      Store.commit(b);
      return true;
    };
    const save = () => { if (persist() === false) return; UI.sound(isNew ? 'create' : 'success'); m.close(); onDone && onDone(); };

    const m = UI.modal({
      head: false, cls: 'ev-modal', outside: false,
      body: h('div', banner, h('div.ev-body',
        h('div.row', title, favBtn),
        h('div.ev-sub', dateLbl, h('span.muted', '•'), h('button.link-btn', { onclick: () => datePopover(dateLbl) }, 'Añadir tipo')),
        desc, moreToggle, more)),
      footer: [
        !isNew && h('button.link-btn.left', { style: { color: 'var(--danger)', marginRight: '10px' }, onclick: async () => {
          if (!(await UI.confirm(`¿Eliminar el evento "${ev.title}"?`))) return;
          for (const p of b.plots) p.events = p.events.filter(e => e.id !== ev.id);
          Store.commit(b); UI.sound('delete'); m.close(); onDone && onDone();
        } }, icon('trash-2'), 'Eliminar evento'),
        // Quitar de la línea de tiempo / lista: el evento pierde su fecha y pasa a "Sin fecha"
        !isNew && ev.date && h('button.link-btn.ev-undate', { title: 'Quita la fecha del evento y lo pasa a la barra “Sin fecha”', onclick: () => {
          draft.title = title.value.trim() || draft.title || 'Evento sin título';
          draft.desc = descText(); draft.descHtml = desc.innerHTML;
          Object.assign(draft, { dateType: 'none', date: null, endDate: null });
          const from = b.plots.find(p => p.events.some(e => e.id === ev.id));
          if (from) from.events[from.events.findIndex(e => e.id === ev.id)] = draft;
          st(b).undatedOpen = true;
          Store.commit(b); UI.sound('drop'); m.close(); UI.toast('Evento movido a “Sin fecha”'); onDone && onDone();
        } }, icon('calendar-x'), 'Quitar de la línea de tiempo'),
        App.route.name !== 'plots' && h('button.link-btn' + (isNew ? '.left' : ''), { onclick: () => { save(); App.go({ name: 'plots', bookId: b.id }); } }, icon('arrow-up-right'), 'Abrir en tramas'),
        h('button.btn.ghost', { style: isNew && App.route.name === 'plots' ? { marginLeft: 'auto' } : {}, onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: save }, 'Guardar')
      ]
    });
    m.box.querySelector('.modal-body').style.padding = '0';
    drawBanner(); drawMore();
    setTimeout(() => isNew && title.focus(), 40);
  }

  function openPlot(b, plot, onDone) {
    const isNew = !plot;
    const p = plot ? { ...plot } : { id: U.uid(), name: '', color: UI.PALETTE[b.plots.length % UI.PALETTE.length], description: '', events: [] };
    const name = h('input', { value: p.name, placeholder: 'ej. La venganza de Elara' });
    const desc = h('textarea', { rows: 3, placeholder: 'De qué trata esta línea argumental' });
    desc.value = p.description || '';
    const m = UI.modal({
      title: isNew ? 'Nueva trama' : 'Editar trama',
      body: h('div.stack', h('label.field', h('span', 'Nombre'), name), h('div.field.plot-colors', h('span.lbl', 'Color'), colorRow(UI.PALETTE, 'plotColors', () => p.color, c => { p.color = c; })), h('label.field', h('span', 'Descripción'), desc)),
      footer: [
        !isNew && h('button.btn.danger.left', { onclick: async () => {
          if (b.plots.length <= 1) { UI.toast('Debe existir al menos una trama', 'err'); return; }
          if (!(await UI.confirm(`Se eliminará la trama "${plot.name}" y sus ${plot.events.length} eventos.`))) return;
          b.plots.splice(b.plots.indexOf(plot), 1); Store.commit(b); m.close(); st(b).plotId = 'all'; onDone();
        } }, icon('trash-2'), 'Eliminar'),
        h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: () => {
          p.name = name.value.trim() || 'Trama sin nombre'; p.description = desc.value;
          if (isNew) { b.plots.push(p); st(b).plotId = p.id; } else Object.assign(plot, p);
          Store.commit(b); UI.sound('create'); m.close(); onDone();
        } }, 'Guardar')
      ]
    });
  }

  function avatars(b, ids) {
    const cs = (ids || []).map(id => b.characters.find(c => c.id === id)).filter(Boolean);
    if (!cs.length) return null;
    return h('div.avatars', cs.slice(0, 6).map(c => h('div.avatar', { title: c.name, style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name))),
      cs.length > 6 ? h('span.small.muted', { style: { marginLeft: '6px', alignSelf: 'center' } }, '+' + (cs.length - 6)) : null);
  }

  const evColor = (ev, plot) => ev.color || plot.color;

  function eventCard(b, ev, p, rerender, { showPlot, draggablePlot } = {}) {
    const card = h('div.event-card', { style: { '--plot-color': evColor(ev, p) }, onclick: () => openEvent(b, ev, p, rerender) },
      ev.images?.[0] && h('div.img', { style: { backgroundImage: U.bg(ev.images[0]) } }),
      h('div.body',
        h('div.date', icon(ev.dateType === 'approx' ? 'hourglass' : 'calendar'), Cal.evLabel(b.calendar, ev)),
        h('h3', ev.icon && icon(ev.icon), h('span.grow', ev.title), ev.favorite && h('span.fav', icon('star'))),
        ev.desc && h('p', ev.desc),
        h('div.row.between', { style: { marginTop: 'auto' } },
          avatars(b, ev.characters) || h('span'),
          h('div.row', { style: { gap: '4px' } },
            showPlot && h('span.chip', h('span.dot', { style: { background: p.color } }), p.name),
            ev.wikiLinks?.length ? h('span.chip', icon('link'), ev.wikiLinks.length) : null)),
        ev.tags?.length ? h('div.row.wrap', { style: { gap: '4px' } }, UI.tagChips(ev.tags)) : null));
    if (draggablePlot) {
      card.draggable = true;
      card.addEventListener('dragstart', e => { e.dataTransfer.setData('text/event', ev.id); card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('drop-before'); });
      card.addEventListener('dragleave', () => card.classList.remove('drop-before'));
      card.addEventListener('drop', e => {
        e.preventDefault(); card.classList.remove('drop-before');
        const id = e.dataTransfer.getData('text/event');
        const from = draggablePlot.events.findIndex(x => x.id === id);
        if (from < 0) return;
        const moved = draggablePlot.events.splice(from, 1)[0];
        draggablePlot.events.splice(draggablePlot.events.findIndex(x => x.id === ev.id), 0, moved);
        Store.commit(b); UI.sound('drop'); rerender();
      });
    }
    return card;
  }

  /* ---------- Vista: tablero (pizarra de puntos con tarjetas enlazables) ---------- */
  const boardViews = {}; // pan/zoom por libro
  function boardTab(container, b, rerender) {
    const s = st(b);
    const CW = 300;
    const T = (boardViews[b.id] ||= { x: 40, y: 30, k: 1, fitted: false });
    const all = Store.allEvents(b);
    const plot = b.plots.find(p => p.id === s.plotId);
    const inPlot = x => !plot || x.plot === plot;
    const placed = all.filter(x => x.ev.placed !== false && inPlot(x));
    const loose = all.filter(x => x.ev.placed === false && inPlot(x));
    s.inbox ??= true;

    const stage = h('div.pb-stage');
    const world = h('div.pb-world');
    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs = {}) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) x.setAttribute(k, v); return x; };
    const links = svgEl('svg', { class: 'pb-links', width: 1, height: 1 });
    world.appendChild(links);
    stage.appendChild(world);
    const applyT = () => { world.style.transform = `translate(${T.x}px, ${T.y}px) scale(${T.k})`; stage.style.backgroundPosition = `${T.x}px ${T.y}px`; stage.style.backgroundSize = `${18 * T.k}px ${18 * T.k}px`; };
    const toWorld = (cx, cy) => { const r = stage.getBoundingClientRect(); return { x: (cx - r.left - T.x) / T.k, y: (cy - r.top - T.y) / T.k }; };

    // Posición inicial de las tarjetas que aún no la tienen
    let changed = false;
    placed.forEach((x, i) => { if (x.ev.bx == null) { x.ev.bx = 40 + (i % 3) * (CW + 80); x.ev.by = 40 + Math.floor(i / 3) * 320; changed = true; } });
    if (changed) Store.commit(b);

    /* ----- Tarjetas ----- */
    const cardEls = {};
    for (const { ev, plot: p } of placed) {
      const card = eventCard(b, ev, p, rerender, { showPlot: !plot });
      card.classList.add('pb-card');
      if (ev.locked) card.classList.add('locked');
      const wrap = h('div.pb-node', { 'data-id': ev.id, style: { left: ev.bx + 'px', top: ev.by + 'px', width: CW + 'px' } }, card,
        h('button.pb-lock', { title: ev.locked ? 'Desbloquear' : 'Bloquear (no se mueve ni se manda al almacén)', onclick: e => { e.stopPropagation(); ev.locked = !ev.locked; Store.commit(b); rerender(); } }, icon(ev.locked ? 'lock' : 'lock-open')),
        h('button.pb-del', { title: 'Eliminar evento', onclick: async e => { e.stopPropagation(); if (!(await UI.confirm('¿Eliminar el evento “' + (ev.title || 'Sin título') + '”?', { title: '¿Eliminar evento?' }))) return; for (const q of b.plots) { q.events = q.events.filter(x => x.id !== ev.id); for (const x of q.events) if (x.flow) x.flow = x.flow.filter(id => (id.to || id) !== ev.id); } Store.commit(b); UI.sound('delete'); rerender(); } }, icon('trash-2')),
        ...['left', 'right', 'top', 'bottom'].map(side => h('span.pb-handle.' + side + (IN_SIDES.includes(side) ? '.in' : '.out'), { 'data-side': side,
          title: IN_SIDES.includes(side) ? 'Entrada: arrastra hasta la salida de otro evento (viene de)' : 'Salida: arrastra hasta la entrada de otro evento (lleva a)',
          onmousedown: e => startLink(e, ev, side) }, icon(side === 'top' || side === 'bottom' ? 'chevron-down' : 'chevron-right'))));
      // Arrastrar la tarjeta (un clic sin mover abre el evento)
      let moved = false;
      card.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); moved = false; }, true);
      card.addEventListener('dblclick', e => { e.stopPropagation(); openEvent(b, ev, p, rerender); });
      wrap.addEventListener('mousedown', e => {
        if (e.button !== 0 || e.target.closest('.pb-handle, .pb-lock, .pb-del')) return;
        e.stopPropagation();
        if (ev.locked) return;
        const ox = ev.bx, oy = ev.by;
        moved = false;
        UI.dragMove(e, {
          onMove: (dx, dy) => { if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (!moved) return; ev.bx = Math.round(ox + dx / T.k); ev.by = Math.round(oy + dy / T.k); wrap.style.left = ev.bx + 'px'; wrap.style.top = ev.by + 'px'; drawLinks(); },
          onEnd: () => { if (moved) Store.commit(b); }
        });
      });
      world.appendChild(wrap);
      cardEls[ev.id] = wrap;
    }

    /* ----- Enlaces entre eventos -----
     * Cada tarjeta tiene 2 entradas (izquierda y arriba) y 2 salidas (derecha y abajo). Un enlace va siempre de una
     * salida a una entrada, y entre dos mismas tarjetas solo puede haber un enlace. */
    const anchor = (id, side) => {
      const el = cardEls[id]; if (!el) return null;
      const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, hh = el.offsetHeight;
      return { left: { x, y: y + hh / 2 }, right: { x: x + w, y: y + hh / 2 }, top: { x: x + w / 2, y }, bottom: { x: x + w / 2, y: y + hh } }[side];
    };
    const bestSides = (a, z) => {
      const A = cardEls[a], Z = cardEls[z];
      const ax = A.offsetLeft + A.offsetWidth / 2, ay = A.offsetTop + A.offsetHeight / 2, zx = Z.offsetLeft + Z.offsetWidth / 2, zy = Z.offsetTop + Z.offsetHeight / 2;
      if (Math.abs(zx - ax) >= Math.abs(zy - ay) * .8) return zx >= ax ? ['right', 'left'] : ['left', 'right'];
      return zy >= ay ? ['bottom', 'top'] : ['top', 'bottom'];
    };
    const curve = (p, q, sa, sz) => {
      const d = Math.max(60, Math.hypot(q.x - p.x, q.y - p.y) / 2.4);
      const off = { left: [-d, 0], right: [d, 0], top: [0, -d], bottom: [0, d] };
      return `M${p.x},${p.y} C${p.x + off[sa][0]},${p.y + off[sa][1]} ${q.x + off[sz][0]},${q.y + off[sz][1]} ${q.x},${q.y}`;
    };
    function drawLinks() {
      links.innerHTML = '';
      const defs = svgEl('defs');
      const mk = svgEl('marker', { id: 'pbArrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' });
      mk.appendChild(svgEl('path', { d: 'M0,1 L9,5 L0,9', fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.6 }));
      defs.appendChild(mk); links.appendChild(defs);
      for (const { ev } of placed) for (const link of ev.flow || []) {
        const to = flowTo(link);
        if (!cardEls[to]) continue;
        const [sa, sz] = typeof link === 'object' && link.out && link.in ? [link.out, link.in] : ioSides(ev.id, to);
        const p = anchor(ev.id, sa), q = anchor(to, sz);
        const d = curve(p, q, sa, sz);
        const g = svgEl('g', { class: 'pb-link' });
        const path = svgEl('path', { d, class: 'pb-line', 'marker-end': 'url(#pbArrow)' });
        const hit = svgEl('path', { d, class: 'pb-hit' });
        hit.addEventListener('mousedown', e => e.stopPropagation());
        hit.addEventListener('click', e => {
          e.stopPropagation();
          const a = h('div', { style: { position: 'fixed', left: e.clientX + 'px', top: e.clientY + 'px', width: '1px', height: '1px' } });
          document.body.appendChild(a);
          UI.menu(a, [{ label: 'Eliminar enlace', icon: 'unlink', onclick: () => { ev.flow = ev.flow.filter(x => flowTo(x) !== to); Store.commit(b); UI.sound('delete'); drawLinks(); } }], { plain: true });
          setTimeout(() => a.remove());
        });
        g.append(path, hit);
        links.appendChild(g);
      }
    }
    /** Lados de un enlace sin lados guardados: la salida y la entrada más naturales según la posición. */
    function ioSides(a, z) {
      const A = cardEls[a], Z = cardEls[z];
      const dx = (Z.offsetLeft + Z.offsetWidth / 2) - (A.offsetLeft + A.offsetWidth / 2), dy = (Z.offsetTop + Z.offsetHeight / 2) - (A.offsetTop + A.offsetHeight / 2);
      return Math.abs(dx) >= Math.abs(dy) * .8 ? ['right', 'left'] : ['bottom', 'top'];
    }
    // ¿Ya hay una flecha de x hacia y? (la contraria, y → x, no cuenta: así se pueden formar bucles)
    const linked = (x, y) => (all.find(f => f.ev.id === x)?.ev.flow || []).some(l => flowTo(l) === y);
    function startLink(e, ev, side) {
      e.preventDefault(); e.stopPropagation();
      const fromIn = IN_SIDES.includes(side);
      const p = anchor(ev.id, side);
      const tmp = svgEl('path', { class: 'pb-line drafting' });
      links.appendChild(tmp);
      const targetAt = m => {
        const el = document.elementFromPoint(m.clientX, m.clientY);
        const node = el?.closest('.pb-node');
        return node && node.dataset.id !== ev.id ? { node, handle: el.closest('.pb-handle') } : null;
      };
      UI.dragMove(e, {
        onMove: (_dx, _dy, m) => {
          const q = toWorld(m.clientX, m.clientY);
          tmp.setAttribute('d', `M${p.x},${p.y} L${q.x},${q.y}`);
          world.querySelectorAll('.pb-node.drop, .pb-handle.ok, .pb-handle.bad').forEach(x => x.classList.remove('drop', 'ok', 'bad'));
          const t = targetAt(m);
          if (!t) return;
          t.node.classList.add('drop');
          // Una entrada solo se une con una salida y al revés
          if (t.handle) t.handle.classList.add(IN_SIDES.includes(t.handle.dataset.side) !== fromIn ? 'ok' : 'bad');
        },
        onEnd: (_dx, _dy, m) => {
          tmp.remove();
          world.querySelectorAll('.pb-node.drop, .pb-handle.ok, .pb-handle.bad').forEach(x => x.classList.remove('drop', 'ok', 'bad'));
          const t = targetAt(m);
          if (!t) return;
          const other = t.node.dataset.id;
          let otherSide = t.handle?.dataset.side;
          if (otherSide && IN_SIDES.includes(otherSide) === fromIn) {
            UI.toast(fromIn ? 'Una entrada solo se puede unir con una salida' : 'Una salida solo se puede unir con una entrada', 'err');
            return;
          }
          // Salida → entrada: «lleva a» en el origen y «viene de» en el destino
          const [src, dst] = fromIn ? [other, ev.id] : [ev.id, other];
          // Solo una flecha en cada sentido; la de vuelta (B → A) sí se permite para formar un bucle
          if (linked(src, dst)) { UI.toast('Estos eventos ya están conectados en ese sentido', 'err'); return; }
          let auto = ioSides(src, dst);
          // Si ya existe la flecha contraria, la de vuelta usa el otro eje para que no se superpongan
          const back = (all.find(f => f.ev.id === dst)?.ev.flow || []).find(l => flowTo(l) === src);
          if (back) { const bs = typeof back === 'string' ? ioSides(dst, src) : [back.out, back.in]; if (auto[0] === bs[0] || auto[1] === bs[1]) auto = auto[0] === 'right' ? ['bottom', 'top'] : ['right', 'left']; }
          const out = fromIn ? (otherSide || auto[0]) : side;
          const inn = fromIn ? side : (otherSide || auto[1]);
          const srcEv = all.find(f => f.ev.id === src)?.ev; if (!srcEv) return;
          (srcEv.flow ||= []).push({ to: dst, out, in: inn });
          Store.commit(b); UI.sound('success');
          drawLinks();
        }
      });
    }

    /* ----- Barra lateral plegable: pestañas Tramas / Sin colocar ----- */
    const sideBody = h('div.pb-side-body');
    const drawSide = () => {
      sideBody.innerHTML = '';
      if (s.sideTab === 'plots') {
        sideBody.append(
          h('div.pb-hint', icon('milestone'), 'Elige la trama que quieres ver en el tablero'),
          h('div.pb-plots',
            h('div.pb-plot-row' + (!plot ? '.on' : ''), { onclick: () => { s.plotId = 'all'; rerender(); } }, icon('layers'), h('span.grow', 'Todas las tramas'), h('span.pb-count', String(all.length))),
            b.plots.map(p => h('div.pb-plot-row' + (plot === p ? '.on' : ''), { onclick: () => { s.plotId = p.id; rerender(); } },
              h('span.dot', { style: { background: p.color } }), h('span.grow', p.name),
              h('button.pb-plot-edit', { title: 'Editar trama', onclick: e => { e.stopPropagation(); openPlot(b, p, rerender); } }, icon('pencil')),
              h('span.pb-count', String(p.events.length)))),
            h('button.btn.dashed.pb-new-plot', { onclick: () => openPlot(b, null, rerender) }, icon('plus'), 'Nueva trama')));
      } else {
        sideBody.append(
          h('div.pb-hint', icon('move'), 'Arrastra al tablero'),
          h('div.pb-loose', loose.length ? loose.map(({ ev, plot: p }) => {
            const it = h('div.pb-loose-item', { draggable: 'true', style: { '--plot-color': evColor(ev, p) }, ondblclick: () => openEvent(b, ev, p, rerender) },
              h('b', ev.title || 'Sin título'),
              (ev.characters || []).length ? h('span', icon('user'), (ev.characters || []).map(id => b.characters.find(c => c.id === id)?.name).filter(Boolean).join(', ')) : null);
            it.addEventListener('dragstart', e => { e.dataTransfer.setData('text/pb-event', ev.id); e.dataTransfer.effectAllowed = 'move'; });
            return it;
          }) : h('p.small.muted.italic', { style: { padding: '10px 4px' } }, 'No hay eventos sin colocar.')));
      }
      U.refreshIcons(sideBody);
    };
    const tabsSide = UI.seg([{ value: 'plots', label: 'Tramas', icon: 'milestone' }, { value: 'loose', label: `Sin colocar · ${loose.length}`, icon: 'inbox' }], s.sideTab, v => { s.sideTab = v; drawSide(); }, 'pb-tabs');
    const side = h('div.pb-side' + (s.inbox ? '' : '.closed'), tabsSide, sideBody);
    drawSide();
    const setSide = open => {
      s.inbox = open;
      side.classList.toggle('closed', !open);
      toggleBtn.classList.toggle('open', open);
      toggleBtn.title = open ? 'Ocultar la barra lateral' : 'Mostrar tramas y eventos sin colocar';
    };
    const toggleBtn = h('button.pb-side-toggle' + (s.inbox ? '.open' : ''), { title: s.inbox ? 'Ocultar la barra lateral' : 'Mostrar tramas y eventos sin colocar', onclick: () => setSide(!s.inbox) },
      icon('chevron-left'));
    stage.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/pb-event')) e.preventDefault(); });
    stage.addEventListener('drop', e => {
      const id = e.dataTransfer.getData('text/pb-event'); if (!id) return;
      e.preventDefault();
      const found = all.find(x => x.ev.id === id); if (!found) return;
      const p = toWorld(e.clientX, e.clientY);
      Object.assign(found.ev, { placed: true, bx: Math.round(p.x - CW / 2), by: Math.round(p.y - 40) });
      Store.commit(b); UI.sound('drop'); rerender();
    });

    /* ----- Tramas (selector y creación) ----- */
    const plotBtn = h('button.pb-plot', { title: 'Tramas' }, h('span.dot', { style: { background: plot?.color || 'var(--accent)' } }), plot ? plot.name : 'Todas las tramas', icon('chevron-down'));
    plotBtn.onclick = () => UI.menu(plotBtn, [
      { label: 'Todas las tramas', icon: 'layers', sel: !plot, onclick: () => { s.plotId = 'all'; rerender(); } },
      ...b.plots.map(p => ({ label: `${p.name} (${p.events.length})`, icon: 'milestone', sel: plot === p, onclick: () => { s.plotId = p.id; rerender(); } })),
      '-',
      { label: 'Nueva trama', icon: 'plus', onclick: () => openPlot(b, null, rerender) },
      plot && { label: 'Editar esta trama', icon: 'settings-2', onclick: () => openPlot(b, plot, rerender) }
    ].filter(Boolean), { plain: true, title: 'Tramas' });

    /* ----- Pan, zoom, encuadre ----- */
    stage.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('.pb-node, .pb-side, .pb-tools, .pb-zoom, .pb-top, .pb-side-toggle')) return;
      const ox = T.x, oy = T.y;
      stage.classList.add('panning');
      UI.dragMove(e, { onMove: (dx, dy) => { T.x = ox + dx; T.y = oy + dy; applyT(); }, onEnd: () => stage.classList.remove('panning') });
    });
    stage.addEventListener('wheel', e => {
      if (e.target.closest('.pb-side')) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = U.clamp(T.k * (e.deltaY < 0 ? 1.1 : 0.9), 0.25, 2.5);
      T.x = mx - (mx - T.x) * (k / T.k); T.y = my - (my - T.y) * (k / T.k); T.k = k; applyT();
    }, { passive: false });
    const zoom = f => { const r = stage.getBoundingClientRect(); const k = U.clamp(T.k * f, 0.25, 2.5); T.x = r.width / 2 - (r.width / 2 - T.x) * (k / T.k); T.y = r.height / 2 - (r.height / 2 - T.y) * (k / T.k); T.k = k; applyT(); };
    const fit = (pad = 60) => {
      const els = Object.values(cardEls); const r = stage.getBoundingClientRect();
      if (!els.length) { T.x = 40; T.y = 30; T.k = 1; applyT(); return; }
      const left = s.inbox ? 340 : 0;
      const x0 = Math.min(...els.map(e => e.offsetLeft)), y0 = Math.min(...els.map(e => e.offsetTop));
      const x1 = Math.max(...els.map(e => e.offsetLeft + e.offsetWidth)), y1 = Math.max(...els.map(e => e.offsetTop + e.offsetHeight));
      T.k = U.clamp(Math.min((r.width - left - pad * 2) / (x1 - x0), (r.height - pad * 2) / (y1 - y0)), 0.25, 1.2);
      T.x = left + (r.width - left) / 2 - (x0 + x1) / 2 * T.k; T.y = r.height / 2 - (y0 + y1) / 2 * T.k; applyT();
    };

    /* ----- Limpiar (al almacén) y exportar ----- */
    function clearBoard() {
      let m;
      m = UI.modal({ head: false, size: 'sm', cls: 'mb-confirm', body: h('div',
        h('div.mbc-head', h('span.mbc-ic.warn', icon('triangle-alert')), h('h2', '¿Limpiar lienzo?'), h('button.icon-btn', { onclick: () => m.close() }, icon('x'))),
        h('p', 'Todas las tarjetas del tablero (salvo las bloqueadas) pasarán al almacén. No se borra nada: fechas, conexiones y personajes se conservan, y puedes volver a colocarlas cuando quieras.'),
        h('div.mbc-foot', h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn.primary', { onclick: () => { for (const { ev } of placed) if (!ev.locked) ev.placed = false; Store.commit(b); UI.sound('drop'); m.close(); s.inbox = true; rerender(); } }, 'Mover al almacén'))) });
      U.refreshIcons(m.box);
    }
    async function exportAs(fmt) {
      if (!placed.length) return UI.toast('No hay tarjetas en el tablero', 'err');
      const saved = { ...T };
      stage.classList.add('exporting'); fit(40);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))));
      const r = stage.getBoundingClientRect();
      let png;
      try { png = await window.native.captureRect({ x: r.left, y: r.top, width: r.width, height: r.height }); }
      finally { stage.classList.remove('exporting'); Object.assign(T, saved); applyT(); }
      const title = (`Tramas - ${plot ? plot.name : b.title}`).replace(/[\\/:*?"<>|]/g, '');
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
      else if (res?.error) UI.toast('No se pudo exportar el tablero', 'err');
    }
    function exportDialog() {
      let m;
      const opt = (fmt, t, d) => h('button.mbx-opt', { onclick: () => { m.close(); exportAs(fmt); } }, h('span.mbx-ic', icon('file-down')), h('div', h('b', t), h('span', d)));
      m = UI.modal({ title: 'Exportar tablero', size: 'sm', cls: 'mb-export', body: h('div',
        h('p.mbx-sub', 'Elige un formato y después la carpeta donde quieres guardar el archivo.'),
        opt('png', 'PNG', 'Alta calidad, soporta transparencia'), opt('jpg', 'JPG', 'Tamaño de archivo reducido, universal'), opt('pdf', 'PDF', 'Formato documento, listo para imprimir')) });
      U.refreshIcons(m.box);
    }

    stage.append(
      side, toggleBtn,
      h('div.pb-top', plotBtn),
      h('button.pb-add', { title: 'Añadir evento', onclick: () => openEvent(b, null, plot || b.plots[0], rerender) }, icon('plus')),
      h('div.pb-tools',
        h('button.pb-tool.danger', { title: 'Limpiar lienzo (mover al almacén)', onclick: clearBoard }, icon('eraser')),
        h('button.pb-tool.primary', { title: 'Exportar', onclick: exportDialog }, icon('download'))),
      h('div.pb-zoom',
        h('button.icon-btn', { title: 'Acercar', onclick: () => zoom(1.2) }, icon('plus')),
        h('button.icon-btn', { title: 'Alejar', onclick: () => zoom(1 / 1.2) }, icon('minus')),
        h('button.icon-btn', { title: 'Encajar', onclick: () => fit() }, icon('scan'))),
      !placed.length && h('div.pb-empty', icon('milestone'), h('h3', all.length ? 'El tablero está vacío' : 'Sin eventos todavía'), h('p', all.length ? 'Arrastra eventos desde “Sin colocar” o crea uno nuevo con +.' : 'Crea el primer evento con el botón + de la derecha.')));
    container.appendChild(stage);
    applyT();
    requestAnimationFrame(() => { drawLinks(); if (!T.fitted && placed.length) { T.fitted = true; fit(); drawLinks(); } });
  }

  /* ---------- Vista: cronología (línea de tiempo horizontal y lista por personajes / wiki) ----------
     La vista es un visor propio (inicio + píxeles por día): se dibuja solo lo visible, así un rango de
     100 años o más se desplaza y amplía con fluidez (arrastre, rueda del ratón y botones de zoom). */
  function chronoTab(container, b, rerender) {
    const s = st(b);
    const cal = b.calendar;
    s.chronoView ||= 'timeline'; s.listGroup ||= 'chars'; s.chronoQ ??= ''; s.undatedOpen ??= false;
    const nq = U.normalize(s.chronoQ);
    const all = Store.allEvents(b).filter(x => !nq || U.normalize([x.ev.title, x.ev.desc].join(' ')).includes(nq));
    const dated = all.filter(x => x.ev.date);
    const undated = all.filter(x => !x.ev.date);
    const yl = Cal.daysInYear(cal);
    const abs = d => Cal.absDay(cal, d);
    const present = cal.present || { y: Number(cal.currentYear) || (cal.view?.year ?? 1), m: 0, d: 1 };
    const presentAbs = abs(present);
    const fromAbs = n => { let y = Math.floor(n / yl), r = n - y * yl, m = 0; while (m < cal.months.length - 1 && r >= Number(cal.months[m].days)) { r -= Number(cal.months[m].days); m++; } return { y, m, d: r + 1 }; };
    const endAbs = ev => ev.endDate ? Math.max(abs(ev.date), abs(ev.endDate)) : abs(ev.date);
    const monthName = m => cal.months[m]?.name || '';
    // Rango: 100 años alrededor del presente, ampliado si hay eventos fuera
    let yMin = present.y - 50, yMax = present.y + 50;
    for (const { ev } of dated) { yMin = Math.min(yMin, ev.date.y - 1); yMax = Math.max(yMax, (ev.endDate || ev.date).y + 1); }
    const d0 = yMin * yl, d1 = (yMax + 1) * yl;
    const evRange = () => dated.length ? [Math.min(...dated.map(x => abs(x.ev.date))), Math.max(...dated.map(x => endAbs(x.ev)))] : null;

    /* ----- Visor compartido por ambas vistas ----- */
    const vp = s.chronoVp ||= { start: null, px: null };
    let viewEl = null, paint = () => {};
    const width = () => viewEl?.clientWidth || 1000;
    const minPx = () => width() / (d1 - d0);
    const clampVp = () => {
      vp.px = U.clamp(vp.px, minPx(), 220);
      const span = width() / vp.px;
      vp.start = U.clamp(vp.start, d0 - span * .1, d1 - span * .9);
    };
    const initVp = () => {
      if (vp.px == null) { vp.px = width() / (10 * yl); vp.start = presentAbs - width() * .3 / vp.px; }
      clampVp();
    };
    const zoomAt = (k, clientX) => {
      const r = viewEl.getBoundingClientRect();
      const ox = clientX == null ? r.width / 2 : clientX - r.left;
      const day = vp.start + ox / vp.px;
      vp.px *= k; clampVp();
      vp.start = day - ox / vp.px; clampVp(); paint();
    };
    const fit = () => {
      const rg = evRange();
      const [a, z] = rg ? [rg[0] - (rg[1] - rg[0]) * .15 - 20, rg[1] + (rg[1] - rg[0]) * .15 + 20] : [d0, d1];
      vp.px = width() / Math.max(1, z - a); vp.start = a; clampVp(); paint();
    };
    const dayAt = clientX => vp.start + (clientX - viewEl.getBoundingClientRect().left) / vp.px;
    const X = n => (n - vp.start) * vp.px;

    /** Marcas de la escala según el zoom: días, meses o años. */
    function ticks() {
      const a = Math.floor(vp.start) - 1, z = Math.ceil(vp.start + width() / vp.px) + 1;
      const out = [];
      const pxMonth = vp.px * yl / Math.max(1, cal.months.length);
      if (vp.px >= 26) {
        for (let n = a; n <= z; n++) { const dt = fromAbs(n); out.push({ n, major: dt.d === 1, label: dt.d === 1 ? `1 ${monthName(dt.m)} ${dt.y}` : String(dt.d) }); }
      } else if (pxMonth >= 70) {
        const ya = Math.floor(a / yl), yz = Math.floor(z / yl);
        if (vp.px >= 6) for (let n = a; n <= z; n++) if (fromAbs(n).d !== 1) out.push({ n, minor: true });
        for (let y = ya; y <= yz; y++) cal.months.forEach((_m, m) => { const n = abs({ y, m, d: 1 }); if (n >= a && n <= z) out.push({ n, major: m === 0, label: m === 0 ? `${monthName(m)} ${y}` : monthName(m) }); });
      } else {
        const pxYear = vp.px * yl;
        const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(k => k * pxYear >= 70) || 1000;
        const ya = Math.floor(a / yl), yz = Math.ceil(z / yl);
        if (step === 1 && pxMonth >= 6) for (let y = ya; y <= yz; y++) cal.months.forEach((_m, m) => { if (m) out.push({ n: abs({ y, m, d: 1 }), minor: true }); });
        for (let y = Math.ceil(ya / step) * step; y <= yz; y += step) out.push({ n: y * yl, major: y % (step * 5) === 0, label: String(y) });
        if (step > 1 && step * pxYear / step >= 10) for (let y = ya; y <= yz; y++) if (y % step) out.push({ n: y * yl, minor: true });
      }
      return out;
    }

    /** Arrastre de fondo: desplaza; rueda: zoom centrado en el cursor (como en el moodboard). */
    const bindViewport = (el, { scrollY } = {}) => {
      el.addEventListener('mousedown', e => {
        if (e.button !== 0 || e.target.closest('.ch-card, .ch-bar, .ch-zoomer, .ch-mini, button')) return;
        const st0 = vp.start, sy0 = scrollY ? scrollY.scrollTop : 0; el.classList.add('panning');
        UI.dragMove(e, { onMove: (dx, dy) => { vp.start = st0 - dx / vp.px; clampVp(); if (scrollY) scrollY.scrollTop = sy0 - dy; paint(); }, onEnd: () => el.classList.remove('panning') });
      });
      el.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX); }, { passive: false });
      el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/ch-event')) e.preventDefault(); });
      el.addEventListener('drop', e => {
        const id = e.dataTransfer.getData('text/ch-event'); if (!id) return;
        e.preventDefault();
        const found = all.find(x => x.ev.id === id); if (!found) return;
        found.ev.date = fromAbs(Math.round(dayAt(e.clientX))); found.ev.dateType = 'exact'; found.ev.endDate = null;
        Store.commit(b); UI.sound('drop'); rerender();
      });
    };
    /** Arrastrar un evento en horizontal cambia su fecha (un clic sin mover lo abre). */
    const dragEvent = (e, ev, plot) => {
      if (e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      const a0 = abs(ev.date), e0 = ev.endDate ? abs(ev.endDate) : null;
      let moved = false;
      UI.dragMove(e, {
        onMove: dx => {
          if (!moved && Math.abs(dx) < 4) return;
          moved = true; document.body.classList.add('ch-dragging');
          const delta = Math.round(dx / vp.px);
          ev.date = fromAbs(a0 + delta); if (e0 != null) ev.endDate = fromAbs(e0 + delta);
          paint();
        },
        onEnd: () => {
          document.body.classList.remove('ch-dragging');
          if (moved) { ev.dateType = ev.dateType === 'approx' ? 'exact' : (ev.dateType || 'exact'); Store.commit(b); UI.sound('drop'); }
          else openEvent(b, ev, plot, rerender);
        }
      });
    };
    const zoomButtons = (cls) => h('div' + cls,
      h('button', { title: 'Acercar', onclick: () => zoomAt(1.5) }, icon('plus')),
      h('button', { title: 'Alejar', onclick: () => zoomAt(1 / 1.5) }, icon('minus')),
      h('button', { title: 'Encajar los eventos', onclick: fit }, icon('scan')));

    /* ----- Cabecera y barra de herramientas ----- */
    const viewSeg = UI.seg([{ value: 'timeline', icon: 'git-commit-horizontal', title: 'Línea de tiempo' }, { value: 'list', icon: 'rows-3', title: 'Lista de eventos' }], s.chronoView, v => { s.chronoView = v; rerender(); }, 'light');
    const groupSeg = s.chronoView === 'list' && UI.seg([{ value: 'chars', label: 'Personajes' }, { value: 'wiki', label: 'Wiki' }, { value: 'all', label: 'Todo' }], s.listGroup, v => { s.listGroup = v; rerender(); }, 'light');
    const search = h('input', { placeholder: 'Buscar…', value: s.chronoQ, oninput: U.debounce(e => { s.chronoQ = e.target.value; rerender(); setTimeout(() => { const i = container.querySelector('.ch-search input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 250) });
    const head = h('div.ch-head', h('div.row', { style: { gap: '14px' } }, h('h2.ch-title', 'Cronología'), viewSeg, groupSeg || null));
    const tools = h('div.ch-tools',
      h('label.ch-search', icon('search'), search),
      h('div.grow'),
      s.chronoView === 'list' && h('div.ch-zoom', h('button', { title: 'Alejar', onclick: () => zoomAt(1 / 1.5) }, icon('zoom-out')), h('button', { title: 'Encajar', onclick: fit }, icon('scan')), h('button', { title: 'Acercar', onclick: () => zoomAt(1.5) }, icon('zoom-in'))),
      h('button.btn.ch-undated-btn' + (s.undatedOpen ? '.solid' : ''), { onclick: () => { s.undatedOpen = !s.undatedOpen; rerender(); } }, icon('inbox'), 'Sin fecha', h('span.ch-n', String(undated.length))),
      h('button.btn.primary', { onclick: () => openEvent(b, null, b.plots[0], rerender) }, icon('plus'), 'Nuevo evento'));

    /* ----- Vista: línea de tiempo ----- */
    function timelineView() {
      const stage = h('div.ch-stage');
      const mini = h('div.ch-mini'), win = h('div.ch-mini-win');
      mini.appendChild(win);
      const marks = dated.map(({ ev, plot }) => { const m = h('span.ch-mini-mark', { style: { '--plot-color': evColor(ev, plot) } }); mini.appendChild(m); return [m, ev]; });
      const layer = h('div.ch-layer');
      stage.append(h('div.ch-mini-wrap', mini), layer, zoomButtons('.ch-zoomer'));
      viewEl = stage;
      const AXIS = .7;
      paint = () => {
        layer.innerHTML = '';
        const H = stage.clientHeight || 600, ay = Math.round(H * AXIS);
        layer.appendChild(h('div.ch-axis', { style: { top: ay + 'px' } }));
        for (const t of ticks()) {
          const x = X(t.n);
          layer.appendChild(h('div.ch-tick' + (t.major ? '.major' : '') + (t.minor ? '.minor' : ''), { style: { left: x + 'px', top: (ay - (t.minor ? 4 : 6)) + 'px' } }));
          if (t.label) layer.appendChild(h('div.ch-day' + (t.major ? '.month' : '') + (t.label.includes(' ') ? '.long' : ''), { style: { left: x + 'px', top: (ay + (t.label.includes(' ') && vp.px >= 26 ? 40 : 16)) + 'px' } }, t.label));
        }
        const px = X(presentAbs);
        layer.appendChild(h('div.ch-present', { style: { left: px + 'px' } }, h('span', `Presente · ${present.y}`)));
        // Tarjetas: centradas sobre su rombo y apiladas en carriles si se solapan
        const lanes = [];
        const sorted = [...dated].sort((p, q) => abs(p.ev.date) - abs(q.ev.date));
        const W = width();
        for (const { ev, plot } of sorted) {
          const x = X(abs(ev.date));
          const w = Math.min(260, 44 + (ev.title || '').length * 8.6 + (ev.images?.[0] ? 40 : 0));
          let lane = lanes.findIndex(end => end < x - w / 2 - 10);
          if (lane < 0) { lane = lanes.length; lanes.push(-Infinity); }
          lanes[lane] = x + w / 2;
          if (x + w / 2 < -20 && X(endAbs(ev)) < -20) continue;
          if (x - w / 2 > W + 20) continue;
          const color = evColor(ev, plot);
          const cardY = ay - 58 - lane * 68;
          if (ev.endDate) layer.appendChild(h('div.ch-span', { style: { left: x + 'px', width: Math.max(2, X(endAbs(ev)) - x) + 'px', top: (ay - 3) + 'px', '--plot-color': color } }));
          layer.appendChild(h('div.ch-stem', { style: { left: x + 'px', top: (cardY + 40) + 'px', height: (ay - cardY - 46) + 'px', '--plot-color': color } }));
          layer.appendChild(h('div.ch-diamond', { style: { left: x + 'px', top: (ay - 7) + 'px', '--plot-color': color } }));
          const card = h('div.ch-card', { title: Cal.evLabel(cal, ev) + ' · arrastra para cambiar la fecha', style: { left: x + 'px', top: cardY + 'px', '--plot-color': color } },
            ev.images?.[0] && h('span.ch-thumb', { style: { backgroundImage: U.bg(ev.images[0]) } }),
            h('span.ch-name', (ev.favorite ? '★ ' : '') + (ev.title || 'Sin título')));
          card.addEventListener('mousedown', e => dragEvent(e, ev, plot));
          layer.appendChild(card);
        }
        if (!dated.length) layer.appendChild(h('div.ch-empty', { style: { left: (px + 40) + 'px', top: (ay - 120) + 'px' } }, 'Aún no hay eventos con fecha. Crea uno o arrastra uno desde “Sin fecha”.'));
        // Mini mapa
        const span = d1 - d0;
        win.style.left = ((vp.start - d0) / span * 100) + '%';
        win.style.width = Math.max(.6, width() / vp.px / span * 100) + '%';
        for (const [m, ev] of marks) m.style.left = ((abs(ev.date) - d0) / span * 100) + '%';
        U.refreshIcons(layer);
      };
      mini.addEventListener('mousedown', e => {
        e.stopPropagation();
        const go = ev2 => { const r = mini.getBoundingClientRect(); vp.start = d0 + (ev2.clientX - r.left) / r.width * (d1 - d0) - width() / vp.px / 2; clampVp(); paint(); };
        go(e); UI.dragMove(e, { onMove: (_a, _b, ev2) => go(ev2) });
      });
      bindViewport(stage);
      return stage;
    }

    /* ----- Vista: lista de eventos por personajes / wiki / todo ----- */
    function listView() {
      const rows = [];
      if (s.listGroup === 'chars') {
        const charIds = new Set(b.characters.map(c => c.id));
        for (const c of b.characters) { const evs = dated.filter(x => (x.ev.characters || []).includes(c.id)); if (evs.length) rows.push({ label: c.name, avatar: c, evs }); }
        const none = dated.filter(x => !(x.ev.characters || []).some(id => charIds.has(id)));
        if (none.length) rows.push({ label: 'Sin personajes', none: true, evs: none });
      } else if (s.listGroup === 'wiki') {
        const wikiIds = new Set(b.wiki.map(w => w.id));
        for (const w of b.wiki) { const evs = dated.filter(x => (x.ev.wikiLinks || []).includes(w.id)); if (evs.length) rows.push({ label: w.title, wiki: w, evs }); }
        const none = dated.filter(x => !(x.ev.wikiLinks || []).some(id => wikiIds.has(id)));
        if (none.length) rows.push({ label: 'Sin wiki', none: true, evs: none });
      } else rows.push(...[...dated].sort((p, q) => abs(p.ev.date) - abs(q.ev.date)).map(x => ({ label: x.ev.title, dot: evColor(x.ev, x.plot), evs: [x] })));
      const ROW = 84, LANE = 42;
      const labels = h('div.chl-labels-in', rows.map(r => h('div.chl-label',
        r.avatar ? h('span.avatar', { style: { backgroundImage: U.bg(r.avatar.image) } }, !r.avatar.image && U.initials(r.avatar.name)) : r.wiki ? h('span.chl-ic', icon('globe')) : r.dot ? h('span.dot', { style: { background: r.dot } }) : h('span.chl-ic.none', icon('circle-dashed')),
        h('span.n', r.label || 'Sin nombre'))));
      const labelsCol = h('div.chl-labels', h('div.chl-corner'), h('div.chl-labels-scroll', labels));
      const header = h('div.chl-header');
      const grid = h('div.chl-gridlines');
      const rowsEl = h('div.chl-rows', { style: { height: rows.length * ROW + 'px' } });
      const body = h('div.chl-body', rowsEl);
      const view = h('div.chl-view', header, grid, body);
      viewEl = view;
      body.addEventListener('scroll', () => { labelsCol.querySelector('.chl-labels-scroll').scrollTop = body.scrollTop; });
      paint = () => {
        header.innerHTML = ''; grid.innerHTML = ''; rowsEl.innerHTML = '';
        for (const t of ticks()) {
          const x = X(t.n);
          if (!t.minor || vp.px >= 26) grid.appendChild(h('div.chl-col' + (t.major ? '.month' : ''), { style: { left: x + 'px' } }));
          if (t.label) { header.appendChild(h('div.chl-hd' + (t.major ? '.month' : '') + (t.label.includes(' ') ? '.long' : ''), { style: { left: x + 'px' } }, t.label)); header.appendChild(h('div.chl-hd-tick', { style: { left: x + 'px' } })); }
        }
        // Eventos que se solapan (barra + nombre) se apilan en vertical dentro de la fila
        const labelEls = labels.children;
        let y = 0;
        rows.forEach((r, i) => {
          const lanes = [];
          const placed = [...r.evs].sort((p, q) => abs(p.ev.date) - abs(q.ev.date)).map(({ ev, plot }) => {
            const x = X(abs(ev.date)), w = Math.max(24, (endAbs(ev) - abs(ev.date) + 1) * vp.px);
            const end = x + w + 14 + (ev.title || 'Sin título').length * 7.6;
            let lane = lanes.findIndex(e2 => e2 < x - 6);
            if (lane < 0) { lane = lanes.length; lanes.push(0); }
            lanes[lane] = end;
            return { ev, plot, x, w, lane };
          });
          const hRow = Math.max(ROW, 24 + Math.max(1, lanes.length) * LANE + 12);
          const row = h('div.chl-row', { style: { top: y + 'px', height: hRow + 'px' } });
          for (const { ev, plot, x, w, lane } of placed) {
            if (x + w < -300 || x > width() + 20) continue;
            const bar = h('div.ch-bar', { title: Cal.evLabel(cal, ev) + ' · arrastra para cambiar la fecha', style: { left: x + 'px', width: w + 'px', top: (lanes.length > 1 ? 18 + lane * LANE : 27) + 'px', '--plot-color': evColor(ev, plot) } }, h('span', ev.title || 'Sin título'));
            bar.addEventListener('mousedown', e => dragEvent(e, ev, plot));
            row.appendChild(bar);
          }
          if (labelEls[i]) labelEls[i].style.height = hRow + 'px';
          rowsEl.appendChild(row);
          y += hRow;
        });
        rowsEl.style.height = y + 'px';
      };
      bindViewport(view, { scrollY: body });
      return h('div.chl', labelsCol, view, !rows.length && h('div.ch-empty.static', 'No hay eventos con fecha para mostrar.'));
    }

    /* ----- Barra lateral "Sin fecha" ----- */
    const side = s.undatedOpen && h('div.ch-side',
      h('div.pb-side-head', h('div.row', { style: { gap: '10px' } }, icon('inbox'), h('h3', 'Sin fecha'), h('span.pb-count', String(undated.length))),
        h('button.icon-btn', { title: 'Cerrar', onclick: () => { s.undatedOpen = false; rerender(); } }, icon('x'))),
      h('div.pb-hint', icon('move'), 'Arrastra a la cronología'),
      h('div.pb-loose', undated.length ? undated.map(({ ev, plot }) => {
        const it = h('div.pb-loose-item', { draggable: 'true', style: { '--plot-color': evColor(ev, plot) }, onclick: () => openEvent(b, ev, plot, rerender) },
          h('b', ev.title || 'Sin título'), ev.dateType === 'approx' ? h('span', icon('hourglass'), Cal.evLabel(cal, ev)) : null);
        it.addEventListener('dragstart', e => { e.dataTransfer.setData('text/ch-event', ev.id); e.dataTransfer.effectAllowed = 'move'; });
        return it;
      }) : h('p.small.muted.italic', { style: { padding: '10px 4px' } }, 'Todos los eventos tienen fecha.')));

    container.appendChild(h('div.ch-wrap', head, tools,
      h('div.ch-body' + (side ? '.with-side' : ''), s.chronoView === 'list' ? listView() : timelineView(), side || null)));
    // Primer dibujo cuando el visor ya tiene tamaño; se redibuja al cambiar de tamaño
    const ro = new ResizeObserver(() => { if (!viewEl?.isConnected) { ro.disconnect(); return; } if (!viewEl.clientWidth) return; initVp(); paint(); });
    ro.observe(viewEl);
    if (viewEl.clientWidth) { initVp(); paint(); }
  }

  /* ---------- Vista: calendario ---------- */
  function calendarTab(container, b, rerender) {
    const cal = b.calendar;
    if (!cal.configured) {
      container.appendChild(h('div', { style: { textAlign: 'center', padding: '120px 20px' } },
        h('h2', { style: { marginBottom: '10px' } }, 'Sin Calendario Configurado'),
        h('p.ui.small.muted', { style: { maxWidth: '360px', margin: '0 auto 18px' } }, 'Tu mundo necesita un flujo de tiempo. Configura los días, meses y lunas para estructurar tus historias.'),
        h('button.btn.primary.plain', { style: { padding: '11px 20px' }, onclick: () => Cal.openWizard(b, rerender) }, 'Crear Calendario')));
      return;
    }
    const s = st(b);
    const v = cal.view;
    v.month = U.clamp(v.month, 0, cal.months.length - 1);
    const month = cal.months[v.month];
    const wl = cal.weekdays.length;
    const events = Store.allEvents(b);
    const today = cal.present || { y: Number(cal.currentYear) || 1, m: 0, d: 1 };

    const go = delta => {
      v.month += delta;
      if (v.month < 0) { v.month = cal.months.length - 1; v.year--; }
      if (v.month >= cal.months.length) { v.month = 0; v.year++; }
      Store.commit(b); rerender();
    };

    const grid = h('div.cal-grid', { style: { gridTemplateColumns: `repeat(${wl}, minmax(0, 1fr))` } });
    cal.weekdays.forEach(d => grid.appendChild(h('div.cal-dow', { title: d }, d.slice(0, 3))));
    const first = Cal.weekdayOf(cal, { y: v.year, m: v.month, d: 1 });
    for (let i = 0; i < first; i++) grid.appendChild(h('div.cal-day.blank'));
    for (let d = 1; d <= Number(month.days); d++) {
      const date = { y: v.year, m: v.month, d };
      const dayEvents = events.filter(({ ev }) => Cal.inRange(date, ev.date, ev.endDate));
      const wx = cal.climate?.showWeather ? Cal.weatherIcon(Cal.weatherFor(cal, date)) : null;
      const moons = (cal.moons || []).map(mo => Cal.moonSvg(mo, Cal.moonPhase(cal, mo, date)));
      const cell = h('div.cal-day' + (month.type === 'festival' ? '.festival' : '') + (Cal.compare(date, today) === 0 ? '.today' : ''), {
        onclick: e => { if (!e.target.closest('.cal-ev')) openEvent(b, null, b.plots[0], rerender, date); },
        ondragover: e => { e.preventDefault(); cell.classList.add('drop-target'); },
        ondragleave: () => cell.classList.remove('drop-target'),
        ondrop: e => {
          e.preventDefault();
          const id = e.dataTransfer.getData('text/event');
          const found = events.find(x => x.ev.id === id);
          if (!found) return;
          const ev = found.ev;
          if (ev.date && ev.endDate) {
            const span = Math.max(0, Cal.absDay(cal, ev.endDate) - Cal.absDay(cal, ev.date));
            ev.date = { ...date }; ev.endDate = addCalDays(cal, date, span);
          } else ev.date = { ...date };
          ev.dateType = 'exact';
          Store.commit(b); UI.sound('drop'); rerender();
        }
      }, h('div.dh', h('span.n', d), wx, moons), (cal.events || []).filter(x => (x.m || 0) === v.month && (x.d || 1) === d).map(x => h('div.cal-annual', { style: { '--ann': x.color || 'var(--accent)' }, title: 'Evento anual' }, icon('party-popper'), x.name)), dayEvents.slice(0, 4).map(({ ev, plot }) => h('div.cal-ev', {
        style: { '--plot-color': evColor(ev, plot) }, draggable: true, title: ev.title,
        ondragstart: e => e.dataTransfer.setData('text/event', ev.id),
        onclick: () => openEvent(b, ev, plot, rerender)
      }, ev.title)), dayEvents.length > 4 ? h('span.small.muted.ui', `+${dayEvents.length - 4} más`) : null);
      grid.appendChild(cell);
    }
    const total = first + Number(month.days);
    for (let i = total; i % wl !== 0; i++) grid.appendChild(h('div.cal-day.blank'));

    const undated = events.filter(x => !x.ev.date);
    const inboxRail = h('div.cal-inbox-rail',
      h('button.icon-btn' + (s.inbox ? '.on' : ''), { title: 'Eventos sin fecha', onclick: () => { s.inbox = !s.inbox; rerender(); } }, icon('inbox')),
      h('span.count', undated.length), h('span.vt', 'Sin fecha'));
    const inboxPanel = s.inbox && h('div.cal-inbox-panel',
      h('p.small.muted.ui', 'Arrastra un evento a un día para fecharlo.'),
      undated.length ? undated.map(({ ev, plot }) => h('div.cal-ev', { style: { '--plot-color': evColor(ev, plot), cursor: 'grab', padding: '7px 9px' }, draggable: true, ondragstart: e => e.dataTransfer.setData('text/event', ev.id), onclick: () => openEvent(b, ev, plot, rerender) }, ev.title))
        : h('p.small.muted.italic', 'Todos los eventos tienen fecha.'));
    const preset = cal.climate?.preset === 'custom' ? 'Clima personalizado' : (Cal.CLIMATES[cal.climate?.preset]?.name || 'Clima');
    const titleBtn = h('div.mt', { style: { cursor: 'pointer' }, title: 'Ir a…' }, month.name, h('span', `, ${v.year}`));
    titleBtn.onclick = () => {
      const yi = h('input', { type: 'number', value: v.year, style: { width: '100%' } });
      UI.popover(titleBtn, h('div', { style: { width: '240px', padding: '6px' } },
        h('div.lbl', { style: { marginBottom: '6px' } }, cal.yearLabel || 'Año'), yi,
        h('div.lbl', { style: { margin: '10px 0 6px' } }, 'Mes'),
        h('div.stack', { style: { gap: '2px', maxHeight: '220px', overflowY: 'auto' } }, cal.months.map((mm, i) => h('div.menu-item.plain' + (i === v.month ? '.sel' : ''), { onclick: () => { v.month = i; v.year = Number(yi.value) || 0; UI.closePopover(); Store.commit(b); rerender(); } }, mm.name, mm.type === 'festival' ? ' ✦' : '')))));
    };

    container.appendChild(h('div.cal-shell',
      h('div.row', { style: { alignItems: 'stretch', gap: 0 } }, inboxRail, inboxPanel),
      h('div.cal', { style: { paddingLeft: '12px' } },
        h('div.cal-head',
          h('button.icon-btn', { title: 'Mes anterior', onclick: () => go(-1) }, icon('chevron-left')),
          titleBtn,
          h('button.icon-btn', { title: 'Mes siguiente', onclick: () => go(1) }, icon('chevron-right')),
          h('div.grow', { style: { textAlign: 'center' } }, h('span.climate-chip.static', icon('cloud-sun'), preset)),
          h('button.sq-btn' + (cal.climate?.showWeather ? '.on' : ''), { style: { width: '34px', height: '34px' }, title: 'Mostrar el tiempo', onclick: () => { cal.climate.showWeather = !cal.climate.showWeather; Store.commit(b); rerender(); } }, icon('cloud-sun')),
          h('button.sq-btn', { style: { width: '34px', height: '34px' }, title: 'Volver al año actual de la historia', onclick: () => { v.year = cal.currentYear; v.month = 0; Store.commit(b); rerender(); } }, icon('rotate-ccw')),
          h('button.sq-btn', { style: { width: '34px', height: '34px', marginLeft: '8px' }, title: 'Ajustes del calendario', onclick: () => Cal.openSettings(b, rerender) }, icon('settings'))),
        h('div.small.muted.ui', { style: { padding: '6px 4px' } }, `${cal.name}${cal.era ? ' · ' + cal.era : ''}${month.type === 'festival' ? ' · Festividad' : ''}${(cal.moons || []).length ? ' · ' + cal.moons.map(m => m.name).join(', ') : ''}`),
        grid)));
  }

  function addCalDays(cal, date, n) {
    let { y, m, d } = date;
    d += n;
    while (d > Number(cal.months[m].days)) { d -= Number(cal.months[m].days); m++; if (m >= cal.months.length) { m = 0; y++; } }
    return { y, m, d };
  }

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    const s = st(b);
    if (s.tab === 'plots') s.tab = 'board';
    const body = h('div');
    let pageEl = null;
    const rerender = () => {
      body.innerHTML = '';
      if (pageEl) { pageEl.classList.toggle('pb-page', s.tab !== 'calendar'); pageEl.style.maxWidth = s.tab !== 'calendar' ? 'none' : '1320px'; }
      ({ board: boardTab, chrono: chronoTab, calendar: calendarTab })[s.tab](body, b, rerender);
      U.refreshIcons(body);
    };
    const switcher = UI.seg([
      { value: 'board', icon: 'layout-dashboard', title: 'Tablero de eventos' },
      { value: 'chrono', icon: 'chart-gantt', title: 'Cronología' },
      { value: 'calendar', icon: 'calendar-days', title: 'Calendario' }
    ], s.tab, v => { s.tab = v; UI.sound('page'); rerender(); }, 'solid');

    view.appendChild(pageEl = h('div.page' + (s.tab !== 'calendar' ? '.pb-page' : ''), { style: { maxWidth: s.tab !== 'calendar' ? 'none' : '1320px' } },
      UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Tramas' }], title: 'Tramas', help: 'plots' }),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '-54px', marginBottom: '22px', marginRight: '44px' } }, switcher),
      body));
    rerender();

    if (route.id) {
      const found = Store.allEvents(b).find(x => x.ev.id === route.id);
      if (found) setTimeout(() => openEvent(b, found.ev, found.plot, rerender), 50);
    }
  }

  return { render, openEvent, colorRow };
})();
