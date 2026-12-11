/* PROYECTO SELECCIONADO: portada, título, sinopsis y tablero del mundo */
'use strict';
(window.Views ||= {}).book = (() => {
  const { h, icon } = U;
  const STATUSES = ['Idea', 'Planificando', 'Escribiendo', 'Revisando', 'Terminado', 'En pausa'];

  function render(view, route) {
    const b = Store.book(route.bookId);
    if (!b) return App.go({ name: 'home' });
    const save = () => Store.commit(b);

    // Imagen (foto) o portada clásica
    // Clásica: misma imagen y tamaño, con marco y el nombre del proyecto
    const media = h('div');
    const renderMedia = () => {
      media.innerHTML = '';
      const classic = b.coverMode === 'classic';
      // Solo lectura: la imagen se cambia en "Editar proyecto"
      media.appendChild(h('div.photo.locked' + (b.cover ? '' : '.empty') + (classic ? '.framed' : ''), {
        style: { backgroundImage: U.bg(b.cover), backgroundColor: classic && !b.cover ? b.design.color : '', color: classic ? b.design.text : '' }
      },
        classic && b.cover && h('div.shade'),
        classic && h('div.frame-title', b.title || 'Sin título'),
        !b.cover && !classic && h('div.ov', h('div', { style: { textAlign: 'center' } }, icon('image'), h('div', { style: { marginTop: '6px' } }, 'Sin imagen de portada'), h('div.photo-hint', 'Añádela desde «Editar proyecto»')))));
      U.refreshIcons(media);
    };
    renderMedia();

    const statusBtn = h('button.btn.solid', { title: 'Estado del proyecto' }, icon('flag'), b.status || 'Idea');
    statusBtn.onclick = () => UI.menu(statusBtn, STATUSES.map(s => ({ label: s, sel: b.status === s, onclick: () => { b.status = s; save(); App.refresh(); } })), { title: 'Estado' });

    const moreBtn = h('button.icon-btn', { title: 'Más opciones' }, icon('gallery-vertical-end'));
    moreBtn.onclick = () => UI.menu(moreBtn, [
      { label: 'Duplicar proyecto', icon: 'copy', onclick: () => duplicate(b) },
      { label: 'Eliminar proyecto', icon: 'trash-2', onclick: () => remove(b) }
    ], { align: 'right', plain: true });
    const exportBtn = h('button.icon-btn', { title: 'Exportar o compartir' }, icon('external-link'));
    exportBtn.onclick = () => UI.menu(exportBtn, [
      { label: 'Abrir manuscrito', icon: 'feather', onclick: () => App.go({ name: 'atelier', bookId: b.id }) },
      { label: 'Exportar copia de seguridad', icon: 'download', onclick: () => App.go({ name: 'settings', tab: 'migration' }) }
    ], { align: 'right', plain: true });

    // Solo lectura: el título y la sinopsis se editan en "Editar proyecto"
    const title = h('h1.book-title', b.title || 'Sin título');
    const synopsis = b.synopsis
      ? h('p.book-synopsis', b.synopsis)
      : h('p.book-synopsis.empty', 'Sin sinopsis todavía. Añádela desde "Editar proyecto".');

    // Tablero del mundo (notas adhesivas)
    const boardWrap = h('div');
    const renderBoard = () => {
      boardWrap.innerHTML = '';
      if (!b.board.notes.length && !b._boardOpen) {
        boardWrap.appendChild(h('div.dashed-box.book-board-empty',
          h('p', 'Aún no has fijado ningún artículo en el tablero del mundo.'),
          h('button.btn.soft', { onclick: () => { b._boardOpen = true; renderBoard(); board?.addNote?.('yellow'); } }, 'Empezar a editar')));
        return;
      }
      board = Board.create(b.board, { height: 380, bare: true, onChange: save, hint: 'Doble clic para añadir una nota' });
      boardWrap.append(h('div.row.between', { style: { marginBottom: '8px' } }, h('span.lbl', `Tablero del mundo · ${b.board.notes.length} notas`), board.toolbar), board);
      U.refreshIcons(boardWrap);
    };
    let board = null;
    renderBoard();

    view.appendChild(h('div.page.book-page',
      h('div.book-top',
        h('span.back', { onclick: () => App.go({ name: 'home' }) }, icon('chevron-left'), 'Volver'),
        h('div.ph-actions', moreBtn, exportBtn, h('button.help-dot', { onclick: () => App.showHelp('home') }, '?'))),
      h('div.book-hero',
        h('div.book-media',
          media,
          UI.seg([{ value: 'photo', label: 'Foto', icon: 'image' }, { value: 'classic', label: 'Clásica', icon: 'file-text' }], b.coverMode || 'photo', v => { b.coverMode = v; save(); renderMedia(); })),
        h('div.book-info',
          h('div.row.wrap', { style: { gap: '14px' } },
            b.genre && h('span.badge-solid.lg', b.genre),
            h('button.btn.lg', { onclick: () => App.go({ name: 'project', bookId: b.id }) }, icon('pencil'), 'Editar proyecto'),
            statusBtn),
          title,
          synopsis,
          h('div', { style: { marginTop: '28px' } }, boardWrap)))
    ));
  }

  function duplicate(b) {
    const copy = JSON.parse(JSON.stringify(b));
    copy.id = U.uid();
    copy.title = b.title + ' (copia)';
    copy.createdAt = copy.updatedAt = new Date().toISOString();
    Store.data.books.push(copy);
    Store.commit(copy);
    UI.toast('Historia duplicada');
    App.go({ name: 'book', bookId: copy.id });
  }

  async function remove(b) {
    if (!(await UI.confirm(`Se eliminará "${b.title}" con todos sus personajes, tramas, wiki y manuscritos. Podrás recuperarla desde el historial de auto-guardado.`, { title: '¿Eliminar historia?' }))) return;
    await window.native.history.snapshot(JSON.stringify(Store.data));
    Store.data.books.splice(Store.data.books.indexOf(b), 1);
    Store.data.recent = Store.data.recent.filter(x => x !== b.id);
    Store.commit();
    UI.sound('delete');
    UI.toast('Historia eliminada');
    App.go({ name: 'home' });
  }

  return { render, remove, duplicate };
})();
