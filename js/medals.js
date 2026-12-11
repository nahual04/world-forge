/* MEDALLAS: logros animados al completar metas (mapas, palabras, personajes…) para motivar a terminar los proyectos */
'use strict';
window.Medals = (() => {
  const { h, icon } = U;
  const TIERS = { bronze: ['#c98a4b', '#8a5428', 'Bronce'], silver: ['#cfd5dc', '#7d8792', 'Plata'], gold: ['#f2c94c', '#a87810', 'Oro'], epic: ['#b99cf0', '#6440b0', 'Épica'] };
  const metric = {
    maps: (s, d) => d.books.reduce((a, b) => a + (b.maps || []).length, 0),
    words: s => Math.max(s.words, s.manuscriptWords),
    characters: s => s.characters,
    books: s => s.books,
    wiki: s => s.wiki,
    events: s => s.events,
    mood: s => s.moodItems,
    streak: () => Store.streaks(Store.progressLog()).best
  };
  const n = v => U.fmtNum ? U.fmtNum(v) : String(v);
  // [id, métrica, meta, nivel, icono, nombre, descripción]
  const LIST = [
    ['map1', 'maps', 1, 'bronze', 'map', 'Primer mapa', 'Crea tu primer mapa'],
    ['map5', 'maps', 5, 'silver', 'map', 'Cartógrafo', 'Crea 5 mapas'],
    ['map15', 'maps', 15, 'gold', 'compass', 'Maestro cartógrafo', 'Crea 15 mapas'],
    ['w1k', 'words', 1000, 'bronze', 'feather', 'Primeras mil', `Escribe ${n(1000)} palabras en el Atelier`],
    ['w10k', 'words', 10000, 'silver', 'pen-tool', 'Pluma constante', `Escribe ${n(10000)} palabras en el Atelier`],
    ['w50k', 'words', 50000, 'gold', 'scroll-text', 'Novelista', `Escribe ${n(50000)} palabras en el Atelier`],
    ['w100k', 'words', 100000, 'epic', 'book-open-text', 'Gran obra', `Escribe ${n(100000)} palabras en el Atelier`],
    ['ch1', 'characters', 1, 'bronze', 'user-round', 'Primer personaje', 'Crea tu primer personaje'],
    ['ch10', 'characters', 10, 'silver', 'users-round', 'Reparto', 'Crea 10 personajes'],
    ['ch50', 'characters', 50, 'gold', 'crown', 'Gran elenco', 'Crea 50 personajes'],
    ['bk1', 'books', 1, 'bronze', 'book', 'Primera historia', 'Empieza tu primera historia'],
    ['bk3', 'books', 3, 'silver', 'library', 'Saga', 'Crea 3 historias'],
    ['wk1', 'wiki', 1, 'bronze', 'notebook-pen', 'Primer apunte', 'Crea tu primera nota de la wiki'],
    ['wk25', 'wiki', 25, 'silver', 'book-marked', 'Enciclopedista', 'Crea 25 notas de la wiki'],
    ['wk100', 'wiki', 100, 'gold', 'landmark', 'Gran archivo', 'Crea 100 notas de la wiki'],
    ['ev10', 'events', 10, 'bronze', 'git-commit-horizontal', 'Trama en marcha', 'Crea 10 sucesos en tus tramas'],
    ['ev50', 'events', 50, 'silver', 'route', 'Arquitecto de tramas', 'Crea 50 sucesos en tus tramas'],
    ['mb10', 'mood', 10, 'bronze', 'layout-grid', 'Inspiración', 'Añade 10 elementos al moodboard'],
    ['mb100', 'mood', 100, 'silver', 'images', 'Coleccionista', 'Añade 100 elementos al moodboard'],
    ['st3', 'streak', 3, 'bronze', 'flame', 'Racha de 3 días', 'Avanza en tu historia 3 días seguidos (escribir o crear personajes, notas, sucesos…)'],
    ['st7', 'streak', 7, 'silver', 'flame', 'Semana perfecta', 'Avanza en tu historia 7 días seguidos'],
    ['st30', 'streak', 30, 'gold', 'flame', 'Mes de hierro', 'Avanza en tu historia 30 días seguidos']
  ].map(([id, m, goal, tier, ico, name, desc]) => ({ id, m, goal, tier, ico, name, desc }));

  const values = () => { const s = Store.stats(), d = Store.data, out = {}; for (const k in metric) { try { out[k] = metric[k](s, d) || 0; } catch { out[k] = 0; } } return out; };
  const earned = () => Store.data.medals ||= {};

  let timer = null, queue = [], showing = false;
  /** Revisa las metas; la primera vez marca en silencio las ya cumplidas (no se felicita lo hecho antes). */
  function check() {
    const d = Store.data;
    if (!d) return;
    const first = !d.medals;
    const got = earned(), v = values(), now = new Date().toISOString();
    const fresh = LIST.filter(m => !got[m.id] && v[m.m] >= m.goal);
    if (!fresh.length) { if (first) Store.commit(); return; }
    for (const m of fresh) got[m.id] = now;
    Store.commit();
    if (!first) { queue.push(...fresh); next(); }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(check, 900); };

  /** Medalla en SVG: cintas, disco con relieve, brillo y el icono del logro. */
  function badge(m, { locked = false, size = 96 } = {}) {
    const [c1, c2] = TIERS[m.tier];
    const uid = 'md' + Math.random().toString(36).slice(2, 8);
    const el = h('div.medal' + (locked ? '.locked' : '') + '.t-' + m.tier, { style: { width: size + 'px', height: size * 1.25 + 'px' } });
    el.innerHTML = `<svg viewBox="0 0 100 125" aria-hidden="true">
      <defs><linearGradient id="${uid}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <clipPath id="${uid}c"><circle cx="50" cy="72" r="34"/></clipPath></defs>
      <path d="M30 4h16l10 34H40z" fill="var(--accent)"/><path d="M54 4h16L60 38H44z" fill="color-mix(in srgb, var(--accent) 70%, #000)"/>
      <circle cx="50" cy="72" r="40" fill="${c2}"/><circle cx="50" cy="72" r="37" fill="url(#${uid}g)"/>
      <circle cx="50" cy="72" r="29" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.5" stroke-dasharray="2 3"/>
      <g clip-path="url(#${uid}c)"><rect class="medal-shine" x="-40" y="30" width="22" height="90" fill="rgba(255,255,255,.55)" transform="rotate(25 50 72)"/></g>
    </svg>`;
    el.appendChild(h('span.medal-ico', icon(locked ? 'lock' : m.ico)));
    return el;
  }

  /** Aviso pequeño arriba a la derecha (como un trofeo de consola): entra, muestra la medalla y se va solo. */
  function next() {
    if (showing || !queue.length) return;
    showing = true;
    const m = queue.shift();
    let host = document.querySelector('.medal-toasts');
    if (!host) document.body.appendChild(host = h('div.medal-toasts'));
    const t = h('button.medal-toast.t-' + m.tier, { title: 'Ver mis logros', onclick: () => { hide(); gallery('won'); } },
      badge(m, { size: 44 }),
      h('span.mt-txt', h('small', 'Logro desbloqueado · ' + TIERS[m.tier][2]), h('b', m.name), h('span', m.desc)));
    host.appendChild(t);
    U.refreshIcons(t);
    try { UI.sound('success'); } catch {}
    let gone = false;
    function hide() { if (gone) return; gone = true; t.classList.add('out'); setTimeout(() => { t.remove(); showing = false; next(); }, 380); }
    setTimeout(hide, 5200);
  }

  /** Mis logros: pestañas con las medallas ganadas (al tocarlas repiten su animación) y todas las que se pueden ganar. */
  function gallery(tab = 'won') {
    check();
    const got = earned(), v = values();
    const won = LIST.filter(m => got[m.id]);
    const body = h('div.medal-body');
    const tabs = h('div.medal-tabs');
    const paint = () => {
      tabs.replaceChildren(...[['won', 'Mis logros obtenidos', won.length], ['all', 'Todos los logros', LIST.length]].map(([k, label, n]) =>
        h('button' + (tab === k ? '.on' : ''), { onclick: () => { tab = k; paint(); } }, label, h('span.mt-count', String(n)))));
      if (tab === 'won') {
        body.replaceChildren(won.length ? h('div.medal-grid', won.map(m => {
          const cell = h('button.medal-cell.won', { title: 'Toca para ver su animación', onclick: () => { cell.classList.remove('play'); void cell.offsetWidth; cell.classList.add('play'); try { UI.sound('success'); } catch {} } },
            badge(m, { size: 72 }), h('b', m.name), h('small.muted', m.desc), h('small.accent', 'Conseguida el ' + new Date(got[m.id]).toLocaleDateString('es')));
          return cell;
        })) : h('div.medal-empty', icon('award'), h('p', 'Aún no tienes logros. Crea tu primera historia, un mapa o escribe en el Atelier para ganar el primero.')));
      } else {
        body.replaceChildren(h('div.medal-list', LIST.map(m => {
          const ok = !!got[m.id], cur = Math.min(v[m.m], m.goal);
          return h('div.medal-row' + (ok ? '.won' : ''), badge(m, { locked: !ok, size: 48 }),
            h('div.grow', h('b', m.name), h('small.muted', 'Cómo ganarlo: ' + m.desc),
              ok ? h('small.accent', 'Conseguida') : h('div.medal-prog', h('div.progress', h('i', { style: { width: Math.round(cur / m.goal * 100) + '%' } })), h('small.muted', n(cur) + ' / ' + n(m.goal)))),
            h('span.medal-tier', TIERS[m.tier][2]));
        })));
      }
      U.refreshIcons(body);
    };
    paint();
    const md = UI.modal({ title: 'Mis logros', sub: won.length + ' de ' + LIST.length + ' conseguidos', size: 'wide', cls: 'medal-gallery', body: h('div', tabs, body) });
    U.refreshIcons(md.box);
  }

  const summary = () => ({ won: LIST.filter(m => earned()[m.id]).length, total: LIST.length });
  Store.onSaved(schedule);
  return { LIST, check, schedule, gallery, summary, badge };
})();
