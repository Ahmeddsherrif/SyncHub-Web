/* extras.js (loaded BEFORE app.js): everything here only touches app.js globals at call time. */

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 1. Network retry with backoff + readable errors (used by api()) ---------- */
const IDEMP = new Set(['list', 'ping', 'dlist', 'trashlist', 'file', 'filerange', 'dpaths', 'upstatus', 'synclist']);
async function callRetry(action, body) {
  let wait = 700;
  for (let t = 0; ; t++) {
    const j = await window.desk.call({ action, ...body });
    if (j && j.error && /^Network error/.test(j.error) && IDEMP.has(action) && t < 4) {
      await sleep(wait + Math.random() * 300); wait *= 2; continue;
    }
    return j;
  }
}
function friendlyErr(msg) {
  const m = String(msg || ''); let t = m, network = false;
  if (/^Network error|ERR_(CONNECTION|ADDRESS|INTERNET|NAME|NETWORK|TIMED|PROXY|TUNNEL|SSL)/i.test(m)) { t = "Can't reach Google. Check your internet connection or VPN. Sync Hub will retry."; network = true; }
  else if (/web page instead of JSON/i.test(m)) t = 'The Apps Script URL looks wrong. Use the deployed web app URL that ends in /exec, with access set to Anyone.';
  else if (/Wrong passcode/i.test(m)) t = 'Wrong passcode. Check it in Settings.';
  else if (/quota|too many times|limit exceeded/i.test(m)) t = 'Google is limiting requests right now. Wait a few minutes and try again.';
  const e = new Error(t); e.raw = m; e.network = network; return e;
}

/* ---------- IndexedDB: keeps File blobs for paused / offline uploads ---------- */
const idbOpen = () => new Promise((res, rej) => { const r = indexedDB.open('synchub-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('blobs'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idb(mode, fn) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const t = db.transaction('blobs', mode), q = fn(t.objectStore('blobs'));
    t.oncomplete = () => { db.close(); res(q && q.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); };
  });
}
const idbPut = (k, v) => idb('readwrite', s => s.put(v, k)), idbGet = k => idb('readonly', s => s.get(k)), idbDel = k => idb('readwrite', s => s.delete(k));

