/* Enrutador, riel lateral, barra de módulos, búsqueda global, avisos y arranque */
'use strict';
window.App = (() => {
  const { h, icon } = U;
  let route = { name: 'home' };
  let cleanup = null;
  const history = [];

  const BOOK_ROUTES = ['book', 'characters', 'heights', 'maps', 'moodboard', 'plots', 'wiki', 'atelier'];
  const DOCK = [
    ['book', 'house', 'Resumen'], ['characters', 'users', 'Personajes'], ['heights', 'height-ruler', 'Alturas'], ['maps', 'earth', 'Mapas'], ['moodboard', 'image', 'Moodboard'],
    ['plots', 'clock', 'Tramas'], ['wiki', 'globe', 'Wiki'], ['atelier', 'book-open-text', 'Atelier']
  ];

  /** Carga en el documento las dos fuentes de un pack de tipografía propio (una sola vez). */
  const loadedPacks = {};
  function loadFontPack(p) {
    if (!p) return Promise.resolve();
    return (loadedPacks[p.id] ||= Promise.all([['t', p.title], ['b', p.body]].map(async ([k, f]) => {
      try {
        const buf = await window.native.readMedia(f.src);
        if (!buf) return;
        const ff = new FontFace(`wf-${p.id}-${k}`, buf);
        await ff.load(); document.fonts.add(ff);
      } catch { /* fuente no disponible */ }
    })));
  }
  function applyTheme() {
    const s = Store.data.settings;
    const root = document.documentElement;
    // Antes solo había un tema propio: pasa a la lista de temas propios
    if (s.customTheme && !(s.customThemes || []).length) {
      const c = s.customTheme;
      s.customThemes = [{ id: 'mi-tema', name: 'Mi tema', bg: c.bg, panel: c.panel || '#ece8e3', accent: c.accent, rail: c.rail || c.accent, ink: c.ink || '#2a2420' }];
      if (s.theme === 'custom') s.theme = 'custom:mi-tema';
      s.customTheme = null; Store.commit();
    }
    const ct = String(s.theme || '').startsWith('custom:') && (s.customThemes || []).find(x => 'custom:' + x.id === s.theme);
    root.dataset.theme = ct ? 'custom' : (s.theme || 'parchment');
    root.dataset.mode = s.dark ? 'dark' : 'light';
    const fp = String(s.font || '').startsWith('custom:') && (s.fontPacks || []).find(x => 'custom:' + x.id === s.font);
    root.dataset.font = fp ? 'custom' : (s.font || 'standard');
    for (const k of ['--accent', '--rail', '--bg', '--accent-soft', '--panel', '--panel-2', '--surface', '--ink', '--line', '--line-strong', '--font-display', '--font-body']) root.style.removeProperty(k);
    if (ct) {
      const c = ct;
      root.style.setProperty('--accent', c.accent);
      root.style.setProperty('--rail', c.rail || c.accent);
      if (!s.dark) {
        root.style.setProperty('--bg', c.bg);
        root.style.setProperty('--surface', `color-mix(in srgb, ${c.bg} 55%, #fff)`);
        root.style.setProperty('--panel', c.panel);
        root.style.setProperty('--panel-2', `color-mix(in srgb, ${c.panel} 92%, ${c.ink})`);
        root.style.setProperty('--ink', c.ink);
        root.style.setProperty('--line', `color-mix(in srgb, ${c.panel} 75%, ${c.bg})`);
        root.style.setProperty('--line-strong', `color-mix(in srgb, ${c.panel} 88%, ${c.ink})`);
        root.style.setProperty('--accent-soft', `color-mix(in srgb, ${c.accent} 14%, ${c.bg})`);
      }
    }
    if (fp) {
      loadFontPack(fp);
      root.style.setProperty('--font-display', `'wf-${fp.id}-t', Georgia, serif`);
      root.style.setProperty('--font-body', `'wf-${fp.id}-b', Georgia, serif`);
    }
    document.body.classList.toggle('no-rail', !!s.hideRail);
    document.body.classList.toggle('no-dock', !!s.hideDock);
  }

  /* ---------- Riel lateral ---------- */
  let tipEl = null;
  const tip = (el, text) => {
    el.addEventListener('mouseenter', () => {
      tipEl?.remove();
      const r = el.getBoundingClientRect();
      tipEl = h('div.rail-tip', { style: { top: (r.top + r.height / 2 - 12) + 'px' } }, text);
      document.body.appendChild(tipEl);
    });
    el.addEventListener('mouseleave', () => { tipEl?.remove(); tipEl = null; });
    el.addEventListener('mousedown', () => { tipEl?.remove(); tipEl = null; });
    return el;
  };

  function renderSidebar() {
    const sb = document.getElementById('sidebar');
    const d = Store.data;
    const btn = (ic, label, active, onclick) => tip(h('button.rail-btn' + (active ? '.active' : ''), { onclick: () => { UI.sound('page'); onclick(); } }, icon(ic)), label);
    const recent = d.recent.map(id => Store.book(id)).filter(Boolean).slice(0, 5);
    sb.innerHTML = '';
    sb.append(
      // En celulares, «rail-top» es la barra superior (logo y buscador) y «rail-nav» la barra inferior
      h('div.rail-top',
        tip(h('div.rail-logo', { onclick: () => go({ name: 'home' }) }, h('i.rail-logo-img')), 'World Forge'),
        btn('search', 'Buscar (Ctrl+K)', false, openSearch)),
      h('div.rail-nav',
        btn('library-big', 'Biblioteca', route.name === 'home', () => go({ name: 'home' })),
        btn('settings', 'Ajustes', route.name === 'settings', () => go({ name: 'settings' })),
        btn('user', 'Perfil', route.name === 'profile', () => go({ name: 'profile' })),
        btn('circle-help', 'Ayuda', false, () => showHelp())),
      h('div.rail-sep'),
      recent.map(b => tip(h('div.rail-book' + (route.bookId === b.id ? '.active' : ''), {
        style: { backgroundImage: U.bg(b.cover), backgroundColor: b.cover ? '' : b.design?.color },
        onclick: () => { UI.sound('open'); go({ name: 'book', bookId: b.id }); }
      }, !b.cover && (b.title || '?').trim()[0]?.toUpperCase()), b.title || 'Sin título')),
      tip(h('div.rail-add', { onclick: () => go({ name: 'project' }) }, icon('plus')), 'Nuevo proyecto')
    );
    U.refreshIcons(sb);
  }
  const renderSidebarDebounced = U.debounce(renderSidebar, 400);

  /* ---------- Barra de módulos ---------- */
  function renderDock() {
    const dock = document.getElementById('dock');
    const editing = (route.name === 'characters' && (route.id || route.template || route.group === 'new' || route.editGroup)) || (route.name === 'heights' && (route.id || route.group === 'new' || route.editGroup)) || (route.name === 'maps' && (route.id || route.group === 'new' || route.editGroup)) || (route.name === 'wiki' && (route.id || route.template || route.group === 'new' || route.editGroup));
    const show = route.bookId && BOOK_ROUTES.includes(route.name) && !editing;
    dock.classList.toggle('hidden', !show);
    if (!show) return;
    dock.innerHTML = '';
    for (const [name, ic, label] of DOCK) {
      dock.appendChild(h('button.dock-btn' + (route.name === name ? '.active' : ''), { title: label, onclick: () => { UI.sound('page'); go({ name, bookId: route.bookId }); } }, icon(ic)));
    }
    U.refreshIcons(dock);
  }

  /* ---------- Búsqueda global ---------- */
  function openSearch() {
    const input = h('input', { placeholder: 'Buscar libros, personajes, notas, eventos, wiki…' });
    const results = h('div.search-results');
    let sel = -1, items = [];
    const groups = { book: 'Libros', character: 'Personajes', event: 'Eventos', wiki: 'Wiki', note: 'Notas', doc: 'Atelier', goal: 'Objetivos' };
    const run = () => {
      const val = input.value.trim();
      results.innerHTML = '';
      sel = -1;
      if (!val) { results.appendChild(h('p.muted.small.italic', { style: { padding: '14px 10px' } }, 'Escribe para buscar en todas tus historias. Usa ↑ ↓ y Enter.')); return; }
      items = Store.search(val);
      if (!items.length) { results.appendChild(h('div.empty', { style: { padding: '30px' } }, h('h3', `Sin resultados para "${val}"`))); return; }
      const mark = text => {
        const t = String(text); const i = U.normalize(t).indexOf(U.normalize(val));
        return i < 0 ? [t] : [t.slice(0, i), h('mark', t.slice(i, i + val.length)), t.slice(i + val.length)];
      };
      let idx = 0;
      const ordered = [];
      for (const [type, label] of Object.entries(groups)) {
        const list = items.filter(x => x.type === type);
        if (!list.length) continue;
        results.appendChild(h('div.search-group-title.lbl', `${label} · ${list.length}`));
        for (const it of list) {
          ordered.push(it); idx++;
          results.appendChild(h('div.search-item', { onmousedown: e => { e.preventDefault(); open(it); } },
            h('span.ic', icon(it.icon)), h('div', { style: { minWidth: 0 } }, h('div.ttl', mark(it.title)), h('div.meta', mark(it.meta)))));
        }
      }
      items = ordered;
      U.refreshIcons(results);
    };
    const open = it => { m.close(); go({ ...it.route }); };
    input.addEventListener('input', U.debounce(run, 100));
    input.addEventListener('keydown', e => {
      const nodes = results.querySelectorAll('.search-item');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        sel = U.clamp(sel + (e.key === 'ArrowDown' ? 1 : -1), 0, nodes.length - 1);
        nodes.forEach((n, i) => n.classList.toggle('sel', i === sel));
        nodes[sel]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        const it = items[sel >= 0 ? sel : 0];
        if (it) open(it);
      }
    });
    const m = UI.modal({ head: false, size: 'wide', body: h('div', h('div.search-box', icon('search'), input), results) });
    m.box.parentElement.classList.add('search-modal');
    run();
    U.refreshIcons(m.box);
  }

  /* ---------- Ayuda ---------- */
  const HELP = {
    home: ['Biblioteca', 'Tus historias viven en la estantería. Cambia entre estantería y portadas con el icono superior, personaliza los separadores y pulsa + para crear un proyecto. Haz doble clic en el corcho para añadir una nota.'],
    characters: ['Personajes', 'Crea fichas en blanco o desde plantillas, organízalas en grupos (carpetas) y dibuja sus relaciones en la pestaña Conexiones: pulsa un personaje y luego otro para unirlos.'],
    heights: ['Alturas', 'Compara la estatura de tus personajes. Crea una comparativa, añade personajes desde el reparto y la app vectoriza su silueta a partir de su imagen (sin conexión). Haz clic en una figura para moverla o cambiar su altura y doble clic para elegir color o usar su imagen sin fondo.'],
    maps: ['Mapas', 'Crea mapas de tu mundo. Pinta tierra sobre el agua, colorea con pinceles y texturas, coloca estampas (montañas, árboles, castillos…), traza caminos y muros, escribe nombres y deja notas. Usa el generador para crear un mundo al azar y organiza los elementos en capas.'],
    plots: ['Tramas', 'Los eventos pueden tener fecha exacta, aproximada o ninguna. Configura un calendario propio con meses, semanas, lunas y clima, y arrastra eventos sin fecha a un día.'],
    wiki: ['Wiki', 'Organiza tu mundo en categorías. Empieza cada entrada desde una hoja en blanco o una plantilla, y enlaza personajes y otras entradas.'],
    atelier: ['Atelier', 'Escribe tu manuscrito por capítulos. Cada palabra cuenta para tu racha diaria y tu calendario de escritura.'],
    settings: ['Ajustes', 'Cambia sonido, apariencia, notificaciones, plantillas y etiquetas, sincronización y copias de seguridad.']
  };
  function showHelp(topic) {
    const t = HELP[topic || route.name];
    UI.modal({
      title: 'Ayuda', sub: t ? t[0] : 'Atajos de teclado',
      body: h('div.stack',
        t && h('p', { style: { fontStyle: 'italic' } }, t[1]),
        h('div.panel.panel-rows',
          [['Ctrl + K', 'Búsqueda global'], ['Ctrl + S', 'Guardar ahora'], ['Alt + ←', 'Volver atrás'], ['Esc', 'Cerrar ventanas / salir del modo enfoque'], ['@', 'Mencionar en la descripción de un evento']]
            .map(([k, d]) => h('div.prow', h('span.kbd', k), h('div.grow.ui.small', d)))))
    });
  }

  /* ---------- Navegación ---------- */
  // Guardia de salida: una vista con cambios sin guardar puede pedir confirmación antes de navegar.
  let leaveGuard = null;
  function setLeaveGuard(fn) { leaveGuard = fn; }
  function go(r, { push = true, force = false } = {}) {
    if (leaveGuard && !force) {
      const g = leaveGuard;
      const wait = g(r);
      if (wait && typeof wait.then === 'function') {
        wait.then(ok => { if (ok) { if (leaveGuard === g) leaveGuard = null; go(r, { push, force: true }); } });
        return;
      }
    }
    leaveGuard = null;
    if (push && route && JSON.stringify(route) !== JSON.stringify(r)) { history.push(route); if (history.length > 50) history.shift(); }
    // Salir del proyecto (p. ej. con el logo de World Forge): sonido de cerrar libro
    if (route?.bookId && route.bookId !== r.bookId) UI.sound('close');
    route = { ...r };
    if (route.bookId && (BOOK_ROUTES.includes(route.name) || route.name === 'project')) {
      if (!Store.book(route.bookId)) route = { name: 'home' };
      else if (Store.data.recent[0] !== route.bookId) Store.touchRecent(route.bookId);
    }
    render();
  }
  function back() { const r = history.pop(); if (r) go(r, { push: false }); else go({ name: 'home' }, { push: false }); }

  function render() {
    cleanup && cleanup(); cleanup = null;
    UI.closePopover();
    // El panel Contexto del Atelier se cierra al salir del Atelier
    if (route.name !== 'atelier') document.querySelectorAll('.at-ctx-back').forEach(x => x.remove());
    const view = document.getElementById('view');
    view.className = '';
    view.innerHTML = '';
    document.getElementById('modal-root').innerHTML = '';
    const v = Views[route.name] || Views.home;
    try { cleanup = v.render(view, route) || null; }
    catch (e) { console.error(e); view.appendChild(h('div.empty', h('h3', 'Algo salió mal'), h('p', String(e.message || e)))); }
    renderSidebar();
    renderDock();
    U.refreshIcons(view);
    view.scrollTop = 0;
  }
  const refresh = () => { const st = document.getElementById('view').scrollTop; render(); document.getElementById('view').scrollTop = st; };
  function reload() { applyTheme(); route = { name: route.name === 'settings' ? 'settings' : 'home' }; history.length = 0; render(); }
  const renderTopbar = () => {};

  /* ---------- Notificaciones ---------- */
  /** Horas de silencio (Ajustes > Notificaciones): no se envía nada en esa franja. */
  function inQuiet(d = new Date()) {
    const q = Store.data.settings.notifications?.quiet;
    if (!q?.on || !q.from || !q.to) return false;
    const m = d.getHours() * 60 + d.getMinutes();
    const t = s => { const [hh, mm] = s.split(':').map(Number); return hh * 60 + (mm || 0); };
    const a = t(q.from), z = t(q.to);
    return a <= z ? m >= a && m < z : m >= a || m < z;
  }
  function notify(title, body, target = { name: 'profile' }, force = false) {
    if (!force && inQuiet()) return;
    UI.sound('notify');
    try {
      if (Notification.permission === 'granted') {
        const n = new Notification(title, { body, silent: true });
        n.onclick = () => { window.native.focus(); go(target); };
      } else if (Notification.permission !== 'denied') Notification.requestPermission();
    } catch { /* noop */ }
    UI.toast(`${title}${body ? ' — ' + body : ''}`, 'ok', 6000);
  }

  function nextDue(iso, repeat) {
    const d = new Date(iso);
    const now = Date.now();
    do {
      if (repeat === 'daily') d.setDate(d.getDate() + 1);
      else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
      else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
      else break;
    } while (d.getTime() <= now);
    return d.toISOString();
  }

  function checkNotifications() {
    const s = Store.data.settings;
    const N = s.notifications;
    const ns = s.notifyState;
    const now = new Date();
    let changed = false;
    // Objetivos (misiones con fecha)
    for (const g of Store.data.goals) {
      if (g.done || g.notified || !g.due) continue;
      if (new Date(g.due).getTime() <= now.getTime()) {
        if (N.enabled && N.goals) notify('🎯 Objetivo: ' + g.title, g.desc || 'Ha llegado la fecha de tu misión.');
        if (g.repeat && g.repeat !== 'none') g.due = nextDue(g.due, g.repeat);
        else g.notified = true;
        changed = true;
      }
    }
    if (N.enabled) {
      const log = Store.progressLog();
      const today = U.dayKey(now);
      const st = Store.streaks(log);
      // Racha en peligro
      if (N.streak && now.getHours() >= 20 && !(log[today] > 0) && st.current >= 1 && ns.streakDay !== today) {
        notify('🔥 Tu racha está en juego', `Llevas ${st.current} ${st.current === 1 ? 'día' : 'días'} seguidos. Escribe unas líneas o crea algo en tu historia antes de medianoche.`, { name: 'home' });
        ns.streakDay = today; changed = true;
      }
      // Volver tras días sin actividad
      if (N.comeback && ns.lastActive) {
        const days = Math.floor((U.parseKey(today) - U.parseKey(ns.lastActive)) / 86400000);
        const key = `${ns.lastActive}:${days}`;
        if ([2, 5, 12].includes(days) && !ns.comebackSent.includes(key)) {
          notify('✒️ Tu historia te espera', `Han pasado ${days} días desde tu última sesión. Retoma donde lo dejaste.`, { name: 'home' });
          ns.comebackSent = [...ns.comebackSent.slice(-10), key]; changed = true;
        }
      }
      // Resumen semanal (lunes por la mañana)
      if (N.weekly && now.getDay() === 1 && now.getHours() >= 9 && ns.lastWeekly !== today) {
        let words = 0, active = 0;
        for (let i = 1; i <= 7; i++) { const v = log[U.dayKey(U.addDays(now, -i))] || 0; words += v; if (v) active++; }
        notify('📜 Resumen semanal', `${active} días activos · ${U.fmtNum(words)} palabras escritas la semana pasada.`, { name: 'profile' });
        ns.lastWeekly = today; changed = true;
      }
    }
    if (changed) { Store.commit(); if (route.name === 'profile') refresh(); }
  }

  /* ---------- Cierre: guardar y sincronizar ---------- */
  async function beforeQuit() {
    try {
      await Store.saveNow();
    } finally {
      window.native.quitReady();
    }
  }

  async function start() {
    await Store.load();
    applyTheme();
    const s = Store.data.settings;
    if (s.trayOnClose) window.native.setTray(true);
    window.native.onBeforeQuit(beforeQuit);
    Sync.start();
    Medals.check(); // la primera vez solo marca en silencio lo ya conseguido
    Store.onSaved(() => {
      const ns = Store.data.settings.notifyState;
      const today = U.dayKey();
      if (ns.lastActive !== today) { ns.lastActive = today; }
    });
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); UI.sound('forge'); Store.saveNow().then(() => UI.toast('Guardado')); }
      if (e.altKey && e.key === 'ArrowLeft') back();
      if (e.key === 'Escape' && document.body.classList.contains('focus-mode')) { document.body.classList.remove('focus-mode'); refresh(); }
    });
    // Evita que soltar archivos fuera de una zona válida navegue fuera de la app
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => e.preventDefault());
    render();
    checkNotifications();
    setInterval(checkNotifications, 30000);
  }

  return { go, setLeaveGuard, back, refresh, reload, render, renderSidebar, renderSidebarDebounced, renderTopbar, renderDock, applyTheme, loadFontPack, notify, start, openSearch, showHelp, get route() { return route; } };
})();

App.start().catch(err => {
  console.error(err);
  document.getElementById('view').textContent = 'Error al iniciar: ' + err.message;
});
