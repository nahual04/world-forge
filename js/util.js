/* Utilidades compartidas */
'use strict';
// Element.append acepta arrays anidados y omite null/false (como el creador h()).
(() => {
  const nativeAppend = Element.prototype.append;
  Element.prototype.append = function (...kids) {
    nativeAppend.apply(this, kids.flat(Infinity).filter(k => k != null && k !== false));
  };
})();

window.U = (() => {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /**
   * h('div.card#id', {onclick, style, ...}, ...children)
   * Crea elementos DOM. Atributos que empiezan por "on" se registran como listeners.
   */
  function h(sel, attrs, ...kids) {
    if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
      if (attrs != null) kids.unshift(attrs);
      attrs = {};
    }
    const m = sel.match(/^([a-z0-9-]*)((?:[.#][^.#]+)*)$/i);
    const tag = (m && m[1]) || 'div';
    const node = document.createElement(tag);
    if (m && m[2]) {
      for (const part of m[2].match(/[.#][^.#]+/g)) {
        if (part[0] === '.') node.classList.add(part.slice(1));
        else node.id = part.slice(1);
      }
    }
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach(c => node.classList.add(c));
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sv == null) continue;
          if (sk.startsWith('--')) node.style.setProperty(sk, sv); else node.style[sk] = sv;
        }
      }
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'value') node.value = v;
      else if (k === 'checked') node.checked = !!v;
      else if (k === 'ref' && typeof v === 'function') v(node);
      else node.setAttribute(k, v === true ? '' : v);
    }
    append(node, kids);
    return node;
  }
  function append(node, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      node.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return node;
  }

  const icon = (name, cls) => h('i', { 'data-lucide': name, class: cls || '' });
  // Iconos propios (mismo formato que Lucide)
  const ICONS = window.lucide?.icons ? { ...lucide.icons, HeightRuler: [['path', { d: 'M3 3h5v13h13v5H3Z' }], ['path', { d: 'M8 7H6' }], ['path', { d: 'M8 11H6' }], ['path', { d: 'M12 16v2' }], ['path', { d: 'M16 16v2' }]] } : undefined;
  const refreshIcons = root => { try { lucide.createIcons({ icons: ICONS, root: root || document.body, attrs: {} }); } catch (e) { /* noop */ } };

  const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const countWords = text => {
    const t = String(text || '').replace(/<[^>]+>/g, ' ').trim();
    if (!t) return 0;
    return (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  };

  const stripHtml = html => {
    const d = document.createElement('div');
    d.innerHTML = sanitize(html || '');
    return d.textContent || '';
  };

  /** Limpia HTML del editor enriquecido (sin scripts, sin manejadores, sin urls peligrosas). */
  function sanitize(html) {
    const allowed = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'DIV', 'SPAN', 'IMG', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'FONT', 'MARK', 'SUB', 'SUP']);
    const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
    const walk = node => {
      for (const child of [...node.childNodes]) {
        if (child.nodeType === 1) {
          if (!allowed.has(child.tagName)) {
            if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META'].includes(child.tagName)) child.remove();
            else { walk(child); child.replaceWith(...child.childNodes); }
            continue;
          }
          for (const attr of [...child.attributes]) {
            const n = attr.name.toLowerCase();
            const v = attr.value.trim().toLowerCase();
            const okAttr = ['href', 'src', 'data-link', 'data-type', 'data-id', 'colspan', 'rowspan', 'alt', 'color', 'style', 'size', 'align'].includes(n);
            if (!okAttr || n.startsWith('on')) child.removeAttribute(attr.name);
            else if ((n === 'href' || n === 'src') && !(v.startsWith('media:') || v.startsWith('media/') || v.startsWith('data:image/') || v.startsWith('https:') || v.startsWith('#'))) child.removeAttribute(attr.name);
            else if (n === 'style' && /url\(|expression/i.test(v)) child.removeAttribute(attr.name);
          }
          walk(child);
        } else if (child.nodeType === 8) child.remove();
      }
    };
    walk(doc.body);
    return doc.body.innerHTML;
  }

  /* ----- Fechas reales ----- */
  const pad = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const fmtDateTime = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  };
  const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const relTime = ms => {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'hace un momento';
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} d`;
  };
  const toLocalInput = iso => {
    const d = iso ? new Date(iso) : new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  // Miles con coma (10,000), como en el diseño
  const fmtNum = n => Number(n || 0).toLocaleString('en-US');

  /* ----- Archivos ----- */
  function pickFiles({ accept = 'image/*', multiple = false } = {}) {
    return new Promise(resolve => {
      const inp = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
      inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); });
      document.body.appendChild(inp);
      inp.click();
    });
  }
  async function fileToMedia(file) {
    const buf = await file.arrayBuffer();
    const ext = (/\.([a-z0-9]{2,5})$/i.exec(file.name || '')?.[1] || (file.type || '').split('/')[1] || 'png').replace('jpeg', 'jpg');
    return window.native.saveMedia(buf, ext);
  }
  // Cargar imágenes: se abre directamente el selector de archivos
  async function pickImage() { const [f] = await pickFiles(); return f ? fileToMedia(f) : null; }
  async function pickImages() { const fs = await pickFiles({ multiple: true }); const out = []; for (const f of fs) if (f.type.startsWith('image/')) out.push(await fileToMedia(f)); return out; }
  const bg = src => src ? `url("${String(src).replace(/"/g, '%22')}")` : '';

  const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const normalize = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  return { uid, h, append, icon, refreshIcons, debounce, esc, countWords, stripHtml, sanitize, pad, dayKey, parseKey, addDays,
    fmtDateTime, fmtDate, relTime, toLocalInput, fmtNum, pickFiles, fileToMedia, pickImage, pickImages, bg, initials, clamp, normalize };
})();
