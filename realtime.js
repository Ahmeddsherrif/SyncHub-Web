// Realtime push: streams one tiny Firebase Realtime Database path (REST + Server-Sent Events, no SDK).
// The path only ever holds {v: <hub version>, t: <timestamp>}; real data still comes from Apps Script/Drive.
// Uses Electron's network stack (net.fetch) so the Windows/system proxy and certificates are respected.
const { net } = require('electron');
module.exports = function realtime(onSignal, onState, log, info, trace) {
  const T = (m) => { try { (trace || info || log)('[Realtime] ' + m); } catch (e) {} };
  const redact = (u) => String(u).replace(/([?&]auth=)[^&]*/, '$1***').replace(/(\/sig\/)[^/.?]+/, '$1<key>');
  let attempt = 0, events = 0;
  let ctrl = null, stopped = true, timer = null, watchdog = null, backoff = 1000, session = 0, live = false;
  const setLive = (on) => { if (on === live) return; live = on; onState(on); if (on && info) info('Realtime push connected (instant sync across devices)'); };
  const clear = () => { clearTimeout(timer); clearTimeout(watchdog); if (ctrl) { try { ctrl.abort(); } catch (e) {} ctrl = null; } };
  function stop() { T('stop() called (was ' + (stopped ? 'already stopped' : 'running') + ', live=' + live + ')'); stopped = true; session++; clear(); live = true; setLive(false); }
  function start(base, key, secret) {
    T(`start(): base=${base ? String(base).replace(/\/+$/, '') : '(empty)'} keyLen=${key ? String(key).length : 0} secret=${secret ? 'yes(len ' + secret.length + ')' : 'no'}`);
    stop(); stopped = false; backoff = 1000; attempt = 0;
    open(base.replace(/\/+$/, '') + '/sig/' + encodeURIComponent(key) + '.json' + (secret ? '?auth=' + encodeURIComponent(secret) : ''), session); }
  function retry(id, u, why, quiet) {
    if (stopped || id !== session) { T(`retry ignored (stopped=${stopped}, stale session=${id !== session}): ${why}`); return; }
    T(`FAILED at attempt #${attempt}: ${why}; next attempt in ${backoff} ms`);
    setLive(false); clear();
    if (why && !quiet) log(`Realtime push not connected: ${why}. Retrying in ${Math.round(backoff / 1000)} s`);
    timer = setTimeout(() => open(u, id), backoff); backoff = Math.min(backoff * 2, 30000);
  }
  async function open(u, id) {
    if (stopped || id !== session) return;
    const n = ++attempt, t0 = Date.now(); events = 0; let cur = {}, first = true;   // first: the snapshot Firebase sends right after connecting
    T(`attempt #${n}: GET ${redact(u)} (Accept: text/event-stream)`);
    const c = new AbortController(); ctrl = c;
    const arm = (ms, why) => { clearTimeout(watchdog); watchdog = setTimeout(() => { if (id === session) { T(`watchdog fired after ${ms} ms (${Date.now() - t0} ms since attempt start)`); retry(id, u, why); } }, ms); };
    arm(20000, 'no answer from Firebase within 20 s (network or proxy)');
    let res;
    try { res = await net.fetch(u, { headers: { Accept: 'text/event-stream' }, signal: c.signal }); }
    catch (e) {
      const cause = e && e.cause ? ` cause=${e.cause.code || ''} ${e.cause.message || e.cause}` : '';
      T(`attempt #${n}: net.fetch threw after ${Date.now() - t0} ms: name=${e && e.name} msg=${e && e.message} code=${e && e.code || ''}${cause} aborted=${c.signal.aborted}`);
      if (id === session && !c.signal.aborted) retry(id, u, e.message || 'network error'); return;
    }
    T(`attempt #${n}: response headers received after ${Date.now() - t0} ms: HTTP ${res.status} ${res.statusText || ''} content-type=${res.headers.get('content-type')} url=${redact(res.url || u)}${res.redirected ? ' (redirected)' : ''}`);
    if (id !== session) return;
    if (res.status !== 200) {
      let body = ''; try { body = (await res.text()).slice(0, 300); } catch (e) {}
      T(`attempt #${n}: non-200 body: ${body}`);
      retry(id, u, `HTTP ${res.status}; check the database link, the realtime password and that the channel key is added in Firebase`); return; }
    T(`attempt #${n}: stream open, marking live`); backoff = 1000; setLive(true); arm(75000, 'connection went quiet');   // Firebase sends a keep-alive about every 30 s
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) { T(`attempt #${n}: stream ended by server after ${Date.now() - t0} ms, ${events} event(s)`); break; }
        if (id !== session) return;
        arm(75000, 'connection went quiet'); buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event:\s*(.+)$/m.exec(block), dt = /^data:\s*(.*)$/m.exec(block);
          events++;
          T(`attempt #${n}: event=${ev ? ev[1] : '(none)'} data=${dt ? dt[1].slice(0, 200) : '(none)'}`);
          if (!ev || !dt) continue;
          if (ev[1] === 'cancel' || ev[1] === 'auth_revoked') return retry(id, u, 'access was revoked by Firebase');
          if (ev[1] !== 'put' && ev[1] !== 'patch') continue;
          try {
            // Firebase streams only what changed, so keep the last full {v,t,f,s} and merge each event into it.
            // f = the synced folder that changed (empty = unknown, treat as "anything"), s = the device that made the change.
            const m = JSON.parse(dt[1]); let v;
            if (m.path === '/') cur = m.data && typeof m.data === 'object' ? (ev[1] === 'patch' ? { ...cur, ...m.data } : { ...m.data }) : {};
            else { const k = m.path.replace(/^\//, ''); if (m.data === null) delete cur[k]; else cur[k] = m.data; }
            if (m.path === '/' && m.data && m.data.v !== undefined) v = m.data.v; else if (m.path === '/v') v = m.data; else if (m.path === '/t' || m.path === '/f' || m.path === '/s' || (m.path === '/' && m.data && m.data.t)) v = null;
            if (v === undefined && m.path === '/') first = false;   // empty channel: nothing to catch up on
            if (v !== undefined) {
              const info = { initial: first, t: Number(cur.t) || 0, f: String(cur.f || ''), s: String(cur.s || '') };
              first = false;
              T(`signal received v=${v} folder=${info.f || '(any)'} from=${info.s ? info.s.slice(0, 8) : '(unknown)'}${info.initial ? ' [first event after connecting]' : ''}`); onSignal(v, info);
            }
          } catch (e) { T('event parse error: ' + e.message); }
        }
      }
      if (id === session) retry(id, u, 'Firebase closed the stream', events > 0 || Date.now() - t0 > 20000);   // Firebase recycles idle streams about hourly: reconnecting at once is normal, not worth a warning
    } catch (e) { T(`attempt #${n}: stream read error after ${Date.now() - t0} ms: ${e && e.name}: ${e && e.message}`); if (id === session && !c.signal.aborted) retry(id, u, e.message || 'stream error'); }
  }
  return { start, stop };
};
