/* INICIO: estantería de historias, corcho de notas, grafo de menciones y progreso */
'use strict';
(window.Views ||= {}).home = (() => {
  const { h, icon } = U;
  // Tocar fuera de un adorno de la estantería oculta su botón de quitar
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.shelf-deco')) document.querySelectorAll('.shelf-deco.show').forEach(x => x.classList.remove('show')); }, true);

  const TIPS = [
    'Un detalle concreto dice más de un lugar que tres adjetivos.',
    'Dale a cada personaje un secreto que no querría que nadie descubriera.',
    'Empieza la escena lo más tarde posible y termínala lo antes que puedas.',
    'Si te atascas, escribe la peor versión posible: luego la mejorarás.',
    'Un villano cree tener razón. Escríbelo desde su lógica.',
    'Lee tus diálogos en voz alta: el oído detecta lo que el ojo perdona.',
    'Cada capítulo debería cambiar algo: una relación, una creencia o una situación.',
    'El mundo se siente vivo cuando sigue moviéndose fuera de la página.',
    'Los objetivos pequeños y diarios construyen novelas enteras.',
    'Muestra la emoción en el cuerpo: manos, respiración, mirada.'
  ];
  let tipIdx = Math.floor(Math.random() * TIPS.length);

  /* ---------- Lomo de libro ---------- */
  const SPINE_STYLES = [['tomo', 'Tomo'], ['classic', 'Clásico'], ['plain', 'Liso'], ['bands', 'Bandas'], ['grimoire', 'Grimorio']];
  // Ornamentos de cada estilo (SVG, se pintan con el color del texto)
  const dm = (cx, cy, r) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
  const SPINE_DECO = {
    tomo: `<path d="M7 3H33M7 7H33" stroke-width="1.6"/><path d="${dm(20, 17, 4)}" stroke-width="1.4"/>`,
    classic: `<path d="M5 1L20 15L35 1" stroke-width="1.4"/><path d="${dm(20, 9, 5)}" stroke-width="1.3"/>`,
    plain: `<path d="M9 6H31" stroke-width="1.2"/>`,
    bands: '',
    grimoire: `<path d="${dm(13, 9, 6)}" stroke-width="1.5"/><path d="${dm(27, 9, 6)}" stroke-width="1.5"/>`
  };
  const decoSvg = inner => `<svg viewBox="0 0 40 24" preserveAspectRatio="xMidYMin meet" fill="none" stroke="currentColor">${inner}</svg>`;
  function spine(b, { scale = 1, design } = {}) {
    const d = design || b.design || Store.defaultDesign();
    const H = Math.round(190 * (d.h || 100) / 100 * scale);
    const W = Math.round(44 * (d.w || 100) / 100 * scale);
    const style = d.spine === 'image' && !d.spineImg ? 'tomo' : (d.spine || 'tomo');
    const shade = `linear-gradient(90deg, color-mix(in srgb, ${d.color} 72%, #000) 0%, ${d.color} 16%, color-mix(in srgb, ${d.color} 88%, #fff) 45%, ${d.color} 78%, color-mix(in srgb, ${d.color} 65%, #000) 100%)`;
    const bg = style === 'image' ? `${U.bg(d.spineImg)} center / 100% 100% no-repeat, ${shade}` : shade;
    const title = b?.title || '';
    const deco = SPINE_DECO[style];
    return h('div.spine.style-' + style, {
      title,
      style: { height: H + 'px', width: W + 'px', background: bg, color: d.text }
    },
      deco && h('span.deco.t', { html: decoSvg(deco) }),
      title && h('span.st', { style: { fontSize: Math.max(9, 13 * scale) + 'px' } }, title),
      style === 'grimoire' && !title && h('span.deco.mid', { html: `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor"><path d="${dm(20, 20, 11)}" stroke-width="1.6"/></svg>` }),
      deco && h('span.deco.b', { html: decoSvg(deco) }));
  }

  /* ---------- Separadores decorativos (SVG propios, ilustrados) ---------- */
  const DECOR = {
    arch: ['Ventana gótica', `<svg width="92" height="168" viewBox="0 0 92 168"><path d="M4 168V66C4 30 24 4 46 4s42 26 42 62v102z" fill="#7d7a73"/><path d="M4 168V66C4 30 24 4 46 4s42 26 42 62v102" fill="none" stroke="#5f5c56" stroke-width="2"/><path d="M8 70C8 36 25 12 46 12s38 24 38 58" fill="none" stroke="#9c988f" stroke-width="3" stroke-dasharray="9 3"/><path d="M14 168V70c0-28 14-48 32-48s32 20 32 48v98z" fill="#8fc0d6"/><path d="M14 112c10-8 22-6 32-2s22 2 32-6v64H14z" fill="#9cc58a"/><path d="M14 132c12-6 22-2 30 2s22 4 34-4v38H14z" fill="#6f9f5e"/><path d="M46 22v146M14 72h64M14 104h64M14 136h64" stroke="#3e4d3c" stroke-width="2.5"/><path d="M14 70c0-28 14-48 32-48s32 20 32 48" fill="none" stroke="#3e4d3c" stroke-width="2.5"/><path d="M22 90h18v10H22zM52 90h18v10H52z" fill="#e9cf83" opacity=".65"/><path d="M2 60c6 10 2 22 8 30s-4 20 2 30M88 70c-6 10-2 20-8 28" stroke="#4f7d45" stroke-width="3" fill="none"/><circle cx="7" cy="74" r="4" fill="#5d8d4f"/><circle cx="10" cy="102" r="4" fill="#5d8d4f"/><circle cx="84" cy="86" r="4" fill="#5d8d4f"/><path d="M0 168c8-10 16-12 24-8 6-8 16-8 22 0 8-6 18-6 24 2 8-4 16-2 22 6z" fill="#5d8d4f"/></svg>`],
    shop: ['Tienda', `<svg width="96" height="168" viewBox="0 0 96 168"><path d="M10 168V66l38-40 38 40v102z" fill="#efe1c0"/><path d="M4 70L48 22l44 48" fill="none" stroke="#5a3b2a" stroke-width="7" stroke-linejoin="round"/><rect x="66" y="22" width="10" height="26" fill="#8a4b34"/><rect x="64" y="18" width="14" height="6" fill="#5a3b2a"/><path d="M10 66v102M86 66v102M10 108h76" stroke="#5a3b2a" stroke-width="4"/><path d="M10 66l30 42M86 66L56 108" stroke="#5a3b2a" stroke-width="3"/><rect x="26" y="74" width="20" height="22" fill="#a9cfe0" stroke="#5a3b2a" stroke-width="3"/><rect x="52" y="74" width="20" height="22" fill="#a9cfe0" stroke="#5a3b2a" stroke-width="3"/><path d="M36 74v22M62 74v22" stroke="#5a3b2a" stroke-width="2"/><path d="M6 110h84l-6 14H12z" fill="#c4483a"/><path d="M18 110l-4 14M30 110l-2 14M42 110v14M54 110v14M66 110l2 14M78 110l4 14" stroke="#f3e6cf" stroke-width="5"/><rect x="18" y="130" width="28" height="22" fill="#a9cfe0" stroke="#5a3b2a" stroke-width="3"/><rect x="54" y="128" width="22" height="40" rx="2" fill="#a33b2c" stroke="#5a3b2a" stroke-width="3"/><circle cx="71" cy="148" r="2" fill="#e8c46a"/><path d="M2 168h92" stroke="#7c6a58" stroke-width="4"/><path d="M84 168c-2-10 4-18 10-20" stroke="#4f7d45" stroke-width="3" fill="none"/><circle cx="90" cy="150" r="6" fill="#5d8d4f"/><circle cx="6" cy="160" r="7" fill="#5d8d4f"/><path d="M12 86c-6 4-6 14 0 18" stroke="#4f7d45" stroke-width="3" fill="none"/></svg>`],
    tower: ['Torre del mago', `<svg width="78" height="180" viewBox="0 0 78 180"><path d="M39 2L8 56h62z" fill="#5b4a8a"/><path d="M39 2L24 56h30z" fill="#6c59a3"/><circle cx="39" cy="4" r="3" fill="#e8c46a"/><path d="M14 56h50v124H14z" fill="#b8b0a2"/><path d="M14 56h50v6H14z" fill="#8d8478"/><path d="M14 80h50M14 104h50M14 128h50M14 152h50M30 56v24M50 80v24M26 104v24M46 128v24M34 152v28" stroke="#9a9184" stroke-width="2"/><path d="M28 86c0-8 5-13 11-13s11 5 11 13v14H28z" fill="#f2cf6f"/><path d="M39 73v27M28 88h22" stroke="#5a4a3a" stroke-width="2"/><path d="M28 180v-26c0-7 5-12 11-12s11 5 11 12v26z" fill="#6b4a32"/><circle cx="46" cy="164" r="1.8" fill="#e8c46a"/><path d="M10 58c-4 20 2 34-2 50s2 30-4 44" stroke="#4f7d45" stroke-width="3" fill="none"/><circle cx="9" cy="78" r="4" fill="#5d8d4f"/><circle cx="7" cy="118" r="4" fill="#5d8d4f"/><circle cx="6" cy="146" r="4" fill="#5d8d4f"/><path d="M0 180h78" stroke="#7c6a58" stroke-width="4"/></svg>`],
    clocktower: ['Torre del reloj', `<svg width="80" height="184" viewBox="0 0 80 184"><path d="M40 0v12" stroke="#5a3b2a" stroke-width="2"/><path d="M40 10L24 40h32z" fill="#3e5f73"/><rect x="22" y="40" width="36" height="12" fill="#8d6e55"/><rect x="18" y="52" width="44" height="52" fill="#c9b79a"/><circle cx="40" cy="78" r="17" fill="#f6efe0" stroke="#5a3b2a" stroke-width="3"/><path d="M40 66v12l8 5" stroke="#3a2a1a" stroke-width="2.5" stroke-linecap="round" fill="none"/><circle cx="40" cy="78" r="2" fill="#3a2a1a"/><path d="M12 104h56v80H12z" fill="#b5a387"/><path d="M8 104h64v8H8z" fill="#8d6e55"/><path d="M12 128h56M12 152h56M26 112v16M54 112v16M40 128v24M26 152v32M54 152v32" stroke="#9c8b70" stroke-width="2"/><path d="M30 184v-22c0-6 4-10 10-10s10 4 10 10v22z" fill="#6b4a32"/><rect x="18" y="116" width="10" height="10" fill="#f2cf6f"/><rect x="52" y="116" width="10" height="10" fill="#f2cf6f"/><path d="M0 184h80" stroke="#7c6a58" stroke-width="4"/></svg>`],
    ruins: ['Ruinas', `<svg width="96" height="170" viewBox="0 0 96 170"><path d="M8 170V34l10-8 6 10 8-14 4 6v142z" fill="#a39e94"/><path d="M60 170V60l6-12 8 6 6-14 8 8v122z" fill="#a39e94"/><path d="M8 50h28M8 76h28M8 102h28M8 128h28M60 80h28M60 106h28M60 132h28M20 34v16M22 76v26M70 60v20M76 106v26" stroke="#8a857b" stroke-width="2"/><path d="M36 70h24v10H36z" fill="#8a857b"/><path d="M30 80c4 18 10 28 18 30 8-2 14-12 18-30" fill="none" stroke="#8a857b" stroke-width="6"/><path d="M36 110h24v60H36z" fill="#d8e4c7" opacity=".6"/><path d="M40 170v-40l8-10 8 10v40" fill="#6f9f5e"/><path d="M10 40c4 14-2 22 2 34M86 54c-4 12 2 22-2 34" stroke="#4f7d45" stroke-width="3" fill="none"/><circle cx="12" cy="56" r="4" fill="#5d8d4f"/><circle cx="84" cy="72" r="4" fill="#5d8d4f"/><path d="M0 170c10-10 20-10 30-4 10-8 24-8 34 0 10-6 22-6 32 4z" fill="#5d8d4f"/><path d="M22 60l6 4M66 92l6-2" stroke="#7a7368" stroke-width="2"/></svg>`],
    cottage: ['Cabaña', `<svg width="92" height="160" viewBox="0 0 92 160"><path d="M46 4L4 104h84z" fill="#6b4a32"/><path d="M46 4L4 104h10L46 22l32 82h10z" fill="#4e3423"/><path d="M14 104h64v56H14z" fill="#e3cfa8"/><path d="M46 22L18 96h56z" fill="#8a5d3d"/><circle cx="46" cy="66" r="12" fill="#f2cf6f" stroke="#4e3423" stroke-width="3"/><path d="M46 54v24M34 66h24" stroke="#4e3423" stroke-width="2"/><rect x="58" y="10" width="10" height="26" fill="#9a5a40"/><path d="M63 4c-6-4 0-8-4-12" stroke="#cfc6b8" stroke-width="3" fill="none" opacity=".8"/><rect x="22" y="116" width="18" height="18" fill="#a9cfe0" stroke="#4e3423" stroke-width="3"/><path d="M31 116v18M22 125h18" stroke="#4e3423" stroke-width="2"/><rect x="52" y="118" width="18" height="42" rx="8" fill="#7a4a30" stroke="#4e3423" stroke-width="3"/><path d="M14 160h64" stroke="#7c6a58" stroke-width="4"/><circle cx="10" cy="152" r="8" fill="#5d8d4f"/><circle cx="84" cy="150" r="7" fill="#5d8d4f"/><circle cx="18" cy="140" r="3" fill="#e46f6f"/><circle cx="80" cy="140" r="3" fill="#f2cf6f"/></svg>`],
    cabinet: ['Vitrina', `<svg width="84" height="176" viewBox="0 0 84 176"><path d="M6 30c0-12 10-22 20-22 4-6 10-8 16-8s12 2 16 8c10 0 20 10 20 22z" fill="#5a3b2a"/><circle cx="42" cy="8" r="4" fill="#e8c46a"/><rect x="6" y="30" width="72" height="146" fill="#6b4a32"/><rect x="12" y="36" width="60" height="70" fill="#c6dbe2" opacity=".55" stroke="#4e3423" stroke-width="3"/><path d="M42 36v70M12 60h60M12 84h60" stroke="#4e3423" stroke-width="2"/><rect x="18" y="48" width="8" height="12" fill="#a33b2c"/><rect x="28" y="50" width="6" height="10" fill="#2e5d8a"/><circle cx="56" cy="54" r="5" fill="#e8c46a"/><path d="M18 84v-10l6-4 6 4v10zM50 84c0-6 4-10 10-10s8 4 8 10z" fill="#8a8a7a"/><rect x="12" y="112" width="60" height="18" fill="#7a5238" stroke="#4e3423" stroke-width="2"/><rect x="12" y="134" width="60" height="18" fill="#7a5238" stroke="#4e3423" stroke-width="2"/><rect x="12" y="156" width="60" height="16" fill="#7a5238" stroke="#4e3423" stroke-width="2"/><circle cx="42" cy="121" r="2.5" fill="#e8c46a"/><circle cx="42" cy="143" r="2.5" fill="#e8c46a"/><circle cx="42" cy="164" r="2.5" fill="#e8c46a"/></svg>`],
    lantern: ['Farol', `<svg width="54" height="140" viewBox="0 0 54 140"><path d="M27 2v10" stroke="#3a2f25" stroke-width="3"/><circle cx="27" cy="14" r="5" fill="none" stroke="#3a2f25" stroke-width="3"/><path d="M10 34l17-14 17 14z" fill="#3a2f25"/><rect x="12" y="34" width="30" height="44" fill="#f6d27a" opacity=".85" stroke="#3a2f25" stroke-width="3"/><path d="M27 34v44" stroke="#3a2f25" stroke-width="2"/><path d="M27 46c4 5 4 10 0 14-4-4-4-9 0-14z" fill="#e0782f"/><path d="M8 78h38v6H8z" fill="#3a2f25"/><path d="M27 84v48" stroke="#3a2f25" stroke-width="4"/><path d="M14 140h26l-4-8H18z" fill="#3a2f25"/></svg>`],
    plant: ['Maceta', `<svg width="70" height="124" viewBox="0 0 70 124"><path d="M35 86C34 60 20 46 8 40c16 0 26 12 27 26 1-24 11-42 28-52-7 16-16 36-22 72" fill="#5f8f4e"/><path d="M35 86c2-14 12-24 24-26-7 10-12 16-14 26" fill="#4a7a3c"/><path d="M35 86c-4-12-14-18-26-18 8 6 14 12 16 18" fill="#6fa05c"/><path d="M14 92h42l-6 32H20z" fill="#b5653f"/><rect x="10" y="84" width="50" height="10" rx="2" fill="#9c5233"/><path d="M20 104h30" stroke="#8a4529" stroke-width="2" opacity=".6"/></svg>`],
    candle: ['Velas', `<svg width="62" height="104" viewBox="0 0 62 104"><ellipse cx="31" cy="100" rx="28" ry="4" fill="#8f7a5e"/><rect x="9" y="44" width="15" height="56" rx="2" fill="#efe3c8"/><rect x="34" y="60" width="15" height="40" rx="2" fill="#e6d6b4"/><path d="M9 52c3 2 3 6 0 8M24 70c-3 2-3 6 0 8" stroke="#d8c8a6" stroke-width="2" fill="none"/><path d="M16.5 44v-6M41.5 60v-6" stroke="#3a2a1a" stroke-width="1.5"/><path d="M16.5 24c5 6 5 11 0 14-5-3-5-8 0-14zM41.5 40c5 6 5 11 0 14-5-3-5-8 0-14z" fill="#f2a93b"/><path d="M16.5 30c2 3 2 6 0 8-2-2-2-5 0-8zM41.5 46c2 3 2 6 0 8-2-2-2-5 0-8z" fill="#fbe08a"/></svg>`],
    globe: ['Globo terráqueo', `<svg width="72" height="118" viewBox="0 0 72 118"><circle cx="36" cy="46" r="29" fill="#5c87a8"/><path d="M22 32c8-4 12 4 8 10s4 10 0 16M46 24c-2 8 8 10 10 18M40 62c6-2 10 2 14-4" stroke="#7fae6b" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M8 46a28 28 0 0 0 56 0" stroke="#a8833f" stroke-width="3" fill="none"/><path d="M36 76v28M20 112h32" stroke="#7a5a33" stroke-width="5" stroke-linecap="round"/></svg>`],
    hourglass: ['Reloj de arena', `<svg width="54" height="108" viewBox="0 0 54 108"><rect x="4" y="4" width="46" height="8" rx="2" fill="#7a5a33"/><rect x="4" y="96" width="46" height="8" rx="2" fill="#7a5a33"/><path d="M11 12h32c0 27-14 31-14 42s14 15 14 42H11c0-27 14-31 14-42S11 39 11 12z" fill="#e9f0f2" opacity=".75" stroke="#b9c5c9"/><path d="M16 27h22c-3 10-8 14-11 18-3-4-8-8-11-18zM13 95c2-12 8-18 14-20 6 2 12 8 14 20z" fill="#d9b26a"/><path d="M8 12v84M46 12v84" stroke="#7a5a33" stroke-width="3"/></svg>`],
    books: ['Libros apilados', `<svg width="84" height="76" viewBox="0 0 84 76"><rect x="6" y="56" width="72" height="18" rx="2" fill="#7a2632"/><rect x="10" y="38" width="64" height="18" rx="2" fill="#2f5d45"/><rect x="4" y="20" width="68" height="18" rx="2" fill="#2e3f5c"/><rect x="14" y="4" width="54" height="16" rx="2" fill="#b07a2a"/><path d="M10 65h60M14 47h56M8 29h60M18 12h46" stroke="#e8d08a" stroke-width="1.5" opacity=".7"/></svg>`],
    skull: ['Calavera', `<svg width="58" height="64" viewBox="0 0 58 64"><path d="M29 4C15 4 6 14 6 27c0 8 4 14 9 17v11h28V44c5-3 9-9 9-17C52 14 43 4 29 4z" fill="#ece4d4" stroke="#bcae95"/><circle cx="20" cy="29" r="6.5" fill="#3a2f25"/><circle cx="38" cy="29" r="6.5" fill="#3a2f25"/><path d="M29 37l-3 7h6z" fill="#3a2f25"/><path d="M21 55v7M29 55v7M37 55v7" stroke="#bcae95" stroke-width="2"/></svg>`]
  };

  /** Panel "Decorar estantería": estilo aleatorio y separadores (todos disponibles). */
  function customizePanel(anchor) {
    const s = Store.data.settings;
    const add = k => { s.shelfDecor.push({ id: U.uid(), kind: k, pos: Store.data.books.length }); Store.commit(); UI.sound('create'); UI.closePopover(); App.refresh(); };
    UI.popover(anchor, h('div.decor-panel',
      h('div.dp-title', 'Estilo aleatorio'),
      h('p.dp-sub', 'Renueva el aspecto de todos los libros con combinaciones únicas.'),
      h('button.btn.primary.dp-random', { onclick: () => {
        for (const b of Store.data.books) {
          const p = Store.BOOK_PRESETS[Math.floor(Math.random() * Store.BOOK_PRESETS.length)];
          Object.assign(b.design, { preset: p.key, color: p.color, text: p.text, spine: SPINE_STYLES[Math.floor(Math.random() * SPINE_STYLES.length)][0], h: 85 + Math.round(Math.random() * 25), w: 85 + Math.round(Math.random() * 30) });
        }
        Store.commit(); UI.sound('success'); UI.closePopover(); App.refresh();
      } }, 'Aleatorizar todos'),
      h('div.dp-head', h('span.dp-title', 'Añadir separador'), h('span.dp-count', `${Object.keys(DECOR).length} disponibles`)),
      h('div.dp-grid', Object.entries(DECOR).map(([k, [label, svg]]) => h('button.dp-item', { title: 'Añadir ' + label.toLowerCase(), onclick: () => add(k) },
        h('div.dp-art', { html: svg }), h('span.dp-name', label)))),
      h('p.dp-hint', 'Arrastra los separadores en la estantería para colocarlos; haz clic en uno para quitarlo.'),
      s.shelfDecor.length ? h('button.btn.ghost.sm', { style: { width: '100%', marginTop: '6px' }, onclick: () => { s.shelfDecor = []; Store.commit(); UI.closePopover(); App.refresh(); } }, icon('eraser'), 'Quitar todos los separadores') : null
    ), { width: 360, align: 'right' });
  }

  /* ---------- Libro de frente (portada) en la estantería ---------- */
  function shelfCover(b) {
    const d = b.design || Store.defaultDesign();
    const H = Math.round(190 * (d.h || 100) / 100);
    const W = Math.round(H * 0.68 * (d.w || 100) / 100);
    return h('div.shelf-cover', {
      title: b.title || '',
      style: { height: H + 'px', width: W + 'px', backgroundImage: U.bg(b.cover), backgroundColor: d.color, color: d.text }
    }, b.cover && h('div.shade'), h('div.ct', b.title || 'Sin título'));
  }

  /* ---------- Reordenar arrastrando (estantería y portadas) ----------
     Arrastre con el ratón: el elemento se mueve en vivo dentro del contenedor y,
     al soltar, el orden del DOM se guarda en Store.data.books. */
  function sortable(container, onDone) {
    container.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const item = e.target.closest('[data-sort]');
      if (!item || !container.contains(item)) return;
      const sx = e.clientX, sy = e.clientY;
      const rect = item.getBoundingClientRect();
      let ghost = null;
      const start = () => {
        ghost = item.cloneNode(true);
        ghost.classList.add('sort-ghost');
        Object.assign(ghost.style, { width: rect.width + 'px', height: rect.height + 'px' });
        document.body.appendChild(ghost);
        item.classList.add('sort-placeholder');
        container.classList.add('sorting');
        document.body.classList.add('is-sorting');
      };
      const move = ev => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          start();
        }
        ev.preventDefault();
        ghost.style.left = (ev.clientX - (sx - rect.left)) + 'px';
        ghost.style.top = (ev.clientY - (sy - rect.top)) + 'px';
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-sort]');
        if (!over || over === item || !container.contains(over)) return;
        const r = over.getBoundingClientRect();
        const after = ev.clientX > r.left + r.width / 2;
        const ref = after ? over.nextSibling : over;
        if (ref !== item && item.nextSibling !== ref) container.insertBefore(item, ref);
      };
      const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        if (!ghost) return;
        ghost.remove();
        item.classList.remove('sort-placeholder');
        container.classList.remove('sorting');
        document.body.classList.remove('is-sorting');
        // Evita que el clic que sigue al arrastre abra el libro
        const block = ce => { ce.stopPropagation(); ce.preventDefault(); };
        window.addEventListener('click', block, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', block, { capture: true }), 50);
        onDone([...container.querySelectorAll('[data-sort]')]);
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
  }

  function applyOrder(els) {
    const s = Store.data.settings;
    const byId = Object.fromEntries(Store.data.books.map(b => [b.id, b]));
    const order = [];
    for (const el of els) {
      if (el.dataset.book) { if (byId[el.dataset.book]) order.push(byId[el.dataset.book]); }
      else if (el.dataset.decor) { const d = s.shelfDecor.find(x => x.id === el.dataset.decor); if (d) d.pos = order.length; }
    }
    const before = Store.data.books.map(b => b.id).join();
    for (const b of Store.data.books) if (!order.includes(b)) order.push(b);
    Store.data.books = order;
    if (order.map(b => b.id).join() !== before) UI.sound('drop');
    Store.commit(); App.refresh();
  }

  /** Menú contextual de un libro: portada/lomo y edición. */
  function bookMenu(e, b, anchor) {
    e.preventDefault();
    const face = b.design.face || 'spine';
    const set = v => { b.design.face = v; Store.commit(b); App.refresh(); };
    UI.menu(anchor, [
      { label: 'Mostrar lomo', icon: 'book', sel: face === 'spine', onclick: () => set('spine') },
      { label: 'Mostrar portada', icon: 'book-image', sel: face === 'cover', onclick: () => set('cover') },
      '-',
      { label: 'Abrir', icon: 'book-open', onclick: () => App.go({ name: 'book', bookId: b.id }) },
      { label: 'Editar proyecto', icon: 'pencil', onclick: () => App.go({ name: 'project', bookId: b.id }) }
    ], { plain: true, title: b.title || 'Sin título' });
  }

  /* ---------- Estantería ---------- */
  function shelf(books) {
    const s = Store.data.settings;
    const row = h('div.shelf');
    const items = books.map(b => ({ type: 'book', b }));
    // Inserta separadores en su posición
    for (const d of [...s.shelfDecor].sort((a, b) => a.pos - b.pos)) items.splice(Math.min(d.pos, items.length), 0, { type: 'decor', d });
    items.forEach(it => {
      if (it.type === 'book') {
        const el = (it.b.design?.face === 'cover') ? shelfCover(it.b) : spine(it.b);
        el.dataset.sort = '1'; el.dataset.book = it.b.id;
        el.title = (it.b.title || 'Sin título') + ' · arrastra para ordenar, clic derecho para más opciones';
        el.addEventListener('click', () => { UI.sound('open'); App.go({ name: 'book', bookId: it.b.id }); });
        el.addEventListener('contextmenu', e => bookMenu(e, it.b, el));
        row.appendChild(el);
      } else {
        const def = DECOR[it.d.kind];
        if (!def) return;
        // El botón de quitar solo aparece al tocar o hacer clic en el adorno (se oculta al tocar fuera)
        row.appendChild(h('div.shelf-deco', { 'data-sort': '1', 'data-decor': it.d.id, title: def[0] + ' (arrastra para mover)',
          onclick: e => { const el = e.currentTarget, on = !el.classList.contains('show'); document.querySelectorAll('.shelf-deco.show').forEach(x => x.classList.remove('show')); el.classList.toggle('show', on); } },
          h('div', { html: def[1] }), h('span.deco-x', { title: 'Quitar de la estantería', onmousedown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); s.shelfDecor = s.shelfDecor.filter(x => x.id !== it.d.id); Store.commit(); UI.sound('delete'); App.refresh(); } }, icon('x'))));
      }
    });
    // El botón + ocupa el alto de un libro: si la repisa está llena, pasa a la siguiente repisa como un libro más
    row.appendChild(h('div.shelf-plus-slot', h('button.shelf-plus', { title: 'Nuevo proyecto', onclick: () => App.go({ name: 'project' }) }, icon('plus'))));
    sortable(row, applyOrder);
    // Si los libros no caben en una línea, cada línea tiene su propia repisa (la última usa la de abajo)
    const layBoards = () => {
      row.querySelectorAll(':scope > .shelf-line-board').forEach(x => x.remove());
      const bottoms = [...new Set([...row.querySelectorAll(':scope > [data-sort], :scope > .shelf-plus-slot')].map(el => Math.round(el.offsetTop + el.offsetHeight)))].sort((a, z) => a - z);
      for (const y of bottoms.slice(0, -1)) row.appendChild(h('div.shelf-board.shelf-line-board', { style: { top: (y - 2) + 'px' } }));
    };
    if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(layBoards)).observe(row);
    // También cuando terminan de cargar letras e imágenes (los libros pueden pasar a otra línea)
    for (const t of [0, 300, 1000, 2500]) setTimeout(() => row.isConnected && layBoards(), t);
    document.fonts?.ready?.then(() => row.isConnected && layBoards());
    return h('div.shelf-wrap', row, h('div.shelf-board'));
  }

  function coverGrid(books) {
    const grid = h('div.cover-grid',
      books.map(b => {
        const card = h('div.cover-card', { 'data-sort': '1', 'data-book': b.id, title: 'Arrastra para ordenar', onclick: () => { UI.sound('open'); App.go({ name: 'book', bookId: b.id }); } },
          h('div.t', b.title || 'Sin título'),
          h('div.img', { style: { backgroundImage: U.bg(b.cover), backgroundColor: b.cover ? '' : b.design.color } },
            !b.cover && h('div', { style: { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: b.design.text, fontFamily: 'var(--font-display)', fontSize: '26px', fontWeight: 700 } }, (b.title || '?')[0]),
            b.genre && h('span.genre', icon('plus'), b.genre)));
        card.addEventListener('contextmenu', e => bookMenu(e, b, card));
        return card;
      }),
      h('button.shelf-plus', { style: { margin: 0 }, title: 'Nuevo proyecto', onclick: () => App.go({ name: 'project' }) }, icon('plus')));
    sortable(grid, applyOrder);
    return grid;
  }

  /* ---------- Grafo de menciones ---------- */
  const graphState = { book: '', labels: true, seed: 1, k: 1, tx: 0, ty: 0 };
  function mentionGraph() {
    const W = 560, H = 300;
    const books = Store.data.books.filter(b => !graphState.book || b.id === graphState.book);
    const nodes = [], edges = [], idx = {};
    for (const b of books) for (const c of b.characters) { idx[c.id] = nodes.length; nodes.push({ c, b, x: 0, y: 0, vx: 0, vy: 0, deg: 0 }); }
    const addEdge = (a, bb, w = 1) => {
      if (idx[a] === undefined || idx[bb] === undefined || a === bb) return;
      const e = edges.find(e => (e.a === idx[a] && e.b === idx[bb]) || (e.a === idx[bb] && e.b === idx[a]));
      if (e) e.w += w; else edges.push({ a: idx[a], b: idx[bb], w });
    };
    for (const b of books) {
      for (const c of b.characters) for (const r of c.relations || []) addEdge(c.id, r.targetId, 2);
      for (const { ev } of Store.allEvents(b)) { const cs = ev.characters || []; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) addEdge(cs[i], cs[j]); }
    }
    edges.forEach(e => { nodes[e.a].deg += e.w; nodes[e.b].deg += e.w; });
    // Disposición por fuerzas (determinista)
    let seed = graphState.seed * 9301;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    nodes.forEach(n => { n.x = 60 + rnd() * (W - 120); n.y = 50 + rnd() * (H - 90); });
    for (let it = 0; it < 220; it++) {
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 1;
        const f = 2200 / d2;
        const d = Math.sqrt(d2);
        a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
      }
      for (const e of edges) {
        const a = nodes[e.a], b = nodes[e.b];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - 90) * 0.02 * Math.min(3, e.w);
        a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
      }
      for (const n of nodes) {
        n.vx += (W / 2 - n.x) * 0.004; n.vy += (H / 2 - n.y) * 0.006;
        n.x = U.clamp(n.x + n.vx * 0.5, 40, W - 40); n.y = U.clamp(n.y + n.vy * 0.5, 44, H - 24);
        n.vx *= 0.6; n.vy *= 0.6;
      }
    }
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, ...kids) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) x.setAttribute(k, v); kids.forEach(k => x.appendChild(typeof k === 'string' ? document.createTextNode(k) : k)); return x; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, class: 'mention-graph' });
    // Zoom (rueda y botones) y desplazamiento arrastrando el fondo
    const root = el('g');
    svg.appendChild(root);
    const applyView = () => root.setAttribute('transform', `translate(${graphState.tx},${graphState.ty}) scale(${graphState.k})`);
    const toSvg = (cx, cy) => { const r = svg.getBoundingClientRect(); return [(cx - r.left) * W / r.width, (cy - r.top) * H / r.height]; };
    const zoomAt = (f, px = W / 2, py = H / 2) => {
      const k = U.clamp(graphState.k * f, 0.3, 4); const ff = k / graphState.k;
      graphState.tx = px - (px - graphState.tx) * ff; graphState.ty = py - (py - graphState.ty) * ff; graphState.k = k; applyView();
    };
    const fit = () => {
      if (!nodes.length) { Object.assign(graphState, { k: 1, tx: 0, ty: 0 }); applyView(); return; }
      const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
      const x0 = Math.min(...xs) - 40, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 40, y1 = Math.max(...ys) + 30;
      const k = U.clamp(Math.min(W / (x1 - x0), H / (y1 - y0)), 0.3, 4);
      Object.assign(graphState, { k, tx: W / 2 - (x0 + x1) / 2 * k, ty: H / 2 - (y0 + y1) / 2 * k }); applyView();
    };
    svg.addEventListener('wheel', e => { e.preventDefault(); const [px, py] = toSvg(e.clientX, e.clientY); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, px, py); }, { passive: false });
    svg.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('g.gnode')) return;
      e.preventDefault();
      const r = svg.getBoundingClientRect(), sx = W / r.width, ox = graphState.tx, oy = graphState.ty, mx = e.clientX, my = e.clientY;
      svg.classList.add('panning');
      const move = ev => { graphState.tx = ox + (ev.clientX - mx) * sx; graphState.ty = oy + (ev.clientY - my) * sx; applyView(); };
      const up = () => { svg.classList.remove('panning'); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    });
    applyView();
    for (const e of edges) root.appendChild(el('line', { x1: nodes[e.a].x, y1: nodes[e.a].y, x2: nodes[e.b].x, y2: nodes[e.b].y, stroke: 'var(--line-strong)', 'stroke-width': Math.min(3, .6 + e.w * .4) }));
    for (const n of nodes) {
      const r = 4 + Math.min(6, n.deg * .7);
      const g = el('g', { style: 'cursor:pointer', class: 'gnode' });
      // Abre la ficha en un modal: al cerrarla se sigue en el inicio
      g.addEventListener('click', () => Views.atelier.openFiche(n.b, 'character', n.c, { refresh: () => App.refresh() }));
      g.appendChild(el('title', {}, `${n.c.name} · ${n.b.title}`));
      if (n.c.image) {
        const clip = 'clip' + n.c.id;
        g.appendChild(el('clipPath', { id: clip }, el('circle', { cx: n.x, cy: n.y, r: r + 2 })));
        g.appendChild(el('image', { href: n.c.image, x: n.x - r - 2, y: n.y - r - 2, width: (r + 2) * 2, height: (r + 2) * 2, 'clip-path': `url(#${clip})`, preserveAspectRatio: 'xMidYMid slice' }));
        g.appendChild(el('circle', { cx: n.x, cy: n.y, r: r + 2, fill: 'none', stroke: n.c.color || 'var(--accent)', 'stroke-width': 1.5 }));
      } else g.appendChild(el('circle', { cx: n.x, cy: n.y, r, fill: n.c.color || n.b.design.color }));
      if (graphState.labels) g.appendChild(el('text', { x: n.x, y: n.y - r - 6, 'text-anchor': 'middle', 'font-size': 8, fill: 'var(--muted)' }, n.c.name || ''));
      root.appendChild(g);
    }
    if (!nodes.length) svg.appendChild(el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)', 'font-style': 'italic' }, 'Crea personajes y relaciónalos para ver el grafo.'));
    const filterBtn = h('button.icon-btn' + (graphState.book ? '.on' : ''), { title: 'Filtrar por libro' }, icon('filter'));
    filterBtn.onclick = () => UI.menu(filterBtn, [{ label: 'Todos los libros', sel: !graphState.book, onclick: () => { graphState.book = ''; App.refresh(); } },
      ...Store.data.books.map(b => ({ label: b.title, sel: graphState.book === b.id, onclick: () => { graphState.book = b.id; App.refresh(); } }))], { plain: true, title: 'Libros' });
    return h('div.graph-card', { style: { height: (H + 20) + 'px' } },
      h('div.gtitle', 'Grafo de menciones'),
      h('div.gcount', `${nodes.length} / ${books.length}`),
      h('div', { style: { paddingTop: '20px' } }, svg),
      h('div.graph-tools',
        filterBtn,
        h('button.icon-btn', { title: 'Reorganizar', onclick: () => { graphState.seed++; App.refresh(); } }, icon('sliders-horizontal')),
        h('button.icon-btn' + (graphState.labels ? '.on' : ''), { title: 'Mostrar nombres', onclick: () => { graphState.labels = !graphState.labels; App.refresh(); } }, icon('hash')),
        h('button.icon-btn', { title: 'Restablecer', onclick: () => { Object.assign(graphState, { book: '', seed: 1, k: 1, tx: 0, ty: 0 }); App.refresh(); } }, icon('locate-fixed'))),
      h('div.graph-zoom',
        h('button.icon-btn', { title: 'Acercar', onclick: () => zoomAt(1.2) }, icon('plus')),
        h('button.icon-btn', { title: 'Alejar', onclick: () => zoomAt(1 / 1.2) }, icon('minus')),
        h('button.graph-fit', { title: 'Encajar todo el grafo en la vista', onclick: fit }, icon('scan'), 'Encajar')));
  }

  /* ---------- Progreso ---------- */
  function progressWidget(books) {
    const d = Store.data;
    const log = Store.wordLog();
    const st = Store.streaks(Store.progressLog());
    const today = log[U.dayKey()] || 0;
    // Meta de hoy: la suma de las metas diarias de los proyectos que tienen plan de escritura
    const AT = Views.atelier;
    const planned = d.books.filter(b => b.atelier && AT?.goalMode && AT.goalMode(b.atelier) !== 'none');
    const goal = planned.reduce((n, b) => n + (AT.dailyTarget(b.atelier) || 0), 0);
    const hasPlan = planned.length > 0;
    const scale = goal || d.settings.dailyGoal || 500; // solo para el color del calendario
    // Progreso general: suma de los proyectos con objetivo de manuscrito en su plan de escritura
    const wordsOf = b => b.atelier.docs.reduce((a, x) => a + (x.words || 0), 0);
    const withTarget = d.books.filter(b => (b.atelier?.manuscriptTarget || 0) > 0);
    const gWords = withTarget.reduce((n, b) => n + wordsOf(b), 0), gTarget = withTarget.reduce((n, b) => n + b.atelier.manuscriptTarget, 0);
    const pct = (v, t) => Math.min(100, Math.round(v / t * 100));
    const bar = (v, t) => h('div.progress-row', h('div.progress', h('i', { style: { width: pct(v, t) + '%' } })), h('span.progress-pct', pct(v, t) + '%'));
    const mini = h('div.row', { style: { gap: '4px', flexWrap: 'wrap' } });
    for (let i = 27; i >= 0; i--) {
      const k = U.dayKey(U.addDays(new Date(), -i));
      const v = log[k] || 0;
      const lvl = v === 0 ? '' : v < scale * 0.25 ? '.l1' : v < scale * 0.6 ? '.l2' : v < scale ? '.l3' : '.l4';
      mini.appendChild(h('div.heat' + lvl, { title: `${k}: ${v} palabras`, style: { width: '16px', height: '16px' } }));
    }
    return h('div.panel.pad',
      h('div.row.between', { style: { marginBottom: '12px', gap: '8px' } }, h('span.lbl', 'Avance de hoy'), h('span.grow'), h('span.lbl.accent', `🔥 ${st.current} ${st.current === 1 ? 'día' : 'días'} de racha`)),
      // Con plan de escritura: palabras de hoy frente a la meta; sin plan, solo las palabras escritas
      hasPlan && goal
        ? [h('div.row.between', { style: { marginBottom: '6px' } }, h('b', `${U.fmtNum(today)} / ${U.fmtNum(goal)} palabras`)), bar(today, goal)]
        : h('div.row.between', { style: { marginBottom: '6px' } }, h('b', `${U.fmtNum(today)} ${today === 1 ? 'palabra escrita' : 'palabras escritas'} hoy`),
          hasPlan && h('span.muted.small.ui', 'Hoy es día de descanso')),
      withTarget.length ? h('div.home-general',
        h('div.row.between', { style: { marginBottom: '6px' } }, h('span.lbl', 'Progreso general'), h('span.muted.small.ui', withTarget.length === 1 ? '1 proyecto con plan' : `${withTarget.length} proyectos con plan`)),
        h('div.row.between', { style: { marginBottom: '6px' } }, h('b', `${U.fmtNum(gWords)} / ${U.fmtNum(gTarget)} palabras`)), bar(gWords, gTarget)) : null,
      h('div.lbl', { style: { margin: '16px 0 8px' } }, 'Últimos 28 días'), mini,
      books.length ? h('div', { style: { marginTop: '18px' } }, h('div.lbl', { style: { marginBottom: '8px' } }, 'Progreso por historia'),
        h('div.widget-list', books.slice(0, 4).map(b => {
          const words = wordsOf(b);
          const target = b.atelier.manuscriptTarget || 0; // sin plan: solo el número de palabras
          return h('div', { style: { cursor: 'pointer' }, onclick: () => App.go({ name: 'atelier', bookId: b.id }) },
            h('div.row.between.small', { style: { marginBottom: '5px' } }, h('b', b.title), h('span.muted.ui', target ? `${U.fmtNum(words)} / ${U.fmtNum(target)}` : `${U.fmtNum(words)} palabras`)),
            target ? bar(words, target) : null);
        }))) : null);
  }

  function goalsWidget() {
    const upcoming = Store.data.goals.filter(g => !g.done).sort((a, b) => (a.due || '').localeCompare(b.due || '')).slice(0, 5);
    return h('div.panel.pad',
      h('div.row.between', { style: { marginBottom: '12px' } }, h('span.lbl', 'Objetivos clave'), h('button.link-btn', { onclick: () => App.go({ name: 'profile' }) }, 'Ver todos', icon('chevron-right'))),
      upcoming.length ? h('div.widget-list', upcoming.map(g => h('div.row.home-goal', { style: { gap: '10px' } }, h('span.goal-ic', { style: { color: g.color || '#d4b106' } }, icon(g.icon || 'star')),
        h('div.grow', h('div', { style: { fontWeight: 700 } }, g.title), g.due && h('div.small.muted.ui', U.fmtDateTime(g.due))),
        // Palomita: la misión se cumple, sale de esta lista y en el perfil aparece tachada
        h('button.goal-btn.ok.home-goal-ok', { title: 'Marcar como cumplida', onclick: e => {
          e.stopPropagation();
          g.done = true; g.completedAt = new Date().toISOString();
          Store.commit(); UI.sound('success'); UI.toast('¡Misión cumplida!');
          const row = e.currentTarget.closest('.home-goal'); row.classList.add('leaving');
          setTimeout(() => App.refresh(), 260);
        } }, icon('check')))))
        : h('p.muted.small.italic', 'No tienes misiones pendientes. Declara una en tu perfil.'));
  }

  function render(view) {
    const d = Store.data;
    const s = d.settings;
    const books = d.books;
    const W = s.homeWidgets;
    const name = (d.profile.name || 'escritor').split(' ')[0];

    const viewBtn = h('button.icon-btn' + (s.shelfView === 'shelf' ? '.on' : ''), { title: s.shelfView === 'shelf' ? 'Personalizar estantería' : 'Ver estantería' }, icon('library-big'));
    viewBtn.onclick = () => { if (s.shelfView !== 'shelf') { s.shelfView = 'shelf'; Store.commit(); App.refresh(); } else customizePanel(viewBtn); };
    const decorBtn = h("button.btn.sm.decor-btn", { title: "Añadir macetas, separadores y otros adornos a la estantería" }, icon("flower-2"), "Decorar");
    decorBtn.onclick = () => customizePanel(decorBtn);
    const gridBtn = h('button.icon-btn' + (s.shelfView === 'grid' ? '.on' : ''), { title: 'Ver portadas', onclick: () => { s.shelfView = 'grid'; Store.commit(); App.refresh(); } }, icon('layout-grid'));

    const persBtn = h('button.btn.sm', { style: { boxShadow: 'var(--shadow)' } }, icon('pencil'), 'Personalizar');
    persBtn.onclick = () => UI.menu(persBtn, [
      { label: 'Corcho de notas', sel: W.cork, onclick: () => { W.cork = !W.cork; Store.commit(); App.refresh(); } },
      { label: 'Grafo de menciones', sel: W.graph, onclick: () => { W.graph = !W.graph; Store.commit(); App.refresh(); } },
      { label: 'Progreso de escritura', sel: W.progress, onclick: () => { W.progress = !W.progress; Store.commit(); App.refresh(); } },
      { label: 'Objetivos clave', sel: W.goals, onclick: () => { W.goals = !W.goals; Store.commit(); App.refresh(); } }
    ], { align: 'right', title: 'Widgets' });

    const cork = Board.create(d.homeBoard, { height: 300, bare: true, onChange: () => Store.commit(), hint: 'Haz doble clic en el tablero' });

    view.appendChild(h('div.page',
      h('div.welcome',
        h('div', h('h1', '¡Bienvenido ', h('em', name), '!'),
          h('div.tip', { style: { cursor: 'pointer' }, title: 'Otro consejo', onclick: e => { tipIdx = (tipIdx + 1) % TIPS.length; e.currentTarget.lastChild.textContent = TIPS[tipIdx]; } }, icon('feather'), h('span', TIPS[tipIdx]))),
        h('div.ph-actions', h('button.btn.sm.medal-btn', { title: 'Ver mis logros y todos los que puedes ganar', onclick: () => Medals.gallery() }, icon('trophy'), 'Mis logros'), s.shelfView === 'shelf' && decorBtn, viewBtn, gridBtn, h('button.help-dot', { onclick: () => App.showHelp('home') }, '?'))),
      s.shelfView === 'grid' ? coverGrid(books) : shelf(books),
      !books.length && h('p.muted.italic', { style: { textAlign: 'center', margin: '-10px 0 30px' } }, 'Tu estantería está vacía. Pulsa + para forjar tu primer mundo.'),
      h('div.widget-head', persBtn),
      h('div.home-widgets',
        W.cork && h('div.cork-board', h('div.cork-tools', h('button.btn.sm.cork-organize', { title: 'Ver todas las notas a la vez', onclick: () => cork.fit() }, icon('scan'), 'Encajar'), h('button.btn.sm.cork-organize', { title: 'Organizar las notas en cuadrícula', onclick: () => cork.organize() }, icon('layout-grid'), 'Organizar')), cork),
        W.graph && mentionGraph(),
        W.progress && progressWidget(books),
        W.goals && goalsWidget())
    ));
  }

  return { render, spine, SPINE_STYLES };
})();