/* ---------- 2. Upload manager: queue, chunking, pause / resume / cancel, offline waiting ---------- */
const UP = (() => {
  const KEY = 'sh_jobs', jobs = [], subs = new Set(), PAUSE = {}, CANCEL = {};
  let running = null, collapsed = false;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const meta = j => ({ id: j.id, name: j.name, size: j.size, mime: j.mime, kind: j.kind, cat: j.cat, parent: j.parent, fld: j.fld || '', fldName: j.fldName || '', itemId: j.itemId || '', session: j.session || null, offset: j.offset || 0, status: j.status, error: j.error || '', pct: j.pct || 0, ts: j.ts });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(jobs.filter(j => j.status !== 'done').map(meta))); } catch (e) {} };
  const emit = () => { subs.forEach(f => { try { f(); } catch (e) {} }); try { paintSync(); } catch (e) {} };
  const find = id => jobs.find(j => j.id === id);
  const big = j => j.size > BIG_UPLOAD;
  const dropAct = a => { if (!a) return; ACT = ACT.filter(x => x !== a); saveAct(); actChanged(); };
  const setTmp = (j, p) => { if (!j.tmpId) return; const t = S.items.find(i => i.id === j.tmpId); if (t) { t.pct = p; render(); } };
  const removeTmp = j => { if (j.tmpId) S.items = S.items.filter(i => i.id !== j.tmpId); };
  const remove = j => { const i = jobs.indexOf(j); if (i > -1) jobs.splice(i, 1); save(); emit(); };

  try {   // restore what was left over from the last session
    JSON.parse(localStorage.getItem(KEY) || '[]').forEach(m => jobs.push({ ...m, status: m.status === 'paused' || m.status === 'waiting' ? m.status : 'interrupted' }));
  } catch (e) {}
  (async () => {   // a job whose blob survived can resume by itself
    for (const j of jobs) {
      if (j.status === 'interrupted' || j.status === 'waiting' || j.status === 'paused') {
        let f = null; try { f = await idbGet(j.id); } catch (e) {}
        if (f) { j.file = f; if (j.status === 'interrupted') j.status = 'waiting'; }
        else if (j.status !== 'paused') j.status = 'interrupted';
      }
    }
    save(); emit();
  })();

  async function finish(j, fid, b64, thumb) {
    if (j.kind === 'hub') {
      const ex = j.itemId ? { id: j.itemId, ...(j.fld ? { fld: j.fld, fldName: j.fldName } : {}) } : {};
      const res = await api('upload', fid ? { name: j.name, mime: j.mime, fid, cat: j.cat, thumb, ...ex } : { name: j.name, mime: j.mime, b64, cat: j.cat, thumb, ...ex }, { quiet: true });
      removeTmp(j); apply(res);
      if (j.fld) {   // an older Code.gs ignores the folder fields: set them with a normal update
        const it = S.items.find(x => x.id === j.itemId);
        if (it && !it.fld) { try { apply(await api('update', { id: j.itemId, patch: { fld: j.fld, fldName: j.fldName } }, { quiet: true })); } catch (e) {} }
      }
      toast('Saved to Hub', true);
    } else {
      const d = await api('dupload', fid ? { cur: j.parent, name: j.name, mime: j.mime, fid } : { cur: j.parent, name: j.name, mime: j.mime, b64 }, { quiet: true });
      D.cache[d.id] = d; if (S.view === 'drive' && D.id === d.id) setDrive(d);
      toast('Uploaded ' + j.name, true);
    }
  }

  // Streams f to Drive in chunks. Resyncs with the server's offset after any failure (a chunk may have landed even if the reply was lost).
  async function chunked(j, f) {
    const status = () => api('upstatus', { session: j.session, total: j.size }, { quiet: true });
    if (j.session) {
      try { const st = await status(); if (st.done) return st.fid; j.offset = st.next; }
      catch (e) { if (e.network) throw e; j.session = null; j.offset = 0; }
    }
    if (!j.session) {
      const r = await api('upbegin', { name: j.name, mime: j.mime, size: j.size, parent: j.kind === 'hub' ? '' : j.parent }, { quiet: true });
      j.session = r.session; j.offset = 0; save();
    }
    while (j.offset < j.size) {
      if (j.ctl === 'pause') { j.ctl = null; throw PAUSE; }
      if (j.ctl === 'cancel') throw CANCEL;
      const s = j.offset, e = Math.min(s + CHUNK, j.size), b64 = await readB64(f.slice(s, e));
      let r = null, err = null;
      for (let t = 0; t < 6; t++) {
        if (t > 0) {
          await sleep(Math.min(30000, 1000 * 2 ** t));
          try { const st = await status(); if (st.done) return st.fid; if (st.next !== s) { j.offset = st.next; r = 'resync'; break; } }
          catch (x) { err = x; continue; }
        }
        try { r = await api('upchunk', { session: j.session, start: s, total: j.size, b64 }, { quiet: true }); err = null; break; }
        catch (x) { err = x; }
      }
      if (r === 'resync') continue;
      if (err) throw err;
      j.offset = e; j.pct = Math.min(99, Math.floor(e / j.size * 100));
      if (j.act) { j.act.pct = j.pct; actChanged(); }
      setTmp(j, j.pct); save(); emit();
      if (r.done) return r.fid;
    }
    throw new Error('Upload did not finish');
  }

  async function run(j) {
    j.status = 'running'; j.error = ''; j.ctl = null; save(); emit();
    const a = actStart('upload', { name: j.name });
    if (a) { a.label = 'Uploading'; a.size = j.size; a.pct = big(j) ? j.pct || 0 : null; a.jobId = j.id; }
    j.act = a;
    const end = (ok, err, label) => { if (!a) return; if (label) a.label = label; if (ok) a.pct = 100; actEnd(a, ok, err); };
    try {
      if (!j.file) { try { j.file = await idbGet(j.id); } catch (e) {} }
      if (!j.file) { j.status = 'interrupted'; j.error = 'Select the file again to resume'; end(false, j.error, 'Interrupted'); return; }
      const f = j.file;
      if (big(j)) {
        const fid = await chunked(j, f);
        await finish(j, fid, null, null);
      } else {
        const b64 = await readB64(f);
        const thumb = j.kind === 'hub' && (f.type || '').startsWith('image/') ? await makeThumb(f) : null;
        await finish(j, null, b64, thumb);
      }
      j.status = 'done'; j.pct = 100; end(true); try { await idbDel(j.id); } catch (e) {}
      save(); emit(); setTimeout(() => remove(j), 4000);
    } catch (e) {
      if (e === PAUSE) {
        j.status = 'paused'; try { await idbPut(j.id, j.file); } catch (x) {}
        end(true); dropAct(a); save(); emit();
      } else if (e === CANCEL) {
        if (j.session) api('upcancel', { session: j.session }, { quiet: true }).catch(() => {});
        try { await idbDel(j.id); } catch (x) {}
        end(true); dropAct(a); removeTmp(j); remove(j); render(); toast('Upload cancelled', true);
      } else {
        const msg = e && e.message || 'Upload failed';
        removeTmp(j); render();
        if (e && e.network) {
          j.status = 'waiting'; j.error = msg; try { await idbPut(j.id, j.file); } catch (x) {}
          end(false, msg, 'Waiting for connection');
          if (!j.warned) { j.warned = true; toast('Offline. ' + j.name + ' will upload automatically when you are back online.'); }
        } else {
          j.status = 'failed'; j.error = msg; end(false, msg);
          toast('Upload failed: ' + msg);
        }
        save(); emit();
      }
    } finally { j.act = null; }
  }

  function pump() {
    if (running) return;
    const j = jobs.find(x => x.status === 'queued'); if (!j) return;
    running = j; run(j).finally(() => { running = null; pump(); });
  }

  const api_ = {
    add({ file, name, kind, cat, parent, tmpId, fld, fldName }) {
      const j = { id: uid(), itemId: kind === 'hub' ? uid() : '', fld: fld || '', fldName: fldName || '', name, size: file.size, mime: file.type || 'application/octet-stream', kind, cat: cat || '', parent: parent || '', file, tmpId, status: 'queued', pct: 0, offset: 0, session: null, ts: Date.now() };
      jobs.push(j); save(); emit(); pump(); return j;
    },
    stream(file, name, parent) {   // awaited chunked upload for import (no queue, no activity row)
      return chunked({ name, size: file.size, mime: file.type || 'application/octet-stream', kind: 'hub', parent: parent || '', session: null, offset: 0 }, file);
    },
    get: find, list: () => jobs.slice(), subscribe: f => subs.add(f),
    pause(id) { const j = find(id); if (!j) return; if (j.status === 'running') { j.ctl = 'pause'; j.pausing = true; emit(); } else if (j.status === 'queued') { j.status = 'paused'; idbPut(j.id, j.file).catch(() => {}); save(); emit(); } },
    resume(id) {
      const j = find(id); if (!j) return;
      if (j.status === 'interrupted') return api_.pick(id);
      if (['paused', 'waiting', 'failed'].includes(j.status)) { j.status = 'queued'; j.pausing = false; j.warned = false; save(); emit(); pump(); }
    },
    retry(id) { api_.resume(id); },
    async cancel(id) {
      const j = find(id); if (!j) return;
      if (j.status === 'running') { j.ctl = 'cancel'; emit(); return; }
      if (j.session) api('upcancel', { session: j.session }, { quiet: true }).catch(() => {});
      try { await idbDel(j.id); } catch (e) {}
      removeTmp(j); remove(j);
    },
    pick(id) {
      const j = find(id); if (!j) return;
      const inp = document.createElement('input'); inp.type = 'file';
      inp.onchange = () => {
        const f = inp.files[0]; if (!f) return;
        if (f.name !== j.name && !confirm('This file is named "' + f.name + '", not "' + j.name + '". Continue anyway?')) return;
        if (f.size !== j.size) { toast('That file has a different size than the interrupted upload.'); return; }
        j.file = f; j.status = 'queued'; j.error = ''; save(); emit(); pump();
      };
      inp.click();
    },
    clearFinished() { jobs.filter(j => j.status === 'failed').forEach(j => { idbDel(j.id).catch(() => {}); removeTmp(j); remove(j); }); },
    resumeWaiting() { let any = false; jobs.forEach(j => { if (j.status === 'waiting') { j.status = 'queued'; j.warned = false; any = true; } }); if (any) { save(); emit(); pump(); } },
    waiting: () => jobs.filter(j => j.status === 'waiting' || j.status === 'interrupted').length,
    summary() {
      const act = jobs.filter(j => j.status === 'running' || j.status === 'queued');
      const total = act.reduce((s, j) => s + j.size, 0), sent = act.reduce((s, j) => s + (j.status === 'running' ? (big(j) ? j.offset : 0) : 0), 0);
      return { n: act.length, pct: total ? Math.min(99, Math.floor(sent / total * 100)) : 0 };
    },
    toggleCollapsed() { collapsed = !collapsed; emit(); }, isCollapsed: () => collapsed,
  };
  return api_;
})();
addEventListener('online', () => UP.resumeWaiting());

