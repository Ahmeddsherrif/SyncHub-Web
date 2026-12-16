/* PreviewCard: the ONE preview component. Every preview in Sync Hub is built and shown through it:
   - main window: hovering an item's type icon (or a folded card's name), and the Expand button / context menu
   - Quick Add: hovering the item icon (rendered in the separate preview window, same markup + same CSS)
   card()   builds the markup for one item (header + body), identical for text, code, rich, images and files.
   settle() resolves once every image inside is decoded, so a card is never shown half-loaded (no flash, no jump). */
(function (g) {
  function card(o) {
    const c = document.createElement('div');
    c.className = 'peek pv-card' + (o.image ? ' pv-img' : '');
    c.setAttribute('role', 'dialog');
    const h = document.createElement('div'); h.className = 'peek-h';
    const b = document.createElement('b'); b.textContent = o.title || '';
    const s = document.createElement('span'); s.textContent = o.meta || '';
    h.append(b, s);
    const body = document.createElement('div'); body.className = 'peek-b';
    if (o.image) { const im = document.createElement('img'); im.src = o.image; im.alt = o.title || ''; body.append(im); }
    else if (o.body) body.append(o.body);
    c.append(h, body);
    return c;
  }
  function settle(node) {
    return Promise.all([...node.querySelectorAll('img')].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  }
  g.PreviewCard = { card, settle };
})(window);

/* ZIP listing for PreviewCard: reads only the central directory (no decompression), then renders a
   WinRAR-style table (Name, Size, Packed, Type, Modified, CRC32). Folders aggregate their contents. */
(function (g) {
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u64 = (b, o) => u32(b, o) + u32(b, o + 4) * 4294967296;
  function entries(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Not a ZIP file, or it is damaged');
    let count = u16(b, e + 10), off = u32(b, e + 16);
    if (count === 0xffff || off === 0xffffffff) {                       // ZIP64
      const loc = e - 20;
      if (loc >= 0 && u32(b, loc) === 0x07064b50) { const z = u64(b, loc + 8); if (u32(b, z) === 0x06064b50) { count = u64(b, z + 32); off = u64(b, z + 48); } }
    }
    const td = new TextDecoder('utf-8'), out = [];
    for (let n = 0, p = off; n < count && p + 46 <= b.length && u32(b, p) === 0x02014b50; n++) {
      const tm = u16(b, p + 12), dt = u16(b, p + 14), crc = u32(b, p + 16);
      let csize = u32(b, p + 20), size = u32(b, p + 24);
      const nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), attr = u32(b, p + 38);
      const name = td.decode(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');
      for (let x = p + 46 + nl, end = x + xl; x + 4 <= end;) {         // ZIP64 sizes
        const id = u16(b, x), ln = u16(b, x + 2);
        if (id === 1) { let q = x + 4; if (size === 0xffffffff) { size = u64(b, q); q += 8; } if (csize === 0xffffffff) csize = u64(b, q); }
        x += 4 + ln;
      }
      const dir = name.endsWith('/') || (attr & 0x10) !== 0;
      const mtime = new Date(1980 + (dt >> 9), ((dt >> 5) & 15) - 1, dt & 31, tm >> 11, (tm >> 5) & 63, (tm & 31) * 2).getTime();
      out.push({ path: name.replace(/\/+$/, ''), dir, size, csize, crc, mtime, method: u16(b, p + 10), lho: u32(b, p + 42) });
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  async function extract(bytes, e) {            // one file out of the archive: stored or deflated
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), p = e.lho;
    if (u32(b, p) !== 0x04034b50) throw new Error('Damaged ZIP entry');
    const start = p + 30 + u16(b, p + 26) + u16(b, p + 28), data = b.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method !== 8) throw new Error('Unsupported compression in this ZIP');
    return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  const TYPES = { txt: 'Text Document', md: 'Markdown File', bat: 'Windows Batch File', cmd: 'Windows Command Script', js: 'JavaScript File', json: 'JSON File', html: 'HTML Document', htm: 'HTML Document', css: 'CSS File', png: 'PNG Image', jpg: 'JPEG Image', jpeg: 'JPEG Image', gif: 'GIF Image', svg: 'SVG Image', ico: 'Icon', pdf: 'PDF Document', zip: 'ZIP Archive', exe: 'Application', dll: 'Application Extension', gitignore: 'Git Ignore Source File', gs: 'Apps Script File', docx: 'Word Document', xlsx: 'Excel Worksheet', pptx: 'PowerPoint Presentation', csv: 'CSV File', mp3: 'MP3 Audio', mp4: 'MP4 Video', py: 'Python File', ts: 'TypeScript File' };
  const typeOf = (name) => { const m = /\.([^./]+)$/.exec(name); if (!m) return 'File'; const x = m[1].toLowerCase(); return TYPES[x] || x.toUpperCase() + ' File'; };
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const when = (t) => { if (!t || isNaN(t)) return ''; const d = new Date(t); return d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
  const ICON_DIR = '<svg viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" fill="#e8b84a" stroke="#b98a22" stroke-width="1"/></svg>';
  const ICON_FILE = '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z" fill="#f4f4f5" stroke="#8b8f98" stroke-width="1.2"/><path d="M14 3v4h4" fill="none" stroke="#8b8f98" stroke-width="1.2"/></svg>';
  const ICON_UP = '<svg viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" fill="#7d8b9c" stroke="#5c6878" stroke-width="1"/></svg>';
  function rowsAt(list, dir) {                    // direct children of dir; folders aggregate everything beneath them
    const pre = dir ? dir + '/' : '', map = new Map();
    for (const e of list) {
      if (!e.path.startsWith(pre) || e.path === dir) continue;
      const rest = e.path.slice(pre.length), seg = rest.split('/')[0], isDir = rest.includes('/') || e.dir;
      let r = map.get(seg);
      if (!r) { r = { name: seg, dir: isDir, size: 0, csize: 0, crc: e.crc, mtime: 0 }; map.set(seg, r); }
      if (isDir) r.dir = true;
      if (!e.dir) { r.size += e.size; r.csize += e.csize; }
      r.mtime = Math.max(r.mtime, e.mtime || 0);
    }
    return [...map.values()].sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }
  function view(o) {                              // o: { name, entries, dir, onOpen(dir) } -> element
    const wrap = document.createElement('div'); wrap.className = 'zipv';
    const list = o.entries || [], dir = o.dir || '';
    const total = list.reduce((s, e) => s + (e.dir ? 0 : e.size), 0);
    const bar = document.createElement('div'); bar.className = 'zipv-path';
    bar.textContent = (o.name || 'archive.zip') + (dir ? '\\' + dir.split('/').join('\\') : '') + ' - ZIP archive, unpacked size ' + num(total) + ' bytes';
    const sc = document.createElement('div'); sc.className = 'zipv-scroll';
    const t = document.createElement('table'); t.className = 'zipv-t';
    t.innerHTML = '<thead><tr><th>Name</th><th class="n">Size</th><th class="n">Packed</th><th>Type</th><th>Modified</th><th>CRC32</th></tr></thead>';
    const tb = document.createElement('tbody');
    const row = (r, up) => {
      const tr = document.createElement('tr'); if (up) tr.className = 'up';
      const cells = up ? ['', '', 'File folder', '', ''] : [r.dir ? '' : num(r.size), r.dir ? '' : num(r.csize), r.dir ? 'File folder' : typeOf(r.name), when(r.mtime), r.dir ? '' : r.crc.toString(16).toUpperCase().padStart(8, '0')];
      if (!up && r.dir) { cells[0] = num(r.size); cells[1] = num(r.csize); }
      const nm = document.createElement('td'); nm.className = 'nm';
      nm.innerHTML = '<i>' + (up ? ICON_UP : r.dir ? ICON_DIR : ICON_FILE) + '</i>';
      const s = document.createElement('span'); s.textContent = up ? '..' : r.name; nm.append(s);
      tr.append(nm);
      cells.forEach((c, i) => { const td = document.createElement('td'); if (i < 2) td.className = 'n'; if (i === 4) td.className = 'crc'; td.textContent = c; tr.append(td); });
      if (o.onOpen && (up || r.dir)) { tr.classList.add('go'); tr.ondblclick = tr.onclick = (ev) => { ev.stopPropagation(); o.onOpen(up ? dir.split('/').slice(0, -1).join('/') : (dir ? dir + '/' : '') + r.name); }; }
      if (o.onFile && !up && !r.dir) {
        tr.classList.add('go'); const path = (dir ? dir + '/' : '') + r.name;
        const dl = document.createElement('button'); dl.type = 'button'; dl.className = 'zipv-dl'; dl.title = 'Download ' + r.name; dl.setAttribute('aria-label', 'Download ' + r.name); dl.textContent = '\u2193';
        dl.onclick = (ev) => { ev.stopPropagation(); o.onFile(path); }; nm.append(dl);
        tr.ondblclick = (ev) => { ev.stopPropagation(); o.onFile(path); };
      }
      tb.append(tr);
    };
    if (dir) row(null, true);
    const rows = rowsAt(list, dir);
    rows.slice(0, 1000).forEach((r) => row(r, false));
    t.append(tb); sc.append(t); wrap.append(bar, sc);
    if (rows.length > 1000) { const m = document.createElement('div'); m.className = 'zipv-note'; m.textContent = `Showing 1,000 of ${num(rows.length)} items`; wrap.append(m); }
    if (!rows.length) { const m = document.createElement('div'); m.className = 'zipv-note'; m.textContent = 'This archive is empty'; wrap.append(m); }
    return wrap;
  }
  function note(text) { const d = document.createElement('div'); d.className = 'zipv-note'; d.textContent = text; return d; }
  g.PreviewCard.zip = { entries, view, note, extract };
})(window);
