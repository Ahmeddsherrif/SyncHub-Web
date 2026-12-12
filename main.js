// Sync Hub desktop shell. Usage: SyncHub.exe [--minimized]
// Runtime state lives outside the generated app folder so rebuilding cannot erase it.
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, safeStorage, shell, net, dialog, clipboard, nativeTheme } = require('electron');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const mammoth = require('mammoth');
const XLSX = require('xlsx');

const APP_DIR = path.join(app.getPath('appData'), 'SyncHub');
const LEGACY_APP_DIR = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..', 'app');
function copyMissingFiles(source, destination) {
  if (!fs.existsSync(source)) return;
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const name of fs.readdirSync(source)) copyMissingFiles(path.join(source, name), path.join(destination, name));
    return;
  }
  if (/^(?:lockfile|Singleton(?:Lock|Cookie|Socket))$/i.test(path.basename(source)) || fs.existsSync(destination)) return;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}
fs.mkdirSync(APP_DIR, { recursive: true });
if (path.resolve(LEGACY_APP_DIR).toLowerCase() !== path.resolve(APP_DIR).toLowerCase()) {
  copyMissingFiles(path.join(LEGACY_APP_DIR, 'data'), path.join(APP_DIR, 'data'));
  if (fs.existsSync(LEGACY_APP_DIR)) {
    for (const name of fs.readdirSync(LEGACY_APP_DIR)) {
      if (name === 'SyncHub_Config.json' || /^SyncHub(?:-\d{4}-\d{2}-\d{2})?\.log$/.test(name)) {
        copyMissingFiles(path.join(LEGACY_APP_DIR, name), path.join(APP_DIR, name));
      }
    }
  }
}
app.setPath('userData', path.join(APP_DIR, 'data'));
const CFG_PATH = path.join(APP_DIR, 'SyncHub_Config.json');
let prunedLogDay = '', prunedLogRetention = null;
function pruneLogs(force = false) {
  const days = cfg.logging.log_retention_days;
  if (!days) return;
  const today = new Date().toISOString().slice(0, 10);
  if (!force && prunedLogDay === today && prunedLogRetention === days) return;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(APP_DIR)) {
    const match = /^SyncHub(?:-(\d{4}-\d{2}-\d{2}))?\.log$/.exec(name);
    if (!match) continue;
    const file = path.join(APP_DIR, name);
    const timestamp = match[1] ? Date.parse(`${match[1]}T00:00:00.000Z`) : fs.statSync(file).mtimeMs;
    if (timestamp < cutoff) fs.unlinkSync(file);
  }
  prunedLogDay = today;
  prunedLogRetention = days;
}
const log = (m, metadata = {}) => {
  try {
    const now = new Date();
    const message = String(m && m.stack ? m.stack : m);
    const level = metadata.level || (/uncaught|failed|failure|error|exception|could not/i.test(message) ? 'ERROR' : /warning|skipped/i.test(message) ? 'WARN' : 'INFO');
    const source = metadata.source || (/^call failed/i.test(message) ? 'api' : /watch failed|sync/i.test(message) ? 'sync' : /startup shortcut/i.test(message) ? 'startup' : 'app');
    const entry = { time: now.toISOString(), level, source, kind: metadata.kind || 'system', message };
    fs.appendFileSync(path.join(APP_DIR, `SyncHub-${now.toISOString().slice(0, 10)}.log`), `${JSON.stringify(entry)}\n`);
    pruneLogs();
  } catch (e) { console.error('Failed to write or prune Sync Hub logs:', e); }
};
function readLogTail(file, maxBytes) {
  const size = fs.statSync(file).size, length = Math.min(size, maxBytes), buffer = Buffer.alloc(length);
  const fd = fs.openSync(file, 'r');
  try {
    let offset = 0;
    while (offset < length) {
      const read = fs.readSync(fd, buffer, offset, length - offset, size - length + offset);
      if (!read) break;
      offset += read;
    }
    let text = buffer.subarray(0, offset).toString('utf8');
    if (length < size) {
      const firstLine = text.indexOf('\n');
      text = firstLine < 0 ? '' : text.slice(firstLine + 1);
    }
    return { text, bytes: offset, truncated: length < size };
  } finally { fs.closeSync(fd); }
}
function parseLogLines(text, name) {
  const groups = []; let current = '', malformed = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    try {
      const data = JSON.parse(line);
      if (data && typeof data.time === 'string' && typeof data.message === 'string') {
        if (current) groups.push(current);
        groups.push({ time: data.time, level: data.level || 'INFO', source: data.source || 'app', kind: data.kind || 'log', message: data.message });
        current = '';
        continue;
      }
    } catch (e) {
      if (line.trimStart().startsWith('{')) {
        malformed++;
        groups.push({ time: new Date().toISOString(), level: 'WARN', source: 'log', kind: 'log', message: `Malformed JSON log entry in ${name}: ${e.message}` });
        continue;
      }
    }
    if (/^\d{4}-\d\d-\d\dT/.test(line)) {
      if (current) groups.push(current);
      current = line;
    } else if (current) current += `\n${line}`;
  }
  if (current) groups.push(current);
  const entries = groups.map((entry, index) => {
    if (typeof entry === 'object') {
      const stamp = Date.parse(entry.time);
      if (!Number.isFinite(stamp)) return null;
      return { id: `${name}:${stamp}:${index}`, time: new Date(stamp).toISOString(), level: entry.level, source: entry.source, kind: entry.kind, message: entry.message };
    }
    const match = /^(\d{4}-\d\d-\d\dT\S+)\s+([\s\S]*)$/.exec(entry);
    if (!match || !Number.isFinite(Date.parse(match[1]))) return null;
    const message = match[2], lower = message.toLowerCase();
    const level = /uncaught|failed|failure|error|exception|could not/.test(lower) ? 'ERROR' : /warning|skipped/.test(lower) ? 'WARN' : 'INFO';
    const source = /^call failed/i.test(message) ? 'api' : /watch failed|sync/.test(lower) ? 'sync' : /startup shortcut/.test(lower) ? 'startup' : 'app';
    return { id: `${name}:${match[1]}:${index}`, time: new Date(match[1]).toISOString(), level, source, kind: 'log', message };
  }).filter(Boolean);
  return { entries, malformed }}