/* ---------- Large downloads in 16 MB ranges (Apps Script cannot return a huge file in one reply) ---------- */
async function fetchBig(fid, size, name, mime, onPct) {
  const a = actStart('download', { name: name || 'File' });
  if (a) { a.label = 'Downloading'; a.size = size; a.pct = 0; }
  const parts = [];
  try {
    for (let s = 0; s < size; s += CHUNK) {
      const e = Math.min(s + CHUNK, size), r = await api('filerange', { fid, start: s, end: e }, { quiet: true });
      parts.push(b64blob(r.b64, r.mime || mime || 'application/octet-stream'));
      const p = Math.min(99, Math.floor(e / size * 100));
      if (a) { a.pct = p; actChanged(); } if (onPct) onPct(p); paintSync();
    }
    if (a) { a.pct = 100; actEnd(a, true); }
    return new Blob(parts, { type: mime || 'application/octet-stream' });
  } catch (e) { if (a) actEnd(a, false, e.message); throw e; }
}
async function fileForZip(file) {
  if (file.size > 200e6) throw new Error(file.name + ' is too large to put in a ZIP. Download it on its own.');
  const b = await fetchBig(file.id, file.size, file.name, file.mime);
  return { b64: await readB64(b), mime: file.mime };
}
const BIG_PREVIEW = 25e6;
function largePreviewState(file, body) {
  const kind = /^(video|audio|image)\//.test(file.mime || '') || /pdf/i.test(file.mime || '') || /\.pdf$/i.test(file.name || '');
  const msg = el('p', { class: 'preview-note' }, 'Large file (' + fmtSize(file.size) + '). Preview is off so the app stays fast.');
  const row = el('div', { class: 'lp-actions' },
    el('button', { class: 'pri', onclick: () => download({ fid: file.id, name: file.name, mime: file.mime, size: file.size }) }, 'Download'),
    kind ? el('button', { onclick: async e => {
      e.target.disabled = true;
      try {
        const blob = await fetchBig(file.id, file.size, file.name, file.mime, p => { msg.textContent = 'Loading preview… ' + p + '%'; });
        previewUrl = URL.createObjectURL(blob);
        const m = file.mime || '';
        body.replaceChildren(/pdf/i.test(m) || /\.pdf$/i.test(file.name) ? el('iframe', { class: 'preview-frame', src: previewUrl, title: 'PDF preview' })
          : m.startsWith('image/') ? el('img', { class: 'preview-image', src: previewUrl, alt: file.name })
          : el(m.startsWith('audio/') ? 'audio' : 'video', { class: 'preview-media', src: previewUrl, controls: true }));
      } catch (x) { msg.textContent = 'Could not load preview: ' + x.message; e.target.disabled = false; }
    } }, 'Load preview anyway') : '');
  return el('div', { class: 'large-preview' }, msg, row);
}

