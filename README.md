# Sync Hub (web)

Paste text, images and files on one computer, grab them on another. This is the browser build of Sync Hub, generated from the same UI code as the desktop app and served as a static site (GitHub Pages).

## Deploy on GitHub Pages
1. Create a repo and push the contents of this folder to the root of a branch (for example `main`).
2. Repo **Settings > Pages > Build and deployment > Deploy from a branch**, choose the branch and `/ (root)`.
3. Open the Pages URL, then **Settings** (bottom of the sidebar, or Ctrl+,) > **Connection**: paste your Apps Script web app URL (ending in `/exec`) and passcode, Save.

## Test locally
Double-click `serve.bat` (needs Node.js). It serves this folder at http://localhost:8080 and opens your browser. Press Ctrl+C in the window to stop. Any other static server works too, for example `python -m http.server 8080`.

Opening `index.html` directly from disk does not work: the clipboard and network features need http(s) or localhost.

## Backend
The backend is the same Google Apps Script web app the desktop app uses (`apps-script/Code.gs` in the main repo). Deploy it as a Web app: Execute as Me, access Anyone, with a `PASSCODE` script property.

## Notes
- The URL and passcode are saved once in this browser's localStorage (persistent storage is requested), so you don't retype them on later visits. They are unencrypted; they are never part of the repo, you type them in the page once per browser. Clearing site data or using a private window removes them. Use it only on devices you trust; use Settings > Forget credentials on shared computers.
- Clipboard access needs HTTPS (or localhost) and the browser's permission prompt.
- Folder sync, tray and startup options are desktop-only.
- Do not edit these files here: they are generated. Rebuild from the main repo with `manager.bat` option 1 and copy `app\github` over.