function readAppLogs(limit = 5000) {
  const maxEntries = Math.max(1, Math.min(1000000, Number.isInteger(limit) ? limit : 5000)), maxBytes = 320 * 1024 * 1024;   // 1M lines is roughly 230 MB of log text
  const files = fs.readdirSync(APP_DIR, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^SyncHub(?:-\d{4}-\d{2}-\d{2})?\.log$/.test(entry.name))
    .map(entry => ({ name: entry.name, file: path.join(APP_DIR, entry.name), mtime: fs.statSync(path.join(APP_DIR, entry.name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  let bytes = 0, truncated = false; const entries = [];
  for (const file of files) {
    const tail = readLogTail(file.file, maxBytes - bytes);
    bytes += tail.bytes; truncated = truncated || tail.truncated;
    const parsed = parseLogLines(tail.text, file.name);
    entries.push(...parsed.entries);
    truncated = truncated || parsed.malformed > 0;
    if (bytes >= maxBytes) { truncated = true; break; }
  }
  entries.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  if (entries.length > maxEntries) truncated = true;
  return { entries: entries.slice(-maxEntries), truncated, count: entries.length };
}
function clearAppLogs() {
  let removed = 0;
  for (const entry of fs.readdirSync(APP_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !/^SyncHub(?:-\d{4}-\d{2}-\d{2})?\.log$/.test(entry.name)) continue;
    fs.unlinkSync(path.join(APP_DIR, entry.name)); removed++;
  }
  return { removed };
}

const DEFAULTS = {
  version: 1,
  connection: { credentials: '', rt_same: false },   // URL + passcode, encrypted with Windows DPAPI (safeStorage)
  startup: { launch_at_startup: false, start_minimized: false, minimize_to_tray: true, close_to_tray: true, tray_quick_add: true, tray_always_visible: true },
  shortcuts: { enter_to_save: true, quick_add: 'Ctrl+Shift+Space', record: 'Ctrl+Shift+R' },   // record: one global key that starts AND stops a voice note in Quick Add ('' = off)   // quick_add: global shortcut that opens Quick Add ('' = off)
  window: { width: 1180, height: 780, x: null, y: null, maximized: false },
  sync: { context_menu: true, folders: [] },   // folders: [{id, path, name, remoteId, paused, lastSync}]
  logging: { log_retention_days: 30 },
};
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
    return { version: 1, connection: { ...DEFAULTS.connection, ...j.connection }, startup: { ...DEFAULTS.startup, ...j.startup }, shortcuts: { ...DEFAULTS.shortcuts, ...j.shortcuts }, window: { ...DEFAULTS.window, ...j.window }, sync: { ...DEFAULTS.sync, ...j.sync, folders: (j.sync && j.sync.folders) || [] }, logging: { ...DEFAULTS.logging, ...j.logging } };
  } catch (e) { return JSON.parse(JSON.stringify(DEFAULTS)); }
}
let cfg = load();
// Stable per-install id, sent with every API call so a computer can recognise (and skip) the realtime signal for its own changes.
const DEVICE_ID = (() => { const p = path.join(APP_DIR, 'device-id'); try { const v = fs.readFileSync(p, 'utf8').trim(); if (v) return v; } catch (e) {} const id = require('crypto').randomUUID(); try { fs.mkdirSync(APP_DIR, { recursive: true }); fs.writeFileSync(p, id); } catch (e) {} return id; })();
try { pruneLogs(); } catch (e) { console.error('Failed to prune Sync Hub logs:', e); }
const save = () => { try { fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2)); } catch (e) { log('save failed ' + e, { source: 'settings', level: 'ERROR' }); } };

function seal(o) {
  const s = JSON.stringify(o);
  return safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(s).toString('base64') : 'raw:' + Buffer.from(s).toString('base64');
}
function creds() {
  const t = cfg.connection.credentials;
  try {
    if (!t) return { url: '', pw: '' };
    const b = Buffer.from(t.slice(4), 'base64');
    return JSON.parse(t.startsWith('enc:') ? safeStorage.decryptString(b) : b.toString());
  } catch (e) { log('credentials unreadable: ' + e, { source: 'settings', level: 'ERROR' }); return { url: '', pw: '' }; }
}
/* Startup: a "Sync Hub.lnk" in the user's Startup folder. Works for the packaged exe and for a dev run (electron.exe + app folder).
   shell.writeShortcutLink returns false instead of throwing, so every step is checked and the result is reported back to Settings. */
const startupSupported = () => process.platform === 'win32';
const startupFolder = () => path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const startupShortcut = () => path.join(startupFolder(), 'Sync Hub.lnk');
const startupShortcutExists = () => startupSupported() && fs.existsSync(startupShortcut());
let startupError = '';
function startupTarget() {
  const flags = cfg.startup.start_minimized ? ['--minimized'] : [];
  const quote = (a) => /\s/.test(a) ? `"${a}"` : a;
  if (app.isPackaged) return { target: process.execPath, args: flags.join(' '), cwd: path.dirname(process.execPath), icon: process.execPath, iconIndex: 0 };
  const appDir = app.getAppPath(), ico = path.join(__dirname, 'assets', 'icon.ico');
  return { target: process.execPath, args: [quote(appDir), ...flags].join(' '), cwd: appDir, ...(fs.existsSync(ico) ? { icon: ico, iconIndex: 0 } : {}) };
}
function applyLogin() {
  startupError = '';
  if (!startupSupported()) return;
  const enabled = cfg.startup.launch_at_startup, shortcut = startupShortcut();
  // The .lnk is the single mechanism; clear any older registry login item so Sync Hub does not launch twice.
  try { if (app.isPackaged && app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: false, path: process.execPath }); } catch (e) {}
  if (enabled) {
    try {
      fs.mkdirSync(startupFolder(), { recursive: true });
      const t = startupTarget();
      const ok = shell.writeShortcutLink(shortcut, fs.existsSync(shortcut) ? 'replace' : 'create', { ...t, description: 'Launch Sync Hub when you sign in' });
      if (!ok || !fs.existsSync(shortcut)) throw new Error(`Windows did not create ${shortcut}`);
      log(`Startup shortcut saved: ${shortcut} → ${t.target} ${t.args}`.trim(), { source: 'startup', level: 'INFO', kind: 'system' });
    } catch (e) {
      startupError = 'Could not add the startup shortcut: ' + e.message;
      log(startupError, { source: 'startup', level: 'ERROR' });
    }
  } else if (fs.existsSync(shortcut)) {
    try { fs.unlinkSync(shortcut); log('Startup shortcut removed', { source: 'startup', level: 'INFO', kind: 'system' }); }
    catch (e) { startupError = 'Could not remove the startup shortcut: ' + e.message; log(startupError, { source: 'startup', level: 'ERROR' }); }
  }
}
const deviceName = () => String(cfg.connection.device_name || os.hostname() || 'PC').replace(/[^\w .\-]/g, '').trim().slice(0, 24) || 'PC';
const view = () => ({ device_name: deviceName(), connected: !!creds().url, url: creds().url, rt_same: !!cfg.connection.rt_same, ...cfg.startup, enter_to_save: cfg.shortcuts.enter_to_save, quick_shortcut: cfg.shortcuts.quick_add || '', quick_shortcut_error: quickKeyError, startup_shortcut_supported: startupSupported(), startup_shortcut_exists: startupShortcutExists(), startup_error: startupError, startup_dev: !app.isPackaged, context_menu: cfg.sync.context_menu, log_retention_days: cfg.logging.log_retention_days });