/* ---------- Bulk actions ---------- */
function bulkSoftDel(ids) {
  const removed = S.items.filter(it => ids.includes(it.id));
  S.items = S.items.filter(it => !ids.includes(it.id)); S.selected.clear(); S.hold++;
  S.trash = [...removed.map(r => ({ ...r, deletedAt: Date.now(), optimistic: true })), ...S.trash.filter(x => !ids.includes(x.id))]; render();
  const t = $('#toast'); let tm, fin = false;
  const done = () => { if (fin) return; fin = true; t.classList.remove('show'); t.style.pointerEvents = ''; S.hold--; };
  clearTimeout(toast.t);
  t.replaceChildren(`Moved ${ids.length} item${ids.length === 1 ? '' : 's'} to Trash`, el('button', { onclick: () => { clearTimeout(tm); done(); S.trash = S.trash.filter(x => !ids.includes(x.id)); removed.forEach(r => { if (!S.items.some(i => i.id === r.id)) S.items.push(r); }); render(); } }, 'Undo'));
  t.classList.add('show'); t.style.pointerEvents = 'auto';
  tm = setTimeout(async () => { done(); if (!(await mutate('bulkdel', { ids }))) { S.trash = S.trash.filter(x => !ids.includes(x.id)); render(); } }, 6000);
}
function bulkCopy(ids) {
  const text = S.items.filter(it => ids.includes(it.id) && (it.type === 'text' || it.type === 'rich')).map(it => it.text || '').join('\n\n');
  if (!text) { toast('No text items selected'); return; }
  navigator.clipboard.writeText(text).then(() => toast('Copied ' + ids.length + ' item' + (ids.length === 1 ? '' : 's'), true), () => toast('Could not copy'));
}
async function bulkDownload(ids, zipName) {
  const sel = S.items.filter(it => ids.includes(it.id));
  const files = [...new Map(sel.filter(it => (it.type === 'file' || it.type === 'image') && it.fid).map(it => [it.fid, it])).values()];
  const texts = sel.filter(it => it.type === 'text' || it.type === 'rich');
  // Folders stay folders in the ZIP. One whole folder on its own becomes a ZIP named after it.
  const folderName = id => zipSegment(window.HF ? HF.nameOf(id) : 'Folder');
  const fids = new Set(sel.map(it => it.fld || ''));
  if (!zipName && fids.size === 1 && !fids.has('') && S.items.every(x => !fids.has(x.fld) || x.deletedAt || x.pending || x.type === 'page' || ids.includes(x.id))) zipName = folderName([...fids][0]);
  const dirs = new Map(), dirOf = it => {
    if (zipName || !it.fld) return '';
    if (!dirs.has(it.fld)) { const base = folderName(it.fld); let d = base, c = 1; while ([...dirs.values()].includes(d + '/')) d = base + ' (' + (++c) + ')'; dirs.set(it.fld, d + '/'); }
    return dirs.get(it.fld);
  };
  if (files.length === 1 && !texts.length && !zipName) return download(files[0]);
  if (!files.length && !texts.length) return toast('Nothing to download');
  S.busy++; toast('Preparing ZIP…', true);
  try {
    const used = new Set(), uniq = (n, dir = '') => { const m = /^(.*?)(\.[^.]*)?$/.exec(n); let k = n, c = 1; while (used.has((dir + k).toLowerCase())) k = m[1] + ' (' + (++c) + ')' + (m[2] || ''); used.add((dir + k).toLowerCase()); return dir + k; };
    const entries = [];
    texts.forEach(it => {   // text and snippets: instant, no network
      const body = it.type === 'rich' ? (it.text || richPlainText(cleanHtml(it.html || ''))) : (it.text || '');
      const first = (it.comment || String(body).split('\n').find(l => l.trim()) || 'Text').trim().slice(0, 40);
      entries.push({ name: uniq(zipSegment(first).trim() + '.txt', dirOf(it)), bytes: new TextEncoder().encode(body) });
    });
    const fetched = await zipPool(files, 6, async it => {   // files: up to 6 downloads at once, cached blobs reused
      const blob = it.size > BIG_UPLOAD ? await fetchBig(it.fid, it.size, it.name, it.mime) : await loadBlob(it.fid);
      return { it, bytes: new Uint8Array(await blob.arrayBuffer()) };
    });
    fetched.forEach(({ it, bytes }) => entries.push({ name: uniq(zipSegment(it.name || 'file'), dirOf(it)), bytes }));
    triggerDownload(buildZip(entries), (zipName ? zipSegment(zipName) : 'sync-hub-' + stamp()) + '.zip');
    toast('Downloaded ' + entries.length + ' item' + (entries.length === 1 ? '' : 's') + ' as one ZIP', true);
  } catch (err) { toast('Download incomplete: ' + err.message); }
  finally { S.busy--; }
}

