/* Tablero de notas adhesivas (sticky notes) */
'use strict';
window.Board = (() => {
  const { h, icon, refreshIcons } = U;
  const COLORS = ['yellow', 'pink', 'green', 'blue', 'purple', 'orange'];

  /**
   * Monta un tablero.
   * @param {object} board  objeto { notes: [] } que se modifica en sitio
   * @param {object} opts   { height, onChange, cork }
   */
  function create(board, { height = 520, onChange = () => {}, cork = false, title = 'Pizarra', icon: ic = 'sticky-note', bare = false, hint = '' } = {}) {
    const canvas = h('div.board-canvas');
    const wrap = h('div.board-wrap' + (cork ? '.cork' : ''), { style: { height: height + 'px' } }, canvas);
    let topZ = Math.max(1, ...board.notes.map(n => n.z || 1));
    // Zoom de la pizarra (Encajar, Ctrl + rueda o pellizcar en pantallas táctiles)
    let k = 1;
    const setZoom = (nk, cx, cy) => {
      const old = k; k = U.clamp(nk, 0.25, 1.5);
      canvas.style.transform = k === 1 ? '' : `scale(${k})`;
      canvas.style.transformOrigin = '0 0';
      if (cx != null) { wrap.scrollLeft = (wrap.scrollLeft + cx) * k / old - cx; wrap.scrollTop = (wrap.scrollTop + cy) * k / old - cy; }
      zoomLbl.textContent = Math.round(k * 100) + '%';
    };
    // Botones de zoom (− 100 % +) en la esquina de la pizarra
    const zoomLbl = h('button.bz-lbl', { title: 'Volver al 100 %', onclick: () => setZoom(1, wrap.clientWidth / 2, wrap.clientHeight / 2) }, '100%');
    const zoomCtl = h('div.board-zoom',
      h('button', { title: 'Alejar', onclick: () => setZoom(k / 1.2, wrap.clientWidth / 2, wrap.clientHeight / 2) }, icon('minus')),
      zoomLbl,
      h('button', { title: 'Acercar', onclick: () => setZoom(k * 1.2, wrap.clientWidth / 2, wrap.clientHeight / 2) }, icon('plus')));
    // La rueda del ratón hace zoom sobre la pizarra; arrastrar el fondo la desplaza
    wrap.addEventListener('wheel', e => {
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      setZoom(k * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    /** Encajar: ajusta el zoom para ver todas las notas a la vez */
    const fit = () => {
      if (!board.notes.length) { setZoom(1); wrap.scrollLeft = wrap.scrollTop = 0; return; }
      const x0 = Math.min(...board.notes.map(n => n.x)), y0 = Math.min(...board.notes.map(n => n.y));
      const x1 = Math.max(...board.notes.map(n => n.x + (n.w || 190))), y1 = Math.max(...board.notes.map(n => n.y + (n.h || 170)));
      const nk = Math.min(1, (wrap.clientWidth - 30) / (x1 - x0 + 40), (wrap.clientHeight - 30) / (y1 - y0 + 40));
      setZoom(nk);
      wrap.scrollLeft = Math.max(0, (x0 - 20) * k); wrap.scrollTop = Math.max(0, (y0 - 20) * k);
      UI.sound('page');
    };

    const addNote = (color = 'yellow', at) => {
      UI.sound('create');
      const n = {
        id: U.uid(), title: '', text: '', color, done: false, w: 190, h: 170, z: ++topZ,
        x: at ? at.x : wrap.scrollLeft / k + 30 + (board.notes.length % 6) * 28,
        y: at ? at.y : wrap.scrollTop / k + 24 + (board.notes.length % 6) * 22,
        rot: Math.round((Math.random() * 4 - 2) * 10) / 10,
        createdAt: new Date().toISOString()
      };
      board.notes.push(n);
      onChange();
      const el = renderNote(n);
      canvas.appendChild(el);
      refreshIcons(el);
      el.querySelector('.sticky-title').focus();
    };

    function renderNote(n) {
      let pop = null;
      const titleInp = h('input.sticky-title', { value: n.title || '', placeholder: 'Título', oninput: e => { n.title = e.target.value; onChange(); } });
      const ta = h('textarea', { placeholder: 'Escribe una nota…', oninput: e => { n.text = e.target.value; onChange(); } });
      ta.value = n.text || '';
      const el = h('div.sticky.note-' + (n.color || 'yellow') + (n.done ? '.done' : ''), {
        style: { left: n.x + 'px', top: n.y + 'px', width: (n.w || 190) + 'px', height: (n.h || 170) + 'px', zIndex: n.z || 1, transform: n.rot ? `rotate(${n.rot}deg)` : '' },
        onmousedown: () => { if ((n.z || 0) < topZ) { n.z = ++topZ; el.style.zIndex = n.z; } }
      },
        h('div.sticky-head', {
          onmousedown: e => {
            if (e.target.closest('button')) return;
            e.preventDefault();
            const ox = n.x, oy = n.y;
            el.classList.add('dragging');
            UI.dragMove(e, {
              onMove: (dx, dy) => { n.x = Math.max(0, ox + dx / k); n.y = Math.max(0, oy + dy / k); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; },
              onEnd: () => { el.classList.remove('dragging'); UI.sound('drop'); onChange(); }
            });
          }
        },
          h('span.pin', '📌'),
          h('button', { title: n.done ? 'Marcar pendiente' : 'Marcar como hecha', onclick: () => { n.done = !n.done; el.classList.toggle('done', n.done); UI.sound(n.done ? 'success' : 'click'); onChange(); } }, icon('check')),
          h('button', { title: 'Color', onclick: () => {
            if (pop) { pop.remove(); pop = null; return; }
            pop = h('div.color-pop', COLORS.map(c => h('span.swatch.note-' + c, { onclick: () => {
              el.classList.remove('note-' + n.color); n.color = c; el.classList.add('note-' + c); pop.remove(); pop = null; onChange();
            } })));
            el.appendChild(pop);
          } }, icon('palette')),
          h('button', { title: 'Eliminar nota', onclick: async () => {
            if ((n.text || n.title) && !(await UI.confirm('Esta nota se eliminará del tablero.', { title: '¿Eliminar nota?' }))) return;
            board.notes.splice(board.notes.indexOf(n), 1); el.remove(); UI.sound('delete'); onChange();
          } }, icon('trash-2'))
        ),
        titleInp, ta
      );
      // Guarda el tamaño cuando el usuario redimensiona la nota
      new ResizeObserver(U.debounce(() => {
        const w = el.offsetWidth, hh = el.offsetHeight;
        if (w && hh && (w !== n.w || hh !== n.h)) { n.w = w; n.h = hh; onChange(); }
      }, 300)).observe(el);
      return el;
    }

    for (const n of board.notes) canvas.appendChild(renderNote(n));

    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target !== canvas) return;
      e.preventDefault();
      const sl = wrap.scrollLeft, st = wrap.scrollTop;
      wrap.classList.add('panning');
      UI.dragMove(e, { onMove: (dx, dy) => { wrap.scrollLeft = sl - dx; wrap.scrollTop = st - dy; }, onEnd: () => wrap.classList.remove('panning') });
    });
    canvas.addEventListener('dblclick', e => {
      if (e.target !== canvas) return;
      const r = canvas.getBoundingClientRect();
      addNote(COLORS[board.notes.length % 2 ? 1 : 0], { x: Math.max(0, (e.clientX - r.left) / k - 95), y: Math.max(0, (e.clientY - r.top) / k - 20) });
    });

    const toolbar = h('div.board-toolbar',
      h('button.btn.ghost.sm', { title: 'Ver todas las notas a la vez', onclick: () => fit() }, icon('scan'), 'Encajar'),
      h('button.btn.ghost.sm', { title: 'Organizar las notas en cuadrícula', onclick: () => organize() }, icon('layout-grid'), 'Organizar')
    );
    function organize() {
      const cols = Math.max(1, Math.floor((wrap.clientWidth - 20) / 215));
      board.notes.forEach((n, i) => { n.x = 20 + (i % cols) * 215; n.y = 24 + Math.floor(i / cols) * 200; });
      canvas.innerHTML = ''; board.notes.forEach(n => canvas.appendChild(renderNote(n))); refreshIcons(canvas); onChange();
    }

    if (bare) {
      const el = h('div', { style: { position: 'relative' } }, wrap, zoomCtl, hint && h('div.cork-hint', hint));
      el.toolbar = toolbar;
      el.addNote = addNote;
      el.organize = organize;
      el.fit = fit;
      refreshIcons(el);
      return el;
    }

    const el = h('div.card',
      h('div.card-title', h('h3', icon(ic), title, h('span.chip', board.notes.length + ' notas')), toolbar),
      h('div', { style: { position: 'relative' } }, wrap, zoomCtl)
    );
    refreshIcons(el);
    return el;
  }

  return { create, COLORS };
})();
