/* Estado de la aplicación y persistencia */
'use strict';
window.Store = (() => {
  const { uid } = U;
  const DATA_VERSION = 1;

  const WIKI_CATEGORIES = [
    { key: 'history', name: 'Historia', icon: 'landmark' },
    { key: 'factions', name: 'Facciones', icon: 'shield' },
    { key: 'lore', name: 'Lore', icon: 'scroll-text' },
    { key: 'culture', name: 'Cultura', icon: 'drama' },
    { key: 'items', name: 'Objetos', icon: 'gem' },
    { key: 'ecology', name: 'Ecología', icon: 'leaf' },
    { key: 'locations', name: 'Ubicaciones', icon: 'map-pin' },
    { key: 'families', name: 'Familias', icon: 'users' }
  ];

  const CATEGORY_ICONS = ['landmark', 'shield', 'scroll-text', 'drama', 'gem', 'leaf', 'map-pin', 'users', 'crown', 'swords', 'sparkles', 'flame', 'moon', 'sun', 'mountain', 'castle', 'ship', 'book-open', 'feather', 'skull', 'flask-conical', 'languages', 'church', 'coins', 'tree-pine', 'eye', 'key', 'compass', 'globe', 'heart'];

  const sec = (title, content = '') => ({ id: uid(), title, content });
  /** Entradas de wiki antiguas (campos + cuerpo + secciones HTML) → bloques de ficha (Atributos, Resumen…). */
  function upgradeWiki(w) {
    if (!w || w.v === 2) return w;
    const text = html => U.stripHtml(String(html || '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '\n')).replace(/\n{3,}/g, '\n\n').trim();
    const blocks = [];
    const fields = (w.fields || []).filter(f => f && f.label);
    if (fields.length) blocks.push({ id: uid(), type: 'attrs', title: 'Atributos', items: fields.map(f => ({ id: uid(), label: f.label, value: f.value || '', kind: 'text', tags: [] })) });
    const body = text(w.body);
    if (body || !(w.sections || []).length) blocks.push({ id: uid(), type: 'text', title: 'Resumen', content: body });
    for (const x of w.sections || []) blocks.push(x.type ? x : { id: x.id || uid(), type: 'text', title: x.title || '', content: text(x.content) });
    w.sections = blocks; w.v = 2; w.type ||= ''; w.pages ||= [];
    delete w.fields; delete w.body;
    return w;
  }

  function defaultTemplates() {
    const t = (name, kind, categoryKey, icon, fields, sections, description) =>
      ({ id: uid(), name, kind, categoryKey, icon, description, fields: fields.map(label => ({ id: uid(), label, value: '' })), sections: sections.map(s => sec(s)), builtin: true });
    return [
      t('Hoja en blanco', 'wiki', '', 'file', [], [], 'Empieza desde cero, sin estructura.'),
      t('Evento histórico', 'wiki', 'history', 'landmark', ['Fecha', 'Lugar', 'Duración'], ['Resumen', 'Causas', 'Desarrollo', 'Consecuencias', 'Figuras clave'], 'Guerras, fundaciones, catástrofes.'),
      t('Facción', 'wiki', 'factions', 'shield', ['Líder', 'Sede', 'Fundación', 'Lema'], ['Descripción', 'Objetivos', 'Jerarquía', 'Aliados y enemigos', 'Recursos'], 'Gremios, reinos, órdenes y sectas.'),
      t('Mito o leyenda', 'wiki', 'lore', 'scroll-text', ['Origen', 'Antigüedad'], ['Relato', 'Interpretaciones', 'Variantes', 'La verdad oculta'], 'Relatos, profecías y secretos del mundo.'),
      t('Sistema de magia', 'wiki', 'lore', 'sparkles', ['Fuente', 'Coste'], ['Reglas', 'Limitaciones', 'Practicantes', 'Historia'], 'Reglas, costes y límites del poder.'),
      t('Cultura', 'wiki', 'culture', 'drama', ['Pueblo', 'Idioma', 'Religión'], ['Costumbres', 'Creencias', 'Festividades', 'Arte y vestimenta', 'Gastronomía'], 'Costumbres, creencias y tradiciones.'),
      t('Objeto', 'wiki', 'items', 'gem', ['Tipo', 'Rareza', 'Ubicación actual'], ['Descripción', 'Historia', 'Poderes', 'Portadores'], 'Armas, reliquias y artefactos.'),
      t('Criatura / Especie', 'wiki', 'ecology', 'leaf', ['Hábitat', 'Tamaño', 'Peligrosidad'], ['Apariencia', 'Comportamiento', 'Dieta', 'Relación con los pueblos'], 'Fauna, flora y especies.'),
      t('Lugar', 'wiki', 'locations', 'map-pin', ['Región', 'Población', 'Gobernante', 'Clima'], ['Descripción', 'Geografía', 'Habitantes', 'Puntos de interés', 'Historia'], 'Ciudades, regiones y parajes.'),
      t('Linaje', 'wiki', 'families', 'users', ['Cabeza de familia', 'Blasón', 'Lema', 'Sede'], ['Historia', 'Miembros', 'Propiedades', 'Secretos'], 'Casas nobles, clanes y dinastías.'),
      ...defaultCharTemplates()
    ];
  }

  /* ----- Secciones tipadas de personajes ----- */
  const attr = (label, kind = 'text') => ({ id: uid(), label, value: '', kind, tags: [] });
  const attrs = (title, labels) => ({ id: uid(), type: 'attrs', title, items: labels.map(l => Array.isArray(l) ? attr(l[0], l[1]) : attr(l)) });
  const textSec = (title, content = '') => ({ id: uid(), type: 'text', title, content });

  function defaultCharTemplates() {
    return [
      { id: uid(), name: 'Plantilla', kind: 'character', icon: 'scroll-text', builtin: true, description: 'Demografía, historia, rasgos, personalidad y apariencia.',
        fields: [], sections: [
          attrs('Demografía', ['Edad', 'Género', 'Nacimiento', 'Especie', 'País', 'Idioma']),
          textSec('Historia de fondo'),
          attrs('MBTI y rasgos', ['MBTI', ['Rasgos', 'tags']]),
          statsSec(),
          attrs('Detalles de personalidad', ['Arquetipo', 'Conflicto', 'Objetivo', 'Trauma', 'Obsesión', ['Fortalezas', 'tags'], ['Debilidades', 'tags']]),
          attrs('Apariencia física', ['Altura', 'Peso', 'Complexión', 'Color de ojos', 'Color de pelo', 'Vestimenta', 'Expresión', 'Postura', 'Tics', 'Voz', 'Aroma', 'Estética'])
        ] }
    ];
  }

  /** Copia profunda de secciones con ids nuevos. */
  function cloneSections(sections) {
    return JSON.parse(JSON.stringify(sections || [])).map(s => {
      s.id = uid();
      if (s.items) s.items.forEach(i => { i.id = uid(); });
      return s;
    });
  }

  /** Convierte un personaje o plantilla antigua (fields + secciones de texto) al modelo tipado. */
  function upgradeCharShape(c) {
    c.sections ||= [];
    const legacyFields = (c.fields || []).filter(f => f && f.label);
    c.sections = c.sections.map(s => s.type ? s : { id: s.id || uid(), type: 'text', title: s.title || '', content: s.content || '' });
    if (legacyFields.length) {
      c.sections.unshift({ id: uid(), type: 'attrs', title: 'Datos clave', items: legacyFields.map(f => ({ id: f.id || uid(), label: f.label, value: f.value || '', kind: 'text', tags: [] })) });
    }
    c.fields = [];
    for (const s of c.sections) if (s.type === 'attrs' || s.type === 'stats') s.items ||= [];
  }

  const findAttr = (c, ...labels) => {
    const ls = labels.map(l => U.normalize(l));
    for (const s of c.sections || []) if (s.type === 'attrs') for (const it of s.items) if (ls.includes(U.normalize(it.label))) return it;
    return null;
  };
  const findText = (c, ...titles) => {
    const ts = titles.map(t => U.normalize(t));
    return (c.sections || []).find(s => s.type === 'text' && ts.includes(U.normalize(s.title)));
  };

  /** Diseño por defecto del libro (lomo/portada). */
  const BOOK_PRESETS = [
    { key: 'cuero', name: 'Cuero', color: '#8B4513', text: '#D9B97C' },
    { key: 'medianoche', name: 'Medianoche', color: '#2E3F5C', text: '#E6E9F0' },
    { key: 'bosque', name: 'Bosque', color: '#2F5D45', text: '#E8D08A' },
    { key: 'burdeos', name: 'Burdeos', color: '#7A2632', text: '#F0C9A0' },
    { key: 'pergamino', name: 'Pergamino', color: '#E9DCC2', text: '#5A3A22' },
    { key: 'grimorio', name: 'Grimorio', color: '#2D2A28', text: '#C9A227' },
    { key: 'real', name: 'Real', color: '#4F2F5E', text: '#F2E6C9' },
    { key: 'desierto', name: 'Desierto', color: '#B97A3D', text: '#FFF2DC' }
  ];
  const defaultDesign = (i = 0) => { const p = BOOK_PRESETS[i % BOOK_PRESETS.length]; return { preset: p.key, color: p.color, text: p.text, spine: 'tomo', h: 100, w: 100 }; };

  /* Selectores reutilizables (Ajustes → Recursos de plantilla → Gestionar selectores). «Rol» viene por defecto. */
  const DEFAULT_ROLES = ['Protagonista', 'Antagonista', 'Personaje secundario', 'Mentor', 'Aliado', 'Interés amoroso', 'Divinidad', 'Extra'];
  const sameText = (a, b) => U.normalize(String(a || '').trim()) === U.normalize(String(b || '').trim());
  /** Añade opciones a una lista sin duplicados (sin distinguir mayúsculas ni acentos). Devuelve las que entraron. */
  function addOptions(list, opts) {
    const added = [];
    for (const o of [].concat(opts || [])) { const v = String(o || '').trim(); if (v && !list.some(x => sameText(x, v))) { list.push(v); added.push(v); } }
    return added;
  }
  const selector = name => (data?.selectors || []).find(x => sameText(x.name, name));
  /** Registra (o completa) un selector por su nombre con sus opciones. */
  function registerSelector(name, options = []) {
    const n = String(name || '').trim(); if (!n) return null;
    data.selectors ||= [];
    let sel = selector(n);
    if (!sel) { sel = { id: uid(), name: n, options: [] }; data.selectors.push(sel); }
    addOptions(sel.options, options);
    return sel;
  }
  /** Registra los campos selector de unas secciones de plantilla. */
  function registerTemplateSelectors(sections) {
    for (const sec of sections || []) for (const it of sec.items || []) if (it.kind === 'select' && String(it.label || '').trim()) registerSelector(it.label, it.options || []);
  }

  // Sin etiquetas predeterminadas: la lista se llena solo con las que crea cada persona
  const defaultTags = () => [];
  const OLD_DEFAULT_TAGS = { Importante: '#a8322a', Idea: '#b5852c', Pendiente: '#24527a', Revisar: '#5b3a8e' };
  const statsSec = () => ({ id: uid(), type: 'stats', title: 'Estadísticas', items: ['Fuerza', 'Inteligencia', 'Agilidad', 'Carisma', 'Sabiduría', 'Constitución'].map(label => ({ id: uid(), label, value: 50 })) });

  function defaultCalendar() {
    return {
      name: 'Calendario del reino',
      yearLabel: 'Año',
      era: 'de la Primera Era',
      currentYear: 1000,
      offset: 0,
      weekdays: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      months: [
        ['Enero', 31], ['Febrero', 28], ['Marzo', 31], ['Abril', 30], ['Mayo', 31], ['Junio', 30],
        ['Julio', 31], ['Agosto', 31], ['Septiembre', 30], ['Octubre', 31], ['Noviembre', 30], ['Diciembre', 31]
      ].map(([name, days]) => ({ name, days, type: 'month' })),
      view: { year: 1000, month: 0 },
      configured: false,
      moons: [],
      climate: defaultClimate()
    };
  }

  function defaultClimate() {
    return { preset: 'oceanic', showWeather: true, springMonth: 2, springDay: 1, wind: 100, tilt: 23.5, baseTemp: 15, latitude: 40, variability: 50,
      phenomena: { rain: true, snow: true, storm: true, lightning: true, hail: true, fog: true, wind: true, heat: true, sand: false }, seasons: [] };
  }

  function newBook(title = 'Nueva historia', i = 0) {
    const now = new Date().toISOString();
    return {
      id: uid(), title, subtitle: '', genre: '', status: 'Idea', cover: null, synopsis: '',
      design: defaultDesign(i), coverMode: 'photo',
      createdAt: now, updatedAt: now,
      board: { notes: [] },
      characters: [],
      groups: [],
      graphs: [{ id: uid(), name: 'Principal', type: 'free', nodes: [] }],
      moodboard: { items: [] },
      calendar: defaultCalendar(),
      plots: [{ id: uid(), name: 'Trama principal', color: '#a0472f', description: '', events: [] }],
      wikiCategories: WIKI_CATEGORIES.map(c => ({ id: uid(), ...c })),
      wiki: [],
      atelier: { docs: [], log: {}, target: 1000 }
    };
  }

  function defaultData() {
    return {
      version: DATA_VERSION,
      settings: {
        sound: true, volume: 80, sfxVolume: 30, dark: false, theme: 'parchment', font: 'standard', customTheme: null,
        hideRail: false, hideDock: false, trayOnClose: false, openAtLogin: false,
        sync: null, dailyGoal: 500,
        shelfView: 'shelf', homeWidgets: { cork: true, graph: true, progress: true, goals: true }, shelfDecor: [],
        notifications: { enabled: true, streak: true, comeback: true, weekly: true, goals: true, important: true },
        notifyState: { lastActive: null, lastWeekly: null, streakDay: null, comebackSent: [] }
      },
      profile: { name: 'Escritor/a', bio: '', avatar: null, createdAt: new Date().toISOString() },
      goals: [],
      tags: defaultTags(),
      templates: defaultTemplates(),
      homeBoard: { notes: [] },
      books: [],
      recent: []
    };
  }

  /** Completa estructuras faltantes (datos antiguos o importados). */
  function migrate(d) {
    const base = defaultData();
    d = Object.assign(base, d || {});
    const defS = defaultData().settings;
    d.settings = Object.assign(defS, d.settings || {});
    for (const k of ['syncFolder', 'syncProvider', 'autoSyncFolder', 'autoSyncDrive']) delete d.settings[k];
    d.settings.homeWidgets = Object.assign(defaultData().settings.homeWidgets, d.settings.homeWidgets || {});
    d.settings.notifications = Object.assign(defaultData().settings.notifications, d.settings.notifications || {});
    d.settings.notifyState = Object.assign(defaultData().settings.notifyState, d.settings.notifyState || {});
    d.settings.shelfDecor ||= [];
    d.profile = Object.assign(defaultData().profile, d.profile || {});
    d.goals ||= []; d.tags ||= []; d.templates ||= []; d.books ||= []; d.recent ||= [];
    d.homeBoard ||= { notes: [] }; d.homeBoard.notes ||= [];
    // Plantillas de personaje: modelo tipado
    const hasNewCharTpl = d.templates.some(t => t.kind === 'character' && t.builtin && (t.sections || []).some(s => s.type));
    if (!hasNewCharTpl) {
      d.templates = d.templates.filter(t => !(t.kind === 'character' && t.builtin));
      d.templates.push(...defaultCharTemplates());
    }
    for (const t of d.templates) if (t.kind === 'character') upgradeCharShape(t);
    for (const t of d.templates) if (t.builtin && t.name === 'Plantilla completa') t.name = 'Plantilla';
    // "Ficha rápida" ya no existe: ahora cada quien crea sus plantillas
    d.templates = d.templates.filter(t => !(t.kind === 'character' && t.builtin && t.name === 'Ficha rápida'));
    // La "Plantilla" integrada siempre trae: Demografía, Historia de fondo, MBTI y rasgos, Detalles de personalidad y Apariencia física
    const fullTpl = d.templates.find(t => t.kind === 'character' && t.builtin && t.name === 'Plantilla');
    const want = ['demografia', 'historia de fondo', 'mbti y rasgos', 'detalles de personalidad', 'apariencia fisica'];
    if (fullTpl && !want.every(w => (fullTpl.sections || []).some(s => U.normalize(s.title || '') === w))) fullTpl.sections = defaultCharTemplates()[0].sections;
    else if (!fullTpl) d.templates.unshift(defaultCharTemplates()[0]);
    // La plantilla integrada trae Estadísticas (Fuerza, Inteligencia, Agilidad, Carisma, Sabiduría y Constitución)
    if (!d.settings.tplStats2) for (const tplNow of d.templates.filter(t => t.kind === 'character' && t.builtin)) {
      if ((tplNow.sections || []).some(x => x.type === 'stats')) continue;
      const at = tplNow.sections.findIndex(x => U.normalize(x.title || '') === 'mbti y rasgos');
      tplNow.sections.splice(at >= 0 ? at + 1 : tplNow.sections.length, 0, statsSec());
    }
    d.settings.tplStats = d.settings.tplStats2 = true;
    // Selectores: «Rol» siempre existe; los selectores de las plantillas se registran
    d.selectors ||= [];
    if (!d.selectors.some(x => x.builtin && x.key === 'role')) d.selectors.unshift({ id: uid(), key: 'role', builtin: true, name: 'Rol', options: [...DEFAULT_ROLES] });
    for (const t of d.templates) for (const sec of t.sections || []) for (const it of sec.items || []) if (it.kind === 'select' && String(it.label || '').trim()) {
      let sel = d.selectors.find(x => sameText(x.name, it.label));
      if (!sel) { sel = { id: uid(), name: String(it.label).trim(), options: [] }; d.selectors.push(sel); }
      addOptions(sel.options, it.options || []);
    }
    // Etiquetas predeterminadas de versiones anteriores: se quitan las que nadie usa
    if (!d.settings.noDefaultTags) {
      const json = JSON.stringify({ books: d.books, goals: d.goals, homeBoard: d.homeBoard });
      d.tags = d.tags.filter(t => !(OLD_DEFAULT_TAGS[t.name] && OLD_DEFAULT_TAGS[t.name].toLowerCase() === String(t.color || '').toLowerCase() && !json.includes('"' + t.id + '"')));
      d.settings.noDefaultTags = true;
    }
    d.books.forEach((b, bi) => {
      const nb = newBook(b.title, bi);
      for (const k of Object.keys(nb)) if (b[k] === undefined) b[k] = nb[k];
      b.design = Object.assign(defaultDesign(bi), b.design || {});
      b.board.notes ||= []; b.moodboard.items ||= []; b.atelier.docs ||= []; b.atelier.log ||= {};
      b.groups ||= []; b.graphs ||= [];
      if (!b.graphs.length) b.graphs.push({ id: uid(), name: 'Principal', type: 'free', nodes: [] });
      const hadCalendar = b.calendar && b.calendar.configured === undefined;
      b.calendar = Object.assign(defaultCalendar(), b.calendar || {});
      if (hadCalendar) b.calendar.configured = true;
      b.calendar.climate = Object.assign(defaultClimate(), b.calendar.climate || {});
      b.calendar.climate.phenomena = Object.assign(defaultClimate().phenomena, b.calendar.climate.phenomena || {});
      b.calendar.moons ||= [];
      b.calendar.months.forEach(m => { m.type ||= 'month'; });
      b.calendar.view ||= { year: b.calendar.currentYear, month: 0 };
      for (const p of b.plots) p.events ||= [];
      for (const c of b.characters) { upgradeCharShape(c); c.tags ||= []; c.relations ||= []; c.alias ||= []; }
      for (const w of b.wiki) { w.sections ||= []; w.tags ||= []; w.links ||= []; upgradeWiki(w); }
    });
    d.version = DATA_VERSION;
    return d;
  }

  let data = null;
  let saveTimer = null;
  let dirty = false;
  const listeners = new Set();

  async function load() {
    const raw = await window.native.loadData();
    data = migrate(raw);
    if (!raw) await saveNow();
    return data;
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    dirty = false;
    await window.native.saveData(JSON.stringify(data));
    listeners.forEach(fn => { try { fn(); } catch {} });
  }

  /** Marca cambios y guarda con retardo (auto-guardado). */
  function commit(book) {
    if (book) book.updatedAt = new Date().toISOString();
    try { trackActivity(); } catch { }
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 700);
  }

  const onSaved = fn => listeners.add(fn);

  function replaceAll(newData) {
    // La sincronización en la nube es de este equipo: restaurar o importar una copia (por ejemplo, de la versión
    // web, que no la tiene) no la cambia
    const sync = data?.settings?.sync ?? null;
    data = migrate(newData);
    data.settings.sync = sync;
    return saveNow();
  }

  /** Combina otra copia con los datos actuales sin perder nada. */
  function merge(other) {
    other = migrate(JSON.parse(JSON.stringify(other)));
    const report = { books: 0, updated: 0, tags: 0, templates: 0, goals: 0, notes: 0 };
    for (const b of other.books) {
      const i = data.books.findIndex(x => x.id === b.id);
      if (i === -1) { data.books.push(b); report.books++; }
      else if ((b.updatedAt || '') > (data.books[i].updatedAt || '')) { data.books[i] = b; report.updated++; }
    }
    const addMissing = (key, list) => {
      for (const it of other[key]) if (!data[key].some(x => x.id === it.id || (x.name && x.name === it.name && key !== 'goals'))) { data[key].push(it); report[list]++; }
    };
    addMissing('tags', 'tags'); addMissing('templates', 'templates'); addMissing('goals', 'goals');
    for (const n of other.homeBoard.notes) if (!data.homeBoard.notes.some(x => x.id === n.id)) { data.homeBoard.notes.push(n); report.notes++; }
    return saveNow().then(() => report);
  }

  const book = id => data.books.find(b => b.id === id);

  function touchRecent(bookId) {
    data.recent = [bookId, ...data.recent.filter(x => x !== bookId)].slice(0, 6);
    commit();
  }

  /* ----- Atelier: registro de palabras ----- */
  function logWords(b, words, dateKey = U.dayKey()) {
    if (!words) return;
    b.atelier.log[dateKey] = Math.max(0, (b.atelier.log[dateKey] || 0) + words);
    if (!b.atelier.log[dateKey]) delete b.atelier.log[dateKey];
  }

  /** Une los registros de todos los libros (o de uno). */
  function wordLog(b) {
    const out = {};
    for (const bk of b ? [b] : data.books) for (const [k, v] of Object.entries(bk.atelier.log || {})) out[k] = (out[k] || 0) + v;
    return out;
  }

  /*
   * Actividad del día: crear personajes, notas de la wiki, sucesos, mapas, elementos del moodboard, notas o
   * documentos también es avanzar en la historia, así que cuenta para la racha (además de las palabras escritas).
   */
  function progressCount() {
    let n = data.books.length;
    for (const b of data.books) {
      n += (b.characters?.length || 0) + (b.wiki?.length || 0) + (b.maps?.length || 0) + (b.moodboard?.items?.length || 0) + (b.board?.notes?.length || 0) + (b.atelier?.docs?.length || 0);
      for (const p of b.plots || []) n += p.events?.length || 0;
    }
    return n;
  }
  function trackActivity() {
    if (!data?.books) return;
    const n = progressCount();
    if (data.activityCount == null) { data.activityCount = n; return; }
    if (n > data.activityCount) { const k = U.dayKey(); data.activity ||= {}; data.activity[k] = (data.activity[k] || 0) + (n - data.activityCount); }
    data.activityCount = n;
  }
  /** Registro para la racha: palabras escritas y elementos creados de cada día (de todos los libros). */
  function progressLog() {
    const out = wordLog();
    for (const [k, v] of Object.entries(data.activity || {})) if (v > 0) out[k] = (out[k] || 0) + v;
    return out;
  }

  function streaks(log) {
    const days = Object.keys(log).filter(k => log[k] > 0).sort();
    let best = 0, run = 0, prev = null;
    for (const k of days) {
      const d = U.parseKey(k);
      run = prev && Math.round((d - prev) / 86400000) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    let current = 0;
    let cursor = new Date();
    if (!(log[U.dayKey(cursor)] > 0)) cursor = U.addDays(cursor, -1);
    while (log[U.dayKey(cursor)] > 0) { current++; cursor = U.addDays(cursor, -1); }
    return { current, best, activeDays: days.length };
  }

  function stats() {
    const s = { words: 0, books: data.books.length, characters: 0, events: 0, wiki: 0, notes: data.homeBoard.notes.length, moodItems: 0, manuscriptWords: 0 };
    for (const b of data.books) {
      s.characters += b.characters.length;
      s.events += b.plots.reduce((a, p) => a + p.events.length, 0);
      s.wiki += b.wiki.length;
      s.notes += b.board.notes.length;
      s.moodItems += b.moodboard.items.length;
      s.manuscriptWords += b.atelier.docs.reduce((a, d) => a + (d.words || 0), 0);
      s.words += Object.values(b.atelier.log).reduce((a, v) => a + v, 0);
    }
    return s;
  }

  const allEvents = b => b.plots.flatMap(p => p.events.map(e => ({ ev: e, plot: p })));

  /* ----- Búsqueda global ----- */
  function search(q, limit = 40) {
    const nq = U.normalize(q).trim();
    if (!nq) return [];
    const res = [];
    const test = (...fields) => fields.some(f => U.normalize(f).includes(nq));
    const snippet = text => {
      const t = String(text || '').replace(/\s+/g, ' ');
      const i = U.normalize(t).indexOf(nq);
      if (i < 0) return t.slice(0, 90);
      return (i > 30 ? '…' : '') + t.slice(Math.max(0, i - 30), i + 70);
    };
    for (const b of data.books) {
      if (test(b.title, b.subtitle, b.synopsis, b.genre)) res.push({ type: 'book', icon: 'book', title: b.title, meta: snippet(b.synopsis || b.subtitle || 'Libro'), route: { name: 'book', bookId: b.id } });
      for (const c of b.characters) {
        const text = [c.role, c.summary, ...(c.alias || []), ...(c.sections || []).flatMap(s => [s.content, ...(s.items || []).map(i => [i.value, ...(i.tags || [])].join(' '))])].filter(Boolean).join(' ');
        if (test(c.name, text)) res.push({ type: 'character', icon: 'user-round', title: c.name, meta: `${b.title} · ${snippet(c.summary || c.role || text)}`, route: { name: 'characters', bookId: b.id, id: c.id } });
      }
      for (const { ev, plot } of allEvents(b)) {
        if (test(ev.title, ev.desc)) res.push({ type: 'event', icon: 'milestone', title: ev.title, meta: `${b.title} · ${plot.name} · ${Cal.format(b.calendar, ev.date)}`, route: { name: 'plots', bookId: b.id, id: ev.id } });
      }
      for (const w of b.wiki) {
        const cat = b.wikiCategories.find(c => c.id === w.categoryId);
        const text = [w.type, ...(w.sections || []).map(s => U.stripHtml(s.content || '')), ...(w.sections || []).flatMap(s => (s.items || []).map(i => (i.value || '') + ' ' + (i.tags || []).join(' ')))].join(' ');
        if (test(w.title, text)) res.push({ type: 'wiki', icon: cat?.icon || 'book-open', title: w.title, meta: `${b.title} · ${cat?.name || 'Wiki'} · ${snippet(text)}`, route: { name: 'wiki', bookId: b.id, id: w.id } });
      }
      for (const n of b.board.notes) {
        if (test(n.title, n.text)) res.push({ type: 'note', icon: 'sticky-note', title: n.title || snippet(n.text).slice(0, 40) || 'Nota', meta: `${b.title} · Tablero`, route: { name: 'book', bookId: b.id } });
      }
      for (const d of b.atelier.docs) {
        if (test(d.title, d.content)) res.push({ type: 'doc', icon: 'feather', title: d.title, meta: `${b.title} · Atelier · ${snippet(d.content)}`, route: { name: 'atelier', bookId: b.id, id: d.id } });
      }
      for (const m of b.moodboard.items) {
        if (m.type === 'text' && test(m.text)) res.push({ type: 'note', icon: 'image', title: snippet(m.text).slice(0, 50), meta: `${b.title} · Moodboard`, route: { name: 'moodboard', bookId: b.id } });
      }
    }
    for (const n of data.homeBoard.notes) {
      if (test(n.title, n.text)) res.push({ type: 'note', icon: 'sticky-note', title: n.title || snippet(n.text).slice(0, 40) || 'Nota', meta: 'Pizarra de inicio', route: { name: 'home' } });
    }
    for (const g of data.goals) {
      if (test(g.title, g.desc)) res.push({ type: 'goal', icon: 'target', title: g.title, meta: `Objetivo · ${U.fmtDateTime(g.due)}`, route: { name: 'profile' } });
    }
    return res.slice(0, limit);
  }

  const tag = id => data.tags.find(t => t.id === id);

  return {
    WIKI_CATEGORIES, CATEGORY_ICONS, sec, upgradeWiki, BOOK_PRESETS, defaultDesign, defaultClimate, cloneSections, upgradeCharShape, findAttr, findText, attr, textSec,
    get data() { return data; },
    get dirty() { return dirty; },
    load, saveNow, commit, onSaved, replaceAll, merge, migrate, book, newBook, touchRecent, defaultCalendar, defaultTemplates, selector, registerSelector, registerTemplateSelectors, addOptions,
    logWords, wordLog, progressLog, streaks, stats, allEvents, search, tag
  };
})();