/* ---------- Folder drops + drop overlay label ---------- */
const readAllEntries = dir => new Promise((res, rej) => { const r = dir.createReader(), out = []; (function go() { r.readEntries(b => { if (!b.length) return res(out); out.push(...b); go(); }, rej); })(); });
async function walkEntry(entry, path, out) {
  if (entry.isFile) await new Promise(r => entry.file(f => { out.push({ path, file: f }); r(); }, r));
  else if (entry.isDirectory) for (const c of await readAllEntries(entry)) await walkEntry(c, [...path, entry.name], out);
}
/* Every dropped folder is zipped first (Folder.zip keeps its inner structure), then uploaded like any other file. */
async function zipFolderFiles(name, files) {   // files: [{ path: 'sub/dir/file.txt', bytes: Uint8Array }]
  const entries = files.map(f => ({ name: name + '/' + f.path.split('/').map(zipSegment).join('/'), bytes: f.bytes }));
  if (!entries.length) entries.push({ name: name + '/', bytes: new Uint8Array(0), directory: true });
  const blob = buildZip(entries);
  return new File([blob], zipSegment(name) + '.zip', { type: 'application/zip' });
}
/* Folders: every file keeps its own hub item (thumbnail, drag, download, all options). Items of one folder share a `_fld` name here
   and a `fld` id once uploaded. Drive has real folders, so there a dropped folder is still zipped. */
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv', zip: 'application/zip', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
function folderFiles(name, list) {   // list: [{ path, file | bytes }] -> File[] tagged with the folder name
  const seen = new Set(), out = [];
  for (const x of list) {
    const leaf = String(x.path).split('/').pop(), m = /^(.*?)(\.[^.]*)?$/.exec(leaf); let n = leaf, c = 1;
    while (seen.has(n.toLowerCase())) n = m[1] + ' (' + (++c) + ')' + (m[2] || '');
    seen.add(n.toLowerCase());
    const em = /\.([^.]+)$/.exec(leaf), type = x.file ? x.file.type : (em && MIME_BY_EXT[em[1].toLowerCase()]) || '';
    const f = new File([x.file || x.bytes], n, { type }); f._fld = name; out.push(f);
  }
  return out;
}
/* Single entry point for every file drop in the app: plain files pass through, each folder becomes Folder.zip. */
async function droppedFiles(dt) {
  const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);   // must be read before any await
  const plain = [...dt.files];
  if (!entries.length || !entries.some(e => e.isDirectory)) return plain;
  const files = [];
  for (const e of entries) {
    if (e.isFile) { const one = []; await walkEntry(e, [], one); files.push(...one.map(x => x.file)); continue; }
    const out = []; await walkEntry(e, [], out);
    const rel = out.map(x => ({ path: [...x.path.slice(1), x.file.name].join('/'), file: x.file }));
    if (S.view === 'drive') {
      toast(`Zipping “${e.name}”…`);
      const list = []; for (const x of rel) list.push({ path: x.path, bytes: new Uint8Array(await x.file.arrayBuffer()) });
      try { files.push(await zipFolderFiles(e.name, list)); } catch (err) { toast(err.message); }
    } else files.push(...folderFiles(e.name, rel));
  }
  return files;
}
async function dropEntries(dt, cat) {
  const files = await droppedFiles(dt);
  if (files.length) uploadFiles(files, cat);
}
/* Quick Add popup drops arrive from the main process as plain bytes. */
async function quickFiles(o) {
  const files = [];
  for (const it of (o && o.items) || []) {
    if (it.kind === 'folder') files.push(...folderFiles(it.name, (it.files || []).map(f => ({ path: f.path, bytes: f.bytes }))));
    else files.push(new File([it.bytes], it.name, { type: it.type || '' }));
  }
  if (!files.length) return;
  const cat = S.cats.includes(o.cat) ? o.cat : catNow();
  const prevView = S.view; S.view = 'hub';   // popup uploads always go to a hub, even if the window is on Drive
  try { await uploadFiles(files, cat); } finally { S.view = prevView; }
  toast(`Uploading ${files.length} item${files.length === 1 ? '' : 's'} to ${cat}`, true);
}
addEventListener('dragenter', () => {
  const lab = document.getElementById('drop-label'); if (!lab) return;
  let target = 'Hub';
  if (S.view === 'drive') { const p = D.data && D.data.path; target = 'Drive folder “' + (p && p.length ? p[p.length - 1].name : 'Sync Hub') + '”'; }
  else if (S.view === 'hub') target = 'hub “' + S.cat + '”';
  lab.textContent = 'Drop to upload to ' + target;
}, true);

