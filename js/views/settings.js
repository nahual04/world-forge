/* AJUSTES */
'use strict';
(window.Views ||= {}).settings = (() => {
  const { h, icon } = U;
  let section = 'basic';

  // Colores que de verdad usa cada tema: fondo, paneles, acento, barra lateral y texto
  const THEMES = [
    ['parchment', 'Pergamino Clásico', { bg: '#fbf9f6', panel: '#ece8e3', accent: '#a0472f', rail: '#a0472f', ink: '#2a2420' }],
    ['forest', 'Bosque Místico', { bg: '#f6f7f2', panel: '#e7eae2', accent: '#5d7a5f', rail: '#5d7a5f', ink: '#2a2420' }],
    ['ink', 'Libro y Tinta', { bg: '#f8f6f2', panel: '#ebe8e3', accent: '#57524d', rail: '#3f3b37', ink: '#2a2420' }],
    ['autumn', 'Estudio Otoñal', { bg: '#f8f4ef', panel: '#ece5dc', accent: '#8d6a4c', rail: '#8d6a4c', ink: '#2a2420' }],
    ['academia', 'Academia Oscura', { bg: '#f3efe9', panel: '#e5dfd6', accent: '#5a4a3c', rail: '#3e342c', ink: '#241d17' }],
    ['mist', 'Niebla y Tinta', { bg: '#f5f5f4', panel: '#e8e8e6', accent: '#55595f', rail: '#4a4e54', ink: '#2a2420' }],
    ['naval', 'Narrativa Naval', { bg: '#f4f6f9', panel: '#e5e9ee', accent: '#3f5b7a', rail: '#3f5b7a', ink: '#1f2a36' }],
    ['royal', 'Púrpura Real', { bg: '#f8f6fb', panel: '#ebe7f1', accent: '#6e5190', rail: '#6e5190', ink: '#2b2140' }],
    ['petal', 'Rosa Pétalo', { bg: '#fcf7f7', panel: '#f1e7e8', accent: '#b4576f', rail: '#b4576f', ink: '#40252d' }]
  ];
  const usedColors = c => [...new Set([c.bg, c.panel, c.accent, c.rail || c.accent, c.ink].map(x => String(x || '').toLowerCase()).filter(Boolean))];
  const COLOR_KEYS = [['bg', 'Fondo'], ['panel', 'Paneles'], ['accent', 'Acento'], ['rail', 'Barra lateral'], ['ink', 'Texto']];
  const FONTS = [['standard', 'Escriba Estándar', 'Playfair + Montserrat'], ['legend', 'Héroe Legendario', 'Cinzel + Libre Baskerville'], ['epic', 'Viaje Épico', 'Alegreya + Cormorant'], ['modern', 'Bardo Moderno', 'Montserrat + Lato'], ['oracle', 'Oráculo Místico', 'Cinzel + Cormorant']];
  const errMsg = e => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const head = (title, sub) => h('div.sh', h('div', h('h1', title), sub && h('div.sub', sub)), h('button.help-dot', { onclick: () => App.showHelp('settings') }, '?'));
  const group = (label, ...rows) => h('div.sgroup', label && h('span.lbl', label), h('div.panel.panel-rows', rows));
  const disableToggle = (tg, off) => { const i = tg.querySelector('input'); if (i) i.disabled = !!off; tg.classList.toggle('is-disabled', !!off); return tg; };

  /* ---------- Básicos ---------- */
  function basic(box) {
    const s = Store.data.settings;
    const pct = (v) => h('span.pct', v + '%');
    const volPct = pct(s.volume ?? 80), sfxPct = pct(s.sfxVolume ?? 30);
    // Carpeta de datos: ruta actual, abrir y cambiar
    const pathEl = h('div.data-path', { title: 'Ruta de la carpeta de datos' }, icon('folder'), h('span', 'Cargando…'));
    const resetEl = h('button.link-btn.hidden', { onclick: () => changeDataDir(true) }, 'Volver a la carpeta predeterminada');
    window.native.dataDir?.().then(x => { pathEl.querySelector('span').textContent = x.dir; pathEl.title = x.dir; resetEl.classList.toggle('hidden', x.isDefault); }).catch(() => {});
    box.append(head('Ajustes Básicos'),
      group('Sonido',
        UI.prow({ icon: 'volume-2', title: 'Volumen', right: h('div.row', UI.range({ min: 0, max: 100, value: s.volume ?? 80, style: { width: '150px' }, oninput: v => { s.volume = v; volPct.textContent = v + '%'; }, onchange: () => { Store.commit(); UI.sound('click'); } }), volPct) }),
        UI.prow({ icon: 'audio-lines', title: 'Efectos de Sonido', right: UI.toggle(s.sound, v => { s.sound = v; Store.commit(); if (v) UI.sound('success'); }) }),
        UI.prow({ icon: 'volume-1', title: 'Volumen de Efectos de Sonido', right: h('div.row', UI.range({ min: 0, max: 100, value: s.sfxVolume ?? 30, style: { width: '150px' }, oninput: v => { s.sfxVolume = v; sfxPct.textContent = v + '%'; }, onchange: () => { Store.commit(); UI.sound('click'); } }), sfxPct) })),
      group('Apariencia',
        UI.prow({ icon: 'moon', title: 'Modo Oscuro', right: UI.toggle(s.dark, v => { s.dark = v; Store.commit(); App.applyTheme(); }) })),
      group('Interfaz',
        UI.prow({ icon: 'panel-left', title: 'Ocultar barra lateral', right: UI.toggle(s.hideRail, v => { s.hideRail = v; Store.commit(); App.applyTheme(); }) }),
        UI.prow({ icon: 'panel-bottom', title: 'Ocultar navegación', right: UI.toggle(s.hideDock, v => { s.hideDock = v; Store.commit(); App.applyTheme(); }) }),
        UI.prow({ icon: 'languages', title: 'Idioma de la Interfaz', right: h('div.lang-pill', h('span.flag-mx', { title: 'México', 'aria-label': 'Bandera de México' }), 'Español', icon('chevron-down')) })),
      // En iPad (versión web) no hay bandeja, inicio con el sistema ni carpeta de datos: todo vive en la app
      window.native.web ? '' : group('Sistema',
        UI.prow({ icon: 'bell-ring', title: 'Mantener en la bandeja al cerrar', desc: 'La app sigue activa en segundo plano para avisarte de tus objetivos.', right: UI.toggle(s.trayOnClose, v => { s.trayOnClose = v; Store.commit(); window.native.setTray(v); }) }),
        UI.prow({ icon: 'power', title: 'Iniciar con Windows', desc: 'Abre World Forge al iniciar sesión.', right: UI.toggle(s.openAtLogin, v => { s.openAtLogin = v; Store.commit(); window.native.setLogin(v); }) }),
        UI.prow({ icon: 'folder-open', title: 'Carpeta de datos', desc: h('div', 'Todo se guarda en tu equipo, sin conexión.', pathEl, resetEl),
          right: h('div.row', { style: { gap: '8px' } }, h('button.btn.sm', { onclick: () => window.native.openDataDir() }, 'Abrir'), h('button.btn.sm', { onclick: () => changeDataDir(false) }, icon('folder-input'), 'Cambiar carpeta')) })));
  }
  /** Cambiar la carpeta de datos. Si ya hay proyectos, antes se avisa de que conviene exportar una copia. */
  async function changeDataDir(reset) {
    const d = Store.data;
    if (d.books.length) {
      const choice = await new Promise(resolve => {
        let done = false;
        const fin = v => { if (done) return; done = true; m.close(); resolve(v); };
        const m = UI.modal({
          title: 'Antes de cambiar de carpeta', cls: 'centered dir-modal',
          body: h('div.stack', { style: { gap: '10px', textAlign: 'center' } },
            h('p', `Ya tienes ${d.books.length === 1 ? 'un proyecto guardado' : d.books.length + ' proyectos guardados'}. Antes de cambiar la carpeta necesitas hacer una migración de datos: exporta una copia de seguridad de tus proyectos desde «Migración de Datos» para poder cargarla en la nueva ubicación si la necesitas.`),
            h('p.small.muted.italic', 'La nueva carpeta empezará vacía (o con los datos que ya contenga) y World Forge se reiniciará. Tus datos actuales no se borran: se quedan en la carpeta anterior.')),
          footer: [
            h('button.btn', { onclick: () => fin('cancel') }, 'Cancelar'),
            h('button.btn', { onclick: () => fin('migrate') }, icon('database'), 'Ir a Migración de Datos'),
            h('button.btn.primary', { onclick: () => fin('go') }, reset ? 'Volver a la predeterminada' : 'Elegir nueva carpeta')
          ],
          onClose: () => fin('cancel')
        });
        U.refreshIcons(m.box);
      });
      if (choice === 'migrate') { App.go({ name: 'settings', tab: 'migration' }); return; }
      if (choice !== 'go') return;
    }
    try {
      const dir = await window.native.changeDataDir(reset);
      if (dir) UI.toast('Reiniciando World Forge con la carpeta ' + dir, 'ok', 4000);
    } catch (e) { UI.toast(errMsg(e), 'err'); }
  }

  /** Selector de hora propio (horas y minutos en columnas): el nativo se cerraba solo. */
  function timePick(value, onchange) {
    const pad = n => String(n).padStart(2, '0');
    let [hh, mm] = String(value || '00:00').split(':');
    // Se puede escribir la hora con el teclado (21:30, 2130, 9:5…) o elegirla en el desplegable del reloj
    const inp = h('input.tp-text', { value: `${hh}:${mm}`, maxlength: 5, spellcheck: false, inputmode: 'numeric', 'aria-label': 'Hora',
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } if (e.key === 'Escape') { inp.value = `${hh}:${mm}`; inp.blur(); } },
      onchange: () => commit(inp.value), onblur: () => commit(inp.value) });
    const commit = raw => {
      const v = String(raw).trim().replace(/[.,h ]/g, ':');
      const m = /^(\d{1,2}):(\d{1,2})$/.exec(v) || /^(\d{1,2})(\d{2})$/.exec(v) || /^(\d{1,2})$/.exec(v);
      const H = m ? +m[1] : NaN, M = m ? +(m[2] || 0) : NaN;
      if (!(H >= 0 && H < 24 && M >= 0 && M < 60)) { inp.value = `${hh}:${mm}`; return; }
      const nh = pad(H), nm = pad(M);
      inp.value = `${nh}:${nm}`;
      if (nh !== hh || nm !== mm) { hh = nh; mm = nm; onchange(`${hh}:${mm}`); }
    };
    const clock = h('button.tp-clock', { type: 'button', title: 'Elegir hora' }, icon('clock'));
    const box = h('div.time-in.time-pick', inp, clock);
    Object.defineProperty(box, 'disabled', { get: () => inp.disabled, set: v => { inp.disabled = clock.disabled = !!v; box.classList.toggle('is-disabled', !!v); } });
    clock.onclick = () => {
      if (box.disabled) return;
      const col = (vals, cur, on) => h('div.tp-col', vals.map(v => h('button.tp-opt' + (v === cur ? '.on' : ''), { onclick: () => on(v) }, v)));
      const mins = [...new Set([...Array.from({ length: 12 }, (_, i) => pad(i * 5)), mm])].sort();
      const draw = () => {
        wrap.innerHTML = '';
        wrap.append(col(Array.from({ length: 24 }, (_, i) => pad(i)), hh, v => { hh = v; apply(); draw(); }),
          col(mins, mm, v => { mm = v; apply(); UI.closePopover(); }));
        wrap.querySelectorAll('.tp-opt.on').forEach(x => x.scrollIntoView({ block: 'center' }));
      };
      const apply = () => { inp.value = `${hh}:${mm}`; onchange(`${hh}:${mm}`); };
      const wrap = h('div.tp-wrap');
      const p = UI.popover(box, wrap, { width: 150 });
      p.el.classList.add('tp-pop');
      draw();
    };
    return box;
  }

  /* ---------- Notificaciones ---------- */
  function notifications(box, rerender) {
    const N = Store.data.settings.notifications;
    const st = Store.streaks(Store.progressLog());
    const lastDoc = Store.data.books.flatMap(b => (b.atelier?.docs || []).filter(x => x.type === 'doc' && !x.trashed)).sort((a, z) => (z.updatedAt || '').localeCompare(a.updatedAt || ''))[0]?.title || '';
    // Con las notificaciones apagadas, todos los avisos quedan deshabilitados (activos o no)
    const t = (key, ic, title, desc) => UI.prow({ icon: ic, title, desc, cls: N.enabled ? '' : 'disabled', right: disableToggle(UI.toggle(N[key], v => { N[key] = v; Store.commit(); }), !N.enabled) });
    const Q = () => ({ on: false, from: '22:30', to: '08:30', ...(N.quiet || {}) });
    const fromP = timePick(Q().from, v => { N.quiet = { ...Q(), from: v }; Store.commit(); });
    const toP = timePick(Q().to, v => { N.quiet = { ...Q(), to: v }; Store.commit(); });
    const setQuiet = on => { for (const b of [fromP, toP]) { b.disabled = !on || !N.enabled; } };
    const qToggle = disableToggle(UI.toggle(!!Q().on, v => { N.quiet = { ...Q(), on: v }; Store.commit(); setQuiet(v); }), !N.enabled);
    setQuiet(Q().on);
    box.append(head('Notificaciones', 'Recordatorios amables que se adaptan a tu ritmo.'),
      group('Estado', UI.prow({ icon: 'bell', title: 'Notificaciones', desc: N.enabled ? 'Activadas' : 'Desactivadas', right: UI.toggle(N.enabled, v => {
        N.enabled = v; Store.commit();
        if (v) { try { Notification.requestPermission(); } catch {} }
        rerender();
      }) })),
      group('Qué te avisamos',
        t('streak', 'flame', 'Racha de escritura', 'Un aviso por la noche si hoy aún no has escrito y tienes una racha en marcha.'),
        t('comeback', 'rotate-ccw', 'Volver a escribir', 'Avisos a los 2, 5 y 12 días sin actividad. Después, nada más.'),
        t('weekly', 'calendar', 'Resumen semanal', 'El lunes por la mañana: tus días activos y tus palabras de la semana.'),
        t('goals', 'target', 'Objetivos clave', 'Cuando llega la fecha de una misión de tu perfil.'),
        t('important', 'shield-alert', 'Avisos importantes', 'Problemas de sincronización o de copias de seguridad.')),
      group('Cuándo',
        UI.prow({ icon: 'moon', title: 'Horas de silencio', desc: 'Nunca se envía nada en esta franja.', cls: N.enabled ? '' : 'disabled',
          right: h('div.row.quiet', { style: { gap: '8px' } }, qToggle, fromP, h('span.muted', '–'), toP) })),
      h('div.sgroup', h('span.lbl', 'Vista previa'), h('div.panel.pad.notif-prev',
        h('div.np-card',
          h('div.np-ic', h('i.rail-logo-img')),
          h('div.grow',
            h('div.row.between', h('b', `¡Van ${Math.max(1, st.current)} ${Math.max(1, st.current) === 1 ? 'día' : 'días'} seguidos!`), h('span.np-time', 'ahora')),
            h('div.np-body', `Escribe un ratito hoy y suma el día ${Math.max(1, st.current) + 1}.${lastDoc ? ` «${lastDoc}» sigue donde lo dejaste.` : ''}`))),
        h('div.row.between', { style: { marginTop: '14px' } },
          h('span.small.muted.italic', N.enabled ? (typeof Notification !== 'undefined' && Notification.permission === 'denied' ? 'Windows tiene bloqueadas las notificaciones de World Forge.' : 'Las notificaciones están activadas.') : 'Las notificaciones están desactivadas.'),
          h('button.btn.sm', { onclick: () => App.notify(`¡Van ${Math.max(1, st.current)} días seguidos!`, 'Así te avisaremos. Escribe un ratito hoy y suma un día más a tu racha.', { name: 'home' }, true) }, icon('send'), 'Enviar prueba')))),
      h('p.small.muted.italic', 'Para recibir avisos con la app cerrada, activa "Mantener en la bandeja al cerrar" en Ajustes básicos.'));
  }

  /* ---------- Personalización ---------- */
  const packFam = (p, k) => `'wf-${p.id}-${k}', Georgia, serif`;
  function personalization(box, rerender) {
    const s = Store.data.settings;
    s.customThemes ||= []; s.fontPacks ||= [];
    const set = (k, v) => { s[k] = v; Store.commit(); App.applyTheme(); rerender(); };
    const tile = (key, name, cols, acts) => h('div.theme-tile' + (s.theme === key ? '.sel' : '') + (acts ? '.mine' : ''), { onclick: e => { if (!e.target.closest('.tt-act')) set('theme', key); } },
      h('div.sw', usedColors(cols).map(c => h('i', { style: { background: c } }))), h('span', name), acts);
    const delTheme = async t => {
      if (!(await UI.confirm(`Se eliminará el tema “${t.name || 'Mi tema'}”.`, { title: '¿Eliminar tema?' }))) return;
      s.customThemes = s.customThemes.filter(x => x !== t);
      if (s.theme === 'custom:' + t.id) s.theme = 'parchment';
      Store.commit(); App.applyTheme(); UI.sound('delete'); rerender();
    };
    const fontRow = (key, name, desc, fam, extra) => h('div.font-row' + ((s.font || 'standard') === key ? '.sel' : ''), { onclick: e => { if (!e.target.closest('button')) set('font', key); } },
      h('div.grow', h('b', { style: { fontFamily: fam } }, name), h('small', desc)), (s.font || 'standard') === key && h('span', { style: { color: 'var(--accent)' } }, icon('check')), extra);
    for (const p of s.fontPacks) App.loadFontPack(p);
    box.append(head('Personalización', 'Elige el aspecto y las tipografías de tu estudio.'),
      h('div.sgroup', h('span.lbl', 'Tema visual'), h('div.panel', h('div.theme-grid',
        THEMES.map(([k, name, cols]) => tile(k, name, cols)),
        s.customThemes.map(t => tile('custom:' + t.id, t.name || 'Mi tema', t, h('div.tt-acts',
          h('button.tt-act', { title: 'Editar tema', onclick: () => themeEditor(t, rerender) }, icon('pencil')),
          h('button.tt-act.del', { title: 'Eliminar tema', onclick: () => delTheme(t) }, icon('trash-2'))))),
        h('div.theme-tile.add', { onclick: () => themeEditor(null, rerender) }, h('div.sw.add-sw', h('span.round-add', icon('plus'))), h('span', 'Nuevo tema'))))),
      h('div.sgroup', h('span.lbl', 'Packs de tipografía'), h('div.panel.panel-rows',
        FONTS.map(([k, name, desc]) => fontRow(k, name, desc, fontFamily(k))),
        s.fontPacks.map(p => fontRow('custom:' + p.id, p.name, `${p.title.name} + ${p.body.name}`, packFam(p, 't'),
          h('button.icon-btn.fr-del', { title: 'Eliminar pack', onclick: async () => {
            if (!(await UI.confirm(`Se eliminará el pack “${p.name}”.`, { title: '¿Eliminar pack?' }))) return;
            s.fontPacks = s.fontPacks.filter(x => x !== p);
            if (s.font === 'custom:' + p.id) s.font = 'standard';
            Store.commit(); App.applyTheme(); UI.sound('delete'); rerender();
          } }, icon('trash-2')))),
        h('div.font-row.add', { onclick: () => fontPackEditor(rerender) }, h('span.round-add', icon('plus')), h('b', 'Añadir pack')))));
  }
  const fontFamily = k => ({ standard: 'Playfair Display', legend: 'Cinzel', epic: 'Alegreya', modern: 'Montserrat', oracle: 'Cinzel' })[k];

  /** Crear o editar un tema propio: nombre, sus cinco colores (con el selector del Moodboard) y vista previa en vivo. */
  function themeEditor(t, rerender) {
    const s = Store.data.settings;
    const base = THEMES.find(x => x[0] === s.theme)?.[2] || s.customThemes.find(x => 'custom:' + x.id === s.theme) || THEMES[0][2];
    const c = t ? { ...t } : { id: U.uid(), name: '', bg: base.bg, panel: base.panel, accent: base.accent, rail: base.rail || base.accent, ink: base.ink };
    const nameIn = h('input', { value: c.name || '', placeholder: 'Mi tema', maxlength: 40, oninput: e => { c.name = e.target.value; prevName.textContent = e.target.value.trim() || 'Mi tema'; } });
    const prevName = h('span.tp-name', c.name || 'Mi tema');
    const prev = h('div.tp-prev',
      h('div.tp-rail', h('i.tp-logo'), h('i'), h('i'), h('i')),
      h('div.tp-main',
        h('div.tp-top', h('div', h('div.tp-title', 'Crónicas de Aldra'), h('div.tp-sub', 'Capítulo 3 · 1.240 palabras')), h('span.tp-btn', 'Guardar')),
        h('div.tp-card', h('div.tp-card-h', h('span.tp-av'), h('div.grow', h('b', 'Eldric Thorne'), h('small', 'Guerrero · Redmere'))), h('i.tp-line'), h('i.tp-line.s'), h('div.tp-chips', h('span.tp-chip', '#Guerrero'), h('span.tp-chip', '#Explorador'))),
        h('div.tp-foot', prevName)));
    const sws = {};
    const paint = () => {
      for (const [k] of COLOR_KEYS) prev.style.setProperty('--p-' + k, c[k]);
      for (const [k] of COLOR_KEYS) { sws[k].querySelector('.tp-sw-c').style.background = c[k]; sws[k].querySelector('small').textContent = c[k].toUpperCase(); }
    };
    const swatches = h('div.tp-sws', COLOR_KEYS.map(([k, label]) => {
      const b = h('button.tp-sw', { type: 'button', title: 'Elegir color' }, h('span.tp-sw-c'), h('div', h('b', label), h('small')));
      b.onclick = () => Views.moodboard.colorPicker(c[k], v => { c[k] = v.toLowerCase(); paint(); }, v => { c[k] = v.toLowerCase(); paint(); }, b);
      sws[k] = b; return b;
    }));
    paint();
    const m = UI.modal({
      title: t ? 'Editar tema' : 'Nuevo tema', cls: 'theme-modal',
      body: h('div.tp-grid',
        h('div.stack', { style: { gap: '14px' } },
          h('label.field', h('span', 'Nombre del tema'), nameIn),
          h('div.field', h('span.lbl', 'Colores'), swatches)),
        h('div.field', h('span.lbl', 'Vista previa'), prev)),
      footer: [h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: () => {
          c.name = (c.name || '').trim() || 'Mi tema';
          if (t) Object.assign(t, c); else s.customThemes.push(c);
          s.theme = 'custom:' + c.id; Store.commit(); App.applyTheme(); m.close(); rerender();
        } }, 'Guardar')]
    });
    U.refreshIcons(m.box);
    setTimeout(() => nameIn.focus(), 50);
  }

  /** Nuevo pack de tipografía: una fuente para títulos y otra para el cuerpo, con vista previa. */
  function fontPackEditor(rerender) {
    const s = Store.data.settings;
    const tmp = U.uid();
    const st = { title: null, body: null };
    const nameIn = h('input', { placeholder: 'Mi pack', maxlength: 40 });
    const pvH = h('h2.fp-h', 'El despertar de Aldra');
    const pvP = h('p.fp-p', 'La niebla se levantó sobre el puerto de Redmere cuando Eldric volvió a desplegar el viejo mapa. Nadie recordaba ya el nombre de la última ciudad que lo había visto entero.');
    const saveBtn = h('button.btn.primary', { disabled: true }, 'Guardar');
    const upd = () => {
      pvH.style.fontFamily = st.title ? `'${st.title.fam}', Georgia, serif` : '';
      pvP.style.fontFamily = st.body ? `'${st.body.fam}', Georgia, serif` : '';
      saveBtn.disabled = !(st.title && st.body);
    };
    const slot = (k, label, sample) => {
      const file = h('small', 'Sin archivo · TTF, OTF, WOFF o WOFF2');
      const aa = h('span.fp-aa', sample);
      const btn = h('button.fp-slot', { type: 'button', onclick: async () => {
        const [f] = await U.pickFiles({ accept: '.ttf,.otf,.woff,.woff2' });
        if (!f) return;
        const buf = await f.arrayBuffer();
        const fam = `wf-tmp-${tmp}-${k}-${Date.now().toString(36)}`;
        try { const ff = new FontFace(fam, buf.slice(0)); await ff.load(); document.fonts.add(ff); }
        catch { UI.toast('No se pudo leer esa tipografía', 'err'); return; }
        st[k] = { name: f.name.replace(/\.[^.]+$/, ''), ext: (f.name.split('.').pop() || 'ttf').toLowerCase(), buf, fam };
        file.textContent = st[k].name; aa.style.fontFamily = `'${fam}', serif`; btn.classList.add('on'); upd();
      } }, aa, h('div.grow', h('b', label), file), h('span.fp-up', icon('upload'), st[k] ? 'Cambiar' : 'Cargar'));
      return btn;
    };
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      try {
        const id = U.uid();
        const save = async x => ({ name: x.name, src: await window.native.saveMedia(x.buf, x.ext) });
        const p = { id, name: nameIn.value.trim() || `${st.title.name} + ${st.body.name}`, title: await save(st.title), body: await save(st.body) };
        (s.fontPacks ||= []).push(p);
        s.font = 'custom:' + id;
        Store.commit(); await App.loadFontPack(p); App.applyTheme(); UI.sound('success'); m.close(); rerender();
      } catch (e) { UI.toast(errMsg(e), 'err'); saveBtn.disabled = false; }
    };
    const m = UI.modal({
      title: 'Añadir pack de tipografía', cls: 'font-modal',
      body: h('div.stack', { style: { gap: '14px' } },
        h('label.field', h('span', 'Nombre del pack'), nameIn),
        slot('title', 'Tipografía para títulos', 'Aa'),
        slot('body', 'Tipografía para el cuerpo del documento', 'Aa'),
        h('div.field', h('span.lbl', 'Vista previa'), h('div.fp-prev', pvH, pvP))),
      footer: [h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'), saveBtn]
    });
    U.refreshIcons(m.box);
  }

  /* ---------- Recursos de plantilla (plantillas, selectores y etiquetas) ---------- */
  /**
   * Editar una plantilla predeterminada a pantalla completa, con el mismo diseño que la ficha de personaje o de la wiki.
   * Solo se pueden cambiar los títulos de las secciones y de los campos.
   */
  function templateFull(t, onDone) {
    const wiki = t.kind === 'wiki';
    const b = Store.newBook('', 0); // libro temporal: la plantilla no pertenece a ningún proyecto
    const blocks = !wiki || t.v2 ? t.sections : [
      ...(t.fields?.length ? [{ id: U.uid(), type: 'attrs', title: 'Atributos', items: t.fields.map(f => Store.attr(f.label)) }] : []),
      ...(t.sections || []).map(x => ({ id: U.uid(), type: 'text', title: x.title, content: '' }))];
    const cat = wiki ? b.wikiCategories.find(x => x.key === t.categoryKey) : null;
    const pseudo = { id: 'tpl-' + t.id, name: t.name, categoryId: cat?.id, image: null, sections: Store.cloneSections(blocks), tags: [], alias: [], relations: [], pages: [] };
    const holder = h('div.at-fiche-in');
    const m = UI.modal({ head: false, cls: 'at-fiche tpl-full', body: holder, closable: false });
    let obs = null;
    Views.characters.sheet(holder, b, pseudo, { name: wiki ? 'wiki' : 'characters', bookId: b.id, cat: cat?.id }, { tpl: t, wiki, onClose: () => { obs?.disconnect(); m.close(); onDone && onDone(); } });
    holder.classList.add('titles-only');
    // Todo queda de solo lectura salvo los títulos de las secciones y de los campos
    const lock = () => holder.querySelectorAll('input, textarea, [contenteditable="true"]').forEach(el => {
      if (el.matches('.sblock-head input, .attr .ah input, .opt-editor input')) return;
      if (el.isContentEditable) el.contentEditable = 'false'; else el.readOnly = true;
      el.tabIndex = -1;
    });
    lock();
    obs = new MutationObserver(lock); obs.observe(holder, { childList: true, subtree: true });
    U.refreshIcons(holder);
  }

  function templateEditor(t, onDone) {
    const isNew = !t;
    const d = t ? JSON.parse(JSON.stringify(t)) : { id: U.uid(), name: '', kind: 'wiki', categoryKey: '', icon: 'file', description: '', fields: [], sections: [] };
    const body = h('div.stack');
    const TYPES = { attrs: 'Atributos', text: 'Texto', quote: 'Cita', image: 'Imagen', gallery: 'Galería', table: 'Tabla', stats: 'Estadísticas' };
    const render = () => {
      body.innerHTML = '';
      const kind = h('select', { disabled: !isNew, onchange: e => { d.kind = e.target.value; d.fields = []; d.sections = []; render(); } }, h('option', { value: 'wiki' }, 'Wiki'), h('option', { value: 'character' }, 'Personaje'));
      kind.value = d.kind;
      const cat = h('select', { onchange: e => d.categoryKey = e.target.value }, h('option', { value: '' }, 'Cualquier categoría'), Store.WIKI_CATEGORIES.map(c => h('option', { value: c.key }, c.name)));
      cat.value = d.categoryKey || '';
      const iconBtn = h('button.tool-btn', { title: 'Icono' }, icon(d.icon || 'file'));
      iconBtn.onclick = () => UI.popover(iconBtn, UI.iconPicker(d.icon, ic => { d.icon = ic || 'file'; UI.closePopover(); render(); }, { none: false }));
      const list = (arr, label, key, factory) => h('div',
        h('div.row.between', { style: { marginBottom: '8px' } }, h('span.lbl', label), h('button.btn.sm', { onclick: () => { arr.push(factory()); render(); } }, icon('plus'), 'Añadir')),
        arr.length ? h('div.stack', { style: { gap: '6px' } }, arr.map((it, i) => h('div.row',
          d.kind === 'character' && key === 'title' && h('span.chip', TYPES[it.type] || 'Texto'),
          h('input.grow', { value: it[key], oninput: e => it[key] = e.target.value }),
          d.kind === 'character' && it.type === 'attrs' && h('input.grow', { value: it.items.map(x => x.label + (x.kind === 'tags' ? '*' : '')).join(', '), title: 'Atributos separados por comas (* = lista de etiquetas)', oninput: e => {
            it.items = e.target.value.split(',').map(x => x.trim()).filter(Boolean).map(x => Store.attr(x.replace(/\*$/, ''), x.endsWith('*') ? 'tags' : 'text'));
          } }),
          h('button.icon-btn', { disabled: i === 0, onclick: () => { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); render(); } }, icon('arrow-up')),
          h('button.icon-btn', { onclick: () => { arr.splice(i, 1); render(); } }, icon('trash-2'))))) : h('p.small.muted.italic', 'Ninguno'));
      body.append(
        h('div.field-row', h('label.field', h('span', 'Nombre'), h('input', { value: d.name, oninput: e => d.name = e.target.value })), h('label.field', h('span', 'Tipo'), kind)),
        h('div.field-row', d.kind === 'wiki' ? h('label.field', h('span', 'Categoría sugerida'), cat) : h('div'), h('div.field', h('span.lbl', 'Icono'), iconBtn)),
        h('label.field', h('span', 'Descripción'), h('input', { value: d.description || '', oninput: e => d.description = e.target.value })),
        d.kind === 'wiki' && list(d.fields, 'Campos (datos clave)', 'label', () => ({ id: U.uid(), label: 'Campo', value: '' })),
        d.kind === 'wiki'
          ? list(d.sections, 'Secciones', 'title', () => Store.sec('Sección'))
          : h('div', list(d.sections, 'Secciones', 'title', () => Store.textSec('Sección')),
            h('div.row.wrap', { style: { gap: '6px', marginTop: '8px' } }, Object.entries(TYPES).map(([k, l]) => h('button.chip.pill.clickable', { onclick: () => {
              const s = { id: U.uid(), type: k, title: l };
              if (k === 'attrs') s.items = [Store.attr('Atributo')]; if (k === 'stats') s.items = [{ id: U.uid(), label: 'Fuerza', value: 50 }];
              if (k === 'text' || k === 'quote') s.content = ''; if (k === 'table') { s.cols = ['Cabecera 1', 'Cabecera 2']; s.rows = [['', '']]; } if (k === 'gallery') s.images = []; if (k === 'image') s.src = null;
              d.sections.push(s); render();
            } }, '+ ' + l)))));
      U.refreshIcons(body);
    };
    render();
    const m = UI.modal({
      title: isNew ? 'Nueva plantilla' : 'Editar plantilla', size: 'wide', body,
      footer: [h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.primary', { onclick: () => {
        d.name = d.name.trim() || 'Plantilla';
        if (isNew) Store.data.templates.push(d); else Object.assign(t, d);
        Store.commit(); UI.sound('success'); m.close(); onDone();
      } }, 'Guardar plantilla')]
    });
  }

  function manageTemplates() {
    const d = Store.data;
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      const rows = kind => d.templates.filter(t => t.kind === kind && t.builtin).map(t => UI.prow({ icon: t.icon || 'file', title: t.name,
        desc: (t.kind === 'wiki' ? (Store.WIKI_CATEGORIES.find(c => c.key === t.categoryKey)?.name || 'Cualquier categoría') + ' · ' + `${t.fields.length} campos · ` : '') + `${t.sections.length} secciones`,
        right: h('div.row', { style: { gap: '2px' } },
          h('button.icon-btn', { title: 'Editar', onclick: () => templateFull(t, draw) }, icon('pencil')),
          h('button.icon-btn', { title: 'Eliminar', onclick: async () => { if (!(await UI.confirm(`¿Eliminar la plantilla "${t.name}"? Lo que creaste con ella no cambia.`))) return; d.templates.splice(d.templates.indexOf(t), 1); Store.commit(); draw(); } }, icon('trash-2'))) }));
      body.append(
        h('div.row', { style: { justifyContent: 'flex-end', gap: '8px', marginBottom: '12px' } },
          h('button.btn.sm', { onclick: async () => { if (!(await UI.confirm('Se añadirán de nuevo las plantillas predeterminadas que falten.', { title: 'Restaurar plantillas', ok: 'Restaurar', danger: false }))) return; for (const t of Store.defaultTemplates()) if (!d.templates.some(x => x.name === t.name && x.kind === t.kind)) d.templates.push(t); Store.commit(); draw(); } }, icon('rotate-ccw'), 'Restaurar predeterminadas')),
        h('p.small.muted.italic', { style: { margin: '0 0 14px' } }, 'Aquí están las plantillas predeterminadas. Tus plantillas personales se crean y se editan desde Personajes o la Wiki.'),
        h('div.sgroup', h('span.lbl', 'Wiki'), h('div.panel.panel-rows', rows('wiki'))),
        h('div.sgroup', h('span.lbl', 'Personajes'), h('div.panel.panel-rows', rows('character'))));
      U.refreshIcons(body);
    };
    draw();
    UI.modal({ title: 'Plantillas predeterminadas', size: 'wide', body });
  }

  /** Selectores: listas de opciones reutilizables («Rol» y los creados en las plantillas). */
  function manageSelectors() {
    const d = Store.data;
    d.selectors ||= [];
    Views.wiki?.ensureTypeSelectors?.();
    const body = h('div.sel-mgr');
    const draw = () => {
      body.innerHTML = '';
      body.append(h('p.small.muted.italic', { style: { margin: '0 0 14px' } }, 'Cada selector es una lista de opciones. «Rol» aparece bajo el nombre de los personajes y cada «Tipo» en las entradas de su categoría de la wiki. Los campos selector de tus plantillas se añaden aquí al guardarlas. Las opciones no se repiten.'));
      for (const sel of d.selectors) {
        const name = h('input.sel-mgr-name', { value: sel.name, title: 'Nombre del selector',
          onchange: e => {
            const v = e.target.value.trim();
            if (!v || d.selectors.some(x => x !== sel && U.normalize(x.name) === U.normalize(v))) { UI.toast(v ? 'Ya hay un selector con ese nombre' : 'Ponle un nombre', 'err'); e.target.value = sel.name; return; }
            sel.name = v; Store.commit();
          } });
        body.appendChild(h('div.sel-mgr-card',
          h('div.sel-mgr-head', h('span.sel-mgr-ic', icon(sel.key === 'role' ? 'user-round' : sel.key?.startsWith('wikitype:') ? 'globe' : 'list')), name,
            h('span.sel-mgr-n', `${sel.options.length} ${sel.options.length === 1 ? 'opción' : 'opciones'}`),
            !sel.builtin && h('button.icon-btn', { title: 'Eliminar selector', onclick: async () => {
              if (!(await UI.confirm(`Se eliminará el selector «${sel.name}». Los valores ya elegidos en las fichas no cambian.`, { title: '¿Eliminar selector?' }))) return;
              d.selectors.splice(d.selectors.indexOf(sel), 1); Store.commit(); draw();
            } }, icon('trash-2'))),
          UI.chipInput(sel.options, () => { Store.commit(); draw(); }, '+ Añadir opción…')));
      }
      body.appendChild(h('button.btn.sel-mgr-add', { onclick: async () => {
        const v = (await UI.prompt('Nuevo selector', { label: 'Nombre del selector', ok: 'Crear' }) || '').trim();
        if (!v) return;
        if (Store.selector(v)) { UI.toast('Ya hay un selector con ese nombre', 'err'); return; }
        Store.registerSelector(v, []); Store.commit(); draw();
      } }, icon('plus'), 'Nuevo selector'));
      U.refreshIcons(body);
    };
    draw();
    UI.modal({ title: 'Gestionar selectores', size: 'wide', body });
  }

  /** Etiquetas (diseño): buscar, ordenar, crear, renombrar, recolorear, fusionar y eliminar. */
  function manageTags() {
    const d = Store.data;
    const usage = id => {
      const u = { c: 0, w: 0, e: 0 };
      for (const b of d.books) {
        u.c += b.characters.filter(c => (c.tags || []).includes(id)).length;
        u.w += b.wiki.filter(w => (w.tags || []).includes(id)).length;
        u.e += Store.allEvents(b).filter(({ ev }) => (ev.tags || []).includes(id)).length;
      }
      u.n = u.c + u.w + u.e;
      return u;
    };
    const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const st = { q: '', sort: 'az', editing: null };
    const SORTS = [['az', 'A → Z'], ['za', 'Z → A'], ['most', 'Más usadas'], ['least', 'Menos usadas']];
    const list = h('div.tg-list');
    const search = h('input', { placeholder: 'Buscar etiquetas…', oninput: e => { st.q = e.target.value; draw(); } });
    const sortBtn = h('button.tg-sort');
    const drawSort = () => { sortBtn.innerHTML = ''; sortBtn.append(h('span', SORTS.find(x => x[0] === st.sort)[1]), icon('chevron-down')); U.refreshIcons(sortBtn); };
    sortBtn.onclick = () => UI.menu(sortBtn, SORTS.map(([k, l]) => ({ label: l, sel: st.sort === k, onclick: () => { st.sort = k; drawSort(); draw(); } })), { plain: true, align: 'right' });
    drawSort();
    const newIn = h('input', { placeholder: 'Nueva etiqueta…', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); create(); } } });
    const create = () => {
      const name = newIn.value.trim().replace(/^#\s*/, '');
      if (!name) { newIn.focus(); return; }
      if (d.tags.some(t => U.normalize(t.name) === U.normalize(name))) { UI.toast('Esa etiqueta ya existe', 'err'); return; }
      d.tags.push({ id: U.uid(), name, color: UI.PALETTE[d.tags.length % UI.PALETTE.length] });
      Store.commit(); UI.sound('create'); newIn.value = ''; draw();
    };
    const forEachTagged = fn => { for (const b of d.books) for (const x of [...b.characters, ...b.wiki, ...Store.allEvents(b).map(e => e.ev)]) fn(x); };
    const draw = () => {
      list.innerHTML = '';
      const nq = U.normalize(st.q);
      const rows = d.tags.filter(t => !nq || U.normalize(t.name).includes(nq)).map(t => ({ t, u: usage(t.id) }));
      rows.sort((a, z) => st.sort === 'za' ? z.t.name.localeCompare(a.t.name) : st.sort === 'most' ? z.u.n - a.u.n || a.t.name.localeCompare(z.t.name) : st.sort === 'least' ? a.u.n - z.u.n || a.t.name.localeCompare(z.t.name) : a.t.name.localeCompare(z.t.name));
      if (!rows.length) list.appendChild(h('p.tg-empty', d.tags.length ? 'Ninguna etiqueta coincide con la búsqueda.' : 'Aún no tienes etiquetas. Crea la primera arriba.'));
      for (const { t, u } of rows) {
        const parts = [u.c && pl(u.c, 'personaje', 'personajes'), u.w && pl(u.w, 'entrada', 'entradas'), u.e && pl(u.e, 'evento', 'eventos')].filter(Boolean);
        const useIc = u.c ? 'user' : u.w ? 'book-open' : 'calendar';
        const name = st.editing === t.id
          ? h('input.tg-name-in', { value: t.name, onkeydown: e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { st.editing = null; draw(); } },
            onblur: e => { const v = e.target.value.trim(); if (v) t.name = v; st.editing = null; Store.commit(); draw(); } })
          : h('b.tg-name', t.name);
        list.appendChild(h('div.tg-card',
          h('button.tg-dot', { style: { background: t.color }, title: 'Cambiar color', onclick: e => { const dot = e.currentTarget; Views.moodboard.colorPicker(t.color, c => { t.color = c; Store.commit(); draw(); }, c => { dot.style.background = c; }, dot); } }, '#'),
          h('div.grow', name, h('div.tg-use', parts.length ? [icon(useIc), parts.join(' · ')] : h('i', 'Sin usar'))),
          h('button.tg-act', { title: 'Renombrar', onclick: () => { st.editing = t.id; draw(); list.querySelector('.tg-name-in')?.select(); } }, icon('pencil')),
          h('button.tg-act', { title: 'Fusionar con otra etiqueta', onclick: e => {
            const others = d.tags.filter(x => x.id !== t.id);
            if (!others.length) { UI.toast('No hay otras etiquetas con las que fusionar', 'err'); return; }
            UI.menu(e.currentTarget, others.map(o => ({ label: o.name, onclick: () => {
              forEachTagged(x => { x.tags = [...new Set((x.tags || []).map(id => id === t.id ? o.id : id))]; });
              d.tags.splice(d.tags.indexOf(t), 1); Store.commit(); UI.toast(`Fusionada con “${o.name}”`); draw();
            } })), { title: 'Fusionar en…', plain: true, align: 'right' });
          } }, icon('git-merge')),
          h('button.tg-act.del', { title: 'Eliminar', onclick: async () => {
            if (!(await UI.confirm(`¿Eliminar la etiqueta “${t.name}”? Se quitará de todos los personajes, entradas y eventos.`, { title: '¿Eliminar etiqueta?' }))) return;
            d.tags.splice(d.tags.indexOf(t), 1);
            forEachTagged(x => { x.tags = (x.tags || []).filter(id => id !== t.id); });
            Store.commit(); UI.sound('delete'); draw();
          } }, icon('trash-2'))));
      }
      U.refreshIcons(list);
      list.querySelector('.tg-name-in')?.focus();
    };
    draw();
    const body = h('div.tg',
      h('p.tg-sub', 'Todas las etiquetas que comparten tus personajes y entradas de wiki.'),
      h('div.tg-tools', h('label.tg-search', icon('search'), search), sortBtn),
      h('div.tg-new', h('label.tg-new-in', h('span', '#'), newIn), h('button.tg-create', { onclick: create }, icon('plus'), 'Crear')),
      list);
    const m = UI.modal({ title: 'Etiquetas', cls: 'tags-modal', body });
    U.refreshIcons(m.box);
    setTimeout(() => search.focus(), 50);
  }

  function templates(box) {
    box.append(head('Recursos de plantilla', 'Las piezas reutilizables de tu mundo: estructuras con las que construir, listas de opciones y etiquetas con las que ordenar.'),
      group(null,
        UI.prow({ icon: 'bookmark', title: 'Gestionar plantillas', desc: 'Edita las plantillas predeterminadas de la wiki y de personajes.', onclick: manageTemplates, right: icon('chevron-right') }),
        UI.prow({ icon: 'list', title: 'Gestionar selectores', desc: 'Las listas de opciones de los campos selector, como «Rol». Aquí aparecen también los selectores que crees en tus plantillas.', onclick: manageSelectors, right: icon('chevron-right') }),
        UI.prow({ icon: 'tags', title: 'Gestionar etiquetas', desc: 'Renombra, recolorea, fusiona o elimina cualquier etiqueta.', onclick: manageTags, right: icon('chevron-right') })));
  }

  /* ---------- Nube ---------- */
  function cloud(box, rerender) {
    if (window.native.web) return webCloud(box);
    const c = Sync.cur();
    const desc = 'Mantén tu biblioteca sincronizada entre dispositivos usando tu propia nube (iCloud, Google Drive, OneDrive o GitHub). Tus datos nunca pasan por nuestros servidores.';
    if (!c) {
      box.append(head('Sincronización en la Nube', desc),
        h('div.panel.pad.cloud-card',
          h('b.cloud-tt', 'Conecta tu nube'),
          h('p.italic.cloud-desc', 'Inicia sesión una vez y World Forge guardará tu biblioteca en su propia carpeta de tu cuenta, lista en todos tus dispositivos. Tus datos van directos a tu nube y nunca pasan por nuestros servidores.'),
          h('div.cloud-btns', Sync.PROVIDERS.map(([k, label, img]) => h('button.cloud-btn', { 'data-p': k, onclick: async e => {
            const btn = e.currentTarget; btn.disabled = true;
            try { await Sync.connect(k); } finally { btn.disabled = false; }
            if (Sync.cur() && box.isConnected) rerender();
          } }, h('img.cloud-logo', { src: img, alt: '' }), label)))));
    } else {
      const st = h('div.cloud-st');
      const syncBtn = h('button.btn.cloud-sync', { onclick: () => Sync.syncNow() });
      const draw = () => {
        if (st.dataset.on && !st.isConnected) { off(); return; }
        st.dataset.on = 1;
        st.textContent = Sync.status();
        syncBtn.innerHTML = '';
        syncBtn.disabled = Sync.busy;
        syncBtn.classList.toggle('busy', Sync.busy);
        syncBtn.append(icon(Sync.busy ? 'loader-circle' : 'refresh-cw'), Sync.busy ? 'Sincronizando…' : 'Sincronizar ahora');
        U.refreshIcons(syncBtn);
      };
      const off = Sync.on(draw);
      const fabChk = h('input', { type: 'checkbox', checked: c.fab !== false, onchange: e => { c.fab = e.target.checked; Store.commit(); Sync.renderFab(); } });
      box.append(head('Sincronización en la Nube', desc),
        h('div.panel.cloud-card.on',
          h('div.cloud-acc',
            h('img.cloud-logo', { src: Sync.PROVIDERS.find(p => p[0] === c.provider)?.[2] || '', alt: '' }),
            h('div.grow', h('div.cloud-who', Sync.label(c.provider) + (c.account?.email ? ' · ' + c.account.email : '')), st),
            h('button.btn.sm.cloud-off', { onclick: async () => {
              if (!(await UI.confirm(`World Forge dejará de sincronizar con ${Sync.label(c.provider)}. Tu biblioteca en la nube no se borra.`, { title: 'Desconectar', ok: 'Desconectar', danger: false }))) return;
              await Sync.disconnect(); off(); rerender();
            } }, 'Desconectar')),
          h('div.cloud-actions', syncBtn, h('label.cloud-chk', fabChk, h('span', 'Mostrar el botón flotante de sincronización')))));
      draw();
    }
    U.refreshIcons(box);
  }

  /** iPad (versión web): la copia se guarda y se trae con la app Archivos, que da acceso a cada nube. */
  function webCloud(box) {
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { UI.toast(errMsg(e), 'err', 5000); } btn.disabled = false; };
    box.append(head('Sincronización en la Nube', 'Mantén tu biblioteca sincronizada entre dispositivos usando tu propia nube (iCloud, Google Drive, OneDrive o GitHub). Tus datos nunca pasan por nuestros servidores.'),
      h('div.panel.pad.cloud-card',
        h('b.cloud-tt', 'Conecta tu nube'),
        h('p.italic.cloud-desc', 'En iPad, World Forge usa la app Archivos: ahí aparecen iCloud Drive, Google Drive, OneDrive y GitHub (con Working Copy) si tienes sus apps. Guarda tu biblioteca en la carpeta «World Forge» de tu nube y tráela desde ahí en tus otros dispositivos.'),
        h('div.cloud-btns', Sync.PROVIDERS.map(([k, label, img]) => h('div.cloud-btn.static', h('img.cloud-logo', { src: img, alt: '' }), label))),
        h('div.cloud-actions.web',
          h('button.btn.cloud-sync', { onclick: e => busy(e.currentTarget, async () => {
            const f = await window.native.backup.exportFile(Store.data, 'World Forge.tsbackup');
            if (f) { Store.data.settings.webLastSave = new Date().toISOString(); Store.commit(); UI.sound('success'); UI.toast('Elige la carpeta «World Forge» de tu nube en «Guardar en Archivos»'); }
          }) }, icon('cloud-upload'), 'Guardar en la nube'),
          h('button.btn.cloud-get', { onclick: e => busy(e.currentTarget, async () => {
            const data = await window.native.backup.openFile();
            if (data) await applyIncoming(data);
          }) }, icon('cloud-download'), 'Traer de la nube')),
        h('ol.steps.cloud-how',
          h('li', 'Pulsa «Guardar en la nube» y elige ', h('b', 'Guardar en Archivos'), '.'),
          h('li', 'Abre tu nube (iCloud Drive, Google Drive, OneDrive…) y la carpeta ', h('b', 'World Forge'), '. Si ya existe la copia, elige ', h('b', 'Reemplazar'), '.'),
          h('li', 'En otro dispositivo, pulsa «Traer de la nube» y abre ', h('b', 'World Forge.tsbackup'), '. En Windows, World Forge usa ese mismo archivo al sincronizar.')),
        Store.data.settings.webLastSave && h('p.cloud-st', 'Última copia guardada · ' + new Date(Store.data.settings.webLastSave).toLocaleString('es-MX'))));
    U.refreshIcons(box);
  }

  /** Pregunta cómo aplicar datos entrantes: reemplazar o combinar. */
  function applyIncoming(data) {
    return new Promise(resolve => {
      const books = (data.books || []).length;
      const m = UI.modal({
        title: 'Aplicar copia',
        body: h('div.stack', h('p', `La copia contiene ${books} historias. ¿Cómo quieres aplicarla?`),
          h('div.panel.panel-rows',
            UI.prow({ icon: 'git-merge', title: 'Combinar', desc: 'Añade lo nuevo y conserva la versión más reciente de cada historia. No se pierde nada.' }),
            UI.prow({ icon: 'replace', title: 'Reemplazar', desc: 'Sustituye todos tus datos actuales. Antes se guarda una instantánea en el historial.' }))),
        footer: [
          h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
          h('button.btn', { onclick: async () => {
            await window.native.history.snapshot(JSON.stringify(Store.data));
            await Store.replaceAll(data); m.close(); UI.toast('Datos reemplazados'); App.reload();
          } }, icon('replace'), 'Reemplazar'),
          h('button.btn.primary', { onclick: async () => {
            await window.native.history.snapshot(JSON.stringify(Store.data));
            const r = await Store.merge(data); m.close();
            UI.toast(`Combinado: ${r.books} historias nuevas, ${r.updated} actualizadas`); App.reload();
          } }, icon('git-merge'), 'Combinar')
        ],
        onClose: resolve
      });
    });
  }

  /* ---------- Migración ---------- */
  async function migration(box, rerender) {
    const hist = await window.native.history.list();
    let showAll = false;
    const histBox = h('div');
    const drawHist = () => {
      histBox.innerHTML = '';
      const list = showAll ? hist : hist.slice(0, 3);
      if (!hist.length) histBox.appendChild(h('p.muted.small.italic', { style: { padding: '0 16px 14px' } }, 'Aún no hay copias.'));
      list.forEach(x => histBox.appendChild(h('div.hist-item', icon('clock'),
        h('div.grow', h('b', U.fmtDateTime(x.time).replace(' · ', ' · ')), h('small', `${(x.size / 1024).toFixed(1)} KB · ${U.relTime(x.time)}`)),
        h('button.btn.sm', { onclick: async () => {
          const data = await window.native.history.read(x.file);
          if (!data) { UI.toast('No se pudo leer la copia', 'err'); return; }
          if (!(await UI.confirm(`Se restaurará el estado del ${U.fmtDateTime(x.time)} (${(data.books || []).length} historias). El estado actual se guardará como nueva copia.`, { title: '¿Restaurar copia?', ok: 'Restaurar' }))) return;
          await window.native.history.snapshot(JSON.stringify(Store.data));
          await Store.replaceAll(data); UI.toast('Copia restaurada'); App.reload();
        } }, icon('rotate-ccw'), 'Restaurar'),
        h('button.icon-btn', { title: 'Eliminar', onclick: async () => { await window.native.history.remove(x.file); rerender(); } }, icon('trash-2')))));
      if (hist.length > 3) histBox.appendChild(h('div', { style: { textAlign: 'center', paddingBottom: '10px' } }, h('button.link-btn', { onclick: () => { showAll = !showAll; drawHist(); } }, icon(showAll ? 'chevron-up' : 'chevron-down'), showAll ? 'Mostrar menos' : `Mostrar anteriores (${hist.length - 3})`)));
      U.refreshIcons(histBox);
    };
    drawHist();
    box.append(head('Migración de Datos', 'Exporta e importa tu base de datos completa. Perfecto para cambiar de equipo o hacer copias de seguridad manuales.'),
      group(null,
        UI.prow({ icon: 'download', title: 'Exportar base de datos', desc: 'Descarga una copia completa de todos tus proyectos, personajes, mundos e imágenes (.tsbackup).', right: h('button.btn.dark', { onclick: async () => {
          try { const p = await window.native.backup.exportFile(Store.data); if (p) { UI.sound('success'); UI.toast('Exportado en ' + p); } } catch (e) { UI.toast(errMsg(e), 'err'); }
        } }, 'Exportar copia') }),
        UI.prow({ icon: 'upload', title: 'Importar y combinar', desc: 'Añade el contenido de una copia a tu biblioteca actual. No se borra nada: conserva la versión más reciente de cada historia.', right: h('button.btn', { onclick: async () => {
          try {
            const data = await window.native.backup.openFile(); if (!data) return;
            await window.native.history.snapshot(JSON.stringify(Store.data));
            const r = await Store.merge(data);
            UI.toast(`Combinado: ${r.books} historias nuevas, ${r.updated} actualizadas, ${r.templates} plantillas, ${r.tags} etiquetas`, 'ok', 4000); App.reload();
          } catch (e) { UI.toast(errMsg(e), 'err'); }
        } }, 'Importar copia') }),
        UI.prow({ icon: 'rotate-ccw', title: 'Restaurar desde archivo', desc: 'Reemplaza toda tu biblioteca con el contenido de una copia (.tsbackup). Antes se guarda una copia del estado actual.', right: h('button.btn', { onclick: async () => {
          try {
            const data = await window.native.backup.openFile(); if (!data) return;
            if (!(await UI.confirm(`Se reemplazarán todos tus datos actuales por los del archivo (${(data.books || []).length} historias). Antes se guardará una copia en el historial.`, { title: '¿Restaurar y reemplazar?', ok: 'Restaurar' }))) return;
            await window.native.history.snapshot(JSON.stringify(Store.data));
            await Store.replaceAll(data); UI.toast('Datos restaurados'); App.reload();
          } catch (e) { UI.toast(errMsg(e), 'err'); }
        } }, 'Restaurar archivo') })),
      h('div.sgroup', h('span.lbl', 'Historial de auto-guardado'), h('div.panel',
        UI.prow({ icon: 'history', title: 'Copias automáticas mientras escribes', desc: 'Tus cambios se guardan al instante. Además, cada pocos minutos se conserva una copia completa. Se guardan las 20 más recientes: al crear una nueva se reemplaza la más antigua.',
          right: h('button.btn.dark', { onclick: async () => { await window.native.history.snapshot(JSON.stringify(Store.data)); UI.toast('Copia creada'); rerender(); } }, icon('clock'), 'Guardar ahora') }),
        histBox)));
  }

  /* ---------- Soporte, privacidad y zona de peligro ---------- */
  async function support(box) {
    const v = await window.native.version().catch(() => '1.0.0');
    box.append(head('Ayuda', 'Atajos de teclado y versión.'),
      group('Atajos de teclado', [['Ctrl + K', 'Búsqueda global'], ['Ctrl + S', 'Guardar ahora'], ['Ctrl + Enter', 'Salto de hoja en el Atelier'], ['Alt + ←', 'Volver'], ['Esc', 'Cerrar ventanas o salir del modo enfoque'], ['@', 'Mencionar personajes, eventos y entradas'], ['Doble clic', 'Nueva nota en el corcho o el tablero']]
        .map(([k, d]) => h('div.prow', h('span.kbd', k), h('div.grow.small.ui', d)))),
      group('Versión', UI.prow({ icon: 'info', title: `World Forge v${v}`, desc: 'Todas las funciones están desbloqueadas. Sin compras, sin cuentas y sin anuncios.' })));
  }
  function privacy(box) {
    box.append(head('Legal y Políticas', 'Tu mundo es solo tuyo.'),
      group(null,
        UI.prow({ icon: 'hard-drive', title: 'Todo se guarda en tu equipo', desc: 'World Forge funciona sin conexión. No hay servidores propios ni analítica.' }),
        UI.prow({ icon: 'cloud', title: 'Sincronización bajo tu control', desc: 'Solo si la activas, tu biblioteca se guarda en tu propia nube (iCloud, Google Drive, OneDrive o GitHub), en una carpeta exclusiva de World Forge.' }),
        UI.prow({ icon: 'key-round', title: 'Credenciales cifradas', desc: 'Los permisos de acceso a tu nube se guardan cifrados con el almacén seguro de Windows.' })));
  }
  function danger(box) {
    box.append(head('Zona de Peligro', 'Acciones que no se pueden deshacer fácilmente. Antes de cada una se guarda una copia en el historial.'),
      group(null,
        UI.prow({ icon: 'rotate-ccw', title: 'Restablecer ajustes', desc: 'Vuelve a los ajustes por defecto (tema, sonido, notificaciones). No borra tus historias.', right: h('button.btn.danger', { onclick: async () => {
          if (!(await UI.confirm('Se restablecerán todos los ajustes a sus valores por defecto.', { title: '¿Restablecer ajustes?', ok: 'Restablecer' }))) return;
          const keep = { sync: Store.data.settings.sync };
          Store.data.settings = Object.assign(Store.migrate({}).settings, keep);
          Store.commit(); App.applyTheme(); App.refresh(); UI.toast('Ajustes restablecidos');
        } }, 'Restablecer') }),
        UI.prow({ icon: 'trash-2', title: 'Borrar todos los datos', desc: 'Se eliminarán todos tus proyectos (personajes, notas, objetivos, eventos, tramas, entradas de la wiki, moodboards y documentos del Atelier). Podrás recuperarlos desde el historial de copias.', right: h('button.btn.danger', { onclick: async () => {
          // Doble comprobación: primero un aviso y después hay que escribir BORRAR
          const n = Store.data.books.length;
          if (!(await UI.confirm(`Se eliminarán ${n === 1 ? 'tu proyecto' : n ? `tus ${n} proyectos` : 'todos tus proyectos'} y todo lo que contienen (personajes, notas, objetivos, eventos, tramas, entradas de la wiki, moodboards y documentos). Antes se guardará una copia en el historial de «Migración de Datos».`, { title: '¿Borrar todos los datos?', ok: 'Continuar' }))) return;
          const word = await UI.prompt('¿Estás completamente seguro?', { label: 'Esta es la última comprobación. Escribe BORRAR para eliminar todos tus proyectos', ok: 'Borrar todo' });
          if (word !== 'BORRAR') { if (word !== null) UI.toast('No se ha borrado nada', 'err'); return; }
          await window.native.history.snapshot(JSON.stringify(Store.data));
          const fresh = Store.migrate({}); fresh.settings = Store.data.settings; fresh.profile = { ...fresh.profile, name: Store.data.profile.name };
          await Store.replaceAll(fresh); UI.sound('delete'); UI.toast('Datos borrados. Hay una copia en el historial.'); App.reload();
        } }, 'Borrar todo') })));
  }

  let appVersion = '';
  function render(view, route) {
    if (route.tab) section = route.tab;
    if (!appVersion) window.native.version().then(v => { appVersion = v; const el = view.querySelector('.snav-ver'); if (el) el.firstChild.textContent = 'World Forge v' + v; }).catch(() => {});
    const box = h('div.settings-content');
    const nav = h('div.settings-nav');
    const groups = [
      [['basic', 'sliders-horizontal', 'Ajustes Básicos'], ['notifications', 'bell', 'Notificaciones'], ['personal', 'palette', 'Personalización'], ['templates', 'library', 'Recursos de plantilla']],
      // En iPad (versión web) no hay sincronización en la nube: las copias se gestionan en Migración de Datos
      [...(window.native.web ? [] : [['cloud', 'cloud', 'Sincronización en la Nube']]), ['migration', 'database', 'Migración de Datos']],
      [['support', 'life-buoy', 'Ayuda'], ['privacy', 'shield-check', 'Legal y Políticas']],
      [['danger', 'triangle-alert', 'Zona de Peligro']]
    ];
    const rerender = async () => {
      nav.innerHTML = '';
      nav.append(h('h1', 'Ajustes'), h('div.sub', 'Configura tu experiencia de escritura'),
        groups.map((g, gi) => [gi ? h('div.snav-sep') : null, g.map(([k, ic, label]) => h('div.snav' + (section === k ? '.active' : '') + (k === 'danger' ? '.danger' : ''), { onclick: () => { section = k; UI.sound('page'); rerender(); } }, icon(ic), label))]),
        h('div.snav-sep'), h('div.snav-ver', 'World Forge v' + (appVersion || '1.0.0'), h('br'), h('span', 'Sin conexión · todo desbloqueado')));
      box.innerHTML = '';
      await ({ basic, notifications, personal: personalization, templates, cloud, migration, support, privacy, danger })[section](box, rerender);
      U.refreshIcons(nav); U.refreshIcons(box);
    };
    view.appendChild(h('div.settings-layout', nav, box));
    rerender();
  }

  return { render, applyIncoming };
})();
