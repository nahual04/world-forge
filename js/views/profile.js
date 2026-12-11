/* PERFIL: avatar, rango, resumen de actividad y objetivos clave */
'use strict';
(window.Views ||= {}).profile = (() => {
  const { h, icon } = U;
  const REPEAT = { none: 'No se repite', daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes' };

  /* Rangos de escritor según palabras escritas (todo desbloqueado: es solo un reconocimiento) */
  const RANKS = [
    [0, 'Aprendiz', 'Primeras páginas', 'feather'], [1000, 'Viajero', 'Santuario de Escribas', 'compass'], [10000, 'Cronista', 'Guardián de relatos', 'scroll'],
    [50000, 'Bardo', 'Voz de mil historias', 'music'], [100000, 'Maestro Forjador', 'Arquitecto de mundos', 'hammer'], [250000, 'Leyenda', 'Su nombre perdura', 'crown']
  ];

  /* Objetivos clave: icono y color de cada misión */
  const GOAL_ICONS = ['sword', 'shield', 'crown', 'flame', 'target', 'star', 'trophy', 'heart', 'book-open'];
  const GOAL_COLORS = ['#8f8f8f', '#d64550', '#e0692e', '#c98a12', '#d4b106', '#3d9a6a', '#3b6fd6', '#7a4fd0', '#d9559b'];
  let composer = null; // misión que se está escribiendo (sobrevive a los repintados)

  /** Modal con todos los rangos y lo que hace falta para alcanzar cada uno */
  function showRanks(words) {
    const cur = RANKS.reduce((a, r, i) => words >= r[0] ? i : a, 0);
    const list = h('div.rank-list', RANKS.map((r, i) => {
      const done = i < cur, now = i === cur, next = RANKS[i + 1];
      const need = r[0] === 0 ? 'Empieza a escribir en el Atelier' : `Escribe ${U.fmtNum(r[0])} palabras en el Atelier`;
      return h('div.rank-row' + (done ? '.done' : now ? '.now' : '.locked'),
        h('span.rank-row-ic', icon(r[3])),
        h('div.grow',
          h('div.rank-row-top', h('b', r[1]), h('span.rank-row-sub', r[2])),
          h('div.rank-row-need', icon(done || now ? 'check' : 'lock'), need, next && h('span.muted', ` · hasta ${U.fmtNum(next[0] - 1)}`)),
          !done && !now && h('div.rank-row-prog', h('div.progress', h('i', { style: { width: Math.min(100, words / r[0] * 100) + '%' } })), h('small', `Te faltan ${U.fmtNum(r[0] - words)} palabras`))),
        h('span.rank-row-state', done ? 'Alcanzado' : now ? 'Tu rango' : 'Por alcanzar'));
    }));
    const m = UI.modal({ title: 'Rangos de escritor', sub: `Llevas ${U.fmtNum(words)} palabras escritas en el Atelier`, size: 'wide', body: h('div', h('p.small.muted.italic', { style: { margin: '0 0 14px' } }, 'Subes de rango al sumar palabras escritas en los documentos del Atelier de todos tus proyectos. Es solo un reconocimiento: todo está desbloqueado desde el principio.'), list) });
    U.refreshIcons(m.box);
  }

  function render(view) {
    const d = Store.data;
    const p = d.profile;
    const s = Store.stats();
    const st = Store.streaks(Store.progressLog());
    const rerender = () => App.refresh();
    const rankIdx = RANKS.reduce((a, r, i) => s.words >= r[0] ? i : a, 0);
    const rank = RANKS[rankIdx];
    const next = RANKS[rankIdx + 1];

    const nameInp = h('input', { value: p.name, placeholder: 'Tu nombre', readOnly: true, onblur: e => { e.target.readOnly = true; e.target.setSelectionRange(0, 0); nameWrap.classList.remove('editing'); }, onkeydown: e => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); }, size: Math.max(6, (p.name || '').length + 1), oninput: e => { p.name = e.target.value; e.target.size = Math.max(6, e.target.value.length + 1); Store.commit(); } });

    const nameWrap = h('div.pname', nameInp, h('button.icon-btn.pname-ed', { title: 'Editar nombre', onclick: () => { nameInp.readOnly = false; nameWrap.classList.add('editing'); nameInp.focus(); nameInp.select(); } }, icon('pencil')));

    const act = (ic, label, v, route) => {
      return h('div', { style: route ? { cursor: 'pointer' } : {}, onclick: route },
        h('div.at', icon(ic), label, h('span.v', U.fmtNum(v))));
    };

    /* ----- Objetivos clave ----- */
    const goalsBox = h('div.panel.panel-rows.goals2');
    // Editor de misión (nueva o existente): icono, color y texto
    const composerEl = cur => {
      const add = () => {
        const t = cur.title.trim();
        if (!t) { inp.focus(); return; }
        if (cur.editing) Object.assign(cur.editing, { title: t, icon: cur.icon, color: cur.color });
        else d.goals.push({ id: U.uid(), title: t, icon: cur.icon, color: cur.color, desc: '', due: null, repeat: 'none', done: false, notified: false, bookId: '', createdAt: new Date().toISOString() });
        Store.commit(); UI.sound(cur.editing ? 'click' : 'create'); composer = null; drawGoals();
      };
      const inp = h('input.goal-in', { value: cur.title, placeholder: 'Introduce tu nueva misión…', oninput: e => { cur.title = e.target.value; },
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') { composer = null; drawGoals(); } } });
      const preview = h('span.goal-ic', { style: { color: cur.color } }, icon(cur.icon));
      const custom = h('label.goal-col.rainbow' + (GOAL_COLORS.includes(cur.color) ? '' : '.on'), { title: 'Color personalizado' },
        h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur.color) ? cur.color : '#c98a12', oninput: e => {
          cur.color = e.target.value; preview.style.color = cur.color;
          goalsBox.querySelectorAll('.goal-col').forEach(x => x.classList.toggle('on', x === custom));
        } }));
      setTimeout(() => { if (!inp.isConnected) return; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); });
      return h('div.goal-new',
        h('div.goal-new-row', preview, inp,
          h('button.goal-btn.add', { title: cur.editing ? 'Guardar cambios (Enter)' : 'Añadir misión (Enter)', onclick: add }, icon('check')),
          h('button.goal-btn', { title: 'Cerrar (Esc)', onclick: () => { composer = null; drawGoals(); } }, icon('x'))),
        h('div.goal-icons', GOAL_ICONS.map(ic => h('button.goal-icopt' + (cur.icon === ic ? '.on' : ''), { title: 'Icono', onclick: () => { cur.icon = ic; drawGoals(); } }, icon(ic)))),
        h('div.goal-cols', GOAL_COLORS.map(c => h('button.goal-col' + (cur.color === c ? '.on' : ''), { style: { background: c }, onclick: () => { cur.color = c; drawGoals(); } })), custom));
    };
    const drawGoals = () => {
      goalsBox.innerHTML = '';
      for (const g of d.goals) goalsBox.appendChild(composer?.editing === g ? composerEl(composer) : h('div.goal2' + (g.done ? '.done' : ''),
        h('span.goal-ic', { style: { color: g.color || '#d4b106' } }, icon(g.icon || 'star')),
        h('span.goal-t', g.title),
        h('button.goal-btn.ok', { title: g.done ? 'Marcar como pendiente' : 'Marcar como cumplida', onclick: () => {
          g.done = !g.done; g.completedAt = g.done ? new Date().toISOString() : null;
          Store.commit(); UI.sound(g.done ? 'success' : 'click'); if (g.done) UI.toast('¡Misión cumplida!'); drawGoals();
        } }, icon('check')),
        h('button.goal-btn.ed', { title: 'Editar objetivo', onclick: () => { composer = { title: g.title, icon: g.icon || 'star', color: g.color || '#d4b106', editing: g }; drawGoals(); } }, icon('pencil')),
        h('button.goal-btn.rm', { title: 'Eliminar objetivo', onclick: () => {
          d.goals.splice(d.goals.indexOf(g), 1); Store.commit(); UI.sound('delete'); drawGoals();
        } }, icon('x'))));
      if (composer && !composer.editing) goalsBox.appendChild(composerEl(composer));
      else {
        goalsBox.appendChild(h('div.goal-input', { onclick: () => { composer = { title: '', icon: 'sword', color: '#c98a12' }; drawGoals(); } },
          h('span.goal-plus', icon('plus')), h('span.goal-ph', 'Declara una nueva misión…')));
      }
      U.refreshIcons(goalsBox);
    };
    drawGoals();

    view.appendChild(h('div.profile-layout',
      h('div.profile-side',
        h('h1', 'Perfil'), h('div.sub', 'Gestiona tu cuenta de narrador'),
        h('div.avatar-sq', { style: { backgroundImage: U.bg(p.avatar) }, title: 'Cambiar imagen', onclick: async () => {
          const src = await UI.pickCropped({ aspect: 1, max: 600 });
          if (src) { p.avatar = src; Store.commit(); rerender(); }
        } }, !p.avatar && U.initials(p.name), h('div.ov', icon('camera'), ' Cambiar'))),
      h('div.profile-main',
        h('div.row.between.profile-head', h('div',
          nameWrap,
          h('div.italic.muted.p-since', 'Miembro desde ' + new Date(p.createdAt).toLocaleDateString('es', { month: 'long', year: 'numeric' }))),
          h('button.help-dot', { onclick: () => App.showHelp() }, '?')),
        h('div.panel.rank-card2',
          h('div.rank-ic', { title: rank[2] }, icon(rank[3])),
          h('div.rank-body',
            h('div.rank-lbl', 'Rango'),
            h('h2', rank[1]),
            h('div.rank-streak',
              h('span', '🔥 ', h('b', st.current), st.current === 1 ? ' día de racha' : ' días de racha'),
              h('span', '⏳ ', h('b', st.best), ' mejor racha')),
            next ? [h('div.progress.rank-prog', h('i', { style: { width: Math.min(100, s.words / next[0] * 100) + '%' } })),
              h('div.rank-next', `${U.fmtNum(next[0] - s.words)} palabras para ${next[1]}`)]
              : h('div.rank-next', 'Has alcanzado el rango más alto'),
            h('button.link-btn.rank-all', { onclick: () => showRanks(s.words) }, icon('award'), 'Ver todos los rangos'))),
        h('div.p-lbl', 'Actividad'),
        h('div.panel.act-grid',
          act('book-open-text', 'Palabras de Atelier', s.words),
          act('library-big', 'Proyectos', s.books, () => App.go({ name: 'home' })),
          act('users', 'Personajes', s.characters),
          act('image', 'Elementos del Moodboard', s.moodItems),
          act('clock', 'Eventos', s.events),
          act('globe', 'Notas de Wiki', s.wiki)),
        h('div.p-lbl', 'Objetivos clave'),
        goalsBox)
    ));
  }

  return { render, crumbs: () => [{ label: 'Perfil' }], REPEAT };
})();
