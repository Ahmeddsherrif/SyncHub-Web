/** Sync Hub backend. Deploy as Web app: Execute as "Me", access "Anyone". */
// Passcode: NOT stored in this file. Set it in Project Settings > Script Properties (property name: PASSCODE).
const FOLDER_NAME = 'Sync Hub';    // Drive folder created automatically in My Drive.
const MISPLACED_HUB_ = 'Misplaced';

const P = () => PropertiesService.getScriptProperties();

function folder_() {
  const id = P().getProperty('FID');
  if (id) {
    try { return DriveApp.getFolderById(id); }
    catch (e) {
      console.error('Could not open the configured Sync Hub folder ID: ' + e);
      throw new Error('The saved Sync Hub folder ID could not be opened. Moving the folder in Drive does not change its ID. Check that the FID script property is correct and that the deployment owner still has access.');
    }
  }
  const f = DriveApp.createFolder(FOLDER_NAME);
  P().setProperty('FID', f.getId());
  return f;
}
function loadIndex_() {
  const id = P().getProperty('IID');
  if (id) { try { return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString()); } catch (e) {} }
  const f = folder_().createFile('index.json', '', 'application/json');
  P().setProperty('IID', f.getId());
  const d = { items: [], cats: ['General'] };
  f.setContent(JSON.stringify(d));
  return d;
}
function saveIndex_(d) {
  DriveApp.getFileById(P().getProperty('IID')).setContent(JSON.stringify(d));
  P().setProperty('VER', String(Date.now()));
}
const TRASH_RETENTION_MS_ = 30 * 24 * 60 * 60 * 1000;
function activeItems_(d) { return d.items.filter(i => !i.deletedAt); }
function trashList_(d) { return { ver: ver_(), items: d.items.filter(i => i.deletedAt) }; }
function trashItemFiles_(it, trashed) {
  const files = [it.fid, it.tid].filter(Boolean).map(id => DriveApp.getFileById(id)), changed = [];
  try {
    files.forEach(file => { file.setTrashed(trashed); changed.push(file); });
  } catch (e) {
    changed.reverse().forEach(file => { try { file.setTrashed(!trashed); } catch (rollbackError) { console.error('Could not roll back file trash state: ' + rollbackError); } });
    throw e;
  }
}
function permanentlyDeleteFile_(id) {
  const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), {
    method: 'delete',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status >= 200 && status < 300 || status === 404) return;
  throw new Error('Google Drive could not permanently delete a trashed file (HTTP ' + status + '): ' + response.getContentText());
}
function permanentlyDeleteFiles_(ids) {   // one parallel round-trip per 40 files instead of one call per file
  const token = ScriptApp.getOAuthToken();
  for (let i = 0; i < ids.length; i += 40) {
    const reqs = ids.slice(i, i + 40).map(id => ({ url: 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), method: 'delete', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }));
    UrlFetchApp.fetchAll(reqs).forEach(r => {
      const st = r.getResponseCode();
      if (!(st >= 200 && st < 300 || st === 404)) throw new Error('Google Drive could not permanently delete a trashed file (HTTP ' + st + '): ' + r.getContentText());
    });
  }
}
function pruneTrash_(d) {
  const cutoff = Date.now() - TRASH_RETENTION_MS_, before = d.items.length;
  d.items = d.items.filter(i => !i.deletedAt || i.deletedAt >= cutoff);
  if (d.items.length !== before) saveIndex_(d);
}
const ver_ = () => P().getProperty('VER') || '0';

/* ---------- Realtime push (Firebase Realtime Database) ----------
   After every successful change we write a tiny {v, t} marker to Firebase. Devices keep a streaming
   connection open on that one path and fetch the real data the moment it changes. No data is stored in Firebase.
   Script properties: RTDB_URL (e.g. https://myproj-default-rtdb.firebaseio.com), optional RTDB_SECRET. */
