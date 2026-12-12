/* Tray Quick Add popup: paste a snippet, pick a hub, save. The main window does the actual save (offline-first queue). */
const $ = (s) => document.querySelector(s);
const txt = $('#txt'), hub = $('#hub'), save = $('#save'), comment = $('#comment');
let hubData = { cats: [], cat: '', latest: {} };
let idx = 0, ownUntil = 0, seenTop = {};
const gone = new Set(), lastDel = [];   // items trashed from here, hidden at once while the main app catches up
let pinned = localStorage.getItem('qa_pin') !== '0';
let lastHub = localStorage.getItem('qa_hub') || '', closeTimer = 0;

function setHubs(h) {
  hubData = { cats: (h && h.cats) || [], cat: (h && h.cat) || '', latest: (h && h.latest) || {} };
  for (const id of [...gone]) if (!Object.values(hubData.latest).some((l) => l.some((x) => x.id === id))) gone.delete(id);   // main app caught up
  const cats = (h && h.cats) || [];
  const want = cats.includes(lastHub) ? lastHub : (h && h.cat) || cats[0] || '';
  hub.replaceChildren(...cats.map((c) => { const o = document.createElement('option'); o.value = o.textContent = c; return o; }));
  if (!cats.length) { const o = document.createElement('option'); o.value = ''; o.textContent = 'General'; hub.append(o); }
  hub.value = want;
  $('#hubname').textContent = hub.value || 'General';
  const top = ((hubData.latest[hub.value]) || [])[0];
  const lst = (hubData.latest[hub.value]) || [];
  if (lst.some((x) => x.pending)) ownUntil = Date.now() + 15000;   // our own pending item is about to turn into a saved one
  const prev = seenTop[hub.value]; seenTop[hub.value] = top ? top.id : '';
  if (top && prev !== top.id) idx = 0;   // a new push always shows first
  if (top && prev !== undefined && prev !== top.id && !top.pending && Date.now() > ownUntil && !gone.has(top.id)) { idx = 0; paintLatest(); arrived(top); return; }
  paintLatest();
}
function arrived(it) {
  $('#latest').classList.add('fresh');
  const m = $('#msg'); m.className = 'ok'; m.textContent = 'New from another device';
  const b = document.createElement('button'); b.className = 'undo new'; b.type = 'button'; b.textContent = it.type === 'file' ? 'Download' : 'Copy'; b.onclick = () => { copyLatest(); };
  m.append(b); clearTimeout(closeTimer); closeTimer = setTimeout(() => { $('#latest').classList.remove('fresh'); hint(); }, 8000);
}
function refresh() {
  const n = txt.value.length;
  save.disabled = !txt.value.trim();
  $('#count').textContent = n ? `${n.toLocaleString()} chars` : '';
}
async function sendImage(bytes, name) {
  ownUntil = Date.now() + 30000;
  const ok = await quick.drop({ cat: hub.value, items: [{ kind: 'file', name: name || `Screenshot ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`, type: 'image/png', bytes }] });
}
async function pasteFiles() {   // files copied in Explorer: main reads them from the OS clipboard and saves them
  const r = await quick.pasteFiles(hub.value);
  if (r.n) { ownUntil = Date.now() + 30000; flash(r.n > 1 ? `Saving ${r.n} items to ${hub.value || 'hub'}…` : `Saving to ${hub.value || 'hub'}…`); }   // folders are zipped like a drag
  else if (r.skipped) flash('Items over 500 MB can’t be pasted', 'bad');
  return r.n || r.skipped;
}
txt.addEventListener('paste', async (e) => {
  const cd = e.clipboardData, files = [...(cd ? cd.files : [])].filter((f) => f.size > 0 || f.type);
  const text = cd ? cd.getData('text/plain') : '', html = cd ? cd.getData('text/html') : '';
  if (files.length) {
    e.preventDefault();
    if (files.length === 1 && files[0].type.startsWith('image/')) { const f = files[0]; sendImage(new Uint8Array(await f.arrayBuffer()), f.name && f.name !== 'image.png' ? f.name : ''); return; }
    ownUntil = Date.now() + 30000;
    const items = []; for (const f of files) items.push({ kind: 'file', name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
    await quick.drop({ cat: hub.value, items }); flash(items.length > 1 ? `Saving ${items.length} files…` : 'Saving file…');
    return;
  }
  if (!text && !html) { e.preventDefault(); if (!(await pasteFiles())) { const img = await quick.clipImage(); if (img) sendImage(img); } }
});
async function pasteClip(replace) {
  try {
    const t = await quick.clip();
    if (!t) { if (await pasteFiles()) return; const img = await quick.clipImage(); if (img) sendImage(img); return; }
    if (replace || !txt.value) txt.value = t;
    else txt.setRangeText(t, txt.selectionStart, txt.selectionEnd, 'end');
    refresh(); txt.focus();
  } catch (e) {}
}
async function doSave() {
  if (!txt.value.trim()) return;
  const ok = await quick.save({ text: txt.value, cat: hub.value, comment: comment.value.trim() });
  if (!ok) return;
  ownUntil = Date.now() + 15000;
  txt.value = ''; comment.value = ''; comment.hidden = true; $('#note').classList.remove('on'); refresh();
  saved++;
  flash(saved > 1 ? `Saved to ${hub.value || 'hub'} (${saved})` : `Saved to ${hub.value || 'hub'}`);
  save.classList.remove('pulse'); void save.offsetWidth; save.classList.add('pulse');
  txt.focus();
}

function setPin(on) {
  pinned = on; localStorage.setItem('qa_pin', on ? '1' : '0'); quick.pin(on);
  const b = $('#pin'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Pinned: stays open (click to unpin)' : 'Closes when you click away (click to pin)';
}
$('#pin').onclick = () => setPin(!pinned);
setPin(pinned);
/* Feedback is a quiet line in the footer so you can keep pasting: never covers the box, never closes the popup. */
let saved = 0;
function hint() { const m = $('#msg'); m.className = ''; m.innerHTML = enterSends ? '<kbd>Shift</kbd>+<kbd>Enter</kbd> new line' : '<kbd>Ctrl</kbd>+<kbd>Enter</kbd> to save'; }
function flash(msg, kind = 'ok') {
  const m = $('#msg'); m.className = kind; m.textContent = msg;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(hint, kind === 'busy' ? 60000 : 2500);   // a busy line can never get stuck
}
let enterSends = localStorage.getItem('qa_enter') === '1';
$('#enter').checked = enterSends;
$('#enter').onchange = () => { enterSends = $('#enter').checked; localStorage.setItem('qa_enter', enterSends ? '1' : '0'); hint(); txt.focus(); };
hint();

/* Drag and drop: files are sent as bytes; folders are walked here and zipped by the main window. */
const readAll = (dir) => new Promise((res, rej) => { const r = dir.createReader(), out = []; (function go() { r.readEntries((b) => { if (!b.length) return res(out); out.push(...b); go(); }, rej); })(); });
const fileOf = (entry) => new Promise((res, rej) => entry.file(res, rej));
async function walk(entry, prefix, out) {
  if (entry.isFile) { const f = await fileOf(entry); out.push({ path: prefix + f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); }
  else if (entry.isDirectory) for (const c of await readAll(entry)) await walk(c, prefix + entry.name + '/', out);
}
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $('#droptarget').textContent = hub.value || 'hub'; $('#drop').classList.add('on'); });
addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').classList.remove('on'); } });
addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $('#drop').classList.remove('on');
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);   // read before any await
  const plain = [...e.dataTransfer.files];
  const items = [];
  try {
    if (!entries.length) for (const f of plain) items.push({ kind: 'file', name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
    for (const en of entries) {
      if (en.isDirectory) {
        flash(`Zipping “${en.name}”…`, 'busy');
        const files = []; for (const c of await readAll(en)) await walk(c, '', files);
        items.push({ kind: 'folder', name: en.name, files });
      } else { const f = await fileOf(en); items.push({ kind: 'file', name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); }
    }
  } catch (err) { flash('Could not read the dropped item', 'bad'); return; }
  if (!items.length) { hint(); return; }
  ownUntil = Date.now() + 30000;
  const ok = await quick.drop({ cat: hub.value, items });
  flash(ok ? `Saving to ${hub.value || 'hub'}…` : 'Could not save the dropped item', ok ? 'ok' : 'bad');   // replaces "Zipping…", clears itself
});

hub.onchange = () => { $('#hubname').textContent = hub.value || 'General'; lastHub = hub.value; localStorage.setItem('qa_hub', lastHub); idx = 0; paintLatest(); };
const agoQ = (t) => { const s = (Date.now() - t) / 1e3; return s < 10 ? 'just now' : s < 60 ? Math.floor(s) + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : new Date(t).toLocaleDateString(); };
const KIND = { text: 'Snippet', rich: 'Rich text', link: 'Link', image: 'Image', file: 'File' };
const COPY_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="m6 7 1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>';
const DL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const recent = () => ((hubData.latest[hub.value]) || []).filter((x) => !gone.has(x.id));
const TYPE_ICON = {   // same glyphs as the main window
  text: '<path d="M5 6h14"/><path d="M5 12h14"/><path d="M5 18h9"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m21 16-5-5-8 8"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/>',
  rich: '<path d="M4 5h16v11H10l-4 4v-4H4Z"/><path d="M8 9h8"/><path d="M8 12h5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
};
const typeBadge = (type) => { const b = document.createElement('span'); b.className = 'tb t-' + type; b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${TYPE_ICON[type] || TYPE_ICON.text}</svg>`; return b; };
const NAV_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
const NAV_DN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
const CLOUD_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 2 20 20"/><path d="M5.78 5.78A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.31-.2M21.5 16.5A4.5 4.5 0 0 0 17.5 10h-1.26A8 8 0 0 0 9.7 4.1"/></svg>';
let pvId = ''; const prefetched = new Set();
function previewTrigger(n, id) {   // hover = show the PreviewCard window, leave = hide it
  let t = 0; n.classList.add('pvt');
  n.onmouseenter = () => { clearTimeout(t); t = setTimeout(() => { pvId = id; quick.peek(id); }, 30); };
  n.onmouseleave = () => { clearTimeout(t); pvId = ''; quick.previewHide(); };
}
function paintLatest() {
  const box = $('#latest'), list = recent(); if (pvId && !list.some((x, i) => i === idx && x.id === pvId)) { pvId = ''; quick.previewHide(); } if (idx >= list.length) idx = Math.max(0, list.length - 1); const it = list[idx];
  box.classList.remove('copied');
  $('#more').textContent = '';
  if (!it) { box.className = 'latest empty'; box.textContent = 'Nothing here yet'; return; }
  const syncing = list.filter((x) => x.pending).length;
  const more = $('#more');
  if (list.length > 1) { const b = document.createElement('b'); b.textContent = `· ${idx + 1}/${list.length}`; more.append(b); }
  if (syncing) { const b = document.createElement('b'); b.textContent = ` · ${syncing} syncing`; b.style.color = 'var(--acc)'; more.append(b); }
  const pend = !!it.pending, off = pend && it.offline;
  box.className = 'latest' + (pend ? ' pend' : '');
  const first = String(it.preview || '').split('\n').find((l) => l.trim()) || '(empty)';
  const t = document.createElement('div'); t.className = 'lt';
  const h = document.createElement('div'); h.className = 'lh';
  const k = document.createElement('span'); k.className = 'k' + (off ? ' off' : ''); k.textContent = off ? 'Queued' : pend ? (it.pct != null ? 'Uploading' : 'Saving') : (it.type === 'file' && it.ext ? it.ext + ' file' : it.type === 'text' && !it.snip ? 'Text' : (KIND[it.type] || 'Item'));
  const ag = document.createElement('span'); ag.textContent = pend ? (off ? 'will sync when online' : it.pct != null ? it.pct + '%' : 'just now') : agoQ(it.ts);
  h.append(k, ag);
  const p = document.createElement('div'); p.className = 'lp'; p.textContent = first.trim();
  box.removeAttribute('title');   // no native tooltip: the hover preview is the PreviewCard
  t.append(h, p);
  const nv = document.createElement('div'); nv.className = 'nv';
  if (list.length > 1) { const mk = (dir, svg, dis) => { const b = document.createElement('button'); b.type = 'button'; b.disabled = dis; b.title = dir < 0 ? 'Newer (Alt+↑)' : 'Older (Alt+↓)'; b.innerHTML = svg; b.onclick = (e) => { e.stopPropagation(); step(dir); }; return b; }; nv.append(mk(-1, NAV_UP, idx === 0), mk(1, NAV_DN, idx >= list.length - 1)); }
  if (!prefetched.has(it.id)) { prefetched.add(it.id); quick.prefetch(it.id); }   // warm the PreviewCard so hover is instant
  let th = null; if (it.thumb) { th = document.createElement('img'); th.className = 'th'; th.src = it.thumb; th.alt = ''; }
  const a = document.createElement('div'); a.className = 'acts';
  if (pend) {
    const s = document.createElement('span'); s.className = 'state' + (off ? ' off' : '');
    s.innerHTML = off ? CLOUD_OFF + '<span>Offline</span>' : it.pct != null ? `<span>${it.pct}%</span>` : '<i class="sp2"></i><span>Saving</span>';
    a.append(s);
  } else {
    const c = document.createElement('button'); c.className = 'cp'; c.type = 'button';
    const isFile = it.type === 'file'; c.innerHTML = isFile ? DL_SVG : COPY_SVG; c.setAttribute('aria-label', isFile ? 'Download' : 'Copy'); c.title = (isFile ? 'Download' : 'Copy') + ' (Ctrl+C)'; c.onclick = (e) => { e.stopPropagation(); copyLatest(); };
    const d = document.createElement('button'); d.className = 'rm'; d.type = 'button'; d.title = 'Move to Trash (Ctrl+Shift+D)'; d.setAttribute('aria-label', 'Move to Trash'); d.innerHTML = TRASH_SVG; d.onclick = (e) => { e.stopPropagation(); delLatest(); };
    a.append(c, d);
  }
  const lead = th || typeBadge(it.type);
  previewTrigger(lead, it.id);   // saving / queued items preview too   // one hover behaviour for every type: the same PreviewCard as the main window
  const parts = [lead, t, nv, a].filter(Boolean);
  if (pend) { const bar = document.createElement('div'); bar.className = 'bar' + (off ? ' off' : it.pct == null ? ' ind' : ''); const i = document.createElement('i'); if (!off && it.pct != null) i.style.width = Math.max(4, it.pct) + '%'; bar.append(i); parts.push(bar); }
  box.replaceChildren(...parts);
}
function copyLatest() {
  const it = recent()[idx]; if (!it || it.pending) return;
  quick.copy(it.id);
  const box = $('#latest'); box.classList.add('copied');
  const cb = box.querySelector('.cp'); if (cb) cb.innerHTML = CHECK_SVG;
  if (it.type === 'file') flash('Downloading ' + it.preview);
  setTimeout(paintLatest, 1200);
}
function step(d) { const n = recent().length; idx = Math.min(Math.max(0, idx + d), n - 1); paintLatest(); }
function delLatest() {
  const it = recent()[idx]; if (!it || it.pending) return;
  gone.add(it.id); lastDel.push(it.id); quick.del(it.id); paintLatest();
  const m = $('#msg'); m.className = 'ok'; m.textContent = 'Moved to Trash';
  const u = document.createElement('button'); u.className = 'undo'; u.type = 'button'; u.textContent = 'Undo (Ctrl+Z)'; u.onclick = undoDel; m.append(u);
  clearTimeout(closeTimer); closeTimer = setTimeout(hint, 6000);
}
function undoDel() {
  const id = lastDel.pop(); if (!id) return;
  gone.delete(id); quick.undo(id); paintLatest(); flash('Restored');
}
$('#latest').onclick = copyLatest;
setInterval(() => { if (!$('#latest').classList.contains('copied')) paintLatest(); }, 30000);   // keep "2m ago" fresh
txt.oninput = refresh;
save.onclick = doSave;
$('#paste').onclick = () => pasteClip(false);
$('#close').onclick = () => quick.hide();
$('#expand').onclick = () => { quick.expand({ text: txt.value, cat: hub.value }); txt.value = ''; refresh(); };
$('#note').onclick = () => { comment.hidden = !comment.hidden; $('#note').classList.toggle('on', !comment.hidden); (comment.hidden ? txt : comment).focus(); };
txt.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); txt.setRangeText('  ', txt.selectionStart, txt.selectionEnd, 'end'); refresh(); }
});
function hasSelection() {   // selected text in the box or the note keeps Ctrl+C as a normal copy
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && typeof a.selectionStart === 'number' && a.selectionStart !== a.selectionEnd) return true;
  return !!String(getSelection() || '').trim();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); quick.hide(); }
  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (enterSends && e.target === txt && !e.shiftKey && !e.altKey && !e.isComposing))) { e.preventDefault(); doSave(); }
  else if (e.key.toLowerCase() === 'c' && e.ctrlKey && e.shiftKey) { e.preventDefault(); copyLatest(); }
  else if (e.key.toLowerCase() === 'c' && e.ctrlKey && !e.altKey && !hasSelection()) { e.preventDefault(); copyLatest(); }   // Ctrl+C with nothing selected: copy the latest item (or download it, for files)
  else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey) { e.preventDefault(); step(e.key === 'ArrowUp' ? -1 : 1); }
  else if (e.key.toLowerCase() === 'd' && e.ctrlKey && e.shiftKey) { e.preventDefault(); delLatest(); }
  else if (e.key.toLowerCase() === 'z' && e.ctrlKey && !e.shiftKey && !txt.value && lastDel.length) { e.preventDefault(); undoDel(); }
  else if (e.key.toLowerCase() === 'v' && e.ctrlKey && e.shiftKey) { e.preventDefault(); pasteClip(true); }
});

quick.onHubs(setHubs);
quick.hubs().then(setHubs).catch(() => {});
quick.onOpen(() => {
  saved = 0; idx = 0; prefetched.clear(); paintLatest(); clearTimeout(closeTimer); hint();
  refresh();
  setTimeout(() => { txt.focus(); txt.select(); }, 30);
});
refresh();

/* Sync + live indicator: same state as the tray icon, plus realtime (live) and the upload queue. */
let stNow = { state: 'off', detail: '', last: 0, queued: 0, live: false };
function paintStatus(st) {
  if (st) stNow = st;
  const b = $('#st'), { state, detail, last, queued, live } = stNow;
  const cls = state === 'off' ? 'off' : state === 'spin' ? 'spin' : state === 'err' ? 'err' : live ? 'live' : 'idle';
  const label = state === 'off' ? 'Offline' : state === 'spin' ? 'Syncing…' : state === 'err' ? 'Sync issue' : live ? 'Live' : 'Synced';
  b.className = 'st ' + cls;
  const t = $('#stt'); t.textContent = label;
  if (queued > 0) { const q = document.createElement('span'); q.className = 'q'; q.textContent = ` · ${queued}`; t.append(q); }
  b.title = [
    state === 'off' ? 'Not connected. Open Sync Hub > Settings to connect.' : live ? '● Live: changes from other devices arrive within a second' : '○ Not live: other devices sync on the next check',
    last ? 'Last sync ' + agoQ(last) : '',
    queued > 0 ? `${queued} waiting to upload` : '',
    detail && state === 'err' ? '⚠ ' + detail : '',
    state === 'off' ? '' : 'Click to sync now',
  ].filter(Boolean).join('\n');
}
$('#st').onclick = () => { if (stNow.state === 'off') quick.expand({ text: '', cat: hub.value }); else { quick.syncNow(); paintStatus({ ...stNow, state: 'spin' }); } };
quick.onStatus(paintStatus);
quick.status().then(paintStatus).catch(() => {});
setInterval(() => paintStatus(), 30000);

/* Resize: grips on every edge; double-click a corner to reset the size. The main process saves it. */
document.querySelectorAll('.g').forEach((g) => {
  g.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); quick.resizeStart(g.dataset.d); });
  g.addEventListener('dblclick', () => { if (g.dataset.d.length === 2) quick.resizeReset(); });
});
addEventListener('mouseup', () => quick.resizeEnd());
addEventListener('blur', () => quick.resizeEnd());

/* The preview belongs to the thumbnail only: any other mouse movement, leaving the popup, or losing focus closes it. */
document.addEventListener('mouseover', (e) => { if (pvId && !(e.target.closest && e.target.closest('.th, .pvt'))) { pvId = ''; quick.previewHide(); } });
document.documentElement.addEventListener('mouseleave', () => { if (pvId) { pvId = ''; quick.previewHide(); } });
addEventListener('blur', () => { if (pvId) { pvId = ''; quick.previewHide(); } });

/* Voice notes: record here, save as a voice-YYYYMMDD-HHMMSS file in the chosen hub. One shortcut (Ctrl+Shift+R, global) starts and stops. */
const R = { mr: null, chunks: [], stream: null, t0: 0, tick: 0, ctx: null, an: null, raf: 0, cancelled: false, cat: '', bars: [] };
const fmtT = (ms) => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function recDraw(ts) {
  if (!R.an) return;
  const d = new Uint8Array(R.an.fftSize); R.an.getByteTimeDomainData(d);
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v - 128));
  if (!R.last || ts - R.last > 70) { R.last = ts; R.bars.push(Math.min(1, m / 64)); }
  const cv = $('#recwave'), r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, step = 4 * dpr, n = Math.floor(W / step);
  g.clearRect(0, 0, W, H); g.fillStyle = getComputedStyle(cv).color;
  const vis = R.bars.slice(-n); vis.forEach((v, i) => { const h = Math.max(2 * dpr, v * H); g.fillRect(W - (vis.length - i) * step, (H - h) / 2, 2 * dpr, h); });
  R.raf = requestAnimationFrame(recDraw);
}
function recCleanup() {
  clearInterval(R.tick); cancelAnimationFrame(R.raf);
  try { R.stream && R.stream.getTracks().forEach((t) => t.stop()); } catch {}
  try { R.ctx && R.ctx.close(); } catch {}
  R.mr = null; R.stream = null; R.ctx = null; R.an = null; R.chunks = []; R.bars = []; R.last = 0;
  $('#recbar').hidden = true; $('#mic').classList.remove('on'); quick.recState(false);
}
async function recStart() {
  if (R.mr) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) { flash('Recording is not supported here', 'bad'); return; }
  try { R.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { flash('Microphone blocked. Allow microphone access in Windows settings.', 'bad'); return; }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  R.chunks = []; R.cancelled = false; R.cat = hub.value;
  R.mr = new MediaRecorder(R.stream, mime ? { mimeType: mime } : undefined);
  R.mr.ondataavailable = (e) => { if (e.data && e.data.size) R.chunks.push(e.data); };
  R.mr.onstop = async () => {
    const cancelled = R.cancelled, type = (R.mr && R.mr.mimeType) || mime || 'audio/webm', chunks = R.chunks, ms = Date.now() - R.t0, cat = R.cat;
    recCleanup();
    if (cancelled || !chunks.length || ms < 400) { if (!cancelled) flash('Too short, nothing saved', 'bad'); return; }
    const base = type.split(';')[0], d = new Date(), p = (n) => String(n).padStart(2, '0');
    const name = `voice-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${/ogg/.test(base) ? 'ogg' : 'webm'}`;
    const bytes = new Uint8Array(await new Blob(chunks, { type: base }).arrayBuffer());
    const ok = await quick.drop({ cat, items: [{ kind: 'file', name, type: base, bytes }] });
    flash(ok ? `Voice note saved to ${cat || 'hub'}` : 'Could not save the voice note', ok ? 'ok' : 'bad');
  };
  try { R.ctx = new (window.AudioContext || window.webkitAudioContext)(); R.an = R.ctx.createAnalyser(); R.an.fftSize = 512; R.ctx.createMediaStreamSource(R.stream).connect(R.an); } catch {}
  R.t0 = Date.now(); R.mr.start(250);
  $('#recbar').hidden = false; $('#mic').classList.add('on'); quick.recState(true);
  $('#rectime').textContent = '0:00'; R.tick = setInterval(() => { $('#rectime').textContent = fmtT(Date.now() - R.t0); }, 250);
  R.raf = requestAnimationFrame(recDraw);
}
function recStop(cancel) { if (!R.mr) return; R.cancelled = !!cancel; if (R.mr.state !== 'inactive') R.mr.stop(); else recCleanup(); }
const recToggle = () => (R.mr ? recStop(false) : recStart());
$('#mic').onclick = recToggle; $('#recok').onclick = () => recStop(false); $('#recx').onclick = () => recStop(true);
quick.onRecToggle(recToggle);
/* local fallback if the global key could not be registered; capture phase so Esc discards instead of hiding the window */
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r') { e.preventDefault(); e.stopImmediatePropagation(); recToggle(); }
  else if (e.key === 'Escape' && R.mr) { e.preventDefault(); e.stopImmediatePropagation(); recStop(true); }
}, true);
