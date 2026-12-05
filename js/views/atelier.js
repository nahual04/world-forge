/* ATELIER: explorador de documentos (libros, carpetas, páginas web), editor enriquecido con menciones (@),
   léxico del mundo, objetivos y actividad diaria de escritura. */
'use strict';
(window.Views ||= {}).atelier = (() => {
  const { h, icon } = U;
  const STATUS = { none: 'Ninguno', draft: 'Borrador', revising: 'Revisando', final: 'Final', stuck: 'Atascado', archived: 'Archivado' };
  // Color de cada estado (se puede cambiar desde el menú Estado; se guarda por libro)
  const STATUS_COLOR = { draft: '#F08A7E', revising: '#F2B88C', final: '#93B8A4', stuck: null, archived: null };
  const statusColor = (A, k) => A?.statusColors?.[k] || STATUS_COLOR[k] || null;
  const statusDot = (A, k) => k === 'none' || !k ? null : h('span.at-sdot.st-' + k + (statusColor(A, k) ? '.has' : ''), { style: statusColor(A, k) ? { background: statusColor(A, k) } : {} });
  const state = {}; // por libro: { sel, q, filter, sideOpen, act, year, month, week, open:{} }
  let session = { words: 0, start: Date.now() };
  const now = () => new Date().toISOString();
  // Números con coma en los miles (10,000); sin abreviaturas con punto decimal
  const kfmt = n => U.fmtNum(n || 0);

  /* ---------- Datos: árbol de nodos (documentos, carpetas, libros y páginas web) ---------- */
  const textToHtml = t => String(t || '').split(/\n{2,}|\n/).map(p => `<p>${U.esc(p) || '<br>'}</p>`).join('');
  function ensure(b) {
    const A = b.atelier;
    A.lexicon ||= [];
    A.open ||= {};
    if (A.v2) return A;
    const book = { id: U.uid(), type: 'book', title: 'Libro 1', parentId: null, createdAt: now(), updatedAt: now() };
    const man = { id: U.uid(), type: 'folder', kind: 'manuscript', title: 'Manuscrito', parentId: book.id, createdAt: now(), updatedAt: now() };
    const res = { id: U.uid(), type: 'folder', kind: 'research', title: 'Investigación', parentId: book.id, createdAt: now(), updatedAt: now() };
    const docs = (A.docs || []).map(d => ({ ...d, type: 'doc', parentId: man.id, status: d.status || 'none', content: /<\w+/.test(d.content || '') ? d.content : textToHtml(d.content) }));
    A.docs = [book, man, res, ...docs];
    A.open[book.id] = A.open[man.id] = A.open[res.id] = true;
    A.v2 = true;
    return A;
  }
  const isContainer = n => n && (n.type === 'folder' || n.type === 'book');
  const kids = (A, id) => A.docs.filter(x => (x.parentId || null) === id && !x.trashed);
  const ancestors = (A, n) => { const out = []; let p = A.docs.find(x => x.id === n?.parentId); while (p) { out.push(p); p = A.docs.find(x => x.id === p.parentId); } return out; };
  const inTrash = (A, n) => n.trashed || ancestors(A, n).some(x => x.trashed);
  const wordsOf = (A, n) => n.type === 'doc' ? (n.words || 0) : kids(A, n.id).reduce((a, k) => a + wordsOf(A, k), 0);
  const nodeIcon = n => n.icon ? n.icon : n.type === 'book' ? 'book' : n.type === 'web' ? 'globe' : n.type === 'folder' ? (n.kind === 'manuscript' ? 'book-open' : n.kind === 'research' ? 'library' : 'folder') : 'file-text';
  /** Documentos que forman el manuscrito (todo salvo Investigación y la papelera), en orden del árbol. */
  function manuscriptDocs(A) {
    const out = [];
    const walk = pid => { for (const n of kids(A, pid)) { if (n.kind === 'research' || n.type === 'web') continue; if (n.type === 'doc') out.push(n); else walk(n.id); } };
    walk(null);
    return out;
  }

  /** Documentos que cuentan para el objetivo ("Qué cuenta": manuscrito o todos los documentos). */
  const countedDocs = A => A.countScope === 'all' ? A.docs.filter(x => x.type === 'doc' && !inTrash(A, x)) : manuscriptDocs(A);
  const counts = (A, d) => countedDocs(A).includes(d);
  const goalMode = A => A.goalMode || (A.dailySet ? (A.deadline ? 'deadline' : 'fixed') : 'none');
  /** Meta diaria efectiva: fija, o repartida hasta la fecha límite. */
  /** Días de escritura (lunes = 0 … domingo = 6). Por defecto, todos. */
  const writeDays = A => Array.isArray(A.writeDays) && A.writeDays.length === 7 ? A.writeDays : [true, true, true, true, true, true, true];
  const wdIdx = d => (d.getDay() + 6) % 7;
  const isWriteDay = (A, d = new Date()) => writeDays(A)[wdIdx(d)];
  /** Días de escritura que quedan desde hoy (incluido) hasta la fecha límite. */
  function writeDaysLeft(A, deadline) {
    const end = new Date(deadline + 'T00:00:00'), d = new Date(); d.setHours(0, 0, 0, 0);
    let n = 0;
    for (let i = 0; d <= end && i < 4000; i++, d.setDate(d.getDate() + 1)) if (isWriteDay(A, d)) n++;
    return n;
  }
  function dailyTarget(A) {
    const mode = goalMode(A);
    if (mode !== 'none' && !isWriteDay(A)) return 0; // hoy es día de descanso
    if (mode === 'fixed') return A.target || 1000;
    if (mode === 'deadline' && A.deadline) {
      const total = countedDocs(A).reduce((a, d) => a + (d.words || 0), 0);
      const days = Math.max(1, writeDaysLeft(A, A.deadline));
      return Math.max(0, Math.ceil(((A.manuscriptTarget || 80000) - total + (A.log[U.dayKey()] || 0)) / days));
    }
    return 0;
  }
  const ago = iso => {
    const ms = Date.now() - new Date(iso || 0).getTime(), m = Math.round(ms / 6e4);
    if (m < 1) return 'Ahora'; if (m < 60) return `Hace ${m} min`;
    const hh = Math.round(m / 60); if (hh < 24) return `Hace ${hh} h`;
    const dd = Math.round(hh / 24); if (dd < 30) return `Hace ${dd} d`;
    return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  /* ---------- Tooltips de los iconos de información ([data-tip]) ---------- */
  (() => {
    let tip = null;
    const hide = () => { tip?.remove(); tip = null; };
    document.addEventListener('mouseover', e => {
      const el = e.target.closest?.('[data-tip]');
      if (!el) { hide(); return; }
      if (tip && tip._for === el) return;
      hide();
      tip = h('div.wf-tip', el.dataset.tip); tip._for = el; document.body.appendChild(tip);
      const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = r.left + r.width / 2 - tw / 2, y = r.top - th - 8;
      if (y < 8) { y = r.bottom + 8; tip.classList.add('below'); }
      x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
      tip.style.setProperty('--ax', (r.left + r.width / 2 - x) + 'px');
    });
    document.addEventListener('mousedown', hide, true);
    window.addEventListener('blur', hide);
  })();

  /* ---------- Plan de escritura ---------- */
  function openPlan(b, onDone) {
    const A = b.atelier;
    // Los cambios solo se quedan al pulsar Aceptar; si se cierra de otro modo, se deshacen
    const PLAN_KEYS = ['manuscriptTarget', 'goalMode', 'dailySet', 'target', 'deadline', 'writeDays', 'countScope'];
    let snap = JSON.stringify(PLAN_KEYS.map(k => A[k] ?? null));
    let accepted = false;
    const box = h('div.at-plan-body');
    const draw = () => {
      box.innerHTML = '';
      const total = countedDocs(A).reduce((a, d) => a + (d.words || 0), 0);
      m && (m.box.querySelector('.modal-head .sub').textContent = `${A.countScope === 'all' ? 'Todos los documentos' : 'Manuscrito'} · ${U.fmtNum(total)} palabras`);
      const today = A.log[U.dayKey()] || 0;
      const mode = goalMode(A);
      const target = h('input', { inputmode: 'numeric', value: A.manuscriptTarget ? U.fmtNum(A.manuscriptTarget) : '', placeholder: '80,000', onblur: e => { if (A.manuscriptTarget) e.target.value = U.fmtNum(A.manuscriptTarget); }, oninput: e => { A.manuscriptTarget = Math.max(0, parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0); Store.commit(b); chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.v === A.manuscriptTarget)); } });
      // 0 palabras (icono de prohibido): sin objetivo para el manuscrito; no se muestran barras de progreso
      const chips = h('div.at-plan-chips.four', h('button.at-plan-zero' + (!A.manuscriptTarget ? '.on' : ''), { 'data-v': 0, title: 'Sin objetivo (0 palabras)', onclick: () => { A.manuscriptTarget = 0; Store.commit(b); draw(); } }, icon('ban')), [50000, 80000, 100000].map(v => h('button' + (A.manuscriptTarget === v ? '.on' : ''), { 'data-v': v, onclick: () => { A.manuscriptTarget = v; Store.commit(b); draw(); } }, v / 1000 + 'k')));
      // Días de escritura: L M X J V S D
      const daysRow = () => h('div.at-plan-block',
        h('div.at-plan-lbl', 'Días de escritura', h('span.at-plan-q', { 'data-tip': 'Marca los días de la semana en los que piensas escribir. La meta diaria se reparte solo entre ellos; los días sin marcar son de descanso y no cuentan como fallo.' }, icon('info'))),
        h('div.at-plan-days', ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => h('button' + (writeDays(A)[i] ? '.on' : ''), { title: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][i], onclick: () => {
          const w = [...writeDays(A)]; w[i] = !w[i];
          if (!w.some(Boolean)) { UI.toast('Deja al menos un día de escritura', 'err'); return; }
          A.writeDays = w; Store.commit(b); draw();
        } }, l))));
      let goalBody;
      if (mode === 'none') goalBody = h('div.at-plan-block', h('div.at-plan-info', icon('info'), h('span', 'Sin meta diaria: tu actividad se sigue registrando, pero no verás barra de progreso mientras escribes.')));
      else if (mode === 'fixed') {
        const perDay = h('input', { type: 'number', min: 50, value: A.target || '', placeholder: '500', oninput: e => { A.target = Math.max(0, +e.target.value || 0); A.dailySet = true; Store.commit(b); fchips.querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.v === A.target)); } });
        const fchips = h('div.at-plan-chips', [250, 500, 1000].map(v => h('button' + (A.target === v ? '.on' : ''), { 'data-v': v, onclick: () => { A.target = v; A.dailySet = true; Store.commit(b); draw(); } }, String(v))));
        goalBody = [h('div.at-plan-row', h('span', 'Palabras al día'), h('label.at-plan-in', perDay, h('small', 'palabras'))), h('div.at-plan-sep'), fchips, h('div.at-plan-sep'), daysRow()];
      } else {
        // Fecha límite: botón con la fecha, atajos (1 mes…1 año) y calendario
        const fmt = iso => new Date(iso + 'T00:00:00').toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
        const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const today0 = new Date(); today0.setHours(0, 0, 0, 0);
        const setDeadline = v => { A.deadline = v; A.dailySet = true; const d = new Date(v + 'T00:00:00'); calView = { y: d.getFullYear(), m: d.getMonth() }; Store.commit(b); draw(); };
        calView ||= A.deadline ? { y: +A.deadline.slice(0, 4), m: +A.deadline.slice(5, 7) - 1 } : { y: today0.getFullYear(), m: today0.getMonth() };
        const cal = h('div.at-plan-cal');
        const drawCal = () => {
          cal.innerHTML = '';
          const first = new Date(calView.y, calView.m, 1), dim = new Date(calView.y, calView.m + 1, 0).getDate();
          const title = first.toLocaleDateString('es', { month: 'long', year: 'numeric' }).replace(/(^|\s)\S/g, x => x.toUpperCase());
          const canPrev = new Date(calView.y, calView.m, 1) > new Date(today0.getFullYear(), today0.getMonth(), 1);
          const nav = d => { const x = new Date(calView.y, calView.m + d, 1); calView = { y: x.getFullYear(), m: x.getMonth() }; drawCal(); };
          cal.append(h('div.apc-head', h('button', { disabled: !canPrev, onclick: () => nav(-1) }, icon('chevron-left')), h('b', title), h('button', { onclick: () => nav(1) }, icon('chevron-right'))),
            h('div.apc-grid', ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(l => h('span.apc-wd', l)),
              Array.from({ length: wdIdx(first) }, () => h('span')),
              Array.from({ length: dim }, (_, i) => {
                const d = new Date(calView.y, calView.m, i + 1), k = iso(d), past = d < today0;
                return h('button.apc-day' + (past ? '.past' : '') + (+d === +today0 ? '.today' : '') + (A.deadline === k ? '.sel' : ''), { disabled: past, onclick: () => setDeadline(k) }, String(i + 1));
              })));
          U.refreshIcons(cal);
        };
        drawCal();
        if (!calOpen) cal.classList.add('hidden');
        const pick = h('button.at-plan-date' + (A.deadline ? '.set' : ''), { onclick: () => { calOpen = !calOpen; cal.classList.toggle('hidden', !calOpen); } }, icon('calendar-clock'), A.deadline ? fmt(A.deadline) : 'Elige una fecha');
        const plus = months => { const d = new Date(today0); d.setMonth(d.getMonth() + months); setDeadline(iso(d)); };
        const t = dailyTarget(A), left = A.deadline ? writeDaysLeft(A, A.deadline) : 0;
        goalBody = [h('div.at-plan-row', h('span', 'Terminar el'), pick),
          h('div.at-plan-chips.four', [['1 mes', 1], ['3 meses', 3], ['6 meses', 6], ['1 año', 12]].map(([l, n]) => h('button', { onclick: () => plus(n) }, l))),
          cal, h('div.at-plan-sep'), daysRow(), h('div.at-plan-sep'),
          h('div.at-plan-block', h('div.at-plan-info', icon('info'), A.deadline
            ? h('span', 'Necesitas escribir ', h('b', U.fmtNum(isWriteDay(A) ? t : Math.ceil(Math.max(0, (A.manuscriptTarget || 80000) - total) / Math.max(1, left))) + ' palabras'), ` cada día de escritura para terminar a tiempo (${left} ${left === 1 ? 'día' : 'días'} de escritura).`)
            : h('span', 'Elige una fecha para calcular cuánto escribir cada día.')))];
      }
      const scope = h('select', { onchange: e => { A.countScope = e.target.value; Store.commit(b); draw(); } }, h('option', { value: 'manuscript' }, 'Manuscrito'), h('option', { value: 'all' }, 'Todos los documentos'));
      scope.value = A.countScope || 'manuscript';
      box.append(
        h('div.at-plan-card.today', h('span.at-cap.sm', 'Hoy'), h('b', '+' + U.fmtNum(today))),
        h('div.at-plan-h', 'Objetivo del manuscrito'),
        h('div.at-plan-card', h('div.at-plan-row', h('span', 'Objetivo'), h('label.at-plan-in', target, h('small', 'palabras'))), h('div.at-plan-sep'), chips),
        h('div.at-plan-h', 'Meta diaria'),
        h('div.at-plan-card', UI.seg([{ value: 'deadline', label: 'Fecha límite' }, { value: 'fixed', label: 'Fija' }, { value: 'none', label: 'Sin meta' }], mode, v => { A.goalMode = v; A.dailySet = v !== 'none'; if (v === 'fixed') A.target ||= 1000; Store.commit(b); draw(); }, 'at-plan-seg'), h('div.at-plan-sep'), goalBody),
        h('div.at-plan-h', 'Qué cuenta', h('span.at-plan-q', { 'data-tip': 'Elige qué documentos suman palabras al objetivo y a tu actividad diaria: solo el manuscrito (sin Investigación ni páginas web) o todos tus documentos.' }, icon('info'))),
        h('div.at-plan-card', h('div.at-plan-lbl', 'Contar palabras de'), scope));
      U.refreshIcons(box);
    };
    let m = null, calView = null, calOpen = !A.deadline;
    const clear = h('button.at-plan-clear', { onclick: async () => {
      if (!(await UI.confirm('Se quitarán el objetivo, la meta diaria y la fecha límite. Tu actividad registrada se conserva.', { title: '¿Quitar el plan de escritura?' }))) return;
      Object.assign(A, { goalMode: 'none', dailySet: false, deadline: null, manuscriptTarget: 0, target: 0, writeDays: null });
      calView = null; calOpen = true; Store.commit(b); UI.sound('delete'); draw();
      snap = JSON.stringify(PLAN_KEYS.map(k => A[k] ?? null)); // quitar el plan se aplica al momento
    } }, 'Quitar plan');
    const restore = () => { JSON.parse(snap).forEach((v, i) => { if (v === null) delete A[PLAN_KEYS[i]]; else A[PLAN_KEYS[i]] = v; }); Store.commit(b); };
    m = UI.modal({ title: 'Plan de escritura', sub: ' ', body: box, cls: 'at-plan',
      footer: [clear, h('button.btn.ghost.plain', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.primary', { onclick: () => { accepted = true; Store.commit(b); UI.sound('success'); UI.toast('Plan de escritura actualizado'); m.close(); } }, 'Aceptar')],
      onClose: () => { if (!accepted) restore(); onDone && onDone(); } });
    draw();
  }

  /* ---------- Diálogos ---------- */
  function webDialog(onOk) {
    const url = h('input', { value: 'http://' });
    const title = h('input', { placeholder: 'Opcional' });
    const ok = () => {
      let v = url.value.trim();
      if (!v || /^https?:\/\/$/i.test(v)) { url.focus(); return; }
      if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      m.close(); onOk(v, title.value.trim());
    };
    [url, title].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); }));
    const m = UI.modal({ head: false, cls: 'at-dialog',
      body: h('div', h('div.at-dialog-t', 'Nueva página web'), h('div.at-dialog-grid', h('label', 'Dirección:'), url, h('label', 'Título:'), title)),
      footer: [h('button.btn.ghost.at-txtbtn', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.primary', { onclick: ok }, 'OK')] });
    setTimeout(() => { url.focus(); url.setSelectionRange(url.value.length, url.value.length); }, 40);
  }
  function discardDialog(name) {
    return new Promise(resolve => {
      let r = false;
      const m = UI.modal({ head: false, cls: 'at-dialog.at-discard', onClose: () => resolve(r),
        body: h('p.at-discard-t', `Descartar: "${name || 'Sin título'}"?`),
        footer: [h('button.btn.ghost.at-txtbtn', { onclick: () => m.close() }, 'Cancelar'), h('button.btn.at-danger', { onclick: () => { r = true; m.close(); } }, 'Descartar')] });
    });
  }

  /** Menú con submenús (clic derecho del explorador). items: {label, icon, danger, sub:[...], onclick} | '-' */
  function richMenu(anchor, items, onClose) {
    const build = list => h('div.at-rm', list.filter(Boolean).map(it => {
      if (it === '-') return h('div.at-rm-sep');
      const el = h('div.at-rm-item' + (it.danger ? '.danger' : '') + (it.sel ? '.sel' : ''), it.lead !== undefined ? h('span.at-rm-ic.lead', it.lead) : it.icon ? h('span.at-rm-ic', icon(it.icon)) : h('span.at-rm-ic'), h('span.grow', it.label, it.check ? h('span.at-rm-check', icon('check')) : null), it.sub ? h('span.at-rm-chev', icon('chevron-right')) : null);
      if (it.sub) {
        let subEl = null;
        el.addEventListener('mouseenter', () => {
          el.parentElement.querySelectorAll(':scope > .at-rm-item.open').forEach(x => { if (x !== el) { x.classList.remove('open'); x._sub?.remove(); x._sub = null; } });
          if (el._sub) return;
          subEl = build(typeof it.sub === 'function' ? it.sub() : it.sub); subEl.classList.add('at-rm-sub');
          el.appendChild(subEl); el._sub = subEl; el.classList.add('open');
          U.refreshIcons(subEl);
          const r = el.getBoundingClientRect(), sw = subEl.offsetWidth, sh = subEl.offsetHeight;
          let x = r.right + 2, y = r.top - 6;
          if (x + sw > window.innerWidth - 8) x = r.left - sw - 2;
          if (y + sh > window.innerHeight - 8) y = Math.max(8, window.innerHeight - sh - 8);
          Object.assign(subEl.style, { left: x + 'px', top: y + 'px' });
        });
        el.addEventListener('click', e => { if (e.target.closest('.at-rm-sub')) return; e.stopPropagation(); });
      } else {
        el.addEventListener('mouseenter', () => el.parentElement.querySelectorAll(':scope > .at-rm-item.open').forEach(x => { x.classList.remove('open'); x._sub?.remove(); x._sub = null; }));
        el.addEventListener('click', e => { e.stopPropagation(); UI.closePopover(); it.onclick && it.onclick(); });
      }
      return el;
    }));
    const p = UI.popover(anchor, build(items), { onClose });
    p.el.classList.add('at-rm-pop');
    U.refreshIcons(p.el);
    return p;
  }
  const pointAnchor = e => { const a = h('div', { style: { position: 'fixed', left: e.clientX + 'px', top: e.clientY + 'px', width: '1px', height: '1px', pointerEvents: 'none' } }); document.body.appendChild(a); return a; };

  /* ---------- Menciones (@): todo lo creado en el libro ---------- */
  function mentionItems(b) {
    const out = [];
    for (const c of b.characters) out.push({ type: 'character', id: c.id, name: c.name || 'Sin nombre', kind: 'Personaje', image: c.image });
    for (const { ev } of Store.allEvents(b)) out.push({ type: 'event', id: ev.id, name: ev.title || 'Sin título', kind: 'Evento', image: ev.images?.[0] });
    for (const p of b.plots) out.push({ type: 'plot', id: p.id, name: p.name || 'Trama', kind: 'Trama', color: p.color });
    for (const g of b.groups || []) out.push({ type: 'group', id: g.id, name: g.name || 'Grupo', kind: 'Grupo', image: g.image });
    for (const w of b.wiki) { const cat = b.wikiCategories.find(c => c.id === w.categoryId); out.push({ type: 'wiki', id: w.id, name: w.title || 'Sin título', kind: cat?.name?.replace(/s$/, '') || 'Wiki', image: w.image, icon: cat?.icon }); }
    for (const g of b.wikiGroups || []) out.push({ type: 'wikigroup', id: g.id, name: g.name || 'Grupo', kind: 'Grupo de la wiki', image: g.image });
    return out.filter(x => x.name.trim()).sort((p, q) => p.name.localeCompare(q.name));
  }
  /** Términos del Léxico (del mundo y global) como menciones del documento: el término y sus variantes. */
  function lexItems(b) {
    const out = [];
    for (const t of [...(b.atelier?.lexicon || []), ...(Store.data.lexicon || [])]) for (const n of [t.term, ...(t.variants || [])]) if (String(n || '').trim()) out.push({ type: 'lexicon', id: t.id, name: String(n).trim(), kind: 'Léxico', icon: 'book-marked' });
    return out;
  }
  /**
   * Menciones con @ en un textarea (p. ej. la descripción de un evento) con el mismo desplegable del Atelier.
   * onPick(item, start, end) recibe el elemento elegido y el tramo "@búsqueda" que sustituye.
   */
  function textMention(ta, b, { exclude = [], onPick } = {}) {
    let pop = null, items = [], sel = 0, cur = null;
    const close = () => { pop?.remove(); pop = null; cur = null; };
    const query = () => {
      const pos = ta.selectionStart; if (pos !== ta.selectionEnd) return null;
      const m = /(?:^|[\s(«"“])@([^@\n]{0,40})$/.exec(ta.value.slice(0, pos));
      return m ? { start: pos - m[1].length - 1, end: pos, q: m[1] } : null;
    };
    // Posición del cursor en el textarea con un "espejo" que copia su tipografía
    const caretAt = idx => {
      const cs = getComputedStyle(ta);
      const mir = h('div', { style: { position: 'fixed', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', top: '0', left: '0' } });
      for (const k of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'borderRightWidth', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing']) mir.style[k] = cs[k];
      mir.style.borderStyle = 'solid'; mir.style.borderColor = 'transparent';
      mir.textContent = ta.value.slice(0, idx);
      const mark = h('span', '​'); mir.appendChild(mark);
      document.body.appendChild(mir);
      const r = ta.getBoundingClientRect();
      const out = { left: r.left + mark.offsetLeft - ta.scrollLeft, top: r.top + mark.offsetTop - ta.scrollTop, h: mark.offsetHeight || parseFloat(cs.lineHeight) || 18 };
      mir.remove();
      return out;
    };
    const pick = it => { const cq = cur || query(); if (!cq) return; close(); onPick && onPick(it, cq.start, cq.end); UI.sound('click'); };
    const draw = () => {
      const cq = query();
      if (!cq) { close(); return; }
      cur = cq;
      const nq = U.normalize(cq.q);
      items = mentionItems(b).filter(x => !exclude.includes(x.id) && U.normalize(x.name).includes(nq)).sort((p, q) => U.normalize(p.name).indexOf(nq) - U.normalize(q.name).indexOf(nq)).slice(0, 40);
      if (!items.length && /\s/.test(cq.q)) { close(); return; }
      sel = Math.min(sel, Math.max(0, items.length - 1));
      if (!pop) { pop = h('div.mention-pop'); document.body.appendChild(pop); }
      pop.innerHTML = '';
      if (!items.length) pop.appendChild(h('div.mp-empty', 'Sin coincidencias'));
      items.forEach((it, i) => pop.appendChild(h('div.mp-item' + (i === sel ? '.on' : ''), { onmousedown: e => { e.preventDefault(); pick(it); } },
        h('span.mp-av', { style: it.image ? { backgroundImage: U.bg(it.image) } : it.color ? { background: it.color } : {} }, !it.image && (it.icon ? icon(it.icon) : U.initials(it.name).slice(0, 1))),
        h('div', h('b', it.name), h('span', it.kind)))));
      U.refreshIcons(pop);
      const c = caretAt(cq.start);
      const pw = 320, ph = Math.min(330, pop.scrollHeight);
      let x = c.left, y = c.top + c.h + 6;
      if (x + pw > window.innerWidth - 10) x = window.innerWidth - pw - 10;
      if (y + ph > window.innerHeight - 10) y = c.top - ph - 6;
      Object.assign(pop.style, { left: Math.max(10, x) + 'px', top: y + 'px' });
      pop.querySelector('.mp-item.on')?.scrollIntoView({ block: 'nearest' });
    };
    ta.addEventListener('input', () => { sel = 0; draw(); });
    ta.addEventListener('keydown', e => {
      if (!pop) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && items[sel]) { e.preventDefault(); pick(items[sel]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    ta.addEventListener('blur', () => setTimeout(close, 120));
    return close;
  }
  /**
   * Menciones con @ en un campo editable (contenteditable), como en el Atelier: al elegir, el "@búsqueda"
   * se sustituye por el nombre resaltado (sin la @). onPick(item) avisa del elemento elegido.
   */
  function richMention(el, b, { exclude = [], onPick } = {}) {
    let pop = null, items = [], sel = 0, cur = null;
    const close = () => { pop?.remove(); pop = null; cur = null; };
    const query = () => {
      const s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return null;
      const r = s.getRangeAt(0), node = r.startContainer;
      if (node.nodeType !== 3 || !el.contains(node)) return null;
      const m = /(?:^|[\s(«"“])@([^@\n]{0,40})$/.exec(node.data.slice(0, r.startOffset));
      return m ? { node, end: r.startOffset, start: r.startOffset - m[1].length - 1, q: m[1] } : null;
    };
    const pick = it => {
      const cq = cur || query(); if (!cq) return;
      const r = document.createRange(); r.setStart(cq.node, cq.start); r.setEnd(cq.node, cq.end); r.deleteContents();
      const a = h('span.mention', { contenteditable: 'false', 'data-type': it.type, 'data-id': it.id, title: it.kind }, it.name);
      const sp = document.createTextNode(' ');
      r.insertNode(sp); r.insertNode(a);
      const s = window.getSelection(); const after = document.createRange(); after.setStartAfter(sp); after.collapse(true); s.removeAllRanges(); s.addRange(after);
      close(); UI.sound('click'); onPick && onPick(it);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const draw = () => {
      const cq = query();
      if (!cq) { close(); return; }
      cur = cq;
      const nq = U.normalize(cq.q);
      items = mentionItems(b).filter(x => !exclude.includes(x.id) && U.normalize(x.name).includes(nq)).sort((p, q) => U.normalize(p.name).indexOf(nq) - U.normalize(q.name).indexOf(nq)).slice(0, 40);
      if (!items.length && /\s/.test(cq.q)) { close(); return; }
      sel = Math.min(sel, Math.max(0, items.length - 1));
      if (!pop) { pop = h('div.mention-pop'); document.body.appendChild(pop); }
      pop.innerHTML = '';
      if (!items.length) pop.appendChild(h('div.mp-empty', 'Sin coincidencias'));
      items.forEach((it, i) => pop.appendChild(h('div.mp-item' + (i === sel ? '.on' : ''), { onmousedown: e => { e.preventDefault(); pick(it); } },
        h('span.mp-av', { style: it.image ? { backgroundImage: U.bg(it.image) } : it.color ? { background: it.color } : {} }, !it.image && (it.icon ? icon(it.icon) : U.initials(it.name).slice(0, 1))),
        h('div', h('b', it.name), h('span', it.kind)))));
      U.refreshIcons(pop);
      const rr = document.createRange(); rr.setStart(cq.node, cq.start); rr.setEnd(cq.node, cq.end);
      const rect = rr.getBoundingClientRect();
      const pw = 320, ph = Math.min(330, pop.scrollHeight);
      let x = rect.left, y = rect.bottom + 6;
      if (x + pw > window.innerWidth - 10) x = window.innerWidth - pw - 10;
      if (y + ph > window.innerHeight - 10) y = rect.top - ph - 6;
      Object.assign(pop.style, { left: Math.max(10, x) + 'px', top: y + 'px' });
      pop.querySelector('.mp-item.on')?.scrollIntoView({ block: 'nearest' });
    };
    el.addEventListener('input', e => { if (e.isTrusted || !pop) { sel = 0; draw(); } });
    el.addEventListener('keydown', e => {
      if (!pop) { if (e.key === 'Enter' && el.dataset.single) e.preventDefault(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && items[sel]) { e.preventDefault(); pick(items[sel]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    // Pegar siempre como texto sin formato
    el.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    el.addEventListener('blur', () => setTimeout(close, 120));
    return close;
  }
  /** Convierte un texto con "@Nombre" en HTML con menciones resaltadas (para descripciones antiguas). */
  function mentionsFromText(b, text) {
    let html = U.esc(String(text || '')).replace(/\n/g, '<br>');
    const items = mentionItems(b).sort((p, q) => q.name.length - p.name.length);
    for (const it of items) {
      const key = '@' + U.esc(it.name);
      if (!html.includes(key)) continue;
      html = html.split(key).join(`<span class="mention" contenteditable="false" data-type="${it.type}" data-id="${it.id}">${U.esc(it.name)}</span>`);
    }
    return html;
  }
  const mentionRoute = (b, type, id) => ({ character: { name: 'characters', bookId: b.id, id }, event: { name: 'plots', bookId: b.id, id }, plot: { name: 'plots', bookId: b.id },
    group: { name: 'characters', bookId: b.id }, wiki: { name: 'wiki', bookId: b.id, id }, wikigroup: { name: 'wiki', bookId: b.id } })[type];

  /* ---------- Vista previa de una mención y ficha a pantalla completa ---------- */
  function findItem(b, type, id) {
    if (type === 'character') return b.characters.find(x => x.id === id);
    if (type === 'wiki') return b.wiki.find(x => x.id === id);
    if (type === 'event') return Store.allEvents(b).find(x => x.ev.id === id)?.ev;
    if (type === 'plot') return b.plots.find(x => x.id === id);
    if (type === 'group') return (b.groups || []).find(x => x.id === id);
    if (type === 'wikigroup') return (b.wikiGroups || []).find(x => x.id === id);
    if (type === 'lexicon') return [...(b.atelier?.lexicon || []), ...(Store.data.lexicon || [])].find(x => x.id === id);
    return null;
  }
  const KIND = { character: 'Personaje', event: 'Evento', plot: 'Trama', group: 'Grupo', wiki: 'Wiki', wikigroup: 'Grupo de la wiki' };
  function descOf(it) {
    if (!it) return '';
    const txt = it.summary || it.desc || it.description || (it.sections || []).find(s => s.type === 'text' && s.content)?.content || '';
    return U.stripHtml(String(txt)).replace(/\s+/g, ' ').trim();
  }
  function mentionPreview(b, el, ctx, onChange) {
    const { type, id } = el.dataset;
    if (type === 'lexicon') return lexPreview(b, el, ctx, onChange);
    if (type === 'wiki') return wikiPreview(b, el, ctx, onChange);
    const it = findItem(b, type, id);
    const name = it ? (it.name || it.title || 'Sin título') : el.textContent;
    let kind = KIND[type] || 'Elemento';
    if (type === 'wiki' && it) kind = b.wikiCategories.find(c => c.id === it.categoryId)?.name?.replace(/s$/, '') || 'Wiki';
    const img = it && (it.image || it.images?.[0]);
    const desc = descOf(it);
    const tags = (it?.tags || []).map(t => typeof t === 'string' ? (Store.tag?.(t) || { name: t }) : t).filter(x => x?.name);
    const docs = b.atelier.docs.filter(d => d.type === 'doc' && !d.trashed && (d.content || '').includes(`data-id="${id}"`));
    const list = h('div.mpv-docs.hidden', docs.map(d => h('div.mpv-doc', { onclick: () => { UI.closePopover(); ctx.select(d.id); } }, icon('file-text'), h('span', d.title || 'Sin título'))));
    const card = h('div.mpv',
      h('div.mpv-top',
        h('span.mpv-av', { style: img ? { backgroundImage: U.bg(img) } : it?.color ? { background: it.color } : {} }, !img && U.initials(name).slice(0, 2)),
        h('div.grow', h('div.mpv-name', name), h('div.mpv-kind', kind)),
        h('button.mpv-unlink', { title: 'Quitar la mención (deja solo el texto)', onclick: () => { UI.closePopover(); el.replaceWith(document.createTextNode(el.textContent)); onChange(); } }, icon('unlink'))),
      !it ? h('p.mpv-desc', 'Este elemento ya no existe.') : desc ? h('p.mpv-desc', desc.length > 150 ? desc.slice(0, 150) + '…' : desc) : h('p.mpv-desc.empty', 'Sin descripción.'),
      tags.length ? h('div.mpv-tags', tags.slice(0, 6).map(t => h('span.mpv-tag', { style: t.color ? { background: t.color } : {} }, '#' + t.name))) : null,
      h('div.mpv-ms', { onclick: e => { e.currentTarget.classList.toggle('open'); list.classList.toggle('hidden'); } }, icon('file-text'), h('span', 'En el manuscrito'), h('span.mpv-n', String(docs.length)), h('span.grow'), icon('chevron-down')),
      list,
      it && h('div.mpv-foot', h('button.mpv-open', { onclick: () => { UI.closePopover(); openFiche(b, type, it, ctx); } }, 'Ver ficha', icon('arrow-up-right'))));
    const p = UI.popover(el, card, { width: 340 });
    p.el.classList.add('mpv-pop');
    U.refreshIcons(p.el);
  }
  /** Tarjeta de un término del Léxico mencionado en el documento. */
  function lexPreview(b, el, ctx, onChange) {
    const t = findItem(b, 'lexicon', el.dataset.id);
    const senses = (t?.senses || (t?.def ? [{ cat: t.kind, def: t.def }] : [])).filter(x => x.cat || x.def);
    const card = h('div.mpv.lxc',
      h('div.mpv-top',
        h('span.mpv-av.lxc-ic', icon('book-marked')),
        h('div.grow', h('div.mpv-name', t?.term || el.textContent), h('div.mpv-kind', 'Léxico'), t?.pron && h('div.lxc-pron', '/' + t.pron + '/')),
        h('button.mpv-unlink', { title: 'Quitar la mención (deja solo el texto)', onclick: () => { UI.closePopover(); el.replaceWith(document.createTextNode(el.textContent)); onChange(); } }, icon('unlink'))),
      !t ? h('p.mpv-desc', 'Este término ya no existe en el Léxico.')
        : senses.length ? h('div.lxc-senses', senses.slice(0, 3).map((x, i) => h('p.lxc-sense', senses.length > 1 && h('b', (i + 1) + '. '), x.cat && h('i', x.cat), x.cat && x.def && h('span.lxc-dot', ' · '), x.def)))
        : h('p.mpv-desc.empty', 'Sin definición.'),
      t && h('div.mpv-foot.lxc-foot', h('button.mpv-open', { onclick: () => { UI.closePopover(); ctx.openLex?.(t.id); } }, 'Abrir en el léxico', icon('arrow-up-right'))));
    const p = UI.popover(el, card, { width: 340 });
    p.el.classList.add('mpv-pop');
    U.refreshIcons(p.el);
  }
  /** Tarjeta de una entrada de la wiki mencionada en el documento (mismo formato que la del Léxico). */
  function wikiPreview(b, el, ctx, onChange) {
    const w = findItem(b, 'wiki', el.dataset.id);
    const cat = w && b.wikiCategories.find(c => c.id === w.categoryId);
    const attrs = (w?.sections || []).filter(s => s.type === 'attrs').flatMap(s => s.items || []);
    const pron = attrs.find(a => /pronunc/i.test(a.label || '') && a.value)?.value;
    const sub = w?.type || attrs.find(a => /^(tipo|clase|categor)/i.test(a.label || '') && a.value)?.value || '';
    let desc = descOf(w);
    if (desc.length > 140) desc = desc.slice(0, 140) + '…';
    const card = h('div.mpv.lxc',
      h('div.mpv-top',
        h('span.mpv-av.lxc-ic', { style: w?.image ? { backgroundImage: U.bg(w.image) } : {} }, !w?.image && icon(cat?.icon || 'book-open')),
        h('div.grow', h('div.mpv-name', w?.title || el.textContent), h('div.mpv-kind', cat?.name?.replace(/s$/, '') || 'Wiki'), pron && h('div.lxc-pron', '/' + String(pron).replace(/^\/|\/$/g, '') + '/')),
        h('button.mpv-unlink', { title: 'Quitar la mención (deja solo el texto)', onclick: () => { UI.closePopover(); el.replaceWith(document.createTextNode(el.textContent)); onChange(); } }, icon('unlink'))),
      !w ? h('p.mpv-desc', 'Esta entrada ya no existe en la wiki.')
        : (sub || desc) ? h('div.lxc-senses', h('p.lxc-sense', sub && h('i', sub), sub && desc && h('span.lxc-dot', ' · '), desc))
        : h('p.mpv-desc.empty', 'Sin descripción.'),
      w && h('div.mpv-foot.lxc-foot', h('button.mpv-open', { onclick: () => { UI.closePopover(); openFiche(b, 'wiki', w, ctx); } }, 'Abrir en la wiki', icon('arrow-up-right'))));
    const p = UI.popover(el, card, { width: 340 });
    p.el.classList.add('mpv-pop');
    U.refreshIcons(p.el);
  }
  /** Ficha del elemento en un modal que ocupa toda la pantalla (se edita y guarda como en su sección). */
  function openFiche(b, type, it, ctx) {
    if (type === 'event') { const f = Store.allEvents(b).find(x => x.ev.id === it.id); return Views.plots.openEvent(b, f.ev, f.plot, () => ctx.refresh?.()); }
    if (type !== 'character' && type !== 'wiki') { const r = mentionRoute(b, type, it.id); return r && App.go(r); }
    if (type === 'character') { it.alias ||= []; it.tags ||= []; it.sections ||= []; }
    const holder = h('div.at-fiche-in');
    let m = null;
    const done = () => { m?.close(); ctx.refresh?.(); };
    m = UI.modal({ head: false, cls: 'at-fiche', body: holder, closable: false });
    Views.characters.sheet(holder, b, it, { name: type === 'wiki' ? 'wiki' : 'characters', bookId: b.id, id: it.id }, { wiki: type === 'wiki', onClose: done });
    U.refreshIcons(holder);
  }

  /* ---------- Inicio: bienvenida, manuscrito y actividad diaria ---------- */
  function home(main, b, s, rerender) {
    const A = b.atelier, log = A.log;
    const st = Store.streaks(log);
    const manuscript = countedDocs(A).reduce((a, d) => a + (d.words || 0), 0);
    const today = log[U.dayKey()] || 0;
    const mt = A.manuscriptTarget || 0;
    const setTarget = v => { A.manuscriptTarget = v; Store.commit(b); rerender(); };
    const customTarget = async () => { const v = await UI.prompt('Objetivo del manuscrito', { label: 'Número de palabras', value: String(mt || 60000) }); const n = parseInt(String(v || '').replace(/\D/g, ''), 10); if (n) setTarget(n); };
    const dailyGoal = () => openPlan(b, rerender);
    const plan = () => openPlan(b, rerender);
    const pct = mt ? Math.min(100, Math.round(manuscript / mt * 100)) : 0;
    const left = A.deadline ? Math.ceil((new Date(A.deadline) - new Date()) / 864e5) : null;
    const welcome = h('div.at-welcome',
      h('div.at-kicker', 'Bienvenido de nuevo'),
      h('h2', '¡Bienvenido al Atelier!'),
      h('p', 'Escribir es el arte lento de convertirte en ti mismo, una frase a la vez.'));
    const msCard = h('div.at-card.at-ms',
      h('div.at-card-head', h('div.at-cap', 'Σ', h('span', 'Manuscrito')), h('button.at-pill', { onclick: plan }, icon('flag'), 'Plan de escritura')),
      h('div.at-big', U.fmtNum(manuscript)),
      mt ? h('div.at-goal', h('div.progress', h('i', { style: { width: pct + '%' } })), h('span', `${pct}% de ${U.fmtNum(mt)} palabras${left != null ? ` · ${left >= 0 ? left + ' días restantes' : 'fecha límite superada'}` : ''}`)) : null,
      h('div.at-today', h('span.at-cap.sm', 'Hoy'), h('b', '+' + U.fmtNum(today)),
        dailyTarget(A) ? h('span.at-daily', h('span.progress.sm', h('i', { style: { width: Math.min(100, today / dailyTarget(A) * 100) + '%' } })), h('button.link-btn', { onclick: dailyGoal }, `${U.fmtNum(dailyTarget(A))} al día`))
          : h('button.link-btn', { onclick: dailyGoal }, 'Fijar una meta diaria')));

    /* Actividad: semana, mes o año */
    s.act ||= 'year';
    const nowD = new Date();
    s.year ??= nowD.getFullYear(); s.month ??= nowD.getMonth(); s.week ??= 0;
    const goalW = dailyTarget(A) || 1000;
    const lvl = v => !v ? '' : v < goalW * .25 ? '.l1' : v < goalW * .6 ? '.l2' : v < goalW ? '.l3' : '.l4';
    const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sept', 'Oct', 'Nov', 'Dic'];
    let label = '', grid;
    const cell = d => { const k = U.dayKey(d), v = log[k] || 0; return h('div.at-day' + lvl(v) + (k === U.dayKey() ? '.today' : ''), { title: `${d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}: ${U.fmtNum(v)} palabras` }); };
    if (s.act === 'year') {
      label = String(s.year);
      const half = (m0) => {
        const start = new Date(s.year, m0, 1), end = new Date(s.year, m0 + 6, 0);
        const first = U.addDays(start, -((start.getDay() + 6) % 7));
        const cols = [];
        const heads = [];
        for (let d = new Date(first), wi = 0; d <= end; d = U.addDays(d, 7), wi++) {
          const col = h('div.at-week');
          for (let i = 0; i < 7; i++) { const dd = U.addDays(d, i); col.appendChild(dd < start || dd > end ? h('div.at-day.out') : cell(dd)); }
          cols.push(col);
          const mid = U.addDays(d, 6);
          heads.push(h('span', mid.getDate() <= 7 && mid >= start && mid <= end ? MONTHS[mid.getMonth()].toUpperCase() : ''));
        }
        return h('div.at-half', h('div.at-mhead', h('span'), heads), h('div.at-rows', h('div.at-dow', ['L', '', 'M', '', 'V', '', ''].map(x => h('span', x))), cols));
      };
      grid = h('div', h('div.at-year', half(0), half(6)), h('div.at-legend', h('span', 'Menos'), ['', '.l1', '.l2', '.l3', '.l4'].map(l => h('i.at-day' + l)), h('span', 'Más')));
    } else if (s.act === 'month') {
      const y = s.year, m = s.month;
      label = new Date(y, m, 1).toLocaleDateString('es', { month: 'long', year: 'numeric' });
      const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
      grid = h('div.at-month', ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => h('span.dow', x)),
        Array.from({ length: lead }, () => h('span')),
        Array.from({ length: days }, (_, i) => { const d = new Date(y, m, i + 1), v = log[U.dayKey(d)] || 0; return h('div.at-mday' + lvl(v) + (U.dayKey(d) === U.dayKey() ? '.today' : ''), { title: `${U.fmtNum(v)} palabras` }, h('b', i + 1), v ? h('small', kfmt(v)) : null); }));
    } else {
      const mon = U.addDays(nowD, -((nowD.getDay() + 6) % 7) + s.week * 7);
      label = `${mon.toLocaleDateString('es', { day: 'numeric', month: 'short' })} – ${U.addDays(mon, 6).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}`;
      const vals = Array.from({ length: 7 }, (_, i) => log[U.dayKey(U.addDays(mon, i))] || 0);
      const max = Math.max(A.target || 1000, ...vals);
      grid = h('div.at-weekbars', vals.map((v, i) => h('div.at-bar', h('small', v ? U.fmtNum(v) : ''), h('i', { style: { height: (v / max * 100) + '%' } }), h('span', ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i]))));
    }
    const nav = dir => { if (s.act === 'year') s.year += dir; else if (s.act === 'month') { s.month += dir; if (s.month < 0) { s.month = 11; s.year--; } if (s.month > 11) { s.month = 0; s.year++; } } else s.week += dir; rerender(); };
    const stat = (ic, t, v, unit, cls = '') => h('div.at-stat' + cls, h('div.at-cap.sm', icon(ic), t), h('div', h('b', U.fmtNum(v)), h('span', unit)));
    const allDocs = A.docs.filter(x => x.type === 'doc' && !inTrash(A, x));
    const avg = allDocs.length ? Math.round(allDocs.reduce((a, d) => a + (d.words || 0), 0) / allDocs.length) : 0;
    const activity = h('div.at-card.at-activity',
      h('div.at-card-head', h('div.at-cap', icon('calendar-check'), h('span', 'Actividad diaria')),
        h('div.row', { style: { gap: '10px' } },
          UI.seg([{ value: 'week', label: 'Semana' }, { value: 'month', label: 'Mes' }, { value: 'year', label: 'Año' }], s.act, v => { s.act = v; rerender(); }, 'at-seg'),
          h('div.at-nav', h('button', { onclick: () => nav(-1) }, icon('chevron-left')), h('span', label), h('button', { onclick: () => nav(1) }, icon('chevron-right'))))),
      h('div.at-act-body', h('div.at-act-grid', grid),
        h('div.at-stats', stat('flame', 'Racha actual', st.current, st.current === 1 ? 'día' : 'días', '.hot'), stat('trophy', 'Racha más larga', st.best, st.best === 1 ? 'día' : 'días'), stat('calendar-check-2', 'Días activos', st.activeDays, st.activeDays === 1 ? 'día' : 'días'), stat('chart-column', 'Media por doc', avg, 'palabras'))));
    /* Continúa donde lo dejaste: lo último que se modificó */
    const recent = A.docs.filter(x => (x.type === 'doc' || x.type === 'web') && !inTrash(A, x)).sort((p, q) => String(q.updatedAt || '').localeCompare(String(p.updatedAt || ''))).slice(0, 5);
    const cont = recent.length ? h('div.at-continue', h('div.at-cont-h', 'Continúa donde lo dejaste'),
      h('div.at-cont-main', { onclick: () => s.go(recent[0].id) }, h('span.at-cont-ic', icon(nodeIcon(recent[0]))),
        h('div', h('div.at-cap.sm', recent[0].type === 'web' ? 'Página web' : 'Documento'), h('div.at-cont-t', recent[0].title || 'Sin título'),
          h('div.at-cont-m', h('span', icon('clock'), ago(recent[0].updatedAt)), recent[0].type === 'doc' ? h('span', `${U.fmtNum(recent[0].words || 0)} palabras`) : h('span', recent[0].url || '')))),
      recent.length > 1 && h('div.at-cont-grid', recent.slice(1).map(d => h('div.at-cont-card', { onclick: () => s.go(d.id) }, h('span.at-ic', icon(nodeIcon(d))), h('div', h('b', d.title || 'Sin título'), h('span', ago(d.updatedAt) + (d.type === 'doc' && d.words ? ` · ${U.fmtNum(d.words)} palabras` : ''))))))) : null;
    main.append(h('div.at-home', h('div.at-home-top', welcome, msCard), activity, cont));
  }

  /* ---------- Léxico del mundo (y global) ---------- */
  /** Término con el formato actual: acepciones, variantes, etimología, notas y comportamiento. */
  function lexUpgrade(t) {
    if (!Array.isArray(t.senses)) t.senses = [{ cat: t.kind && t.kind !== 'Nombre' ? t.kind : '', def: t.def || '', ex: '' }];
    t.variants ||= [];
    if (t.spell === undefined) t.spell = true;
    return t;
  }
  const lexWords = t => [t.term, ...(t.variants || [])].flatMap(x => String(x || '').split(/\s+/)).filter(Boolean);
  function lexicon(main, b, s, rerender) {
    const A = b.atelier;
    Store.data.lexicon ||= [];
    s.lexTab ||= 'all';
    const all = () => [...A.lexicon.map(t => ({ ...t, _scope: 'world', _ref: t })), ...Store.data.lexicon.map(t => ({ ...t, _scope: 'global', _ref: t }))];
    const listBox = h('div.lx-list'), detail = h('div.lx-detail');
    const q = h('input', { placeholder: 'Buscar términos…', value: s.lexQ || '', oninput: e => { s.lexQ = e.target.value; drawList(); } });
    const tabs = UI.seg([{ value: 'all', label: 'Todos' }, { value: 'world', label: 'Este mundo' }, { value: 'global', label: 'Global' }], s.lexTab, v => { s.lexTab = v; drawList(); }, 'lx-tabs');
    const teach = words => { try { window.native.spellAdd?.(words); } catch { } };
    const unteach = words => { try { window.native.spellRemove?.(words); } catch { } };
    const commit = () => { Store.commit(); Store.commit(b); };
    const firstDef = t => (t.senses || []).map(x => x.def).find(Boolean) || t.def || '';
    const remove = async ref => {
      if (!(await UI.confirm(`Se eliminará “${ref.term || 'Sin término'}” del léxico.`, { title: '¿Eliminar término?' }))) return;
      for (const arr of [A.lexicon, Store.data.lexicon]) { const i = arr.indexOf(ref); if (i >= 0) arr.splice(i, 1); }
      unteach(lexWords(ref));
      if (s.lexSel === ref.id) s.lexSel = null;
      commit(); UI.sound('delete'); drawList(); drawDetail();
    };

    /* Nuevo término: el + abre el campo "Nuevo término…" con su botón de aceptar */
    const newBox = h('div.lx-new.hidden');
    const newIn = h('input', { placeholder: 'Nuevo término…' });
    const plusBtn = h('button.at-sq.lx-plus', { title: 'Nuevo término' }, icon('plus'));
    const openNew = open => { s.lexNew = open; newBox.classList.toggle('hidden', !open); plusBtn.classList.toggle('on', open); if (open) setTimeout(() => newIn.focus(), 20); else newIn.value = ''; };
    const accept = () => {
      const v = newIn.value.trim();
      if (!v) { newIn.focus(); return; }
      const t = lexUpgrade({ id: U.uid(), term: v, pron: '', etym: '', notes: '', createdAt: now() });
      (s.lexTab === 'global' ? Store.data.lexicon : A.lexicon).push(t);
      teach(lexWords(t));
      s.lexSel = t.id; commit(); UI.sound('create');
      openNew(false); drawList(); drawDetail();
    };
    newIn.addEventListener('keydown', e => { if (e.key === 'Enter') accept(); else if (e.key === 'Escape') openNew(false); });
    newBox.append(newIn, h('button.lx-ok', { title: 'Aceptar', onclick: accept }, icon('check')), h('button.lx-cancel', { title: 'Cancelar', onclick: () => openNew(false) }, icon('x')));
    plusBtn.onclick = () => openNew(!s.lexNew);

    const drawList = () => {
      listBox.innerHTML = '';
      const nq = U.normalize(s.lexQ || '');
      const items = all().filter(t => (s.lexTab === 'all' || t._scope === s.lexTab) && (!nq || U.normalize([t.term, firstDef(t), ...(t.variants || [])].join(' ')).includes(nq))).sort((x, y) => (x.term || '').localeCompare(y.term || ''));
      if (!items.length) listBox.appendChild(h('p.lx-empty', nq ? 'Sin coincidencias' : 'Todavía no hay términos'));
      let letter = null;
      for (const t of items) {
        const L = (U.normalize(t.term || '#')[0] || '#').toUpperCase();
        if (L !== letter) { letter = L; listBox.appendChild(h('div.lx-letter', L)); }
        const d = firstDef(t);
        listBox.appendChild(h('div.lx-item' + (s.lexSel === t.id ? '.on' : ''), { onclick: () => { s.lexSel = t.id; drawList(); drawDetail(); } },
          h('div.grow', { style: { minWidth: 0 } }, h('b', t.term || 'Sin término'), (d || t._scope === 'global') && h('span', [d.length > 60 ? d.slice(0, 60) + '…' : d, t._scope === 'global' && !d ? 'Global' : ''].filter(Boolean).join(' · '))),
          h('button.lx-del', { title: 'Eliminar término', onclick: e => { e.stopPropagation(); remove(t._ref); } }, icon('trash-2'))));
      }
      U.refreshIcons(listBox);
    };

    const drawDetail = () => {
      detail.innerHTML = '';
      const t = all().find(x => x.id === s.lexSel);
      if (!t) { detail.append(h('div.lx-blank', h('span.lx-ic', icon('book-marked')), h('p', 'Reúne las palabras que inventó tu mundo —nombres, lugares, hechizos— y dale a cada una su definición. El corrector dejará de marcarlas.'))); U.refreshIcons(detail); return; }
      const ref = lexUpgrade(t._ref);
      const save = U.debounce(() => { commit(); drawList(); }, 250);
      const grow = ta => { const f = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; ta.addEventListener('input', f); setTimeout(f); return ta; };
      const area = (cls, val, ph, on) => { const ta = h('textarea.' + cls, { rows: 1, placeholder: ph, oninput: e => { on(e.target.value); save(); } }); ta.value = val || ''; return grow(ta); };

      // Título y pronunciación
      let oldWords = lexWords(ref);
      const title = area('lx-title', ref.term, 'Término', v => { ref.term = v.replace(/\n/g, ' '); });
      title.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
      title.addEventListener('change', () => { if (ref.spell) { unteach(oldWords); teach(lexWords(ref)); oldWords = lexWords(ref); } });
      const pron = h('div.lx-pron', h('span', '/'), h('input', { value: ref.pron || '', placeholder: "al'dra.en", spellcheck: false, oninput: e => { ref.pron = e.target.value; save(); } }), h('span', '/'));

      // Acepciones
      const senses = h('div.lx-senses');
      const drawSenses = () => {
        senses.innerHTML = '';
        ref.senses.forEach((sn, i) => {
          const mv = d => { const j = i + d; if (j < 0 || j >= ref.senses.length) return; [ref.senses[i], ref.senses[j]] = [ref.senses[j], ref.senses[i]]; commit(); drawSenses(); };
          senses.appendChild(h('div.lx-sense',
            h('span.lx-n', String(i + 1)),
            h('div.grow',
              h('div.lx-sense-top', h('input.lx-cat', { value: sn.cat || '', placeholder: 'Categoría gramatical', oninput: e => { sn.cat = e.target.value; save(); } }),
                h('div.lx-sense-acts',
                  h('button', { title: 'Subir', disabled: i === 0, onclick: () => mv(-1) }, icon('arrow-up')),
                  h('button', { title: 'Bajar', disabled: i === ref.senses.length - 1, onclick: () => mv(1) }, icon('arrow-down')),
                  h('button', { title: 'Quitar acepción', onclick: () => { ref.senses.splice(i, 1); if (!ref.senses.length) ref.senses.push({ cat: '', def: '', ex: '' }); commit(); drawSenses(); drawList(); } }, icon('x')))),
              area('lx-sdef', sn.def, 'Escribe la definición…', v => { sn.def = v; }),
              h('div.lx-ex', h('span', '“'), area('lx-sex', sn.ex, 'Úsala en una frase…', v => { sn.ex = v; })))));
        });
        U.refreshIcons(senses);
      };
      drawSenses();

      // Variantes
      const varBox = h('div.lx-vars');
      const drawVars = () => {
        varBox.innerHTML = '';
        ref.variants.forEach((v, i) => varBox.appendChild(h('span.lx-var', v, h('button', { title: 'Quitar', onclick: () => { ref.variants.splice(i, 1); unteach([v]); commit(); drawVars(); } }, '×'))));
        const inp = h('input', { placeholder: 'Añadir una forma…', onkeydown: e => {
          if ((e.key === 'Enter' || e.key === ',') && inp.value.trim()) { e.preventDefault(); const v = inp.value.trim(); if (!ref.variants.includes(v)) { ref.variants.push(v); if (ref.spell) teach(v.split(/\s+/)); commit(); } drawVars(); setTimeout(() => varBox.querySelector('input')?.focus()); }
          else if (e.key === 'Backspace' && !inp.value && ref.variants.length) { unteach([ref.variants.pop()]); commit(); drawVars(); setTimeout(() => varBox.querySelector('input')?.focus()); }
        } });
        inp.addEventListener('blur', () => { const v = inp.value.trim(); if (v && !ref.variants.includes(v)) { ref.variants.push(v); if (ref.spell) teach(v.split(/\s+/)); commit(); drawVars(); } });
        varBox.appendChild(inp);
      };
      drawVars();

      // Comportamiento
      const toggle = (on, fn) => h('button.lx-switch' + (on ? '.on' : ''), { onclick: e => { const now2 = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', now2); fn(now2); } }, h('i'));
      const behave = (ic, t1, t2, on, fn) => h('div.lx-behave', h('span.lx-bic', icon(ic)), h('div.grow', h('b', t1), h('span', t2)), toggle(on, fn));

      detail.append(h('div.lx-form',
        title, pron,
        h('div.lx-sec', 'Acepciones'), senses,
        h('button.lx-addsense', { onclick: () => { ref.senses.push({ cat: '', def: '', ex: '' }); commit(); drawSenses(); setTimeout(() => senses.querySelector('.lx-sense:last-child .lx-cat')?.focus()); } }, icon('plus'), 'Añadir acepción'),
        h('div.lx-sec', 'Variantes'), h('p.lx-help', 'Otras formas aceptadas: plurales, declinaciones. El corrector también las acepta.'), varBox,
        h('div.lx-sec', 'Etimología'), area('lx-free', ref.etym, 'De dónde viene la palabra…', v => { ref.etym = v; }),
        h('div.lx-sec', 'Notas'), area('lx-free', ref.notes, 'Cualquier otra cosa que merezca recordarse…', v => { ref.notes = v; }),
        h('div.lx-sec', 'Comportamiento'),
        behave('globe', 'Término global', 'Disponible en todos los proyectos, no solo en este mundo', t._scope === 'global', on => {
          const from = on ? A.lexicon : Store.data.lexicon, to = on ? Store.data.lexicon : A.lexicon;
          const i = from.indexOf(ref); if (i >= 0) { from.splice(i, 1); to.push(ref); }
          commit(); drawList(); setTimeout(drawDetail, 160);
        }),
        behave('spell-check', 'Aceptar en el corrector', 'Dejar de subrayar este término y sus variantes', ref.spell !== false, on => { ref.spell = on; (on ? teach : unteach)(lexWords(ref)); commit(); })));
      U.refreshIcons(detail);
    };
    main.append(h('div.lx', h('div.lx-col', h('div.lx-top', h('label.at-search', icon('search'), q), plusBtn), tabs, newBox, listBox), detail));
    openNew(!!s.lexNew);
    drawList(); drawDetail();
  }

  /* ---------- Editor de documento ---------- */
  // Fuentes de la app y del sistema (Windows); cada una se muestra con su propio tipo de letra
  const FONTS = ['Alegreya', 'Arial', 'Arial Black', 'Bahnschrift', 'Book Antiqua', 'Bookman Old Style', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Cinzel', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel',
    'Cormorant Garamond', 'Courier New', 'Franklin Gothic Medium', 'Gabriola', 'Garamond', 'Georgia', 'Impact', 'Lato', 'Libre Baskerville', 'Lucida Console', 'Lucida Sans Unicode', 'Montserrat', 'Palatino Linotype',
    'Playfair Display', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Sitka Text', 'Sylfaen', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
  const BLOCKS = [['p', 'Cuerpo'], ['h1', 'Título 1'], ['h2', 'Título 2'], ['h3', 'Título 3'], ['blockquote', 'Cita'], ['pre', 'Bloque de código']];
  const BLOCK_SEL = 'p, h1, h2, h3, h4, blockquote, pre, li, div';
  function editor(main, b, d, s, ctx, opts = {}) {
    const A = b.atelier;
    const page = h('div.at-page', { contenteditable: 'true', spellcheck: 'true', lang: 'es' });
    page.innerHTML = U.sanitize ? U.sanitize(d.content || '') : (d.content || '');
    if (!page.innerHTML.trim()) page.innerHTML = '<p><br></p>';
    if (opts.placeholder) page.dataset.ph = opts.placeholder;
    const markEmpty = () => page.classList.toggle('is-empty', !page.innerText.trim() && !page.querySelector('img, hr, .mention'));
    markEmpty(); page.addEventListener('input', markEmpty);
    // El saneado quita clases y atributos de edición: se restauran las menciones
    page.querySelectorAll('span[data-type][data-id]').forEach(el => { el.className = 'mention'; el.contentEditable = 'false'; el.title = 'Ctrl + clic para abrir'; });
    // La selección del documento se recuerda: al usar un desplegable el foco sale de la página
    // y, sin esto, el estilo acababa aplicándose siempre al mismo párrafo.
    let lastRange = null;
    const remember = () => { const sel = window.getSelection(); if (sel.rangeCount && page.contains(sel.getRangeAt(0).commonAncestorContainer)) lastRange = sel.getRangeAt(0).cloneRange(); };
    const restore = () => { page.focus({ preventScroll: true }); if (lastRange && page.contains(lastRange.commonAncestorContainer)) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(lastRange); } };
    const exec = (cmd, val = null) => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, val); remember(); onInput(); };
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { }
    const persist = U.debounce(() => { Store.commit(b); ctx.status('Guardado'); ctx.renderSide(); }, 600);
    // Al guardar se quitan los saltos de página (márgenes que empujan un párrafo a la hoja siguiente)
    const serialize = () => {
      if (!page.querySelector('[data-pg]')) return page.innerHTML;
      const cl = page.cloneNode(true);
      cl.querySelectorAll('[data-pg]').forEach(el => { el.style.marginTop = ''; el.removeAttribute('data-pg'); if (!el.getAttribute('style')) el.removeAttribute('style'); });
      return cl.innerHTML;
    };
    function onInput() {
      d.content = serialize();
      schedulePages();
      const n = U.countWords(page.innerText);
      const delta = n - (d.words || 0);
      if (delta > 0 && counts(A, d)) { Store.logWords(b, delta); session.words += delta; }
      d.words = n; d.updatedAt = now();
      ctx.status('Guardando…');
      persist();
    }
    /* Menciones con @ */
    let pop = null, popItems = [], popSel = 0, popQuery = null;
    const closePop = () => { pop?.remove(); pop = null; popQuery = null; };
    const caretQuery = () => {
      const sel = window.getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return null;
      const r = sel.getRangeAt(0), node = r.startContainer;
      if (node.nodeType !== 3 || !page.contains(node)) return null;
      const before = node.data.slice(0, r.startOffset);
      const m = /(?:^|[\s(«"“])@([^@\n]{0,40})$/.exec(before);
      return m ? { node, end: r.startOffset, start: r.startOffset - m[1].length - 1, q: m[1] } : null;
    };
    const drawPop = () => {
      const cq = caretQuery();
      if (!cq) { closePop(); return; }
      popQuery = cq;
      const nq = U.normalize(cq.q);
      popItems = [...mentionItems(b), ...lexItems(b)].filter(x => U.normalize(x.name).includes(nq)).sort((p, q) => U.normalize(p.name).indexOf(nq) - U.normalize(q.name).indexOf(nq)).slice(0, 40);
      // La búsqueda admite espacios ("@Eldric Thor…"); si tras un espacio ya no hay coincidencias, se cierra
      if (!popItems.length && /\s/.test(cq.q)) { closePop(); return; }
      popSel = Math.min(popSel, Math.max(0, popItems.length - 1));
      if (!pop) { pop = h('div.mention-pop'); document.body.appendChild(pop); }
      pop.innerHTML = '';
      if (!popItems.length) pop.appendChild(h('div.mp-empty', 'Sin coincidencias'));
      popItems.forEach((it, i) => pop.appendChild(h('div.mp-item' + (i === popSel ? '.on' : ''), { onmousedown: e => { e.preventDefault(); insertMention(it); } },
        h('span.mp-av', { style: it.image ? { backgroundImage: U.bg(it.image) } : it.color ? { background: it.color } : {} }, !it.image && (it.icon ? icon(it.icon) : U.initials(it.name).slice(0, 1))),
        h('div', h('b', it.name), h('span', it.kind)))));
      U.refreshIcons(pop);
      const rr = document.createRange(); rr.setStart(cq.node, cq.start); rr.setEnd(cq.node, cq.end);
      const rect = rr.getBoundingClientRect();
      const pw = 320, ph = Math.min(330, pop.scrollHeight);
      let x = rect.left, y = rect.bottom + 8;
      if (x + pw > window.innerWidth - 10) x = window.innerWidth - pw - 10;
      if (y + ph > window.innerHeight - 10) y = rect.top - ph - 8;
      Object.assign(pop.style, { left: x + 'px', top: y + 'px' });
      pop.querySelector('.mp-item.on')?.scrollIntoView({ block: 'nearest' });
    };
    function insertMention(it) {
      const cq = popQuery || caretQuery(); if (!cq) return;
      const r = document.createRange(); r.setStart(cq.node, cq.start); r.setEnd(cq.node, cq.end); r.deleteContents();
      const a = h('span.mention', { contenteditable: 'false', 'data-type': it.type, 'data-id': it.id, title: `${it.kind} · Ctrl + clic para abrir` }, it.name);
      const sp = document.createTextNode(' ');
      r.insertNode(sp); r.insertNode(a);
      const sel = window.getSelection(); const after = document.createRange(); after.setStartAfter(sp); after.collapse(true); sel.removeAllRanges(); sel.addRange(after);
      closePop(); onInput(); UI.sound('click');
    }
    page.addEventListener('input', () => { onInput(); drawPop(); });
    page.addEventListener('keydown', e => {
      if (!pop) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); popSel = (popSel + 1) % Math.max(1, popItems.length); drawPop(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); popSel = (popSel - 1 + popItems.length) % Math.max(1, popItems.length); drawPop(); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && popItems[popSel]) { e.preventDefault(); insertMention(popItems[popSel]); }
      else if (e.key === 'Escape') { e.preventDefault(); closePop(); }
    });
    page.addEventListener('blur', () => setTimeout(closePop, 120));
    page.addEventListener('click', e => {
      const m = e.target.closest('.mention');
      if (m && (e.ctrlKey || e.metaKey) && m.dataset.type === 'lexicon') ctx.openLex?.(m.dataset.id);
      else if (m && (e.ctrlKey || e.metaKey)) { const r = mentionRoute(b, m.dataset.type, m.dataset.id); if (r) App.go(r); }
      else if (m) mentionPreview(b, m, ctx, onInput);
      if (painter) applyPainter();
    });
    /* Barra de formato */
    const sync = () => {
      const sel = window.getSelection(); if (!sel.rangeCount || !page.contains(sel.anchorNode)) return;
      let el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
      const blk = el.closest('h1, h2, h3, blockquote, pre, p, li, div');
      const tag = (blk && page.contains(blk) ? blk.tagName.toLowerCase() : 'p');
      remember();
      curBlock = BLOCKS.some(x => x[0] === tag) ? tag : 'p'; blockLbl.textContent = BLOCKS.find(x => x[0] === curBlock)[1];
      const cs = getComputedStyle(el);
      sizeIn.value = Math.round(parseFloat(cs.fontSize));
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      curFont = FONTS.find(f => f.toLowerCase() === fam.toLowerCase()) || fam || 'Montserrat'; fontLbl.textContent = curFont;
      const lh = blk && page.contains(blk) ? parseFloat(blk.style.lineHeight || '') : NaN;
      lhIn.value = isNaN(lh) ? '1.5' : String(lh);
      toolbar.querySelectorAll('[data-cmd]').forEach(bt => { try { bt.classList.toggle('on', document.queryCommandState(bt.dataset.cmd)); } catch { } });
    };
    document.addEventListener('selectionchange', sync);
    const tb = (ic, title, fn, cmd) => h('button.at-tb', { title, 'data-cmd': cmd || null, onmousedown: e => e.preventDefault(), onclick: fn }, icon(ic));
    const sep = () => h('span.at-tsep');
    /* Estilo de párrafo: cada párrafo seleccionado cambia por separado (se pueden mezclar todos los estilos) */
    let curBlock = 'p', curFont = 'Montserrat';
    const setBlock = tag => {
      restore();
      // Texto suelto en la raíz: se envuelve en párrafos para poder darle estilo línea a línea
      let run = [];
      const flush = () => { if (!run.length) return; const p = document.createElement('p'); run[0].before(p); run.forEach(x => p.appendChild(x)); run = []; };
      for (const n of [...page.childNodes]) {
        const inline = n.nodeType === 3 || (n.nodeType === 1 && !n.matches(BLOCK_SEL + ', ul, ol, hr, table'));
        if (!inline) { flush(); continue; }
        if (n.nodeType === 1 && n.tagName === 'BR') { run.push(n); flush(); } else run.push(n);
      }
      flush();
      if (lastRange && !page.contains(lastRange.commonAncestorContainer)) lastRange = null;
      restore();
      const blocks = blocksInSel().filter(el => el.tagName !== 'LI');
      if (!blocks.length) { exec('formatBlock', tag); return; }
      let first = null, last = null;
      for (const el of blocks) {
        if (el.tagName.toLowerCase() === tag) { first ||= el; last = el; continue; }
        const nu = document.createElement(tag);
        for (const a of el.attributes) nu.setAttribute(a.name, a.value);
        while (el.firstChild) nu.appendChild(el.firstChild);
        if (!nu.firstChild) nu.appendChild(document.createElement('br'));
        el.replaceWith(nu); first ||= nu; last = nu;
      }
      const sel = window.getSelection(); const r = document.createRange();
      if ((!lastRange || lastRange.collapsed) && first === last) { r.selectNodeContents(last); r.collapse(false); } else { r.setStart(first, 0); r.setEnd(last, last.childNodes.length); }
      sel.removeAllRanges(); sel.addRange(r); remember();
      curBlock = tag; blockLbl.textContent = BLOCKS.find(x => x[0] === tag)[1];
      onInput();
    };
    const blockLbl = h('span', 'Cuerpo');
    const blockSel = h('button.at-tsel.at-dd', { title: 'Estilo de párrafo', onmousedown: e => e.preventDefault() }, blockLbl, icon('chevron-down'));
    blockSel.onclick = () => {
      const p = UI.popover(blockSel, h('div.at-style-pop', BLOCKS.map(([v, l], i) => [
        h('div.at-style-it.st-' + v + (curBlock === v ? '.on' : ''), { onmousedown: e => e.preventDefault(), onclick: () => { UI.closePopover(); setBlock(v); } }, h('span.at-style-ck', curBlock === v ? icon('check') : ''), h('span.at-style-tx', l)),
        i === 0 && h('div.at-style-sep')])), { width: 270 });
      U.refreshIcons(p.el);
    };
    /* Fuente: lista con vista previa y buscador */
    const fontLbl = h('span', 'Montserrat');
    const fontSel = h('button.at-tsel.at-dd.font', { title: 'Fuente', onmousedown: e => e.preventDefault() }, fontLbl, icon('chevron-down'));
    fontSel.onclick = () => {
      remember();
      const q = h('input.at-font-q', { placeholder: 'Buscar fuente…' });
      const list = h('div.at-font-list');
      const draw = () => {
        list.innerHTML = '';
        const nq = U.normalize(q.value);
        const fs = FONTS.filter(f => U.normalize(f).includes(nq));
        if (!fs.length) list.appendChild(h('div.at-font-empty', 'Sin resultados'));
        for (const f of fs) list.appendChild(h('div.at-font-it' + (f === curFont ? '.on' : ''), { style: { fontFamily: '"' + f + '"' }, onmousedown: e => e.preventDefault(), onclick: () => { UI.closePopover(); curFont = f; fontLbl.textContent = f; exec('fontName', f); } }, f));
      };
      q.addEventListener('input', draw);
      q.addEventListener('keydown', e => { if (e.key === 'Enter') list.querySelector('.at-font-it')?.click(); });
      UI.popover(fontSel, h('div.at-font-pop', q, list), { width: 250 });
      draw();
      setTimeout(() => { q.focus(); list.querySelector('.on')?.scrollIntoView({ block: 'center' }); });
    };
    const sizeIn = h('input.at-tnum', { value: 16, title: 'Tamaño de letra', onchange: () => setSize(+sizeIn.value) });
    const setSize = px => {
      px = U.clamp(Math.round(px) || 16, 8, 96); sizeIn.value = px;
      restore(); document.execCommand('styleWithCSS', false, true); document.execCommand('fontSize', false, '7');
      page.querySelectorAll('[style*="xxx-large"]').forEach(el => { el.style.fontSize = px + 'px'; });
      page.querySelectorAll('font[size="7"]').forEach(f => { const sp = h('span', { style: { fontSize: px + 'px' } }); sp.innerHTML = f.innerHTML; f.replaceWith(sp); });
      onInput();
    };
    const blocksInSel = () => {
      const sel = window.getSelection(); if (!sel.rangeCount) return [];
      const r = sel.getRangeAt(0);
      const all = [...page.querySelectorAll(BLOCK_SEL)].filter(el => r.intersectsNode(el) && !el.querySelector('p, h1, h2, h3, h4, blockquote, pre, li'));
      if (!all.length) { let el = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode; el = el?.closest?.(BLOCK_SEL); if (el && el !== page && page.contains(el)) all.push(el); }
      return all;
    };
    const lhIn = h('input.at-tnum.lh', { value: '1.5', title: 'Interlineado', onchange: () => setLh(+lhIn.value) });
    const setLh = v => { v = U.clamp(Math.round(v * 10) / 10 || 1.5, 1, 3); lhIn.value = v; restore(); blocksInSel().forEach(el => { el.style.lineHeight = v; }); onInput(); };
    const colorIn = h('input', { type: 'color', value: '#a0472f', oninput: e => exec('foreColor', e.target.value) });
    const hiIn = h('input', { type: 'color', value: '#fde68a', oninput: e => exec('hiliteColor', e.target.value) });
    let painter = null;
    const applyPainter = () => {
      const sel = window.getSelection(); if (!painter || sel.isCollapsed) return;
      const p = painter; painter = null; painterBtn.classList.remove('on');
      document.execCommand('styleWithCSS', false, true);
      for (const [cmd, on] of [['bold', p.bold], ['italic', p.italic], ['underline', p.underline]]) if (document.queryCommandState(cmd) !== on) document.execCommand(cmd);
      document.execCommand('fontName', false, p.font); document.execCommand('foreColor', false, p.color);
      setSize(p.size);
    };
    const painterBtn = tb('paintbrush', 'Copiar formato (selecciona luego el texto de destino)', () => {
      const sel = window.getSelection(); if (!sel.rangeCount) return;
      let el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode; const cs = getComputedStyle(el);
      painter = { bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), underline: document.queryCommandState('underline'), font: cs.fontFamily.split(',')[0].replace(/["']/g, ''), color: cs.color, size: parseFloat(cs.fontSize) };
      painterBtn.classList.add('on'); UI.toast('Selecciona el texto al que quieres aplicar el formato');
    });
    const attach = tb('paperclip', 'Insertar', () => UI.menu(attach, [
      { label: 'Imagen', icon: 'image', onclick: async () => { const src = await U.pickImage(); if (src) exec('insertHTML', `<img src="${src}" style="max-width:100%">`); } },
      { label: 'Mención (@)', icon: 'at-sign', onclick: () => { page.focus(); document.execCommand('insertText', false, ' @'); drawPop(); } },
      { label: 'Separador', icon: 'minus', onclick: () => exec('insertHorizontalRule') }
    ], { plain: true }));
    const listBtn = tb('list', 'Listas', () => UI.menu(listBtn, [
      { label: 'Viñetas', icon: 'list', onclick: () => exec('insertUnorderedList') },
      { label: 'Numerada', icon: 'list-ordered', onclick: () => exec('insertOrderedList') }
    ], { plain: true }));
    const findBar = h('div.at-find.hidden');
    const findIn = h('input', { placeholder: 'Buscar en el documento…' });
    const doFind = back => { if (!findIn.value) return; page.focus(); window.find(findIn.value, false, back, true); };
    findIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doFind(e.shiftKey); } if (e.key === 'Escape') findBar.classList.add('hidden'); });
    findBar.append(icon('search'), findIn, h('button.at-tb', { title: 'Anterior', onclick: () => doFind(true) }, icon('chevron-up')), h('button.at-tb', { title: 'Siguiente', onclick: () => doFind(false) }, icon('chevron-down')), h('button.at-tb', { title: 'Cerrar', onclick: () => findBar.classList.add('hidden') }, icon('x')));
    const toolbar = h('div.at-toolbar',
      h('div.at-trow',
        attach, sep(),
        tb('bold', 'Negrita (Ctrl+B)', () => exec('bold'), 'bold'), tb('italic', 'Cursiva (Ctrl+I)', () => exec('italic'), 'italic'), tb('underline', 'Subrayado (Ctrl+U)', () => exec('underline'), 'underline'), tb('strikethrough', 'Tachado', () => exec('strikeThrough'), 'strikeThrough'),
        tb('link', 'Enlace', async () => { remember(); const url = await UI.prompt('Insertar enlace', { label: 'Dirección', value: 'https://' }); if (url) exec('createLink', url); }), sep(),
        listBtn, sep(),
        tb('align-left', 'Alinear a la izquierda', () => exec('justifyLeft'), 'justifyLeft'), tb('align-center', 'Centrar', () => exec('justifyCenter'), 'justifyCenter'), tb('align-right', 'Alinear a la derecha', () => exec('justifyRight'), 'justifyRight'), tb('align-justify', 'Justificar', () => exec('justifyFull'), 'justifyFull'),
        tb('indent-decrease', 'Reducir sangría', () => exec('outdent')), tb('indent-increase', 'Aumentar sangría', () => exec('indent')), sep(),
        blockSel, fontSel,
        h('div.at-step', h('button', { title: 'Reducir tamaño', onmousedown: e => e.preventDefault(), onclick: () => setSize(+sizeIn.value - 1) }, icon('minus')), sizeIn, h('button', { title: 'Aumentar tamaño', onmousedown: e => e.preventDefault(), onclick: () => setSize(+sizeIn.value + 1) }, icon('plus'))),
        h('div.at-step', h('button', { title: 'Menos interlineado', onmousedown: e => e.preventDefault(), onclick: () => setLh(+lhIn.value - .1) }, icon('minus')), lhIn, h('button', { title: 'Más interlineado', onmousedown: e => e.preventDefault(), onclick: () => setLh(+lhIn.value + .1) }, icon('plus'))),
        h('label.at-tb.color', { title: 'Color del texto', onmousedown: e => e.preventDefault() }, icon('baseline'), colorIn),
        painterBtn,
        h('label.at-tb.color.hi', { title: 'Resaltar', onmousedown: e => e.preventDefault() }, icon('highlighter'), hiIn),
        h('div.grow'),
        tb('search', 'Buscar en el documento (Ctrl+F)', () => { findBar.classList.toggle('hidden'); if (!findBar.classList.contains('hidden')) findIn.focus(); })));
    page.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); findBar.classList.remove('hidden'); findIn.focus(); } });
    // Ctrl + Enter: salto de hoja (lo que sigue empieza en una hoja nueva)
    page.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter' || e.shiftKey || e.altKey) return;
      e.preventDefault();
      document.execCommand('insertHTML', false, '<hr data-type="pagebreak"><p id="__pb"><br></p>');
      const np = page.querySelector('#__pb');
      if (np) { np.removeAttribute('id'); const r = document.createRange(); r.setStart(np, 0); r.collapse(true); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      onInput();
    });
    /* Índice del documento */
    const outlineBtn = h('button.at-outline', { title: 'Índice del documento' }, icon('list'));
    outlineBtn.onclick = () => {
      const hs = [...page.querySelectorAll('h1, h2, h3')];
      UI.popover(outlineBtn, h('div.at-outline-pop', h('div.menu-title.lbl', 'Índice'), hs.length ? hs.map(x => h('div.menu-item.plain.lvl-' + x.tagName[1], { onclick: () => { UI.closePopover(); x.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, x.textContent.trim() || 'Sin título')) : h('p.small.muted.italic', { style: { padding: '8px 12px' } }, 'Usa los estilos Título 1, 2 o 3 para construir el índice.')), { width: 260 });
    };
    /* Páginas tamaño carta (como en Word): cuando se llena una hoja aparece otra debajo.
       Los párrafos que no caben se empujan a la hoja siguiente con un margen que no se guarda. */
    const PG = { H: 1056, GAP: 28, M: 96 };
    const sheets = h('div.at-sheets');
    const stack = h('div.at-stack', sheets, page);
    let pgRaf = 0, sheetCount = 0;
    const isBlock = el => /block|table|list-item|flex|grid/.test(getComputedStyle(el).display);
    const paginate = () => {
      pgRaf = 0;
      if (!page.isConnected) return;
      page.querySelectorAll('[data-pg]').forEach(el => { el.style.marginTop = ''; el.removeAttribute('data-pg'); if (!el.getAttribute('style')) el.removeAttribute('style'); });
      if (!paper.classList.contains('view-pages')) { if (sheetCount) { sheets.innerHTML = ''; sheetCount = 0; } page.style.minHeight = ''; return; }
      const pr = page.getBoundingClientRect();
      const k = pr.width / (page.offsetWidth || 1) || 1;
      const step = PG.H + PG.GAP;
      const rows = [...page.children].filter(isBlock).map(el => { const r = el.getBoundingClientRect(); return { el, t: (r.top - pr.top) / k, b: (r.bottom - pr.top) / k }; });
      let shift = 0, prevB = null, end = PG.M, brk = false;
      for (const x of rows) {
        const t = x.t + shift, bt = x.b + shift;
        const pi = Math.floor(t / step);
        const cStart = pi * step + PG.M, cEnd = pi * step + PG.H - PG.M;
        const isBreak = x.el.matches('hr[data-type="pagebreak"]');
        if (prevB !== null && !isBreak && t > cStart + 1 && (bt > cEnd + 1 || brk)) {
          const push = (pi + 1) * step + PG.M - t;
          x.el.style.marginTop = Math.round(Math.max(0, x.t - prevB) + push) + 'px';
          x.el.dataset.pg = '1';
          shift += push;
        }
        brk = isBreak;
        prevB = x.b; end = x.b + shift;
      }
      const n = Math.max(1, Math.floor(Math.max(0, end - 1) / step) + 1);
      page.style.minHeight = (n * step - PG.GAP) + 'px';
      if (n !== sheetCount) {
        sheetCount = n; sheets.innerHTML = '';
        for (let i = 0; i < n; i++) sheets.appendChild(h('div.at-sheet', { style: { top: i * step + 'px' } }, h('span.at-sheet-n', String(i + 1))));
      }
    };
    function schedulePages() { if (!pgRaf) pgRaf = requestAnimationFrame(paginate); }
    page.addEventListener('load', schedulePages, true);
    document.fonts?.ready?.then(schedulePages);
    /* Preferencias del editor (por proyecto): se aplican al momento */
    const paper = h('div.at-paper', stack);
    const applyPrefs = () => {
      const P = prefsOf(b);
      paper.className = `at-paper view-${P.view} theme-${P.theme} para-${P.para}`;
      schedulePages();
      paper.style.setProperty('--col', P.col + 'px');
      page.spellcheck = !!P.spell;
      page.lang = P.lang === 'auto' ? (navigator.language || 'es') : P.lang;
      try { window.native.spellLangs?.(P.lang === 'auto' ? [] : [P.lang]); } catch { }
    };
    applyPrefs();
    liveEditors.add(applyPrefs);
    /* Formato automático y detección de nombres sin @ (al escribir un espacio o un signo de puntuación) */
    const SMART = [[/--$/, '—'], [/\.\.\.$/, '…'], [/(^|[\s(«—])"$/, '$1“'], [/"$/, '”'], [/(^|[\s(«—])'$/, '$1‘'], [/'$/, '’'], [/<<$/, '«'], [/>>$/, '»']];
    page.addEventListener('input', e => {
      if (e.inputType !== 'insertText' || !e.data) return;
      const P = prefsOf(b);
      const sel = window.getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return;
      const r = sel.getRangeAt(0), node = r.startContainer;
      if (node.nodeType !== 3 || !page.contains(node)) return;
      let off = r.startOffset;
      const setText = (from, txt) => {
        const rr = document.createRange(); rr.setStart(node, from); rr.setEnd(node, off); rr.deleteContents();
        const t = document.createTextNode(txt); rr.insertNode(t);
        const after = document.createRange(); after.setStartAfter(t); after.collapse(true); sel.removeAllRanges(); sel.addRange(after);
        page.normalize();
      };
      if (P.autoformat && !pop) {
        const before = node.data.slice(0, off);
        for (const [re, rep] of SMART) {
          const m = re.exec(before);
          if (m) { const txt = m[0].replace(re, rep); setText(off - m[0].length, txt); onInput(); return; }
        }
      }
      if (P.detect && !pop && /[\s.,;:!?…)»”]/.test(e.data)) {
        const before = node.data.slice(0, off - e.data.length);
        const it = [...mentionItems(b), ...lexItems(b)].filter(x => x.name.length >= 3).sort((p, q) => q.name.length - p.name.length)
          .find(x => { const nb = U.normalize(before); return nb.length === before.length && nb.endsWith(U.normalize(x.name)) && !/[\p{L}\p{N}@]/u.test(before.charAt(before.length - x.name.length - 1)); });
        if (it) {
          const start = off - e.data.length - it.name.length;
          const typed = before.slice(before.length - it.name.length);
          const rr = document.createRange(); rr.setStart(node, start); rr.setEnd(node, off - e.data.length);
          rr.deleteContents();
          const a = h('span.mention', { contenteditable: 'false', 'data-type': it.type, 'data-id': it.id, title: `${it.kind} · Ctrl + clic para abrir` }, typed);
          rr.insertNode(a);
          const after = document.createRange(); after.setStartAfter(a); after.setEnd(a.nextSibling || a, a.nextSibling ? e.data.length : 0);
          after.collapse(false); sel.removeAllRanges(); sel.addRange(after);
          onInput();
        }
      }
    });
    if (!prefsOf(b).outline) outlineBtn.classList.add('hidden');
    /* Zoom: Ctrl + rueda del ratón y selector de porcentaje en la barra */
    let zoom = U.clamp(Number(s.zoom || 100) || 100, 50, 200);
    const zoomLbl = h('span', zoom + '%');
    const zoomBtn = h('button.at-dd.at-tsel.zoom', { title: 'Zoom (Ctrl + rueda del ratón)', onmousedown: e => e.preventDefault() }, icon('zoom-in'), zoomLbl, icon('chevron-down'));
    const setZoom = z => { zoom = U.clamp(Math.round(z), 50, 200); s.zoom = zoom; paper.style.zoom = zoom / 100; zoomLbl.textContent = zoom + '%'; };
    zoomBtn.onclick = () => UI.menu(zoomBtn, [50, 75, 90, 100, 110, 125, 150, 175, 200].map(z => ({ label: z + '%', sel: z === zoom, onclick: () => setZoom(z) })), { plain: true, align: 'right', title: 'Zoom' });
    toolbar.querySelector('.at-trow').insertBefore(zoomBtn, toolbar.querySelector('.at-trow > .grow').nextSibling);
    const wrap = h('div.at-paper-wrap', outlineBtn, paper);
    wrap.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 10 : -10)); }, { passive: false });
    setZoom(zoom);
    setTimeout(schedulePages, 30);
    /* Panel derecho: historial de versiones */
    const sidePanel = h('div.at-rpanel');
    const drawPanel = () => {
      sidePanel.innerHTML = '';
      sidePanel.classList.toggle('hidden', s.panel !== 'history');
      if (s.panel === 'history') sidePanel.appendChild(historyPanel(b, d, () => ctx.refresh(), () => { s.panel = null; drawPanel(); ctx.onPanel?.(); }));
    };
    drawPanel();
    ctx.setPanel(drawPanel);
    main.append(h('div.at-editor', toolbar, findBar, h('div.at-edit-row', wrap, sidePanel)));
    setTimeout(() => { page.focus(); const r = document.createRange(); r.selectNodeContents(page); r.collapse(false); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); sync(); });
    // Al salir del documento se guarda una versión automática si cambió
    const opened = d.content;
    return () => {
      document.removeEventListener('selectionchange', sync); closePop(); liveEditors.delete(applyPrefs);
      if (skipAuto.has(d)) { skipAuto.delete(d); return; }
      if (d.content !== opened && snapshotDoc(d, 'Auto')) Store.commit(b);
    };
  }

  /* ---------- Página web ---------- */
  /* ---------- Página web: enlace + hoja en blanco para escribir sobre ella ---------- */
  function webView(main, b, d, s, ctx) {
    const box = h('div.at-web-main');
    let cleanup = null;
    const draw = () => {
      cleanup && cleanup(); cleanup = null; box.innerHTML = '';
      if (s.webPreview && d.url) box.appendChild(h('div.at-web-box', h('iframe.at-web', { src: d.url, sandbox: 'allow-scripts allow-same-origin allow-popups' })));
      else cleanup = editor(box, b, d, s, ctx, { placeholder: 'Escribe aquí tus notas sobre esta página…' });
      prevBtn.classList.toggle('on', !!(s.webPreview && d.url));
      U.refreshIcons(box);
    };
    const url = h('input', { value: d.url || '', placeholder: 'https://…', onchange: e => { let v = e.target.value.trim(); if (v && !/^https?:\/\//.test(v)) v = 'https://' + v; d.url = v; e.target.value = v; d.updatedAt = now(); Store.commit(b); if (s.webPreview) draw(); } });
    const prevBtn = h('button.at-btn', { title: 'Ver la página dentro del Atelier', onclick: () => { s.webPreview = !s.webPreview; draw(); } }, icon('eye'), 'Vista previa');
    main.append(h('div.at-webview', h('div.at-web-bar', h('label.at-search.grow', icon('link'), url), prevBtn, h('button.at-btn', { onclick: () => d.url && window.native.openExternal(d.url) }, icon('external-link'), 'Abrir en el navegador')), box));
    draw();
    U.refreshIcons(main);
    return () => { cleanup && cleanup(); };
  }

  /* ---------- Carpeta o libro: su contenido ---------- */
  /* ---------- Preferencias del editor (globales) ---------- */
  // Por proyecto (libro); 'Usar en todos los proyectos' las guarda como predeterminadas de la app
  const DEF_PREFS = { view: 'pages', col: 770, para: 'normal', theme: 'white', autoformat: true, detect: true, spell: true, lang: 'auto', outline: true };
  const prefsOf = b => Object.assign({}, DEF_PREFS, Store.data.settings.editor || {}, b?.atelier?.editorPrefs || {});
  const setBookPref = (b, k, v) => { (b.atelier.editorPrefs ||= {})[k] = v; Store.commit(b); liveEditors.forEach(fn => fn()); };
  const liveEditors = new Set();
  const skipAuto = new WeakSet();

  /* ---------- Menciones de un documento y del manuscrito ---------- */
  const ENT_COLORS = ['#C2577A', '#3FA34D', '#D9822B', '#5B7FD6', '#9B59B6', '#1ABC9C', '#E74C3C', '#B7950B', '#2E86C1', '#AF7AC5'];
  /** Menciones de un HTML: [{type, id, n}] ordenadas por número de apariciones. */
  function mentionsIn(html) {
    const map = new Map();
    for (const m of String(html || '').matchAll(/data-type="(\w+)"[^>]*data-id="([^"]+)"|data-id="([^"]+)"[^>]*data-type="(\w+)"/g)) {
      const type = m[1] || m[4], id = m[2] || m[3];
      const k = type + ':' + id;
      map.set(k, { type, id, n: (map.get(k)?.n || 0) + 1 });
    }
    return [...map.values()].sort((a, z) => z.n - a.n);
  }
  const entName = (b, type, id) => { const it = type === 'lexicon' ? null : findItem(b, type, id); return it ? (it.name || it.title || 'Sin título') : null; };

  /** Panel lateral "Contexto": análisis, menciones, personajes del documento y notas de escena. */
  function contextDrawer(b, d, s, ctx) {
    document.querySelectorAll('.at-ctx-back').forEach(x => x.remove());
    const A = b.atelier;
    let view = 'main';
    const body = h('div.at-ctx-body');
    const headBox = h('div.at-ctx-head');
    const close = () => { back.classList.add('out'); setTimeout(() => back.remove(), 180); s.ctxOpen = false; ctx.onPanel?.(); };
    const card = (ic, tone, title, opts = {}) => {
      const open = opts.open !== false;
      const el = h('div.at-ctx-card' + (opts.nav ? '.nav' : '') + (open ? '.open' : ''));
      const hd = h('div.at-ctx-ch', h('span.at-ctx-ic.' + tone, icon(ic)), h('b', title), opts.count != null && h('span.at-ctx-n', String(opts.count)), h('span.grow'), opts.extra || null,
        h('span.at-ctx-chev', icon(opts.nav ? 'chevron-right' : 'chevron-down')));
      hd.onclick = e => { if (e.target.closest('.at-ctx-x')) return; if (opts.nav) opts.nav(); else el.classList.toggle('open'); };
      el.append(hd, opts.body ? h('div.at-ctx-cb', opts.body) : null);
      return el;
    };
    const info = tip => h('span.at-ctx-info', { 'data-tip': tip }, icon('info'));
    const ava = (it, type) => h('span.at-ctx-av', { style: it?.image ? { backgroundImage: U.bg(it.image) } : {} }, !it?.image && (type === 'event' ? icon('milestone') : U.initials(it?.name || it?.title || '?')));

    const docMentions = () => mentionsIn(d.content);
    const manuscript = () => manuscriptDocs(A);

    function drawHead() {
      headBox.innerHTML = '';
      if (view === 'main') headBox.append(h('h2', 'Contexto'));
      else headBox.append(h('button.at-ctx-back-btn', { title: 'Volver', onclick: () => { view = 'main'; draw(); } }, icon('chevron-left')),
        h('div', h('span.at-ctx-crumb', 'Contexto'), h('h3', view === 'mentions' ? 'Menciones' : 'Análisis')));
      headBox.append(h('span.grow'), h('button.at-ctx-close', { title: 'Cerrar', onclick: close }, icon('x')));
    }

    function mainView() {
      const ms = docMentions().filter(x => x.type === 'character' && findItem(b, 'character', x.id));
      const chars = ms.map(x => {
        const c = findItem(b, 'character', x.id);
        return h('div.at-ctx-char', { onclick: () => openFiche(b, 'character', c, ctx) }, ava(c),
          h('div.grow', { style: { minWidth: 0 } }, h('b', c.name || 'Sin nombre'), h('span', descOf(c) || c.role || 'Sin descripción')), h('span.at-ctx-x2', '×' + x.n));
      });
      d.sceneNotes ||= d.notes ? [{ id: U.uid(), text: d.notes }] : [];
      const notesBox = h('div.at-ctx-notes');
      const drawNotes = () => {
        notesBox.innerHTML = '';
        if (!d.sceneNotes.length) notesBox.appendChild(h('p.at-ctx-empty', 'Pulsa + para añadir una nota'));
        d.sceneNotes.forEach((nt, i) => {
          const ta = h('textarea', { rows: 2, placeholder: 'Escribe una nota de escena…', oninput: e => { nt.text = e.target.value; d.notes = d.sceneNotes.map(x => x.text).filter(Boolean).join('\n\n'); Store.commit(b); fit(); } });
          ta.value = nt.text || '';
          const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
          setTimeout(fit);
          notesBox.appendChild(h('div.at-ctx-note', ta, h('button', { title: 'Eliminar nota', onclick: () => { d.sceneNotes.splice(i, 1); Store.commit(b); drawNotes(); } }, icon('trash-2'))));
        });
        U.refreshIcons(notesBox);
      };
      drawNotes();
      const addNote = h('button.at-ctx-x', { title: 'Añadir una nota', onclick: e => { e.stopPropagation(); d.sceneNotes.push({ id: U.uid(), text: '' }); Store.commit(b); drawNotes(); notesBox.closest('.at-ctx-card').classList.add('open'); setTimeout(() => notesBox.querySelector('.at-ctx-note:last-child textarea')?.focus()); } }, icon('message-square-plus'));
      return [
        card('lightbulb', 'red', 'Análisis', { nav: () => { view = 'analysis'; draw(); } }),
        card('chart-column', 'teal', 'Menciones', { nav: () => { view = 'mentions'; draw(); } }),
        card('users', 'red', 'Personajes', { count: ms.length, body: chars.length ? chars : h('p.at-ctx-empty', 'Ningún personaje mencionado aún. Escribe @ en el documento para mencionarlos.') }),
        card('notebook-pen', 'orange', 'Notas de escena', { extra: addNote, body: notesBox })
      ];
    }

    function analysisView() {
      const txt = U.stripHtml(String(d.content || '').replace(/<\/(p|h[1-6]|li|blockquote|pre|div)>|<br\s*\/?>/gi, m => m + '\n')).replace(/ /g, ' ');
      const words = (txt.match(/[\p{L}\p{N}'’-]+/gu) || []);
      const sentences = txt.split(/[.!?…]+(?:\s|$)|\n+/).map(x => x.trim()).filter(x => /[\p{L}]/u.test(x));
      const paras = (String(d.content || '').match(/<(p|h[1-6]|li|blockquote|pre)\b[^>]*>([\s\S]*?)<\/\1>/g) || []).filter(x => U.stripHtml(x).trim()).length;
      const avg = sentences.length ? words.length / sentences.length : 0;
      const STOP = new Set('a al algo como con de del el ella ellos en entre era es esa ese eso esta este fue ha hay la las le les lo los mas más me mi muy no nos o para pero por que qué se sin sobre su sus te tu un una uno y ya yo'.split(' '));
      const freq = new Map();
      for (const w of words) { const k = w.toLowerCase(); if (k.length < 3 || STOP.has(k)) continue; freq.set(k, (freq.get(k) || 0) + 1); }
      const top = [...freq.entries()].sort((a, z) => z[1] - a[1]).slice(0, 8);
      const dialog = (String(d.content || '').match(/<p[^>]*>\s*(—|–|-|«|“|")/g) || []).length;
      const readMin = Math.max(1, Math.round(words.length / 200));
      const stat = (v, l) => h('div.at-ctx-stat', h('b', v), h('span', l));
      return [
        card('chart-no-axes-column', 'teal', 'Resumen', { body: h('div.at-ctx-stats.four', stat(U.fmtNum(words.length), 'Palabras'), stat(U.fmtNum(sentences.length), 'Frases'), stat(U.fmtNum(paras), 'Párrafos'), stat(readMin + ' min', 'Lectura')) }),
        card('ruler', 'orange', 'Ritmo', { body: h('div.at-ctx-rows',
          h('div', h('span', 'Palabras por frase'), h('b', avg ? avg.toFixed(1) : '—')),
          h('div', h('span', 'Caracteres'), h('b', U.fmtNum(txt.replace(/\s/g, '').length))),
          h('div', h('span', 'Párrafos de diálogo'), h('b', paras ? Math.round(dialog / paras * 100) + '%' : '—')),
          h('p.at-ctx-help', avg > 25 ? 'Tus frases son largas: alterna con algunas cortas para dar aire.' : avg && avg < 8 ? 'Frases muy cortas: dan tensión, pero pueden cansar si se alargan.' : 'Longitud de frase equilibrada.')) })
      ];
    }

    function mentionsView() {
      const ms = docMentions().filter(x => entName(b, x.type, x.id));
      const total = ms.reduce((a, x) => a + x.n, 0);
      const docs = manuscript();
      const perDoc = docs.map(x => ({ d: x, ms: mentionsIn(x.content).filter(m => entName(b, m.type, m.id)) }));
      // Entidades presentes en el manuscrito
      const ents = new Map();
      perDoc.forEach(({ ms: list }, di) => list.forEach(m => { const k = m.type + ':' + m.id; const e = ents.get(k) || { ...m, n: 0, docs: new Set() }; e.n += m.n; e.docs.add(di); ents.set(k, e); }));
      const entList = [...ents.values()].sort((a, z) => z.n - a.n);
      const colorOf = k => ENT_COLORS[[...ents.keys()].indexOf(k) % ENT_COLORS.length] || ENT_COLORS[0];
      const chars = ms.filter(x => x.type === 'character');
      const maxN = Math.max(1, ...chars.map(x => x.n));
      // Mapa de presencia (resumen: entidades de este documento a lo largo del manuscrito)
      const mapRows = (list, full) => h('div.at-pmap' + (full ? '.full' : ''), list.map(e => {
        const k = e.type + ':' + e.id, name = entName(b, e.type, e.id);
        return h('div.at-pmap-row', h('span.at-pmap-name', { title: name }, h('i', { style: { background: colorOf(k) } }), name),
          h('div.at-pmap-cells', perDoc.map(({ d: dd, ms: list2 }) => { const f = list2.find(m => m.type === e.type && m.id === e.id); return h('span' + (f ? '.on' : ''), { title: `${dd.title || 'Sin título'}${f ? ' · ×' + f.n : ''}`, style: f ? { background: colorOf(k), opacity: Math.min(1, .45 + f.n * .15) } : {} }); })));
      }));
      // Comparten página: parejas que aparecen en los mismos documentos
      const pairs = [];
      for (let i = 0; i < entList.length; i++) for (let j = i + 1; j < entList.length; j++) {
        const shared = [...entList[i].docs].filter(x => entList[j].docs.has(x)).length;
        if (shared) pairs.push({ a: entList[i], z: entList[j], n: shared });
      }
      pairs.sort((p, q) => q.n - p.n);
      const maxPair = Math.max(1, ...pairs.map(p => p.n));
      // Cobertura de la trama
      const evs = Store.allEvents(b).map(x => x.ev);
      const covered = evs.filter(ev => ents.has('event:' + ev.id) || (ev.chapterId && docs.some(x => x.id === ev.chapterId)));
      const pct = evs.length ? Math.round(covered.length / evs.length * 100) : 0;
      // Sin mencionar
      // Personajes, eventos y entradas de la wiki sin mencionar, intercalados para que se vean los tres tipos
      const byType = [b.characters.map(c => ({ type: 'character', id: c.id, name: c.name || 'Sin nombre' })), evs.map(ev => ({ type: 'event', id: ev.id, name: ev.title || 'Evento sin título' })), b.plots.map(p => ({ type: 'plot', id: p.id, name: p.name || 'Trama sin nombre' })), b.wiki.map(w => ({ type: 'wiki', id: w.id, name: w.title || 'Sin título' }))]
        .map(list => list.filter(x => x.name.trim() && !ents.has(x.type + ':' + x.id)).sort((p, q) => p.name.localeCompare(q.name)));
      const pool = [];
      for (let i = 0; i < Math.max(...byType.map(l => l.length)); i++) for (const l of byType) if (l[i]) pool.push(l[i]);
      let showAll = false;
      const unBox = h('div');
      const drawUn = () => {
        unBox.innerHTML = '';
        unBox.append(h('div.at-ctx-chips', (showAll ? pool : pool.slice(0, 12)).map(x => h('span.at-ctx-chip.t-' + x.type, { title: ({ character: 'Personaje', event: 'Evento', plot: 'Trama' })[x.type] || 'Wiki', onclick: () => { const it = findItem(b, x.type, x.id); if (it) openFiche(b, x.type, it, ctx); } }, h('i'), x.name))),
          pool.length > 12 && h('button.at-ctx-link.orange', { onclick: () => { showAll = !showAll; drawUn(); } }, showAll ? 'Mostrar menos' : `Mostrar los ${pool.length - 12}`));
      };
      drawUn();
      const expand = fn => h('button.at-ctx-x', { title: 'Ampliar', onclick: e => { e.stopPropagation(); fn(); } }, icon('maximize-2'));
      const fullMap = () => { if (document.querySelector('.at-pmap-modal')) return; const m = UI.modal({ title: 'Mapa de presencia', sub: `${entList.length} entidades · ${docs.length} documentos del manuscrito`, size: 'wide', cls: 'at-pmap-modal', body: entList.length ? h('div', h('div.at-pmap-cols', h('span'), h('div.at-pmap-cells', docs.map((x, i) => h('span.lbl', { title: x.title }, String(i + 1))))), mapRows(entList, true), h('div.at-pmap-legend', docs.map((x, i) => h('span', h('b', (i + 1) + '.'), ' ', x.title || 'Sin título')))) : h('p.muted.italic', 'Aún no hay menciones en el manuscrito.') }); U.refreshIcons(m.box); };
      const fullMatrix = () => {
        if (document.querySelector('.at-matrix-modal')) return;
        const list = entList.slice(0, 20);
        const m = UI.modal({ title: 'Comparten página', sub: 'Documentos del manuscrito en los que coinciden', size: 'wide', cls: 'at-matrix-modal',
          body: list.length > 1 ? h('div.at-matrix', { style: { gridTemplateColumns: `160px repeat(${list.length}, 34px)` } },
            h('span'), list.map(e => h('span.at-matrix-h', { title: entName(b, e.type, e.id) }, h('i', { style: { background: colorOf(e.type + ':' + e.id) } }), U.initials(entName(b, e.type, e.id)))),
            list.flatMap(r => [h('span.at-matrix-r', entName(b, r.type, r.id)), ...list.map(c => { const n = r === c ? null : [...r.docs].filter(x => c.docs.has(x)).length; return h('span.at-matrix-c' + (n ? '.on' : '') + (r === c ? '.self' : ''), { title: n ? `${entName(b, r.type, r.id)} · ${entName(b, c.type, c.id)}: ${n} doc` : '', style: n ? { opacity: .35 + n / maxPair * .65 } : {} }, n || ''); })])) : h('p.muted.italic', 'Hacen falta al menos dos entidades mencionadas.') });
        U.refreshIcons(m.box);
      };
      const R = 26, C = 2 * Math.PI * R;
      return [
        card('chart-column', 'red', 'Resumen', { body: h('div.at-ctx-stats', h('div.at-ctx-stat', h('b', String(total)), h('span', 'Menciones')), h('div.at-ctx-stat', h('b', String(ms.length)), h('span', 'Entidades'))) }),
        card('users', 'red', 'Personajes', { count: chars.length, body: chars.length ? chars.map(x => h('div.at-ctx-bar.big', h('div.row.between', h('span', entName(b, 'character', x.id)), h('b', '×' + x.n)), h('div.at-ctx-track', h('i', { style: { width: (x.n / maxN * 100) + '%' } })))) : h('p.at-ctx-empty', 'Ningún personaje mencionado en este documento.') }),
        card('grid-3x3', 'red', 'Mapa de presencia', { extra: [info('En qué documentos del manuscrito aparece cada entidad de este documento. Cada casilla es un documento, en orden.'), expand(fullMap)], body: ms.length ? [mapRows(ms), h('button.at-ctx-link', { onclick: fullMap }, icon('maximize-2'), 'Abrir el mapa completo')] : h('p.at-ctx-empty', 'Sin menciones en este documento.') }),
        card('link', 'teal', 'Comparten página', { extra: [info('Parejas de personajes, eventos o entradas que aparecen juntos en un mismo documento.'), expand(fullMatrix)], body: pairs.length ? [pairs.slice(0, 5).map(p => h('div.at-ctx-pair', h('span', entName(b, p.a.type, p.a.id) + ' · ' + entName(b, p.z.type, p.z.id)), h('div.at-ctx-ptrack', h('i', { style: { width: (p.n / maxPair * 100) + '%', background: `linear-gradient(90deg, ${colorOf(p.a.type + ':' + p.a.id)}, ${colorOf(p.z.type + ':' + p.z.id)})` } })), h('em', p.n + ' doc'))), h('button.at-ctx-link.teal', { onclick: fullMatrix }, icon('maximize-2'), 'Abrir la matriz completa')] : h('p.at-ctx-empty', 'Aún no hay entidades que compartan página.') }),
        card('target', 'purple', 'Cobertura de la trama', { extra: info('Eventos de Tramas que ya aparecen en el manuscrito (mencionados con @ o asignados a un capítulo).'), body: h('div.at-ctx-cover',
          h('div.at-ring', h('span.at-ring-svg'), h('b', pct + '%')),
          h('div.at-ctx-stat.wide', h('b', `${covered.length} / ${evs.length}`), h('span', 'Eventos en el manuscrito'))) }),
        card('package-open', 'orange', 'Sin mencionar', { count: pool.length, extra: info('Personajes, eventos y entradas de la wiki que todavía no aparecen en ningún documento del manuscrito.'), body: pool.length ? unBox : h('p.at-ctx-empty', '¡Todo lo que has creado aparece en el manuscrito!') })
      ].map(el => {
        const svg = el.querySelector('.at-ring-svg');
        if (svg) svg.innerHTML = `<svg viewBox="0 0 64 64" width="110" height="110"><circle cx="32" cy="32" r="${R}" fill="none" stroke="var(--line)" stroke-width="6"/><circle cx="32" cy="32" r="${R}" fill="none" stroke="#8e5bb5" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C * pct / 100} ${C}" transform="rotate(-90 32 32)"/></svg>`;
        return el;
      });
    }

    function draw() {
      drawHead();
      body.innerHTML = '';
      body.append(...[view === 'main' ? mainView() : view === 'analysis' ? analysisView() : mentionsView()].flat(3).filter(Boolean));
      U.refreshIcons(back);
      body.scrollTop = 0;
    }
    const panel = h('div.at-ctx', headBox, body);
    const back = h('div.at-ctx-back', { onmousedown: e => { if (e.target === back) close(); } }, panel);
    document.body.appendChild(back);
    const esc = e => { if (e.key === 'Escape' && document.body.contains(back) && !document.querySelector('.modal-backdrop')) { close(); document.removeEventListener('keydown', esc); } };
    document.addEventListener('keydown', esc);
    s.ctxOpen = true;
    draw();
    return { close, refresh: draw };
  }

  /* ---------- Historial de versiones de un documento ---------- */
  function snapshotDoc(d, label) {
    d.versions ||= [];
    const last = d.versions[d.versions.length - 1];
    if (label === 'Auto' && last && last.content === d.content) return false;
    d.versions.push({ id: U.uid(), at: now(), words: d.words || 0, content: d.content || '', label });
    // Se conservan las 40 más recientes (las manuales primero)
    while (d.versions.length > 40) { const i = d.versions.findIndex(v => v.label === 'Auto'); d.versions.splice(i >= 0 ? i : 0, 1); }
    return true;
  }
  function historyPanel(b, d, onRestore, onClose) {
    const box = h('div.at-hist');
    const nameOf = v => v.name || (v.label === 'Auto' ? 'Auto' : v.label === 'Manual' ? 'Guardada' : v.label);
    /** Nombre de la versión: clic (o doble clic) para editarlo. */
    const verName = v => {
      const el = h('b.at-hist-name', { title: 'Clic para cambiar el nombre · ' + new Date(v.at).toLocaleString('es') }, nameOf(v));
      el.onclick = () => {
        const inp = h('input.at-hist-in', { value: nameOf(v), maxlength: 60 });
        let done = false;
        const finish = ok => { if (done) return; done = true; if (ok) { const t = inp.value.trim(); if (t) v.name = t; else delete v.name; Store.commit(b); } draw(); };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
        inp.addEventListener('blur', () => finish(true));
        el.replaceWith(inp); inp.focus(); inp.select();
      };
      return el;
    };
    const draw = () => {
      box.innerHTML = '';
      const vs = [...(d.versions || [])].reverse();
      const dayLbl = iso => { const k = iso.slice(0, 10), t = U.dayKey(), y = U.dayKey(U.addDays(new Date(), -1)); return k === t ? 'Hoy' : k === y ? 'Ayer' : new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' }); };
      const groups = [];
      for (const v of vs) { const l = dayLbl(v.at); let g = groups.find(x => x.l === l); if (!g) groups.push(g = { l, items: [] }); g.items.push(v); }
      box.append(
        h('div.at-hist-head', h('span.at-hist-ic', icon('history')), h('div.grow', h('b', 'Historial'), h('span', vs.length === 1 ? '1 versión' : vs.length + ' versiones')), h('button.at-hist-x', { title: 'Cerrar', onclick: onClose }, icon('x'))),
        h('button.at-hist-save', { onclick: () => { snapshotDoc(d, 'Manual'); Store.commit(b); UI.sound('success'); UI.toast('Versión guardada'); draw(); } }, icon('bookmark'), 'Guardar versión actual'),
        h('div.at-hist-list', vs.length ? groups.map(g => {
          const grp = h('div.at-hist-g.open',
            h('div.at-hist-gh', { onclick: () => grp.classList.toggle('open') }, icon('chevron-down'), h('span', g.l), h('i', String(g.items.length))),
            h('div.at-hist-items', g.items.map(v => h('div.at-hist-it',
              h('span.at-hist-dot' + (v.label === 'Auto' ? '' : '.manual')),
              h('div.grow', h('div.row.between', verName(v),
                h('div.at-hist-acts',
                  h('button', { title: 'Restaurar esta versión', onclick: async () => {
                    const at = new Date(v.at);
                    const day = at.toLocaleDateString('es', { day: 'numeric', month: 'long' });
                    const hour = at.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
                    if (!(await UI.confirm(`El documento volverá a la versión «${nameOf(v)}» del ${day} a las ${hour} (${U.fmtNum(v.words)} palabras). Tu texto actual no se perderá: se guardará una copia llamada «Copia de guardado» para que puedas recuperarla cuando quieras.`, { title: '¿Restaurar esta versión?', ok: 'Restaurar', danger: false }))) return;
                    const stamp = new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');
                    snapshotDoc(d, 'Manual'); d.versions[d.versions.length - 1].name = 'Copia de guardado · ' + stamp;
                    skipAuto.add(d); // al salir del editor anterior no se crea una versión "Auto"
                    d.content = v.content; d.words = v.words; d.updatedAt = now(); Store.commit(b); UI.sound('success'); onRestore();
                  } }, icon('rotate-ccw')),
                  h('button', { title: 'Eliminar versión', onclick: async () => { if (!(await UI.confirm('Se eliminará esta versión del historial.', { title: '¿Eliminar versión?' }))) return; d.versions = d.versions.filter(x => x !== v); Store.commit(b); draw(); } }, icon('trash-2')))),
                h('div.row.between', h('span.at-hist-w', `${U.fmtNum(v.words)}w`), h('span.at-hist-time', new Date(v.at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })), v === vs[0] && h('span.at-hist-new', '• Reciente')))))));
          return grp;
        }) : h('p.at-hist-empty', 'Aún no hay versiones. Se guarda una automáticamente al salir del documento, o pulsa “Guardar versión actual”.')));
      U.refreshIcons(box);
    };
    draw();
    return box;
  }

  function folderView(main, b, d, s, ctx) {
    const A = b.atelier;
    const ks = kids(A, d.id);
    main.append(h('div.at-folder',
      h('div.at-folder-grid',
        ks.map(k => h('div.at-fcard', { onclick: () => ctx.select(k.id) }, h('span.at-fic', icon(nodeIcon(k))), h('b', k.title || 'Sin título'), h('span', k.type === 'doc' ? `${U.fmtNum(k.words || 0)} palabras · ${STATUS[k.status || 'none']}` : isContainer(k) ? `${kids(A, k.id).length} elementos · ${kfmt(wordsOf(A, k))} palabras` : 'Página web'))),
        h('div.at-fcard.new', { onclick: () => ctx.create('doc', d.id) }, icon('file-plus'), h('b', 'Nuevo documento')))));
    U.refreshIcons(main);
  }

  /* ---------- Compilar ---------- */
  async function compile(b, kind, only = null, title = null) {
    const A = b.atelier;
    const docs = only || manuscriptDocs(A);
    if (!docs.length) return UI.toast(only ? 'No hay documentos que exportar' : 'No hay documentos en el manuscrito', 'err');
    const name = (title || b.title || 'Manuscrito').replace(/[\\/:*?"<>|]/g, '');
    const body = docs.map((d, i) => `<section${i ? ' style="page-break-before:always"' : ''}><h1 class="ch">${U.esc(d.title || '')}</h1>${(d.content || '').replace(/<span class="mention"[^>]*>(.*?)<\/span>/g, '$1')}</section>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${U.esc(b.title)}</title><style>body{font-family:Georgia,serif;font-size:12pt;line-height:1.6;color:#222;margin:40px 60px} h1.ch{font-size:22pt;text-align:center;margin:0 0 24pt} img{max-width:100%} blockquote{font-style:italic;border-left:3px solid #a0472f;margin:12px 0;padding:2px 14px}</style></head><body>${only ? '' : `<h1 style="text-align:center;font-size:30pt;margin:30% 0 0">${U.esc(b.title || '')}</h1><div style="page-break-after:always"></div>`}${body}</body></html>`;
    const dl = (blob, fn) => { const a = h('a', { href: URL.createObjectURL(blob), download: fn }); document.body.appendChild(a); a.click(); a.remove(); };
    if (kind === 'pdf') { const r = await window.native.exportPdf(html, name + '.pdf'); if (r?.ok) UI.toast((only ? 'Exportado' : 'Manuscrito compilado') + ' en PDF'); else if (r?.error) UI.toast('No se pudo crear el PDF', 'err'); return; }
    if (kind === 'word') { dl(new Blob(['﻿' + html], { type: 'application/msword' }), name + '.doc'); return UI.toast((only ? 'Exportado' : 'Manuscrito compilado') + ' en Word'); }
    const tmp = h('div'); const txt = docs.map(d => { tmp.innerHTML = d.content || ''; return (d.title || '') + '\n\n' + tmp.innerText; }).join('\n\n\n');
    dl(new Blob([txt], { type: 'text/plain;charset=utf-8' }), name + '.txt'); UI.toast((only ? 'Exportado' : 'Manuscrito compilado') + ' en texto');
  }

  /* ---------- Importar ---------- */
  async function importFile(b, parentId, done, file) {
    const f = file || (await U.pickFiles({ accept: '.txt,.md,.html,.htm,.docx' }))[0];
    if (!f) return;
    if (!/\.(txt|md|html?|docx)$/i.test(f.name)) return UI.toast('Solo se pueden abrir archivos .docx, .txt, .md o .html', 'err');
    let html = '';
    try {
      if (/\.docx$/i.test(f.name)) { if (!window.mammoth) throw new Error(); html = (await window.mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value; }
      else if (/\.html?$/i.test(f.name)) html = await f.text();
      else html = textToHtml((await f.text()).replace(/^#+\s*(.*)$/gm, '$1'));
    } catch { return UI.toast('No se pudo leer el archivo', 'err'); }
    const tmp = h('div', { html: U.sanitize ? U.sanitize(html) : html });
    const d = { id: U.uid(), type: 'doc', title: f.name.replace(/\.[^.]+$/, ''), parentId, content: tmp.innerHTML, words: U.countWords(tmp.innerText), status: 'none', notes: '', createdAt: now(), updatedAt: now() };
    b.atelier.docs.push(d); Store.commit(b); UI.toast('Archivo importado'); done(d);
  }

  /* ---------- Vista principal ---------- */
  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    const A = ensure(b);
    // El corrector aprende las palabras del léxico (una vez por sesión)
    if (!render.taught) { render.taught = true; const words = [...A.lexicon, ...(Store.data.lexicon || [])].filter(t => t.spell !== false).flatMap(lexWords); if (words.length) try { window.native.spellAdd?.(words); } catch { } }
    const s = (state[b.id] ||= { sel: 'home', q: '', filter: '', sideOpen: true });
    if (route.id) { s.sel = route.id; route.id = null; }
    if (route.lex) { s.lexSel = route.lex; s.sel = 'lexicon'; route.lex = null; }
    let cleanup = null, panelFn = null;
    const side = h('aside.at-side');
    const main = h('div.at-main');
    const head = h('div.at-head');
    const shell = h('div.at-shell' + (s.sideOpen ? '' : '.collapsed'));
    const setSide = open => { s.sideOpen = open; shell.classList.toggle('collapsed', !open); };

    /** Modo enfoque: solo la página, a pantalla completa. Esc (o el botón) lo cierra. */
    const focusMode = on => {
      document.body.classList.toggle('focus-mode', on);
      document.querySelectorAll('.at-focus-exit').forEach(x => x.remove());
      if (on) {
        document.body.appendChild(h('button.at-focus-exit', { title: 'Salir del modo enfoque (Esc)', onclick: () => focusMode(false) }, icon('minimize-2'), 'Salir del modo enfoque'));
        U.refreshIcons(document.querySelector('.at-focus-exit'));
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => { });
        setTimeout(() => document.querySelector('.at-page')?.focus());
      } else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    };
    if (!render.fsBound) { render.fsBound = true; document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('focus-mode')) { document.body.classList.remove('focus-mode'); document.querySelectorAll('.at-focus-exit').forEach(x => x.remove()); } }); }
    // Con la vista dividida activa y el panel derecho elegido, lo que se abre en el explorador va a ese panel
    const select = id => {
      const tgt = A.docs.find(x => x.id === id);
      if (s.split && s.splitFocus === 'right' && tgt && (tgt.type === 'doc' || tgt.type === 'web') && !inTrash(A, tgt) && id !== s.sel) { s.split = id; rerender(); return; }
      if (s.split === id) s.split = null; s.sel = id; const n = A.docs.find(x => x.id === id); if (n) for (const p of ancestors(A, n)) A.open[p.id] = true; rerender(); };
    const defaultParent = () => {
      const cur = A.docs.find(x => x.id === s.sel && !x.trashed);
      if (isContainer(cur)) return cur.id;
      if (cur?.parentId) return cur.parentId;
      return A.docs.find(x => x.kind === 'manuscript' && !x.trashed)?.id || null;
    };
    const create = async (type, parentId = defaultParent(), extra = null) => {
      if (type === 'import') return importFile(b, parentId, d => select(d.id));
      if (type === 'web' && !extra) return webDialog((url, title) => { let host = url; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { } create('web', parentId, { url, title: title || host.charAt(0).toUpperCase() + host.slice(1) }); });
      const titles = { doc: 'Nuevo documento', folder: 'Nueva carpeta', book: `Libro ${A.docs.filter(x => x.type === 'book').length + 1}`, web: 'Nueva página web' };
      const n = { id: U.uid(), type, title: titles[type], parentId: type === 'book' ? null : parentId, createdAt: now(), updatedAt: now() };
      if (type === 'doc') Object.assign(n, { content: '<p><br></p>', words: 0, status: 'none', notes: '' });
      if (type === 'web') Object.assign(n, { url: extra?.url || '', title: extra?.title || n.title, content: '<p><br></p>', words: 0 });
      A.docs.push(n);
      if (n.parentId) A.open[n.parentId] = true;
      if (type === 'book') { const m = { id: U.uid(), type: 'folder', kind: 'manuscript', title: 'Manuscrito', parentId: n.id, createdAt: now(), updatedAt: now() }; A.docs.push(m); A.open[n.id] = A.open[m.id] = true; }
      Store.commit(b); UI.sound('create'); select(n.id);
      if (type !== 'doc' && type !== 'web') setTimeout(() => side.querySelector(`.at-row[data-id="${n.id}"]`) && rename(n));
    };
    const rename = n => {
      const row = side.querySelector(`.at-row[data-id="${n.id}"] .at-name`); if (!row) return;
      const inp = h('input.at-rename', { value: n.title });
      let fin = false;
      const done = ok => { if (fin) return; fin = true; if (ok && inp.value.trim()) { n.title = inp.value.trim(); n.updatedAt = now(); Store.commit(b); } rerender(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      inp.addEventListener('blur', () => done(true));
      row.replaceWith(inp); inp.focus(); inp.select();
    };
    const trash = async n => { if (!(await discardDialog(n.title))) return; if (s.split === n.id) s.split = null; n.trashed = true; n.trashedAt = now(); Store.commit(b); UI.sound('delete'); if (s.sel === n.id || ancestors(A, A.docs.find(x => x.id === s.sel) || {}).some(x => x.id === n.id)) s.sel = 'home'; rerender(); };
    const purge = async n => {
      if (!(await UI.confirm(`Se eliminará “${n.title}” para siempre${isContainer(n) ? ' junto con todo su contenido' : ''}. Las palabras ya registradas en tu racha se conservan.`, { title: '¿Eliminar definitivamente?' }))) return;
      const del = id => { for (const k of A.docs.filter(x => x.parentId === id)) del(k.id); A.docs = A.docs.filter(x => x.id !== id); };
      del(n.id); Store.commit(b); UI.sound('delete'); if (s.sel === n.id) s.sel = 'home'; rerender();
    };
    /** Duplica un nodo y, si es carpeta o libro, todo su contenido. */
    const duplicate = n => {
      const copy = (x, parentId, top) => {
        const c = { ...JSON.parse(JSON.stringify(x)), id: U.uid(), parentId, title: top ? (x.title || 'Sin título') + ' (copia)' : x.title, createdAt: now(), updatedAt: now() };
        A.docs.splice(A.docs.indexOf(top ? n : x) + 1, 0, c);
        for (const k of kids(A, x.id)) copy(k, c.id, false);
        return c;
      };
      const c = copy(n, n.parentId || null, true); Store.commit(b); UI.sound('create'); select(c.id);
    };
    const NODE_ICONS = ['file-text', 'scroll', 'feather', 'notebook-pen', 'book', 'book-open', 'bookmark', 'folder', 'star', 'heart', 'flag', 'map', 'compass', 'sword', 'shield', 'crown', 'flame', 'moon', 'sun', 'leaf', 'gem', 'key', 'skull', 'castle', 'ghost', 'music', 'image', 'lightbulb', 'puzzle', 'globe'];
    const containersFor = n => A.docs.filter(x => isContainer(x) && !inTrash(A, x) && x.id !== n.id && !ancestors(A, x).some(p => p.id === n.id));
    const pathOf = x => [...ancestors(A, x).reverse(), x].map(p => p.title || 'Sin título').join(' / ');
    const exportNode = (n, kind) => compile(b, kind, n.type === 'doc' ? [n] : (() => { const out = []; const walk = id => { for (const k of kids(A, id)) { if (k.type === 'doc') out.push(k); else if (isContainer(k)) walk(k.id); } }; walk(n.id); return out; })(), n.title);
    /** Círculo de color del estado: al hacer clic se elige su color con el selector del moodboard. */
    const statusLead = k => {
      if (k === 'none') return null;
      const dot = statusDot(A, k);
      dot.classList.add('pick');
      dot.title = 'Cambiar el color de este estado';
      dot.addEventListener('click', e => {
        e.stopPropagation();
        const rect = dot.closest('.at-rm-item')?.getBoundingClientRect() || dot.getBoundingClientRect();
        UI.closePopover();
        Views.moodboard.colorPicker(statusColor(A, k) || '#A0472F', c => {
          A.statusColors ||= {}; A.statusColors[k] = c; Store.commit(b); renderSide();
        }, null, { getBoundingClientRect: () => rect });
      });
      return dot;
    };
    const rowMenu = (n, anchor, onClose) => richMenu(anchor, inTrash(A, n) ? [
      { label: 'Restaurar', icon: 'undo-2', onclick: () => { n.trashed = false; let p = A.docs.find(x => x.id === n.parentId); if (p && inTrash(A, p)) n.parentId = null; Store.commit(b); rerender(); } },
      { label: 'Eliminar definitivamente', icon: 'trash-2', danger: true, onclick: () => purge(n) }
    ] : [
      { label: 'Agregar', icon: 'plus', sub: () => { const pid = isContainer(n) ? n.id : n.parentId || null; return [
        { label: 'Nuevo documento', icon: 'file-text', onclick: () => create('doc', pid) },
        { label: 'Nueva carpeta', icon: 'folder', onclick: () => create('folder', pid) },
        { label: 'Nueva página web', icon: 'globe', onclick: () => create('web', pid) },
        { label: 'Importar archivo', icon: 'upload', onclick: () => create('import', pid) }]; } },
      { label: 'Duplicar', icon: 'copy', onclick: () => duplicate(n) },
      { label: 'Trasladar a la Papelera', icon: 'trash-2', danger: true, onclick: () => trash(n) },
      '-',
      { label: 'Renombrar', icon: 'pencil', onclick: () => rename(n) },
      n.type === 'doc' && { label: 'Estado', icon: 'tag', sub: () => Object.entries(STATUS).map(([k, v]) => ({ label: v, check: (n.status || 'none') === k, lead: statusLead(k), onclick: () => { n.status = k; Store.commit(b); renderSide(); updStatus(); } })) },
      { label: 'Cambiar icono', icon: 'image', sub: () => [{ label: 'Predeterminado', icon: 'rotate-ccw', onclick: () => { delete n.icon; Store.commit(b); rerender(); } }, '-', ...NODE_ICONS.map(ic => ({ label: ic.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), icon: ic, sel: n.icon === ic, onclick: () => { n.icon = ic; Store.commit(b); rerender(); } }))] },
      '-',
      { label: 'Trasladar a', icon: 'folder-input', sub: () => { const opts = containersFor(n); return opts.length ? opts.map(x => ({ label: pathOf(x), icon: nodeIcon(x), sel: x.id === n.parentId, onclick: () => { if (x.id === n.parentId) return; n.parentId = x.id; A.docs.splice(A.docs.indexOf(n), 1); A.docs.push(n); A.open[x.id] = true; n.updatedAt = now(); Store.commit(b); UI.sound('drop'); rerender(); } })) : [{ label: 'No hay otras carpetas' }]; } },
      n.type !== 'web' && { label: 'Exportar', icon: 'download', sub: [
        { label: 'PDF', icon: 'file-text', onclick: () => exportNode(n, 'pdf') },
        { label: 'Word (.doc)', icon: 'file-type', onclick: () => exportNode(n, 'word') },
        { label: 'Texto (.txt)', icon: 'file', onclick: () => exportNode(n, 'txt') }] },
      '-',
      { label: 'Abrir', icon: 'eye', onclick: () => select(n.id) },
      (n.type === 'doc' || n.type === 'web') && { label: 'Abrir en vista dividida', icon: 'columns-2', onclick: () => {
        const cur = A.docs.find(x => x.id === s.sel);
        if (!cur || !(cur.type === 'doc' || cur.type === 'web') || cur.id === n.id) { const other = A.docs.find(x => x.type === 'doc' && !inTrash(A, x) && x.id !== n.id); if (!other) return select(n.id); s.sel = other.id; }
        s.split = n.id; rerender();
      } }
    ], onClose);

    /* Arrastrar en el explorador: sobre una carpeta la mete dentro; sobre un documento la coloca antes */
    let dragId = null;
    const drop = (target, e) => {
      e.preventDefault();
      const n = A.docs.find(x => x.id === dragId); dragId = null;
      if (!n || n.id === target.id || ancestors(A, target).some(x => x.id === n.id)) return;
      const into = isContainer(target) && !e.altKey && e.offsetY > 8;
      A.docs.splice(A.docs.indexOf(n), 1);
      if (into) { n.parentId = target.id; A.open[target.id] = true; A.docs.push(n); }
      else { n.parentId = target.parentId || null; A.docs.splice(A.docs.indexOf(target), 0, n); }
      Store.commit(b); UI.sound('drop'); renderSide();
    };

    function renderSide() {
      side.innerHTML = '';
      const nq = U.normalize(s.q);
      const match = n => (!nq || U.normalize(n.title + ' ' + (n.type === 'doc' ? U.stripHtml(n.content || '') : '')).includes(nq)) && (!s.filter || (n.type === 'doc' && (n.status || 'none') === s.filter));
      const hasMatch = n => match(n) || (isContainer(n) && kids(A, n.id).some(hasMatch));
      const filtering = !!(nq || s.filter);
      const row = (n, depth) => {
        const cont = isContainer(n);
        const open = filtering || A.open[n.id];
        const el = h('div.at-row' + (s.sel === n.id ? '.on' : ''), { 'data-id': n.id, style: { paddingLeft: (10 + depth * 22) + 'px' }, draggable: 'true',
          onclick: () => select(n.id), oncontextmenu: e => { e.preventDefault(); const a = pointAnchor(e); rowMenu(n, a, () => a.remove()); } },
          cont ? h('span.at-chev' + (open ? '.open' : ''), { onclick: e => { e.stopPropagation(); A.open[n.id] = !A.open[n.id]; Store.commit(b); renderSide(); } }, icon('chevron-down')) : h('span.at-chev.none'),
          h('span.at-ic', icon(nodeIcon(n))), h('span.at-name', n.title || 'Sin título'),
          n.type === 'doc' && statusDot(A, n.status),
          h('button.at-more', { title: 'Opciones', onclick: e => { e.stopPropagation(); rowMenu(n, e.currentTarget); } }, icon('ellipsis')));
        el.addEventListener('dragstart', e => { dragId = n.id; e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
        el.addEventListener('dragend', () => el.classList.remove('dragging'));
        el.addEventListener('dragover', e => { if (dragId) { e.preventDefault(); el.classList.add('drop'); } });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        el.addEventListener('drop', e => { el.classList.remove('drop'); drop(n, e); });
        const out = [el];
        if (cont && open) {
          const ks = kids(A, n.id).filter(hasMatch);
          if (ks.length) for (const k of ks) out.push(...row(k, depth + 1));
          else if (!filtering) out.push(h('div.at-empty', { style: { paddingLeft: (34 + (depth + 1) * 22) + 'px' } }, 'Esta carpeta está vacía.'));
        }
        return out;
      };
      const fixed = (id, ic, label) => h('div.at-row.fixed' + (s.sel === id ? '.on' : ''), { onclick: () => select(id) }, h('span.at-chev.none'), h('span.at-ic', icon(ic)), h('span.at-name', label));
      const trashed = A.docs.filter(x => x.trashed);
      const plus = h('button.at-sq.plus', { title: 'Nuevo documento', onclick: () => create('doc') }, icon('plus'));
      const more = h('button.at-sq.drop', { title: 'Más opciones' }, icon('chevron-down'));
      more.onclick = () => { more.classList.add('on'); const p = UI.menu(more, [
        { label: 'Nuevo documento', icon: 'file-text', onclick: () => create('doc') },
        { label: 'Nueva carpeta', icon: 'folder', onclick: () => create('folder') },
        { label: 'Nuevo libro', icon: 'book', onclick: () => create('book') },
        { label: 'Nueva página web', icon: 'globe', onclick: () => create('web') },
        { label: 'Importar archivo', icon: 'upload', onclick: () => create('import') }
      ], { plain: true, align: 'right', onClose: () => more.classList.remove('on') }); p.el.classList.add('at-newmenu'); };
      const filterBtn = h('button.at-sq' + (s.filter ? '.on' : ''), { title: 'Filtrar por estado' }, icon('filter'));
      filterBtn.onclick = () => UI.menu(filterBtn, [{ label: 'Todos', sel: !s.filter, onclick: () => { s.filter = ''; renderSide(); } }, '-', ...Object.entries(STATUS).map(([k, v]) => ({ label: v, sel: s.filter === k, onclick: () => { s.filter = k; renderSide(); } }))], { plain: true, title: 'Estado' });
      const search = h('input', { placeholder: 'Buscar…', value: s.q, oninput: U.debounce(e => { s.q = e.target.value; renderSide(); setTimeout(() => { const i = side.querySelector('.at-search input'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }); }, 200) });
      const total = manuscriptDocs(A).reduce((a, d) => a + (d.words || 0), 0);
      const mt = A.manuscriptTarget || 0;
      side.append(h('div.at-side-in',
        h('div.at-side-head', h('h2', 'Atelier'), h('button.at-ghost', { title: 'Ocultar el explorador', onclick: () => setSide(false) }, icon('panel-left')), h('div.at-split', plus, more)),
        h('div.at-side-search', h('label.at-search', icon('search'), search), filterBtn),
        h('div.at-tree',
          fixed('home', 'house', 'Inicio'), fixed('lexicon', 'book-marked', 'Léxico'),
          kids(A, null).filter(hasMatch).flatMap(n => row(n, 0)),
          h('div.at-row.fixed.trash' + (s.trashOpen ? '.open' : ''), { onclick: () => { s.trashOpen = !s.trashOpen; renderSide(); } },
            h('span.at-chev' + (s.trashOpen ? '.open' : ''), icon('chevron-down')), h('span.at-ic', icon('trash-2')), h('span.at-name', 'Papelera'), trashed.length ? h('span.at-w', String(trashed.length)) : null),
          s.trashOpen && (trashed.length ? [...trashed.map(n => h('div.at-row.trashed', { 'data-id': n.id, style: { paddingLeft: '54px' }, onclick: () => select(n.id), oncontextmenu: e => { e.preventDefault(); rowMenu(n, e.currentTarget); } }, h('span.at-ic', icon(nodeIcon(n))), h('span.at-name', n.title || 'Sin título'), h('button.at-more', { onclick: e => { e.stopPropagation(); rowMenu(n, e.currentTarget); } }, icon('ellipsis')))),
            h('button.link-btn.at-empty-trash', { onclick: async () => { if (!(await UI.confirm('Se eliminará para siempre todo lo que hay en la papelera.', { title: '¿Vaciar la papelera?' }))) return; const ids = new Set(); const mark = id => { ids.add(id); A.docs.filter(x => x.parentId === id).forEach(x => mark(x.id)); }; trashed.forEach(n => mark(n.id)); A.docs = A.docs.filter(x => !ids.has(x.id)); Store.commit(b); UI.sound('delete'); if (ids.has(s.sel)) s.sel = 'home'; rerender(); } }, icon('trash-2'), 'Vaciar papelera')]
            : h('div.at-empty', { style: { paddingLeft: '56px' } }, 'Esta carpeta está vacía.'))),
        h('div.at-side-foot', h('div.row.between', h('span.at-cap.sm', 'Manuscrito'), h('span.at-mono', mt ? `${U.fmtNum(total)} / ${U.fmtNum(mt)}` : `${U.fmtNum(total)} palabras`)), mt ? h('div.progress.sm', h('i', { style: { width: Math.min(100, total / mt * 100) + '%' } })) : null)));
      U.refreshIcons(side);
    }

    const status = h('span.at-status');
    const prog = h('div.at-head-prog', { title: 'Meta diaria' }, h('i'));
    function renderHead(n) {
      head.innerHTML = '';
      const compileBtn = h('button.at-btn', { title: 'Compilar el manuscrito' }, icon('file-down'), 'Compilar');
      compileBtn.onclick = () => UI.menu(compileBtn, [
        { label: 'PDF', icon: 'file-text', onclick: () => compile(b, 'pdf') },
        { label: 'Word (.doc)', icon: 'file-type', onclick: () => compile(b, 'word') },
        { label: 'Texto (.txt)', icon: 'file', onclick: () => compile(b, 'txt') }
      ], { plain: true, align: 'right', title: 'Compilar manuscrito' });
      let sub, title;
      if (s.sel === 'home') { sub = 'Tu atelier de un vistazo'; title = h('h1', 'Inicio'); }
      else if (s.sel === 'lexicon') { sub = 'El diccionario de tu mundo'; title = h('h1', 'Léxico'); }
      else if (n) {
        sub = n.type === 'doc' ? status : n.type === 'web' ? 'Página web de referencia' : (n.type === 'book' ? 'Libro' : 'Carpeta') + ` · ${kfmt(wordsOf(A, n))} palabras`;
        title = h('input.at-title', { value: n.title || '', placeholder: 'Sin título', oninput: e => { n.title = e.target.value; n.updatedAt = now(); Store.commit(b); const r = side.querySelector(`.at-row[data-id="${n.id}"] .at-name`); if (r) r.textContent = n.title || 'Sin título'; } });
        if (inTrash(A, n)) sub = 'En la papelera';
      }
      const extra = [];
      if (n?.type === 'doc' || n?.type === 'web') {
        const isDoc = n.type === 'doc';
        // Preferencias del editor (diseño: pestañas Página y Ayudas)
        const setBtn = isDoc && h('button.at-sq.lg', { title: 'Preferencias del editor' }, icon('sliders-horizontal'));
        if (setBtn) setBtn.onclick = () => {
          s.prefTab ||= 'page';
          const box = h('div.ep');
          const THEMES = [['white', 'Blanco'], ['paper', 'Papel'], ['parchment', 'Pergamino'], ['cream', 'Crema'], ['blue', 'Azul'], ['black', 'Negro']];
          const LANGS = [['auto', 'Automático (sistema)'], ['es', 'Español'], ['en-US', 'Inglés'], ['pt-BR', 'Portugués'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano']];
          const sw = (on, fn) => h('button.lx-switch' + (on ? '.on' : ''), { onclick: e => { const v = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', v); fn(v); } }, h('i'));
          const tip = t => h('span.ep-info', { 'data-tip': t }, icon('info'));
          const set = (k, v) => { setBookPref(b, k, v); draw(); };
          const draw = () => {
            const P = prefsOf(b);
            box.innerHTML = '';
            let bodyEl;
            if (s.prefTab === 'page') {
              const paged = P.view === 'pages';
              const colV = h('span.ep-val', paged ? 'Carta · 816 px' : P.col + ' px');
              const rng = UI.range({ min: 480, max: 1600, step: 10, value: Math.min(P.col, 1600), oninput: v => { colV.textContent = v + ' px'; setBookPref(b, 'col', v); } });
              if (paged) rng.disabled = true;
              bodyEl = [
                h('div.ep-card',
                  h('div.ep-row.col', h('span.ep-l', 'Vista de página'), UI.seg([{ value: 'infinite', label: 'Hoja infinita' }, { value: 'pages', label: 'Páginas' }], P.view, v => set('view', v), 'at-plan-seg'),
                    h('span.ep-desc', paged ? 'Hojas tamaño carta, como en Word: cuando se llena una, se añade otra debajo automáticamente.' : 'Un solo lienzo continuo que crece sin límites mientras escribes; ajusta su anchura a tu gusto.')),
                  h('div.ep-row.col' + (paged ? '.off' : ''), h('div.ep-rh', h('span.ep-l', 'Anchura de columna'), colV), rng),
                  h('div.ep-row.col', h('span.ep-l', 'Espacio entre párrafos'), UI.seg([{ value: 'none', label: 'Ninguno' }, { value: 'small', label: 'Pequeño' }, { value: 'normal', label: 'Normal' }], P.para, v => set('para', v), 'at-plan-seg'))),
                h('div.ep-rh.out', h('span.ep-h', 'Tema de hoja'), h('span.ep-val', THEMES.find(t => t[0] === P.theme)?.[1] || 'Blanco')),
                h('div.ep-themes', THEMES.map(([k, l]) => h('button.ep-theme.t-' + k + (P.theme === k ? '.on' : ''), { title: l, onclick: () => set('theme', k) }, 'Aa')))];
            } else {
              // Desplegable propio (el nativo cerraba el panel al elegir una opción)
              const langList = h('div.ep-dd-list.hidden', LANGS.map(([v, l]) => h('button.ep-dd-opt' + (P.lang === v ? '.on' : ''), { onclick: () => set('lang', v) }, h('span.grow', l), P.lang === v && icon('check'))));
              const lang = h('div.ep-dd',
                h('button.ep-select.ep-dd-btn', { onclick: () => { langList.classList.toggle('hidden'); langList.scrollIntoView({ block: 'nearest' }); } }, h('span.grow', LANGS.find(x => x[0] === P.lang)?.[1] || 'Automático (sistema)'), icon('chevron-down')),
                langList);
              bodyEl = [h('div.ep-card',
                h('div.ep-row', h('span.ep-l', 'Formato automático', tip('Mientras escribes convierte -- en raya (—), ... en puntos suspensivos (…) y las comillas rectas en tipográficas (“ ” y « »).')), sw(P.autoformat, v => setBookPref(b, 'autoformat', v))),
                h('div.ep-row', h('span.ep-l', 'Detectar nombres sin @', tip('Al terminar de escribir el nombre completo de un personaje, evento o entrada de la wiki, lo convierte en mención aunque no hayas usado @.')), sw(P.detect, v => setBookPref(b, 'detect', v))),
                h('div.ep-row', h('span.ep-l', 'Corrector ortográfico', tip('Subraya en rojo las palabras que no reconoce. Las palabras de tu Léxico nunca se marcan.')), sw(P.spell, v => setBookPref(b, 'spell', v))),
                h('div.ep-row.col', h('span.ep-l', 'Idioma', tip('Idioma del corrector ortográfico. "Automático" usa el idioma de tu sistema.')), lang))];
            }
            box.append(
              h('div.ep-head', h('div', h('h3', 'Preferencias del editor'), h('span', 'Personalizadas para este proyecto')), h('button.ep-x', { title: 'Cerrar', onclick: () => UI.closePopover() }, icon('x'))),
              h('div.ep-tabs', UI.seg([{ value: 'page', label: 'Página' }, { value: 'help', label: 'Ayudas' }], s.prefTab, v => { s.prefTab = v; draw(); }, 'at-plan-seg')),
              h('div.ep-body', bodyEl),
              h('div.ep-foot',
                h('button.ep-reset', { title: 'Vuelve a las preferencias predeterminadas en este proyecto', onclick: () => { delete b.atelier.editorPrefs; Store.commit(b); liveEditors.forEach(fn => fn()); draw(); UI.toast('Preferencias restablecidas'); } }, 'Restablecer'),
                h('button.ep-all', { onclick: () => { Store.data.settings.editor = prefsOf(b); for (const bk of Store.data.books) delete bk.atelier?.editorPrefs; Store.commit(); Store.commit(b); liveEditors.forEach(fn => fn()); UI.sound('success'); UI.toast('Preferencias aplicadas a todos los proyectos'); draw(); } }, 'Usar en todos los proyectos'),
                tip('Guarda estas preferencias como las predeterminadas y las aplica a todos tus proyectos, también a los nuevos.')));
            U.refreshIcons(box);
          };
          draw();
          UI.popover(setBtn, box, { align: 'right', width: 400 });
        };
        // Contexto
        const ctxBtn = isDoc && h('button.at-sq.lg' + (s.ctxOpen ? '.on' : ''), { title: 'Contexto', onclick: () => { contextDrawer(b, n, s, ctx); renderHead(n); } }, icon('panel-right'));
        // Vista dividida
        const splitBtn = h('button.at-sq.lg' + (s.split ? '.on' : ''), { title: 'Vista dividida', onclick: () => { if (s.split) s.split = null; else { s.split = 'empty'; s.splitFocus = 'right'; } rerender(); } }, icon('columns-2'));
        // Más opciones (siempre el último)
        const moreBtn = h('button.at-sq.lg', { title: 'Más opciones' }, icon('ellipsis'));
        moreBtn.onclick = () => UI.menu(moreBtn, [
          isDoc && { label: 'Modo enfoque', icon: 'maximize-2', onclick: () => focusMode(true) },
          isDoc && { label: 'Historial', icon: 'history', onclick: () => { s.panel = s.panel === 'history' ? null : 'history'; panelFn && panelFn(); } },
          { label: 'Renombrar', icon: 'pencil', onclick: () => head.querySelector('.at-title')?.select() },
          { label: 'Duplicar', icon: 'copy', onclick: () => { const c = { ...JSON.parse(JSON.stringify(n)), id: U.uid(), title: n.title + ' (copia)', createdAt: now(), updatedAt: now(), versions: [] }; A.docs.splice(A.docs.indexOf(n) + 1, 0, c); Store.commit(b); select(c.id); } },
          { label: 'Mover a la papelera', icon: 'trash', onclick: () => trash(n) }
        ].filter(Boolean), { plain: true, align: 'right' });
        extra.push(setBtn, ctxBtn, splitBtn, moreBtn);
      }
      head.append(h('div.at-head-l', h('div.at-sub', sub), title), h('div.at-head-r', compileBtn, extra));
      U.refreshIcons(head);
    }
    const updStatus = () => {
      const n = A.docs.find(x => x.id === s.sel); if (!n || n.type !== 'doc') return;
      const t = b.atelier.log[U.dayKey()] || 0;
      status.textContent = `${U.fmtNum(n.words || 0)} palabras${n.goal ? ' de ' + U.fmtNum(n.goal) : ''} · ${STATUS[n.status || 'none']} · Hoy +${U.fmtNum(t)}`;
      const goal = dailyTarget(A);
      prog.classList.toggle('hidden', !goal);
      if (goal) { prog.firstChild.style.width = Math.min(100, t / goal * 100) + '%'; prog.title = `Meta diaria: ${U.fmtNum(t)} de ${U.fmtNum(goal)} palabras`; prog.classList.toggle('done', t >= goal); }
    };
    const ctx = {
      status: txt => { updStatus(); status.textContent += txt === 'Guardado' ? '' : ' · ' + txt; },
      renderSide: () => { renderSide(); updStatus(); },
      setPanel: fn => { panelFn = fn; },
      onPanel: () => renderHead(A.docs.find(x => x.id === s.sel)),
      select, create, refresh: () => rerender(),
      openLex: id => { s.lexSel = id; select('lexicon'); }
    };

    function rerender() {
      cleanup && cleanup(); cleanup = null; panelFn = null;
      renderSide();
      main.innerHTML = '';
      let n = A.docs.find(x => x.id === s.sel);
      if (!n && !['home', 'lexicon'].includes(s.sel)) s.sel = 'home';
      if (n?.type !== 'doc') document.body.classList.remove('focus-mode');
      renderHead(n);
      if (s.sel === 'home') home(main, b, s, rerender);
      else if (s.sel === 'lexicon') lexicon(main, b, s, rerender);
      else if ((n.type === 'doc' || n.type === 'web') && s.split && s.split !== n.id && (s.split === 'empty' || A.docs.some(x => x.id === s.split && !inTrash(A, x)))) {
        // Vista dividida: dos paneles lado a lado; el panel elegido (barra de color) recibe lo que se abre en el explorador
        const other = s.split === 'empty' ? null : A.docs.find(x => x.id === s.split);
        if (!other) s.splitFocus = 'right';
        s.splitFocus ||= 'left';
        const left = h('div.at-pane'), right = h('div.at-pane');
        const tools = h('div.at-split-tools');
        const setFocus = f => { s.splitFocus = f; left.classList.toggle('active', f === 'left'); right.classList.toggle('active', f === 'right'); tools.querySelectorAll(':scope > .at-toolbar').forEach(t => t.classList.toggle('hidden', t.dataset.side !== f)); if (!tools.querySelector(':scope > .at-toolbar:not(.hidden)')) tools.querySelector(':scope > .at-toolbar')?.classList.remove('hidden'); };
        left.addEventListener('mousedown', () => setFocus('left'), true);
        right.addEventListener('mousedown', () => setFocus('right'), true);
        const paneHead = (node, onClose) => h('div.at-pane-head', h('span.at-pane-bar'), h('span.at-ic', icon(node ? nodeIcon(node) : 'columns-2')),
          h('b', node ? (node.title || 'Sin título') : 'Panel vacío'), node?.type === 'doc' && h('span.at-pane-w', kfmt(node.words || 0)), h('span.grow'),
          h('button.at-pane-x', { title: 'Cerrar este panel', onclick: e => { e.stopPropagation(); onClose(); } }, icon('x')));
        const ctx2 = { ...ctx, setPanel: () => {} };
        left.appendChild(paneHead(n, () => { if (other) { s.sel = other.id; s.split = null; } else s.split = null; s.splitFocus = null; rerender(); }));
        const c1 = n.type === 'web' ? webView(left, b, n, s, ctx) : editor(left, b, n, s, ctx);
        right.appendChild(paneHead(other, () => { s.split = null; s.splitFocus = null; rerender(); }));
        let c2 = null;
        if (other) c2 = other.type === 'web' ? webView(right, b, other, s, ctx2) : editor(right, b, other, s, ctx2);
        else {
          const recent = A.docs.filter(x => (x.type === 'doc' || x.type === 'web') && x.id !== n.id && !inTrash(A, x)).sort((p, q) => String(q.updatedAt || '').localeCompare(String(p.updatedAt || ''))).slice(0, 6);
          right.appendChild(h('div.at-pane-empty',
            h('span.at-pane-eic', icon('columns-2')), h('h3', 'Abre algo aquí'), h('p', 'Elígelo en el explorador o arrástralo hasta aquí: un documento del Atelier o un archivo de tu equipo (.docx, .txt, .md, .html).'),
            h('button.btn.sm.at-pane-imp', { onclick: () => importFile(b, n.parentId || null, d => { s.split = d.id; s.splitFocus = 'right'; rerender(); }) }, icon('upload'), 'Abrir un archivo'),
            h('div.at-pane-recent', h('div.at-cap.sm', 'Recientes'), !recent.length && h('p.at-pane-none', 'Aún no hay otros documentos.'), recent.map(x => {
              const par = A.docs.find(p => p.id === x.parentId);
              return h('button.at-pane-ri', { onclick: () => { s.split = x.id; s.splitFocus = 'right'; rerender(); } }, h('span.at-ic', icon(nodeIcon(x))), h('div', h('b', x.title || 'Sin título'), par && x.type === 'doc' && h('span', par.title)));
            }))));
        }
        // Arrastrar un elemento del explorador a un panel lo abre ahí
        for (const [pane, side2] of [[left, 'left'], [right, 'right']]) {
          const external = e => !dragId && [...(e.dataTransfer?.types || [])].includes('Files');
          pane.addEventListener('dragover', e => { if (dragId || external(e)) { e.preventDefault(); pane.classList.add('drop'); } });
          pane.addEventListener('dragleave', e => { if (!pane.contains(e.relatedTarget)) pane.classList.remove('drop'); });
          pane.addEventListener('drop', e => {
            pane.classList.remove('drop');
            // Archivo del equipo: se importa como documento y se abre en este panel
            if (external(e)) {
              e.preventDefault(); e.stopPropagation();
              const f = e.dataTransfer.files[0]; if (!f) return;
              importFile(b, n.parentId || null, d => {
                if (side2 === 'right') s.split = d.id; else s.sel = d.id;
                s.splitFocus = side2; rerender();
              }, f);
              return;
            }
            const x = A.docs.find(y => y.id === dragId); if (!x || (x.type !== 'doc' && x.type !== 'web')) return;
            e.preventDefault(); e.stopPropagation(); dragId = null;
            if (side2 === 'right') { if (x.id !== n.id) s.split = x.id; } else if (x.id !== s.split) s.sel = x.id;
            s.splitFocus = side2; rerender();
          });
        }
        // Una sola barra de herramientas arriba: la del panel activo
        for (const [pane, side2] of [[left, 'left'], [right, 'right']]) { const tb = pane.querySelector('.at-toolbar'); if (tb) { tb.dataset.side = side2; tools.appendChild(tb); } }
        setFocus(s.splitFocus);
        main.appendChild(h('div.at-split-wrap', tools.children.length ? tools : null, h('div.at-split-view', left, right)));
        cleanup = () => { c1 && c1(); c2 && c2(); };
        if (n.type === 'doc') updStatus();
      }
      else if (n.type === 'doc') { cleanup = editor(main, b, n, s, ctx); updStatus(); }
      else if (n.type === 'web') cleanup = webView(main, b, n, s, ctx);
      else folderView(main, b, n, s, ctx);
      U.refreshIcons(main);
    }

    s.go = select;
    view.classList.add('flush');
    const toggle = h('button.at-side-toggle', { title: 'Mostrar u ocultar el explorador', onclick: () => { setSide(!s.sideOpen); } }, icon('chevron-left'));
    shell.append(side, toggle, h('div.at-body', head, main));
    view.appendChild(h('div.at-page-wrap',
      UI.pageHead({ back: { name: 'book', bookId: b.id }, actions: [], help: 'atelier' }),
      shell));
    rerender();
    return () => { cleanup && cleanup(); document.body.classList.remove('focus-mode'); };
  }

  return { render, textMention, richMention, mentionsFromText, mentionPreview, openFiche, mentionItems, lexItems, dailyTarget, goalMode, crumbs: r => [{ label: Store.book(r.bookId)?.title, route: { name: 'book', bookId: r.bookId } }, { label: 'Atelier' }] };
})();