// Folder-sync mutations (syncput/syncmkdir/syncdel and their chunks) are quiet: the client sends ONE 'syncdone' per run, which signals with that folder's id,
// so other computers fetch once, after the run, and only the folder that changed.
const NO_SIGNAL_ = /^(ping|rtinfo|rtconfig|file|filerange|list|trashlist|dlist|dpaths|syncensure|synclist|syncchanges|syncput|syncdel|syncmkdir|syncbegin|syncstat|upbegin|upchunk|upstatus|upcancel|logs)$/;
function rtCfg_() {
  const url = (P().getProperty('RTDB_URL') || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\//.test(url)) return null;
  let key = P().getProperty('RTKEY');
  if (!key) { key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); P().setProperty('RTKEY', key); }
  return { url: url, key: key, secret: P().getProperty('RTDB_SECRET') || '' };
}
// Lets the apps set the realtime database from Settings (instead of editing script properties by hand). Needs the passcode like everything else.
function rtConfig_(b) {
  const props = P(), raw = String(b.url || '').trim();
  if (!raw) { props.deleteProperty('RTDB_URL'); props.deleteProperty('RTDB_SECRET'); props.deleteProperty('RTPW'); return { ok: true, url: '' }; }
  const m = /^(https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:firebaseio\.com|firebasedatabase\.app))\/?$/i.exec(raw);
  if (!m) throw new Error('That does not look like a Firebase Realtime Database URL (it ends in firebaseio.com or firebasedatabase.app).');
  // The "Realtime database password" becomes the private channel name (SHA-256 of it), so only people who know it can listen. No Firebase secret needed.
  const url = m[1].toLowerCase(), pw = String(b.password || ''), secret = '';
  let key = props.getProperty('RTKEY');
  if (pw) {
    if (pw.length < 12 || pw.length > 200 || /[.$#\[\]\/\u0000-\u001f\u007f]/.test(pw)) throw new Error('The realtime database password must be 12 to 200 characters and cannot contain . $ # [ ] / (Firebase does not allow them in a key).');
    key = pw;
  } else if (!key) key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const r = UrlFetchApp.fetch(url + '/sig/' + encodeURIComponent(key) + '.json', { method: 'put', contentType: 'application/json', payload: JSON.stringify({ v: ver_(), t: Date.now() }), muteHttpExceptions: true });
  const code = r.getResponseCode();
  const needsKey = code === 401 || code === 403;
  if (!needsKey && code >= 300) throw new Error('Firebase test write failed (HTTP ' + code + '). Check the database URL.');
  props.setProperty('RTDB_URL', url); props.setProperty('RTKEY', key);
  if (pw) props.setProperty('RTPW', '1');
  props.deleteProperty('RTDB_SECRET');
  return { ok: true, url: url, key: key, needsKey: needsKey };
}
function signal_(extra) {
  try {
    const body = JSON.stringify({ v: ver_(), t: Date.now(), f: (extra && extra.f) || '', s: (extra && extra.s) || '' });   // f = changed folder-sync root (empty = anything may have changed), s = who made the change
    const c = rtCfg_();
    if (!c) { console.log('[Realtime] signal_: realtime not configured, skipping'); return; }
    console.log('[Realtime] signal_: PUT to ' + c.url + '/sig/<key>.json auth=' + (c.secret ? 'yes' : 'no'));
    const r = UrlFetchApp.fetch(c.url + '/sig/' + encodeURIComponent(c.key) + '.json' + (c.secret ? '?auth=' + encodeURIComponent(c.secret) : ''), {
      method: 'put', contentType: 'application/json', payload: body, muteHttpExceptions: true
    });
    console.log('[Realtime] signal_: Firebase answered HTTP ' + r.getResponseCode());
    if (r.getResponseCode() >= 300) console.error('Realtime signal failed: HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  } catch (err) { console.error('Realtime signal failed: ' + err); }
}
function doPost(e) {
  const t0_ = Date.now();
  const res = route_(e);
  try {
    const bb_ = JSON.parse(e.postData.contents), bd_ = res.getContent();
    console.log('[API] doPost action=' + bb_.action + ' reqBytes=' + e.postData.contents.length + ' respBytes=' + bd_.length + ' ok=' + !/^\{"error"/.test(bd_) + (/^\{"error"/.test(bd_) ? ' error=' + bd_.slice(0, 200) : '') + ' ms=' + (Date.now() - t0_));
  } catch (err_) { console.log('[API] doPost could not log request: ' + err_); }
  try {
    const b = JSON.parse(e.postData.contents), body = res.getContent();
    // upload chunks only announce themselves once the file is complete (the final "upload"/"upchunk" result has done:true)
    const done = b.action === 'upchunk' && !b.quiet && /"done":true/.test(body);
    const f = b.action === 'syncdone' && typeof b.id === 'string' ? b.id : '', src = typeof b.src === 'string' ? b.src.slice(0, 64) : '';
    if ((done || !NO_SIGNAL_.test(b.action)) && !/^\{"error"/.test(body)) signal_({ f: f, s: src });
  } catch (err) {}
  return res;
}

function doGet() { return out_({ ok: true, msg: 'Sync Hub is running.' }); }

function authorizeExternalRequests() {
  let response;
  try {
    response = UrlFetchApp.fetch('https://www.google.com/generate_204');
  } catch (e) {
    if (/permissions are not sufficient|authorization is required/i.test(String(e))) {
      throw new Error('Enable the appsscript.json manifest in Project Settings and add https://www.googleapis.com/auth/script.external_request to oauthScopes. Save, then run authorizeExternalRequests again. Original error: ' + e);
    }
    throw e;
  }
  if (response.getResponseCode() !== 204) {
    throw new Error('External-request authorization check failed (HTTP ' + response.getResponseCode() + ').');
  }
  return 'External-request authorization is active.';
}

function actionLabel_(action) {
  const labels = {
    ping: 'check the connection',
    file: 'download the file',
    list: 'load snippets',
    trashlist: 'load trash',
    add: 'save the snippet',
    upload: 'upload the file',
    upbegin: 'start the large upload',
    upchunk: 'upload a file chunk',
    upstatus: 'check the upload progress',
    upcancel: 'cancel the upload',
    filerange: 'download part of the file',
    update: 'update the snippet',
    bulkupdate: 'update selected snippets',
    bulkdel: 'move selected snippets to trash',
    del: 'move the snippet to trash',
    restore: 'restore the snippet',
    trashpurge: 'permanently delete selected trash items',
    addcat: 'create the hub',
    renamecat: 'rename the hub',
    delcat: 'delete the hub',
    dlist: 'list Drive files',
    dpaths: 'find attachment locations',
    dbulkmove: 'move selected attachments',
    dmkdir: 'create the Drive folder',
    drename: 'rename the Drive item',
    dtrash: 'move the Drive item to trash',
    dupload: 'upload the Drive file',
    dmove: 'move the Drive item',
    dwrite: 'save the Drive file',
    syncensure: 'prepare the sync folder',
    synclist: 'list synced files',
    syncchanges: 'fetch Drive changes for the synced folder',
    syncdone: 'announce a finished folder sync',
    syncput: 'upload the synced file',
    syncbegin: 'start a large synced upload',
    syncstat: 'check the synced file',
    syncmkdir: 'create the synced folder',
    syncdel: 'delete the synced file'
  };
  return labels[action] || 'complete the request';
}

function errorResponse_(err, action) {
  const id = Utilities.getUuid().slice(0, 8);
  const detail = String(err && err.message ? err.message : err).replace(/\s+/g, ' ').slice(0, 300);
  const lower = detail.toLowerCase();
  let explanation = detail || 'No additional error details were provided.';

  if (/urlfetchapp\.fetch|script\.external_request/.test(lower)) {
    explanation = 'The Apps Script manifest must include https://www.googleapis.com/auth/script.external_request. Enable appsscript.json in Project Settings, add the scope, save, run authorizeExternalRequests() and approve access, then deploy a new web-app version.';
  } else if (/authorization is required|not authorized|permission|access denied|insufficient authentication scopes/.test(lower)) {
    explanation = 'Google authorization is missing or expired. Open the Apps Script project, review its requested permissions, and authorize it again.';
  } else if (/quota|too many times|limit exceeded|rate limit/.test(lower)) {
    explanation = 'A Google service usage limit was reached. Wait a few minutes and try again.';
  } else if (/lock timeout|timed out waiting for.*lock|could not obtain.*lock/.test(lower)) {
    explanation = 'The script is busy with another request. Wait a few seconds and try again.';
  } else if (/service unavailable|temporarily unavailable|internal error|try again later|backend error/.test(lower)) {
    explanation = 'A Google service is temporarily unavailable. Wait a moment and try again.';
  } else if (/file not found|folder not found|requested entity was not found|does not exist/.test(lower)) {
    explanation = 'A required Drive file or folder could not be found. Check that it still exists and that the script account can access it.';
  }

  console.error(JSON.stringify({
    event: 'request_failed',
    reference: id,
    action: action || 'unknown',
    error: String(err && err.stack ? err.stack : err)
  }));

  if (detail === 'Unknown action') {
    return {
      error: `The Apps Script endpoint does not recognize action "${action || '(missing)'}". Confirm the configured web app URL points to this project and its active deployment includes this code.`,
      reference: id
    };
  }

  return {
    error: `Could not ${actionLabel_(action)}. ${explanation} (Reference: ${id})`,
    reference: id
  };
}

function route_(e) {
  let r;
  let action = '';
  try {
    if (!e || !e.postData || typeof e.postData.contents !== 'string') {
      throw new Error('The request body is missing. Update Sync Hub and try again.');
    }
    let b;
    try { b = JSON.parse(e.postData.contents); }
    catch (parseError) { throw new Error('The request body is not valid JSON. Update Sync Hub and try again.'); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) {
      throw new Error('The request must contain a JSON object with an action.');
    }
    action = typeof b.action === 'string' ? b.action : '';
    if (!action) throw new Error('The request is missing its action. Update Sync Hub and try again.');
    const cache = CacheService.getScriptCache(), fails = Number(cache.get('fails') || 0);
    const secret = P().getProperty('PASSCODE');
    if (!secret) return out_({ error: 'Passcode not set. Add a script property named PASSCODE.' });
    // Wrong passcodes are rejected immediately (nothing else runs). The correct passcode always works, so someone who only knows the URL cannot lock you out.
    if (b.pass !== secret) { if (fails < 50) cache.put('fails', String(fails + 1), 600); return out_({ error: fails >= 10 ? 'Too many wrong attempts.' : 'Wrong passcode' }); }
    if (b.action === 'ping') return out_({ ver: ver_() });
    if (b.action === 'rtinfo') { const c = rtCfg_(); return out_(c ? Object.assign({ url: c.url, key: c.key, ver: ver_(), hasSecret: !!c.secret, hasPassword: !!P().getProperty('RTPW') }, b.withSecret && c.secret ? { secret: c.secret } : {}) : { url: '' }); }
    if (b.action === 'rtconfig') return out_(rtConfig_(b));
    if (b.action === 'file') { item_(b.fid); return out_(getFile_(b.fid)); }
    if (b.action === 'upbegin') return out_(upBegin_(b));
    if (b.action === 'upchunk') return out_(upChunk_(b));
    if (b.action === 'upstatus') return out_(upStatus_(b));
    if (b.action === 'upcancel') return out_(upCancel_(b));
    if (b.action === 'filerange') return out_(fileRange_(b));
    if (b.action === 'trashlist') {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const d = loadIndex_();
        pruneTrash_(d);
        return out_(trashList_(d));
      } finally { lock.releaseLock(); }
    }
    if (/^sync(list|ensure|put|del|begin|stat|mkdir|changes|done)$/.test(b.action)) {
      return out_(sync_(b));   // no script-wide lock: it serialized parallel uploads and blocked other devices. Folder creation locks itself.
    }
    if (/^d(list|paths|bulkmove|mkdir|rename|trash|upload|move|write)$/.test(b.action)) {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { return out_(drive_(b)); } finally { lock.releaseLock(); }
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { r = handle_(b); } finally { lock.releaseLock(); }
  } catch (err) { r = errorResponse_(err, action); }
  return out_(r);
}

// Device name sent by each Sync Hub install ("PC", "Laptop", "Phone"…): stamped on new items and kept in a shared audit trail.
function dev_(b) { return String(b.dev || '').replace(/[^\w .\-]/g, '').trim().slice(0, 24) || 'Unknown'; }
function auditLabel_(d, b) {
  const it = typeof b.id === 'string' ? d.items.find(i => i.id === b.id) : null;
  const t = (x) => String((x && (x.comment || x.name || x.title || x.text)) || b.comment || b.name || b.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (b.action === 'bulkdel' || b.action === 'bulkupdate') return (Array.isArray(b.ids) ? b.ids.length : 0) + ' item(s)';
  if (/cat$/.test(b.action)) return t(null);
  return t(it);
}
function audit_(d, b) {
  if (/^(list|trashlist|auditlist)$/.test(b.action)) return;
  if (!d.audit) d.audit = [];
  d.audit.push({ t: Date.now(), dev: dev_(b), a: b.action, n: auditLabel_(d, b), id: typeof b.id === 'string' ? b.id : undefined });
  if (d.audit.length > 1000) d.audit = d.audit.slice(-1000);
}
function dedupe_(d) {   // keep the first copy of any id that ended up twice (older retries); returns true when something was removed
  const seen = {}, n = d.items.length;
  d.items = d.items.filter(i => { if (!i || !i.id) return true; if (seen[i.id]) return false; seen[i.id] = 1; return true; });
  return d.items.length !== n;
}
function handle_(b) {
  const d = loadIndex_();
  const healed = dedupe_(d);
  pruneTrash_(d);
  if (b.action === 'auditlist') return { ver: ver_(), audit: d.audit || [] };
  if (!((b.action === 'add' || b.action === 'upload') && typeof b.id === 'string' && d.items.some(x => x.id === b.id))) audit_(d, b);   // saved together with the change itself (every mutating case below calls saveIndex_)
  switch (b.action) {
    case 'list': if (healed) saveIndex_(d); break;
    case 'trashlist': return trashList_(d);
    case 'add': {
      const it = { id: (typeof b.id === 'string' && b.id.length < 80) ? b.id : Utilities.getUuid(),
        type: ['text', 'rich', 'page'].indexOf(b.type) > -1 ? b.type : 'text', text: b.text || '', cat: b.cat || 'General', ts: Date.now(), dev: dev_(b) };
      if (typeof b.html === 'string') it.html = b.html;      // rich messages and pages
      if (typeof b.title === 'string') it.title = b.title;   // pages
      if (typeof b.comment === 'string') it.comment = b.comment.slice(0, 120);
      if (typeof b.lang === 'string') it.lang = b.lang.slice(0, 40);
      if (b.pinned === true) it.pinned = true;
      if (typeof b.ts === 'number' && isFinite(b.ts) && b.ts > 0) it.ts = b.ts;
      if (d.items.some(x => x.id === it.id)) break;   // a retried or queued send of the same snippet: already saved, never add twice
      d.items.unshift(it);
      saveIndex_(d); break;
    }
    case 'upload': {
      let f;
      if (typeof b.fid === 'string' && b.fid) {          // large file already streamed into the Hub folder via upbegin/upchunk
        f = DriveApp.getFileById(b.fid);
        if (!inHub_(f)) throw new Error('Outside the Sync Hub folder');
      } else f = folder_().createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime || 'application/octet-stream', b.name));
      let tid;
      if (b.thumb) tid = thumbs_().createFile(Utilities.newBlob(Utilities.base64Decode(b.thumb), 'image/jpeg', 't_' + f.getId() + '.jpg')).getId();
      const it = { id: (typeof b.id === 'string' && b.id.length < 80) ? b.id : Utilities.getUuid(),
        type: b.type === 'image' || b.type === 'file' ? b.type : (b.mime || '').indexOf('image/') === 0 ? 'image' : 'file',
        name: b.name, mime: b.mime, size: f.getSize(), fid: f.getId(), tid: tid, cat: b.cat || 'General', ts: Date.now(), dev: dev_(b) };
      if (typeof b.comment === 'string') it.comment = b.comment.slice(0, 120);
      if (typeof b.lang === 'string') it.lang = b.lang.slice(0, 40);
      if (b.pinned === true) it.pinned = true;
      if (typeof b.ts === 'number' && isFinite(b.ts) && b.ts > 0) it.ts = b.ts;
      if (d.items.some(x => x.id === it.id)) { try { if (!b.fid) f.setTrashed(true); } catch (e) {} break; }   // retried upload: keep the first, drop the extra file
      d.items.unshift(it);
      saveIndex_(d); break;
    }
    case 'update': {
      const it = d.items.find(i => i.id === b.id && !i.deletedAt);
      // Metadata only: moving to another hub changes it.cat in the index. Drive files are not copied, re-uploaded or downloaded.
      if (b.patch && Object.prototype.hasOwnProperty.call(b.patch, 'cat') && (typeof b.patch.cat !== 'string' || d.cats.indexOf(b.patch.cat) < 0)) throw new Error('Invalid hub');
      if (it) { Object.assign(it, b.patch); saveIndex_(d); }
      break;
    }
    case 'bulkupdate': {
      if (!Array.isArray(b.ids) || b.ids.length > 200 || !b.patch || typeof b.patch !== 'object') throw new Error('Invalid bulk update');
      if (Object.prototype.hasOwnProperty.call(b.patch, 'cat') && (typeof b.patch.cat !== 'string' || d.cats.indexOf(b.patch.cat) < 0)) throw new Error('Invalid hub');
      if (Object.prototype.hasOwnProperty.call(b.patch, 'pinned') && typeof b.patch.pinned !== 'boolean') throw new Error('Invalid pin setting');
      const patch = {};
      if (Object.prototype.hasOwnProperty.call(b.patch, 'cat')) patch.cat = b.patch.cat;
      if (Object.prototype.hasOwnProperty.call(b.patch, 'pinned')) patch.pinned = b.patch.pinned;
      if (!Object.keys(patch).length) throw new Error('No supported bulk changes provided');
      d.items.forEach(it => { if (!it.deletedAt && b.ids.indexOf(it.id) > -1) Object.assign(it, patch); });
      saveIndex_(d); break;
    }
    case 'bulkdel': {
      if (!Array.isArray(b.ids) || b.ids.length > 200) throw new Error('Invalid bulk delete');
      const targets = d.items.filter(it => !it.deletedAt && b.ids.indexOf(it.id) > -1), moved = [];
      try { targets.forEach(it => { trashItemFiles_(it, true); moved.push(it); }); }
      catch (e) {
        moved.reverse().forEach(it => { try { trashItemFiles_(it, false); } catch (rollbackError) { console.error('Could not roll back bulk trash state: ' + rollbackError); } });
        throw e;
      }
      const now = Date.now(); targets.forEach(it => { it.deletedAt = now; });
      saveIndex_(d); break;
    }
    case 'del': {
      const it = d.items.find(x => x.id === b.id && !x.deletedAt);
      if (it) {
        trashItemFiles_(it, true); it.deletedAt = Date.now(); saveIndex_(d);
      }
      break;
    }
    case 'restore': {
      const it = d.items.find(x => x.id === b.id && x.deletedAt);
      if (it) {
        trashItemFiles_(it, false);
        if (d.cats.indexOf(it.cat) < 0) {
          if (d.cats.indexOf(MISPLACED_HUB_) < 0) d.cats.push(MISPLACED_HUB_);
          it.cat = MISPLACED_HUB_;
        }
        delete it.deletedAt;
        saveIndex_(d);
      }
      break;
    }
    case 'trashpurge': {
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 200 ||
          b.ids.some(id => typeof id !== 'string' || !id || id.length > 80)) {
        throw new Error('Invalid permanent-delete selection');
      }
      const ids = Array.from(new Set(b.ids));
      const targets = d.items.filter(it => it.deletedAt && ids.indexOf(it.id) > -1);
      if (targets.length !== ids.length) throw new Error('Some selected items are no longer in Trash. Reload Trash and try again.');
      permanentlyDeleteFiles_(targets.reduce((a, it) => a.concat([it.fid, it.tid].filter(Boolean)), []));
      const purged = targets.map(it => it.id);
      d.items = d.items.filter(it => purged.indexOf(it.id) < 0);
      saveIndex_(d);
      return { ver: ver_(), items: activeItems_(d), cats: d.cats, purged: purged };
    }
    case 'addcat': if (b.name && d.cats.indexOf(b.name) < 0) { d.cats.push(b.name); saveIndex_(d); } break;
    case 'renamecat': {          // a Hub is a category: rename it and move its items along
      if (!b.from || !b.to || d.cats.indexOf(b.from) < 0) break;
      if (d.cats.indexOf(b.to) > -1) return { error: 'A hub with that name already exists' };
      d.cats = d.cats.map(c => c === b.from ? b.to : c);
      d.items.forEach(i => { if (i.cat === b.from) i.cat = b.to; });
      saveIndex_(d); break;
    }
    case 'delcat': {             // delete active items but preserve trashed items for later restore
      if (b.purge) {
        d.items = d.items.filter(i => {
          if (i.cat !== b.name || i.deletedAt) return true;
          if (i.fid) { try { DriveApp.getFileById(i.fid).setTrashed(true); } catch (e) {} }
          if (i.tid) { try { DriveApp.getFileById(i.tid).setTrashed(true); } catch (e) {} }
          return false;
        });
      }
      d.cats = d.cats.filter(c => c !== b.name);
      d.items.forEach(i => { if (i.cat === b.name && !i.deletedAt) i.cat = d.cats[0] || ''; });
      saveIndex_(d); break;
    }
    default: throw new Error('Unknown action');
  }
  return { ver: ver_(), items: activeItems_(d), cats: d.cats };
}

function getFile_(fid) {
  const f = DriveApp.getFileById(fid), blob = f.getBlob();
  return { b64: Utilities.base64Encode(blob.getBytes()), mime: blob.getContentType(), name: f.getName() };
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- Drive browser (limited to the Sync Hub root folder) ---------- */
function inRoot_(x) {
  const rid = folder_().getId();
  if (x.getId() === rid) return true;
  let cur = x;
  for (let i = 0; i < 40; i++) {
    const ps = cur.getParents();
    if (!ps.hasNext()) return false;
    cur = ps.next();
    if (cur.getId() === rid) return true;
  }
  return false;
}
function item_(id) {            // file or folder, must live inside the root
  let x = null;
  try { x = DriveApp.getFileById(id); } catch (e) { x = null; }
  // getFileById can hand back a folder's ID as a "file" without getFiles/getFolders: always return a real Folder for folders.
  if (!x || x.getMimeType() === 'application/vnd.google-apps.folder') x = DriveApp.getFolderById(id);
  if (!inRoot_(x)) throw new Error('Outside the Sync Hub folder');
  return x;
}
function isInside_(folder, id) { // is `folder` equal to or nested under folder `id`?
  let cur = folder;
  for (let i = 0; i < 40; i++) {
    if (cur.getId() === id) return true;
    const ps = cur.getParents();
    if (!ps.hasNext()) return false;
    cur = ps.next();
  }
  return false;
}
function pathTo_(f, rid) {      // [{id,name}] from the root down to f, or null if f is not inside the root (one walk, used for both the check and the breadcrumbs)
  const path = [];
  let c = f;
  for (let i = 0; i < 40; i++) {
    if (c.getId() === rid) { path.unshift({ id: rid, name: 'Sync Hub' }); return path; }
    path.unshift({ id: c.getId(), name: c.getName() });
    const ps = c.getParents();
    if (!ps.hasNext()) return null;
    c = ps.next();
  }
  return null;
}
function drive_(b) {
  const root = folder_(), rid = root.getId();
  const at = id => (!id || id === rid) ? root : DriveApp.getFolderById(id);
  const cur = at(b.action === 'dlist' ? (b.cur || b.id) : b.cur), path = pathTo_(cur, rid);   // dlist: open the folder asked for (cur or id)
  if (!path) throw new Error('Outside the Sync Hub folder');
  switch (b.action) {
    case 'dpaths': {
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 200 ||
          b.ids.some(id => typeof id !== 'string' || !id || id.length > 200)) {
        throw new Error('Invalid attachment selection');
      }
      const locations = {};
      Array.from(new Set(b.ids)).forEach(id => {
        const file = item_(id);
        if (typeof file.getMimeType !== 'function') throw new Error('Only files have attachment locations');
        const parents = file.getParents();
        if (!parents.hasNext()) throw new Error('The attachment has no parent folder in Sync Hub');
        const path = pathTo_(parents.next(), rid);
        if (!path) throw new Error('Outside the Sync Hub folder');
        locations[id] = path.map(part => part.name);
      });
      return { locations: locations };
    }
    case 'dmkdir': cur.createFolder(b.name); break;
    case 'drename': if (!b.name) throw new Error('Name required'); item_(b.id).setName(b.name); break;
    case 'dwrite': {
      if (typeof b.text !== 'string') throw new Error('File contents are required');
      const f = item_(b.id);
      if (typeof f.setContent !== 'function') throw new Error('Only files can be edited');
      const name = f.getName(), mime = f.getMimeType();
      if (!/^text\//i.test(mime) && !/^application\/(?:json|javascript|xml|yaml|x-yaml|sql)$/i.test(mime) &&
          !/\.(?:jsonc?|mjs|cjs|jsx?|tsx?|html?|xhtml|xml|svg|vue|svelte|css|scss|less|pyw?|java|c|h|hh|hpp|hxx|cc|cpp|cxx|mm|cs|go|rs|kt|kts|swift|php|rb|sql|sh|bash|zsh|bat|cmd|ps1|psm1|psd1|yaml|yml|toml|ini|conf|env|md|markdown|txt|log|csv|tsv|diff|patch|rst|graphql|gql|proto|properties|gradle|makefile|dockerfile|r|lua|dart|pl|pm|groovy|ex|exs|clj|cljs)$/i.test(name)) {
        throw new Error('Only text files can be edited');
      }
      if (/^application\/vnd\.google-apps\./i.test(mime)) throw new Error('Google Docs files must be edited in Google Drive');
      updateDriveContent_(f.getId(), Utilities.newBlob(b.text, mime || 'text/plain').getBytes(), mime || 'text/plain');
      break;
    }
    case 'dtrash': { if (b.id === rid) throw new Error('Cannot delete the root'); item_(b.id).setTrashed(true); break; }
    case 'dmove': {
      const x = item_(b.id), to = at(b.to);
      if (!pathTo_(to, rid)) throw new Error('Outside the Sync Hub folder');
      if (isInside_(to, b.id)) throw new Error('Cannot move a folder into itself');
      x.moveTo(to); break;
    }
    case 'dbulkmove': {
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 100 ||
          b.ids.some(id => typeof id !== 'string' || !id || id.length > 200)) {
        throw new Error('Invalid attachment selection');
      }
      const ids = Array.from(new Set(b.ids));
      if (ids.length !== b.ids.length) throw new Error('Duplicate attachments in selection');
      const to = at(b.to);
      if (!pathTo_(to, rid)) throw new Error('Outside the Sync Hub folder');
      const files = ids.map(id => {
        const file = item_(id);
        if (typeof file.getMimeType !== 'function') throw new Error('Only files can be moved as attachments');
        const parents = file.getParents();
        if (!parents.hasNext()) throw new Error('An attachment has no parent folder in Sync Hub');
        const parent = parents.next();
        if (!pathTo_(parent, rid)) throw new Error('Outside the Sync Hub folder');
        return { id: id, file: file, parent: parent };
      });
      const moved = [];
      try {
        files.forEach(entry => {
          if (entry.parent.getId() !== to.getId()) {
            entry.file.moveTo(to);
            moved.push(entry);
          }
        });
      } catch (e) {
        const rollbackFailures = [];
        moved.reverse().forEach(entry => {
          try { entry.file.moveTo(entry.parent); }
          catch (rollbackError) {
            rollbackFailures.push(entry.id);
            console.error('Could not roll back attachment move for ' + entry.id + ': ' + rollbackError);
          }
        });
        if (rollbackFailures.length) throw new Error('Bulk move failed and some files could not be moved back: ' + rollbackFailures.join(', '));
        throw e;
      }
      return { moved: ids };
    }
    case 'dupload': if (b.fid) break; else cur.createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime || 'application/octet-stream', b.name)); break;
  }
  const folders = [], files = [];
  const fi = cur.getFolders();
  while (fi.hasNext()) { const x = fi.next(); if (cur.getId() === rid && x.getName() === '.thumbs') continue; folders.push({ id: x.getId(), name: x.getName(), updated: x.getLastUpdated().getTime() }); }
  const gi = cur.getFiles();
  while (gi.hasNext()) {
    const x = gi.next();
    if (cur.getId() === rid && x.getName() === 'index.json') continue;
    files.push({ id: x.getId(), name: x.getName(), mime: x.getMimeType(), size: x.getSize(), updated: x.getLastUpdated().getTime() });
  }
  return { id: cur.getId(), path, folders, files };
}


/* ---------- Large uploads: resumable session, relayed in chunks (no size limit) ---------- */
function inHub_(file) {
  const rid = folder_().getId(), ps = file.getParents();
  while (ps.hasNext()) { if (pathTo_(ps.next(), rid) !== null) return true; }
  return false;
}
function upBegin_(b) {
  if (!b.name || typeof b.name !== 'string') throw new Error('File name required');
  const root = folder_(), rid = root.getId();
  const parent = (!b.parent || b.parent === rid) ? root : DriveApp.getFolderById(b.parent);
  if (!pathTo_(parent, rid)) throw new Error('Outside the Sync Hub folder');
  const mime = b.mime || 'application/octet-stream';
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'post', contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({ name: b.name, mimeType: mime, parents: [parent.getId()] }),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(Number(b.size) || 0) },
    muteHttpExceptions: true
  });
  const code = r.getResponseCode(), h = r.getHeaders(), loc = h['Location'] || h['location'];
  if (code !== 200 || !loc) throw new Error('Drive refused the upload (HTTP ' + code + '): ' + r.getContentText().slice(0, 200));
  return { session: loc };
}
function upChunk_(b) {
  if (typeof b.session !== 'string' || b.session.indexOf('https://www.googleapis.com/upload/drive/') !== 0) throw new Error('Invalid upload session');
  const bytes = Utilities.base64Decode(b.b64), start = Number(b.start), total = Number(b.total);
  const r = UrlFetchApp.fetch(b.session, {
    method: 'put', contentType: 'application/octet-stream', payload: bytes,
    headers: { 'Content-Range': 'bytes ' + start + '-' + (start + bytes.length - 1) + '/' + total },
    muteHttpExceptions: true
  });
  const code = r.getResponseCode();
  if (code === 308) return { done: false };
  if (code === 200 || code === 201) return { done: true, fid: JSON.parse(r.getContentText()).id };
  throw new Error('Drive upload failed (HTTP ' + code + '): ' + r.getContentText().slice(0, 200));
}

