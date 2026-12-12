// Two-way folder sync between a local folder and Drive > Sync Hub > <folder name>.
// env: { call(payload), cfg(), save(), emit(list), trash(path), dataDir, log(msg, metadata), connected() }
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SKIP = /^(~\$|\.~)|^(thumbs\.db|desktop\.ini)$|\.(synchub-tmp|tmp|part|crdownload)$/i;
const FULL_EVERY = 10 * 60 * 1000;   // safety net: a complete Drive listing at least this often, even when the Changes feed says nothing changed
const SIG_EVERY = 15000;             // while a long run uploads, tell the other computers at most this often
const SMALL = 10e6, CHUNK = 16 * 1024 * 1024;   // up to 10 MB goes in one request; bigger files stream in 16 MB resumable chunks (no size limit)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv', html: 'text/html', zip: 'application/zip', mp4: 'video/mp4', mp3: 'audio/mpeg' };

module.exports = (env) => {
  const watchers = new Map(), timers = new Map(), state = new Map(), pending = new Set(), running = new Set(), dirty = new Set(), retryT = new Map(), own = new Map();
  const tag = (m) => { const s = String(m).replace(/^"[^"]*": /, ''); const hit = [['Drive', /^(asking|Drive listing|synclist)/], ['Manifest', /^manifest/], ['Plan', /^(plan|diff)\b/], ['Scan', /^scan\b/], ['Run', /^run\b/], ['Queue', /^(enqueue|queue|changes during|will retry)/], ['Watch', /^(watch|fs event)/], ['Job', /^(job|upload)\b/], ['Realtime', /^(kick|realtime|safety poll)/]].find((x) => x[1].test(s)); return `[${hit ? hit[0] : 'Folder'}] ${m}`; };
  const T = (m) => { try { env.trace && env.trace(tag(m)); } catch (e) {} };
  const fmt = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  let chain = Promise.resolve(), lastPush = 0, rtOn = false, kickT = null, tick = 0;
  const lastStart = new Map(), kickHard = new Set(), kickSoft = new Map();   // folder id -> when its last run began; folders a realtime signal asked for (hard) or merely mentioned on connect (soft)
  let kickAllHard = false;
  const folders = () => env.cfg().sync.folders;
  const st = (f) => { if (!state.has(f.id)) state.set(f.id, { status: f.paused ? 'paused' : 'idle', msg: '', progress: '' }); return state.get(f.id); };
  const list = () => folders().map((f) => ({ id: f.id, remoteId: f.remoteId, name: f.name, path: f.path, paused: !!f.paused, lastSync: f.lastSync || 0, lastPushAt: f.lastPushAt || 0, lastPullAt: f.lastPullAt || 0, origin: f.origin || '', hist: f.hist || [], conflicts: f.conflicts || [], ...st(f), active: Object.entries(st(f).active || {}) }));
  const push = (force) => { const n = Date.now(); if (!force && n - lastPush < 400) return; lastPush = n; env.emit(list()); };
  const manPath = (f) => path.join(env.dataDir, 'sync', f.id + '.json');
  const loadMan = (f) => { try { return JSON.parse(fs.readFileSync(manPath(f), 'utf8')); } catch (e) { return { files: {} }; } };
  const saveMan = (f, m) => { fs.mkdirSync(path.dirname(manPath(f)), { recursive: true }); const tmp = manPath(f) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(m)); fs.renameSync(tmp, manPath(f)); };

  // A folder keeps its file-system identity when it is renamed or moved on the same drive, so it can be found again.
  const identity = (p) => { try { const s = fs.statSync(p, { bigint: true }); return s.isDirectory() && s.ino ? `${s.dev}:${s.ino}:${s.birthtimeMs}` : ''; } catch (e) { return ''; } };
  function findByIdentity(key, from) {
    const parent = path.dirname(from), dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^[$.]|^node_modules$/.test(e.name)).slice(0, 500).map((e) => path.join(d, e.name)); } catch (e) { return []; } };
    const near = dirs(parent);                                    // renamed in place
    for (const c of near) if (identity(c) === key) return c;
    for (const c of dirs(path.dirname(parent))) if (identity(c) === key) return c;   // moved one level up, or beside its parent
    for (const d of near) for (const c of dirs(d)) if (identity(c) === key) return c; // moved into a neighbouring folder
    return '';
  }
  function relocate(f) {
    const now = identity(f.path);
    if (!f.key) { if (now) { f.key = now; env.save(); } return false; }
    if (now === f.key) return false;
    const found = findByIdentity(f.key, f.path);
    if (found) { env.log(`Folder "${f.name}" was renamed or moved: ${f.path} → ${found}`, { level: 'INFO', kind: 'audit' }); f.path = found; env.save(); return true; }
    if (now) { try { fs.unlinkSync(manPath(f)); } catch (e) {} f.key = now; env.save(); }   // a different folder sits at the old path: merge with it, never delete from it
    return false;
  }
  const overlaps = (p, self) => folders().some((o) => { if (o === self) return false; const inside = (a, b) => { const r = path.relative(a, b); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); }; return inside(o.path, p) || inside(p, o.path); });
  const unlinked = () => env.cfg().sync.unlinked || [];
  const forget = (f) => { try { fs.unlinkSync(manPath(f)); } catch (e) {} };

  function scan(root) {
    const files = new Map(), dirs = new Set();
    (function walk(d, rel) {
      let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { T(`scan: cannot read folder ${d}: ${e.code || e.message}`); return; }
      for (const e of es) {
        if (SKIP.test(e.name) || e.isSymbolicLink()) continue;
        const r = rel + e.name, full = path.join(d, e.name);
        if (e.isDirectory()) { dirs.add(r + '/'); walk(full, r + '/'); }
        else if (e.isFile()) { try { const s = fs.statSync(full); files.set(r, { size: s.size, mtime: s.mtimeMs, full }); } catch (x) {} }
      }
    })(root, '');
    T(`scan ${root}: ${files.size} file(s), ${dirs.size} folder(s)`);
    return { files, dirs };
  }
  // Remember what we wrote ourselves (size+mtime, or "gone") so the watcher ignores exactly those events but never a real edit by the user.
  const mine = (p, o) => { own.set(p, { ...o, t: Date.now() }); if (own.size > 2000) for (const [k, v] of own) if (Date.now() - v.t > 30000) own.delete(k); };
  const wrote = (p, full) => { try { const t = fs.statSync(full); mine(p, { size: t.size, mtime: t.mtimeMs }); } catch (e) {} };
  const isOwn = (root, rel) => {
    const o = own.get(rel); if (!o) return false;
    let cur = null; try { cur = fs.statSync(path.join(root, ...rel.split('/'))); } catch (e) {}
    return o.gone ? !cur : o.dir ? !!cur : !!cur && cur.size === o.size && Math.abs(cur.mtimeMs - o.mtime) < 5;
  };


  // The remote side as {R: path -> {path,id,size,updated}, RD: dir path -> id, snap}. `snap` is saved in the manifest with the Changes token,
  // so the next run only asks Drive what changed since then. A full listing happens on the first run, on "Sync now", when the token is
  // rejected, when a folder was renamed/moved on Drive, and at least every FULL_EVERY as a safety net.
  // The link is the Drive folder ID; its name may be anything and is only followed for display.
  const follow = (f, r) => { if (r && r.name && r.name !== f.name) { env.log(`Drive folder "${f.name}" is now named "${r.name}"`, { level: 'INFO', kind: 'audit' }); f.name = r.name; env.save(); } };
  async function remoteTree(f, man, force) {
    const name = f.name, rs = man.r;
    const full = async (why) => {
      T(`"${name}": asking Apps Script for the full Drive listing (synclist) — ${why}`);
      const tl = Date.now(), r = await env.call({ action: 'synclist', id: f.remoteId });
      if (!r || typeof r !== 'object') throw new Error('Drive returned no listing (empty response). Try again.');
      if (r.error) { T(`"${name}": synclist FAILED after ${Date.now() - tl} ms: ${r.error}`); throw new Error(r.error); }
      follow(f, r);
      if (!Array.isArray(r.files)) throw new Error('Drive returned an incomplete listing (no file list). The Apps Script may need redeploying; try Sync now again.');
      T(`"${name}": Drive listing received in ${Date.now() - tl} ms: ${r.files.length} item(s)`);
      const files = {}, dirs = {};
      for (const x of r.files) { if (x.dir) dirs[x.path] = x.id; else files[x.path] = { id: x.id, size: x.size, updated: x.updated }; }
      return { files, dirs, token: r.token || '', lastFull: Date.now() };
    };
    let snap = null, mode = 'full';
    const why = force ? 'manual sync' : !rs || !rs.token ? 'first run' : Date.now() - (rs.lastFull || 0) > FULL_EVERY ? 'periodic safety scan' : '';
    if (!why) {
      const tl = Date.now(), dirById = new Map([[f.remoteId, '']]), fileById = new Map(), files = { ...rs.files }, dirs = { ...rs.dirs };
      for (const [p, id] of Object.entries(dirs)) dirById.set(id, p);
      for (const [p, x] of Object.entries(files)) fileById.set(x.id, p);
      const r = await env.call({ action: 'syncchanges', id: f.remoteId, token: rs.token, dirs: [...dirById.keys()], files: [...fileById.keys()] });
      follow(f, r);
      if (r.error) T(`"${name}": changes call failed (${r.error}) → full listing instead`);
      else if (r.reset || !Array.isArray(r.changes)) T(`"${name}": Drive asked for a full rescan (token expired or too many changes)`);
      else {
        let needFull = false;
        const dropDir = (p) => { for (const k of Object.keys(files)) if (k.startsWith(p)) { fileById.delete(files[k].id); delete files[k]; } for (const k of Object.keys(dirs)) if (k.startsWith(p)) { dirById.delete(dirs[k]); delete dirs[k]; } };
        const dropId = (id) => {
          if (dirById.has(id) && id !== f.remoteId) dropDir(dirById.get(id));
          else if (fileById.has(id)) { const p = fileById.get(id); if (files[p] && files[p].id === id) delete files[p]; fileById.delete(id); }
        };
        for (const c of r.changes) {
          if (c.gone) { dropId(c.id); continue; }
          const par = (c.parents || []).find((x) => dirById.has(x));
          if (par === undefined) { dropId(c.id); continue; }
          const base = dirById.get(par);
          if (c.dir) { if (dirById.get(c.id) !== base + c.name + '/') { needFull = true; break; } continue; }   // folder renamed/moved on Drive: simplest to rescan
          const p = base + c.name, old = fileById.get(c.id);
          if (old !== undefined && old !== p && files[old] && files[old].id === c.id) delete files[old];
          files[p] = { id: c.id, size: c.size, updated: c.updated }; fileById.set(c.id, p);
        }
        for (const st of needFull ? [] : (r.subtrees || [])) {   // folders that appeared: their listing comes with them
          const par = (st.parents || []).find((x) => dirById.has(x));
          if (par === undefined || dirById.has(st.id)) continue;
          const base = dirById.get(par) + st.name + '/';
          dirs[base] = st.id; dirById.set(st.id, base);
          for (const x of st.items) { if (x.dir) { dirs[base + x.path] = x.id; dirById.set(x.id, base + x.path); } else { files[base + x.path] = { id: x.id, size: x.size, updated: x.updated }; fileById.set(x.id, base + x.path); } }
        }
        if (needFull) T(`"${name}": a folder was renamed or moved on Drive → full listing`);
        else {
          snap = { files, dirs, token: r.token, lastFull: rs.lastFull || 0 }; mode = 'delta';
          T(`"${name}": Drive changes received in ${Date.now() - tl} ms: ${r.changes.length} change(s), ${(r.subtrees || []).length} new folder(s); now ${Object.keys(files).length} file(s), ${Object.keys(dirs).length} folder(s)`);
        }
      }
    }
    if (!snap) snap = await full(why || 'fallback');
    const R = new Map(), RD = new Map();
    for (const [p, x] of Object.entries(snap.files)) R.set(p, { path: p, ...x });
    for (const [p, id] of Object.entries(snap.dirs)) RD.set(p, id);
    return { R, RD, snap, mode };
  }

  async function run(f, force) {
    const s = st(f); s.status = 'syncing'; s.msg = ''; s.error = ''; s.fails = []; s.active = {}; s.pendingDels = []; s.retryAt = 0; s.progress = ''; s.errors = 0; push(true);
    const t0 = Date.now(), why = force ? 'manual' : 'automatic'; lastStart.set(f.id, t0);
    let touched = false, lastSig = 0;   // touched: this run changed Drive, so other computers should hear about it (once, with this folder's id)
    const signal = (final) => { if (!touched || (!final && Date.now() - lastSig < SIG_EVERY)) return; lastSig = Date.now(); const p = env.call({ action: 'syncdone', id: f.remoteId }); if (final) return p.catch(() => {}); p.catch(() => {}); };
    T(`run START folder="${f.name}" (${why}) path=${f.path} remoteId=${f.remoteId} lastSync=${f.lastSync ? new Date(f.lastSync).toISOString() : 'never'}`);
    const tally = { up: [], down: [], conflict: [], dellocal: [], delremote: [], mkdir: [], delremotedir: [] };
    let firstErr = '';
    const loc = (p) => path.join(f.path, ...p.split('/'));
    try {
      relocate(f);
      if (!fs.existsSync(f.path)) throw new Error('Folder not found on this computer. Use “Locate folder” to point to it.');
      const man = loadMan(f), M = man.files, K = new Set(man.dirs || []);
      T(`"${f.name}": manifest loaded: ${Object.keys(M).length} file(s), ${K.size} folder(s) known from last sync`);
      const rem = await remoteTree(f, man, force), R = rem.R, RD = rem.RD;
      const { files: L, dirs: LD } = scan(f.path), jobs = [], dels = [], dirDels = [], createdRemote = new Set(), goneRemote = new Set();
      for (const p of new Set([...R.keys(), ...L.keys(), ...Object.keys(M)])) {
        const l = L.get(p), rr = R.get(p), m = M[p];
        const lc = l && (!m || l.size !== m.size || Math.abs(l.mtime - m.mtime) > 1);   // any edit counts, even one that keeps the size
        const rc = rr && (!m || rr.updated !== m.rup);
        if (l && rr) {
          if (!m && l.size === rr.size) { M[p] = { size: l.size, mtime: l.mtime, rid: rr.id, rup: rr.updated }; continue; }
          if (lc && rc) { jobs.push({ t: 'conflict', p, l, rr }); T(`diff ${p}: CONFLICT (changed locally and on Drive)`); } else if (lc) { jobs.push({ t: 'up', p, l }); T(`diff ${p}: modified locally (size ${m ? m.size + '→' : ''}${l.size}) → upload`); } else if (rc) { jobs.push({ t: 'down', p, rr }); T(`diff ${p}: changed on Drive → download`); }
        } else if (l) { if (m && !lc) { dels.push({ t: 'dellocal', p }); T(`diff ${p}: deleted on Drive → delete local copy`); } else { jobs.push({ t: 'up', p, l }); T(`diff ${p}: new locally → upload`); } }
        else if (rr) { if (m && !rc) { dels.push({ t: 'delremote', p, rr }); T(`diff ${p}: deleted locally → delete on Drive`); } else { jobs.push({ t: 'down', p, rr }); T(`diff ${p}: new on Drive → download`); } }
        else delete M[p];
      }
      // Folders: new ones (even empty) go both ways; a folder removed on one side is removed on the other once nothing new is inside it.
      const mk = [];
      for (const [d] of RD) {
        if (LD.has(d)) continue;
        const inside = [...R].filter(([p]) => p.startsWith(d));
        const untouched = inside.every(([p, rr]) => M[p] && rr.updated === M[p].rup);
        if (K.has(d) && untouched) dirDels.push({ t: 'delremotedir', p: d, id: RD.get(d) });   // (sorted deepest-first below)   // you deleted it here
        else { fs.mkdirSync(loc(d), { recursive: true }); LD.add(d); }                           // new on another device (or has new files)
      }
      for (const d of [...LD].sort((a, b) => a.length - b.length)) if (!RD.has(d) && !K.has(d)) mk.push({ t: 'mkdir', p: d });   // new local folder
      jobs.unshift(...mk); dirDels.sort((a, b) => b.p.length - a.p.length);
      T(`"${f.name}": plan: ${jobs.length} job(s) [${['up', 'down', 'conflict', 'mkdir'].map((t) => t + '=' + jobs.filter((j) => j.t === t).length).join(' ')}], ${dels.length} deletion(s), ${dirDels.length} folder deletion(s); local=${L.size} drive=${R.size}`);
      if (!force && dels.length > Math.max(10, Object.keys(M).length * 0.5)) {
        s.msg = `Skipped ${dels.length} deletions because that looks unusual. Press Review to check them.`; s.pendingDels = dels.map((d) => (d.t === 'dellocal' ? 'On this computer: ' : 'On Drive: ') + d.p); dels.length = 0; dirDels.length = 0;
      }
      const up = async (p, l) => {
        const ext = path.extname(p).slice(1).toLowerCase(), mime = MIME[ext] || 'application/octet-stream';
        if (l.size <= SMALL) {
          const x = await env.call({ action: 'syncput', id: f.remoteId, path: p, b64: fs.readFileSync(l.full).toString('base64'), mime });
          if (x.error) throw new Error(x.error);
          M[p] = { size: l.size, mtime: l.mtime, rid: x.id, rup: x.updated }; touched = true; return;
        }
        const b = await env.call({ action: 'syncbegin', id: f.remoteId, path: p, size: l.size, mime });
        if (b.error) throw new Error(b.error);
        const fd = fs.openSync(l.full, 'r'); let pos = 0, fid = '';
        try {
          while (pos < l.size) {
            const n = Math.min(CHUNK, l.size - pos), buf = Buffer.alloc(n);
            if (fs.readSync(fd, buf, 0, n, pos) !== n) throw new Error('file changed while uploading; will retry');
            let x;
            for (let a = 0; a < 4; a++) {
              if (a) T(`upload ${p}: chunk at ${pos} retry #${a}`);
              x = await env.call({ action: 'upchunk', quiet: true, session: b.session, b64: buf.toString('base64'), start: pos, total: l.size });
              if (!x.error) break; await sleep(1500 * (a + 1));
            }
            if (x.error) throw new Error(x.error);
            pos += n; if (x.done) fid = x.fid;
            if (p in s.active) s.active[p] = Math.round(pos / l.size * 100);
            s.progress = `${done}/${all.length} · ${Math.round(pos / l.size * 100)}% of ${path.basename(p)}`; push();
          }
        } finally { fs.closeSync(fd); }
        if (!fid) throw new Error('Drive did not confirm the upload');
        const st2 = await env.call({ action: 'syncstat', fid });
        if (st2.error) throw new Error(st2.error);
        M[p] = { size: l.size, mtime: l.mtime, rid: fid, rup: st2.updated }; touched = true;
      };
      const down = async (p, rr) => {
        const full = loc(p); fs.mkdirSync(path.dirname(full), { recursive: true });
        if (rr.size <= SMALL) {
          const x = await env.call({ action: 'file', fid: rr.id });
          if (x.error) throw new Error(x.error);
          fs.writeFileSync(full + '.synchub-tmp', Buffer.from(x.b64, 'base64'));
        } else {
          const fd = fs.openSync(full + '.synchub-tmp', 'w'); let pos = 0;
          try {
            while (pos < rr.size) {
              let x;
              for (let a = 0; a < 4; a++) { x = await env.call({ action: 'filerange', fid: rr.id, start: pos, end: Math.min(pos + CHUNK, rr.size) }); if (!x.error) break; await sleep(1500 * (a + 1)); }
              if (x.error) throw new Error(x.error);
              const buf = Buffer.from(x.b64, 'base64'); if (!buf.length) throw new Error('Drive returned an empty slice');
              fs.writeSync(fd, buf); pos += buf.length;
              if (p in s.active) s.active[p] = Math.round(pos / rr.size * 100);
              s.progress = `${done}/${all.length} · ${Math.round(pos / rr.size * 100)}% of ${path.basename(p)}`; push();
            }
          } finally { fs.closeSync(fd); }
        }
        fs.renameSync(full + '.synchub-tmp', full);
        const t = fs.statSync(full); M[p] = { size: t.size, mtime: t.mtimeMs, rid: rr.id, rup: rr.updated }; mine(p, { size: t.size, mtime: t.mtimeMs });
      };
      const doJob = async (j) => {
        const tj = Date.now(); T(`job START ${j.t} ${j.p}${j.l ? ' (' + fmt(j.l.size) + ')' : j.rr ? ' (' + fmt(j.rr.size || 0) + ')' : ''}`);
        if (j.t === 'up' || j.t === 'down' || j.t === 'conflict') { s.active[j.p] = 0; push(); }
        try { await doJob0(j); delete s.active[j.p]; T(`job OK ${j.t} ${j.p} in ${Date.now() - tj} ms`); } catch (e) { delete s.active[j.p]; T(`job FAIL ${j.t} ${j.p} after ${Date.now() - tj} ms: ${e.message}`); throw e; }
      };
      const doJob0 = async (j) => {
        if (j.t === 'up') await up(j.p, j.l);
        else if (j.t === 'down') await down(j.p, j.rr);
        else if (j.t === 'conflict') {
          const ext = path.extname(j.p), cn = `${j.p.slice(0, j.p.length - ext.length)} (conflict ${new Date().toISOString().slice(0, 10)})${ext}`;
          fs.renameSync(loc(j.p), loc(cn)); mine(j.p, { gone: true }); wrote(cn, loc(cn)); const t = fs.statSync(loc(cn));
          await up(cn, { size: t.size, mtime: t.mtimeMs, full: loc(cn) }); await down(j.p, j.rr);
          f.conflicts = [...(f.conflicts || []), { p: j.p, cn, t: Date.now() }].slice(-30);
        } else if (j.t === 'mkdir') { const x = await env.call({ action: 'syncmkdir', id: f.remoteId, path: j.p }); if (x.error) throw new Error(x.error); createdRemote.add(j.p); touched = true; }
        else if (j.t === 'delremotedir') { const x = await env.call({ action: 'syncdel', fid: j.id }); if (x.error) throw new Error(x.error); goneRemote.add(j.p); touched = true; for (const k of Object.keys(M)) if (k.startsWith(j.p)) delete M[k]; }
        else if (j.t === 'dellocal') { await env.trash(loc(j.p)); mine(j.p, { gone: true }); delete M[j.p]; }
        else if (j.t === 'delremote') { const x = await env.call({ action: 'syncdel', fid: j.rr.id }); if (x.error) throw new Error(x.error); delete M[j.p]; touched = true; }
      };
      const all = [...jobs, ...dels]; let i = 0, done = 0, saved = Date.now();
      const checkpoint = () => { if (Date.now() - saved < 2000) return; saved = Date.now(); try { saveMan(f, man); } catch (e) { T(`manifest checkpoint failed: ${e.message}`); } };   // finished files survive a quit or crash
      s.nUp = jobs.filter((j) => j.t === 'up' || j.t === 'mkdir').length + dels.filter((j) => j.t === 'delremote' || j.t === 'delremotedir').length; s.nDown = jobs.filter((j) => j.t === 'down').length + dels.filter((j) => j.t === 'dellocal').length;
      const pool = async (list) => {
        i = 0;
        await Promise.all(Array.from({ length: 3 }, async () => {
          while (i < list.length && !f.paused) {
            const j = list[i++];
            try { await doJob(j); tally[j.t].push(j.p); } catch (e) {
              s.errors++; if (!firstErr) firstErr = e.message;
              if (s.fails.length < 20) s.fails.push({ path: j.p, action: j.t, msg: e.message });
              const verb = { mkdir: 'create the Drive folder', delremotedir: 'delete the Drive folder', up: 'upload', down: 'download', conflict: 'resolve a conflict for', dellocal: 'delete the local copy of', delremote: 'delete the Drive copy of' }[j.t];
              env.log(`Folder "${f.name}": could not ${verb} "${j.p}" — ${e.message}`, { level: 'ERROR' });
            }
            s.progress = `${++done}/${all.length}`; push(); signal(false); checkpoint();
          }
        }));
      };
      await pool(all);
      if (!s.errors && !f.paused) { all.push(...dirDels); await pool(dirDels); }
      // a folder that was deleted on another device: remove our (now empty) copy, deepest first
      for (const d of [...LD].sort((a, b) => b.length - a.length)) if (!RD.has(d) && K.has(d) && !createdRemote.has(d)) { try { fs.rmdirSync(loc(d)); mine(d.slice(0, -1), { gone: true }); LD.delete(d); } catch (e) {} }
      man.dirs = [...new Set([...LD, ...RD.keys(), ...createdRemote])].filter((d) => fs.existsSync(loc(d)) && (RD.has(d) || createdRemote.has(d)) && !goneRemote.has(d));
      man.r = rem.snap;   // remote snapshot + Changes token as of the start of this run; our own changes show up in the next delta
      saveMan(f, man); f.lastSync = Date.now();
      { const nUp = tally.up.length + tally.mkdir.length + tally.delremote.length + tally.delremotedir.length, nDown = tally.down.length + tally.dellocal.length + tally.conflict.length;   // push = local → Drive, pull = Drive → local
        if (!nUp && !nDown && !(f.hist || []).length) f.hist = [{ t: f.lastSync, push: 0, pull: 0, linked: true, files: [L.size || LD.size ? 'already identical on both sides' : 'empty folder'] }];
        if (nUp || nDown) { f.hist = [{ t: f.lastSync, push: nUp, pull: nDown, files: [...tally.up.slice(0, 30).map((p) => '↑ ' + p), ...tally.down.slice(0, 30).map((p) => '↓ ' + p), ...tally.delremote.slice(0, 10).map((p) => '− ' + p), ...tally.dellocal.slice(0, 10).map((p) => '× ' + p)] }, ...(f.hist || [])].slice(0, 25); if (nUp) f.lastPushAt = f.lastSync; if (nDown) f.lastPullAt = f.lastSync; } }
      env.save();
      await signal(true);
      T(`"${f.name}": manifest saved (${Object.keys(M).length} file(s)); errors=${s.errors}`);
      s.status = f.paused ? 'paused' : s.errors ? 'error' : 'idle'; s.active = {};
      if (s.errors) { s.error = firstErr; s.msg = `${s.errors} item(s) failed — ${firstErr}. Retrying automatically.`; }
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (!all.length && !s.errors && !s.msg) {
        env.log(`Folder "${f.name}" checked (${why}) — already up to date, ${L.size} local file(s) · ${secs} s`, { level: 'INFO', kind: 'ping' });
      } else {
        const parts = [['uploaded to Drive', tally.up], ['downloaded from Drive', tally.down], ['conflict copies kept', tally.conflict], ['deleted locally (to Recycle Bin)', tally.dellocal], ['deleted on Drive', tally.delremote], ['folders created on Drive', tally.mkdir], ['folders deleted on Drive', tally.delremotedir]].filter(([, a]) => a.length);
        const head = `Folder "${f.name}" synced (${why}) in ${secs} s: ${parts.map(([l, a]) => `${a.length} ${l}`).join(', ') || 'no file changes'}${s.errors ? `, ${s.errors} failed` : ''}`;
        const detail = parts.map(([l, a]) => `${l[0].toUpperCase() + l.slice(1)}:\n${a.slice(0, 25).map((p) => '  • ' + p).join('\n')}${a.length > 25 ? `\n  … and ${a.length - 25} more` : ''}`).join('\n');
        env.log(head + (s.msg ? `\nNote: ${s.msg}` : '') + (detail ? '\n' + detail : ''), { level: s.errors || s.msg ? 'WARN' : 'INFO' });
      }
    } catch (e) { T(`run ABORTED folder="${f.name}" after ${Date.now() - t0} ms: ${e.stack || e.message}`); s.status = 'error'; s.msg = e.message; s.error = e.message; env.log(`Folder "${f.name}" sync failed (${why}): ${e.message}`, { level: 'ERROR' }); }
    T(`run END folder="${f.name}" status=${s.status} errors=${s.errors} in ${Date.now() - t0} ms`);
    s.progress = ''; push(true);
  }

  function enqueue(f, force) {
    if (f.paused || !env.connected()) { T(`enqueue "${f.name}" skipped: ${f.paused ? 'folder paused' : 'not connected to Apps Script'}`); return; }
    if (running.has(f.id)) { dirty.add(f.id); T(`enqueue "${f.name}": sync already running, marked dirty (will rerun)`); return; }
    if (pending.has(f.id) && !force) { T(`enqueue "${f.name}": already queued`); return; }
    T(`enqueue "${f.name}" queued (${force ? 'forced' : 'normal'})`);
    pending.add(f.id);
    chain = chain.then(async () => {
      pending.delete(f.id); running.add(f.id);
      try { await run(f, force); } finally { running.delete(f.id); }
      clearTimeout(retryT.get(f.id));
      if (dirty.delete(f.id)) { T(`"${f.name}": changes during sync → running again`); enqueue(f); }
      else if (st(f).status === 'error') { T(`"${f.name}": will retry in 30 s`); st(f).retryAt = Date.now() + 30000; retryT.set(f.id, setTimeout(() => enqueue(f), 30000)); push(true); }   // failed files are retried every 30 s
    }).catch((e) => { T(`queue error: ${e && e.stack || e}`); });
  }
  function unwatch(f) { const w = watchers.get(f.id); if (w) { try { w.close(); } catch (e) {} watchers.delete(f.id); } }
  function watch(f) {
    unwatch(f);
    if (f.paused || !fs.existsSync(f.path)) { T(`watch not started "${f.name}": ${f.paused ? 'paused' : 'folder missing: ' + f.path}`); return; }
    try {
      T(`watch START "${f.name}" ${f.path}`);
      const w = fs.watch(f.path, { recursive: true }, (ev, name) => {
        if (name && SKIP.test(path.basename(String(name)))) { T(`fs event ignored (temp/system file) ${ev} ${name}`); return; }
        const rel = name ? String(name).split(path.sep).join('/') : '';
        if (rel && isOwn(f.path, rel)) { T(`fs event ignored (our own write) ${ev} ${rel}`); return; }                                    // our own download/delete, not a user edit
        T(`fs event "${f.name}": ${ev} ${rel || '(unknown file)'}${running.has(f.id) ? ' [sync running → rerun after]' : ' → sync in 800 ms'}`);
        if (running.has(f.id)) { dirty.add(f.id); return; }                      // changed mid-sync: do another pass right after
        clearTimeout(timers.get(f.id)); timers.set(f.id, setTimeout(() => enqueue(f), 800));
      });
      w.on('error', (e) => { T(`watch ERROR "${f.name}": ${e && e.message}`); }); watchers.set(f.id, w);
    } catch (e) { env.log(`Folder "${f.name}": live change watching is off (${e.message}); it will still sync every minute`, { level: 'WARN' }); }
  }
  const find = (id) => folders().find((f) => f.id === id);

  return {
    list,
    // Realtime signal. info = {f: changed Drive folder id or '', s: device that made the change, t: server time, initial: first event after connecting}.
    // f set -> only that folder is queued. f empty -> anything may have changed, queue all. Our own signals are ignored (the run that made them already knows).
    // The snapshot Firebase sends on connecting only queues folders that are not already syncing/queued and have not run since that signal was written.
    kick(info) {
      info = info || {};
      let ids = null;
      if (info.f) {
        const hit = folders().filter((x) => x.remoteId === info.f);
        if (!hit.length) { T(`kick ignored: signal is for a Drive folder that is not synced on this computer`); return; }
        if (info.s && info.s === env.deviceId) { T(`kick ignored: signal for "${hit[0].name}" came from this computer`); return; }
        ids = hit.map((x) => x.id);
      }
      const target = ids || folders().map((x) => x.id);
      for (const id of target) { if (info.initial) kickSoft.set(id, info.t || 0); else kickHard.add(id); }
      T(`kick: realtime signal${info.initial ? ' (connect snapshot)' : ''} → ${ids ? 'folder ' + folders().filter((x) => ids.includes(x.id)).map((x) => `"${x.name}"`).join(', ') : 'all folders'}, checking in 300 ms`);
      clearTimeout(kickT);
      kickT = setTimeout(() => {
        const hard = [...kickHard], soft = [...kickSoft]; kickHard.clear(); kickSoft.clear();
        for (const id of hard) { const x = find(id); if (x) enqueue(x); }
        for (const [id, t] of soft) {
          const x = find(id); if (!x || hard.includes(id)) continue;
          if (running.has(id) || pending.has(id)) { T(`"${x.name}": connect snapshot skipped (already syncing)`); continue; }
          if (t && (lastStart.get(id) || 0) >= t) { T(`"${x.name}": connect snapshot skipped (synced after that change)`); continue; }
          enqueue(x);
        }
      }, 300);
    },
    setRealtime(on) { rtOn = !!on; T(`realtime state = ${rtOn ? 'connected (safety poll every 5 min)' : 'disconnected (poll every 30 s)'}`); },
    init() {
      T(`init: ${folders().length} folder(s) configured: ${folders().map((f) => f.name + (f.paused ? ' [paused]' : '')).join(', ') || '(none)'}`);
      folders().forEach((f) => { relocate(f); watch(f); enqueue(f); });
      setInterval(() => { for (const f of folders()) if (!f.paused && !running.has(f.id) && identity(f.path) !== f.key && relocate(f)) { watch(f); enqueue(f); push(true); } }, 5000);   // follow renames within seconds
      setInterval(() => { if (rtOn && ++tick % 10) return; T(`safety poll tick (realtime ${rtOn ? 'on' : 'off'})`); folders().forEach((f) => enqueue(f)); }, 30000);   // safety net: every 30 s, or every 5 min while realtime (instant push) is connected
    },
    async add(p, pairName, remoteId, origin) {   // pairName: the Drive › Sync Hub folder to share; the same name on every computer = the same synced folder
      if (!p || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) return { error: 'Not a folder' };
      pairName = typeof pairName === 'string' ? pairName.trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) : '';
      const n = path.resolve(p), rel = (a, b) => path.relative(a, b);
      for (const o of folders()) {
        const a = rel(o.path, n), b = rel(n, o.path);
        if (a === '' || (!a.startsWith('..') && !path.isAbsolute(a)) || (!b.startsWith('..') && !path.isAbsolute(b))) return { error: 'That folder overlaps one that is already synced' };
      }
      let name = pairName || path.basename(n) || 'Folder';
      if (remoteId && folders().some((o) => o.remoteId === remoteId)) return { error: 'That Drive folder is already synced on this computer' };
      T(`add: ${n} as "${name}" remoteId=${remoteId || '(by name)'}`);
      const r = await env.call(remoteId ? { action: 'syncensure', fid: remoteId, name } : { action: 'syncensure', name });
      if (r.error) return { error: r.error };
      if (folders().some((o) => o.remoteId === r.id)) return { error: 'That Drive folder is already linked on this computer' };
      name = r.name || name;
      env.cfg().sync.unlinked = unlinked().filter((u) => u.remoteId !== r.id);
      const f = { id: crypto.randomUUID(), key: identity(n), path: n, name, remoteId: r.id, paused: false, lastSync: 0, origin: origin || (remoteId ? 'pull' : 'push'), hist: [] };
      folders().push(f); env.save(); watch(f); enqueue(f, true); push(true);
      env.log(`Added sync folder "${name}" (${n}) → Drive › Sync Hub › ${name}${pairName ? ' (paired with the existing Drive folder)' : ''}`, { level: 'INFO', kind: 'audit' });
      return { ok: true, id: f.id };
    },
    retryFailed() { folders().forEach((f) => { if (st(f).status === 'error') enqueue(f, true); }); },
    now(id) { const f = find(id); if (f) { env.log(`Requested "Sync now" for folder "${f.name}"`, { level: 'INFO', kind: 'audit' }); enqueue(f, true); } },
    pause(id, on) { const f = find(id); if (!f) return; env.log(`${on ? 'Paused' : 'Resumed'} syncing for folder "${f.name}"`, { level: 'INFO', kind: 'audit' }); f.paused = !!on; st(f).status = on ? 'paused' : 'idle'; on ? unwatch(f) : (watch(f), enqueue(f)); env.save(); push(true); },
    remove(id) { const f = find(id); if (!f) return; env.log(`Stopped syncing folder "${f.name}" (${f.path}); local and Drive files were kept`, { level: 'INFO', kind: 'audit' }); unwatch(f); env.cfg().sync.folders = folders().filter((x) => x !== f); env.cfg().sync.unlinked = [{ remoteId: f.remoteId, name: f.name, path: f.path }, ...unlinked().filter((u) => u.remoteId !== f.remoteId)].slice(0, 20); state.delete(id); try { fs.unlinkSync(manPath(f)); } catch (e) {} env.save(); push(true); },
    pathOf(id) { const f = find(id); return f && f.path; },
    unlinked: () => unlinked().filter((u) => !folders().some((f) => f.remoteId === u.remoteId)),
    // Point a link at another folder on this computer. A different folder is merged both ways, so nothing is deleted.
    relink(id, p) {
      const f = find(id); if (!f) return { error: 'Folder not found' };
      if (running.has(id)) return { error: 'This folder is syncing. Try again in a moment.' };
      const n = path.resolve(p), key = identity(n);
      if (!fs.existsSync(n) || !fs.statSync(n).isDirectory()) return { error: 'Not a folder' };
      if (overlaps(n, f)) return { error: 'That folder overlaps one that is already synced' };
      if (!key || key !== f.key) forget(f);
      f.path = n; f.key = key; env.save(); env.log(`Folder "${f.name}" is now linked to ${n}`, { level: 'INFO', kind: 'audit' });
      watch(f); enqueue(f, true); push(true); return { ok: true };
    },
    // Point a local folder at another Drive folder. Also merged both ways.
    remap(id, remoteId, name) {
      const f = find(id); if (!f) return { error: 'Folder not found' };
      if (running.has(id)) return { error: 'This folder is syncing. Try again in a moment.' };
      if (folders().some((o) => o !== f && o.remoteId === remoteId)) return { error: 'That Drive folder is already linked on this computer' };
      forget(f); f.remoteId = remoteId; f.name = name; f.hist = []; f.conflicts = []; env.save();
      env.log(`${f.path} is now linked to Drive folder "${name}"`, { level: 'INFO', kind: 'audit' });
      enqueue(f, true); push(true); return { ok: true };
    },
    async renameRemote(id, name) {
      const f = find(id); name = String(name || '').trim().slice(0, 120); if (!f || !name) return { error: 'Give the folder a name' };
      const r = await env.call({ action: 'drename', id: f.remoteId, name });
      if (r.error) return { error: r.error };
      follow(f, { name }); push(true); return { ok: true };
    },
    renameLocal(id, name) {
      const f = find(id); name = String(name || '').trim().replace(/[\\/:*?"<>|]/g, '_'); if (!f || !name || /^\.+$/.test(name)) return { error: 'Give the folder a name' };
      if (running.has(id)) return { error: 'This folder is syncing. Try again in a moment.' };
      const to = path.join(path.dirname(f.path), name);
      if (to !== f.path && fs.existsSync(to) && identity(to) !== identity(f.path)) return { error: 'A folder with that name already exists' };
      unwatch(f);
      try { fs.renameSync(f.path, to); } catch (e) { watch(f); return { error: e.message }; }
      env.log(`Renamed folder on this computer: ${f.path} → ${to}`, { level: 'INFO', kind: 'audit' });
      f.path = to; f.key = identity(to); env.save(); watch(f); push(true); return { ok: true };
    },
    // Local files of one synced folder, each with its sync state, for the Files tab.
    files(id, rel) {
      const f = find(id); if (!f) return { error: 'Folder not found' };
      const parts = String(rel || '').split('/').filter(Boolean);
      if (parts.includes('..')) return { error: 'Invalid path' };
      const M = loadMan(f).files, s = st(f), bad = new Set((s.fails || []).map((x) => x.path));
      try {
        const items = fs.readdirSync(path.join(f.path, ...parts), { withFileTypes: true }).filter((e) => !SKIP.test(e.name) && !e.isSymbolicLink()).map((e) => {
          const p = [...parts, e.name].join('/');
          if (e.isDirectory()) return { name: e.name, path: p, dir: true };
          let x; try { x = fs.statSync(path.join(f.path, ...parts, e.name)); } catch (err) { return null; }
          const m = M[p], same = m && m.size === x.size && Math.abs(m.mtime - x.mtimeMs) <= 1;
          return { name: e.name, path: p, size: x.size, mtime: x.mtimeMs, rid: m && m.rid, state: bad.has(p) ? 'err' : p in (s.active || {}) ? 'busy' : same ? 'ok' : 'wait' };
        }).filter(Boolean);
        return { items: items.sort((a, b) => !!b.dir - !!a.dir || a.name.localeCompare(b.name, undefined, { numeric: true })) };
      } catch (e) { return { error: e.message }; }
    },
    // A conflict keeps both versions: `p` holds the other computer's, `cn` holds this computer's.
    async resolve(id, cn, choice) {
      const f = find(id), c = f && (f.conflicts || []).find((x) => x.cn === cn);
      if (!c) return { error: 'That conflict was already handled' };
      if (running.has(f.id)) return { error: 'This folder is syncing. Try again in a moment.' };
      const loc = (p) => path.join(f.path, ...p.split('/'));
      try {
        if (choice === 'mine') { if (!fs.existsSync(loc(c.cn))) return { error: 'Your copy is no longer there' }; if (fs.existsSync(loc(c.p))) await env.trash(loc(c.p)); fs.renameSync(loc(c.cn), loc(c.p)); }
        else if (choice === 'theirs' && fs.existsSync(loc(c.cn))) await env.trash(loc(c.cn));
      } catch (e) { return { error: e.message }; }
      f.conflicts = f.conflicts.filter((x) => x !== c); env.save();
      env.log(`Folder "${f.name}": conflict on "${c.p}" resolved (${choice === 'mine' ? 'kept mine' : choice === 'theirs' ? 'kept theirs' : 'kept both'})`, { level: 'INFO', kind: 'audit' });
      enqueue(f); push(true); return { ok: true };
    },
  };
};
