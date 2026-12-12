// One build, two outputs from the same UI code (development/web):
//   dist/desktop      -> drop-in replacement for development\ (Electron, built by manager.bat option 1)
//   dist/githubpages  -> static site; upload its contents to a repo and enable Pages
// Usage: node build.js   (run from development\)
const fs = require('fs'), path = require('path');
const SRC = __dirname;
const pi = process.argv.indexOf('--pages');
const PAGES_ONLY = pi > -1 ? path.resolve(process.argv[pi + 1]) : null;   // manager.bat: node build.js --pages <dir>
const OUT = path.join(SRC, '..', 'dist');
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const cp = (a, b) => fs.cpSync(a, b, { recursive: true });
if (!PAGES_ONLY) rm(OUT);

// 1. Desktop: the full source folder, UI untouched.
if (!PAGES_ONLY) {
const D = path.join(OUT, 'desktop');
fs.mkdirSync(D, { recursive: true });
for (const f of ['main.js', 'preload.js', 'quick-preload.js', 'preview-preload.js', 'sync.js', 'realtime.js', 'package.json', 'package-lock.json', 'start.bat', 'README.txt', 'web', 'assets', 'apps-script'])
  if (fs.existsSync(path.join(SRC, f))) cp(path.join(SRC, f), path.join(D, f));
fs.rmSync(path.join(D, 'web', 'desk-web.js'), { force: true });   // browser bridge not needed on desktop
}

// 2. GitHub Pages: same web files + browser bridge, libraries from CDN.
const G = PAGES_ONLY || path.join(OUT, 'githubpages');
rm(G);
fs.mkdirSync(G, { recursive: true });
for (const f of fs.readdirSync(path.join(SRC, 'web'))) if (!/^quick\./.test(f)) cp(path.join(SRC, 'web', f), path.join(G, f));   // the tray Quick Add popup is desktop-only
cp(path.join(SRC, 'assets', 'icon.png'), path.join(G, 'assets', 'icon.png'));
let html = fs.readFileSync(path.join(SRC, 'web', 'index.html'), 'utf8')
  .replace('../assets/icon.png', 'assets/icon.png')
  .replace(/<html([^>]*)>/i, (m, at) => /class=/.test(at) ? m.replace(/class="/, 'class="web ') : `<html${at} class="web">`)   // desktop-only UI hidden from first paint
  .replace('<script src="rich.js"></script>', '<script src="desk-web.js"></script>\n<script src="rich.js"></script>')
  .replace('../node_modules/markdown-it/dist/markdown-it.min.js', 'https://cdn.jsdelivr.net/npm/markdown-it@14.1.0/dist/markdown-it.min.js');
fs.writeFileSync(path.join(G, 'index.html'), html);
fs.writeFileSync(path.join(G, 'app.js'), fs.readFileSync(path.join(G, 'app.js'), 'utf8').split('../assets/icon.png').join('assets/icon.png'));
fs.writeFileSync(path.join(G, '.nojekyll'), '');
fs.writeFileSync(path.join(G, 'README.md'), `# Sync Hub (web)

Paste text, images and files on one computer, grab them on another. This is the browser build of Sync Hub, generated from the same UI code as the desktop app and served as a static site (GitHub Pages).

## Deploy on GitHub Pages
1. Create a repo and push the contents of this folder to the root of a branch (for example \`main\`).
2. Repo **Settings > Pages > Build and deployment > Deploy from a branch**, choose the branch and \`/ (root)\`.
3. Open the Pages URL, then **Settings** (bottom of the sidebar, or Ctrl+,) > **Connection**: paste your Apps Script web app URL (ending in \`/exec\`) and passcode, Save.

## Test locally
Double-click \`serve.bat\` (needs Node.js). It serves this folder at http://localhost:8080 and opens your browser. Press Ctrl+C in the window to stop. Any other static server works too, for example \`python -m http.server 8080\`.

Opening \`index.html\` directly from disk does not work: the clipboard and network features need http(s) or localhost.

## Backend
The backend is the same Google Apps Script web app the desktop app uses (\`apps-script/Code.gs\` in the main repo). Deploy it as a Web app: Execute as Me, access Anyone, with a \`PASSCODE\` script property.

## Notes
- The URL and passcode are saved once in this browser's localStorage (persistent storage is requested), so you don't retype them on later visits. They are unencrypted; they are never part of the repo, you type them in the page once per browser. Clearing site data or using a private window removes them. Use it only on devices you trust; use Settings > Forget credentials on shared computers.
- Clipboard access needs HTTPS (or localhost) and the browser's permission prompt.
- Folder sync, tray and startup options are desktop-only.
- Do not edit these files here: they are generated. Rebuild from the main repo with \`manager.bat\` option 1 and copy \`app\\github\` over.
`);
fs.writeFileSync(path.join(G, 'serve.js'), `// Tiny static server for local testing: node serve.js [port]
const http = require('http'), fs = require('fs'), path = require('path'), { exec } = require('child_process');
const port = Number(process.argv[2]) || 8080, root = __dirname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, path.normalize(p));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => {
  const url = 'http://localhost:' + port + '/';
  console.log('Sync Hub web running at ' + url + '  (Ctrl+C to stop)');
  if (process.platform === 'win32') exec('start "" "' + url + '"');
});
`);
fs.writeFileSync(path.join(G, 'serve.bat'), ['@echo off', 'cd /d "%~dp0"', 'where node >nul 2>nul', 'if errorlevel 1 (', '    echo Node.js was not found. Install the LTS version from nodejs.org.', '    pause', '    exit /b 1', ')', 'node serve.js %1', 'pause', ''].join('\r\n'));
console.log('Built: ' + G);