// Explorer right-click entries (current user only, no admin): on a folder and on a folder's empty background.
function setContextMenu(on) {
  if (process.platform !== 'win32') return;
  // Packaged: launch Sync Hub.exe. Running from source (start.bat): launch electron.exe with this app's folder, so the entry works in both.
  const launch = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`;
  for (const [key, arg] of [['Directory\\shell\\SyncHub', '%1'], ['Directory\\Background\\shell\\SyncHub', '%V']]) {
    const base = 'HKCU\\Software\\Classes\\' + key;
    try {
      if (on) {
        execFileSync('reg', ['add', base, '/ve', '/d', 'Sync this folder with Sync Hub', '/f']);
        execFileSync('reg', ['add', base, '/v', 'Icon', '/d', process.execPath, '/f']);
        execFileSync('reg', ['add', base + '\\command', '/ve', '/d', `${launch} --sync-folder "${arg}"`, '/f']);
      } else execFileSync('reg', ['delete', base, '/f']);
    } catch (e) { log('context menu: ' + e.message, { source: 'startup', level: 'ERROR' }); }
  }
}
const argFolder = (a) => {
  const i = a.indexOf('--sync-folder'); if (i < 0 || !a[i + 1]) return null;
  let p = a[i + 1].replace(/"/g, '').trim();                       // a drive root like D:\ arrives as D:" because \" escapes the quote
  if (/^[A-Za-z]:$/.test(p)) p += '\\';
  return p || null;
};

let win = null, tray = null, quitting = false, trayStatus = 'off';
const ICON = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
const TRAY_ICONS = {
  off: nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-off.png')),
  idle: nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')),
  spin: nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-syncing.png')),
  err: nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-error.png')),
};
const TRAY_LABELS = { off: 'Not connected', idle: 'Ready', spin: 'Syncing', err: 'Sync problem' };
let trayDetail = '';
const trayTip = () => `Sync Hub - ${TRAY_LABELS[trayStatus]}${trayDetail ? '\n' + trayDetail : ''}`.slice(0, 127);   // Windows tooltips cap at 127 chars
function setTrayStatus(status, detail) {
  if (!Object.prototype.hasOwnProperty.call(TRAY_ICONS, status)) return;
  trayStatus = status; trayDetail = typeof detail === 'string' ? detail : '';
  if (!tray) return;
  tray.setImage(TRAY_ICONS[status]);
  tray.setToolTip(trayTip());
  tray.setContextMenu(buildTrayMenu());
}
ipcMain.on('tray:status', (_e, status, detail) => setTrayStatus(status, detail));
// Failure notifications: one per folder per distinct error (retries every 30 s must not spam); a new one appears if the error changes or after it recovered.
const notified = new Map();
function notifySync(list) {
  const ids = new Set(list.map((f) => f.id));
  for (const id of [...notified.keys()]) if (!ids.has(id)) notified.delete(id);
  for (const f of list) {
    if (f.status === 'error') {
      const key = f.msg || f.error || 'error';
      if (notified.get(f.id) === key) continue;
      notified.set(f.id, key);
      if (!Notification.isSupported()) continue;
      const n = new Notification({ title: `Sync failed: ${f.name}`, body: String(f.error || f.msg).slice(0, 220), icon: ICON });
      n.on('click', () => { showWin(); win.webContents.send('goto-folders'); });
      n.show();
    } else if (f.status === 'idle') notified.delete(f.id);
  }
}
ipcMain.on('notify', (_e, o) => {
  if (!o || typeof o.title !== 'string' || !Notification.isSupported()) return;
  const n = new Notification({ title: o.title.slice(0, 80), body: String(o.body || '').slice(0, 220), icon: ICON });
  n.on('click', showWin); n.show();
});

function saveBounds() {
  if (!win || win.isDestroyed()) return;
  const max = win.isMaximized();
  if (!max && !win.isMinimized()) Object.assign(cfg.window, win.getBounds());
  cfg.window.maximized = max;
  save();
}
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function createWindow(hidden) {
  const w = cfg.window;
  win = new BrowserWindow({
    width: w.width, height: w.height, x: w.x ?? undefined, y: w.y ?? undefined, minWidth: 420, minHeight: 520,
    show: false, title: 'Sync Hub', icon: ICON, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c1117' : '#f0f3f7', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  if (w.maximized) win.maximize();
  win.loadFile(path.join(__dirname, 'web', 'index.html'));
  win.once('ready-to-show', () => { if (!hidden) win.show(); });
  win.on('minimize', (e) => { if (cfg.startup.minimize_to_tray) { e.preventDefault(); win.hide(); } });
  win.on('close', (e) => {
    saveBounds();
    if (!quitting && cfg.startup.close_to_tray) { e.preventDefault(); win.hide(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
}

function createTray() {
  tray = new Tray(TRAY_ICONS[trayStatus]);
  tray.setToolTip(trayTip());
  tray.on('click', () => {
    if (cfg.startup.tray_quick_add) return toggleQuick();
    win.isVisible() && win.isFocused() ? win.hide() : showWin();
  });
  tray.setContextMenu(buildTrayMenu());
}
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: `Status: ${TRAY_LABELS[trayStatus]}`, enabled: false },
    ...(trayDetail ? [{ label: trayDetail.slice(0, 90), enabled: false }] : []),
    ...(trayStatus === 'err' ? [{ label: 'Retry now', click: () => { sync.retryFailed(); win.webContents.send('tray-action', 'sync-now'); } }, { label: 'Show folders', click: () => { showWin(); win.webContents.send('goto-folders'); } }] : []),
    { type: 'separator' },
    { label: 'Show Sync Hub', click: showWin },
    { label: 'Quick add…', click: showQuick },
    { label: 'Send clipboard to Sync Hub', click: () => win.webContents.send('tray-action', 'paste') },
    { label: 'Copy newest item', click: () => win.webContents.send('tray-action', 'copy-latest') },
    { type: 'separator' },
    { label: 'Settings…', click: () => { showWin(); win.webContents.send('open-settings'); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}

// Keep the tray icon visible on the taskbar (Windows 11): Windows stores the per-icon "show" toggle in
// HKCU\Control Panel\NotifyIconSettings\<id>\IsPromoted. Same switch as Settings > Personalization > Taskbar > Other system tray icons.
const NIS = 'HKCU\\Control Panel\\NotifyIconSettings';
function promoteTray(on) {
  if (process.platform !== 'win32') return false;
  try {
    const out = execFileSync('reg', ['query', NIS, '/s', '/v', 'ExecutablePath'], { encoding: 'utf8', windowsHide: true });
    const exe = process.execPath.toLowerCase();
    let key = null, hits = 0;
    for (const line of out.split(/\r?\n/)) {
      if (/^HKEY_/i.test(line)) { key = line.trim(); continue; }
      const m = line.match(/^\s+ExecutablePath\s+REG_\w+\s+(.+)$/i);
      if (!m || !key) continue;
      let p = m[1].trim().toLowerCase();
      if (p.startsWith('{')) p = p.slice(p.indexOf('}') + 1);       // known-folder GUID prefix, e.g. {ProgramFiles}\App\app.exe
      if (exe === p || exe.endsWith(p)) {
        execFileSync('reg', ['add', key, '/v', 'IsPromoted', '/t', 'REG_DWORD', '/d', on ? '1' : '0', '/f'], { windowsHide: true });
        hits++;
      }
    }
    return hits > 0;
  } catch (e) { return false; }                                      // key missing on Windows 10 / before Windows registers the icon
}
function promoteTrayLater() {
  if (!cfg.startup.tray_always_visible) return;
  let n = 0;
  const t = setInterval(() => { if (promoteTray(true) || ++n >= 6) clearInterval(t); }, 5000);   // Windows registers a new icon a few seconds after it appears
}
ipcMain.handle('tray:taskbarSettings', () => shell.openExternal('ms-settings:taskbar'));

// Quick Add: a small frameless popup by the tray icon for pasting snippets without opening the full window.
let quickSync = { state: 'off', detail: '', last: 0, queued: 0 };
const quickStatus = () => ({ ...quickSync, live: rtOn });
function pushQuickStatus() { if (quick && !quick.isDestroyed()) quick.webContents.send('quick:status', quickStatus()); }
let quickBlurAt = 0, quickReady = false, quickWant = false;
let quick = null, quickHidAt = 0, quickPinned = true, quickMoved = false, hubState = { cats: [], cat: '' };
ipcMain.on('quick:hubs', (_e, cats, cat, latest) => {
  if (!Array.isArray(cats)) return;
  hubState = { cats: cats.filter((c) => typeof c === 'string').slice(0, 500), cat: typeof cat === 'string' ? cat : '', latest: latest && typeof latest === 'object' ? latest : {} };
  if (quick && !quick.isDestroyed()) quick.webContents.send('quick:hubs', hubState);
});
const QB_FILE = () => path.join(app.getPath('userData'), 'quick-bounds.json');
const QDEF = { w: 400, h: 430 }, QMIN = { w: 320, h: 300 };
function loadQuickBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(QB_FILE(), 'utf8')), { screen } = require('electron');
    const w = Math.max(QMIN.w, Math.round(+b.w) || QDEF.w), h = Math.max(QMIN.h, Math.round(+b.h) || QDEF.h);
    const out = { w, h };
    if (Number.isFinite(b.x) && Number.isFinite(b.y)) {   // only restore the position if it is still on a connected screen
      const on = screen.getAllDisplays().some((d) => b.x + 40 > d.workArea.x && b.x < d.workArea.x + d.workArea.width - 40 && b.y >= d.workArea.y - 10 && b.y < d.workArea.y + d.workArea.height - 40);
      if (on) { out.x = Math.round(b.x); out.y = Math.round(b.y); }
    }
    return out;
  } catch (e) { return { ...QDEF }; }
}
let qbT = null;
function saveQuickBounds() {
  clearTimeout(qbT);
  qbT = setTimeout(() => {
    if (!quick || quick.isDestroyed()) return;
    const r = quick.getBounds();
    try { fs.writeFileSync(QB_FILE(), JSON.stringify({ w: r.width, h: r.height, ...(quickMoved ? { x: r.x, y: r.y } : {}) })); } catch (e) {}
  }, 300);
}
// Frameless + transparent windows can't use native resize on Windows, so the popup's edge grips drive this: follow the cursor until release.
let rsT = null;
function stopResize() { if (rsT) { clearInterval(rsT); rsT = null; saveQuickBounds(); } }
ipcMain.on('quick:resizeStart', (_e, dir) => {
  if (!quick || quick.isDestroyed() || typeof dir !== 'string' || !/^[nsew]{1,2}$/.test(dir)) return;
  stopResize();
  const { screen } = require('electron');
  const s0 = quick.getBounds(), c0 = screen.getCursorScreenPoint(), wa = screen.getDisplayMatching(s0).workArea;
  rsT = setInterval(() => {
    if (!quick || quick.isDestroyed()) return stopResize();
    const c = screen.getCursorScreenPoint(), dx = c.x - c0.x, dy = c.y - c0.y;
    let { x, y, width, height } = s0;
    if (dir.includes('e')) width = s0.width + dx;
    if (dir.includes('s')) height = s0.height + dy;
    if (dir.includes('w')) { width = s0.width - dx; }
    if (dir.includes('n')) { height = s0.height - dy; }
    width = Math.min(Math.max(QMIN.w, width), wa.width); height = Math.min(Math.max(QMIN.h, height), wa.height);
    if (dir.includes('w')) x = s0.x + s0.width - width;
    if (dir.includes('n')) y = s0.y + s0.height - height;
    quick.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
    if (x !== s0.x || y !== s0.y) quickMoved = true;
  }, 16);
});
ipcMain.on('quick:resizeEnd', () => stopResize());
ipcMain.on('quick:resizeReset', () => {
  if (!quick || quick.isDestroyed()) return;
  const r = quick.getBounds(); quick.setBounds({ x: r.x, y: r.y + r.height - QDEF.h, width: QDEF.w, height: QDEF.h }); saveQuickBounds();
});
function createQuick() {
  const qb = loadQuickBounds();
  if (qb.x !== undefined) quickMoved = true;
  quick = new BrowserWindow({
    width: qb.w, height: qb.h, ...(qb.x !== undefined ? { x: qb.x, y: qb.y } : {}), show: false, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, transparent: true,
    hasShadow: true, fullscreenable: false, maximizable: false, minimizable: false, icon: ICON, title: 'Sync Hub Quick Add',
    webPreferences: { preload: path.join(__dirname, 'quick-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  quickReady = false;
  quick.loadFile(path.join(__dirname, 'web', 'quick.html'));
  quick.webContents.once('did-finish-load', () => { quickReady = true; if (quickWant) { quickWant = false; showQuick(); } });
  quick.on('blur', () => { stopResize(); quickBlurAt = Date.now(); if (!quickPinned) { quick.hide(); quickHidAt = Date.now(); } else keepOnTop(); });
  quick.on('hide', () => stageDown());
  setTimeout(() => { if (!pvWin || pvWin.isDestroyed()) createPreview(); }, 800);   // warm, so the first hover is instant
  quick.on('show', () => { clearTimeout(pvStageT); pvStageT = setTimeout(() => { if (quick && !quick.isDestroyed() && quick.isVisible()) { stageUp(); setTimeout(refreshShot, 400); } }, 250); });   // after the popup is on screen, never in its way
  quick.on('moved', () => { quickMoved = true; saveQuickBounds(); });
  quick.on('close', (e) => { if (!quitting) { e.preventDefault(); hideQuick(); } });
}
// Pinned = always on top of everything until the user closes it (X / Esc / pin off): never hides on blur or tray click.
function keepOnTop() { if (quick && !quick.isDestroyed() && quickPinned && quick.isVisible()) { quick.setAlwaysOnTop(true, 'screen-saver'); quick.moveTop(); } }
function placeQuick() {
  const { screen } = require('electron');
  const [w, h] = quick.getSize();
  const tb = tray ? tray.getBounds() : null;
  const pt = tb && tb.width ? { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 } : screen.getCursorScreenPoint();
  const wa = screen.getDisplayNearestPoint(pt).workArea;
  let x = Math.round(pt.x - w / 2), y = pt.y > wa.y + wa.height / 2 ? wa.y + wa.height - h - 8 : wa.y + 8;
  if (pt.x < wa.x) x = wa.x + 8;                                   // taskbar on the left
  if (pt.x > wa.x + wa.width) x = wa.x + wa.width - w - 8;         // taskbar on the right
  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - w - 8));
  quick.setPosition(x, y);
}
let quickShownAt = 0, quickFadeT = null;
function showQuick() {
  if (!quick || quick.isDestroyed()) createQuick();
  if (!quickReady) { quickWant = true; return; }                 // first click before the page loaded: open as soon as it is ready
  const now = Date.now();
  if (quick.isVisible()) { quick.moveTop(); quick.focus(); return; }   // already open: just bring it forward, no reposition or re-render
  if (now - quickShownAt < 400) return;                            // a duplicate click event for the same press
  quickShownAt = now;
  if (!quickMoved) placeQuick();
  quick.webContents.send('quick:hubs', hubState);
  quick.webContents.send('quick:status', quickStatus());
  quick.webContents.send('quick:open');
  // Show fully transparent for one frame, so Windows never flashes the last frame from before it was hidden.
  quick.setOpacity(0);
  quickLevel();
  quick.show(); quick.moveTop(); quick.focus(); quick.webContents.focus();
  clearTimeout(quickFadeT);
  quickFadeT = setTimeout(() => { if (quick && !quick.isDestroyed()) quick.setOpacity(1); }, 40);
}
function hideQuick() { hidePreview(); if (quick && !quick.isDestroyed() && quick.isVisible()) quick.hide(); }
// Hover preview: a click-through, never-focused window over the middle of the screen, so the popup keeps focus.
// It shows the main window's PreviewCard (the same component as the main window's hover / Expand), for every item type.
// No per-hover show/hide: the window is put on screen (invisible, opacity 0) once when Quick Add opens and taken down when
// it closes. A hover only swaps the card and flips opacity, so Windows never re-composites the window (that was the double glitch).
let pvStageT = null, shotAt = 0;
let pvWin = null, pvReady = false, pvWant = '', pvShowing = '', pvShot = null, pvUp = false;
const pvHtml = new Map();   // id -> {html, cls, theme}: rendered PreviewCard, prefetched while the popup is idle so hover is instant
function createPreview() {
  pvWin = new BrowserWindow({ show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, resizable: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preview-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  pvWin.setIgnoreMouseEvents(true);
  pvReady = false;
  pvWin.loadFile(path.join(__dirname, 'web', 'preview.html'));
  pvWin.webContents.once('did-finish-load', () => { pvReady = true; if (quick && !quick.isDestroyed() && quick.isVisible()) stageUp(); if (pvWant && pvHtml.has(pvWant)) showPeek(pvWant); });
  pvWin.on('closed', () => { pvWin = null; pvReady = false; pvUp = false; });
}
function quickLevel() {   // Quick Add stays above the preview stage while the stage is up
  if (!quick || quick.isDestroyed()) return;
  if (quickPinned || pvUp) quick.setAlwaysOnTop(true, 'screen-saver'); else quick.setAlwaysOnTop(false, 'normal');
}
function stageBounds() {
  const { screen } = require('electron');
  const d = quick && !quick.isDestroyed() ? screen.getDisplayMatching(quick.getBounds()) : screen.getPrimaryDisplay();
  const r = pvWin.getBounds(), b = d.bounds;
  if (r.x !== b.x || r.y !== b.y || r.width !== b.width || r.height !== b.height) pvWin.setBounds(b);
}
function stageUp() {        // called when Quick Add shows: invisible stage on screen, ready for instant hovers
  if (!pvWin || pvWin.isDestroyed()) { createPreview(); return; }
  if (!pvReady || pvUp) return;
  pvWin.setOpacity(0); stageBounds();
  pvWin.setAlwaysOnTop(true, 'pop-up-menu');
  pvWin.showInactive(); pvUp = true;
  quickLevel(); if (quick && !quick.isDestroyed()) quick.moveTop();
}
function stageDown() {      // called when Quick Add hides
  clearTimeout(pvStageT);
  hidePreview();
  if (pvWin && !pvWin.isDestroyed() && pvUp) { pvWin.hide(); pvUp = false; }
  quickLevel();
}
function refreshShot(force) {      // background screen grab for the blurred backdrop; taken while no preview is visible, never awaited on hover
  if (!force && Date.now() - shotAt < 4000) return;   // screen capture is expensive: at most once every few seconds
  shotAt = Date.now();
  const { screen, desktopCapturer } = require('electron');
  const d = quick && !quick.isDestroyed() ? screen.getDisplayMatching(quick.getBounds()) : screen.getPrimaryDisplay();
  desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.bounds.width / 3), height: Math.round(d.bounds.height / 3) } })
    .then((src) => { const s = src.find((x) => x.display_id === String(d.id)) || src[0]; if (s && !s.thumbnail.isEmpty() && !pvShowing) { pvShot = s.thumbnail.toDataURL(); if (pvWin && !pvWin.isDestroyed() && pvReady) pvWin.webContents.send('preview:shot', pvShot); } })
    .catch(() => {});
}
function showPeek(id) {
  if (id !== pvWant || !pvHtml.has(id)) return;
  if (!pvWin || pvWin.isDestroyed()) { createPreview(); return; }
  if (!pvReady) return;
  if (!pvUp) stageUp(); else stageBounds();
  pvShowing = id;
  pvWin.webContents.send('preview:html', pvHtml.get(id));   // the page decodes + swaps it in + waits for fonts and two painted frames, then answers preview:ready
}
ipcMain.on('preview:ready', () => {
  if (!pvShowing || pvShowing !== pvWant || !pvWin || pvWin.isDestroyed() || !pvUp) return;   // mouse already left
  pvWin.setOpacity(1);
});
function hidePreview() {
  const was = !!pvShowing;
  pvWant = ''; pvShowing = '';
  if (pvWin && !pvWin.isDestroyed() && pvUp) { pvWin.setOpacity(0); if (was) pvWin.webContents.send('preview:hide'); }
  if (was) setTimeout(refreshShot, 200);   // fresher backdrop for next time, without the preview in it
}
function wantPeek(id) {
  if (typeof id !== 'string') return;
  pvWant = id;
  if (pvHtml.has(id)) showPeek(id);
  else if (win) win.webContents.send('quick-preview', id);
}
ipcMain.on('quick:peek', (_e, id) => wantPeek(id));
ipcMain.on('quick:preview', (_e, id) => wantPeek(id));   // images use the very same path now
ipcMain.on('quick:prefetch', (_e, id) => { if (typeof id === 'string' && !pvHtml.has(id) && win) win.webContents.send('quick-preview', id); });
ipcMain.on('quick-peek-data', (_e, id, o) => {
  if (typeof id !== 'string' || !o || typeof o.html !== 'string' || o.html.length > 60e6) return;
  const v = { html: o.html, cls: String(o.cls || '').slice(0, 200), theme: String(o.theme || '').slice(0, 20) };
  pvHtml.delete(id); pvHtml.set(id, v);
  let tot = 0; for (const x of pvHtml.values()) tot += x.html.length;
  while ((pvHtml.size > 120 || tot > 160e6) && pvHtml.size > 1) { const k = pvHtml.keys().next().value; tot -= pvHtml.get(k).html.length; pvHtml.delete(k); }   // newest kept, oldest dropped
  if (id === pvWant) showPeek(id);
});
ipcMain.on('quick:previewHide', () => hidePreview());
// One click = open. A click only closes it when the popup was the active window right before the click
// (clicking the tray takes focus first, so "just blurred" counts as active). Behind other windows: bring it to front.
function toggleQuick() {   // tray click: strict toggle. Open -> one click closes it (pinned, focused or not); closed -> one click opens it.
  const now = Date.now();
  if (quick && !quick.isDestroyed() && quick.isVisible()) {
    if (now - quickShownAt < 400) return;                          // same press reported twice: keep it open
    return hideQuick();
  }
  if (now - quickHidAt < 300) return;                              // unpinned popup auto-hid on blur because of this very click: keep it closed
  showQuick();
}
// The shortcut is a strict toggle: open -> one press closes it (pinned, focused or not); closed -> one press opens it.
let quickKeyAt = 0;
function shortcutQuick() {
  const now = Date.now();
  if (now - quickKeyAt < 250) return;   // key auto-repeat / double report of one press
  quickKeyAt = now;
  if (quick && !quick.isDestroyed() && quick.isVisible()) hideQuick();
  else { quickShownAt = 0; showQuick(); }
}
// Global keyboard shortcut that opens / closes Quick Add from anywhere (Settings > Startup & tray).
let quickKey = '', quickKeyError = '';
function setQuickKey(acc) {
  const { globalShortcut } = require('electron');
  if (quickKey) { try { globalShortcut.unregister(quickKey); } catch (e) {} quickKey = ''; }
  quickKeyError = '';
  if (!acc) return true;
  let ok = false;
  try { ok = globalShortcut.register(acc, () => shortcutQuick()); } catch (e) { ok = false; }
  if (ok) quickKey = acc; else { quickKeyError = `${acc} is already used by another app`; log('Quick Add shortcut: ' + quickKeyError, { source: 'settings', level: 'WARN' }); }
  return ok;
}
// One global key toggles voice recording in Quick Add: first press opens Quick Add and starts, next press stops and saves.
let recKey = '', recKeyAt = 0, quickRecording = false;
ipcMain.on('quick:recState', (_e, on) => { quickRecording = !!on; });
function shortcutRecord() {
  const now = Date.now(); if (now - recKeyAt < 300) return; recKeyAt = now;
  if (!quick || quick.isDestroyed()) createQuick();
  const send = () => { if (quick && !quick.isDestroyed()) quick.webContents.send('quick:rec-toggle'); };
  const when = (n) => { if (quickReady) setTimeout(send, 160); else if (n > 0) setTimeout(() => when(n - 1), 150); };
  if (!quickRecording && !quick.isVisible()) { quickShownAt = 0; showQuick(); when(20); } else send();
}
function setRecKey(acc) {
  const { globalShortcut } = require('electron');
  if (recKey) { try { globalShortcut.unregister(recKey); } catch (e) {} recKey = ''; }
  if (!acc) return true;
  let ok = false;
  try { ok = globalShortcut.register(acc, shortcutRecord); } catch (e) { ok = false; }
  if (ok) recKey = acc; else log(`Voice record shortcut ${acc} is already used by another app`, { source: 'settings', level: 'WARN' });
  return ok;
}
ipcMain.handle('quick:hubs:get', () => hubState);
ipcMain.handle('quick:save', (_e, o) => {
  if (!o || typeof o.text !== 'string' || !o.text.trim()) return false;
  win.webContents.send('quick-add', { text: o.text, cat: typeof o.cat === 'string' ? o.cat : '', comment: typeof o.comment === 'string' ? o.comment : '' });
  return true;
});
ipcMain.on('quick:expand', (_e, o) => {
  hideQuick(); showWin();
  win.webContents.send('quick-expand', { text: o && typeof o.text === 'string' ? o.text : '', cat: o && typeof o.cat === 'string' ? o.cat : '' });
});
ipcMain.on('quick:hide', () => hideQuick());
ipcMain.on('quick:status', (_e, o) => {
  if (!o || typeof o !== 'object') return;
  quickSync = { state: String(o.state || 'off'), detail: String(o.detail || '').slice(0, 300), last: Number(o.last) || 0, queued: Number(o.queued) || 0 };
  pushQuickStatus();
});
ipcMain.handle('quick:status:get', () => quickStatus());
ipcMain.on('quick:syncNow', () => win.webContents.send('tray-action', 'sync-now'));
ipcMain.on('quick:copy', (_e, id) => { if (typeof id === 'string') win.webContents.send('quick-copy', id); });
ipcMain.on('quick:del', (_e, id) => { if (typeof id === 'string') win.webContents.send('quick-del', id); });
ipcMain.on('quick:undo', (_e, id) => { if (typeof id === 'string') win.webContents.send('quick-undo', id); });
ipcMain.on('quick:pin', (_e, on) => { quickPinned = !!on; quickLevel(); if (quickPinned) keepOnTop(); });
ipcMain.handle('quick:drop', (_e, o) => {
  if (!o || !Array.isArray(o.items) || !o.items.length) return false;
  win.webContents.send('quick-files', { cat: typeof o.cat === 'string' ? o.cat : '', items: o.items });
  return true;
});
// Files copied in Explorer (Ctrl+C) sit on the clipboard as CF_HDROP. Chromium's paste event does not hand those over
// as files, so a paste with no text asks here. FileNameW (instant) tells us whether files are there at all; only then do we
// ask PowerShell for the full list (multi-file copies).
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv', zip: 'application/zip', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
function clipboardPaths() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  let first = '';
  try { first = clipboard.readBuffer('FileNameW').toString('ucs2').split('\0')[0].trim(); } catch (e) {}
  if (!first) return Promise.resolve([]);
  return new Promise((res) => {
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }"],
      { windowsHide: true, timeout: 5000 }, (err, out) => {
        const list = err ? [] : String(out).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        res(list.length ? list : [first]);
      });
  });
}
function readFolder(dir, prefix, out, budget) {   // same shape the drag-and-drop walker produces: [{ path: 'sub/file.txt', bytes }]
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) readFolder(p, prefix + d.name + '/', out, budget);
    else if (d.isFile()) {
      const sz = fs.statSync(p).size;
      if ((budget.used += sz) > 500e6) throw new Error('too big');
      out.push({ path: prefix + d.name, bytes: new Uint8Array(fs.readFileSync(p)) });
    }
  }
  return out;
}
async function readClipFiles() {   // files and folders (folders get zipped by the main window, exactly like a drag)
  const items = []; let skipped = 0;
  for (const p of await clipboardPaths()) {
    try {
      const st = fs.statSync(p), name = path.basename(p);
      if (st.isDirectory()) { items.push({ kind: 'folder', name, files: readFolder(p, '', [], { used: 0 }) }); continue; }
      if (!st.isFile() || st.size > 500e6) { skipped++; continue; }   // huge files: not pasted
      const ext = path.extname(name).slice(1).toLowerCase();
      items.push({ kind: 'file', name, type: MIME[ext] || '', bytes: new Uint8Array(fs.readFileSync(p)) });
    } catch (e) { skipped++; }
  }
  return { items, skipped };
}
ipcMain.handle('clip:files', () => readClipFiles());
ipcMain.handle('quick:pasteFiles', async (_e, cat) => {
  const r = await readClipFiles();
  if (r.items.length) win.webContents.send('quick-files', { cat: typeof cat === 'string' ? cat : '', items: r.items });
  return { n: r.items.length, skipped: r.skipped };
});
ipcMain.handle('quick:clipImage', () => { const i = clipboard.readImage(); return i.isEmpty() ? null : new Uint8Array(i.toPNG()); });
ipcMain.handle('quick:clip', () => clipboard.readText());

// Clipboard goes through the main process: more reliable than the web clipboard API (no focus/permission limits).
ipcMain.handle('clip:read', () => {
  const t = clipboard.readText();
  const html = clipboard.readHTML();
  if ((t && t.trim()) || (html && html.trim())) return { text: t, html };
  const img = clipboard.readImage();
  return img.isEmpty() ? {} : { png: img.toPNG().toString('base64') };
});
ipcMain.handle('clip:write', (_e, o) => {
  if (o && o.png) clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(o.png, 'base64')));
  else if (o && typeof o.html === 'string') clipboard.write({ html: o.html, text: o.text || '' });
  else if (o && typeof o.text === 'string') clipboard.writeText(o.text);
  return true;
});
ipcMain.handle('get', () => view());
ipcMain.handle('startup:folder', async () => {
  if (!startupSupported()) throw new Error('Startup shortcuts are only available on Windows.');
  const error = await shell.openPath(startupFolder());
  if (error) throw new Error(`Could not open the Startup folder: ${error}`);
  return { exists: startupShortcutExists() };
});
ipcMain.handle('logs:read', (_e, limit) => readAppLogs(limit));
ipcMain.handle('logs:clear', () => clearAppLogs());
ipcMain.handle('logs:openFolder', async () => { const err = await shell.openPath(APP_DIR); if (err) throw new Error(err); });
ipcMain.on('logs:write', (_e, message) => {
  if (typeof message === 'string' && message) log(message, { source: 'ui', level: 'ERROR', kind: 'ui' });
});
ipcMain.handle('save', (_e, s) => {
  try {
    if (s.forget) cfg.connection.credentials = '';
    else {
      const c = creds();
      if (typeof s.url === 'string') c.url = s.url;
      if (s.pw) c.pw = s.pw;
      cfg.connection.credentials = seal(c);
    }
    if (typeof s.context_menu === 'boolean') { cfg.sync.context_menu = s.context_menu; setContextMenu(s.context_menu); }
    for (const k of ['launch_at_startup', 'start_minimized', 'minimize_to_tray', 'close_to_tray', 'tray_quick_add', 'tray_always_visible']) if (typeof s[k] === 'boolean') cfg.startup[k] = s[k];
    if (typeof s.tray_always_visible === 'boolean') promoteTray(s.tray_always_visible);
    if (typeof s.device_name === 'string') cfg.connection.device_name = s.device_name.replace(/[^\w .\-]/g, '').trim().slice(0, 24);
    if (typeof s.enter_to_save === 'boolean') cfg.shortcuts.enter_to_save = s.enter_to_save;
    if (typeof s.quick_shortcut === 'string' && s.quick_shortcut !== (cfg.shortcuts.quick_add || '')) {
      const acc = s.quick_shortcut.trim().slice(0, 60);
      if (!setQuickKey(acc)) { setQuickKey(cfg.shortcuts.quick_add || ''); throw new Error(`${acc} is already used by another app. Pick a different shortcut.`); }
      cfg.shortcuts.quick_add = acc;
    }
    if (s.log_retention_days !== undefined) {
      if (![0, 7, 30, 90].includes(s.log_retention_days)) throw new Error('Invalid log retention setting');
      cfg.logging.log_retention_days = s.log_retention_days;
    }
    pruneLogs(true);
    const changed = Object.keys(s).filter((k) => k !== 'pw' && k !== 'forget' && s[k] !== undefined).map((k) => k === 'url' ? 'connection URL' : k.replace(/_/g, ' '));
    if (s.pw) changed.push('passcode');
    log(s.forget ? 'Signed out: saved connection was removed' : `Changed settings: ${changed.join(', ') || 'none'}`, { source: 'settings', level: 'INFO', kind: 'audit' });
    save();
  } catch (e) {
    log('Could not save settings: ' + e.message, { source: 'settings', level: 'ERROR' });
    throw e;
  }
  try { applyLogin(); }
  catch (e) { log('Could not apply startup settings: ' + e.message, { source: 'startup', level: 'ERROR' }); }
  rtRestart();
  return view();
});
/* ---------- Descriptive logging: what the user did, in plain words. Background polling goes to the "ping" category. ---------- */
const BACKGROUND = new Set(['ping', 'list', 'dlist', 'trashlist', 'synclist', 'syncchanges', 'syncdone', 'upstatus', 'thumb', 'filerange', 'dpaths', 'file', 'upchunk', 'logs']);
const q = (v) => `"${String(v).replace(/\s+/g, ' ').trim().slice(0, 60)}${String(v).length > 60 ? '…' : ''}"`;
const firstLine = (t) => String(t || '').split('\n').find((x) => x.trim()) || '';
const kb = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const count = (a, one, many) => `${a.length} ${a.length === 1 ? one : many}`;
function describeAction(p, data) {
  const ids = Array.isArray(p.ids) ? p.ids : [], hub = p.cat ? ` in hub ${q(p.cat)}` : '';
  const size = typeof p.b64 === 'string' ? ` (${kb(p.b64.length * 0.75)})` : '';
  switch (p.action) {
    case 'add': return p.text ? `Saved text snippet ${q(p.comment || firstLine(p.text))}${hub}` : `Saved item ${q(p.name || 'Untitled')}${hub}`;
    case 'upload': return `Uploaded file ${q(p.name || 'file')}${size}${hub}`;
    case 'upbegin': return `Started uploading ${q(p.name || 'file')}${p.size ? ` (${kb(p.size)})` : ''}${hub}`;
    case 'update': { const keys = p.patch && typeof p.patch === 'object' ? Object.keys(p.patch) : []; return `Edited item${p.patch && p.patch.name ? ' ' + q(p.patch.name) : ''}${keys.length ? ` (changed ${keys.join(', ')})` : ''}`; }
    case 'bulkupdate': return `Edited ${count(ids, 'item', 'items')}${p.patch ? ` (changed ${Object.keys(p.patch).join(', ')})` : ''}`;
    case 'del': return 'Moved 1 item to Trash';
    case 'bulkdel': return `Moved ${count(ids, 'item', 'items')} to Trash`;
    case 'restore': return `Restored ${ids.length ? count(ids, 'item', 'items') : '1 item'} from Trash`;
    case 'trashpurge': return `Permanently deleted ${count(ids, 'item', 'items')} from Trash`;
    case 'addcat': return `Created hub ${q(p.name)}`;
    case 'renamecat': return `Renamed hub ${q(p.name || p.from || '')}${p.to ? ' to ' + q(p.to) : ''}`;
    case 'delcat': return `Deleted hub ${q(p.name || '')}`;
    case 'dmkdir': return `Created Drive folder ${q(p.name || '')}`;
    case 'drename': return `Renamed Drive item to ${q(p.name || p.to || '')}`;
    case 'dwrite': return `Saved Drive file ${q(p.name || '')}`;
    case 'dtrash': return `Moved ${ids.length ? count(ids, 'Drive item', 'Drive items') : '1 Drive item'} to Drive Trash`;
    case 'dmove': return 'Moved 1 Drive item to another folder';
    case 'dbulkmove': return `Moved ${count(ids, 'Drive item', 'Drive items')} to another folder`;
    case 'dupload': return `Uploaded ${q(p.name || 'file')}${size} to Drive`;
    case 'syncensure': return `Linked sync folder ${q(p.name || '')} to Drive`;
    case 'syncput': return `Sync uploaded ${q(p.path || '')}${size}`;
    case 'syncdel': return 'Sync deleted a file on Drive';
    case 'ping': return 'Checked the server for changes';
    case 'list': return `Refreshed hub items${data && Array.isArray(data.items) ? ` (${data.items.length} items)` : ''}`;
    case 'dlist': return 'Refreshed a Drive folder listing';
    case 'trashlist': return 'Refreshed Trash';
    case 'syncchanges': return `Checked Drive changes for folder sync${data && Array.isArray(data.changes) ? ` (${data.changes.length})` : data && data.reset ? ' (full scan needed)' : ''}`;
    case 'syncdone': return 'Told other computers a folder sync finished';
    case 'synclist': return `Listed Drive files for folder sync${data && Array.isArray(data.files) ? ` (${data.files.length})` : ''}`;
    case 'file': return 'Downloaded file contents';
    default: return `Ran "${p.action}"`;
  }
}
const apiLog = (payload, message, level, ms) => {
  const action = typeof payload.action === 'string' ? payload.action : 'request';
  const kind = BACKGROUND.has(action) || action === 'syncput' || action === 'syncdel' ? 'ping' : 'audit';
  log(`${message}${ms != null ? ` · ${ms} ms` : ''}`, { source: kind === 'audit' ? 'user' : 'api', level, kind });
};
// The page never sees the passcode: the main process adds it and talks to Apps Script (no CORS limits).
let apiSeq = 0;
/* Large-file chunks go straight to Drive's resumable session URL: raw bytes, one hop, instead of base64 through Apps Script.
   Returns null when that did not work, and the caller relays the chunk through Apps Script as before. Two failures in a row turn it off until restart. */
let directFails = 0;
async function putChunk(p) {
  if (directFails >= 2 || typeof p.session !== 'string' || !p.session.startsWith('https://www.googleapis.com/upload/drive/')) return null;
  try {
    const body = Buffer.from(p.b64, 'base64'), start = Number(p.start);
    const r = await net.fetch(p.session, { method: 'PUT', body, credentials: 'omit', signal: AbortSignal.timeout(10 * 60 * 1000),
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${start}-${start + body.length - 1}/${Number(p.total)}` } });
    if (r.status === 308) { directFails = 0; return { done: false }; }
    if (r.status === 200 || r.status === 201) { const j = await r.json(); if (j && j.id) { directFails = 0; return { done: true, fid: j.id }; } }
    throw new Error('HTTP ' + r.status);
  } catch (e) {
    directFails++;
    log(`Direct upload to Drive failed (${e.message}); sending this chunk through Apps Script`, { source: 'app', level: 'WARN' });
    return null;
  }
}
async function callApi(payload, retried = false) {
  const c = creds();
  const action = typeof payload.action === 'string' ? payload.action : 'request';
  const what = () => { try { return describeAction(payload); } catch (e) { return `Ran "${action}"`; } };
  if (!c.url) { apiLog(payload, `Failed: ${what()} — not connected to Apps Script`, 'ERROR'); return { error: 'Not connected' }; }
  if (payload && payload.action === 'upchunk') { const direct = await putChunk(payload); if (direct) return direct; }
  const started = Date.now(), reqId = ++apiSeq, body = JSON.stringify({ pass: c.pw, src: DEVICE_ID, dev: deviceName(), ...payload });
  const TR = (m) => log(`[API] api#${reqId} ${action}: ${m}`, { source: 'api-trace', level: 'DEBUG', kind: 'ping' });
  let host = ''; try { const u = new URL(c.url); host = u.host + u.pathname.replace(/\/macros\/s\/[^/]+/, '/macros/s/<id>'); } catch (e) { host = '(invalid URL: ' + String(c.url).slice(0, 40) + ')'; }
  TR(`POST ${host} reqBytes=${body.length}`);
  try {
    const r = await net.fetch(c.url, { method: 'POST', body, redirect: 'follow' });
    TR(`headers after ${Date.now() - started} ms: HTTP ${r.status} type=${r.headers.get('content-type')} redirected=${r.redirected} finalHost=${(() => { try { return new URL(r.url).host; } catch (e) { return '?'; } })()}`);
    const text = await r.text();
    TR(`body read after ${Date.now() - started} ms: ${text.length} bytes`);
    let data;
    try { data = JSON.parse(text); }
    catch (e) {
      const html = /^\s*(?:<!doctype\s+html|<html\b)/i.test(text);
      const message = html
        ? 'Apps Script returned a web page instead of JSON. Check that the saved URL is the deployed web app URL ending in /exec and that access is set to Anyone.'
        : `Invalid response from Apps Script (HTTP ${r.status}).`;
      apiLog(payload, `Failed: ${what()} — ${message} [HTTP ${r.status}; ${r.headers.get('content-type') || 'unknown content type'}]`, 'ERROR', Date.now() - started);
      return { error: message };
    }
    if (!r.ok) {
      const message = data && data.error || `Apps Script request failed (HTTP ${r.status}).`;
      apiLog(payload, `Failed: ${what()} — ${message} [HTTP ${r.status}]`, 'ERROR', Date.now() - started);
      return { error: message };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      apiLog(payload, `Failed: ${what()} — Apps Script returned an unexpected response`, 'ERROR', Date.now() - started);
      return { error: 'Apps Script returned an unexpected response.' };
    }
    let msg; try { msg = describeAction(payload, data); } catch (e) { msg = `Ran "${action}"`; }
    apiLog(payload, data.error ? `Failed: ${msg} — ${data.error}` : msg, data.error ? 'ERROR' : 'INFO', Date.now() - started);
    return data;
  } catch (e) {
    /* a keep-alive socket the server already closed fails within milliseconds: retry once on a fresh connection (read-only/background calls only, so a write is never sent twice) */
    if (!retried && BACKGROUND.has(action) && /ERR_CONNECTION_(CLOSED|RESET)|ERR_NETWORK_CHANGED|ERR_HTTP2|ERR_SOCKET_NOT_CONNECTED|ECONNRESET/i.test(String(e && e.message))) {
      TR(`stale connection (${e.message}) after ${Date.now() - started} ms, retrying once`);
      await new Promise(r => setTimeout(r, 150));
      return callApi(payload, true);
    }
    TR(`network exception after ${Date.now() - started} ms: name=${e.name} code=${e.code || ''} message=${e.message}${e.cause ? ' cause=' + (e.cause.code || '') + ' ' + (e.cause.message || e.cause) : ''}`);
    apiLog(payload, `Failed: ${what()} — network error: ${e.message}`, 'ERROR', Date.now() - started);
    return { error: 'Network error: ' + e.message };
  }
}
ipcMain.handle('call', (_e, payload) => callApi(payload));
ipcMain.handle('preview', async (_e, fid) => {
  if (typeof fid !== 'string' || !fid) return { error: 'Invalid file.' };
  const file = await callApi({ action: 'file', fid });
  if (file.error) return file;
  if (typeof file.b64 !== 'string') return { error: 'Apps Script did not return file data.' };
  const buffer = Buffer.from(file.b64, 'base64');
  const ext = path.extname(file.name || '').toLowerCase();
  if (ext === '.docx') {
    const result = await mammoth.convertToHtml({ buffer });
    return { kind: 'document', name: file.name, html: result.value };
  }
  if (ext === '.xlsx' || ext === '.xls') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const names = workbook.SheetNames.slice(0, 10);
    const sheets = names.map((name) => {
      const sheet = workbook.Sheets[name];
      const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
      const previewRange = { s: { r: 0, c: 0 }, e: { r: Math.min(range.e.r, 99), c: Math.min(range.e.c, 19) } };
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1, raw: false, defval: '',
        range: previewRange,
      }).map((row) => row.map((cell) => String(cell).slice(0, 500)));
      return { name, rows, truncated: range.e.r >= 100 || range.e.c >= 20 };
    });
    return { kind: 'spreadsheet', name: file.name, sheets, truncatedSheets: workbook.SheetNames.length > names.length };
  }
  return { kind: 'binary', name: file.name, mime: file.mime || 'application/octet-stream', b64: file.b64 };
});

