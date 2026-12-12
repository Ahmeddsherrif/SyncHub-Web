document.documentElement.classList.add('web');   // hides every [data-desktop] element (see style.css)
// Browser (GitHub Pages) implementation of the `window.desk` API that preload.js provides in Electron.
// Same UI code, different bridge. Folder sync, tray and startup options are desktop-only.
(function () {
  const KEY = 'synchub.web.settings', LOGKEY = 'synchub.web.logs';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  // Credentials survive reloads and browser restarts. persist() asks the browser not to evict them under storage pressure.
  const keep = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} };
  const store = (o) => {
    const text = JSON.stringify(o);
    try { localStorage.setItem(KEY, text); } catch (e) { throw new Error('This browser blocked saving (private window or storage disabled), so your URL and passcode cannot be remembered.'); }
    if (localStorage.getItem(KEY) !== text) throw new Error('The browser did not keep the saved URL and passcode.');
    keep();
  };
  keep();
  const guessDevice = () => { const u = navigator.userAgent || ''; return /iPhone|Android.*Mobile/i.test(u) ? 'Phone' : /iPad|Tablet|Android/i.test(u) ? 'Tablet' : 'Browser'; };
  const devName = () => String(load().device_name || guessDevice()).replace(/[^\w .\-]/g, '').trim().slice(0, 24) || 'Browser';
  const view = () => { const c = load(); return { device_name: devName(), connected: !!c.url, url: c.url || '', launch_at_startup: false, start_minimized: false, minimize_to_tray: false, close_to_tray: false, enter_to_save: c.enter_to_save !== false, rt_same: !!c.rt_same, startup_shortcut_supported: false, startup_shortcut_exists: false, context_menu: false, log_retention_days: c.log_retention_days === undefined ? 30 : c.log_retention_days }; };
  const logs = () => { try { return JSON.parse(localStorage.getItem(LOGKEY)) || []; } catch (e) { return []; } };
  const log = (message, level, kind) => {
    const l = logs(); l.push({ time: new Date().toISOString(), level: level || 'ERROR', source: 'web', kind: kind || 'request', message: String(message) });
    try { localStorage.setItem(LOGKEY, JSON.stringify(l.slice(-500))); } catch (e) {}
  };
  async function call(payload) {
    const c = load(), action = payload && typeof payload.action === 'string' ? payload.action : 'request';
    if (!c.url) return { error: 'Not connected' };
    const t0 = Date.now();
    try {
      // No Content-Type header => "simple" request, so Apps Script needs no CORS preflight.
      const r = await fetch(c.url, { method: 'POST', body: JSON.stringify({ pass: c.pw, dev: devName(), ...payload }), redirect: 'follow' });
      const text = await r.text(); let data;
      try { data = JSON.parse(text); } catch (e) {
        const html = /^\s*(?:<!doctype\s+html|<html\b)/i.test(text);
        const m = html ? 'Apps Script returned a web page instead of JSON. Check that the saved URL is the deployed web app URL ending in /exec and that access is set to Anyone.' : `Invalid response from Apps Script (HTTP ${r.status}).`;
        log(`POST ${action} failed: ${m}`); return { error: m };
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Apps Script returned an unexpected response.' };
      log(`POST ${action} ${r.status} · ${Date.now() - t0} ms${data.error ? ' · ' + data.error : ''}`, data.error ? 'ERROR' : 'INFO');
      return data;
    } catch (e) { log(`POST ${action} failed: ${e.message}`); return { error: 'Network error: ' + e.message }; }
  }
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  async function preview(fid) {
    if (typeof fid !== 'string' || !fid) return { error: 'Invalid file.' };
    const file = await call({ action: 'file', fid });
    if (file.error) return file;
    if (typeof file.b64 !== 'string') return { error: 'Apps Script did not return file data.' };
    const ext = ((file.name || '').match(/\.[^.]+$/) || [''])[0].toLowerCase();
    try {
      if (ext === '.docx') {
        if (!window.mammoth) await loadScript('https://cdn.jsdelivr.net/npm/mammoth@1.13.1/mammoth.browser.min.js');
        const r = await window.mammoth.convertToHtml({ arrayBuffer: b64ToBytes(file.b64).buffer });
        return { kind: 'document', name: file.name, html: r.value };
      }
      if (ext === '.xlsx' || ext === '.xls') {
        if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
        const X = window.XLSX, wb = X.read(b64ToBytes(file.b64), { type: 'array' }), names = wb.SheetNames.slice(0, 10);
        const sheets = names.map((name) => {
          const sh = wb.Sheets[name], rg = X.utils.decode_range(sh['!ref'] || 'A1');
          const rows = X.utils.sheet_to_json(sh, { header: 1, raw: false, defval: '', range: { s: { r: 0, c: 0 }, e: { r: Math.min(rg.e.r, 99), c: Math.min(rg.e.c, 19) } } }).map((row) => row.map((c) => String(c).slice(0, 500)));
          return { name, rows, truncated: rg.e.r >= 100 || rg.e.c >= 20 };
        });
        return { kind: 'spreadsheet', name: file.name, sheets, truncatedSheets: wb.SheetNames.length > names.length };
      }
    } catch (e) { return { error: 'Preview failed: ' + e.message }; }
    return { kind: 'binary', name: file.name, mime: file.mime || 'application/octet-stream', b64: file.b64 };
  }
  const blobToB64 = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); });
  async function clipRead() {
    if (!navigator.clipboard || !navigator.clipboard.read) { const t = await navigator.clipboard.readText(); return t ? { text: t } : {}; }
    const items = await navigator.clipboard.read(); let text = '', html = '', png = '';
    for (const it of items) {
      if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
      if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
      if (!png && it.types.includes('image/png')) png = await blobToB64(await it.getType('image/png'));
    }
    if ((text && text.trim()) || (html && html.trim())) return { text, html };
    return png ? { png } : {};
  }
  async function clipWrite(o) {
    if (o && o.png) await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([b64ToBytes(o.png)], { type: 'image/png' }) })]);
    else if (o && typeof o.html === 'string') await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([o.html], { type: 'text/html' }), 'text/plain': new Blob([o.text || ''], { type: 'text/plain' }) })]);
    else if (o && typeof o.text === 'string') await navigator.clipboard.writeText(o.text);
    return true;
  }
  // Realtime push: EventSource streams one tiny Firebase path ({v,t}); any change makes the page fetch fresh data at once.
  let es = null, sigCb = null, stateCb = null, rtTimer = null;
  const rtStop = () => { clearTimeout(rtTimer); if (es) { es.close(); es = null; } if (stateCb) stateCb(false); };
  async function rtStart() {
    rtStop();
    if (!sigCb || !load().url) return;
    const T = (m) => log('[Realtime] ' + m, 'DEBUG', 'realtime');
    T('rtStart: requesting rtinfo');
    const i = await call({ action: 'rtinfo' });
    T(`rtinfo: url=${i && i.url || '(none)'} key=${i && i.key ? 'yes' : 'MISSING'} error=${i && i.error || '(none)'}`);
    if (!i || !i.url || !i.key) { rtTimer = setTimeout(rtStart, i && i.error ? 60000 : 600000); return; }
    es = new EventSource(i.url.replace(/\/+$/, '') + '/sig/' + i.key + '.json');
    T('EventSource created for ' + i.url.replace(/\/+$/, '') + '/sig/<key>.json');
    es.onopen = () => { T('EventSource open (HTTP 200)'); stateCb && stateCb(true); };
    es.onerror = () => { T('EventSource error, readyState=' + (es && es.readyState) + ' (0=connecting/retrying, 2=closed); likely bad URL, rules denied (401/403), CORS or network'); stateCb && stateCb(false); };   // the browser reconnects by itself
    const h = (e) => { T('event ' + e.type + ': ' + String(e.data).slice(0, 200)); try { const m = JSON.parse(e.data); let v; if (m.path === '/' && m.data && m.data.v !== undefined) v = m.data.v; else if (m.path === '/v') v = m.data; if (v !== undefined && sigCb) sigCb(v); } catch (x) {} };
    es.addEventListener('put', h); es.addEventListener('patch', h);
  }
  const desktopOnly = { error: 'Folder sync is only available in the desktop app.' };
  window.desk = {
    isWeb: true, call, preview, clipRead, clipWrite,
    onAction() {}, setTrayStatus() {}, quickHubs() {}, onQuickCopy() {}, onQuickPreview() {}, quickPeekData() {}, quickPreviewData() {}, onQuickDel() {}, onQuickUndo() {}, quickStatus() {}, openTaskbarSettings() {}, onQuickAdd() {}, onQuickExpand() {},
    getSettings: async () => view(),
    saveSettings: async (s) => {
      const c = load();
      if (s.forget) { delete c.url; delete c.pw; }
      else { if (typeof s.url === 'string') c.url = s.url; if (s.pw) c.pw = s.pw; }
      if (typeof s.device_name === 'string') c.device_name = s.device_name.replace(/[^\w .\-]/g, '').trim().slice(0, 24);
      if (typeof s.enter_to_save === 'boolean') c.enter_to_save = s.enter_to_save;
      if (s.log_retention_days !== undefined) c.log_retention_days = s.log_retention_days;
      store(c); rtStart(); return view();
    },
    // Realtime database link + password (same contract as the desktop 'rt:save' handler).
    rtSave: async (o) => {
      o = o || {};
      const c = load(), url = String(o.url || '').trim(), same = !!o.same;
      const password = same ? c.pw : String(o.password || '');
      if (url && same && !password) throw new Error('Enter the web app password first.');
      const r = await call({ action: 'rtconfig', url, password });
      if (!r || r.error) throw new Error((r && r.error) || 'no response');
      c.rt_same = same; store(c); rtStart();
      return { ok: true, needsKey: !!r.needsKey };
    },
    openStartupFolder: async () => { throw new Error('Available in the desktop app only.'); },
    readLogs: async (limit) => { const all = logs(), n = limit || 500; return { entries: all.slice(-n), truncated: all.length > n, count: all.length }; },
    clearLogs: async () => { localStorage.removeItem(LOGKEY); return true; },
    openLogFolder: async () => { throw new Error('Available in the desktop app only.'); },
    writeLog: (m) => log(m, 'ERROR', 'ui'),
    sync: { fs: async () => desktopOnly, files: async () => ({ items: [] }), unlinked: async () => [], list: async () => [], create: async () => desktopOnly, upload: async () => desktopOnly, download: async () => desktopOnly, add: async () => desktopOnly, pick: async () => null, addAs: async () => desktopOnly, now: async () => null, pause: async () => null, remove: async () => null, open: async () => null },
    onSignal(fn) { sigCb = fn; rtStart(); }, rtRestart: async () => rtStart(), onRealtime(fn) { stateCb = fn; },
    onSync() {}, onGoto() {}, onSyncError() {}, onOpenSettings() {},
  };
})();