function upSession_(b) {
  if (typeof b.session !== 'string' || b.session.indexOf('https://www.googleapis.com/upload/drive/') !== 0) throw new Error('Invalid upload session');
  return b.session;
}
function upStatus_(b) {          // where does Drive think this resumable upload is? (used to resume after a dropped chunk or restart)
  const total = Number(b.total);
  const r = UrlFetchApp.fetch(upSession_(b), { method: 'put', contentType: 'application/octet-stream', payload: '', headers: { 'Content-Range': 'bytes */' + total }, muteHttpExceptions: true });
  const code = r.getResponseCode(), h = r.getHeaders();
  if (code === 308) { const rg = h['Range'] || h['range'], m = rg && /bytes=0-(\d+)/.exec(rg); return { done: false, next: m ? Number(m[1]) + 1 : 0 }; }
  if (code === 200 || code === 201) return { done: true, fid: JSON.parse(r.getContentText()).id };
  throw new Error('Drive upload failed (HTTP ' + code + '): ' + r.getContentText().slice(0, 200));
}
function upCancel_(b) {
  UrlFetchApp.fetch(upSession_(b), { method: 'delete', muteHttpExceptions: true });
  return { ok: true };
}
function fileRange_(b) {         // one 16 MB slice of a big file, so downloads have no size limit either
  const f = item_(b.fid), start = Number(b.start), end = Number(b.end);
  if (!(end > start)) throw new Error('Invalid range');
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(b.fid) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + start + '-' + (end - 1) }, muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code !== 206 && !(code === 200 && end >= f.getSize())) throw new Error('Drive download failed (HTTP ' + code + ')');
  return { b64: Utilities.base64Encode(r.getContent()), total: f.getSize(), mime: f.getMimeType(), name: f.getName() };
}