const sync = require('./sync')({
  call: callApi, cfg: () => cfg, save, log: (message, metadata) => log(message, { source: 'sync', level: 'INFO', kind: 'sync', ...metadata }),
  trace: (m) => log(m, { source: 'sync-trace', level: 'DEBUG', kind: 'sync' }), connected: () => !!creds().url,
  emit: (l) => { try { notifySync(l); } catch (e) {} if (win && !win.isDestroyed()) win.webContents.send('sync-status', l); },
  trash: (p) => shell.trashItem(p), dataDir: app.getPath('userData'), deviceId: DEVICE_ID,
});
let rtOn = false, rtRetry = null;
const rt = require('./realtime')(
  (v, info) => { if (win && !win.isDestroyed()) win.webContents.send('rt-signal', v); sync.kick(info); },
  (on) => { rtOn = on; sync.setRealtime(on); if (win && !win.isDestroyed()) win.webContents.send('rt-state', on); pushQuickStatus(); },
  (m) => log(m, { source: 'realtime', level: 'WARN', kind: 'system' }),
  (m) => log(m, { source: 'realtime', level: 'INFO', kind: 'system' }),
  (m) => log(m, { source: 'realtime', level: 'DEBUG', kind: 'system' }),
);
async function rtRestart() {
  const RT = (m) => log('[Realtime] ' + m, { source: 'realtime', level: 'DEBUG', kind: 'system' });
  clearTimeout(rtRetry); rt.stop();
  if (!creds().url) { RT('rtRestart: no Apps Script URL saved (not connected), skipping'); return; }
  RT('rtRestart: asking Apps Script for realtime info (action=rtinfo)');
  let i; try { i = await callApi({ action: 'rtinfo', withSecret: true }); } catch (e) { RT('rtRestart: rtinfo call threw: ' + (e && e.message)); throw e; }
  RT(`rtRestart: rtinfo result: url=${i && i.url ? i.url : '(none)'} key=${i && i.key ? 'yes(len ' + String(i.key).length + ')' : 'MISSING'} secret=${i && i.secret ? 'yes' : 'no'} error=${i && i.error ? i.error : '(none)'}`);
  if (i && i.url && i.key) { log('Realtime push connecting…', { source: 'realtime', level: 'INFO', kind: 'system' }); rt.start(i.url, i.key, i.secret || ''); }
  else { RT(`rtRestart: realtime not configured or rtinfo failed; retrying in ${i && i.error ? 60 : 600} s`); rtRetry = setTimeout(rtRestart, i && i.error ? 60000 : 600000); }   // not configured yet, or offline: try again later
}
ipcMain.handle('rt:state', () => rtOn);
ipcMain.handle('rt:restart', () => rtRestart());
// Realtime database link + password. "Same as web app password" reuses the saved web app password, so it never has to be typed twice.
ipcMain.handle('rt:save', async (_e, o) => {
  o = o || {};
  const url = String(o.url || '').trim(), same = !!o.same;
  const password = same ? creds().pw : String(o.password || '');
  if (url && same && !password) throw new Error('Enter the web app password first.');
  const r = await callApi({ action: 'rtconfig', url, password });
  if (!r || r.error) throw new Error((r && r.error) || 'no response');
  cfg.connection.rt_same = same; save();
  rtRestart();
  return { ok: true, needsKey: !!r.needsKey };
});
let addChain = Promise.resolve();   // several folders selected in Explorer arrive as separate launches: add them one at a time
const addFolder = (p, name, rid, origin) => (addChain = addChain.then(() => addFolderNow(p, name, rid, origin), () => addFolderNow(p, name, rid, origin)));
async function addFolderNow(p, name, rid, origin) {
  if (!creds().url) { showWin(); win.webContents.send('open-settings'); return { error: 'Connect first' }; }
  const r = await sync.add(p, name, rid, origin);
  showWin(); win.webContents.send(r.error ? 'sync-error' : 'goto-folders', r.error || '');
  return r;
}
ipcMain.handle('sync:list', () => sync.list());
ipcMain.handle('sync:add', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose a folder to sync' });
  return r.canceled ? null : addFolder(r.filePaths[0]);
});
ipcMain.handle('sync:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose a folder to sync' });
  return r.canceled ? null : { path: r.filePaths[0], name: path.basename(r.filePaths[0]) || 'Folder' };
});
// Upload: pick a local folder, it goes to Drive › Sync Hub › <folder name> and stays synced.
ipcMain.handle('sync:upload', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose a folder to upload to Drive' });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0], name = path.basename(p) || 'Folder';
  const x = await addFolder(p, name, '', 'push');
  return x && x.error ? x : { ok: true, name, path: p };
});
// Download: ask where to save Drive › Sync Hub › <name>, create <chosen>/<name>, then sync it (pulls every file down).
ipcMain.handle('sync:download', async (_e, name, remoteId) => {
  name = String(name || '').trim(); remoteId = typeof remoteId === 'string' && remoteId ? remoteId : ''; if (!name) return { error: 'No Drive folder chosen' };
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: `Download “${name}” to…`, buttonLabel: 'Download here' });
  if (r.canceled || !r.filePaths[0]) return null;
  const target = path.join(r.filePaths[0], name.replace(/[\\/:*?"<>|]/g, '_'));
  try { fs.mkdirSync(target, { recursive: true }); } catch (e) { return { error: 'Could not create ' + target + ': ' + e.message }; }
  const x = await addFolder(target, name, remoteId, 'pull');
  return x && x.error ? x : { ok: true, name, path: target };
});
ipcMain.handle('sync:addAs', (_e, p, name) => (typeof p === 'string' ? addFolder(p, typeof name === 'string' ? name : '') : { error: 'Not a folder' }));
// Create a new folder (named by the user) inside a parent the user picks, link it to a new remote repo.
ipcMain.handle('sync:create', async (_e, name) => {
  name = String(name || '').trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 120); if (!name) return { error: 'Give the folder a name' };
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: `Where should “${name}” be created?`, buttonLabel: 'Create here' });
  if (r.canceled || !r.filePaths[0]) return null;
  const target = path.join(r.filePaths[0], name);
  try { fs.mkdirSync(target, { recursive: true }); } catch (e) { return { error: 'Could not create ' + target + ': ' + e.message }; }
  const x = await addFolder(target, name, '', 'push');
  return x && x.error ? x : { ok: true, name, path: target };
});
// Pull (clone) a remote folder: choose where, then it stays linked.
ipcMain.handle('sync:now', (_e, id) => sync.now(id));
// Link any local folder to any Drive folder; the two names are independent. sub = optional new folder to create inside the chosen one.
ipcMain.handle('sync:link', async (_e, dir, drive, sub) => {
  drive = drive || {}; sub = String(sub || '').trim().replace(/[\\/:*?"<>|]/g, '_');
  if (typeof dir !== 'string' || !dir || /^\.+$/.test(sub)) return { error: 'Choose a folder on this computer' };
  const target = sub ? path.join(dir, sub) : dir;
  try { fs.mkdirSync(target, { recursive: true }); } catch (e) { return { error: 'Could not create ' + target + ': ' + e.message }; }
  const r = await addFolder(target, String(drive.name || ''), String(drive.id || ''), drive.id ? 'pull' : 'push');
  return r && r.error ? r : { ok: true, path: target };
});
ipcMain.handle('sync:unlinked', () => sync.unlinked());
ipcMain.handle('sync:relink', async (_e, id) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: 'Choose the folder on this computer' });
  return r.canceled || !r.filePaths[0] ? null : sync.relink(id, r.filePaths[0]);
});
ipcMain.handle('sync:remap', (_e, id, rid, name) => sync.remap(id, String(rid), String(name)));
ipcMain.handle('sync:renameRemote', (_e, id, name) => sync.renameRemote(id, name));
ipcMain.handle('sync:renameLocal', (_e, id, name) => sync.renameLocal(id, name));
ipcMain.handle('sync:files', (_e, id, rel) => sync.files(id, rel));
ipcMain.handle('sync:resolve', (_e, id, cn, choice) => sync.resolve(id, cn, choice));
const insideSync = (id, rel) => { const root = sync.pathOf(id); if (!root) return ''; const p = path.resolve(root, String(rel || '')); return p.startsWith(path.resolve(root) + path.sep) ? p : ''; };
ipcMain.handle('sync:openFile', (_e, id, rel) => { const p = insideSync(id, rel); return p ? shell.openPath(p) : 'Invalid path'; });
ipcMain.handle('sync:addFiles', async (_e, id) => {   // copy picked files into the synced folder; the watcher uploads them
  const root = sync.pathOf(id); if (!root) return { error: 'Folder not found' };
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], title: 'Add files to this folder' });
  if (r.canceled) return null;
  let n = 0;
  for (const src of r.filePaths) {
    const ext = path.extname(src), stem = path.basename(src, ext);
    let dst = path.join(root, path.basename(src)), k = 2;
    while (fs.existsSync(dst)) dst = path.join(root, `${stem} (${k++})${ext}`);
    try { await fs.promises.copyFile(src, dst); n++; } catch (e) { return { error: e.message }; }
  }
  return { ok: true, n };
});
const within = (id, rel, root0) => { const root = sync.pathOf(id); if (!root) return ''; const R = path.resolve(root), p = path.resolve(R, String(rel || '')); return p === R ? (root0 ? R : '') : p.startsWith(R + path.sep) ? p : ''; };
const freeName = (dir, name) => { const ext = path.extname(name), stem = path.basename(name, ext); let dst = path.join(dir, name), k = 2; while (fs.existsSync(dst)) dst = path.join(dir, `${stem} (${k++})${ext}`); return dst; };
const badName = n => !n || n === '.' || n === '..' || /[\\/:*?"<>|\0]/.test(n) || /[. ]$/.test(n);
ipcMain.handle('sync:fs', async (_e, id, op, a = {}) => {   // file operations inside a synced folder; the watcher syncs the result
  try {
    const name = String(a.name || '').trim();
    if (op === 'mkdir' || op === 'newfile') {
      const dir = within(id, a.dir, true); if (!dir) return { error: 'Folder not found' };
      if (badName(name)) return { error: 'That name is not allowed. Avoid \\ / : * ? " < > |' };
      const dst = path.join(dir, name); if (fs.existsSync(dst)) return { error: `“${name}” already exists here` };
      if (op === 'mkdir') await fs.promises.mkdir(dst); else await fs.promises.writeFile(dst, '', { flag: 'wx' });
      return { ok: true, path: dst };
    }
    if (op === 'rename') {
      const src = within(id, a.rel); if (!src) return { error: 'Invalid path' };
      if (badName(name)) return { error: 'That name is not allowed. Avoid \\ / : * ? " < > |' };
      const dst = path.join(path.dirname(src), name);
      if (dst === src) return { ok: true };
      if (fs.existsSync(dst) && dst.toLowerCase() !== src.toLowerCase()) return { error: `“${name}” already exists here` };
      await fs.promises.rename(src, dst); return { ok: true };
    }
    if (op === 'trash') {
      let n = 0; for (const rel of a.rels || []) { const p = within(id, rel); if (p) { await shell.trashItem(p); n++; } }
      return { ok: true, n };
    }
    if (op === 'paste') {
      const dir = within(id, a.dir, true); if (!dir) return { error: 'Folder not found' };
      let n = 0;
      for (const rel of a.rels || []) {
        const src = within(a.from || id, rel); if (!src || !fs.existsSync(src)) continue;
        if (dir === src || dir.startsWith(src + path.sep)) return { error: 'You can’t put a folder inside itself' };
        if (a.move) { if (path.dirname(src) === dir) continue; await fs.promises.rename(src, freeName(dir, path.basename(src))).catch(async e => { if (e.code !== 'EXDEV') throw e; const d = freeName(dir, path.basename(src)); await fs.promises.cp(src, d, { recursive: true }); await fs.promises.rm(src, { recursive: true }); }); }
        else await fs.promises.cp(src, freeName(dir, path.basename(src)), { recursive: true });
        n++;
      }
      return { ok: true, n };
    }
    if (op === 'reveal') { const p = within(id, a.rel, true); if (!p) return { error: 'Invalid path' }; fs.statSync(p).isDirectory() && a.rel ? shell.openPath(p) : a.rel ? shell.showItemInFolder(p) : shell.openPath(p); return { ok: true }; }
    return { error: 'Unknown action' };
  } catch (e) { return { error: e.message }; }
});
ipcMain.handle('sync:pause', (_e, id, on) => sync.pause(id, on));
ipcMain.handle('sync:remove', (_e, id) => sync.remove(id));
ipcMain.handle('sync:open', (_e, id) => { const p = sync.pathOf(id); if (p) shell.openPath(p); });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { showWin(); const p = argFolder(argv); if (p) addFolder(p); });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    log(`Sync Hub ${app.getVersion()} started${process.argv.includes('--minimized') || cfg.startup.start_minimized ? ' (minimized to tray)' : ''}`, { source: 'app', level: 'INFO', kind: 'system' });
    try { applyLogin(); } catch (e) { log('startup shortcut: ' + e.message, { source: 'startup', level: 'ERROR' }); }
    // Downloads never open a Save As window: they go straight into the user's Downloads folder (name (1).ext if it already exists).
    require('electron').session.defaultSession.on('will-download', (_e, item) => {
      try {
        const dir = app.getPath('downloads'), base = path.basename(item.getFilename() || 'download') || 'download', ext = path.extname(base), stem = path.basename(base, ext);
        let target = path.join(dir, base), n = 1;
        while (fs.existsSync(target)) target = path.join(dir, `${stem} (${n++})${ext}`);
        item.setSavePath(target);
        item.once('done', (_ev, state) => {
          if (state !== 'completed') return;
          log(`Downloaded ${path.basename(target)} to Downloads`, { source: 'app', level: 'INFO', kind: 'system' });
          if (Notification.isSupported()) {
            const nt = new Notification({ title: 'Downloaded', body: `${path.basename(target)} saved to Downloads`, icon: ICON, silent: true });
            nt.on('click', () => shell.showItemInFolder(target)); nt.show();
          }
        });
      } catch (err) { log('download: ' + err.message, { source: 'app', level: 'ERROR' }); }
    });
    createWindow(process.argv.includes('--minimized') || cfg.startup.start_minimized);
    createTray();
    promoteTrayLater();
    setQuickKey(cfg.shortcuts.quick_add || '');
    setRecKey(cfg.shortcuts.record === undefined ? 'Ctrl+Shift+R' : cfg.shortcuts.record);
    setTimeout(() => { if (!quick) createQuick(); }, 1500);       // warm up the Quick Add popup so the first tray click opens instantly
    if (cfg.sync.context_menu) setContextMenu(true);   // keeps the menu pointing at this exe
    win.webContents.once('did-finish-load', () => { sync.init(); rtRestart(); const p = argFolder(process.argv); if (p) addFolder(p); });
  });
  app.on('before-quit', () => { quitting = true; saveBounds(); });
  app.on('will-quit', () => { try { require('electron').globalShortcut.unregisterAll(); } catch (e) {} });
  app.on('window-all-closed', () => { if (quitting) app.quit(); });
}
process.on('uncaughtException', (e) => log('uncaught ' + (e && e.stack || e), { source: 'process', level: 'ERROR' }));
process.on('unhandledRejection', (e) => log('unhandled rejection ' + (e && e.stack || e), { source: 'process', level: 'ERROR' }));
