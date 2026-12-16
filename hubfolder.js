/* Hub folders. Items that share a `fld` id are shown as ONE folder card (thumbnails + name + count).
   Open it to see every item as a normal card: drag, thumbnails, copy, download, edit, pin, all of it.
   Downloading the folder itself always gives a ZIP. */
const HF = (() => {
  const members = id => S.items.filter(i => i.fld === id && !i.deletedAt && i.type !== 'page');
  const nameOf = id => { const m = members(id).find(i => i.fldName); return m ? m.fldName : 'Folder'; };

  function arrange(list, q) {
    if (S.folder && !S.items.some(i => i.fld === S.folder)) S.folder = '';
    if (S.folder) return list.filter(i => i.fld === S.folder);
    if (q || S.type !== 'all' || S.dev) return list;          // searching or filtering: items show on their own
    const out = [], by = new Map();
    for (const it of list) {
      if (!it.fld) { out.push(it); continue; }
      let f = by.get(it.fld);
      if (!f) { f = { id: 'fld:' + it.fld, type: 'folder', fld: it.fld, name: it.fldName || 'Folder', cat: it.cat, ts: 0, ids: [], size: 0, up: 0, pct: 0 }; by.set(it.fld, f); out.push(f); }
      f.ids.push(it.id); f.size += it.size || 0; f.ts = Math.max(f.ts, it.ts || 0);
      if (it.pending) { f.up++; f.pct += it.pct || 0; }
    }
    by.forEach(f => { f.pct = f.up ? Math.round(f.pct / f.up) : null; });
    return out.sort(sorter());
  }

  async function rename(fid) {
    const n = await ask({ title: 'Rename folder', label: 'Folder name', value: nameOf(fid), ok: 'Rename' });
    if (!n || !n.trim()) return;
    for (const it of members(fid)) await mutate('update', { id: it.id, patch: { fldName: n.trim() } }, () => { it.fldName = n.trim(); });
  }
  const zipDown = fid => { const ids = members(fid).filter(i => !i.pending).map(i => i.id); if (!ids.length) return toast('Nothing to download yet'); bulkDownload(ids, nameOf(fid)); };
  const trash = fid => { const ids = members(fid).map(i => i.id); if (ids.length) bulkSoftDel(ids); };
  const open = fid => { S.folder = fid; S.selected.clear(); chatStick = true; render(); };

  /* A folder in the hub is a Drive folder row: same table, same row, same actions. Click opens it. */
  function card(f) {
    const act = DT.act, sz = f.size ? fmtSize(f.size) : '';
    const menu = () => [{ label: 'Open folder', icon: 'folder', run: () => open(f.fld) }, { label: 'Create ZIP', icon: 'dl', run: () => zipDown(f.fld) },
      '-', { label: 'Rename', icon: 'edit', run: () => rename(f.fld) }, '-', { label: 'Delete', icon: 'trash', danger: true, run: () => trash(f.fld) }];
    const ids = () => members(f.fld).filter(i => !i.pending).map(i => i.id);
    const n = ids().filter(id => S.selected.has(id)).length, all = n > 0 && n === ids().length;
    const check = DT.check('Select folder ' + f.name, all, e => { const on = e.target.checked; ids().forEach(id => on ? S.selected.add(id) : S.selected.delete(id)); keepScroll(render); }, { disabled: !ids().length });
    const box = check.querySelector('input');
    box.indeterminate = n > 0 && !all;
    const r = el('div', { class: 'drow dirrow' + (all ? ' selected' : '') + (f.up ? ' pending' : ''), 'data-id': f.id, 'aria-haspopup': 'menu', draggable: f.up ? false : 'true', title: sz ? f.name + ' \u00b7 ' + sz : f.name,
        onclick: e => { if (!f.up && !e.target.closest('button,a,input')) open(f.fld); } },
      check,
      el('div', { class: 'nm' }, el('span', { class: 'tag dir' }, icon('folder', 15)), el('b', { title: f.name }, f.name)),
      el('span', { class: 'm', title: new Date(f.ts).toLocaleString() }, f.up ? (f.pct != null ? f.pct + '%' : 'saving\u2026') : ago(f.ts)),
      el('span', { class: 'm' }, `${f.ids.length} item${f.ids.length === 1 ? '' : 's'}`),
      f.up ? el('div', { class: 'acts' }, el('span', { class: 'm' }, 'saving\u2026'))
        : el('div', { class: 'acts' }, act('dl', 'Create ZIP', () => zipDown(f.fld)), act('edit', 'Rename', () => rename(f.fld)), act('x', 'Delete', () => trash(f.fld), 'del')));
    r.addEventListener('contextmenu', e => { if (!f.up) showContextMenu(e, f.name, menu()); });
    /* drag the folder onto a hub in the sidebar: every item in it moves */
    r.addEventListener('dragstart', e => {
      e.dataTransfer.setData(HUB_DRAG_MIME, JSON.stringify(f.ids.filter(id => { const x = S.items.find(i => i.id === id); return x && !x.pending; }))); e.dataTransfer.effectAllowed = 'move';
      const ghost = el('div', { class: 'hub-drag-ghost' }, icon('folder', 14), f.name); document.body.append(ghost); e.dataTransfer.setDragImage(ghost, 14, 14); setTimeout(() => ghost.remove(), 0);
      r.classList.add('dragging'); document.body.classList.add('hub-dnd');
    });
    r.addEventListener('dragend', () => { r.classList.remove('dragging'); document.body.classList.remove('hub-dnd'); document.querySelectorAll('#side .cat.drop-target').forEach(x => x.classList.remove('drop-target')); });
    return el('div', { class: 'dtable hf-row', 'data-id': f.id }, r);
  }

  /* Inside a folder: Drive's path bar (Hub / Folder) with Upload, Create ZIP, Rename, Delete, and Drive's "Back to" row. */
  function paintBar() {
    let bar = document.getElementById('hfbar');
    if (!S.folder || S.view !== 'hub') { if (bar) bar.hidden = true; return; }
    const fid = S.folder, its = members(fid), back = () => { S.folder = ''; S.selected.clear(); render(); };
    if (!bar) { bar = el('div', { id: 'hfbar', class: 'hfbar' }); const g = $('#grid'); g.parentNode.insertBefore(bar, g); }
    bar.hidden = false;
    const fin = el('input', { type: 'file', multiple: true, hidden: true, onchange: e => { const fl = [...e.target.files]; e.target.value = ''; if (fl.length) uploadFiles(fl); } });
    const up = el('button', { onclick: back }, S.cat || 'Hub');
    const backRow = DT.back(S.cat || 'Hub', 'Back to ' + (S.cat || 'Hub') + '. Files you drop or upload here are added to this folder. Drag an item here to take it out.', back, { cells: 3 });
    folderDropTarget(up); folderDropTarget(backRow);
    const crumbs = el('div', { class: 'crumbs' }, up, el('i', {}, '/'), el('button', { class: 'cur' }, nameOf(fid)));
    bar.replaceChildren(
      el('div', { class: 'dbar' }, crumbs, fin,
        el('button', { onclick: () => zipDown(fid) }, icon('dl', 15), 'Create ZIP'), el('button', { onclick: () => rename(fid) }, icon('edit', 15), 'Rename'),
        el('button', { class: 'pri', onclick: () => fin.click() }, icon('upload', 15), 'Upload')),
      el('div', { class: 'dtable hf-back' }, backRow));
  }
  return { arrange, card, paintBar, nameOf };
})();
window.HF = HF;