function thumbs_() {
  const r = folder_(), it = r.getFoldersByName('.thumbs');
  return it.hasNext() ? it.next() : r.createFolder('.thumbs');
}

function updateDriveContent_(id, bytes, mime) {
  const response = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(id) + '?uploadType=media', {
    method: 'patch',
    contentType: mime || 'application/octet-stream',
    payload: bytes,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error('Drive could not save a new file revision (HTTP ' + status + '): ' + response.getContentText());
}

/* ---------- Folder sync (desktop app) ---------- */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function ensurePath_(cur, parts) {
  parts.forEach(p => {
    let it = cur.getFoldersByName(p);
    cur = it.hasNext() ? it.next() : withLock_(() => { const again = cur.getFoldersByName(p); return again.hasNext() ? again.next() : cur.createFolder(p); });
  });
  return cur;
}
function syncAuth_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }
function sync_(b) {
  const root = folder_();
  switch (b.action) {
    case 'syncensure': {            // find or create Sync Hub/<name>, or (fid) pair with any existing folder inside Sync Hub
      if (b.fid) { const x = item_(b.fid); if (typeof x.getMimeType === 'function') throw new Error('That is a file, not a folder'); console.log('[Folder] syncensure: pairing with existing folder ' + x.getName()); return { id: x.getId(), name: x.getName() }; }
      if (!b.name || !String(b.name).trim()) throw new Error('No folder name was given');
      return { id: ensurePath_(root, [String(b.name)]).getId() };
    }
    case 'synclist': { const x = item_(b.id); const token = startToken_(); return { files: listTree_(b.id), token: token, name: x.getName() }; }   // token first: anything changing during the listing shows up in the next changes call
    case 'syncchanges': { const x = item_(b.id); return Object.assign(changes_(b), { name: x.getName() }); }   // name: devices follow a rename on Drive
    case 'syncdone': { item_(b.id); return { ok: true }; }                 // doPost turns this into a realtime signal that names the folder
    case 'syncmkdir': return { id: ensurePath_(item_(b.id), String(b.path || '').split('/').filter(Boolean)).getId() };
    case 'syncput': {               // update in place so Drive keeps the file's revision history
      const parts = b.path.split('/'), name = parts.pop();
      const cur = ensurePath_(item_(b.id), parts);
      const old = cur.getFilesByName(name);
      const matches = [];
      while (old.hasNext()) {
        const file = old.next();
        if (file.getMimeType().indexOf('application/vnd.google-apps.') !== 0) matches.push(file);
      }
      const mime = b.mime || 'application/octet-stream', bytes = Utilities.base64Decode(b.b64);
      let f;
      if (matches.length) {
        f = matches.shift();
        updateDriveContent_(f.getId(), bytes, mime);
        matches.forEach(file => file.setTrashed(true));
      } else f = cur.createFile(Utilities.newBlob(bytes, mime, name));
      return { id: f.getId(), updated: f.getLastUpdated().getTime(), size: f.getSize() };
    }
    case 'syncbegin': {             // big files: start a resumable upload for Sync Hub/<folder>/<path> (chunks go through "upchunk")
      const parts = b.path.split('/'), name = parts.pop();
      const cur = ensurePath_(item_(b.id), parts);
      const old = cur.getFilesByName(name);
      let ex = null;
      while (old.hasNext() && !ex) { const file = old.next(); if (file.getMimeType().indexOf('application/vnd.google-apps.') !== 0) ex = file; }
      const mime = b.mime || 'application/octet-stream';
      const headers = Object.assign(syncAuth_(), { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(Number(b.size) || 0) });
      const r = ex
        ? UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(ex.getId()) + '?uploadType=resumable&fields=id', { method: 'patch', contentType: 'application/json; charset=UTF-8', payload: '{}', headers: headers, muteHttpExceptions: true })
        : UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', { method: 'post', contentType: 'application/json; charset=UTF-8', payload: JSON.stringify({ name: name, mimeType: mime, parents: [cur.getId()] }), headers: headers, muteHttpExceptions: true });
      const h = r.getHeaders(), loc = h['Location'] || h['location'];
      if (r.getResponseCode() !== 200 || !loc) throw new Error('Drive refused the upload (HTTP ' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
      return { session: loc };
    }
    case 'syncstat': { const x = item_(b.fid); return { updated: x.getLastUpdated().getTime(), size: x.getSize() }; }
    case 'syncdel': item_(b.fid).setTrashed(true); return { ok: true };
  }
  throw new Error('Unknown action');
}
// Lists a whole synced folder with the Drive API: one request per folder (up to 1000 entries each, folders in parallel)
// instead of three Apps Script calls per file, so big folders list in seconds and stay far below the 6-minute limit.
function listTree_(rootId) {
  const out = [], hdr = syncAuth_();
  const url = (id, token) => 'https://www.googleapis.com/drive/v3/files?pageSize=1000&fields=' + encodeURIComponent('nextPageToken,files(id,name,mimeType,size,modifiedTime)') +
    '&q=' + encodeURIComponent("'" + id + "' in parents and trashed=false") + (token ? '&pageToken=' + encodeURIComponent(token) : '');
  let level = [{ id: rootId, prefix: '' }];
  while (level.length) {
    const next = [];
    const take = (res, f) => {
      if (res.getResponseCode() !== 200) throw new Error('Drive could not list a folder (HTTP ' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200));
      const j = JSON.parse(res.getContentText());
      (j.files || []).forEach(x => {
        if (x.mimeType === 'application/vnd.google-apps.folder') { out.push({ path: f.prefix + x.name + '/', id: x.id, dir: true }); next.push({ id: x.id, prefix: f.prefix + x.name + '/' }); }
        else if (x.mimeType.indexOf('application/vnd.google-apps') === 0) return;   // Docs/Sheets can't be mirrored as files
        else out.push({ path: f.prefix + x.name, id: x.id, size: Number(x.size || 0), updated: Date.parse(x.modifiedTime) });
      });
      return j.nextPageToken;
    };
    const resps = UrlFetchApp.fetchAll(level.map(f => ({ url: url(f.id), headers: hdr, muteHttpExceptions: true })));
    resps.forEach((res, i) => {
      let tok = take(res, level[i]);
      while (tok) tok = take(UrlFetchApp.fetch(url(level[i].id, tok), { headers: hdr, muteHttpExceptions: true }), level[i]);
    });
    level = next;
  }
  return out;
}

