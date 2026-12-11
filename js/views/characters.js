/* PERSONAJES: registro de fichas, grupos, editor de ficha y línea de tiempo */
'use strict';
(window.Views ||= {}).characters = (() => {
  const { h, icon } = U;
  const ROLES = ['Protagonista', 'Antagonista', 'Personaje secundario', 'Mentor', 'Aliado', 'Interés amoroso', 'Divinidad', 'Extra'];
  const SORTS = [['created', 'Fecha de creación (recientes primero)'], ['created-old', 'Fecha de creación (antiguos primero)'], ['manual', 'Manual'], ['az', 'Nombre A-Z'], ['za', 'Nombre Z-A'], ['recent', 'Edición reciente'], ['role', 'Rol']];
  const GROUP_PRESETS = [
    { key: 'pergamino', name: 'Pergamino', folder: '#F9F4E8', accent: '#C2410C', title: '#9C4221', desc: '#2C1810' },
    { key: 'real', name: 'Real', folder: '#2E2A5C', accent: '#F2C94C', title: '#F2C94C', desc: '#E8E4F7' },
    { key: 'bosque', name: 'Bosque', folder: '#22402E', accent: '#7BC86C', title: '#BFE3A8', desc: '#E3F1DA' },
    { key: 'brasa', name: 'Brasa', folder: '#5A1E1E', accent: '#F2994A', title: '#F7C59F', desc: '#F6E2D3' },
    { key: 'oceano', name: 'Océano', folder: '#1E3A5F', accent: '#38BDF8', title: '#BAE6FD', desc: '#E0F2FE' },
    { key: 'sombra', name: 'Sombra', folder: '#2B2B2E', accent: '#A78BFA', title: '#DDD6FE', desc: '#E7E5E4' },
    { key: 'rosa', name: 'Rosa', folder: '#FCE7F3', accent: '#DB2777', title: '#9D174D', desc: '#500724' },
    { key: 'arena', name: 'Arena', folder: '#FEF3C7', accent: '#D97706', title: '#92400E', desc: '#451A03' }
  ];
  const PATTERNS = ['', 'dots', 'diag', 'grid', 'circles', 'cross', 'zigzag', 'stars', 'checks'];
  const state = {};
  const st = b => (state[b.id] ||= { q: '', roles: [], tags: [], genders: [], species: [], sort: 'created', view: 'all', tab: 'registro', groupId: null, newOpen: false });

  /* ---------- Utilidades ---------- */
  const age = c => Store.findAttr(c, 'Edad')?.value;
  const story = c => U.stripHtml(Store.findText(c, 'Historia de fondo', 'Trasfondo', 'Descripción')?.content || c.summary || (c.sections || []).find(s => s.type === 'text' && s.content)?.content || '').trim();
  const traits = c => Store.findAttr(c, 'Rasgos')?.tags || [];
  const attrVal = (c, l) => { const a = Store.findAttr(c, l); return a ? (a.kind === 'tags' ? a.tags.join(', ') : a.value) : ''; };

  function createCharacter(b, template, extra = {}) {
    const c = {
      id: U.uid(), name: '', role: 'Protagonista', image: null, summary: '', color: UI.PALETTE[b.characters.length % UI.PALETTE.length],
      fields: [], sections: template ? Store.cloneSections(template.sections) : [], tags: [], alias: [], relations: [], groupId: st(b).groupId || null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), _new: true, ...extra
    };
    b.characters.push(c);
    Store.commit(b);
    UI.sound('create');
    App.go({ name: 'characters', bookId: b.id, id: c.id });
  }

  const download = (blob, name) => {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  };
  /** JSON con la imagen del personaje incrustada, para que viaje con la ficha. */
  async function exportCharacters(b, list) {
    const out = [];
    for (const c of list) {
      const x = JSON.parse(JSON.stringify(c));
      x.image = await toDataUrl(c.image);
      out.push(x);
    }
    download(new Blob([JSON.stringify({ type: 'worldforge-characters', characters: out }, null, 2)], { type: 'application/json' }), fileBase(b, list) + '.json');
    UI.toast(list.length === 1 ? 'Ficha exportada' : `${list.length} fichas exportadas`);
  }
  async function importCharacters(b) {
    const [f] = await U.pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list = data.characters || (Array.isArray(data) ? data : [data]);
      let n = 0;
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const c = { ...raw, id: U.uid(), relations: [], groupId: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        // La imagen incrustada se guarda en la carpeta de medios
        if (typeof c.image === 'string' && c.image.startsWith('data:')) {
          try {
            const blob = await (await fetch(c.image)).blob();
            c.image = await window.native.saveMedia(await blob.arrayBuffer(), (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg'));
          } catch { /* se queda incrustada */ }
        }
        Store.upgradeCharShape(c); c.tags ||= []; c.alias ||= [];
        b.characters.push(c); n++;
      }
      Store.commit(b); UI.toast(`${n} personajes importados`); App.refresh();
    } catch (e) { UI.toast('El archivo no es una ficha válida', 'err'); }
  }

  /* ---------- Exportar: JSON, PDF o Word ---------- */
  const esc = U.esc;
  async function toDataUrl(src) {
    if (!src) return null;
    if (src.startsWith('data:')) return src;
    try {
      const blob = await (await fetch(src)).blob();
      return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(blob); });
    } catch { return null; }
  }
  /**
   * Documento HTML con las fichas (PDF y Word). Diseño: imagen a la izquierda y, a su lado,
   * nombre, rol, alias y las dos primeras secciones; el resto debajo a todo el ancho.
   * imgRef(dataUrl) devuelve el src a usar (en Word se sustituye por un archivo adjunto).
   */
  async function sheetsHtml(b, list, imgRef = d => d) {
    const parts = [];
    for (const c of list) {
      const img = await toDataUrl(c.image);
      // Retrato encajado en un recuadro fijo (arriba a la izquierda), sin deformarlo
      let iw = 300, ih = 360;
      if (img) { const im = new Image(); im.src = img; try { await im.decode(); const k = Math.min(300 / im.naturalWidth, 360 / im.naturalHeight); iw = Math.round(im.naturalWidth * k); ih = Math.round(im.naturalHeight * k); } catch { } }
      const allSecs = [...(c.sections || []), ...(c.pages || []).flatMap(p => [{ type: 'pagebreak', title: p.name }, ...(p.sections || [])])];
      const rendered = [];
      for (const s of allSecs) {
        let out = '';
        if (s.type === 'pagebreak') out = `<h2 class="pg">${esc(s.title || 'Página')}</h2>`;
        else if (s.type === 'attrs') {
          const rows = (s.items || []).map(a => {
            const v = a.kind === 'tags' ? (a.tags || []).join(', ') : (a.value || '');
            return v ? `<tr><th>${esc(a.label || '')}</th><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>` : '';
          }).join('');
          if (rows) out = `<h3>${esc(s.title || 'Datos')}</h3><table class="attrs">${rows}</table>`;
        } else if (s.type === 'text' && s.content) out = `<h3>${esc(s.title || '')}</h3><div class="txt">${/<[a-z][\s\S]*>/i.test(s.content) ? U.sanitize(s.content) : esc(s.content).replace(/\n/g, '<br>')}</div>`;
        else if (s.type === 'quote' && s.content) out = `<blockquote>${esc(U.stripHtml(s.content))}</blockquote>`;
        else if (s.type === 'table' && s.rows?.length) out = `<h3>${esc(s.title || 'Tabla')}</h3><table class="grid">${s.cols?.length ? `<tr>${s.cols.map(x => `<th>${esc(x || '')}</th>`).join('')}</tr>` : ''}${s.rows.map(r => `<tr>${r.map(x => `<td>${esc(x || '')}</td>`).join('')}</tr>`).join('')}</table>`;
        else if ((s.type === 'image' && s.src) || (s.type === 'gallery' && s.images?.length)) {
          const srcs = [];
          for (const src of (s.type === 'image' ? [s.src] : s.images)) { const d = await toDataUrl(src); if (d) srcs.push(d); }
          if (srcs.length) out = `${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<p>${srcs.map(d => `<img src="${imgRef(d)}" width="${s.type === 'image' ? 320 : 150}" style="margin:0 8px 8px 0">`).join('')}</p>`;
        } else if (s.type === 'stats' && s.items?.length) out = `<h3>${esc(s.title || 'Estadísticas')}</h3><table class="attrs">${s.items.map(x => `<tr><th>${esc(x.label || '')}</th><td>${esc(String(x.value ?? ''))}</td></tr>`).join('')}</table>`;
        else if (s.type === 'members' && s.ids?.length) out = `<h3>${esc(s.title || 'Miembros')}</h3><div class="txt">${s.ids.map(id => b.characters.find(x => x.id === id)?.name).filter(Boolean).map(esc).join(', ')}</div>`;
        else if (s.type === 'doc' && s.src) out = `<h3>${esc(s.title || 'Documento')}</h3><p>Documento adjunto: <i>${esc(s.name || '')}</i></p>`;
        if (out) rendered.push(out);
      }
      if (!rendered.length && c.summary) rendered.push(`<p>${esc(c.summary)}</p>`);
      const rels = (c.relations || []).map(r => { const t = b.characters.find(x => x.id === r.targetId); return t ? `<tr><th>${esc(t.name || 'Sin nombre')}</th><td>${esc(Views.connections.typeOf(r).label)}</td></tr>` : ''; }).join('');
      if (rels) rendered.push(`<h3>Relaciones</h3><table class="attrs">${rels}</table>`);
      const side = rendered.slice(0, 2).join(''), rest = rendered.slice(2).join('');
      const ident = `<h1>${esc(c.name || 'Sin nombre')}</h1>${c.role ? `<div class="role">${esc(c.role)}</div>` : ''}${c.alias?.length ? `<div class="alias">Alias: ${esc(c.alias.join(', '))}</div>` : ''}`;
      parts.push(`<div class="sheet">
        <table class="head" width="100%"><tr>
          ${img ? `<td class="pic" width="320" valign="top"><div class="frame"><img src="${imgRef(img)}" width="${iw}" height="${ih}" style="width:${iw}px;height:${ih}px"></div></td>` : ''}
          <td class="info" valign="top">${ident}${side}</td>
        </tr></table>
        ${rest ? `<div class="rest">${rest}</div>` : ''}
      </div>`);
    }
    const css = `body{font-family:Georgia,'Times New Roman',serif;color:#2b211b;margin:0;padding:30px 34px}
      h1{font-family:Georgia,serif;font-size:28pt;margin:0 0 4px;line-height:1.1}
      h2.pg{font-size:16pt;margin:26pt 0 6pt;border-bottom:1px solid #d9cfc6;padding-bottom:4pt}
      h3{font-family:Arial,Helvetica,sans-serif;font-size:9pt;letter-spacing:2px;text-transform:uppercase;color:#a0472f;margin:20px 0 8px}
      .role{font-family:Arial,Helvetica,sans-serif;font-size:10pt;font-weight:bold;letter-spacing:2.5px;text-transform:uppercase;color:#a0472f;margin-top:2px}
      .alias{font-style:italic;color:#7a6a5e;margin-top:4px;font-size:12pt}
      table{border-collapse:collapse} .head{margin-bottom:10px} .head td{vertical-align:top}
      .pic{padding-right:28px;width:320px} .pic .frame{border:1.5px solid #222;padding:10px;background:#fff;text-align:center;display:inline-block} .pic img{display:block;margin:0 auto}
      .attrs th{text-align:left;font-family:Arial,Helvetica,sans-serif;font-size:9pt;font-weight:bold;color:#7a6a5e;padding:4px 18px 4px 0;vertical-align:top;white-space:nowrap}
      .attrs td{padding:4px 0;font-size:12pt}
      .grid td,.grid th{border:1px solid #d9cfc6;padding:4px 8px} .grid th{background:#f3ece6;font-family:Arial,sans-serif;font-size:9pt}
      blockquote{font-style:italic;border-left:3px solid #a0472f;margin:12px 0;padding:4px 14px}
      .txt{line-height:1.5;font-size:12pt} .rest{margin-top:16px}
      .sheet{page-break-after:always} .sheet:last-child{page-break-after:auto}`;
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(b.title)} · Personajes</title><style>${css}</style></head><body>${parts.join('')}</body></html>`;
  }
  const fileBase = (b, list) => (list.length === 1 ? (list[0].name || 'personaje') : `personajes-${b.title}`).replace(/[\\/:*?"<>|]/g, '');
  /** Word: documento MHTML (.doc) con las imágenes como archivos adjuntos, que Word muestra sin problemas. */
  async function wordBlob(b, list) {
    const imgs = [];
    const imgRef = d => {
      let i = imgs.findIndex(x => x.d === d);
      if (i < 0) { const m = /^data:([^;,]+)[^,]*,(.*)$/s.exec(d); if (!m) return d; i = imgs.push({ d, type: m[1], b64: d.includes(';base64,') ? m[2] : btoa(unescape(decodeURIComponent(m[2]))) }) - 1; }
      const ext = (imgs[i].type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
      return `image${String(i + 1).padStart(3, '0')}.${ext}`;
    };
    const html = await sheetsHtml(b, list, imgRef);
    const B = '----=_WorldforgePart';
    const wrap = s => s.replace(/.{1,76}/g, '$&\r\n');
    const htmlB64 = wrap(btoa(unescape(encodeURIComponent(html))));
    let mht = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/worldforge/fichas.htm\r\n\r\n${htmlB64}\r\n`;
    imgs.forEach((x, i) => {
      const ext = (x.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
      mht += `--${B}\r\nContent-Type: ${x.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/worldforge/image${String(i + 1).padStart(3, '0')}.${ext}\r\n\r\n${wrap(x.b64)}\r\n`;
    });
    mht += `--${B}--\r\n`;
    return new Blob([mht], { type: 'application/msword' });
  }
  async function exportAs(b, list, kind) {
    if (!list.length) return UI.toast('No hay fichas para exportar', 'err');
    if (kind === 'json') return exportCharacters(b, list);
    if (kind === 'word') {
      download(await wordBlob(b, list), fileBase(b, list) + '.doc');
      return UI.toast('Documento de Word exportado');
    }
    const res = await window.native.exportPdf(await sheetsHtml(b, list), fileBase(b, list) + '.pdf');
    if (res?.ok) UI.toast('PDF exportado'); else if (res?.error) UI.toast('No se pudo crear el PDF', 'err');
  }
  function downloadMenu(b, anchor, list) {
    UI.menu(anchor, [
      { label: 'JSON (para importar)', icon: 'file-json', onclick: () => exportAs(b, list(), 'json') },
      { label: 'PDF', icon: 'file-text', onclick: () => exportAs(b, list(), 'pdf') },
      { label: 'Word (.doc)', icon: 'file-type', onclick: () => exportAs(b, list(), 'word') }
    ], { plain: true, align: 'right', title: 'Descargar fichas' });
  }

  /* ---------- Tarjeta ---------- */
  function card(b, c, rerender, i = 0) {
    const tr = traits(c);
    const el = h('div.char-card', {
      dataset: { id: c.id },
      style: { '--tilt': (i % 2 ? 1.2 : -1.2) + 'deg', '--cc': c.color || 'var(--accent)' },
      onclick: e => { if (!e.target.closest('.acts')) App.go({ name: 'characters', bookId: b.id, id: c.id }); }
    },
      h('div.top',
        h('div.portrait', { style: { backgroundImage: U.bg(c.image) } }, !c.image && icon('user-round')),
        h('div', { style: { minWidth: 0, flex: 1 } },
          h('div.name', { title: c.name || '' }, c.name || 'Sin nombre'),
          h('div.role', c.role || ''),
          age(c) && h('div.age', 'Edad: ' + age(c)),
          h('div.row.wrap', { style: { gap: '5px' } }, (c.tags || []).map(id => Store.tag(id)).filter(Boolean).map(t => h('span.chip.paper.cc-tag', h('i.cc-tag-dot', { style: { background: t.color } }), t.name))),
          c.alias?.length ? h('div', h('div.mini-lbl', 'Alias:'), h('div.row.wrap', { style: { gap: '4px' } }, c.alias.map(a => h('span.chip.paper', a)))) : null)),
      story(c) ? h('div.story-wrap', h('div.mini-lbl', 'Historia de fondo'), h('div.story', story(c))) : h('div.grow'),
      tr.length ? h('div', h('div.mini-lbl', 'Rasgos:'), h('div.row.wrap.traits', tr.map(t => h('span.chip.paper', t)))) : null,
      h('div.acts',
        h('button', { title: 'Editar', onclick: () => App.go({ name: 'characters', bookId: b.id, id: c.id }) }, icon('square-pen')),
        h('button', { title: 'Duplicar', onclick: () => {
          const copy = JSON.parse(JSON.stringify(c)); copy.id = U.uid(); copy.name = (c.name || 'Personaje') + ' (copia)'; copy.relations = []; copy.createdAt = copy.updatedAt = new Date().toISOString();
          b.characters.splice(b.characters.indexOf(c) + 1, 0, copy); Store.commit(b); UI.sound('create'); rerender();
        } }, icon('copy')),
        h('button', { title: 'Eliminar', onclick: () => removeCharacter(b, c, rerender) }, icon('trash-2'))));
    return el;
  }

  async function removeCharacter(b, c, after) {
    if (!(await UI.confirm(`¿Eliminar a ${c.name || 'este personaje'}? Se quitará también de los eventos, relaciones y gráficos.`))) return;
    b.characters.splice(b.characters.indexOf(c), 1);
    for (const x of b.characters) x.relations = (x.relations || []).filter(r => r.targetId !== c.id);
    for (const { ev } of Store.allEvents(b)) ev.characters = (ev.characters || []).filter(id => id !== c.id);
    for (const g of b.graphs) g.nodes = g.nodes.filter(n => n.charId !== c.id);
    Store.commit(b); UI.sound('delete'); after();
  }

  function newCard(b) {
    const s = st(b);
    const tpls = Store.data.templates.filter(t => t.kind === 'character');
    const builtin = tpls.find(t => t.builtin);
    const mine = tpls.filter(t => !t.builtin);
    if (!s.newOpen) return h('div.char-new', { onclick: () => { s.newOpen = true; App.refresh(); } }, h('div.plus', icon('plus')), 'Nuevo Personaje');
    return h('div.char-new.open', { style: { cursor: 'default', justifyContent: 'flex-start' } },
      h('div.row', { style: { width: '100%', justifyContent: 'flex-end', marginBottom: '-6px' } }, h('button.icon-btn', { style: { width: '24px', height: '24px' }, onclick: () => { s.newOpen = false; App.refresh(); } }, icon('x'))),
      h('div.choices.three',
        h('div.choice', { onclick: () => createCharacter(b, null) }, icon('file-plus'), 'En blanco'),
        builtin && h('div.choice', { onclick: () => createCharacter(b, builtin) }, icon(builtin.icon || 'scroll-text'), builtin.name),
        h('div.choice.make-tpl', { title: 'Diseña una plantilla con las secciones y campos que quieras', onclick: () => App.go({ name: 'characters', bookId: b.id, template: 'new' }) }, icon('layout-template'), 'Crear plantilla')),
      mine.length ? h('div', { style: { width: '100%' } },
        h('div.lbl', { style: { textAlign: 'center', margin: '6px 0 8px' } }, 'Mis plantillas'),
        h('div.stack.my-tpls', { style: { gap: '6px' } }, mine.map(t => h('div.choice.tpl-row', { onclick: () => createCharacter(b, t) },
          icon(t.icon || 'user-round'), h('b.grow', t.name),
          h('button.tpl-act', { title: 'Editar plantilla', onclick: e => { e.stopPropagation(); App.go({ name: 'characters', bookId: b.id, template: t.id }); } }, icon('pencil')),
          h('button.tpl-act', { title: 'Eliminar plantilla', onclick: async e => {
            e.stopPropagation();
            if (!(await UI.confirm(`Se eliminará la plantilla “${t.name}”. Los personajes creados con ella no cambian.`, { title: '¿Eliminar plantilla?' }))) return;
            Store.data.templates = Store.data.templates.filter(x => x.id !== t.id); Store.commit(); UI.sound('delete'); App.refresh();
          } }, icon('trash-2')))))) : null);
  }

  /* ---------- Registro ---------- */
  function filtered(b) {
    const s = st(b);
    const q = U.normalize(s.q);
    let list = b.characters.filter(c => {
      if (s.groupId && c.groupId !== s.groupId) return false;
      if (q && !U.normalize([c.name, c.role, story(c), ...(c.alias || [])].join(' ')).includes(q)) return false;
      if (s.roles.length && !s.roles.includes(c.role)) return false;
      if (s.tags.length && !s.tags.some(t => traits(c).includes(t) || (c.tags || []).map(id => Store.tag(id)?.name).includes(t))) return false;
      if (s.genders.length && !s.genders.includes(attrVal(c, 'Género'))) return false;
      if (s.species.length && !s.species.includes(attrVal(c, 'Especie'))) return false;
      return true;
    });
    const ord = new Map(b.characters.map((x, i) => [x.id, i])), cre = x => (x.createdAt || '') + String(ord.get(x.id) ?? 0).padStart(6, '0');
    const by = { created: (a, c) => cre(c).localeCompare(cre(a)), 'created-old': (a, c) => cre(a).localeCompare(cre(c)), az: (a, c) => (a.name || '').localeCompare(c.name || ''), za: (a, c) => (c.name || '').localeCompare(a.name || ''),
      recent: (a, c) => (c.updatedAt || '').localeCompare(a.updatedAt || ''), role: (a, c) => ROLES.indexOf(a.role) - ROLES.indexOf(c.role) };
    if (by[s.sort]) list = [...list].sort(by[s.sort]);
    return list;
  }

  function filterPanel(b, anchor, rerender) {
    const s = st(b);
    const uniq = arr => [...new Set(arr.filter(Boolean))].sort((a, c) => a.localeCompare(c));
    const cols = [
      ['Rol', 'roles', uniq([...ROLES.filter(r => b.characters.some(c => c.role === r)), ...b.characters.map(c => c.role)])],
      ['Rasgos', 'tags', uniq([...b.characters.flatMap(traits), ...b.characters.flatMap(c => (c.tags || []).map(id => Store.tag(id)?.name))])],
      ['Género', 'genders', uniq(b.characters.map(c => attrVal(c, 'Género')))],
      ['Especie', 'species', uniq(b.characters.map(c => attrVal(c, 'Especie')))]
    ];
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      body.append(h('div.row.between', { style: { padding: '4px 10px 8px' } }, h('span.lbl.accent', 'Filtros'),
        h('button.link-btn', { onclick: () => { s.roles = []; s.tags = []; s.genders = []; s.species = []; draw(); rerender(); } }, 'Limpiar')),
        h('div.filter-pop', cols.map(([label, key, opts]) => h('div', h('div.lbl', { style: { marginBottom: '8px' } }, label),
          opts.length ? opts.map(o => h('label.opt', h('input', { type: 'checkbox', checked: s[key].includes(o), onchange: e => { e.target.checked ? s[key].push(o) : s[key].splice(s[key].indexOf(o), 1); rerender(); } }), o))
            : h('span.small.muted.italic', 'Sin datos')))));
    };
    draw();
    UI.popover(anchor, body);
  }

  function list(view, b) {
    const s = st(b);
    // Vistas: 'all' (grupos y personajes), 'chars' (solo personajes), 'groups' (solo grupos)
    if (s.view === 'grid') s.view = 'all';
    if (s.view === 'list') s.view = 'chars';
    const content = h('div');
    const rerender = () => {
      content.innerHTML = '';
      if (s.view === 'groups' && !s.groupId) content.appendChild(groupsGrid(b));
      else {
        const items = filtered(b);
        const grp = s.groupId && b.groups.find(g => g.id === s.groupId);
        if (grp) {
          // Migas del grupo: volver · miniatura · nombre · nº de personajes, y la descripción debajo
          const n = b.characters.filter(x => x.groupId === grp.id).length;
          content.appendChild(h('div.group-crumbs',
            h('div.gc-row',
              h('button.gc-back', { title: 'Volver a ' + (s.view === 'groups' ? 'los grupos' : 'todo'), onclick: () => { s.groupId = null; UI.sound('page'); App.refresh(); } }, icon('arrow-left'), 'Volver a todo'),
              h('span.gc-sep'),
              h('span.gc-thumb', { style: grp.image ? { backgroundImage: U.bg(grp.image) } : { backgroundColor: grp.folder, color: grp.accent } }, !grp.image && icon(grp.icon || 'folder')),
              h('h2.gc-name', grp.name || 'Sin nombre'),
              h('span.gc-count', n === 1 ? '1 personaje' : n + ' personajes')),
            grp.description && h('p.gc-desc', grp.description)));
        }
        const q = U.normalize(s.q);
        const groups = s.view === 'all' && !s.groupId ? b.groups.filter(g => !q || U.normalize(g.name + ' ' + (g.description || '')).includes(q)) : [];
        const grid = h('div.char-grid', !s.q && newCard(b), groups.map(g => groupCell(b, g)), items.map((c, i) => card(b, c, rerender, i)));
        if (s.sort === 'manual') enableReorder(b, grid, rerender);
        content.appendChild(grid);
        if (!items.length && !groups.length && s.q) content.appendChild(h('p.muted.italic', { style: { marginTop: '16px' } }, 'Sin resultados.'));
      }
      U.refreshIcons(content);
    };

    const filterBtn = h('button.tool-btn' + ((s.roles.length + s.tags.length + s.genders.length + s.species.length) ? '.on' : ''), { title: 'Filtros' }, icon('filter'));
    filterBtn.onclick = () => filterPanel(b, filterBtn, () => { filterBtn.classList.toggle('on', !!(s.roles.length + s.tags.length + s.genders.length + s.species.length)); rerender(); });
    const sortBtn = h('button.tool-btn', { title: 'Ordenar' }, icon('arrow-up-down'));
    sortBtn.onclick = () => UI.menu(sortBtn, SORTS.map(([k, l]) => ({ label: l, sel: s.sort === k, onclick: () => { s.sort = k; rerender(); } })), { title: 'Ordenar por' });
    const viewBtn = (k, ic, title) => h('button.tool-btn' + (s.view === k ? '.on' : ''), { title, onclick: () => { s.view = k; s.groupId = null; App.refresh(); } }, icon(ic));
    const dlBtn = h('button.tool-btn', { title: 'Descargar fichas visibles (JSON, PDF o Word)' }, icon('download'));
    dlBtn.onclick = () => downloadMenu(b, dlBtn, () => filtered(b));
    const shareBtn = h('button.icon-btn', { title: 'Exportar fichas' }, icon('external-link'));
    shareBtn.onclick = () => downloadMenu(b, shareBtn, () => filtered(b));

    view.appendChild(h('div.page.chars-page',
      UI.pageHead({ back: { name: 'book', bookId: b.id }, crumbs: [{ label: 'Fichas de Personajes' }], title: 'Fichas de Personajes', help: 'characters', actions: [shareBtn] }),
      h('div.toolbar.chars-toolbar',
        h('div.search-in', icon('search'), h('input', { placeholder: 'Buscar…', value: s.q, oninput: U.debounce(e => { s.q = e.target.value; rerender(); }, 150) })),
        filterBtn, sortBtn,
        h('div.tool-group', viewBtn('all', 'layout-grid', 'Ver todo: grupos y personajes'), viewBtn('chars', 'users', 'Solo personajes'), viewBtn('groups', 'folder', 'Grupos')),
        h('button.tool-btn', { title: 'Importar fichas (.json)', onclick: () => importCharacters(b) }, icon('upload')),
        dlBtn,
        UI.seg([{ value: 'registro', label: 'Registro' }, { value: 'conexiones', label: 'Conexiones' }], 'registro', v => { if (v === 'conexiones') App.go({ name: 'characters', bookId: b.id, tab: 'connections' }); }, 'solid')),
      content));
    rerender();
  }

  /** Grupo dentro de la cuadrícula de "Ver todo" */
  function groupCell(b, g) {
    const s = st(b);
    return h('div.group-cell',
      folder(b, g, () => { s.groupId = g.id; UI.sound('page'); App.refresh(); }),
      h('button.btn.sm.edit-g', { title: 'Editar grupo', onclick: e => { e.stopPropagation(); App.go({ name: 'characters', bookId: b.id, group: g.id, editGroup: true }); } }, icon('pencil')));
  }

  /** Reordenación manual arrastrando tarjetas */
  function enableReorder(b, grid, rerender) {
    let dragId = null;
    grid.querySelectorAll('.char-card').forEach(el => {
      el.draggable = true;
      el.addEventListener('dragstart', () => { dragId = el.dataset.id; el.style.opacity = '.4'; });
      el.addEventListener('dragend', () => { el.style.opacity = ''; });
      el.addEventListener('dragover', e => { if (dragId) e.preventDefault(); });
      el.addEventListener('drop', e => {
        e.preventDefault();
        const from = b.characters.findIndex(c => c.id === dragId), to = b.characters.findIndex(c => c.id === el.dataset.id);
        if (from < 0 || to < 0 || from === to) return;
        b.characters.splice(to, 0, b.characters.splice(from, 1)[0]);
        Store.commit(b); UI.sound('drop'); rerender();
      });
    });
  }

  /* ---------- Grupos ---------- */
  function folder(b, g, onclick, wiki = false) {
    if (!g.folder) { const p0 = GROUP_PRESETS[0]; Object.assign(g, { preset: p0.key, folder: p0.folder, accent: p0.accent, title: p0.title, desc: p0.desc, pattern: g.pattern || '', showImage: g.showImage ?? true, showPreview: g.showPreview ?? true, description: g.description || '' }); }
    // wiki: true (entradas de la Wiki), 'heights' (comparativas de Alturas) o false (personajes)
    const members = wiki === 'maps' ? (b.maps || []).filter(x => x.groupId === g.id).map(x => ({ id: x.id, name: x.name, image: x.thumb || null }))
      : wiki === 'heights' ? (b.heights || []).filter(x => x.groupId === g.id).map(x => ({ id: x.id, name: x.name, image: null }))
      : wiki ? b.wiki.filter(w => w.groupId === g.id).map(w => ({ id: w.id, name: w.title, image: w.image })) : b.characters.filter(c => c.groupId === g.id);
    const unit = wiki === 'maps' ? ['mapa', 'mapas'] : wiki === 'heights' ? ['comparativa', 'comparativas'] : wiki ? ['entrada', 'entradas'] : ['personaje', 'personajes'];
    // Carpeta: pestaña y lomo trasero en el color de acento; el icono va junto al nombre (si hay)
    return h('div.folder', { onclick, style: { '--fa': g.accent } },
      h('div.tab-top'), h('div.back'), h('div.paper'), h('div.paper.p2'),
      h('div.body.pattern-' + (g.pattern || 'none'), { style: { background: g.folder, color: g.desc, backgroundImage: '' } },
        h('div.gname', { style: { color: g.title } }, g.icon && h('span.gicon', { style: { color: g.accent } }, icon(g.icon)), h('span.gn', g.name || 'Sin nombre')),
        h('div.gdesc', g.description || 'Aún no se ha escrito ninguna crónica para este grupo.'),
        g.showImage !== false && h('div.gimg' + (g.image ? '.has' : ''), { style: { backgroundImage: U.bg(g.image) } }, !g.image && h('span', icon('camera'), ' Sin imagen')),
        h('div.gcount', { style: { color: g.accent } }, h('span', members.length === 1 ? '1 ' + unit[0] : `${members.length} ${unit[1]}`),
          g.showPreview !== false && members.length ? h('div.faces', members.slice(0, 6).map(c => h('span', { title: c.name, style: { backgroundImage: U.bg(c.image) } }, !c.image && U.initials(c.name))), members.length > 6 && h('span.more', '+' + (members.length - 6))) : null)));
  }

  /** Vista de grupos: "Crear grupo" primero y carpetas del mismo tamaño que las fichas. */
  function groupsGrid(b) {
    return h('div.char-grid',
      h('div.char-new', { onclick: () => App.go({ name: 'characters', bookId: b.id, group: 'new' }) }, h('div.plus', icon('folder-plus')), 'Crear grupo'),
      b.groups.map(g => groupCell(b, g)));
  }

  function groupEditor(view, b, gid, { wiki = false, cat = null, heights = false, maps = false } = {}) {
    view.className = 'flush-scroll';
    if (wiki) b.wikiGroups ||= [];
    if (heights) { b.heightGroups ||= []; b.heights ||= []; }
    if (maps) { b.mapGroups ||= []; b.maps ||= []; }
    const coll = maps ? b.mapGroups : heights ? b.heightGroups : wiki ? b.wikiGroups : b.groups;
    const items = maps ? b.maps : heights ? b.heights : wiki ? b.wiki : b.characters;
    const route = maps ? 'maps' : heights ? 'heights' : wiki ? 'wiki' : 'characters';
    const kind = maps ? 'maps' : heights ? 'heights' : wiki;
    const isMap = maps;
    const existing = gid !== 'new' && coll.find(g => g.id === gid);
    const p0 = GROUP_PRESETS[0];
    const g = existing ? JSON.parse(JSON.stringify(existing)) : { id: U.uid(), name: '', description: '', image: null, preset: p0.key, folder: p0.folder, accent: p0.accent, title: p0.title, desc: p0.desc, icon: null, pattern: '', showImage: true, showPreview: true };
    if (wiki && !existing && cat) g.categoryId = cat;
    const members = new Set(items.filter(c => c.groupId === g.id).map(c => c.id));
    // Cambios sin guardar
    let dirty = false;
    let saveBtn = null;
    const touch = () => { dirty = true; saveBtn?.classList.add('dirty'); };
    const preview = h('div');
    const nameIcon = h('span.gname-icon');
    const draw = (mark = true) => {
      if (mark) touch();
      preview.innerHTML = '';
      const f = folder(b, g, async () => { const src = await U.pickImage(); if (src) { g.image = src; draw(); } }, kind);
      preview.append(f, g.image ? h('button.btn.ghost.sm', { style: { marginTop: '10px', width: '100%' }, onclick: () => { g.image = null; draw(); } }, icon('image-off'), 'Quitar imagen') : '');
      // Icono elegido a la izquierda del nombre del grupo
      nameIcon.innerHTML = '';
      nameIcon.style.display = g.icon ? '' : 'none';
      nameIcon.style.color = g.accent;
      nameIcon.style.background = 'color-mix(in srgb, ' + g.accent + ' 14%, transparent)';
      if (g.icon) nameIcon.appendChild(icon(g.icon));
      U.refreshIcons(preview); U.refreshIcons(nameIcon);
    };
    const colors = h('div');
    const drawColors = () => {
      colors.innerHTML = '';
      const hexf = (key, label) => {
        const txt = h('input.hex', { value: g[key].toUpperCase(), onchange: e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value.trim())) { g[key] = e.target.value.trim(); g.preset = ''; drawColors(); draw(); } } });
        return h('label.field', h('span', label), h('div.hex-field', h('span.sw', { style: { background: g[key] } }, h('input', { type: 'color', value: g[key], oninput: e => { g[key] = e.target.value; g.preset = ''; txt.value = e.target.value.toUpperCase(); e.target.parentElement.style.background = e.target.value; draw(); } })), txt));
      };
      colors.append(
        h('div.preset-grid', GROUP_PRESETS.map(p => h('button.preset-btn' + (g.preset === p.key ? '.sel' : ''), { style: { background: p.folder, color: p.title }, onclick: () => { Object.assign(g, { preset: p.key, folder: p.folder, accent: p.accent, title: p.title, desc: p.desc }); drawColors(); draw(); } }, h('span.ball', { style: { background: p.accent } }), p.name))),
        h('div.hex-row', hexf('folder', 'Color de carpeta'), hexf('accent', 'Color de acento')),
        h('div.hex-row', { style: { borderTop: 'none', paddingTop: 0 } }, hexf('title', 'Color del título'), hexf('desc', 'Color de descripción')));
    };
    const patterns = h('div.pattern-grid-sel');
    const drawPatterns = () => {
      patterns.innerHTML = '';
      for (const p of PATTERNS) patterns.appendChild(h('div.pattern-opt' + (g.pattern === p ? '.sel' : '') + (p ? '.pattern-' + p : ''), { onclick: () => { g.pattern = p; drawPatterns(); draw(); } }, !p && icon('ban')));
      U.refreshIcons(patterns);
    };
    const membersBox = h('div.row.wrap', { style: { gap: '6px' } });
    const drawMembers = (mark = true) => {
      if (mark) touch();
      membersBox.innerHTML = '';
      for (const id of members) { const c = items.find(x => x.id === id); const nm = wiki ? c?.title : c?.name; const im = maps ? c?.thumb : c?.image; if (c) membersBox.appendChild(h('span.ev-chip', h('span.avatar', { style: { backgroundImage: U.bg(im) } }, !im && U.initials(nm || '?')), nm || 'Sin nombre', h('span.x', { onclick: () => { members.delete(id); drawMembers(); } }, '×'))); }
      const pick = maps ? Views.maps.pickMaps : heights ? Views.heights.pickComparisons : wiki ? (bk, sel, done) => UI.pickWiki(bk, sel, done, g.categoryId) : UI.pickCharacters;
      membersBox.appendChild(h('button.round-add', { title: maps ? 'Añadir mapas' : heights ? 'Añadir comparativas' : wiki ? 'Añadir entradas' : 'Añadir personajes', onclick: () => pick(b, [...members], ids => { members.clear(); ids.forEach(i => members.add(i)); drawMembers(); }) }, icon('plus')));
      U.refreshIcons(membersBox);
    };
    const desc = h('textarea', { rows: 4, placeholder: 'Una banda de héroes improbables unidos por un objetivo común…', style: { width: '100%', background: 'var(--panel)', border: 'none' }, oninput: e => { g.description = e.target.value; draw(); } });
    desc.value = g.description;
    const commit = () => {
      g.name = g.name.trim() || 'Grupo sin nombre';
      if (existing) Object.assign(existing, g); else if (!coll.includes(g)) coll.push(g);
      for (const c of items) { if (members.has(c.id)) c.groupId = g.id; else if (c.groupId === g.id) c.groupId = null; }
      Store.commit(b); UI.sound('success'); UI.toast('Grupo guardado');
      dirty = false; saveBtn?.classList.remove('dirty');
    };
    const leave = () => {
      App.setLeaveGuard(null);
      if (maps) { Views.maps.showGroups(b); App.go({ name: 'maps', bookId: b.id }, { push: false }); return; }
      if (heights) { Views.heights.showGroups(b); App.go({ name: 'heights', bookId: b.id }, { push: false }); return; }
      if (wiki) { Views.wiki.showGroups(b); App.go({ name: 'wiki', bookId: b.id }, { push: false }); return; }
      st(b).view = 'groups'; st(b).groupId = null; App.go({ name: 'characters', bookId: b.id }, { push: false });
    };
    // Guardar no cierra el editor; un grupo nuevo se reabre ya como existente para que los siguientes guardados lo actualicen
    const save = () => {
      commit();
      if (!existing) { App.setLeaveGuard(null); App.go({ name: route, bookId: b.id, group: g.id, editGroup: true }, { push: false }); }
    };
    // Mismo aviso que en las fichas: X arriba a la derecha, Descartar o Guardar
    const confirmLeave = () => new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
      const m = UI.modal({
        title: 'Cambios sin guardar', size: 'sm', cls: 'centered',
        body: h('p', { style: { textAlign: 'center' } }, `Has hecho cambios en ${g.name.trim() ? '“' + g.name.trim() + '”' : 'este grupo'} que aún no se han guardado. ¿Qué quieres hacer?`),
        footer: [
          h('button.btn.danger', { onclick: () => { dirty = false; finish(true); } }, icon('trash-2'), 'Descartar'),
          h('button.btn.primary', { onclick: () => { commit(); finish(true); } }, icon('save'), 'Guardar')
        ],
        onClose: () => finish(false)
      });
      U.refreshIcons(m.box);
    });
    App.setLeaveGuard(() => dirty ? confirmLeave() : null);
    saveBtn = h('button.btn.primary.save-btn', { onclick: save }, 'Guardar');
    view.appendChild(h('div',
      h('div.fullpage-head.group-head',
        h('h1', existing ? 'Editar Grupo' : 'Crear Nuevo Grupo'),
        saveBtn,
        h('button.close-x', { title: 'Cerrar', onclick: () => App.go({ name: route, bookId: b.id }, { push: false }) }, icon('x'))),
      h('div.project-layout',
        h('div.project-preview.group-preview', { style: { alignItems: 'stretch' } }, preview,
          h('div.panel', UI.prow({ title: 'Mostrar imagen de grupo', right: UI.toggle(g.showImage !== false, v => { g.showImage = v; draw(); }) })),
          h('div.panel', UI.prow({ title: maps ? 'Vista previa de mapas' : heights ? 'Vista previa de comparativas' : 'Vista previa de personajes', right: UI.toggle(g.showPreview !== false, v => { g.showPreview = v; draw(); }) }))),
        h('div.stack', { style: { gap: '22px' } },
          h('label.field', h('span', 'Nombre del grupo'), h('div.gname-field', h('input.big-title-input', { value: g.name, placeholder: 'Vanguardia Valiente…', oninput: e => { g.name = e.target.value; draw(); } }))),
          h('label.field', h('span', 'Descripción'), desc),
          h('div.field', h('span.lbl', maps ? 'Mapas' : heights ? 'Comparativas' : wiki ? 'Entradas' : 'Miembros'), h('div.panel.pad', membersBox)),
          h('div.field', h('span.lbl', 'Colores'), h('div.panel', colors)),
          h('div.field', h('span.lbl', 'Icono'), h('div.panel.pad', UI.iconPicker(g.icon, ic => { g.icon = ic; draw(); }, { cols: 16 }))),
          h('div.field', h('span.lbl', 'Patrón de fondo'), h('div.panel', patterns)),
          existing && h('div.group-danger',
            h('div', h('b', 'Eliminar grupo'), h('div.small.muted', maps ? 'Los mapas del grupo no se borran: solo quedan sin grupo.' : heights ? 'Las comparativas del grupo no se borran: solo quedan sin grupo.' : wiki ? 'Las entradas del grupo no se borran: solo quedan sin grupo.' : 'Los personajes del grupo no se borran: solo quedan sin grupo.')),
            h('button.btn.ghost.danger', { onclick: async () => {
              if (!(await UI.confirm(`Se eliminará el grupo "${existing.name}". ${maps ? 'Los mapas' : heights ? 'Las comparativas' : wiki ? 'Las entradas' : 'Los personajes'} no se borran.`))) return;
              coll.splice(coll.indexOf(existing), 1);
              for (const c of items) if (c.groupId === existing.id) c.groupId = null;
              Store.commit(b); UI.sound('delete'); dirty = false; leave();
            } }, icon('trash-2'), 'Eliminar grupo'))))));
    draw(false); drawColors(); drawPatterns(); drawMembers(false);
  }

  /* ---------- Editor de ficha ---------- */
  const BLOCKS = [
    ['stats', 'star', 'Estadísticas'], ['text', 'type', 'Texto'], ['quote', 'quote', 'Cita'], ['image', 'image', 'Imagen'],
    ['attrs', 'file-text', 'Atributos'], ['table', 'table', 'Tabla'], ['gallery', 'layout-grid', 'Galería'], ['doc', 'file-up', 'Documento'],
    ['members', 'users', 'Miembros']
  ];
  const CHAR_BLOCKS = ['stats', 'text', 'quote', 'image', 'attrs', 'table', 'gallery', 'doc'];
  function newBlock(type) {
    const base = { id: U.uid(), type, title: '' };
    if (type === 'attrs') base.items = [Store.attr('Etiqueta'), Store.attr('Etiqueta', 'tags')];
    if (type === 'text' || type === 'quote') base.content = '';
    if (type === 'image') base.src = null;
    if (type === 'gallery') base.images = [];
    if (type === 'doc') { base.src = null; base.name = ''; base.ext = ''; }
    if (type === 'table') { base.cols = ['Cabecera 1', 'Cabecera 2']; base.rows = [['', '']]; }
    if (type === 'members') { base.title = 'Miembros'; base.ids = []; }
    if (type === 'stats') base.items = ['Fuerza', 'Inteligencia', 'Agilidad', 'Carisma', 'Sabiduría', 'Constitución'].map(l => ({ id: U.uid(), label: l, value: 50 }));
    return base;
  }

  function radar(items) {
    const n = items.length;
    if (n < 3) return null;
    const S = 260, cx = S / 2, cy = S / 2, R = 80;
    const NS = 'http://www.w3.org/2000/svg';
    const el = (t, a) => { const x = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) x.setAttribute(k, v); return x; };
    const svg = el('svg', { width: S + 60, height: S, viewBox: `-30 0 ${S + 60} ${S}`, class: 'radar' });
    const pt = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
    for (const f of [.25, .5, .75, 1]) svg.appendChild(el('polygon', { points: items.map((_, i) => pt(i, R * f).join(',')).join(' '), fill: 'none', stroke: 'var(--line)', 'stroke-width': 1 }));
    items.forEach((_, i) => { const [x, y] = pt(i, R); svg.appendChild(el('line', { x1: cx, y1: cy, x2: x, y2: y, stroke: 'var(--line)' })); });
    const poly = items.map((it, i) => pt(i, R * U.clamp(Number(it.value) || 0, 0, 100) / 100));
    svg.appendChild(el('polygon', { points: poly.map(p => p.join(',')).join(' '), fill: 'color-mix(in srgb, var(--accent) 22%, transparent)', stroke: 'var(--accent)', 'stroke-width': 2 }));
    poly.forEach(([x, y]) => svg.appendChild(el('circle', { cx: x, cy: y, r: 3.5, fill: 'var(--accent)' })));
    items.forEach((it, i) => { const [x, y] = pt(i, R + 22); const t = el('text', { x, y: y + 4, 'text-anchor': Math.abs(x - cx) < 5 ? 'middle' : x > cx ? 'start' : 'end' }); t.textContent = it.label; svg.appendChild(t); });
    return svg;
  }

  function autosize(ta, min = 40) { ta.style.height = 'auto'; ta.style.height = Math.max(min, ta.scrollHeight + 2) + 'px'; }

  /** Desplegable con opciones y, al final, «+ Nueva opción…» para crear y asignar una (sin duplicados). */
  function optionSelect({ cls = '', options, value, placeholder = '', onPick, onAdd }) {
    const sel = h('select' + (cls ? '.' + cls : ''));
    const fill = () => {
      sel.innerHTML = '';
      const list = options(), cur = value();
      if (placeholder) sel.appendChild(h('option', { value: '' }, list.length ? placeholder : 'Sin opciones todavía'));
      for (const o of list) sel.appendChild(h('option', { value: o }, o));
      if (cur && !list.some(o => o === cur)) sel.appendChild(h('option', { value: cur }, cur));
      sel.appendChild(h('option', { value: '__new' }, 'Nueva opción…'));
      sel.value = cur || (placeholder ? '' : list[0] || '');
    };
    // La opción nueva se escribe en el campo del final de la lista desplegable (sin duplicados)
    const addNew = v => {
      v = String(v || '').trim(); if (!v) { fill(); return; }
      const existing = options().find(o => U.normalize(o) === U.normalize(v));
      if (!existing) onAdd(v);
      onPick(existing || v); fill(); UI.sound('click');
    };
    sel.addEventListener('wf-newoption', e => addNew(e.detail));
    sel.addEventListener('change', () => { if (sel.value === '__new') fill(); else onPick(sel.value); });
    fill();
    return sel;
  }

  /* ---------- Documentos adjuntos (PDF / Word) ---------- */
  const DOC_EXT = ['pdf', 'docx', 'doc'];
  const extOf = name => String(name || '').split('.').pop().toLowerCase();
  const DOC_ACCEPT = { all: ['pdf', 'docx', 'doc'], pdf: ['pdf'], word: ['docx', 'doc'] };
  async function pickDocument(accept = 'all') {
    const exts = DOC_ACCEPT[accept] || DOC_EXT;
    const [f] = await U.pickFiles({ accept: exts.map(e => '.' + e).join(',') });
    if (!f) return null;
    const ext = extOf(f.name);
    if (!exts.includes(ext)) { UI.toast(accept === 'pdf' ? 'Esta sección solo admite PDF' : accept === 'word' ? 'Esta sección solo admite Word' : 'Solo se admiten documentos PDF o Word', 'err'); return null; }
    return { src: await U.fileToMedia(f), name: f.name, ext };
  }
  /** Visor del documento: PDF con el visor integrado, .docx convertido a HTML. */
  function docViewer(s, { tall = false } = {}) {
    const wrap = h('div.doc-view' + (tall ? '.tall' : ''));
    if (s.ext === 'pdf') wrap.appendChild(h('iframe', { src: s.src + '#toolbar=1&view=FitH', title: s.name }));
    else if (s.ext === 'docx') {
      const page = h('div.doc-page', h('p.muted.italic', 'Cargando documento…'));
      wrap.appendChild(page);
      (async () => {
        try {
          if (!window.mammoth) throw new Error('sin conversor');
          const buf = await (await fetch(s.src)).arrayBuffer();
          const res = await window.mammoth.convertToHtml({ arrayBuffer: buf });
          page.innerHTML = U.sanitize(res.value) || '<p class="muted italic">El documento está vacío.</p>';
        } catch (e) { page.innerHTML = ''; page.appendChild(h('p.muted.italic', 'No se pudo leer el documento. Ábrelo con Word.')); }
      })();
    } else wrap.appendChild(h('div.doc-page.center', icon('file-text'), h('p', 'La vista previa no está disponible para archivos .doc antiguos.'), h('button.btn.sm', { onclick: () => window.native.openMedia(s.src) }, icon('external-link'), 'Abrir con Word')));
    return wrap;
  }
  function openReader(s) {
    const m = UI.modal({ title: s.name || 'Documento', size: 'wide', cls: 'doc-modal', body: docViewer(s, { tall: true }),
      footer: [h('button.btn.ghost', { onclick: () => window.native.openMedia(s.src) }, icon('external-link'), 'Abrir con la app del sistema'), h('button.btn.primary', { onclick: () => m.close() }, 'Cerrar')] });
    U.refreshIcons(m.box);
  }

  /** Selector de un solo personaje (modal) */
  function pickOne(b, exclude, onPick) {
    const grid = h('div.pick-grid');
    const q = h('input', { placeholder: 'Buscar personaje…', style: { width: '100%', marginBottom: '14px' } });
    let m;
    const render = () => {
      grid.innerHTML = '';
      const nq = U.normalize(q.value);
      const list = b.characters.filter(x => x.id !== exclude && U.normalize(x.name || '').includes(nq));
      for (const x of list) grid.appendChild(h('div.pick-card', { onclick: () => { m.close(); onPick(x); } },
        h('div.img', { style: { backgroundImage: U.bg(x.image) } }, !x.image && icon('user-round')),
        h('div.n', x.name || 'Sin nombre')));
      if (!list.length) grid.appendChild(h('p.muted.small', 'No hay otros personajes en este libro.'));
      U.refreshIcons(grid);
    };
    q.addEventListener('input', render);
    render();
    m = UI.modal({ title: 'Elige un personaje', sub: 'Con quién se relaciona', size: 'wide', body: h('div', q, grid) });
    setTimeout(() => q.focus(), 50);
  }

  /**
   * Propaga un cambio de nombre: el texto de las menciones (<span data-id="…">) en cualquier parte del libro
   * y las menciones "@Nombre" escritas en las descripciones de los eventos.
   */
  function renameMentions(b, id, oldName, newName, self) {
    const esc = U.esc ? U.esc(newName) : newName.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const reSpan = new RegExp(`(<span\\b[^>]*data-id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>)([^<]*)(</span>)`, 'g');
    const at = new RegExp('@' + oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'gu');
    const seen = new Set();
    const walk = (o, isEvent) => {
      if (!o || typeof o !== 'object' || seen.has(o) || o === self) return;
      seen.add(o);
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === 'string') {
          let nv = v.includes(`data-id="${id}"`) ? v.replace(reSpan, (_m, a, _t, z) => a + esc + z) : v;
          if (isEvent && k === 'desc' && nv.includes('@' + oldName)) nv = nv.replace(at, '@' + newName);
          if (nv !== v) o[k] = nv;
        } else if (v && typeof v === 'object') walk(v, isEvent || k === 'events');
      }
    };
    walk(b, false);
    // Descripciones de eventos con menciones resaltadas: el texto plano se recalcula
    for (const p of b.plots || []) for (const ev of p.events || []) if (ev.descHtml && ev.descHtml.includes(`data-id="${id}"`)) ev.desc = U.stripHtml(ev.descHtml.replace(/<br\s*\/?>|<\/(p|div)>/gi, m => m + '\n')).replace(/ /g, ' ').trim();
    // La propia ficha también puede mencionarse a sí misma
    for (const k of ['sections', 'pages', 'body']) if (self[k]) { seen.delete(self[k]); walk({ [k]: self[k] }, false); }
  }

  function sheet(view, b, orig, route, { tpl = undefined, wiki = false, onClose = null } = {}) {
    view.className = 'flush-scroll';
    const W = wiki ? Views.wiki : null; // entrada de la wiki: misma ficha, otra identidad
    // Modo plantilla: solo estructura (secciones y campos), sin datos del personaje
    const isTpl = tpl !== undefined;
    // Se edita un borrador: los cambios solo pasan a la historia al pulsar "Guardar".
    const c = JSON.parse(JSON.stringify(orig));
    if (wiki && !isTpl) {
      c.name = c.title || ''; c.tags ||= []; c.sections ||= [];
      if (W.isFamily(b, c)) {
        const ids = (c.links || []).filter(l => l.type === 'character' && b.characters.some(x => x.id === l.id)).map(l => l.id);
        for (const sec of [...c.sections, ...(c.pages || []).flatMap(p => p.sections || [])]) if (sec.type === 'members') sec.ids = [...ids];
      }
    }
    let dirty = false;
    let saveBtn = null;
    let membersCleared = false; // familia: se eliminó la sección Miembros (se aplica al guardar)
    const save = () => { dirty = true; c.updatedAt = new Date().toISOString(); saveBtn?.classList.add('dirty'); };
    let showTimeline = !!route.timeline;
    // Páginas de la ficha: la 1 son las secciones de siempre; las demás viven en c.pages
    c.pages ||= [];
    let page = 0;
    const pageName = i => i === 0 ? (c.pageName || "Página 1") : (c.pages[i - 1]?.name || "Página " + (i + 1));
    const secs = () => page === 0 ? c.sections : c.pages[page - 1].sections;
    const goPage = i => { page = U.clamp(i, 0, c.pages.length); UI.sound("page"); drawMain(); document.getElementById("view").scrollTop = 0; };
    const main = h('div.sheet-main');
    const toc = h('div.toc');

    const blankSections = list => Store.cloneSections(list).map(x => {
      if (x.items) x.items.forEach(i => { if (x.type === "stats") i.value = 50; else { i.value = ""; i.tags = []; } });
      if ("content" in x) x.content = ""; if ("src" in x) x.src = null; if (x.images) x.images = [];
      if (x.type === "doc") { x.name = ""; x.ext = ""; }
      if (x.rows) x.rows = [x.cols.map(() => "")];
      return x;
    });
    const commitTemplate = () => {
      const name = (c.name || "").trim();
      if (!name) { UI.toast("Ponle un nombre a la plantilla", "err"); document.querySelector(".big-name")?.focus(); return false; }
      const sections = blankSections(c.sections);
      if (tpl) Object.assign(tpl, { name, sections }, wiki ? { v2: true, fields: [] } : {});
      else if (wiki) { const cat = b.wikiCategories.find(x => x.id === route.cat) || b.wikiCategories.find(x => x.key === route.cat); Store.data.templates.push({ id: U.uid(), name, kind: "wiki", v2: true, categoryKey: cat?.key || "", categoryId: cat?.id || "", icon: cat?.icon || "layout-template", description: "", fields: [], sections }); }
      else Store.data.templates.push({ id: U.uid(), name, kind: "character", icon: "user-round", description: "", fields: [], sections });
      Store.registerTemplateSelectors(sections);
      Store.commit(); dirty = false; saveBtn?.classList.remove("dirty");
      return true;
    };
    const commitDraft = () => {
      if (isTpl) return commitTemplate();
      delete c._new;
      c.updatedAt = new Date().toISOString();
      if (wiki) {
        c.title = (c.name || '').trim(); delete c.name;
        const mb = [...(c.sections || []), ...(c.pages || []).flatMap(p => p.sections || [])].filter(x => x.type === 'members');
        if ((mb.length || membersCleared) && W.isFamily(b, c)) {
          const ids = [...new Set(mb.flatMap(x => x.ids || []))];
          const before = new Set((orig.links || []).filter(l => l.type === 'character').map(l => l.id));
          const removed = [...before].filter(id => !ids.includes(id));
          c.links = [...(c.links || []).filter(l => l.type !== 'character'), ...ids.map(id => ({ id, type: 'character' }))];
          for (const g of b.graphs.filter(x => x.type === 'tree')) {
            if ((g.families || []).includes(c.id)) for (const id of ids) if (!g.nodes.some(n => n.charId === id)) {
              const mates = g.nodes.filter(n => n.fam === c.id);
              g.nodes.push({ charId: id, x: mates.length ? Math.max(...mates.map(n => n.x)) + 300 : 0, y: mates.length ? mates[0].y : 0, fam: c.id });
            }
            g.nodes = g.nodes.filter(n => !(n.fam === c.id && removed.includes(n.charId)));
          }
          // Sección Miembros eliminada: también se borran las relaciones entre esos personajes (fichas y Conexiones)
          if (membersCleared && removed.length) {
            for (const x of b.characters) if (removed.includes(x.id)) x.relations = (x.relations || []).filter(r => !removed.includes(r.targetId));
            if (!ids.length) delete c.famPos;
          }
          membersCleared = false;
        }
      }
      else {
        c.relations = commitRelations(); // relaciones: se aplican ahora, también en los demás personajes
        commitFamilies(); drawFam();
      }
      const oldName = wiki ? (orig.title || '') : (orig.name || '');
      for (const k of Object.keys(orig)) delete orig[k];
      Object.assign(orig, JSON.parse(JSON.stringify(c)));
      if (wiki) c.name = c.title;
      // Nombre cambiado: se actualiza en todas las menciones (Atelier, fichas, wiki, eventos…)
      const newName = wiki ? (orig.title || '') : (orig.name || '');
      if (!isTpl && oldName && newName && oldName !== newName) renameMentions(b, orig.id, oldName, newName, orig);
      Store.commit(b);
      dirty = false;
      saveBtn?.classList.remove('dirty');
    };
    const discardNew = () => {
      if (wiki && orig._new) { const i = b.wiki.indexOf(orig); if (i >= 0) b.wiki.splice(i, 1); Store.commit(b); return; }
      if (!isTpl && orig._new) {
        const i = b.characters.indexOf(orig); if (i >= 0) b.characters.splice(i, 1);
        for (const x of b.characters) x.relations = (x.relations || []).filter(r => r.targetId !== orig.id);
        Store.commit(b);
      }
    };
    const confirmLeave = () => new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
      const m = UI.modal({
        title: 'Cambios sin guardar', size: 'sm', cls: 'centered',
        body: h('p', { style: { textAlign: 'center' } }, `Has hecho cambios en ${c.name ? '“' + c.name + '”' : (isTpl ? 'esta plantilla' : wiki ? 'esta entrada' : 'esta ficha')} que aún no se han guardado. ¿Qué quieres hacer?`),
        footer: [
          h('button.btn.danger', { onclick: () => { dirty = false; discardNew(); finish(true); } }, icon('trash-2'), 'Descartar'),
          h('button.btn.primary', { onclick: () => { if (commitDraft() === false) return; UI.sound('success'); UI.toast(isTpl ? 'Plantilla guardada' : wiki ? 'Entrada guardada' : 'Ficha guardada'); finish(true); } }, icon('save'), 'Guardar')
        ],
        onClose: () => finish(false)
      });
      U.refreshIcons(m.box);
    });
    App.setLeaveGuard(() => {
      if (dirty) return confirmLeave();
      discardNew();
      return null;
    });
    // Incrustada (p. ej. desde una mención del Atelier): cerrar solo cierra el modal
    const close = async () => {
      if (onClose) { if (dirty && !(await confirmLeave())) return; if (!dirty) discardNew(); App.setLeaveGuard(null); onClose(); return; }
      App.go(wiki ? { name: 'wiki', bookId: b.id } : { name: 'characters', bookId: b.id }, { push: false });
    };

    const drawToc = () => {
      toc.innerHTML = '';
      secs().forEach(s => toc.appendChild(h('a', { onclick: () => document.getElementById('sec-' + s.id)?.scrollIntoView({ behavior: 'smooth' }) }, s.title || BLOCKS.find(x => x[0] === s.type)?.[2] || 'Sección')));
      if (!secs().length) toc.appendChild(h('span.small.muted.italic', 'Añade secciones con la barra inferior.'));
    };

    /* ----- Etiquetas con desplegable propio (con papelera para borrarlas) ----- */
    function tagField() {
      const box = h('div.chip-input.tag-field');
      const addTag = name => {
        const v = name.trim(); if (!v) return;
        let t = Store.data.tags.find(x => U.normalize(x.name) === U.normalize(v));
        if (!t) { t = { id: U.uid(), name: v, color: ['#a0472f', '#4f8a5b', '#3f5b7a', '#6e5190', '#b4576f', '#c58b3a'][Store.data.tags.length % 6] }; Store.data.tags.push(t); Store.commit(); }
        if (!c.tags.includes(t.id)) c.tags.push(t.id);
        save(); draw(); box.querySelector('input').focus();
      };
      const deleteTag = async t => {
        UI.closePopover();
        if (!(await UI.confirm(`Se eliminará la etiqueta “${t.name}” de todos los personajes.`, { title: '¿Eliminar etiqueta?' }))) return;
        Store.data.tags = Store.data.tags.filter(x => x.id !== t.id);
        for (const bk of Store.data.books) for (const x of bk.characters) x.tags = (x.tags || []).filter(id => id !== t.id);
        c.tags = c.tags.filter(id => id !== t.id);
        Store.commit(); UI.sound('delete'); draw();
      };
      const openMenu = inp => {
        const nq = U.normalize(inp.value);
        const opts = Store.data.tags.filter(t => !c.tags.includes(t.id) && U.normalize(t.name).includes(nq));
        const exact = Store.data.tags.some(t => U.normalize(t.name) === nq);
        const rows = opts.map(t => h('div.tag-opt', { onmousedown: e => e.preventDefault(), onclick: () => { UI.closePopover(); addTag(t.name); } },
          h('span.dot', { style: { background: t.color } }), h('span.grow', '# ' + t.name),
          h('button.trash', { title: 'Eliminar etiqueta', onmousedown: e => e.preventDefault(), onclick: e => { e.stopPropagation(); deleteTag(t); } }, icon('trash-2'))));
        if (inp.value.trim() && !exact) rows.push(h('div.tag-opt.create', { onmousedown: e => e.preventDefault(), onclick: () => { UI.closePopover(); addTag(inp.value); } }, icon('plus'), `Crear “${inp.value.trim()}”`));
        if (!rows.length) { UI.closePopover(); return; }
        const p = UI.popover(inp, h('div.tag-menu', h('div.menu-title.lbl', 'Etiquetas'), rows), { width: 260 });
        p.el.classList.add('tag-pop');
      };
      const draw = () => {
        box.innerHTML = '';
        for (const id of c.tags) {
          const t = Store.tag(id); if (!t) continue;
          box.appendChild(h('span.chip', { style: { color: t.color, borderColor: t.color + '66' } }, '# ' + t.name, h('span.x', { title: 'Quitar', onclick: () => { c.tags.splice(c.tags.indexOf(id), 1); save(); draw(); } }, '×')));
        }
        const inp = h('input', { placeholder: '+ Añadir etiqueta…' });
        inp.addEventListener('focus', () => openMenu(inp));
        inp.addEventListener('input', () => openMenu(inp));
        inp.addEventListener('keydown', e => {
          if ((e.key === 'Enter' || e.key === 'Tab') && inp.value.trim()) { e.preventDefault(); e.stopPropagation(); UI.closePopover(); addTag(inp.value); }
          else if (e.key === 'Enter') e.preventDefault();
          if (e.key === 'Escape') UI.closePopover();
        });
        box.appendChild(inp);
        U.refreshIcons(box);
      };
      draw();
      return box;
    }

    /* ----- Identidad ----- */
    function identity() {
      if (wiki && !isTpl) return W.identity(b, c, save, tagField, drawMain);
      if (isTpl) return h("div.identity",
        h("div.row", { style: { gap: "12px" } }, h("div.spaced", tpl ? "Editar plantilla" : "Nueva plantilla")),
        h("input.big-name", { value: c.name, placeholder: "Nombre de la plantilla", oninput: e => { c.name = e.target.value; save(); } }),
        h("p.tpl-hint", icon("info"), wiki ? "Añade las secciones y los campos que tendrán las entradas creadas con esta plantilla. Aquí solo se define la estructura: la información se escribe en cada entrada." : "Añade las secciones y los campos que tendrán los personajes creados con esta plantilla. Aquí solo se define la estructura: la información se escribe en cada ficha."));
      // Nombre: si no cabe en una línea, pasa a la siguiente (sin permitir saltos de línea propios)
      const bigName = () => {
        const name = h('textarea.big-name.char-name', { rows: 1, placeholder: 'Nuevo Personaje', oninput: e => { c.name = e.target.value.replace(/\n/g, ' '); save(); fit(); } });
        name.value = c.name || '';
        const fit = () => { name.style.height = 'auto'; name.style.height = name.scrollHeight + 'px'; };
        setTimeout(fit);
        name.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
        // Al cambiar el ancho de la ventana se recalcula (solo si cambia el ancho, para no entrar en bucle)
        let lastW = 0;
        if (window.ResizeObserver) new ResizeObserver(([en]) => { const w = Math.round(en.contentRect.width); if (w !== lastW) { lastW = w; requestAnimationFrame(fit); } }).observe(name);
        return name;
      };
      const groupSel = h('select', { onchange: e => { c.groupId = e.target.value || null; save(); } }, h('option', { value: '' }, 'Ninguno'), b.groups.map(g => h('option', { value: g.id }, g.name)));
      groupSel.value = c.groupId || '';
      const roleOpts = () => Store.data.selectors?.find(x => x.key === 'role')?.options || ROLES;
      const roleSel = optionSelect({ options: roleOpts, value: () => c.role || roleOpts()[0] || '', onPick: v => { c.role = v; save(); },
        onAdd: v => { const reg = Store.data.selectors?.find(x => x.key === 'role'); if (reg) { Store.addOptions(reg.options, [v]); Store.commit(); } } });
      return h('div.identity',
        h('div.row', { style: { gap: '12px' } }, h('div.spaced', 'Identidad'), h('button.help-dot', { onclick: () => App.showHelp('characters') }, '?')),
        bigName(),
        h('div.ident-grid', h('label.field', h('span', 'Grupo'), groupSel), h('label.field', h('span', 'Rol'), roleSel)),
        h('div.inline-field', h('b', 'Etiquetas:'), tagField()),
        h('div.inline-field', h('b', 'Alias:'), UI.chipInput(c.alias, save, '+ Añadir alias…')));
    }

    /* ----- Plantilla: características de cada campo, sin datos del personaje ----- */
    const SLOT = {
      text: ['type', 'Texto libre', 'Ej.: Describe su infancia y su familia…'],
      quote: ['quote', 'Cita', 'Ej.: Su frase más célebre…'],
      image: ['image', 'Imagen', 'Ej.: Retrato de cuerpo completo…'],
      gallery: ['layout-grid', 'Galería de imágenes', 'Ej.: Bocetos y referencias visuales…'],
      doc: ['file-up', 'Documento', 'Ej.: Sube aquí su árbol genealógico…']
    };
    function tplSlot(s) {
      const [ic, label, ex] = SLOT[s.type];
      return h('div.tpl-slot',
        h('div.tpl-slot-head', h('span.tpl-slot-ic', icon(ic)), h('div.grow', h('b', label), h('div.small.muted', 'Se completa en cada ficha de personaje'))),
        h('label.tpl-opt', h('span', 'Texto de ayuda'), h('input', { value: s.hint || '', placeholder: ex + ' (opcional)', oninput: e => { s.hint = e.target.value; save(); } })),
        s.type === 'doc' && h('div.tpl-opt', h('span', 'Formatos aceptados'),
          UI.seg([{ value: 'all', label: 'PDF y Word' }, { value: 'pdf', label: 'Solo PDF' }, { value: 'word', label: 'Solo Word' }], s.accept || 'all', v => { s.accept = v; save(); }, 'light')));
    }
    /** Valor de un atributo en la plantilla: bloqueado; los de etiquetas permiten definir opciones sugeridas. */
    function tplAttrValue(it) {
      if (it.kind === 'select') {
        it.options ||= [];
        return h('div.tpl-tags.opt-editor', h('div.tpl-val', 'Se elige de una lista en cada ficha'),
          h('div.tpl-opt-lbl', 'Opciones del selector'), UI.chipInput(it.options, save, '+ Añadir opción…'));
      }
      if (it.kind !== 'tags') return h('div.tpl-val', 'Se escribe en cada ficha');
      it.options ||= [];
      return h('div.tpl-tags', h('div.tpl-val', 'Las etiquetas se eligen en cada ficha'),
        h('div.tpl-opt-lbl', 'Opciones sugeridas (opcional)'), UI.chipInput(it.options, save, '+ Añadir opción…'));
    }
    /** Campo selector: como el de Rol. Se elige de la lista y «+ Nueva opción…» crea una opción nueva (sin duplicados). */
    function selectValue(it) {
      it.options ||= [];
      // Opciones: las del campo y las del selector del mismo nombre en Ajustes → Recursos de plantilla
      const opts = () => { const out = [...it.options]; Store.addOptions(out, Store.selector(it.label)?.options || []); return out; };
      return optionSelect({ cls: 'av-sel', options: opts, value: () => it.value || '', placeholder: 'Elige una opción…',
        onPick: v => { it.value = v; save(); },
        onAdd: v => { Store.addOptions(it.options, [v]); const reg = Store.selector(it.label); if (reg) { Store.addOptions(reg.options, [v]); Store.commit(); } } });
    }
    /** Campo de etiquetas en la ficha, con las opciones sugeridas por la plantilla. */
    function tagValue(it) {
      const box = h('div');
      const draw = () => {
        box.innerHTML = '';
        box.appendChild(UI.chipInput(it.tags, () => { save(); draw(); }, '+ Nueva etiqueta…'));
        const free = (it.options || []).filter(o => !it.tags.includes(o));
        if (free.length) box.appendChild(h('div.tag-sugs', free.map(o => h('button.tag-sug', { title: 'Añadir', onclick: () => { it.tags.push(o); save(); draw(); } }, '+ ' + o))));
      };
      draw();
      return box;
    }

    /* ----- Texto con formato y menciones: lo que tiene ficha (personajes, eventos, wiki, léxico) se resalta como en el Atelier ----- */
    const mentionTargets = () => !Views.atelier?.mentionItems ? [] : [...Views.atelier.mentionItems(b).filter(x => ['character', 'event', 'wiki'].includes(x.type)), ...Views.atelier.lexItems(b)]
      .filter(x => x.name.length >= 3).map(x => ({ ...x, n: U.normalize(x.name) })).sort((p, q) => q.n.length - p.n.length);
    const mentionSpan = (it, text) => h('span.mention', { contenteditable: 'false', 'data-type': it.type, 'data-id': it.id, title: `${it.kind} · toca para ver la ficha` }, text);
    /** Envuelve en menciones los nombres con ficha que aparecen en los textos de un bloque (sin tocar las que ya lo son). */
    function linkify(root, list = mentionTargets()) {
      if (!list.length) return false;
      let changed = false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest('.mention') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
      for (let node of nodes) {
        let guard = 0;
        while (node && guard++ < 50) {
          const txt = node.data, norm = U.normalize(txt);
          if (norm.length !== txt.length) break;
          let best = null;
          for (const it of list) {
            let i = 0;
            while ((i = norm.indexOf(it.n, i)) >= 0) {
              const e2 = i + it.n.length;
              if (!/[\p{L}\p{N}]/u.test(txt.charAt(i - 1)) && !/[\p{L}\p{N}]/u.test(txt.charAt(e2)) && (!best || i < best.i)) best = { i, e: e2, it };
              i = e2;
            }
          }
          if (!best) break;
          const r = document.createRange(); r.setStart(node, best.i); r.setEnd(node, best.e);
          const span = mentionSpan(best.it, txt.slice(best.i, best.e));
          r.deleteContents(); r.insertNode(span); changed = true;
          node = span.nextSibling && span.nextSibling.nodeType === 3 ? span.nextSibling : null;
        }
      }
      return changed;
    }
    function mentionText(s) {
      // Contenido antiguo en texto plano: se convierte a HTML conservando los saltos de línea
      const toHtml = v => /<[a-z][\s\S]*>/i.test(v || '') ? U.sanitize(v) : U.esc(v || '').replace(/\n/g, '<br>');
      const ed = h('div.text-block.tb-ed', { contenteditable: 'true', 'data-placeholder': s.hint || 'Escribe el contenido de la sección aquí…', spellcheck: 'true' });
      ed.innerHTML = toHtml(s.content);
      // Las menciones guardadas se muestran como menciones (la limpieza de HTML quita sus clases)
      ed.querySelectorAll('span[data-type][data-id]').forEach(x => { x.className = 'mention'; x.contentEditable = 'false'; });
      linkify(ed);
      const sync = () => { const empty = !ed.textContent.trim() && !ed.querySelector('img, .mention'); ed.classList.toggle('is-empty', empty); s.content = empty ? '' : ed.innerHTML; save(); };
      ed.classList.toggle('is-empty', !ed.textContent.trim());
      // Barra de formato: aparece encima del bloque mientras se escribe en él
      const cmd = (c, v) => e => { e.preventDefault(); ed.focus(); document.execCommand(c, false, v); sync(); refresh(); };
      const tb = (ic, title, c, v) => h('button.tbt-btn', { type: 'button', title, 'data-cmd': c + (v ? ':' + v : ''), onmousedown: cmd(c, v) }, icon(ic));
      const sizeSel = h('select.tbt-size', { title: 'Tamaño del texto', onmousedown: e => e.stopPropagation(), onchange: e => { ed.focus(); restore(); document.execCommand('fontSize', false, e.target.value); sync(); } },
        [['2', 'Pequeño'], ['3', 'Normal'], ['4', 'Mediano'], ['5', 'Grande'], ['6', 'Muy grande']].map(([v, l]) => h('option', { value: v }, l)));
      sizeSel.value = '3';
      const bar = h('div.tbt',
        tb('bold', 'Negrita (Ctrl+B)', 'bold'), tb('italic', 'Cursiva (Ctrl+I)', 'italic'), tb('underline', 'Subrayado (Ctrl+U)', 'underline'), tb('strikethrough', 'Tachado', 'strikeThrough'),
        h('span.tbt-sep'), sizeSel,
        h('span.tbt-sep'), tb('heading-2', 'Título', 'formatBlock', 'H3'), tb('pilcrow', 'Párrafo', 'formatBlock', 'P'), tb('list', 'Lista', 'insertUnorderedList'), tb('list-ordered', 'Lista numerada', 'insertOrderedList'), tb('quote', 'Cita', 'formatBlock', 'BLOCKQUOTE'),
        h('span.tbt-sep'), tb('align-left', 'Alinear a la izquierda', 'justifyLeft'), tb('align-center', 'Centrar', 'justifyCenter'), tb('align-right', 'Alinear a la derecha', 'justifyRight'), tb('align-justify', 'Justificar', 'justifyFull'),
        h('span.tbt-sep'), tb('remove-formatting', 'Quitar formato', 'removeFormat'));
      // El selector de tamaño quita el foco al editor: se guarda la selección para recuperarla
      let saved = null;
      const keep = () => { const se = getSelection(); if (se.rangeCount && ed.contains(se.anchorNode)) saved = se.getRangeAt(0).cloneRange(); };
      const restore = () => { if (!saved) return; const se = getSelection(); se.removeAllRanges(); se.addRange(saved); };
      // Estado de los botones (negrita activa, etc.)
      const refresh = () => {
        keep();
        bar.querySelectorAll('.tbt-btn').forEach(x => { const [c] = x.dataset.cmd.split(':'); try { x.classList.toggle('on', ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList', 'justifyCenter', 'justifyRight', 'justifyFull'].includes(c) && document.queryCommandState(c)); } catch { /* sin estado */ } });
        try { const v = document.queryCommandValue('fontSize'); if (v) sizeSel.value = String(v); } catch { /* sin valor */ }
      };
      document.addEventListener('selectionchange', () => { if (ed.isConnected && ed.contains(getSelection().anchorNode)) refresh(); });
      ed.addEventListener('input', e => {
        sync();
        // Al terminar un nombre con ficha (espacio o puntuación), se convierte en mención, como en el Atelier
        if (!e.data || !/[\s.,;:!?…)»”]/.test(e.data)) return;
        const se = getSelection(); const node = se.anchorNode, off = se.anchorOffset;
        if (!node || node.nodeType !== 3 || node.parentElement?.closest('.mention')) return;
        const before = node.data.slice(0, off - e.data.length), nb = U.normalize(before);
        if (nb.length !== before.length) return;
        const it = mentionTargets().find(x => nb.endsWith(x.n) && !/[\p{L}\p{N}@]/u.test(before.charAt(before.length - x.n.length - 1)));
        if (!it) return;
        const start = before.length - it.n.length;
        const r = document.createRange(); r.setStart(node, start); r.setEnd(node, before.length);
        const span = mentionSpan(it, before.slice(start));
        r.deleteContents(); r.insertNode(span);
        const next = span.nextSibling;
        const after = document.createRange();
        if (next && next.nodeType === 3) after.setStart(next, Math.min(e.data.length, next.data.length)); else after.setStartAfter(span);
        after.collapse(true); se.removeAllRanges(); se.addRange(after);
        sync();
      });
      ed.addEventListener('blur', () => { if (linkify(ed)) sync(); });
      // Tocar o hacer clic sobre una mención: vista previa de su ficha
      ed.addEventListener('click', e => {
        const m = e.target.closest('.mention'); if (!m) return;
        Views.atelier.mentionPreview(b, m, {
          select: id => App.go({ name: 'atelier', bookId: b.id, id }),
          openLex: id => App.go({ name: 'atelier', bookId: b.id, lex: id }),
          refresh: () => drawMain()
        }, () => sync());
      });
      // «@» abre la lista de lo creado en el proyecto, como en el Atelier
      Views.atelier?.richMention?.(ed, b, { onPick: () => sync() });
      return h('div.tb-wrap.tb-rich', bar, ed);
    }

    /* ----- Secciones ----- */
    function sectionEl(s, i) {
      const head = h('div.sblock-head',
        h('input', { value: s.title, placeholder: 'Título de la sección', oninput: e => { s.title = e.target.value; save(); drawToc(); } }),
        h('div.tools',
          h('button.icon-btn', { title: 'Subir', disabled: i === 0, onclick: () => { secs().splice(i - 1, 0, secs().splice(i, 1)[0]); save(); drawMain(); } }, icon('arrow-up')),
          h('button.icon-btn', { title: 'Bajar', onclick: () => { if (i < secs().length - 1) { secs().splice(i + 1, 0, secs().splice(i, 1)[0]); save(); drawMain(); } } }, icon('arrow-down')),
          h('button.icon-btn', { title: 'Eliminar sección', onclick: async () => {
            // Miembros de una familia: se avisa de que se desvinculan todos sus personajes
            if (wiki && s.type === 'members' && W.isFamily(b, c)) {
              const ids = [...new Set([...(s.ids || []), ...(c.links || []).filter(l => l.type === 'character').map(l => l.id)])].filter(id => b.characters.some(x => x.id === id));
              const names = ids.map(id => b.characters.find(x => x.id === id).name || 'Sin nombre');
              if (ids.length && !(await UI.confirm(`Si eliminas la sección Miembros, ${ids.length === 1 ? 'el personaje enlazado' : `los ${ids.length} personajes enlazados`} con esta familia (${names.join(', ')}) ${ids.length === 1 ? 'dejará de pertenecer a ella y desaparecerá' : 'dejarán de pertenecer a ella y desaparecerán'} de su linaje familiar y del árbol genealógico, y se borrarán las relaciones entre ellos (en sus fichas y en Conexiones). Los cambios se aplican al guardar la entrada; los personajes no se borran.`, { title: '¿Eliminar los miembros de la familia?', ok: 'Eliminar y desvincular' }))) return;
              if (!ids.length && !(await UI.confirm('Se eliminará esta sección.'))) return;
              // Solo en el borrador: linaje, árbol y relaciones se actualizan al pulsar Guardar
              for (const sec of [...c.sections, ...(c.pages || []).flatMap(p => p.sections || [])].filter(x => x.type === 'members' && x !== s)) sec.ids = [];
              c.links = (c.links || []).filter(l => l.type !== 'character');
              membersCleared = true;
              secs().splice(i, 1); save(); drawMain();
              if (ids.length) UI.toast('Los personajes se desvincularán al guardar');
              return;
            }
            if (!(await UI.confirm('Se eliminará esta sección y su contenido.'))) return; secs().splice(i, 1); save(); drawMain();
          } }, icon('trash-2'))));
      const body = h('div');
      if (s.type === 'attrs') {
        const grid = h('div.attr-grid');
        let dragIdx = null;
        s.items.forEach((it, j) => {
          let val;
          if (isTpl) val = tplAttrValue(it);
          else if (it.kind === 'tags') val = tagValue(it);
          else if (it.kind === 'select') val = selectValue(it);
          else {
            // Área de texto que crece: el valor pasa a la línea siguiente si no cabe
            val = h('textarea.av', { rows: 1, placeholder: '…', oninput: e => { it.value = e.target.value; save(); autosize(e.target, 20); } });
            val.value = it.value || '';
            setTimeout(() => autosize(val, 20));
          }
          const a = h('div.attr', { draggable: false },
            h('div.ah',
              h('input', { value: it.label, placeholder: 'Etiqueta', oninput: e => { it.label = e.target.value; save(); } }),
              isTpl && (() => {
                // Tipo de campo: texto → etiquetas → selector → texto
                const K = { text: ['type', 'Texto', 'tags'], tags: ['tags', 'Etiquetas', 'select'], select: ['list', 'Selector', 'text'] }[it.kind || 'text'] || ['type', 'Texto', 'tags'];
                return h('button.kind-btn', { title: `Campo de ${K[1].toLowerCase()} (clic: cambiar el tipo)`, onclick: () => { it.kind = K[2]; if (it.kind !== 'text') it.options ||= []; save(); drawMain(); } }, icon(K[0]), K[1]);
              })(),
              h('span.grip', { title: 'Arrastrar', onmousedown: () => { a.draggable = true; } }, icon('grip-vertical')),
              h('button.rm', { title: 'Quitar', onclick: () => { s.items.splice(j, 1); save(); drawMain(); } }, icon('x'))),
            val);
          a.addEventListener('dragstart', () => { dragIdx = j; a.classList.add('dragging'); });
          a.addEventListener('dragend', () => { a.draggable = false; a.classList.remove('dragging'); });
          a.addEventListener('dragover', e => e.preventDefault());
          a.addEventListener('drop', e => { e.preventDefault(); if (dragIdx === null || dragIdx === j) return; s.items.splice(j, 0, s.items.splice(dragIdx, 1)[0]); save(); drawMain(); });
          grid.appendChild(a);
        });
        body.append(grid, h('div.block-adds',
          h('button.link-btn', { onclick: () => { s.items.push(Store.attr('')); save(); drawMain(); } }, icon('plus'), 'Añadir atributo'),
          h('button.link-btn', { onclick: () => { s.items.push(Store.attr('', 'tags')); save(); drawMain(); } }, icon('plus'), 'Etiqueta'),
          h('button.link-btn', { onclick: () => { s.items.push({ ...Store.attr('', 'select'), options: [] }); save(); drawMain(); } }, icon('plus'), 'Selector')));
      } else if (isTpl && ['text', 'quote', 'image', 'gallery', 'doc'].includes(s.type)) {
        body.appendChild(tplSlot(s));
      } else if (s.type === 'members') {
        s.ids ||= [];
        if (isTpl) body.appendChild(h('div.tpl-val', 'Los miembros se eligen en cada entrada'));
        else {
          const grid = h('div.member-grid');
          for (const id of s.ids) {
            const ch = b.characters.find(x => x.id === id); if (!ch) continue;
            grid.appendChild(h('div.member-card', { title: 'Abrir ficha', onclick: e => { if (!e.target.closest('button')) App.go({ name: 'characters', bookId: b.id, id: ch.id }); } },
              h('span.avatar', { style: { backgroundImage: U.bg(ch.image) } }, !ch.image && U.initials(ch.name)),
              h('div.grow', { style: { minWidth: 0 } }, h('b', ch.name || 'Sin nombre'), h('span', ch.role || '')),
              h('button.icon-btn', { title: 'Quitar de la familia', onclick: () => { s.ids = s.ids.filter(x => x !== id); save(); drawMain(); } }, icon('x'))));
          }
          grid.appendChild(h('button.member-add', { onclick: () => Views.connections.pickMember(b, s.ids, ch => { s.ids.push(ch.id); save(); drawMain(); }) }, icon('plus'), 'Añadir miembro'));
          body.appendChild(grid);
        }
      } else if (s.type === 'text') {
        body.appendChild(mentionText(s));
      } else if (s.type === 'quote') {
        const ta = h('textarea.text-block', { placeholder: s.hint || '“Escribe una cita…', oninput: e => { s.content = e.target.value; save(); autosize(e.target); } });
        ta.value = s.content || ''; setTimeout(() => autosize(ta));
        body.appendChild(h('div.quote-block', ta));
      } else if (s.type === 'image') {
        // Sin imagen: recuadro punteado para elegir, soltar, pegar o enlazar; con imagen: el diseño de siempre
        const im = s.src ? h('div.image-block.has', { style: { backgroundImage: U.bg(s.src) }, onclick: async () => { const src = await UI.pickCropped(); if (src) { s.src = src; save(); drawMain(); } } },
          h('button.img-trash', { title: 'Eliminar imagen', onclick: e => { e.stopPropagation(); s.src = null; save(); drawMain(); } }, icon('trash-2')))
          : UI.imageDrop({ cls: 'image-block-drop', crop: {}, sub: s.hint || undefined, onPick: src => { s.src = src; save(); drawMain(); } });
        body.append(im);
      } else if (s.type === 'gallery') {
        if (s.hint) body.appendChild(h('p.sec-hint', s.hint));
        body.appendChild(UI.imageStrip(s.images, save));
      } else if (s.type === 'table') {
        const addCol = () => { s.cols.push('Cabecera ' + (s.cols.length + 1)); s.rows.forEach(r => r.push('')); save(); drawMain(); };
        const addRow = () => { s.rows.push(s.cols.map(() => '')); save(); drawMain(); };
        const table = h('table',
          h('tr', s.cols.map((col, ci) => h('th', h('input', { value: col, oninput: e => { s.cols[ci] = e.target.value; save(); } }))),
            h('th.tcol-add', h('button.icon-btn', { title: 'Añadir columna', onclick: addCol }, icon('plus')))),
          s.rows.map((row, ri) => h('tr', row.map((cell, ci) => h('td', h('input', { value: cell, placeholder: 'Datos…', oninput: e => { row[ci] = e.target.value; save(); } }))),
            h('td.tcol-add', h('button.icon-btn', { title: 'Quitar fila', onclick: () => { s.rows.splice(ri, 1); save(); drawMain(); } }, icon('x'))))),
          h('tr.trow-add', h('td', { colspan: String(s.cols.length + 1) }, h('button.trow-btn', { title: 'Añadir fila', onclick: addRow }, icon('plus'), 'Añadir fila'))),
          h('tr.tfoot', s.cols.map((_, ci) => h('td', s.cols.length > 1 && h('button.icon-btn', { title: 'Quitar columna', onclick: () => { s.cols.splice(ci, 1); s.rows.forEach(r => r.splice(ci, 1)); save(); drawMain(); } }, icon('x')))), h('td')));
        body.append(h('div.table-block', table), h('div.block-adds', { style: { borderTop: 'none' } },
          h('button.link-btn', { onclick: addRow }, icon('plus'), 'Añadir fila'),
          h('button.link-btn', { onclick: addCol }, icon('plus'), 'Añadir columna')));
      } else if (s.type === 'doc') {
        const load = async () => { const d = await pickDocument(s.accept); if (!d) return; Object.assign(s, d); if (!s.title) s.title = d.name.replace(/\.[^.]+$/, ''); save(); drawMain(); drawToc(); };
        if (!s.src) body.appendChild(h('div.doc-drop', { onclick: load }, icon('file-up'), h('div', h('b', 'Cargar documento'), h('div.small.muted', s.hint || ((s.accept === 'pdf' ? 'Solo PDF' : s.accept === 'word' ? 'Solo Word (.docx, .doc)' : 'PDF o Word (.docx, .doc)') + '. Podrás leerlo aquí mismo.')))));
        else body.append(
          h('div.doc-bar',
            h('span.doc-ic', icon(s.ext === 'pdf' ? 'file-text' : 'file-type')), h('div.grow', h('b', s.name), h('div.small.muted.ui', s.ext.toUpperCase())),
            h('button.btn.sm', { onclick: () => openReader(s) }, icon('book-open'), 'Leer'),
            h('button.btn.sm.ghost', { title: 'Abrir con la app del sistema', onclick: () => window.native.openMedia(s.src) }, icon('external-link')),
            h('button.btn.sm.ghost', { title: 'Reemplazar documento', onclick: load }, icon('refresh-cw')),
            h('button.btn.sm.ghost.danger', { title: 'Quitar documento', onclick: () => { s.src = null; s.name = ''; s.ext = ''; save(); drawMain(); } }, icon('trash-2'))),
          docViewer(s));
      } else if (s.type === 'stats') {
        const radarBox = h('div');
        const drawRadar = () => { radarBox.innerHTML = ''; const r = radar(s.items); if (r) radarBox.appendChild(r); };
        s.items.forEach((it, j) => {
          const val = h('input.sv', { type: 'number', min: 0, max: 100, value: it.value });
          const sl = UI.range({ min: 0, max: 100, value: it.value, oninput: v => { it.value = v; val.value = v; save(); drawRadar(); } });
          val.addEventListener('input', () => { it.value = U.clamp(Number(val.value) || 0, 0, 100); sl.value = it.value; sl.dispatchEvent(new Event('input')); });
          body.appendChild(h('div.stat-row',
            h('input.sn', { value: it.label, oninput: e => { it.label = e.target.value; save(); drawRadar(); } }), h('b.muted', ':'), sl, val,
            h('button.icon-btn', { title: 'Quitar', onclick: () => { s.items.splice(j, 1); save(); drawMain(); } }, icon('trash-2'))));
        });
        const newStat = h('input.line-input.grow', { placeholder: 'Nueva estadística…' });
        const addStat = () => { if (!newStat.value.trim()) return; s.items.push({ id: U.uid(), label: newStat.value.trim(), value: 50 }); save(); drawMain(); };
        newStat.addEventListener('keydown', e => { if (e.key === 'Enter') addStat(); });
        body.append(h('div.row', { style: { borderTop: '1px solid var(--line)', paddingTop: '12px', marginTop: '8px' } }, newStat, h('button.btn.soft.sm', { onclick: addStat }, icon('plus'), 'Añadir')), radarBox);
        drawRadar();
      }
      return h('div.sblock', { id: 'sec-' + s.id }, head, body);
    }

    /* ----- Línea de tiempo del personaje ----- */
    function timeline() {
      const rerender = () => drawMain();
      const evs = Store.allEvents(b).filter(({ ev }) => (wiki ? ev.wikiLinks : ev.characters || []).includes(c.id)).sort((x, y) => Cal.compare(x.ev.date, y.ev.date));
      const groups = [];
      for (const it of evs) {
        const key = Cal.groupLabel(b.calendar, it.ev);
        let g = groups.find(x => x.key === key);
        if (!g) groups.push(g = { key, items: [] });
        g.items.push(it);
      }
      return h('div',
        h('div.row.between', { style: { alignItems: 'flex-end', paddingBottom: '18px', borderBottom: '1px solid var(--line)', marginBottom: '26px' } },
          h('div', h('div.spaced', 'Línea de tiempo'), h('p.ui.small.muted', { style: { maxWidth: '420px', marginTop: '6px' } }, wiki ? 'Todos los eventos vinculados a esta entrada: los mismos que muestran Tramas, el calendario y la cronología.' : 'Todos los eventos en los que participa este personaje: los mismos que muestran Tramas, el calendario y la cronología.')),
          h('div.row', h('button.link-btn', { onclick: () => App.go({ name: 'plots', bookId: b.id }) }, icon('arrow-up-right'), 'Abrir en tramas'),
            h('button.btn.primary', { onclick: () => Views.plots.openEvent(b, null, b.plots[0], rerender, null, wiki ? { wikiLinks: [c.id] } : { characters: [c.id] }) }, icon('plus'), 'Añadir evento'))),
        evs.length ? h('div.ctl', groups.map(g => [
          h('div.lbl', { style: { margin: '10px 0 12px' } }, g.key),
          g.items.map(({ ev, plot }) => h('div.ctl-item', h('div.ctl-card', {
            style: { '--ev-color': ev.color || plot.color, backgroundImage: U.bg(ev.images?.[0]) },
            onclick: () => Views.plots.openEvent(b, ev, plot, rerender)
          }, ev.images?.[0] && h('div.fade'),
            h('b', ev.icon && icon(ev.icon), ev.title),
            h('div.meta', h('span', icon(ev.placed === false ? 'inbox' : 'layout-grid'), ev.placed === false ? ' Sin colocar' : ' En el tablero'),
              (ev.characters || []).filter(id => id !== c.id || wiki).slice(0, 3).map(id => b.characters.find(x => x.id === id)).filter(Boolean).map(x => h('span', icon('users'), ' ' + x.name))),
            ev.desc && h('p', ev.desc.length > 140 ? ev.desc.slice(0, 140) + '…' : ev.desc))))
        ])) : h('div.empty', h('h3', 'Sin eventos'), h('p', wiki ? 'Añade aquí un evento o vincula esta entrada a cualquier evento en Tramas: aparecerá aquí automáticamente.' : 'Añade aquí un evento de su vida o vincula este personaje a cualquier evento en Tramas: aparecerá aquí automáticamente.')));
    }

    /* ----- Barra flotante inferior: bloques + paginador ----- */
    function sheetBar() {
      const blocks = h("div.block-toolbar", (wiki ? [...CHAR_BLOCKS.filter(t => t !== "stats"), ...(W.isFamily(b, c) ? ["members"] : [])] : CHAR_BLOCKS).map(t => BLOCKS.find(x => x[0] === t)).map(([type, ic, label]) => h("button", { title: "Añadir " + label.toLowerCase(), onclick: () => {
        if (type === "members") {
          // Miembros: solo se añade la sección; los personajes se eligen con su botón "Añadir miembro"
          const all = [...c.sections, ...(c.pages || []).flatMap(p => p.sections || [])];
          let blk = all.find(x => x.type === "members");
          if (!blk) {
            blk = newBlock("members");
            blk.ids = (c.links || []).filter(l => l.type === "character").map(l => l.id).filter(id => b.characters.some(x => x.id === id));
            secs().push(blk); save(); drawMain();
          }
          setTimeout(() => document.getElementById("sec-" + blk.id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
          return;
        }
        const blk = newBlock(type);
        secs().push(blk); save(); drawMain();
        setTimeout(() => document.getElementById("sec-" + blk.id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
      } }, icon(ic))));
      const label = h("button.pg-name", { title: "Clic para cambiar el nombre" }, pageName(page));
      label.onclick = () => {
        const inp = h("input.pg-input", { value: pageName(page), maxlength: 40 });
        let finished = false;
        const done = ok => {
          if (finished) return; finished = true;
          if (ok) { const v = inp.value.trim() || ("Página " + (page + 1)); if (page === 0) c.pageName = v; else c.pages[page - 1].name = v; save(); }
          drawMain();
        };
        inp.addEventListener("keydown", e => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
        inp.addEventListener("blur", () => done(true));
        label.replaceWith(inp); inp.focus(); inp.select();
      };
      const listBtn = h("button.pg-btn.pg-list", { title: "Ver páginas" }, icon("chevron-down"));
      listBtn.onclick = () => UI.menu(listBtn, [
        ...Array.from({ length: c.pages.length + 1 }, (_, i) => ({ label: pageName(i), icon: "file-text", sel: i === page, onclick: () => goPage(i) })),
        ...(c.pages.length ? ["-", { label: "Eliminar esta página", icon: "trash-2", onclick: async () => {
          if (!(await UI.confirm("Se eliminará “" + pageName(page) + "” con todas sus secciones.", { title: "¿Eliminar página?" }))) return;
          if (page === 0) { const first = c.pages.shift(); c.sections = first.sections; c.pageName = first.name; }
          else c.pages.splice(page - 1, 1);
          save(); goPage(Math.max(0, page - 1));
        } }] : [])
      ], { plain: true, title: "Páginas", align: "right" });
      const addBtn = h("button.pg-btn", { title: "Añadir página" }, icon("plus"));
      addBtn.onclick = () => UI.menu(addBtn, [
        { label: "Página en blanco", icon: "file-plus", onclick: () => { c.pages.push({ id: U.uid(), name: "Página " + (c.pages.length + 2), sections: [] }); save(); goPage(c.pages.length); } },
        { label: "Copia de esta página", icon: "copy", onclick: () => { c.pages.push({ id: U.uid(), name: pageName(page) + " (copia)", sections: Store.cloneSections(secs()) }); save(); goPage(c.pages.length); } }
      ], { plain: true, align: "right" });
      const pager = h("div.pager",
        h("button.pg-btn", { title: "Página anterior", disabled: page === 0, onclick: () => goPage(page - 1) }, icon("chevron-left")),
        h("div.pg-mid", label, listBtn),
        h("button.pg-btn", { title: "Página siguiente", disabled: page >= c.pages.length, onclick: () => goPage(page + 1) }, icon("chevron-right")),
        h("span.pg-sep"), addBtn);
      return h("div.sheet-bar", blocks, isTpl ? null : pager);
    }

    function drawMain() {
      main.innerHTML = '';
      main.parentElement?.classList.toggle('tl-only', showTimeline);
      if (showTimeline) main.appendChild(timeline());
      else {
        main.append(page === 0 ? identity() : h("div.page-head", h("div.spaced", pageName(page)), h("p.small.muted.italic", "Página " + (page + 1) + " de " + (c.pages.length + 1) + " · " + (c.name || "Nuevo personaje"))),
          secs().map(sectionEl),
          !secs().length && page > 0 ? h("div.page-empty", icon("file-plus"), h("p", "Página en blanco. Añade secciones con la barra inferior.")) : null,
          sheetBar());
      }
      if (isTpl) main.querySelectorAll("textarea.av, .attr .chip-input input, textarea.text-block, .table-block td input, input.sv, .stat-row input[type=range]").forEach(el => { el.disabled = true; if ("placeholder" in el) el.placeholder = el.matches("textarea.text-block") ? "El contenido se escribe en cada ficha" : "—"; });
      drawToc();
      U.refreshIcons(main);
    }

    /* ----- Columna lateral: imagen ----- */
    const polaroid = h('div.polaroid', { title: 'Cambiar imagen' });
    const drawPolaroid = () => {
      polaroid.innerHTML = '';
      polaroid.classList.toggle('empty', !c.image);
      polaroid.title = c.image ? 'Cambiar imagen' : '';
      polaroid.append(
        c.image ? h('div.img', { style: { backgroundImage: U.bg(c.image) } })
          // Sin imagen: recuadro punteado para elegir, soltar, pegar o enlazar (se recorta en 3:4)
          : h('div.img.img-drop', UI.imageDrop({ cls: 'polaroid-drop', crop: { aspect: 3 / 4 }, sub: 'Suelta una imagen aquí o haz clic para elegir una.', onPick: src => { c.image = src; save(); drawPolaroid(); } })),
        c.image && h('button.img-trash', { title: 'Eliminar imagen', onclick: e => { e.stopPropagation(); c.image = null; save(); drawPolaroid(); } }, icon('trash-2')));
      U.refreshIcons(polaroid);
    };
    polaroid.onclick = async e => { if (!c.image || e.target.closest('.imgdrop')) return; const src = await UI.pickCropped({ aspect: 3 / 4 }); if (!src) return; c.image = src; save(); drawPolaroid(); };
    drawPolaroid();

    /* ----- En el manuscrito: documentos del Atelier donde se menciona este personaje o entrada ----- */
    const msBox = h('div.ms-list');
    const drawMs = () => {
      msBox.innerHTML = '';
      if (isTpl) return;
      const A = b.atelier || { docs: [] };
      const trashed = d => { let x = d; while (x) { if (x.trashed) return true; x = A.docs.find(p => p.id === x.parentId); } return false; };
      const key = `data-id="${orig.id}"`;
      const docs = A.docs.filter(d => d.type === 'doc' && !trashed(d) && (d.content || '').includes(key))
        .map(d => ({ d, n: (d.content || '').split(key).length - 1 }));
      if (!docs.length) { msBox.appendChild(h('p.ms-empty', wiki ? 'Esta entrada aún no aparece en ningún documento del Atelier.' : 'Este personaje aún no aparece en ningún documento del Atelier.')); return; }
      for (const { d, n } of docs) msBox.appendChild(h('a.ms-link', { onclick: () => readDoc(d) }, h('span.ms-dash'), h('span.ms-t', d.title || 'Sin título'), h('small', '×' + n)));
    };
    /** Documento del Atelier en solo lectura, con un botón para editarlo en el Atelier */
    function readDoc(d) {
      const page = h('div.ms-page', { html: U.sanitize ? U.sanitize(d.content || '') : (d.content || '') });
      page.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
      page.querySelectorAll('span[data-type][data-id]').forEach(x => x.classList.add('mention'));
      page.querySelectorAll(`.mention[data-id="${orig.id}"]`).forEach(x => x.classList.add('me'));
      const m = UI.modal({ title: d.title || 'Sin título', sub: `${U.fmtNum(d.words || 0)} palabras · solo lectura`, size: 'wide', cls: 'ms-modal', body: page,
        footer: [h('button.btn.ghost', { onclick: () => m.close() }, 'Cerrar'),
          h('button.btn.primary', { onclick: () => { m.close(); document.querySelectorAll('.modal.at-fiche').forEach(x => x.closest('.modal-backdrop')?.remove()); App.go({ name: 'atelier', bookId: b.id, id: d.id }); } }, icon('pencil'), 'Editar en el Atelier')] });
      U.refreshIcons(m.box);
      setTimeout(() => page.querySelector('.mention.me')?.scrollIntoView({ block: 'center' }), 60);
    }
    drawMs();

    /* ----- Linaje familiar (entradas de la categoría Familias de la wiki) -----
       Se edita como borrador: los cambios se aplican (wiki y árbol genealógico) al pulsar Guardar. */
    const famBox = h('div');
    const famCat = () => b.wikiCategories.find(x => x.key === 'families');
    const allFams = () => { const cat = famCat(); return cat ? b.wiki.filter(w => w.categoryId === cat.id) : []; };
    const mentions = w => (w.body || '').includes(`data-id="${c.id}"`) || (w.sections || []).some(sc => (sc.content || '').includes(`data-id="${c.id}"`));
    const famDraft = new Set(allFams().filter(w => (w.links || []).some(l => l.id === orig.id)).map(w => w.id));
    const famStart = new Set(famDraft);
    /** Aplica el linaje del borrador: vínculos en la wiki y tarjetas en los árboles genealógicos. */
    const commitFamilies = () => {
      for (const w of allFams()) {
        const had = famStart.has(w.id), has = famDraft.has(w.id);
        if (had === has) continue;
        w.links ||= [];
        if (has && !w.links.some(l => l.id === orig.id)) w.links.push({ id: orig.id, type: 'character' });
        if (!has) w.links = w.links.filter(l => l.id !== orig.id);
        for (const g of b.graphs.filter(x => x.type === 'tree')) {
          if (has) {
            if (g.nodes.some(n => n.charId === orig.id)) continue;
            const mates = g.nodes.filter(n => n.fam === w.id);
            const x = mates.length ? Math.max(...mates.map(n => n.x)) + 300 : 0, y = mates.length ? mates[0].y : 0;
            g.nodes.push({ charId: orig.id, x, y, fam: w.id });
          } else {
            g.nodes = g.nodes.filter(n => !(n.charId === orig.id && n.fam === w.id));
            for (const x of b.characters) x.relations = (x.relations || []).filter(r => !(r.graphId === g.id && !g.nodes.some(n => n.charId === orig.id) && (x.id === orig.id || r.targetId === orig.id)));
          }
        }
      }
      famStart.clear(); famDraft.forEach(id => famStart.add(id));
    };
    const drawFam = () => {
      famBox.innerHTML = '';
      const fams = allFams();
      const linked = fams.filter(w => famDraft.has(w.id) || mentions(w));
      if (linked.length) famBox.appendChild(h('div.rel-list', linked.map(w => h('div.rel-item.fam' + (famDraft.has(w.id) !== famStart.has(w.id) ? '.pending' : ''),
        h('div.avatar', { style: { backgroundImage: U.bg(w.image) } }, !w.image && icon('git-fork')),
        h('div.grow', { style: { cursor: 'pointer' }, onclick: () => App.go({ name: 'wiki', bookId: b.id, id: w.id }) }, h('div', { style: { fontWeight: 700, fontSize: '13px' } }, w.title || 'Sin título'), h('div.lbl', famDraft.has(w.id) && !famStart.has(w.id) ? 'Linaje · sin guardar' : 'Linaje')),
        famDraft.has(w.id) && h('button.icon-btn', { title: 'Desvincular', onclick: () => { famDraft.delete(w.id); save(); drawFam(); } }, icon('x'))))));
      else famBox.appendChild(h('p.small.muted.italic', { style: { marginBottom: '10px' } }, fams.length ? 'Sin linaje asignado.' : 'Los linajes se crean en la Wiki, en la categoría Familias.'));
      const free = fams.filter(w => !linked.includes(w));
      const btn = h('button.btn.dashed', { style: { width: '100%' } }, icon('git-fork'), fams.length ? 'Vincular a un linaje' : 'Crear linaje en la Wiki');
      btn.onclick = () => {
        if (!fams.length) return App.go({ name: 'wiki', bookId: b.id });
        UI.menu(btn, [
          ...free.map(w => ({ label: w.title || 'Sin título', icon: 'git-fork', onclick: () => { famDraft.add(w.id); save(); UI.sound('click'); drawFam(); } })),
          ...(free.length ? ['-'] : []),
          { label: 'Crear o editar linajes en la Wiki', icon: 'book-open', onclick: () => App.go({ name: 'wiki', bookId: b.id }) }
        ], { plain: true, title: 'Linajes de la Wiki' });
      };
      famBox.appendChild(btn);
      U.refreshIcons(famBox);
    };
    drawFam();

    /* ----- Relaciones (tabla): personaje · direccionalidad · tipo · eliminar -----
       Se editan en un borrador de todas las relaciones del libro: los cambios (también los que tocan
       a otros personajes) solo se aplican al pulsar Guardar. Las filas siguen el orden de creación. */
    const relBox = h('div.rel-table');
    let pendingRows = 0; // filas nuevas aún sin personaje
    const draftRel = new Map(b.characters.map(x => [x.id, JSON.parse(JSON.stringify(x.relations || []))]));
    if (!draftRel.has(c.id)) draftRel.set(c.id, JSON.parse(JSON.stringify(c.relations || [])));
    // Relaciones antiguas sin orden: se les asigna uno estable a partir del actual
    let ordSeed = 0;
    for (const x of [c.id, ...b.characters.map(y => y.id).filter(id => id !== c.id)]) for (const r of draftRel.get(x) || []) if (r.ord == null && (x === c.id || r.targetId === c.id)) r.ord = ++ordSeed;
    const proxies = new Map();
    /** Vista de un personaje cuyas relaciones apuntan al borrador. */
    const pc = id => {
      if (!proxies.has(id)) {
        const ch = id === c.id ? c : b.characters.find(x => x.id === id);
        if (!ch) return null;
        proxies.set(id, { id, get name() { return ch.name; }, get image() { return ch.image; }, get role() { return ch.role; },
          get relations() { if (!draftRel.has(id)) draftRel.set(id, []); return draftRel.get(id); }, set relations(v) { draftRel.set(id, v); } });
      }
      return proxies.get(id);
    };
    const liveC = () => pc(c.id);
    const persistRel = () => { c.relations = JSON.parse(JSON.stringify(draftRel.get(c.id) || [])); save(); };
    /** Aplica el borrador de relaciones a todos los personajes (al pulsar Guardar). */
    const commitRelations = () => {
      for (const x of b.characters) if (x.id !== orig.id && draftRel.has(x.id)) x.relations = JSON.parse(JSON.stringify(draftRel.get(x.id)));
      return JSON.parse(JSON.stringify(draftRel.get(c.id) || []));
    };
    /** Todas las relaciones en las que participa este personaje, estén guardadas en él o en el otro. */
    const relRows = () => {
      const me = liveC();
      const rows = me.relations.map(r => ({ r, owner: me, other: pc(r.targetId) }));
      for (const [id, rels] of draftRel) if (id !== c.id) for (const r of rels) if (r.targetId === c.id) rows.push({ r, owner: pc(id), other: pc(id) });
      return rows.filter(x => x.other).sort((p, q) => (p.r.ord ?? 0) - (q.r.ord ?? 0));
    };
    const removeRel = row => { row.owner.relations = row.owner.relations.filter(r => r !== row.r); };
    const nextOrd = () => Math.max(0, ...relRows().map(x => x.r.ord || 0)) + 1;
    /** Guarda la relación en el lugar correcto: mutua en este personaje; individual en el otro (otro → este). */
    const placeRel = (otherId, props) => {
      const me = liveC(), other = pc(otherId);
      if (!other) return false;
      const rel = { id: props.id || U.uid(), type: props.type || 'aliado', directional: !!props.directional, ord: props.ord ?? nextOrd() };
      for (const k of ['label', 'color', 'icon']) if (props[k]) rel[k] = props[k];
      if (rel.directional && props.out) me.relations.push({ ...rel, targetId: otherId });
      else if (rel.directional) other.relations.push({ ...rel, targetId: c.id });
      else me.relations.push({ ...rel, targetId: otherId });
      return true;
    };
    const typeBadge = (r, onPick, row) => {
      const t = Views.connections.typeOf(r);
      const color = r.color || t.color;
      const bg = t.bg || `color-mix(in srgb, ${color} 12%, #fff)`;
      const btn = h('button.rel-badge', { style: { color, background: bg, borderColor: `color-mix(in srgb, ${color} 22%, transparent)` } },
        icon(r.icon || t.icon), h('span', r.label || t.label), h('span.chev', icon('chevron-down')));
      btn.onclick = () => UI.menu(btn, [
        ...Views.connections.REL_TYPES.map(x => ({ label: x.label, icon: x.icon, sel: !r.label && t.key === x.key, onclick: () => onPick({ type: x.key }) })),
        ...(Views.connections.customTypes().length ? ['-', ...Views.connections.customTypes().map(x => ({ label: x.label, icon: x.icon, sel: t.key === x.key, onclick: () => onPick({ type: x.key }) }))] : []),
        '-',
        { label: 'Más opciones…', icon: 'sliders-horizontal', onclick: () => { if (!row) return; const ord = r.ord; Views.connections.defineRelation(b, liveC(), row.other, () => { for (const x of relRows()) if (x.r.id === r.id) x.r.ord = ord; persistRel(); drawRel(); }, { owner: row.owner, r }); } }
      ], { plain: true, title: 'Tipo de relación', align: 'right' });
      return btn;
    };
    const arrowBtn = (mode, onToggle) => h('button.rel-dir.' + mode, {
      title: mode === 'mutual' ? 'Relación mutua · clic: de ese personaje hacia este' : mode === 'in' ? 'De ese personaje hacia este · clic: de este hacia ese' : 'De este personaje hacia ese · clic: mutua',
      onclick: onToggle
    }, icon(mode === 'mutual' ? 'arrow-right-left' : mode === 'in' ? 'arrow-right' : 'arrow-left'));
    const drawRel = () => {
      relBox.innerHTML = '';
      relBox.appendChild(h('div.rel-head', h('span', 'Personaje'), h('span', 'Relación')));
      for (const row of relRows()) {
        const { r, owner, other } = row;
        const mode = !r.directional ? 'mutual' : owner.id === c.id ? 'out' : 'in';
        const props = () => ({ id: r.id, ord: r.ord, type: r.type, label: r.label, color: r.color, icon: r.icon });
        const who = h('button.rel-who', { title: 'Cambiar personaje' }, h('span.n', other.name || 'Sin nombre'), icon('chevron-down'));
        who.onclick = () => pickOne(b, c.id, x => { if (x.id === other.id) return; removeRel(row); placeRel(x.id, { ...props(), directional: !!r.directional, out: mode === 'out' }); persistRel(); drawRel(); });
        relBox.appendChild(h('div.rel-row',
          who,
          arrowBtn(mode, () => {
            // Ciclo: mutua → individual de ese personaje hacia este → individual de este hacia ese → mutua
            const next = mode === 'mutual' ? 'in' : mode === 'in' ? 'out' : 'mutual';
            removeRel(row); placeRel(other.id, { ...props(), directional: next !== 'mutual', out: next === 'out' }); persistRel(); UI.sound('click'); drawRel();
          }),
          typeBadge(r, p => { removeRel(row); placeRel(other.id, { ...p, id: r.id, ord: r.ord, directional: !!r.directional, out: mode === 'out' }); persistRel(); drawRel(); }, row),
          h('button.rel-del', { title: 'Eliminar relación', onclick: () => { removeRel(row); persistRel(); UI.sound('delete'); drawRel(); } }, icon('trash-2'))));
      }
      for (let i = 0; i < pendingRows; i++) {
        const who = h('button.rel-who.empty', { title: 'Elegir personaje' }, h('span.n', 'Seleccionar…'), icon('chevron-down'));
        who.onclick = () => pickOne(b, c.id, x => { if (!placeRel(x.id, { type: 'aliado', directional: false })) return; pendingRows--; persistRel(); UI.sound('success'); drawRel(); });
        relBox.appendChild(h('div.rel-row.pending',
          who,
          h('span.rel-dir.mutual.off', icon('arrow-right-left')),
          h('span.rel-badge.off', { style: { color: '#06b6d4', background: '#e6f9fc' } }, icon('shield'), h('span', 'Aliado')),
          h('button.rel-del', { title: 'Quitar fila', onclick: () => { pendingRows--; drawRel(); } }, icon('trash-2'))));
      }
      relBox.appendChild(h('button.btn.dashed.rel-add', { onclick: () => {
        if (!b.characters.some(x => x.id !== c.id)) { UI.toast('Crea otro personaje para relacionarlo', 'err'); return; }
        pendingRows++; drawRel();
      } }, icon('plus'), 'Añadir relación'));
      U.refreshIcons(relBox);
    };
    drawRel();

    const tlBtn = h('button.sq-btn' + (showTimeline ? '.on' : ''), { title: 'Línea de tiempo', onclick: () => { showTimeline = !showTimeline; tlBtn.classList.toggle('on', showTimeline); drawMain(); } }, icon('clock'));
    saveBtn = h('button.btn.primary.big.save-btn', { onclick: () => {
      if (isTpl) {
        if (!commitTemplate()) return;
        UI.sound('success'); UI.toast('Plantilla guardada');
        App.setLeaveGuard(null);
        // Abierta desde Ajustes (modal): se queda en Ajustes y solo se cierra el editor
        if (onClose) { onClose(); return; }
        // Personajes y Wiki: el editor sigue abierto tras guardar. Si la plantilla era nueva, se reabre ya como
        // plantilla existente para que los siguientes guardados la actualicen (y no creen otra)
        if (!tpl) {
          const created = Store.data.templates[Store.data.templates.length - 1];
          App.go({ name: wiki ? 'wiki' : 'characters', bookId: b.id, template: created.id, ...(route.cat ? { cat: route.cat } : {}) }, { push: false });
        }
        return;
      }
      commitDraft(); UI.sound('success'); UI.toast(wiki ? 'Entrada guardada' : 'Ficha guardada');
    } }, isTpl ? 'Guardar plantilla' : 'Guardar');
    view.appendChild(h('div.sheet-wrap' + (isTpl ? '.tpl-mode' : ''),
      h('div.sheet-top',
        !isTpl && h('button.sq-btn', { title: wiki ? 'Descargar entrada (JSON, PDF o Word)' : 'Descargar ficha (JSON, PDF o Word)', onclick: e => wiki ? W.downloadMenu(b, e.currentTarget, () => [{ ...c, title: c.name }]) : downloadMenu(b, e.currentTarget, () => [c]) }, icon('download')),
        !isTpl && tlBtn,
        wiki && !isTpl && W.isFamily(b, c) && h('button.sq-btn', { title: 'Ver árbol genealógico', onclick: () => {
          const mb = [...c.sections, ...(c.pages || []).flatMap(p => p.sections || [])].filter(x => x.type === 'members').flatMap(x => x.ids || []);
          W.familyView(b, c, mb.length ? mb : (c.links || []).filter(l => l.type === 'character').map(l => l.id), { onChange: ids => {
            // Lo editado en el árbol pasa a la sección Miembros (y al guardar, a Conexiones)
            const blocks = [...c.sections, ...(c.pages || []).flatMap(p => p.sections || [])].filter(x => x.type === 'members');
            const before = JSON.stringify(blocks.map(x => x.ids || []));
            if (!blocks.length && ids.length) { const nb = newBlock('members'); c.sections.push(nb); blocks.push(nb); }
            blocks.forEach(x => x.ids = [...ids]);
            const w0 = b.wiki.find(x => x.id === c.id);
            if (w0) c.links = JSON.parse(JSON.stringify(w0.links || []));
            if (JSON.stringify(blocks.map(x => x.ids || [])) !== before) save();
            drawMain();
          }, onSave: () => { commitDraft(); UI.toast('Entrada guardada'); } });
        } }, icon('users')),
        saveBtn,
        h('button.close-x', { title: 'Cerrar', onclick: close }, icon('x'))),
      h('div.sheet',
        main,
        isTpl ? h('div.sheet-side', h('div', h('div.spaced.sm', { style: { marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid var(--line)' } }, 'Tabla de contenidos'), toc)) : wiki ? h('div.sheet-side',
          h('div', h('div.lbl.accent', { style: { letterSpacing: '3px', marginBottom: '14px' } }, 'Imagen de portada'), polaroid),
          h('div', h('div.spaced.sm', { style: { marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid var(--line)' } }, 'Tabla de contenidos'), toc),
          h('div', h('div.spaced.sm.ms-head', 'En el manuscrito'), msBox)) : h('div.sheet-side',
          h('div', h('div.lbl.accent', { style: { letterSpacing: '3px', marginBottom: '14px', textAlign: 'center' } }, 'Imagen del personaje'), polaroid),
          h('div', h('div.spaced.sm', { style: { marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid var(--line)' } }, 'Tabla de contenidos'), toc),
          h('div', h('div.spaced.sm.ms-head', 'En el manuscrito'), msBox),
          h('div', h('div.spaced.sm', { style: { marginBottom: '14px' } }, 'Linaje familiar'), famBox),
          h('div', h('div.spaced.sm', { style: { marginBottom: '14px' } }, 'Relaciones'), relBox),
          h('button.btn.ghost.danger.sm', { onclick: () => removeCharacter(b, orig, () => { dirty = false; App.setLeaveGuard(null); App.go({ name: 'characters', bookId: b.id }, { push: false }); }) }, icon('trash-2'), 'Eliminar personaje')))));
    drawMain();
  }

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    if (route.tab === 'connections') return Views.connections.render(view, route);
    if (route.group === 'new' || route.editGroup) return groupEditor(view, b, route.group);
    if (route.template) {
      const tpl = route.template === "new" ? null : Store.data.templates.find(t => t.id === route.template);
      if (route.template !== "new" && !tpl) return list(view, b);
      const pseudo = { id: "tpl-" + (tpl?.id || "new"), name: tpl?.name || "", role: "", image: null, sections: tpl ? Store.cloneSections(tpl.sections) : [], tags: [], alias: [], relations: [], pages: [] };
      return sheet(view, b, pseudo, route, { tpl });
    }
    const c = route.id && b.characters.find(x => x.id === route.id);
    if (c) sheet(view, b, c, route); else list(view, b);
  }

  return { render, ROLES, card, createCharacter, sheet, sheetsHtml, wordBlob, newBlock, BLOCKS, folder, groupEditor };
})();
