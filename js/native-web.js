/*
 * World Forge — capa "nativa" para la versión web (PWA para iPad).
 * Sustituye lo que en Windows hace Electron (preload.js + main.js) con APIs del navegador:
 *   - Biblioteca e historial de copias en IndexedDB.
 *   - Imágenes y archivos en Cache Storage, servidos por el service worker en «media/<nombre>».
 *   - Copias .tsbackup compatibles con la versión de Windows (las URLs media://local/ se traducen).
 *   - Exportar: hoja de compartir de iPadOS (Guardar en Archivos) o descarga; PDF con el diálogo de impresión.
 * Solo se carga en la versión web: en Windows ya existe window.native.
 */
(() => {
  if (window.native) return;
  const VERSION = '1.0.0';
  document.documentElement.classList.add('web');
  const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;

  /* ---------- IndexedDB ---------- */
  const dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('world-forge', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('history', { keyPath: 'file' }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  async function idb(store, mode, fn) {
    const d = await dbp;
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  try { navigator.storage?.persist?.(); } catch { /* no disponible */ }

  /* ---------- Medios (Cache Storage + service worker) ---------- */
  const MEDIA = 'wf-media';
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp',
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', md: 'text/markdown',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };
  const mime = name => MIME[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';
  const mediaUrl = name => new URL('media/' + name, document.baseURI).href;
  const nameOf = url => /(?:media:\/\/local\/|(?:^|\/)media\/)([A-Za-z0-9._-]+)$/.exec(String(url || '').split(/[?#]/)[0])?.[1] || null;
  async function putMedia(name, blob) {
    const c = await caches.open(MEDIA);
    await c.put(mediaUrl(name), new Response(blob, { headers: { 'Content-Type': blob.type || mime(name) } }));
  }
  async function getMedia(name) {
    if (!name) return null;
    const r = await (await caches.open(MEDIA)).match(mediaUrl(name));
    return r ? r.blob() : null;
  }
  const rand = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, '0')).join('');

  // Las copias de Windows guardan «media://local/x»; aquí se usa «media/x» (lo sirve el service worker)
  const toWeb = text => String(text).replace(/media:\/\/local\//g, 'media/');
  const toDesktop = (text, names) => String(text).replace(/media\/([A-Za-z0-9._-]+)/g, (m, n) => names.has(n) ? 'media://local/' + n : m);

  /* ---------- Historial de auto-guardado (últimas 20 copias) ---------- */
  const HISTORY_MAX = 20, HISTORY_INTERVAL = 3 * 60 * 1000;
  const historyList = async () => ((await idb('history', 'readonly', s => s.getAll())) || []).map(({ file, time, size }) => ({ file, time, size })).sort((a, b) => b.time - a.time);
  async function snapshot(text, force) {
    const list = await historyList();
    if (!force && list.length && Date.now() - list[0].time < HISTORY_INTERVAL) return;
    const file = `snap-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await idb('history', 'readwrite', s => s.put({ file, time: Date.now(), size: text.length, text }));
    for (const old of (await historyList()).slice(HISTORY_MAX)) await idb('history', 'readwrite', s => s.delete(old.file));
  }

  /* ---------- Copias .tsbackup (mismo formato que Windows) ---------- */
  const b64 = async blob => { const u8 = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (str, type) => { const bin = atob(str); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Blob([u8], { type }); };
  async function buildBundle(data) {
    const json = JSON.stringify(data);
    const media = {}, names = new Set();
    for (const [, n] of json.matchAll(/media\/([A-Za-z0-9._-]+)/g)) {
      if (names.has(n)) continue;
      const blob = await getMedia(n);
      if (blob) { names.add(n); media[n] = await b64(blob); }
    }
    return { format: 'telling-stories-backup', version: 1, exportedAt: new Date().toISOString(), data: JSON.parse(toDesktop(json, names)), media };
  }
  async function unpackBundle(bundle) {
    if (!bundle || typeof bundle !== 'object') throw new Error('Archivo no válido');
    if (bundle.format === 'telling-stories-backup') {
      const c = await caches.open(MEDIA);
      for (const [n, data] of Object.entries(bundle.media || {})) {
        if (!/^[A-Za-z0-9._-]+$/.test(n) || await c.match(mediaUrl(n))) continue;
        await putMedia(n, unb64(data, mime(n)));
      }
      return JSON.parse(toWeb(JSON.stringify(bundle.data)));
    }
    if (bundle.books) return JSON.parse(toWeb(JSON.stringify(bundle)));
    throw new Error('El archivo no es una copia de World Forge');
  }

  /* ---------- Guardar archivos: hoja de compartir (iPad) o descarga ---------- */
  async function deliver(blob, name) {
    const file = new File([blob], name, { type: blob.type || mime(name) });
    if (isTouch && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e?.name === 'AbortError') return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return true;
  }
  const fromDataUrl = async dataUrl => (await fetch(dataUrl)).blob();
  function pickFile(accept) {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept;
      inp.onchange = () => resolve(inp.files[0] || null);
      inp.oncancel = () => resolve(null);
      inp.click();
    });
  }

  /* ---------- PDF: diálogo de impresión (en iPad: Compartir → Guardar en Archivos) ---------- */
  function printHtml(html) {
    return new Promise(resolve => {
      const fr = document.createElement('iframe');
      Object.assign(fr.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', visibility: 'hidden' });
      fr.srcdoc = html;
      fr.onload = () => setTimeout(() => {
        try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch { /* sin impresión */ }
        setTimeout(() => fr.remove(), 60000);
        resolve(true);
      }, 400);
      document.body.appendChild(fr);
    });
  }

  /* ---------- Capturas (exportar moodboard o línea de tiempo como imagen) ---------- */
  let h2c = null;
  const loadH2C = () => h2c ||= new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = 'vendor/html2canvas.min.js';
    s.onload = () => resolve(window.html2canvas); s.onerror = reject; document.head.appendChild(s);
  });

  window.native = {
    web: true,
    loadData: async () => { const t = await idb('kv', 'readonly', s => s.get('data')); return t ? JSON.parse(toWeb(t)) : null; },
    saveData: async text => { await idb('kv', 'readwrite', s => s.put(text, 'data')); await snapshot(text, false); return true; },
    saveMedia: async (buffer, ext) => {
      const e = String(ext || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
      const name = `${Date.now().toString(36)}-${rand()}.${e}`;
      await putMedia(name, new Blob([buffer], { type: mime(name) }));
      return 'media/' + name;
    },
    readMedia: async url => { const b = await getMedia(nameOf(url)); return b ? b.arrayBuffer() : null; },
    history: {
      list: historyList,
      read: async f => { const r = await idb('history', 'readonly', s => s.get(f)); return r ? JSON.parse(r.text) : null; },
      snapshot: text => snapshot(text, true).then(() => true),
      remove: f => idb('history', 'readwrite', s => s.delete(f)).then(() => true)
    },
    backup: {
      exportFile: async (data, name) => {
        const fname = name || `World Forge-${new Date().toISOString().slice(0, 10)}.tsbackup`;
        const ok = await deliver(new Blob([JSON.stringify(await buildBundle(data))], { type: 'application/json' }), fname);
        return ok ? fname : null;
      },
      openFile: async () => {
        const f = await pickFile('.tsbackup,.json,application/json');
        return f ? unpackBundle(JSON.parse(await f.text())) : null;
      }
    },
    bundle: { build: buildBundle, unpack: unpackBundle },
    cloud: null,
    setTray: async () => true,
    setLogin: async () => true,
    openDataDir: async () => true,
    dataDir: async () => null,
    changeDataDir: async () => null,
    openExternal: async url => { if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener'); },
    focus: async () => window.focus(),
    version: async () => VERSION,
    spellAdd: async () => true,
    spellRemove: async () => true,
    spellLangs: async () => [],
    exportPdf: async (html, name) => { await printHtml(html); return { ok: true, filePath: name }; },
    captureRect: async r => {
      const html2canvas = await loadH2C();
      const cv = await html2canvas(document.body, { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: Math.min(2, devicePixelRatio || 1), useCORS: true, backgroundColor: null, logging: false });
      return cv.toDataURL('image/png');
    },
    saveToDownloads: async (dataUrl, name) => ({ ok: await deliver(await fromDataUrl(dataUrl), name), filePath: name }),
    showFile: async () => true,
    saveAs: async (dataUrl, name) => { const ok = await deliver(await fromDataUrl(dataUrl), name); return ok ? { ok, filePath: name } : { ok: false }; },
    // El service worker sirve «media/x»: se abre en una pestaña nueva sin esperar (Safari bloquea ventanas abiertas tarde)
    openMedia: async url => { const n = nameOf(url); if (n) window.open(mediaUrl(n), '_blank'); },
    onBeforeQuit: cb => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') cb(); });
      window.addEventListener('pagehide', () => cb());
    },
    quitReady: async () => true
  };

  /* ---------- Service worker (sin conexión + imágenes) ---------- */
  if ('serviceWorker' in navigator) {
    // Al publicar una versión nueva, el service worker nuevo toma el control: se guarda y se recarga una vez
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      if (!hadController || reloading) return;
      reloading = true;
      try { await window.Store?.saveNow?.(); } catch { /* sin datos aún */ }
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* ---------- Táctil ----------
   * La app usa eventos de ratón (arrastrar tarjetas, mover la pizarra, dibujar…) y «arrastrar y soltar» HTML5.
   * Este puente traduce los gestos:
   *   - Un dedo que se mueve: mousedown/mousemove/mouseup. Si la vista no inicia un arrastre, el gesto
   *     sigue siendo un desplazamiento normal.
   *   - Sobre un elemento arrastrable (draggable): dragstart/dragover/drop con una imagen que sigue al dedo.
   *   - Pellizcar: zoom donde la app ya hacía zoom con la rueda del ratón.
   *   - Mantener pulsado: clic derecho (menús contextuales).
   */
  if (isTouch) {
    const SKIP = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], .cp-hex2';
    const mouse = (type, t, target, extra = {}) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...extra });
      ev.__wfTouch = true;
      target.dispatchEvent(ev);
      return ev;
    };
    // ¿La vista empezó un arrastre? Se detecta porque añade escuchas de mousemove/mouseup durante el mousedown
    let watching = false, grabbed = false;
    const addEL = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (watching && (type === 'mousemove' || type === 'mouseup' || type === 'pointermove')) grabbed = true;
      return addEL.call(this, type, fn, opts);
    };
    let g = null; // gesto en curso
    let lp = null, swallowClick = false, suppressCompat = 0, compatPrevent = false;
    const clearLP = () => { if (lp) { clearTimeout(lp); lp = null; } };

    // Arrastrar y soltar HTML5 simulado
    const dnd = {
      start(src, t) {
        const dt = new DataTransfer();
        const fire = (type, el, pt) => {
          let ev;
          try { ev = new DragEvent(type, { bubbles: true, cancelable: true, clientX: pt.clientX, clientY: pt.clientY, dataTransfer: dt }); } catch { ev = new Event(type, { bubbles: true, cancelable: true }); }
          if (!ev.dataTransfer) Object.defineProperty(ev, 'dataTransfer', { value: dt });
          Object.defineProperty(ev, 'clientX', { value: pt.clientX }); Object.defineProperty(ev, 'clientY', { value: pt.clientY });
          el.dispatchEvent(ev);
          return ev;
        };
        const r = src.getBoundingClientRect();
        const ghost = src.cloneNode(true);
        Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', opacity: '.85', pointerEvents: 'none', zIndex: '99999', transform: 'rotate(1.5deg) scale(1.02)', boxShadow: '0 12px 30px rgba(0,0,0,.25)', transition: 'none' });
        const st = fire('dragstart', src, t);
        if (st.defaultPrevented) return null;
        document.body.appendChild(ghost);
        return { src, dt, fire, ghost, ox: t.clientX - r.left, oy: t.clientY - r.top, over: null, ok: false };
      },
      move(d, t) {
        d.ghost.style.left = (t.clientX - d.ox) + 'px'; d.ghost.style.top = (t.clientY - d.oy) + 'px';
        const el = document.elementFromPoint(t.clientX, t.clientY);
        if (!el) return;
        if (el !== d.over) { if (d.over) d.fire('dragleave', d.over, t); d.fire('dragenter', el, t); d.over = el; }
        d.ok = d.fire('dragover', el, t).defaultPrevented;
        d.fire('drag', d.src, t);
      },
      end(d, t) {
        d.ghost.remove();
        if (d.over && d.ok) d.fire('drop', d.over, t);
        else if (d.over) d.fire('dragleave', d.over, t);
        d.fire('dragend', d.src, t);
      }
    };

    document.addEventListener('touchstart', e => {
      clearLP();
      if (g?.watch && e.touches.length === 1) { const w = g.watch; w.removeEventListener('touchmove', onMove); w.removeEventListener('touchend', end); w.removeEventListener('touchcancel', end); }
      if (e.touches.length >= 2) {
        // Pellizcar: zoom con la rueda. Vale aunque los dos dedos lleguen a la vez o el primero ya estuviera
        // moviendo la pizarra (ese arrastre se termina antes de empezar el zoom)
        if (g?.mode === 'mouse' && g.last) mouse('mouseup', g.last, document.elementFromPoint(g.last.clientX, g.last.clientY) || g.target);
        else if (g?.mode === 'dnd') { try { g.d.ghost.remove(); g.d.fire('dragend', g.d.src, g.last || g.t); } catch { /* sin arrastre */ } }
        const [a, b] = e.touches;
        g = { mode: 'pinch', d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, target: g?.target || e.target };
        swallowClick = true; setTimeout(() => { swallowClick = false; }, 500);
        return;
      }
      if (e.touches.length !== 1) { g = null; return; }
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, target: e.target, t, mode: null, skip: !!e.target.closest?.(SKIP), watch: e.target };
      // Si la vista redibuja y quita del documento el elemento tocado (p. ej. la pizarra de Conexiones al arrastrar),
      // Safari sigue enviando los movimientos solo a ese elemento: se escuchan también ahí
      e.target.addEventListener('touchmove', onMove, { passive: false });
      e.target.addEventListener('touchend', end, { passive: true });
      e.target.addEventListener('touchcancel', end, { passive: true });
      if (g.skip) return;
      const target = e.target;
      lp = setTimeout(() => {
        lp = null;
        if (!g || g.mode) return;
        g.mode = 'menu'; swallowClick = true;
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY, button: 2 }));
        setTimeout(() => { swallowClick = false; }, 800);
      }, 550);
    }, { passive: true, capture: true });

    const onMove = e => {
      if (e.__wfSeen) return; e.__wfSeen = true;
      if (!g) return;
      if (g.mode === 'pinch') {
        if (e.touches.length < 2) return;
        e.preventDefault();
        const [a, b] = e.touches;
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
        const el = document.elementFromPoint(mx, my) || g.target;
        while (d / g.d0 > 1.1 || d / g.d0 < 1 / 1.1) {
          const zin = d > g.d0;
          el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: mx, clientY: my, deltaY: zin ? -100 : 100, ctrlKey: true }));
          g.d0 *= zin ? 1.1 : 1 / 1.1;
        }
        return;
      }
      if (g.skip || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (!g.mode) {
        if (Math.hypot(t.clientX - g.x, t.clientY - g.y) < 4) return;
        clearLP();
        // Primer movimiento: ¿arrastre de la app o desplazamiento?
        watching = true; grabbed = false;
        const down = mouse('mousedown', g.t, g.target);
        watching = false;
        const drag = g.target.closest?.('[draggable="true"]');
        if (drag) {
          const d = dnd.start(drag, g.t);
          if (d) { g.mode = 'dnd'; g.d = d; mouse('mouseup', g.t, g.target); }
        }
        if (!g.mode) g.mode = grabbed || down.defaultPrevented ? 'mouse' : 'native';
        if (g.mode === 'native') { mouse('mouseup', g.t, g.target); return; }
      }
      if (g.mode === 'native' || g.mode === 'menu') return;
      e.preventDefault();
      if (g.mode === 'dnd') dnd.move(g.d, t);
      else {
        if (!g.fwd && Math.hypot(t.clientX - g.x, t.clientY - g.y) < 10) return;
        g.fwd = true;
        mouse('mousemove', t, document.elementFromPoint(t.clientX, t.clientY) || g.target);
      }
      g.last = t;
    };
    document.addEventListener('touchmove', onMove, { passive: false, capture: true });

    // Doble toque = doble clic (Safari en iPad no siempre lo envía)
    let lastTap = null, dblUntil = 0;
    const tapped = (t, target) => {
      const now = Date.now();
      if (lastTap && now - lastTap.time < 380 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
        lastTap = null; dblUntil = now + 600;
        setTimeout(() => mouse('dblclick', t, document.elementFromPoint(t.clientX, t.clientY) || target, { detail: 2 }), 0);
      } else lastTap = { time: now, x: t.clientX, y: t.clientY };
    };
    document.addEventListener('dblclick', e => { if (!e.__wfTouch && Date.now() < dblUntil) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    const end = e => {
      if (e.__wfSeen) return; e.__wfSeen = true;
      if (g?.watch) { const w = g.watch; w.removeEventListener('touchmove', onMove); w.removeEventListener('touchend', end); w.removeEventListener('touchcancel', end); }
      clearLP();
      if (!g) return;
      const t = e.changedTouches[0];
      if (g.mode === 'dnd') { dnd.end(g.d, t); swallowClick = true; setTimeout(() => { swallowClick = false; }, 400); }
      else if (g.mode === 'mouse') {
        if (!g.fwd) {
          // Se movió muy poco: cuenta como un toque sobre el elemento inicial
          mouse('mouseup', g.t, g.target);
          mouse('click', g.t, g.target, { detail: 1 });
          tapped(g.t, g.target);
        } else mouse('mouseup', t, document.elementFromPoint(t.clientX, t.clientY) || g.target);
        // Sin el clic ni los eventos de ratón de compatibilidad que genera el navegador después
        swallowClick = true; setTimeout(() => { swallowClick = false; }, 400);
        suppressCompat = Date.now() + 600; compatPrevent = true;
      } else if (!g.mode && !g.skip && e.touches.length === 0) tapped(g.t, g.target);
      if (e.touches.length === 0) g = null;
    };
    document.addEventListener('touchend', end, { passive: true, capture: true });
    document.addEventListener('touchcancel', end, { passive: true, capture: true });
    for (const type of ['mousedown', 'mouseup', 'mousemove']) window.addEventListener(type, e => {
      if (!e.__wfTouch && Date.now() < suppressCompat) { e.stopImmediatePropagation(); if (compatPrevent) e.preventDefault(); }
    }, true);
    document.addEventListener('click', e => { if (swallowClick && !e.__wfTouch) { e.preventDefault(); e.stopImmediatePropagation(); swallowClick = false; } }, true);
    // Sin zoom de página con el gesto de pellizcar de Safari (la app hace su propio zoom)
    document.addEventListener('gesturestart', e => e.preventDefault());
  }
})();