/* ---------- Drive Changes feed: what changed since the last run, instead of listing the whole tree ---------- */
const GFOLDER_ = 'application/vnd.google-apps.folder';
function startToken_() {
  try {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/changes/startPageToken?supportsAllDrives=false', { headers: syncAuth_(), muteHttpExceptions: true });
    return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).startPageToken || '' : '';
  } catch (e) { return ''; }
}
// b: { id: synced root, token, dirs: [folder ids the device knows], files: [file ids the device knows] }.
// The feed covers the whole Drive, so only changes that touch the synced tree are returned: an item inside a known folder, or an item the device already knows (moved/trashed/removed).
// A brand-new folder is listed in full (its contents may have come along with it without producing changes of their own).
// {reset:true} tells the device to do a full listing (token expired, or too many changes).
function changes_(b) {
  const hdr = syncAuth_(), dirsK = {}, known = {};
  (b.dirs || []).forEach(i => { dirsK[i] = 1; known[i] = 1; });
  (b.files || []).forEach(i => { known[i] = 1; });
  dirsK[b.id] = 1; known[b.id] = 1;
  const base = 'https://www.googleapis.com/drive/v3/changes?pageSize=1000&includeRemoved=true&restrictToMyDrive=true&spaces=drive&fields=' +
    encodeURIComponent('nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,size,modifiedTime,parents,trashed))') + '&pageToken=';
  const out = [], newDirs = [];
  let tok = String(b.token || ''), next = '', pages = 0;
  while (tok && pages++ < 30) {
    const res = UrlFetchApp.fetch(base + encodeURIComponent(tok), { headers: hdr, muteHttpExceptions: true }), code = res.getResponseCode();
    if (code === 400 || code === 404 || code === 410) return { reset: true };
    if (code !== 200) throw new Error('Drive could not list changes (HTTP ' + code + '): ' + res.getContentText().slice(0, 200));
    const j = JSON.parse(res.getContentText());
    (j.changes || []).forEach(c => {
      const id = c.fileId, f = c.file;
      if (c.removed || !f) { if (known[id]) out.push({ id: id, gone: true }); return; }
      const inTree = (f.parents || []).some(p => dirsK[p]);
      if (!inTree && !known[id]) return;                                    // somewhere else in Drive
      if (f.trashed || !inTree) { if (known[id]) out.push({ id: id, gone: true }); return; }   // trashed, or moved out of the synced tree
      if (f.mimeType === GFOLDER_) { if (dirsK[id]) out.push({ id: id, dir: true, name: f.name, parents: f.parents }); else newDirs.push(f); return; }
      if (f.mimeType.indexOf('application/vnd.google-apps') === 0) { if (known[id]) out.push({ id: id, gone: true }); return; }   // Docs/Sheets are not mirrored
      out.push({ id: id, name: f.name, size: Number(f.size || 0), updated: Date.parse(f.modifiedTime), parents: f.parents });
    });
    if (j.nextPageToken) tok = j.nextPageToken; else { next = j.newStartPageToken || ''; tok = ''; }
  }
  if (!next) return { reset: true };
  const subtrees = newDirs.slice(0, 20).map(f => ({ id: f.id, name: f.name, parents: f.parents, items: listTree_(f.id) }));
  if (newDirs.length > 20) return { reset: true };
  return { token: next, changes: out, subtrees: subtrees };
}
