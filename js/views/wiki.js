/* WIKI: información del mundo organizada por categorías. Cada entrada se edita en una ficha
   con el mismo diseño que la de personaje (identificación, atributos, resumen y bloques). */
'use strict';
(window.Views ||= {}).wiki = (() => {
  const { h, icon } = U;
  const state = {}; // por libro: { cat, q, sort, mode, group, type, picking }

  /* ---------- Plantillas por categoría ---------- */
  const T = 'tags';
  const CAT = {
    families: { ph: 'Nombre de la familia…', attrs: ['Fundador', 'Sede del poder', 'Lema', 'Lealtad', 'Estado'], types: ['Casa noble', 'Dinastía real', 'Clan', 'Linaje plebeyo', 'Familia mercante'] },
    locations: { ph: 'Nombre de la ubicación…', attrs: ['Región / Continente', 'Población y demografía', 'Gobierno / Liderazgo', ['Economía / Exportaciones', T], 'Nivel de peligrosidad'], types: ['Ciudad', 'Pueblo', 'Región', 'Continente', 'Fortaleza', 'Ruinas', 'Bosque', 'Montaña', 'Mar o lago'], climate: true },
    ecology: { ph: 'Especie o bioma…', attrs: ['Hábitat principal', ['Dieta / Energía', T], 'Comportamiento / Temperamento', ['Usos y recursos', T], 'Rareza', 'Nivel de peligrosidad'], types: ['Fauna', 'Flora', 'Criatura mágica', 'Especie inteligente', 'Bioma', 'Hongo'] },
    items: { ph: 'Nombre del objeto…', attrs: ['Rareza', 'Valor estimado', 'Ubicación actual', ['Materiales', T], 'Creador / Origen', ['Propiedades / Efectos', T]], types: ['Arma', 'Armadura', 'Reliquia', 'Artefacto mágico', 'Herramienta', 'Joya', 'Consumible'] },
    culture: { ph: 'Elemento cultural…', attrs: ['Hablantes / Practicantes', 'Dificultad', ['Símbolos clave', T], 'Fecha de celebración'], types: ['Idioma', 'Tradición', 'Festividad', 'Religión', 'Arte', 'Gastronomía', 'Costumbre'] },
    lore: { ph: 'Título de la entrada…', attrs: ['Era / Periodo histórico', 'Grado de conocimiento', 'Figuras clave', 'Lugares de culto / Origen'], types: ['Mito', 'Leyenda', 'Profecía', 'Deidad', 'Sistema de magia', 'Secreto'] },
    factions: { ph: 'Nombre de la facción…', attrs: ['Líder / Fundador', 'Sede / Ubicación', 'Alineamiento / Filosofía', ['Recursos / Poder', T], 'Relaciones / Aliados'], types: ['Reino', 'Imperio', 'Gremio', 'Orden religiosa', 'Orden militar', 'Secta', 'Compañía mercante'] },
    history: { ph: 'Evento histórico…', attrs: ['Era / Periodo histórico', 'Ubicación / Región', 'Protagonistas', 'Consecuencias', 'Duración'], types: ['Guerra', 'Batalla', 'Fundación', 'Catástrofe', 'Tratado', 'Revolución', 'Descubrimiento'] }
  };
  const catOf = (b, w) => b.wikiCategories.find(c => c.id === w.categoryId);
  const infoOf = cat => CAT[cat?.key] || { ph: 'Título de la entrada…', attrs: ['Dato clave', 'Origen'], types: [] };
  /** Selector «Tipo (Categoría)» de una categoría (se crea con los tipos de siempre la primera vez). */
  function typeSelector(cat) {
    const k = cat?.key || cat?.id; if (!k) return null;
    const d = Store.data; d.selectors ||= [];
    let sel = d.selectors.find(x => x.key === 'wikitype:' + k);
    if (!sel) {
      sel = { id: U.uid(), key: 'wikitype:' + k, builtin: true, name: `Tipo (${cat.name || 'Categoría'})`, options: [] };
      Store.addOptions(sel.options, [...infoOf(cat).types, ...((d.customWikiTypes || {})[k] || [])]);
      d.selectors.push(sel); Store.commit();
    }
    return sel;
  }
  /** Registra el selector de tipo de todas las categorías de todos los proyectos. */
  const ensureTypeSelectors = () => { for (const b of Store.data.books) for (const c of b.wikiCategories || []) typeSelector(c); };
  const typesOf = cat => typeSelector(cat)?.options || [...infoOf(cat).types];
  /** Secciones por defecto de una categoría: Atributos + Resumen. */
  const defaultSections = cat => [
    { id: U.uid(), type: 'attrs', title: 'Atributos', items: infoOf(cat).attrs.map(a => Array.isArray(a) ? Store.attr(a[0], a[1]) : Store.attr(a)) },
    { id: U.uid(), type: 'text', title: cat?.key === 'families' ? 'Historia' : 'Resumen', content: '' }
  ];
  const blankSections = list => JSON.parse(JSON.stringify(list || [])).map(x => {
    x.id = U.uid();
    if (x.items) x.items.forEach(i => { i.id = U.uid(); if (x.type === 'stats') i.value = 50; else { i.value = ''; i.tags = []; } });
    if ('content' in x) x.content = ''; if ('src' in x) x.src = null; if (x.images) x.images = [];
    if (x.type === 'doc') { x.name = ''; x.ext = ''; }
    if (x.rows) x.rows = [x.cols.map(() => '')];
    return x;
  });
  /** Plantillas propias (las antiguas de campos + secciones se convierten al vuelo). */
  const tplInCat = (t, cat) => !cat || (cat.key ? t.categoryKey === cat.key : t.categoryId === cat.id);
  const myTemplates = cat => Store.data.templates.filter(t => t.kind === 'wiki' && !t.builtin && tplInCat(t, cat)).map(t => ({
    ...t, blocks: t.v2 ? t.sections : [
      ...(t.fields?.length ? [{ id: U.uid(), type: 'attrs', title: 'Atributos', items: t.fields.map(f => Store.attr(f.label)) }] : []),
      ...(t.sections || []).map(x => ({ id: U.uid(), type: 'text', title: x.title, content: '' }))]
  }));
  /*
   * Plantillas predeterminadas: las mismas que se ven y se editan en Ajustes › Recursos de plantilla, de modo que
   * lo que se cambie allí es lo que aparece al crear una entrada. Los campos que en la categoría son listas de
   * etiquetas se crean como etiquetas.
   */
  const builtinTemplates = cat => cat?.key ? Store.data.templates.filter(t => t.kind === 'wiki' && t.builtin && t.categoryKey === cat.key) : [];
  const tplBlocks = (t, cat) => {
    if (t.v2) return blankSections(t.sections);
    const tagKind = new Set(infoOf(cat).attrs.filter(Array.isArray).map(a => U.normalize(a[0])));
    return [
      ...(t.fields?.length ? [{ id: U.uid(), type: 'attrs', title: 'Atributos', items: t.fields.map(f => tagKind.has(U.normalize(f.label)) ? Store.attr(f.label, 'tags') : Store.attr(f.label)) }] : []),
      ...(t.sections || []).map(x => ({ id: U.uid(), type: 'text', title: x.title, content: '' }))];
  };
  /** Opciones de plantilla de una categoría: sus plantillas de Recursos (o la estructura base si no tiene ninguna). */
  const catChoices = cat => {
    const list = builtinTemplates(cat);
    return list.length
      ? list.map(t => ({ label: 'Plantilla ' + t.name, icon: t.icon || cat.icon || 'scroll-text', title: t.description || '', make: () => tplBlocks(t, cat) }))
      : [{ label: 'Plantilla ' + cat.name, icon: cat.icon || 'scroll-text', title: '', make: () => defaultSections(cat) }];
  };
  const summaryOf = w => {
    const txt = (w.sections || []).filter(x => x.type === 'text' || x.type === 'quote');
    const s = txt.find(x => /resumen|historia/i.test(x.title || '')) || txt.find(x => (x.content || '').trim());
    return U.stripHtml(s?.content || '').trim();
  };

  /* ---------- Identificación (ficha) ---------- */
  function identity(b, c, save, tagField, redraw) {
    const cat = catOf(b, c);
    const info = infoOf(cat);
    const field = (label, el) => h('label.field', h('span', label), el);
    const catSel = h('select', { onchange: e => { c.categoryId = e.target.value; c.type = ''; save(); redraw(); } }, b.wikiCategories.map(x => h('option', { value: x.id, dataset: { icon: x.icon || 'folder' } }, x.name)));
    catSel.value = c.categoryId;
    const types = typesOf(cat);
    const typeSel = h('select', { onchange: e => { if (e.target.value === '__new') { e.target.value = c.type || ''; return; } c.type = e.target.value; save(); } },
      h('option', { value: '' }, 'Seleccionar tipo'), types.map(t => h('option', { value: t }, t)), c.type && !types.includes(c.type) && h('option', { value: c.type }, c.type), h('option', { value: '__new' }, 'Nuevo tipo…'));
    // El tipo nuevo se escribe al final de la lista; queda guardado en el selector «Tipo» de la categoría (sin duplicados)
    typeSel.addEventListener('wf-newoption', e => {
      const v = String(e.detail || '').trim(); if (!v) return;
      const reg = typeSelector(cat);
      const existing = (reg?.options || types).find(o => U.normalize(o) === U.normalize(v));
      if (!existing && reg) { Store.addOptions(reg.options, [v]); Store.commit(); }
      c.type = existing || v; save(); redraw();
    });
    typeSel.value = c.type || '';
    b.wikiGroups ||= [];
    const groupSel = h('select', { onchange: e => { c.groupId = e.target.value || null; save(); } }, h('option', { value: '' }, 'Sin grupo'), b.wikiGroups.filter(g => !g.categoryId || g.categoryId === c.categoryId || g.id === c.groupId).map(g => h('option', { value: g.id }, g.name)));
    groupSel.value = c.groupId || '';
    let climate = null;
    if (info.climate) {
      climate = h('select', { onchange: e => { c.climate = e.target.value; save(); } }, h('option', { value: '' }, 'Seleccionar tipo'), Object.entries(Cal.CLIMATES).map(([k, v]) => h('option', { value: k }, v.name)));
      climate.value = c.climate || '';
    }
    const name = h('textarea.big-name.wiki-name', { rows: 1, placeholder: info.ph, oninput: e => { c.name = e.target.value.replace(/\n/g, ' '); save(); fit(); } });
    name.value = c.name || '';
    const fit = () => { name.style.height = 'auto'; name.style.height = name.scrollHeight + 'px'; };
    setTimeout(fit);
    name.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    return h('div.identity.wiki-ident',
      h('div.row', { style: { gap: '12px' } }, h('div.spaced', 'Identificación'), h('button.help-dot', { onclick: () => App.showHelp('wiki') }, '?')),
      name,
      h('div.ident-grid.wiki-grid',
        h('label.field.cat-field', h('span', 'Categoría'), h('div.cat-select', icon(cat?.icon || 'book-open'), catSel)),
        field('Tipo', typeSel),
        field('Grupo', groupSel),
        climate && field('Clima', climate)),
      h('div.inline-field', h('b', 'Etiquetas:'), tagField()));
  }
  const isFamily = (b, c) => catOf(b, c)?.key === 'families';

  /**
   * Árbol genealógico de la familia: la misma pizarra de Conexiones (tarjetas, botones +, parentescos, zoom),
   * limitada a esta familia. Las posiciones se guardan en el árbol de Conexiones, así que se ven en ambos sitios.
   * opts.onChange(ids) pasa los miembros a la ficha; opts.onSave() la guarda.
   */
  function familyView(b, fam, memberIds, opts = {}) {
    // La familia guardada (la ficha abierta es un borrador)
    const w = b.wiki.find(x => x.id === fam.id) || fam;
    const valid = id => b.characters.some(x => x.id === id);
    const ids = [...new Set(memberIds)].filter(valid);
    // Árbol de Conexiones donde vive esta familia: el mismo que se ve en la pizarra (se crea si no existe)
    let g = b.graphs.find(x => x.type === 'tree' && (x.families || []).includes(fam.id)) || b.graphs.find(x => x.type === 'tree');
    if (!g) { g = { id: U.uid(), name: 'Árboles genealógicos', type: 'tree', nodes: [], families: [] }; b.graphs.push(g); }
    g.families ||= [];
    if (!g.families.includes(fam.id)) g.families.push(fam.id);
    // Miembros de la ficha = vínculos de la familia y tarjetas del árbol
    w.links ||= [];
    const famNodes = () => g.nodes.filter(n => n.fam === fam.id);
    const CW = 200, CH = 300;
    ids.forEach((id, i) => {
      if (!w.links.some(l => l.id === id)) w.links.push({ id, type: 'character' });
      if (g.nodes.some(n => n.charId === id && (n.fam === fam.id || !n.fam))) { const n = g.nodes.find(x => x.charId === id && !x.fam); if (n) n.fam = fam.id; return; }
      const old = fam.famPos?.[id];
      const mates = famNodes();
      const x = old ? old.x * 1.3 : (mates.length ? Math.max(...mates.map(n => n.x)) + CW + 80 : 0);
      const y = old ? old.y * 1.3 : (mates.length ? mates[0].y : 0);
      g.nodes.push({ charId: id, x, y, fam: fam.id });
    });
    Store.commit(b);
    const memberNow = () => [...new Set(famNodes().map(n => n.charId).concat((w.links || []).filter(l => l.type === 'character').map(l => l.id)))].filter(valid);

    let m = null;
    const sync = () => { const now = memberNow(); opts.onChange && opts.onChange(now); return now; };
    const body = h('div.fam-board');
    const sub = () => { const n = memberNow().length; return n === 1 ? '1 miembro' : n + ' miembros'; };
    m = UI.modal({
      title: 'Árbol genealógico · ' + (fam.title || fam.name || 'Familia'), sub: sub(), size: 'wide', cls: 'fam-modal',
      body,
      footer: [h('span.fam-hint.left', icon('info'), 'Haz clic en una tarjeta para ver sus botones +. Arrástralas para ordenarlas: el orden se ve también en Conexiones.'),
        h('button.btn.ghost', { onclick: () => { sync(); m.close(); App.go({ name: 'characters', bookId: b.id, tab: 'connections', graph: g.id }); } }, icon('git-fork'), 'Ver en Conexiones'),
        h('button.btn.primary', { onclick: () => { sync(); Store.commit(b); opts.onSave && opts.onSave(); m.close(); } }, 'Guardar')],
      onClose: () => { sync(); opts.onClose && opts.onClose(); }
    });
    // Misma pizarra que Conexiones, limitada a esta familia
    Views.connections.render(body, { bookId: b.id }, { famId: fam.id, graph: g, onNavigate: () => { sync(); m.close(); } });
    // El subtítulo sigue el número de miembros
    const mo = new MutationObserver(() => { const s = m.box.querySelector('.modal-head .sub'); if (s) s.textContent = sub(); });
    mo.observe(body, { childList: true, subtree: true });
    U.refreshIcons(m.box);
  }
  const coverPlaceholder = (b, c) => h('div.cover-ph', icon(catOf(b, c)?.icon || 'image-plus'), h('span', 'Añadir portada'));

  function saveAsTemplate(b, c) {
    UI.prompt('Guardar como plantilla', { value: (c.name || c.title || 'Entrada') + ' (plantilla)', label: 'Nombre de la plantilla' }).then(name => {
      if (!name) return;
      const cat = catOf(b, c);
      Store.data.templates.push({ id: U.uid(), name, kind: 'wiki', v2: true, categoryKey: cat?.key || '', categoryId: cat?.id || '', icon: cat?.icon || 'file', description: 'Plantilla personalizada', fields: [], sections: blankSections(c.sections) });
      Store.commit(); UI.sound('success'); UI.toast('Plantilla guardada en “Mis plantillas”');
    });
  }

  /* ---------- Exportar / importar ---------- */
  const download = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); a.remove(); };
  async function toDataUrl(src) {
    if (!src) return null;
    if (src.startsWith('data:')) return src;
    try { const blob = await (await fetch(src)).blob(); return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(blob); }); } catch { return null; }
  }
  const fileBase = (b, list) => (list.length === 1 ? (list[0].title || 'entrada') : `wiki-${b.title}`).replace(/[\\/:*?"<>|]/g, '');
  async function exportAs(b, list, kind) {
    if (!list.length) return UI.toast('No hay entradas para exportar', 'err');
    if (kind === 'json') {
      const out = [];
      for (const w of list) { const x = JSON.parse(JSON.stringify(w)); x.image = await toDataUrl(w.image); x.categoryKey = catOf(b, w)?.key || ''; x.categoryName = catOf(b, w)?.name || ''; out.push(x); }
      download(new Blob([JSON.stringify({ type: 'worldforge-wiki', entries: out }, null, 2)], { type: 'application/json' }), fileBase(b, list) + '.json');
      return UI.toast(list.length === 1 ? 'Entrada exportada' : `${list.length} entradas exportadas`);
    }
    // PDF y Word: mismo documento que las fichas de personaje
    const docs = list.map(w => ({ name: w.title || 'Sin título', role: [catOf(b, w)?.name, w.type].filter(Boolean).join(' · '), image: w.image, sections: w.sections, pages: w.pages, tags: [] }));
    if (kind === 'word') { download(await Views.characters.wordBlob(b, docs), fileBase(b, list) + '.doc'); return UI.toast('Documento de Word exportado'); }
    const res = await window.native.exportPdf(await Views.characters.sheetsHtml(b, docs), fileBase(b, list) + '.pdf');
    if (res?.ok) UI.toast('PDF exportado'); else if (res?.error) UI.toast('No se pudo crear el PDF', 'err');
  }
  function downloadMenu(b, anchor, list) {
    UI.menu(anchor, [
      { label: 'JSON (para importar)', icon: 'file-json', onclick: () => exportAs(b, list(), 'json') },
      { label: 'PDF', icon: 'file-text', onclick: () => exportAs(b, list(), 'pdf') },
      { label: 'Word (.doc)', icon: 'file-type', onclick: () => exportAs(b, list(), 'word') }
    ], { plain: true, align: 'right', title: 'Descargar' });
  }
  async function importEntries(b, s, done) {
    const [f] = await U.pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list = Array.isArray(data) ? data : data.entries || (data.title ? [data] : []);
      let n = 0;
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const cat = b.wikiCategories.find(c => c.key && c.key === raw.categoryKey) || b.wikiCategories.find(c => c.name === raw.categoryName) || b.wikiCategories.find(c => c.id === s.cat) || b.wikiCategories[0];
        const w = { ...raw, id: U.uid(), categoryId: cat.id, groupId: null, links: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        delete w.categoryKey; delete w.categoryName;
        if (typeof w.image === 'string' && w.image.startsWith('data:')) {
          try { const blob = await (await fetch(w.image)).blob(); w.image = await window.native.saveMedia(await blob.arrayBuffer(), (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')); } catch { }
        }
        Store.upgradeWiki(w); b.wiki.push(w); n++;
      }
      Store.commit(b); UI.toast(`${n} entradas importadas`); done();
    } catch { UI.toast('El archivo no es una entrada de wiki válida', 'err'); }
  }

  /* ---------- Categorías ---------- */
  function openCategory(b, cat, onDone) {
    const isNew = !cat;
    const c = cat ? { ...cat } : { id: U.uid(), name: '', icon: 'sparkles', key: '' };
    const name = h('input', { value: c.name, placeholder: 'ej. Deidades, Idiomas, Ciencias prohibidas' });
    const icons = h('div.row.wrap', { style: { gap: '6px' } });
    const renderIcons = () => {
      icons.innerHTML = '';
      for (const ic of Store.CATEGORY_ICONS) icons.appendChild(h('button.btn.icon.sm' + (c.icon === ic ? '.primary' : ''), { title: ic, onclick: () => { c.icon = ic; renderIcons(); } }, icon(ic)));
      U.refreshIcons(icons);
    };
    renderIcons();
    const count = cat ? b.wiki.filter(w => w.categoryId === cat.id).length : 0;
    const m = UI.modal({
      title: isNew ? 'Nueva categoría' : 'Editar categoría',
      body: h('div.stack', h('label.field', h('span', 'Nombre'), name), h('div.field', h('span.small', { style: { fontWeight: 600 } }, 'Icono'), icons)),
      footer: [
        !isNew && h('button.btn.danger.left', { onclick: async () => {
          if (b.wikiCategories.length <= 1) { UI.toast('Debe quedar al menos una categoría', 'err'); return; }
          const rest = b.wikiCategories.filter(x => x.id !== cat.id);
          const msg = count ? `La categoría "${cat.name}" tiene ${count} entradas; se moverán a "${rest[0].name}".` : `Se eliminará la categoría "${cat.name}".`;
          if (!(await UI.confirm(msg, { title: '¿Eliminar categoría?' }))) return;
          b.wiki.forEach(w => { if (w.categoryId === cat.id) w.categoryId = rest[0].id; });
          b.wikiCategories = rest;
          Store.commit(b); m.close(); state[b.id].cat = 'all'; onDone();
        } }, icon('trash-2'), 'Eliminar'),
        h('button.btn', { onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: () => {
          c.name = name.value.trim() || 'Categoría';
          if (isNew) b.wikiCategories.push(c); else Object.assign(cat, c);
          Store.commit(b); UI.sound('create'); m.close(); onDone();
        } }, 'Guardar')
      ]
    });
  }

  /* ---------- Entradas ---------- */
  function createEntry(b, cat, sections) {
    const s = state[b.id];
    const w = {
      id: U.uid(), categoryId: cat.id, title: '', type: '', image: null, v: 2, sections, pages: [], tags: [], links: [], groupId: s?.group && s.group !== 'none' ? s.group : null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), _new: true
    };
    b.wiki.push(w);
    if (s) s.picking = false;
    UI.sound('create');
    App.go({ name: 'wiki', bookId: b.id, id: w.id });
  }
  async function removeEntry(b, w, done) {
    if (!(await UI.confirm(`Se eliminará “${w.title || 'Sin título'}” de la wiki.`, { title: '¿Eliminar entrada?' }))) return;
    b.wiki.splice(b.wiki.indexOf(w), 1);
    for (const { ev } of Store.allEvents(b)) ev.wikiLinks = (ev.wikiLinks || []).filter(id => id !== w.id);
    for (const x of b.wiki) x.links = (x.links || []).filter(l => l.id !== w.id);
    Store.commit(b); UI.sound('delete'); done();
  }
  function duplicate(b, w, done) {
    const copy = JSON.parse(JSON.stringify(w)); copy.id = U.uid(); copy.title = (w.title || 'Sin título') + ' (copia)'; copy.createdAt = copy.updatedAt = new Date().toISOString();
    b.wiki.splice(b.wiki.indexOf(w) + 1, 0, copy); Store.commit(b); UI.sound('create'); done();
  }

  /** Al volver del editor de grupos se muestra la vista de grupos; al guardar una plantilla, el selector abierto. */
  const showGroups = b => { const s = (state[b.id] ||= {}); s.mode = 'groups'; s.group = null; };
  const openPicker = b => { const s = (state[b.id] ||= {}); s.picking = true; s.mode = s.mode === 'groups' ? 'all' : (s.mode || 'all'); };

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    b.wikiGroups ||= [];
    b.wiki.forEach(Store.upgradeWiki);
    const s = (state[b.id] ||= {});
    Object.assign(s, { cat: s.cat || 'all', q: s.q ?? '', sort: s.sort || 'recent', mode: ['all', 'entries', 'groups'].includes(s.mode) ? s.mode : 'all', group: s.group ?? null, type: s.type || '', picking: !!s.picking, sideOpen: s.sideOpen ?? true });
    if (route.group === 'new' || route.editGroup) return Views.characters.groupEditor(view, b, route.group, { wiki: true, cat: route.cat && route.cat !== 'all' ? route.cat : null });
    if (route.template) {
      const tpl = route.template === 'new' ? null : Store.data.templates.find(t => t.id === route.template);
      if (route.template !== 'new' && !tpl) { route.template = null; return render(view, route); }
      const cat = b.wikiCategories.find(x => x.key === (tpl?.categoryKey ?? route.cat)) || b.wikiCategories.find(x => x.id === route.cat);
      if (cat) route.cat = cat.id;
      const blocks = tpl ? (myTemplates().find(x => x.id === tpl.id)?.blocks || []) : [];
      const pseudo = { id: 'tpl-' + (tpl?.id || 'new'), name: tpl?.name || '', categoryId: cat?.id, image: null, sections: Store.cloneSections(blocks), tags: [], pages: [] };
      return Views.characters.sheet(view, b, pseudo, route, { tpl, wiki: true });
    }
    if (route.id) {
      const w = b.wiki.find(x => x.id === route.id);
      if (w) return Views.characters.sheet(view, b, w, route, { wiki: true });
    }
    if (s.cat !== 'all' && !b.wikiCategories.some(c => c.id === s.cat)) s.cat = 'all';

    const side = h('aside.wk-side');
    const content = h('div.wk-content');
    const curCat = () => b.wikiCategories.find(c => c.id === s.cat) || null;
    const catGroups = () => b.wikiGroups.filter(g => s.cat === 'all' || g.categoryId === s.cat);
    const setCat = id => { s.cat = id; s.type = ''; s.picking = false; rerender(); };

    const renderSide = () => {
      side.innerHTML = '';
      side.append(h('div.wk-side-in',
        h('div.row.between', { style: { marginBottom: '10px', padding: '0 4px' } }, h('h3', 'Categorías'),
          h('button.btn.icon.sm.ghost', { title: 'Nueva categoría', onclick: () => openCategory(b, null, rerender) }, icon('folder-plus'))),
        h('div.cat-row' + (s.cat === 'all' ? '.active' : ''), { onclick: () => setCat('all') }, icon('library'), 'Todas', h('span.count', b.wiki.length)),
        b.wikiCategories.map(c => h('div.cat-row' + (s.cat === c.id ? '.active' : ''), { onclick: () => setCat(c.id) },
          icon(c.icon || 'folder'), h('span.grow', c.name), h('span.count', b.wiki.filter(w => w.categoryId === c.id).length),
          h('span.act', h('button.btn.icon.sm.ghost', { title: 'Editar categoría', onclick: e => { e.stopPropagation(); openCategory(b, c, rerender); } }, icon('pencil')))))));
      U.refreshIcons(side);
    };

    const filtered = () => {
      const nq = U.normalize(s.q);
      const list = b.wiki.filter(w => (s.cat === 'all' || w.categoryId === s.cat) && (!s.type || w.type === s.type) && (!s.group || w.groupId === s.group)
        && (!nq || U.normalize([w.title, w.type, summaryOf(w), ...(w.sections || []).flatMap(x => (x.items || []).map(i => i.value + ' ' + (i.tags || []).join(' ')))].join(' ')).includes(nq)));
      const by = { az: (x, y) => (x.title || '').localeCompare(y.title || ''), za: (x, y) => (y.title || '').localeCompare(x.title || ''),
        recent: (x, y) => String(y.updatedAt || '').localeCompare(String(x.updatedAt || '')), old: (x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || '')) };
      return list.sort(by[s.sort] || by.recent);
    };

    /* Tarjeta de alta: igual que en Personajes (en blanco, plantilla, crear plantilla y Mis plantillas) */
    const newCard = () => {
      if (!s.picking) return h('div.char-new.wk-new', { onclick: () => { s.picking = true; drawContent(); } }, h('div.plus', icon('plus')), 'Inscribir Nueva Nota');
      const cat = curCat();
      const base = cat || b.wikiCategories[0];
      const mine = myTemplates(cat || null);
      const makeTpl = () => h('div.choice.make-tpl', { title: 'Diseña una plantilla con las secciones y campos que quieras', onclick: () => App.go({ name: 'wiki', bookId: b.id, template: 'new', cat: base?.key || base?.id }) }, icon('layout-template'), 'Crear plantilla');
      return h('div.char-new.wk-new.open', { style: { cursor: 'default', justifyContent: 'flex-start' } },
        h('div.wk-new-top', h('button.icon-btn', { title: 'Cerrar', onclick: () => { s.picking = false; drawContent(); } }, icon('x'))),
        h('div.choices' + (cat && catChoices(cat).length < 2 ? '.three' : '.many'),
          h('div.choice' + (cat && !cat.key ? '.wide' : ''), { onclick: () => createEntry(b, base, [{ id: U.uid(), type: 'text', title: base?.key === 'families' ? 'Historia' : 'Resumen', content: '' }]) }, icon('file-plus'), 'En blanco'),
          !cat && makeTpl(),
          (cat ? [cat] : b.wikiCategories).filter(c => c.key).flatMap(c => catChoices(c).map(o => h('div.choice', { title: o.title, onclick: () => createEntry(b, c, o.make()) }, icon(o.icon), o.label))),
          cat && makeTpl()),
        mine.length ? h('div', { style: { width: '100%' } },
          h('div.lbl', { style: { textAlign: 'center', margin: '6px 0 8px' } }, 'Mis plantillas'),
          h('div.stack.my-tpls', { style: { gap: '6px' } }, mine.map(t => h('div.choice.tpl-row', { onclick: () => createEntry(b, cat || b.wikiCategories.find(c => c.key === t.categoryKey) || base, blankSections(t.blocks)) },
            icon(t.icon || 'layout-template'), h('b.grow', t.name),
            h('button.tpl-act', { title: 'Editar plantilla', onclick: e => { e.stopPropagation(); App.go({ name: 'wiki', bookId: b.id, template: t.id }); } }, icon('pencil')),
            h('button.tpl-act', { title: 'Eliminar plantilla', onclick: async e => {
              e.stopPropagation();
              if (!(await UI.confirm(`Se eliminará la plantilla “${t.name}”. Las entradas creadas con ella no cambian.`, { title: '¿Eliminar plantilla?' }))) return;
              Store.data.templates = Store.data.templates.filter(x => x.id !== t.id); Store.commit(); UI.sound('delete'); drawContent();
            } }, icon('trash-2')))))) : null);
    };
    const entryCard = w => {
      const cat = catOf(b, w);
      const sum = summaryOf(w);
      return h('div.wk-card.wk-entry' + ((w.tags || []).some(id => Store.tag(id)) ? '.has-tags' : ''), { onclick: e => { if (!e.target.closest('button')) App.go({ name: 'wiki', bookId: b.id, id: w.id }); } },
        h('div.wk-top',
          h('div.wk-pol', h('div.img', { style: { backgroundImage: U.bg(w.image) } }, !w.image && icon(cat?.icon || 'image'))),
          h('div.wk-head', h('h3', { title: w.title || '' }, w.title || 'Sin título'), h('div.wk-meta', [cat?.name, w.type].filter(Boolean).join(' · ')))),
        h('div.wk-sum-lbl', cat?.key === 'families' ? 'Historia' : 'Resumen'),
        h('p.wk-sum' + (sum ? '' : '.empty'), sum || 'Sin contenido todavía.'),
        (w.tags || []).some(id => Store.tag(id)) && h('div.wk-tags', (w.tags || []).map(id => Store.tag(id)).filter(Boolean).map(t => h('span.wk-tag', { style: { color: t.color, borderColor: t.color + '55', background: t.color + '12' } }, '# ' + t.name))),
        h('div.wk-acts',
          h('button', { title: 'Editar', onclick: () => App.go({ name: 'wiki', bookId: b.id, id: w.id }) }, icon('square-pen')),
          h('button', { title: 'Duplicar', onclick: () => duplicate(b, w, drawContent) }, icon('copy')),
          h('button', { title: 'Eliminar', onclick: () => removeEntry(b, w, rerender) }, icon('trash-2'))));
    };
    const groupCell = g => h('div.group-cell',
      Views.characters.folder(b, g, () => { s.group = g.id; s.picking = false; UI.sound('page'); drawContent(); }, true),
      h('button.btn.sm.edit-g', { title: 'Editar grupo', onclick: e => { e.stopPropagation(); App.go({ name: 'wiki', bookId: b.id, group: g.id, editGroup: true }); } }, icon('pencil')));

    function drawContent() {
      content.innerHTML = '';
      const nq = U.normalize(s.q);
      const grp = s.group && b.wikiGroups.find(g => g.id === s.group);
      if (s.group && !grp) s.group = null;
      if (grp) {
        const n = b.wiki.filter(w => w.groupId === grp.id).length;
        content.appendChild(h('div.group-crumbs',
          h('div.gc-row',
            h('button.gc-back', { onclick: () => { s.group = null; UI.sound('page'); drawContent(); } }, icon('arrow-left'), s.mode === 'groups' ? 'Volver a los grupos' : 'Volver a todo'),
            h('span.gc-sep'),
            h('span.gc-thumb', { style: grp.image ? { backgroundImage: U.bg(grp.image) } : { backgroundColor: grp.folder, color: grp.accent } }, !grp.image && icon(grp.icon || 'folder')),
            h('h2.gc-name', grp.name || 'Sin nombre'),
            h('span.gc-count', n === 1 ? '1 entrada' : n + ' entradas')),
          grp.description && h('p.gc-desc', grp.description)));
      }
      if (s.mode === 'groups' && !grp) {
        const groups = catGroups().filter(g => !nq || U.normalize(g.name + ' ' + (g.description || '')).includes(nq));
        content.appendChild(h('div.char-grid.wk-grid',
          h('div.char-new', { onclick: () => App.go({ name: 'wiki', bookId: b.id, group: 'new', cat: s.cat }) }, h('div.plus', icon('folder-plus')), 'Crear grupo'),
          groups.map(groupCell)));
      } else {
        const list = filtered();
        const groups = s.mode === 'all' && !grp ? catGroups().filter(g => !nq || U.normalize(g.name + ' ' + (g.description || '')).includes(nq)) : [];
        content.appendChild(h('div.char-grid.wk-grid', !s.q && newCard(), groups.map(groupCell), list.map(entryCard)));
        if (!list.length && !groups.length && (s.q || s.type)) content.appendChild(h('p.small.muted.italic', { style: { marginTop: '12px' } }, 'Ninguna entrada coincide con la búsqueda.'));
      }
      U.refreshIcons(content);
    }

    const toolsEl = h('div.wk-tools');
    function drawTools() {
      toolsEl.innerHTML = '';
      const search = h('input', { placeholder: 'Buscar…', value: s.q, oninput: U.debounce(e => { s.q = e.target.value; drawContent(); }, 200) });
      const filterBtn = h('button.wk-tool' + (s.type ? '.on' : ''), { title: 'Filtrar por tipo' }, icon('filter'));
      filterBtn.onclick = () => {
        const cats = curCat() ? [curCat()] : b.wikiCategories;
        const types = [...new Set([...cats.flatMap(typesOf), ...b.wiki.filter(w => cats.some(c => c.id === w.categoryId)).map(w => w.type).filter(Boolean)])];
        UI.menu(filterBtn, [{ label: 'Todos los tipos', icon: 'layers', sel: !s.type, onclick: () => { s.type = ''; drawTools(); drawContent(); } }, '-',
          ...types.map(t => ({ label: t, icon: 'tag', sel: s.type === t, onclick: () => { s.type = t; drawTools(); drawContent(); } }))], { plain: true, title: 'Tipo' });
      };
      const sortBtn = h('button.wk-tool', { title: 'Ordenar' }, icon('arrow-up-down'));
      sortBtn.onclick = () => UI.menu(sortBtn, [['recent', 'Editadas recientemente', 'clock'], ['old', 'Más antiguas primero', 'history'], ['az', 'Título (A–Z)', 'arrow-down-a-z'], ['za', 'Título (Z–A)', 'arrow-up-z-a']]
        .map(([v, l, ic]) => ({ label: l, icon: ic, sel: s.sort === v, onclick: () => { s.sort = v; drawContent(); } })), { plain: true, title: 'Ordenar' });
      const viewBtn = (k, ic, title) => h('button' + (s.mode === k ? '.on' : ''), { title, onclick: () => { s.mode = k; s.group = null; s.picking = false; drawTools(); drawContent(); } }, icon(ic));
      const dlBtn = h('button.wk-tool', { title: 'Descargar (JSON, PDF o Word)' }, icon('download'));
      dlBtn.onclick = () => downloadMenu(b, dlBtn, filtered);
      toolsEl.append(
        h('label.wk-search', icon('search'), search),
        filterBtn, sortBtn,
        h('div.wk-views', viewBtn('all', 'layout-grid', 'Ver todo: grupos y entradas'), viewBtn('entries', 'users', 'Entradas'), viewBtn('groups', 'folder', 'Grupos')),
        h('button.wk-tool', { title: 'Cargar entradas (JSON)', onclick: () => importEntries(b, s, rerender) }, icon('upload')),
        dlBtn);
      U.refreshIcons(toolsEl);
    }

    const catBar = h('div.wk-catbar');
    const MAX_CATS = 10;
    const drawCatBar = () => {
      catBar.innerHTML = '';
      const many = b.wikiCategories.length > MAX_CATS;
      catBar.classList.toggle('scrolls', many);
      const track = h('div.wk-cat-track',
        h('button' + (s.cat === 'all' ? '.on' : ''), { title: 'Todas', onclick: () => { if (!track._dragged) setCat('all'); } }, icon('library')),
        b.wikiCategories.map(c => h('button' + (s.cat === c.id ? '.on' : ''), { title: c.name, onclick: () => { if (!track._dragged) setCat(c.id); } }, icon(c.icon || 'folder'))));
      const step = () => track.clientWidth - 40;
      const arrows = () => { if (!many) return; prev.disabled = track.scrollLeft <= 2; next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2; };
      const prev = h('button.wk-cat-arrow', { title: 'Anteriores', onclick: () => { track.scrollLeft = Math.max(0, track.scrollLeft - step()); arrows(); } }, icon('chevron-left'));
      const next = h('button.wk-cat-arrow', { title: 'Siguientes', onclick: () => { track.scrollLeft = track.scrollLeft + step(); arrows(); } }, icon('chevron-right'));
      // Clic y arrastrar sobre la barra para desplazarla (también con el dedo)
      track.addEventListener('mousedown', e => {
        if (!many || e.button !== 0) return;
        e.preventDefault();
        const sl = track.scrollLeft; track._dragged = false;
        UI.dragMove(e, { onMove: dx => { if (Math.abs(dx) > 4) { track._dragged = true; track.classList.add('dragging'); } track.scrollLeft = sl - dx; }, onEnd: () => { track.classList.remove('dragging'); setTimeout(() => { track._dragged = false; }, 0); } });
      });
      track.addEventListener('scroll', arrows);
      catBar.append(many ? prev : null, track, many ? next : null);
      U.refreshIcons(catBar);
      // La categoría elegida queda a la vista
      requestAnimationFrame(() => { track.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); arrows(); });
    };

    function rerender() { renderSide(); drawCatBar(); drawTools(); drawContent(); }

    // Barra lateral plegable con flecha (como en Conexiones)
    const layout = h('div.wk-layout' + (s.sideOpen ? '' : '.collapsed'));
    const toggle = h('button.wk-side-toggle', { title: s.sideOpen ? 'Ocultar categorías' : 'Mostrar categorías', onclick: () => {
      s.sideOpen = !s.sideOpen; layout.classList.toggle('collapsed', !s.sideOpen);
      toggle.title = s.sideOpen ? 'Ocultar categorías' : 'Mostrar categorías'; UI.sound('click');
    } }, icon('chevron-left'));
    view.classList.add('flush');
    layout.append(side, toggle, h('div.wk-main',
      h('div.wk-head-row', UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Wiki' }], title: 'Wiki', help: 'wiki' }), catBar),
      toolsEl, content));
    view.appendChild(layout);
    rerender();
  }

  return {
    render, identity, isFamily, familyView, ensureTypeSelectors, coverPlaceholder, downloadMenu, defaultSections, CAT, showGroups, openPicker,
    crumbs: r => [{ label: Store.book(r.bookId)?.title, route: { name: 'book', bookId: r.bookId } }, { label: 'Wiki' }]
  };
})();