/* ---------- Lazy thumbnails ---------- */
const lazyIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { lazyIO.unobserve(e.target); e.target._go && e.target._go(); } }), { rootMargin: '400px' }) : null;
function lazyImg(im, go) { if (!lazyIO) return go(); im._go = go; lazyIO.observe(im); }

/* ---------- Display modes ---------- */
const DISP = { list: false, hc: localStorage.getItem('sh_hc') === '1' };
function applyDisplay() { document.body.classList.toggle('listview', DISP.list); document.body.classList.toggle('hc', DISP.hc); }
function toggleList() { DISP.list = !DISP.list; localStorage.setItem('sh_list', DISP.list ? '1' : '0'); afterRender(); }
function toggleHC() { DISP.hc = !DISP.hc; localStorage.setItem('sh_hc', DISP.hc ? '1' : '0'); afterRender(); }
function toggleAllHubs() { S.allHubs = !S.allHubs; S.selected.clear(); render(); }
function toggleToken(tok) {
  const q = S.q.split(/\s+/).filter(Boolean), i = q.indexOf(tok);
  if (i > -1) q.splice(i, 1); else q.push(tok);
  S.q = q.join(' '); $('#q').value = S.q; S.selected.clear(); render();
}
function EXTRA_CMDS() {
  return [
    { name: 'Toggle high contrast', run: toggleHC },
    { name: S.allHubs ? 'Search only this hub' : 'Search all hubs', run: toggleAllHubs },
    { name: 'New hub', run: () => newHub() },
    { name: 'Open sync activity', run: () => { S.view = 'activity'; render(); } },
  ];
}

