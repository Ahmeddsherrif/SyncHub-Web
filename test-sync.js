// Offline test of the sync engine with a fake Drive. Run: node test-sync.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-')), root = path.join(tmp, 'Docs'); fs.mkdirSync(root);
const remote = new Map(); let clock = 1000, ids = 0;
const cfg = { sync: { folders: [] } };
const env = { cfg: () => cfg, save() {}, log: console.log, emit() {}, dataDir: path.join(tmp, 'data'), connected: () => true,
  trash: async (p) => fs.unlinkSync(p),
  async call(x) {
    if (x.action === 'syncensure') return { id: 'R' };
    if (x.action === 'synclist') return { files: [...remote].map(([p, v]) => ({ path: p, id: v.id, size: v.b.length, updated: v.up })) };
    if (x.action === 'syncput') { const b = Buffer.from(x.b64, 'base64'); const v = { id: 'f' + ++ids, b, up: ++clock }; remote.set(x.path, v); return { id: v.id, updated: v.up, size: b.length }; }
    if (x.action === 'file') { const v = [...remote.values()].find((q) => q.id === x.fid); return { b64: v.b.toString('base64') }; }
    if (x.action === 'syncdel') { for (const [p, v] of remote) if (v.id === x.fid) remote.delete(p); return { ok: true }; }
  } };
const sync = require('./sync')(env);
const settle = async () => { for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 30)); if (!sync.list().some((f) => f.status === 'syncing')) break; } await new Promise((r) => setTimeout(r, 60)); };
(async () => {
  fs.mkdirSync(path.join(root, 'sub')); fs.writeFileSync(path.join(root, 'a.txt'), 'one'); fs.writeFileSync(path.join(root, 'sub', 'b.txt'), 'two');
  const r = await sync.add(root); assert(r.ok); await settle();
  assert.deepStrictEqual([...remote.keys()].sort(), ['a.txt', 'sub/b.txt']); console.log('ok: initial upload');
  remote.set('c.txt', { id: 'fc', b: Buffer.from('from other pc'), up: ++clock }); sync.now(r.id); await settle();
  assert.strictEqual(fs.readFileSync(path.join(root, 'c.txt'), 'utf8'), 'from other pc'); console.log('ok: download new remote file');
  fs.writeFileSync(path.join(root, 'a.txt'), 'one edited!'); sync.now(r.id); await settle();
  assert.strictEqual(remote.get('a.txt').b.toString(), 'one edited!'); console.log('ok: upload local edit');
  fs.unlinkSync(path.join(root, 'sub', 'b.txt')); sync.now(r.id); await settle();
  assert(!remote.has('sub/b.txt')); console.log('ok: local delete -> remote delete');
  remote.delete('c.txt'); sync.now(r.id); await settle();
  assert(!fs.existsSync(path.join(root, 'c.txt'))); console.log('ok: remote delete -> local delete');
  fs.writeFileSync(path.join(root, 'a.txt'), 'local side'); remote.get('a.txt').b = Buffer.from('remote side'); remote.get('a.txt').up = ++clock; sync.now(r.id); await settle();
  assert.strictEqual(fs.readFileSync(path.join(root, 'a.txt'), 'utf8'), 'remote side');
  assert(fs.readdirSync(root).some((n) => /^a \(conflict .*\)\.txt$/.test(n))); console.log('ok: conflict keeps both');
  console.log('ALL PASSED'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
