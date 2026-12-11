/* World Forge — Sincronización en la nube: conexión de cuentas, subida/descarga y botón flotante */
window.Sync = (() => {
  const { h, icon } = U;
  const PROVIDERS = [
    ['icloud', 'iCloud', 'img/logo-icloude.png'],
    ['gdrive', 'Google Drive', 'img/logo-google%20drive.png'],
    ['onedrive', 'OneDrive', 'img/logo-one%20drive.png'],
    ['github', 'GitHub', 'img/logo-github.png']
  ];
  const info = k => PROVIDERS.find(p => p[0] === k) || [k, k, null];
  const label = k => info(k)[1];
  const logo = (k, cls = 'img.sy-logo') => h(cls, { src: info(k)[2], alt: '' });
  const errMsg = e => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const S = () => Store.data.settings;
  const cur = () => S().sync || null;

  let busy = false, suppress = false;
  const subs = new Set();
  const emit = () => { subs.forEach(fn => { try { fn(); } catch { /* vista cerrada */ } }); renderFab(); };
  const on = fn => { subs.add(fn); return () => subs.delete(fn); };

  /* ---------- Modal con el formato del diseño: icono redondo, título, texto y botones ---------- */
  function ask({ ic = 'cloud', img, title, body, wide, actions = [], cls = '' }) {
    return new Promise(resolve => {
      let val = null;
      const m = UI.modal({ head: false, cls: ('sy-modal ' + cls).trim(), onClose: () => resolve(val), body: h('div.sy-in',
        h('div.sy-head', img ? h('span.sy-ic.img', h('img', { src: img, alt: '' })) : h('span.sy-ic', icon(ic)), h('h2', title),
          h('button.icon-btn.sy-x', { title: 'Cerrar', onclick: () => m.close() }, icon('x'))),
        h('div.sy-body', body),
        wide && h('button.btn.sy-wide', { onclick: () => { val = wide.value; m.close(); } }, wide.icon && icon(wide.icon), h('span', wide.label)),
        actions.length && h('div.sy-foot', actions.map(a => h('button.btn' + (a.primary ? '.primary' : '.ghost'), { disabled: !!a.disabled, onclick: () => { if (a.check && !a.check()) return; val = a.value; m.close(); } }, a.icon && icon(a.icon), h('span', a.label)))))
      });
      U.refreshIcons(m.box);
    });
  }

  /* ---------- Apps de escritorio de cada servicio ---------- */
  const DESKTOP = {
    gdrive: { app: 'Google Drive para escritorio', url: 'https://www.google.com/drive/download/', how: 'Instala Google Drive para escritorio e inicia sesión con tu cuenta de Google. Después vuelve a intentarlo.' },
    onedrive: { app: 'OneDrive', url: 'https://www.microsoft.com/microsoft-365/onedrive/download', how: 'Abre OneDrive (viene con Windows) e inicia sesión con tu cuenta de Microsoft. Después vuelve a intentarlo.' },
    icloud: { app: 'iCloud para Windows', url: 'ms-windows-store://pdp/?productid=9PKTQ5699M62', how: 'Instala iCloud para Windows, inicia sesión con tu ID de Apple y activa iCloud Drive. Después vuelve a intentarlo.' },
    github: { app: 'GitHub Desktop', url: 'https://git-scm.com/download/win', how: 'Para subir tus copias a GitHub hace falta Git para Windows (incluye el inicio de sesión de GitHub). Instálalo y vuelve a intentarlo. GitHub Desktop es opcional: te deja ver el repositorio y su historial.' }
  };
  const where = p => p === 'github' ? 'un repositorio privado «world-forge-biblioteca» de tu cuenta de GitHub' : `la carpeta «World Forge» de tu ${label(p)}`;

  /* ---------- Flujo de conexión ---------- */
  async function connect(provider) {
    const name = label(provider), D = DESKTOP[provider], img = info(provider)[2];
    // 1. Permiso para usar la app del servicio e iniciar sesión
    const go = await ask({ img, title: `World Forge quiere utilizar ${D.app} para iniciar sesión`,
      body: h('p', `Esto le permite a World Forge guardar tus copias de Migración de Datos en ${where(provider)}. ${provider === 'github' ? 'Git las sube a tu cuenta' : `${D.app} las sube a tu cuenta`}; tus datos nunca pasan por nuestros servidores.`),
      actions: [{ label: 'Cancelar', value: false }, { label: 'Continuar', primary: true, value: true }] });
    if (!go) return false;

    const prov = await window.native.cloud.providers();
    if (!prov[provider]?.ready) {
      const v = await ask({ img, title: `No encontramos ${provider === 'github' ? 'Git' : D.app}`, body: h('p', D.how),
        actions: [{ label: 'Cerrar', value: false }, { label: 'Descargar', icon: 'external-link', primary: true, value: true }] });
      if (v) window.native.openExternal(D.url);
      return false;
    }

    // 2. Varias cuentas en el equipo: elegir cuál usar
    const list = await window.native.cloud.accounts(provider).catch(() => []);
    let hint = list[0]?.email || '';
    if (list.length > 1 || (provider === 'github' && list.length)) {
      let sel = 0;
      const rows = h('div.sy-accs');
      const opts = provider === 'github' ? [...list, { email: '', other: true }] : list;
      const draw = () => { rows.innerHTML = ''; opts.forEach((a, i) => rows.appendChild(h('button.sy-acc' + (i === sel ? '.on' : ''), { onclick: () => { sel = i; draw(); } },
        h('span.sy-av', a.other ? icon('user-plus') : (a.email || '?').slice(0, 1).toUpperCase()),
        h('span.grow', h('b', a.other ? 'Usar otra cuenta' : a.email), h('small', a.other ? 'Inicia sesión con otra cuenta de GitHub' : a.name || 'Detectada en este equipo')),
        i === sel && icon('check')))); U.refreshIcons(rows); };
      draw();
      const pick = await ask({ img, title: 'Elige una cuenta', body: [h('p', `Ir a World Forge con tu cuenta de ${name}:`), rows],
        actions: [{ label: 'Cancelar', value: false }, { label: 'Continuar', primary: true, value: true }] });
      if (!pick) return false;
      hint = opts[sel]?.email || '';
    }

    // 3. World Forge requiere acceso a la cuenta
    const ok = await ask({ img, title: `World Forge requiere acceso a tu cuenta de ${name}`,
      body: [hint && h('div.sy-who', h('span.sy-av', hint.slice(0, 1).toUpperCase()), h('b', hint)),
        h('p', 'Cuando permitas este acceso, World Forge podrá:'),
        h('ul.sy-perms',
          h('li', icon(provider === 'github' ? 'git-branch' : 'folder-plus'), h('span', `Ver, crear y actualizar solo ${where(provider)}.`)),
          h('li', icon('file-archive'), h('span', 'Guardar allí la copia de Migración de Datos de tu biblioteca (.tsbackup).')),
          h('li', icon('eye-off'), h('span', 'No verá ni modificará el resto de tus archivos.'))),
        provider === 'github' && h('p.sy-note', 'Si es la primera vez, GitHub abrirá su pantalla de inicio de sesión en tu navegador.')],
      actions: [{ label: 'Cancelar', value: false }, { label: 'Permitir', primary: true, value: true }] });
    if (!ok) return false;

    let acc, pr;
    const wait = provider === 'github' ? waitModal('Conectando con GitHub…', 'Si se abre la ventana de inicio de sesión de GitHub, complétala para continuar.') : { close() {} };
    try {
      acc = await window.native.cloud.connect(provider, hint);
      pr = await window.native.cloud.probe(acc);
    } catch (e) { UI.toast(errMsg(e), 'err', 6000); return false; }
    finally { wait.close(); }

    // 4. Carpeta de la app en la raíz de la cuenta
    if (!pr.folder) {
      const v = await ask({ ic: 'folder-plus', title: provider === 'github' ? 'Crearemos tu repositorio' : 'Crearemos tu carpeta',
        body: h('p', `No encontramos ninguna carpeta de World Forge en ${acc.email || name}. Crearemos ${where(provider)} para subir y guardar tus datos.`),
        actions: [{ label: 'Cancelar', value: false }, { label: provider === 'github' ? 'Crear repositorio' : 'Crear carpeta', icon: 'folder-plus', primary: true, value: true }] });
      if (!v) return false;
      const w2 = provider === 'github' ? waitModal('Creando el repositorio…', 'Si GitHub te pide iniciar sesión, complétalo en la ventana que se abre.') : { close() {} };
      try { await window.native.cloud.create(acc); } catch (e) { UI.toast(errMsg(e), 'err', 6000); return false; } finally { w2.close(); }
      if (provider === 'github') { try { pr = await window.native.cloud.probe(acc); } catch { /* recién creado */ } }
    }
    // 6. Ya hay una biblioteca: traerla o reemplazarla
    if (pr.library) {
      const v = await ask({ ic: 'download', cls: 'sy-bring', title: 'Traer tu biblioteca a este dispositivo',
        body: h('p', 'Ya hay una biblioteca de World Forge en esta carpeta. Descárgala a este dispositivo para empezar a sincronizar. ',
          h('span.sy-date', `(${fmt(pr.library.modified)})`), ' ', h('span.sy-warn', '⚠️'), ' Esto reemplazará los datos que tienes ahora en este dispositivo.'),
        wide: { label: 'Subir este dispositivo en su lugar (reemplaza la nube)', icon: 'cloud-upload', value: 'up' },
        actions: [{ label: 'Cancelar', value: null }, { label: 'Descargar a este dispositivo', icon: 'download', primary: true, value: 'down' }] });
      if (!v) return false;
      if (v === 'down') return bringDown(acc, pr.library.modified);
    }
    S().sync = { provider, account: acc, lastSync: null, lastRemote: null, pending: true, fab: S().sync?.fab ?? true };
    Store.commit(); emit();
    // 5. Primera sincronización
    syncNow();
    return true;
  }

  /** Aviso de espera mientras Git o GitHub trabajan. */
  function waitModal(title, text) {
    const m = UI.modal({ head: false, cls: 'sy-modal', closable: false, body: h('div.sy-in',
      h('div.sy-head', h('span.sy-ic.img', h('img', { src: info('github')[2], alt: '' })), h('h2', title)),
      h('div.sy-body', h('p', text), h('div.sy-wait', h('span.sy-spin', icon('loader-circle')), 'Un momento…'))) });
    U.refreshIcons(m.box);
    return m;
  }

  /** Descarga la biblioteca de la nube y reemplaza la de este dispositivo. */
  async function bringDown(acc, modified) {
    busy = true; emit();
    try {
      const data = await window.native.cloud.download(acc);
      await window.native.history.snapshot(JSON.stringify(Store.data));
      const fab = S().sync?.fab ?? true;
      suppress = true;
      await Store.replaceAll(data);
      S().sync = { provider: acc.provider, account: acc, lastSync: new Date().toISOString(), lastRemote: modified, pending: false, fab };
      await Store.saveNow();
      suppress = false;
      UI.sound('success'); UI.toast('Biblioteca descargada en este dispositivo');
      App.applyTheme(); App.reload();
      return true;
    } catch (e) { suppress = false; UI.toast(errMsg(e), 'err', 6000); return false; }
    finally { busy = false; emit(); }
  }

  /* ---------- Sincronizar: trae lo que cambió en otro dispositivo, combina y sube ---------- */
  async function syncNow() {
    const c = cur();
    if (!c || busy) return;
    busy = true; emit();
    let merged = false;
    try {
      const pr = await window.native.cloud.probe(c.account);
      if (pr.library && c.lastRemote && pr.library.modified !== c.lastRemote) {
        const data = await window.native.cloud.download(c.account);
        await window.native.history.snapshot(JSON.stringify(Store.data));
        suppress = true; await Store.merge(data); suppress = false; merged = true;
      }
      if (!pr.folder) await window.native.cloud.create(c.account);
      const r = await window.native.cloud.upload(c.account, Store.data);
      const s = cur();
      Object.assign(s, { lastSync: new Date().toISOString(), lastRemote: r.modified, pending: false });
      suppress = true; await Store.saveNow(); suppress = false;
      UI.sound('success');
      if (merged) { UI.toast('Biblioteca sincronizada con los cambios de tus otros dispositivos'); App.reload(); }
    } catch (e) {
      suppress = false;
      UI.toast(errMsg(e), 'err', 6000);
      if (S().notifications?.enabled && S().notifications?.important) App.notify('⚠️ No se pudo sincronizar', errMsg(e), { name: 'settings', tab: 'cloud' });
    } finally { busy = false; emit(); }
  }

  async function disconnect() {
    const c = cur(); if (!c) return;
    await window.native.cloud.disconnect(c.account).catch(() => {});
    S().sync = null; Store.commit(); emit();
  }

  const fmt = iso => iso ? new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '';
  function status() {
    const c = cur();
    if (!c) return '';
    if (busy) return 'Sincronizando…';
    if (!c.lastSync) return 'Todavía no has subido nada';
    return (c.pending ? 'Cambios locales listos para subir · ' : 'Sincronizado · ') + fmt(c.lastSync);
  }

  /* ---------- Botón flotante ---------- */
  let fab = null;
  function renderFab() {
    const c = cur();
    const show = c && c.fab !== false && !document.body.classList.contains('focus-mode');
    if (!show) { fab?.remove(); fab = null; return; }
    if (!fab) { fab = h('button.sync-fab', { onclick: () => syncNow() }); document.body.appendChild(fab); }
    fab.innerHTML = '';
    fab.classList.toggle('busy', busy);
    fab.title = status();
    fab.append(h('span.sf-ic', icon(busy ? 'loader-circle' : 'refresh-cw'), c.pending && !busy && h('i.sf-dot')), busy ? 'Sincronizando…' : 'Sincronizar ahora');
    U.refreshIcons(fab);
  }

  function start() {
    Store.onSaved(() => {
      const c = cur();
      if (c && !suppress && !busy && !c.pending) { c.pending = true; emit(); }
    });
    renderFab();
  }

  return { PROVIDERS, label, logo, connect, syncNow, disconnect, status, start, on, renderFab, get busy() { return busy; }, cur };
})();