/* ---------- Upload tray + injected toolbar buttons (built once, refreshed after every render) ---------- */
function renderTray() {
  let box = document.getElementById('uptray');
  if (!box) { box = document.createElement('div'); box.id = 'uptray'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Uploads'); document.body.append(box); }
  const list = UP.list(); box.hidden = !list.length; if (!list.length) return;
  const sm = UP.summary(), waiting = UP.waiting();
  const title = sm.n ? `Uploading ${sm.n} file${sm.n === 1 ? '' : 's'}${sm.pct ? ' · ' + sm.pct + '%' : ''}` : waiting ? `${waiting} waiting` : 'Uploads';
  const btn = (t, fn, cls = '') => el('button', { class: 'upb ' + cls, type: 'button', onclick: fn, 'aria-label': t }, t);
  const row = j => {
    const p = j.status === 'done' ? 100 : j.pct || 0;
    const sub = { running: j.pausing ? 'Pausing after this chunk…' : (j.size > BIG_UPLOAD ? `${p}% · ${fmtSize(j.offset || 0)} of ${fmtSize(j.size)}` : 'Uploading…'),
      queued: 'Queued', paused: `Paused at ${p}%`, waiting: 'Waiting for connection. Resumes automatically.',
      interrupted: 'Interrupted. Select the file to resume.', failed: j.error || 'Failed', done: 'Uploaded' }[j.status] || '';
    const acts = [];
    if (j.status === 'running' && j.size > BIG_UPLOAD && !j.pausing) acts.push(btn('Pause', () => UP.pause(j.id)));
    if (j.status === 'queued' && j.size > BIG_UPLOAD) acts.push(btn('Pause', () => UP.pause(j.id)));
    if (j.status === 'paused') acts.push(btn('Resume', () => UP.resume(j.id), 'pri'));
    if (j.status === 'waiting') acts.push(btn('Retry now', () => UP.resume(j.id), 'pri'));
    if (j.status === 'failed') acts.push(btn('Retry', () => UP.retry(j.id), 'pri'));
    if (j.status === 'interrupted') acts.push(btn('Select file', () => UP.pick(j.id), 'pri'));
    if (j.status !== 'done') acts.push(btn(j.status === 'failed' ? 'Dismiss' : 'Cancel', () => UP.cancel(j.id), 'del'));
    return el('div', { class: 'uprow ' + j.status },
      el('div', { class: 'upn' }, el('b', { title: j.name }, j.name), el('small', {}, sub)),
      el('div', { class: 'upbar' + (j.status === 'running' && j.size <= BIG_UPLOAD ? ' indet' : ''), role: 'progressbar', 'aria-label': 'Upload progress for ' + j.name, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(p) }, el('i', { style: 'width:' + Math.max(p, j.status === 'running' ? 4 : 0) + '%' })),
      el('div', { class: 'upa' }, ...acts));
  };
  box.replaceChildren(
    el('button', { class: 'uphead', type: 'button', 'aria-expanded': String(!UP.isCollapsed()), onclick: () => UP.toggleCollapsed() }, el('b', {}, title), el('span', {}, UP.isCollapsed() ? 'Show' : 'Hide')),
    ...(UP.isCollapsed() ? [] : list.map(row)));
}
UP.subscribe(renderTray);

function afterRender() {
  applyDisplay();
  const fGroup = document.getElementById('tg-filter'), vGroup = document.getElementById('tg-view');
  if (fGroup && vGroup && !document.getElementById('all-hubs')) {
    const mk = (id, label, fn, title) => { const b = document.createElement('button'); b.id = id; b.type = 'button'; b.className = 'select-visible tool'; b.textContent = label; b.title = title; b.onclick = fn; return b; };
    fGroup.append(mk('pin-filter', 'Pinned', () => toggleToken('is:pinned'), 'Show only pinned items'),
      mk('week-filter', '7 days', () => toggleToken('date:7d'), 'Show items from the last 7 days'),
      mk('all-hubs', 'All hubs', toggleAllHubs, 'Search every hub, not only this one'));
    vGroup.querySelector('.tg-label').after(mk('view-toggle', 'List view', toggleList, 'Switch between cards and a compact list'));
  }
  const press = (id, on, label) => { const b = document.getElementById(id); if (b) { b.setAttribute('aria-pressed', String(!!on)); b.classList.toggle('on', !!on); if (label) b.textContent = label; } };
  press('view-toggle', DISP.list, DISP.list ? 'Card view' : 'List view');
  press('all-hubs', S.allHubs);
  press('pin-filter', /(^|\s)is:pinned(\s|$)/.test(S.q || ''));
  press('week-filter', /(^|\s)date:7d(\s|$)/.test(S.q || ''));
  const items = [...document.querySelectorAll('#grid .item')];   // roving tabindex so Tab visits the grid once
  const cur = items.find(i => i === document.activeElement) || items[0];
  items.forEach(i => i.tabIndex = i === cur ? 0 : -1);
  renderTray();
}

/* ---------- Keyboard: arrows move between cards, Enter copies, Space previews, X selects, Delete trashes, / searches ---------- */
addEventListener('keydown', e => {
  const t = e.target, typing = t && (t.closest && t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]'));
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.key === '/' && S.view !== 'folders') { e.preventDefault(); $('#q').focus(); return; }
  const card = t && t.closest && t.closest('#grid .item'); if (!card) return;
  const items = [...document.querySelectorAll('#grid .item')], i = items.indexOf(card);
  const go = n => { const x = items[Math.max(0, Math.min(items.length - 1, n))]; if (x) { items.forEach(y => y.tabIndex = -1); x.tabIndex = 0; x.focus(); x.scrollIntoView({ block: 'nearest' }); } };
  const click = sel => { const b = card.querySelector(sel); if (b) b.click(); };
  if (e.target !== card) return;   // let buttons / links inside a card behave normally
  if (['ArrowDown', 'ArrowRight'].includes(e.key)) { e.preventDefault(); go(i + 1); }
  else if (['ArrowUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); go(i - 1); }
  else if (e.key === 'Home') { e.preventDefault(); go(0); }
  else if (e.key === 'End') { e.preventDefault(); go(items.length - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); click('.bar .ib.acc'); }
  else if (e.key === ' ') { e.preventDefault(); click('.bar .ib[title="Expand"],.bar .ib[title="Open"],.bar .ib[title="Edit"],.bar .ib[title="Download"]'); }
  else if (e.key.toLowerCase() === 'x') { e.preventDefault(); click('.item-select input'); }
  else if (e.key === 'Delete') { e.preventDefault(); click('.bar .ib.del'); }
});

addEventListener('DOMContentLoaded', () => {
  onRender('extras', afterRender);   // runs after every render, however app.js triggers it
  afterRender();
  setTimeout(() => { if (SET && SET.connected) UP.resumeWaiting(); }, 3000);
});
