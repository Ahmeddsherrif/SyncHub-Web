/* gtd.js: Getting Things Done on top of hubs.
   Loaded after app.js. Uses its globals (S, el, icon, mutate, apply, addItem, liveItem, openHub, jumpTo, softDel, viewBtn, onRender, PREFS, toast).
   Model: hubs Inbox / Next Actions / Waiting For / Projects / Someday/Maybe / Tickler / Reference are system hubs (see app.js GTD_HUBS).
   Item fields added: task (bool), done, doneTs, ctx (@context), est (minutes), energy (low|med|high), due (YYYY-MM-DD),
   waitFor, waitTs (Waiting For), proj (id of a Projects item). Items in Next Actions / Waiting For are tasks automatically. */
(() => {
const NA = 'Next Actions', WF = 'Waiting For', PR = 'Projects', SM = 'Someday/Maybe', TK = 'Tickler', REF = 'Reference';
const DAY = 864e5, REVIEW_EVERY = 7 * DAY, WAIT_STALE = 7 * DAY;
const CTX_DEFAULT = ['@computer', '@phone', '@errands', '@home', '@office', '@anywhere'];
Object.assign(IC, {
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6Z"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>'
});

/* ---------- model helpers ---------- */
const live = () => HI().filter(i => !i.pending && !i.deletedAt);
const isTask = it => it.task === true || (it.task !== false && (it.cat === NA || it.cat === WF));
const pad = n => String(n).padStart(2, '0');
const dayStr = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const todayStr = () => dayStr(Date.now());
const tomorrowStr = () => dayStr(Date.now() + DAY);
const labelOf = it => it.comment || it.name || String(it.text || '').replace(/\s+/g, ' ').trim().slice(0, 220) || kindOf2(it);
const ctxList = () => { const s = new Set([...CTX_DEFAULT, ...PREFS.json('ctx', [])]); S.items.forEach(i => i.ctx && s.add(i.ctx)); return [...s]; };
const projects = () => live().filter(i => i.cat === PR);
const openTasksOf = pid => live().filter(i => isTask(i) && !i.done && i.proj === pid);
const nextActions = () => live().filter(i => i.cat === NA && isTask(i) && !i.done);
const dueNow = () => { const t = todayStr(); return live().filter(i => !i.done && i.due && i.due <= t && (isTask(i) || i.cat === TK)); };
const engageItems = () => { const d = new Set(dueNow().map(i => i.id)); return [...dueNow(), ...nextActions().filter(i => !d.has(i.id))]; };
const stalled = () => projects().filter(p => !openTasksOf(p.id).length);
const lastReview = () => +PREFS.get('gtd_review', '0') || 0;
const reviewDue = () => Date.now() - lastReview() > REVIEW_EVERY;
const upd = (it, patch) => mutate('update', { id: it.id, patch }, () => Object.assign(it, patch));
const goItem = it => { openHub(it.cat); setTimeout(() => jumpTo(it.id), 280); };
const estLabel = m => m < 60 ? m + 'm' : (m / 60) + 'h';
const dayLabel = d => { const t = todayStr(); if (d === t) return 'Today'; if (d === tomorrowStr()) return 'Tomorrow'; return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const ageDays = ms => Math.max(0, Math.floor((Date.now() - ms) / DAY));
async function createItem(text, cat, fields) {
  const { j, id } = await addItem({ type: 'text', text, cat });
  apply(j);
  if (fields && Object.keys(fields).length) await mutate('update', { id, patch: fields }, () => { const x = liveItem(id); if (x) Object.assign(x, fields); });
  return id;
}
const setDone = (it, v) => upd(it, { task: true, done: v, doneTs: v ? Date.now() : null });

/* ---------- small modal helper ---------- */
function modal(cls) {
  const d = el('dialog', { class: 'gtd-dlg ' + (cls || '') });
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('mousedown', e => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}
const field = (label, ctl) => el('label', { class: 'gd-f' }, el('span', {}, label), ctl);
/* pill buttons instead of a drop-down: one tap, always visible (used for Time needed and Energy) */
function chipGroup(opts, val) {
  let cur = val == null ? '' : String(val);
  const box = el('div', { class: 'gd-chips', role: 'radiogroup' });
  const paint = () => box.querySelectorAll('button').forEach(b => { const on = b.dataset.v === cur; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  opts.forEach(([v, t]) => box.append(el('button', { type: 'button', role: 'radio', 'data-v': String(v), onclick: () => { cur = String(v); paint(); } }, t)));
  paint();
  return { node: box, get value() { return cur; } };
}
const selectOf = (opts, val) => { const s = el('select', {}); opts.forEach(([v, t]) => s.append(el('option', { value: v }, t))); s.value = val == null ? '' : String(val); return s; };

/* task detail fields (context, time, energy, project, due) shared by Process and the "Edit task details" dialog */
let dlId = 0;
function taskFields(it, withText) {
  const lid = 'gd-ctx-' + (++dlId);
  const ta = el('textarea', { class: 'gd-ta', rows: '3', placeholder: 'Next action: start with a verb (e.g. “Call the dentist”)' });
  ta.value = it.type === 'text' ? (it.text || '') : (it.comment || '');
  const ctx = el('input', { type: 'text', list: lid, placeholder: '@context', maxlength: '30' }); ctx.value = it.ctx || '';
  const dl = el('datalist', { id: lid }, ...ctxList().map(c => el('option', { value: c })));
  const est = chipGroup([['', 'Any'], ...[5, 10, 15, 30, 45, 60, 90, 120, 180].map(m => [m, estLabel(m)])], it.est);
  const energy = chipGroup([['', 'Any'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']], it.energy);
  const proj = selectOf([['', 'No project'], ...projects().map(p => [p.id, labelOf(p).slice(0, 60)])], it.proj);
  const due = el('input', { type: 'date' }); due.value = it.due || '';
  const box = el('div', { class: 'gd-form' },
    withText ? ta : '',
    el('div', { class: 'gd-grid' },
      el('div', { class: 'gd-f span2' }, el('span', {}, 'Time needed'), est.node),
      el('div', { class: 'gd-f span2' }, el('span', {}, 'Energy'), energy.node),
      field('Context', ctx), field('Project', proj),
      field('Due date (hard deadlines only)', due)), dl);
  const read = () => {
    let c = ctx.value.trim(); if (c && c[0] !== '@') c = '@' + c;
    if (c && !ctxList().includes(c)) PREFS.setJson('ctx', [...new Set([...PREFS.json('ctx', []), c])]);
    const p = { ctx: c || null, est: est.value ? +est.value : null, energy: energy.value || null, proj: proj.value || null, due: due.value || null };
    if (withText) { const t = ta.value.trim(); if (t) { if (it.type === 'text') p.text = t; else p.comment = t; } }
    return p;
  };
  return { box, read, focus: () => (withText ? ta : ctx).focus() };
}

/* ---------- Clarify / Process Inbox ---------- */
function process(ids, opts) {
  opts = opts || {};
  const q = ids.slice(); let i = 0, step = 'root';
  const d = modal('gd-proc');
  const cur = () => { while (i < q.length) { const it = liveItem(q[i]); if (it) return it; i++; } return null; };
  const next = () => { i++; step = 'root'; paint(); };
  const mv = (it, patch, msg) => { upd(it, patch); toast(msg, true); next(); };
  const go = s => { step = s; paint(); };
  const kb = (label, key, fn, cls, sub) => el('button', { type: 'button', class: 'gd-b ' + (cls || ''), 'data-k': key, onclick: fn },
    el('span', { class: 'gd-bt' }, label, sub ? el('small', {}, sub) : ''), el('kbd', {}, key.length > 1 ? (key === 'arrowright' ? '→' : '⌫') : key.toUpperCase()));
  /* Preview body: the same renderers the hubs use (link card + thumbnail, image, text/snippet/rich, ZIP list, file chip), scrollable */
  const ytId = u => { try { const x = new URL(u), h = x.hostname.replace(/^www\.|^m\./, ''); if (h === 'youtu.be') return x.pathname.slice(1, 12); if (h === 'youtube.com' || h === 'music.youtube.com') return x.searchParams.get('v') || (/^\/(shorts|embed|live)\/([\w-]{11})/.exec(x.pathname) || [])[2] || ''; } catch (e) {} return ''; };
  function previewOf(it) {
    const box = el('div', { class: 'gd-pv' });
    try {
      if (isLinkItem(it)) {
        const url = linkUrlOf(it), yt = url && ytId(url);
        box.classList.add('gd-pv-link');
        if (url) box.append(el('div', { class: 'gd-url' }, url));
        if (yt && !hasLinkThumb(it)) { const im = el('img', { class: 'gd-yt', alt: 'Video thumbnail', src: 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg', loading: 'lazy' }); im.onerror = () => im.remove(); box.append(im); }
        const lc = linkCard(it); if (lc) box.append(lc);
        if (!url) box.append(el('div', { class: 'gd-text' }, labelOf(it)));
      } else if (isZipItem(it)) {
        box.classList.add('gd-pv-zip');
        const ph = el('div', { class: 'zipv-box' }, PreviewCard.zip.note('Reading archive…')); box.append(ph);
        previewBodyFor(it, true).then(b => b && ph.replaceChildren(...b.childNodes)).catch(() => {});
      } else box.append(cardContent(it, 'card peek-view'));
    } catch (e) { box.replaceChildren(el('div', { class: 'gd-text' }, labelOf(it))); }
    return box;
  }
  const card = it => el('div', { class: 'gd-card' },
    el('div', { class: 'gd-kind' }, kindOf2(it), it.pending ? ' · saving…' : ' · captured ' + ago(it.ts)),
    it.comment ? el('div', { class: 'gd-cmt' }, it.comment) : '',
    previewOf(it));
  const back = () => kb('Back', 'backspace', () => go(step === 'no' || step === 'yes' ? 'root' : (step === 'date' ? 'yes' : 'yes')), 'ghost');
  const save = (fn) => el('button', { type: 'button', class: 'pri gd-save', title: 'Ctrl+Enter', onclick: fn }, 'Save');
  function stepEl(it) {
    if (step === 'root') return el('div', { class: 'gd-step' },
      el('div', { class: 'gd-q' }, 'Is it actionable?', el('small', {}, 'Is there something you need to do about it?')),
      el('div', { class: 'gd-bs' }, kb('Yes, it needs action', 'y', () => go('yes'), 'good'), kb('No, it’s just information', 'n', () => go('no')), kb('Skip for now', 'arrowright', next, 'ghost')));
    if (step === 'no') return el('div', { class: 'gd-step' },
      el('div', { class: 'gd-q' }, 'Not actionable. What should happen to it?'),
      el('div', { class: 'gd-bs' },
        kb('Trash', 't', () => { softDel(it); next(); }, 'bad', 'Not needed'),
        kb('Reference', 'r', () => mv(it, { cat: REF, task: false }, 'Filed to Reference'), '', 'Might need the info later'),
        kb('Someday / Maybe', 's', () => mv(it, { cat: SM, task: false }, 'Moved to Someday/Maybe'), '', 'Not now, maybe later'),
        kb('Tickler', 'k', () => go('date'), '', 'Bring it back on a date'), back()));
    if (step === 'yes') return el('div', { class: 'gd-step' },
      el('div', { class: 'gd-q' }, 'What will you do with it?', el('small', {}, 'If it takes more than one step, it’s a project.')),
      el('div', { class: 'gd-bs' },
        kb('Do it now', 'd', () => mv(it, { cat: NA, task: true, done: true, doneTs: Date.now() }, 'Marked done'), 'good', 'Takes under 2 minutes'),
        kb('Next action', 'n', () => go('next'), '', 'Single step, do it myself'),
        kb('Waiting for…', 'w', () => go('wait'), '', 'Delegate it'),
        kb('Project', 'p', () => go('proj'), '', 'More than one step'),
        kb('Tickler', 'k', () => go('date'), '', 'Defer to a date'), back()));
    if (step === 'next') { const f = taskFields(it, true); setTimeout(() => f.focus(), 30);
      return el('div', { class: 'gd-step' }, el('div', { class: 'gd-q' }, 'Next action'), f.box,
        el('div', { class: 'gd-bs row' }, save(() => mv(it, { cat: NA, task: true, done: false, ...f.read() }, 'Added to Next Actions')), back())); }
    if (step === 'wait') { const who = el('input', { type: 'text', placeholder: 'Who are you waiting for?', maxlength: '60' }); who.value = it.waitFor || ''; const due = el('input', { type: 'date' }); due.value = it.due || '';
      setTimeout(() => who.focus(), 30);
      return el('div', { class: 'gd-step' }, el('div', { class: 'gd-q' }, 'Waiting for'), el('div', { class: 'gd-form' }, el('div', { class: 'gd-grid' }, field('Delegated to', who), field('Follow up on (optional)', due))),
        el('div', { class: 'gd-bs row' }, save(() => mv(it, { cat: WF, task: true, done: false, waitFor: who.value.trim() || null, waitTs: Date.now(), due: due.value || null }, 'Added to Waiting For')), back())); }
    if (step === 'proj') { const out = el('textarea', { class: 'gd-ta', rows: '2', placeholder: 'Desired outcome (e.g. “Website relaunched”)' }); out.value = it.type === 'text' ? (it.text || '') : (it.comment || '');
      const first = el('input', { type: 'text', placeholder: 'First next action (optional, start with a verb)', maxlength: '200' }); setTimeout(() => first.focus(), 30);
      return el('div', { class: 'gd-step' }, el('div', { class: 'gd-q' }, 'New project', el('small', {}, 'Name the outcome, then the very next physical step.')),
        el('div', { class: 'gd-form' }, out, field('First next action', first)),
        el('div', { class: 'gd-bs row' }, save(async () => {
          const t = out.value.trim(), patch = { cat: PR, task: false, done: null }; if (t) { if (it.type === 'text') patch.text = t; else patch.comment = t; }
          const fa = first.value.trim(); upd(it, patch); toast('Project created', true);
          if (fa) createItem(fa, NA, { task: true, proj: it.id }); next(); }), back())); }
    if (step === 'date') { const dt = el('input', { type: 'date' }); dt.value = it.due || tomorrowStr(); setTimeout(() => dt.focus(), 30);
      return el('div', { class: 'gd-step' }, el('div', { class: 'gd-q' }, 'Tickler', el('small', {}, 'It will show up in Engage on that date.')), el('div', { class: 'gd-form' }, field('Remind me on', dt)),
        el('div', { class: 'gd-bs row' }, save(() => { if (!dt.value) return; mv(it, { cat: TK, task: false, due: dt.value }, 'Scheduled for ' + dayLabel(dt.value)); }), back())); }
    return '';
  }
  function paint() {
    const it = cur(); d.replaceChildren();
    const head = el('div', { class: 'gd-h' }, el('b', {}, opts.title || 'Process Inbox'), el('span', { class: 'gd-n' }, it ? (i + 1) + ' of ' + q.length : ''),
      el('button', { class: 'gd-x', type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('x', 16)));
    if (!it) { d.append(head, el('div', { class: 'gd-done' }, icon('check', 36), el('b', {}, opts.single ? 'All set' : 'Inbox zero'),
      el('p', {}, opts.single ? 'That item is clarified.' : 'Everything is captured and clarified. Nice work.'), el('button', { class: 'pri', type: 'button', onclick: () => d.close() }, 'Close'))); return; }
    d.append(head, el('div', { class: 'gd-prog', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round((i + 1) / q.length * 100) + '%' })), card(it), stepEl(it));
  }
  d.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { const b = d.querySelector('.gd-save'); if (b) { e.preventDefault(); b.click(); } return; }
    if (e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(), b = d.querySelector('[data-k="' + (k === ' ' ? '' : k) + '"]');
    if (b) { e.preventDefault(); b.click(); }
  });
  paint();
}
function processInbox() {
  const ids = live().filter(i => i.cat === INBOX).sort((a, b) => (a.ts || 0) - (b.ts || 0)).map(i => i.id);
  if (!ids.length) { toast('Inbox is empty. Nice!', true); return; }
  process(ids, { title: 'Process Inbox' });
}

/* moving a card to another hub gives it that hub's UI (check box for actions, date for Tickler, who/when for Waiting For) and drops the old hub's extras */
window.gtdMovePatch = cat => {
  const isT = cat === NA || cat === WF, p = { cat, task: isT, done: null, doneTs: null };
  if (cat !== NA && cat !== WF && cat !== TK && cat !== PR) p.due = null;
  if (cat !== WF) { p.waitFor = null; p.waitTs = null; } else p.waitTs = Date.now();
  if (!isT) p.proj = null;
  if (cat !== NA && cat !== WF) { p.ctx = null; p.est = null; p.energy = null; }
  return p;
};
window.gtdAfterMove = () => {};
window.gtdProcess = processInbox;

/* ---------- item decorations (called from app.js) ---------- */
window.gtdClass = it => isTask(it) ? ' gtd-task' + (it.done ? ' gtd-done' : '') : '';
window.gtdCheck = it => !isTask(it) || it.pending ? '' : el('button', { class: 'gcheck' + (it.done ? ' on' : ''), type: 'button', title: it.done ? 'Mark as not done' : 'Mark as done', 'aria-label': it.done ? 'Mark as not done' : 'Mark as done', 'aria-pressed': String(!!it.done),
  onclick: e => { e.stopPropagation(); setDone(it, !it.done); } }, icon('check', 12));
window.gtdChips = it => {
  if (it.pending) return '';
  const c = [], t = todayStr(), chip = (txt, ic, cls) => el('span', { class: 'gchip ' + (cls || '') }, ic ? icon(ic, 11) : '', txt);
  if (it.cat === PR) { const n = openTasksOf(it.id).length; c.push(n ? chip(n + ' open', 'list') : chip('Stalled: no next action', 'flag', 'warn')); }
  if (isTask(it)) {
    if (it.cat === WF) { const w = it.waitTs || it.ts, a = ageDays(w); c.push(chip((it.waitFor || 'Someone') + ' · ' + a + 'd', 'clock', !it.done && Date.now() - w > WAIT_STALE ? 'warn' : '')); }
    if (it.ctx) c.push(chip(it.ctx, '', 'ctx'));
    if (it.est) c.push(chip(estLabel(it.est), 'clock'));
    if (it.energy) c.push(chip({ low: 'Low energy', med: 'Medium energy', high: 'High energy' }[it.energy] || it.energy, 'bolt'));
    if (it.proj) { const p = liveItem(it.proj); if (p) c.push(chip(labelOf(p).slice(0, 28), 'flag', 'proj')); }
  }
  if (it.due || it.cat === TK) { const dc = chip(it.due ? dayLabel(it.due) : 'Undated', 'cal', (it.due ? (!it.done && it.due < t ? 'bad' : it.due === t ? 'warn' : '') : 'undated') + ' gchip-date'); dc.title = it.due ? 'Click to change the date' : 'Click to set a date'; dc.style.cursor = 'pointer'; dc.setAttribute('role', 'button'); dc.tabIndex = 0;
    dc.addEventListener('click', e => { e.stopPropagation(); pickDate(it); }); dc.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pickDate(it); } }); c.push(dc); }
  return c.length ? el('span', { class: 'gchips' }, ...c) : '';
};
function pickDate(it) {
  const d = modal('gd-small gd-cal'), t = todayStr();
  let sel = it.due || '', base = new Date((sel || t) + 'T00:00:00'); base.setDate(1);
  const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const title = el('b', {}, it.cat === TK ? 'Remind me on' : 'Due date');
  const sub = el('span', { class: 'gc-sub' }, ''), grid = el('div', { class: 'gc-grid', role: 'grid' }), lbl = el('div', { class: 'gc-month' });
  const readout = el('div', { class: 'gc-read' });
  const save = v => { upd(it, { due: v || null }); d.close(); };
  const pick = v => { sel = v; draw(); };
  function draw() {
    lbl.textContent = MON[base.getMonth()] + ' ' + base.getFullYear();
    readout.replaceChildren(icon('cal', 14), el('span', {}, sel ? new Date(sel + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : 'No date set'));
    const first = new Date(base), start = new Date(base); start.setDate(1 - first.getDay());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const x = new Date(start); x.setDate(start.getDate() + i); const v = dayStr(x.getTime());
      cells.push(el('button', { type: 'button', class: 'gc-d' + (x.getMonth() !== base.getMonth() ? ' out' : '') + (v === t ? ' today' : '') + (v === sel ? ' sel' : '') + (v < t && v !== sel ? ' past' : ''),
        'aria-label': x.toDateString(), 'aria-pressed': String(v === sel), onclick: () => pick(v), ondblclick: () => save(v) }, String(x.getDate())));
    }
    grid.replaceChildren(...['S','M','T','W','T','F','S'].map(w => el('span', { class: 'gc-w' }, w)), ...cells);
  }
  const nav = n => () => { base.setMonth(base.getMonth() + n); draw(); };
  const presets = [['Today', 0], ['Tomorrow', 1], ['Next week', 7], ['Next month', 30]].map(([l, n]) => el('button', { type: 'button', class: 'gc-p' + (sel === dayStr(Date.now() + n * DAY) ? ' on' : ''), onclick: () => { const v = dayStr(Date.now() + n * DAY); base = new Date(v + 'T00:00:00'); base.setDate(1); pick(v); presets.forEach((p, i) => p.classList.toggle('on', i === presets.indexOf(p) && sel === dayStr(Date.now() + [0, 1, 7, 30][i] * DAY))); } }, l));
  d.append(el('div', { class: 'gd-h' }, el('div', { class: 'gc-ht' }, title, sub), el('button', { class: 'gd-x', type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('x', 16))),
    el('div', { class: 'gc-body' },
      el('div', { class: 'gc-presets' }, ...presets),
      el('div', { class: 'gc-nav' }, el('button', { type: 'button', class: 'gc-n prev', 'aria-label': 'Previous month', onclick: nav(-1) }, icon('chev', 15)), lbl,
        el('button', { type: 'button', class: 'gc-n', 'aria-label': 'Next month', onclick: nav(1) }, icon('chev', 15))),
      grid, readout),
    el('div', { class: 'gd-bs row gc-foot' },
      it.due ? el('button', { type: 'button', class: 'gc-clear', onclick: () => save('') }, 'Clear') : '', el('span', { style: 'flex:1' }),
      el('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), el('button', { class: 'pri', type: 'button', onclick: () => save(sel) }, 'Save')));
  sub.textContent = labelOf(it).slice(0, 48);
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('.gc-d,.gc-n,.gc-p,button')) { e.preventDefault(); save(sel); } });
  draw();
  setTimeout(() => (d.querySelector('.gc-d.sel') || d.querySelector('.gc-d.today'))?.focus(), 30);
}
function editTask(it) {
  const f = taskFields(it, false), d = modal('gd-small');
  d.append(el('div', { class: 'gd-h' }, el('b', {}, 'Task details'), el('button', { class: 'gd-x', type: 'button', onclick: () => d.close() }, icon('x', 16))),
    el('div', { class: 'gd-card' }, el('div', { class: 'gd-text' }, labelOf(it))), f.box,
    el('div', { class: 'gd-bs row' }, el('button', { class: 'pri', type: 'button', onclick: () => { upd(it, { task: true, ...f.read() }); d.close(); } }, 'Save')));
  setTimeout(() => f.focus(), 30);
}
async function addNextTo(p) {
  const t = await ask({ title: 'Next action for this project', label: 'Start with a verb…', ok: 'Add' });
  if (t) { createItem(t, NA, { task: true, proj: p.id }).then(() => toast('Next action added', true)); }
}
window.gtdMenu = it => {
  if (it.pending) return [];
  const A = [], mvTo = (cat, extra) => ({ label: 'Move to ' + cat, icon: 'hub', run: () => { upd(it, window.gtdMovePatch(cat)); toast('Moved to ' + cat, true); } });
  A.push({ label: 'Clarify…', icon: 'wand', run: () => process([it.id], { title: 'Clarify', single: true }) });
  if (isTask(it)) {
    A.push({ label: it.done ? 'Mark as not done' : 'Mark as done', icon: 'check', run: () => setDone(it, !it.done) });
    A.push({ label: 'Edit task details…', icon: 'tune', run: () => editTask(it) });
    if (it.cat !== NA && it.cat !== WF) A.push({ label: 'Not a task', icon: 'x', run: () => upd(it, { task: false, done: null }) });
  } else if (it.cat !== PR) A.push({ label: 'Make a task', icon: 'check', run: () => upd(it, { task: true }) });
  if (it.cat === PR) A.push({ label: 'Add next action…', icon: 'plus', run: () => addNextTo(it) });
  A.push({ label: it.due ? 'Change date…' : 'Set date…', icon: 'cal', run: () => pickDate(it) });
  if (it.cat !== INBOX) A.push(mvTo(INBOX, { task: false, done: null }));
  if (it.cat !== NA) A.push(mvTo(NA, { task: true, done: false }));
  if (it.cat !== WF) A.push(mvTo(WF, { task: true, done: false, waitTs: Date.now() }));
  if (it.cat !== SM) A.push(mvTo(SM, { task: false }));
  if (it.cat !== REF) A.push(mvTo(REF, { task: false }));
  if (it.cat !== TK) A.push(mvTo(TK));
  return A;
};

/* ---------- navigation ---------- */
window.gtdNav = () => {
  const n = engageItems().length, inbox = live().filter(i => i.cat === INBOX).length;
  return [el('div', { class: 'side-h lib-sec' }, el('span', {}, 'GTD')),
    el('nav', { class: 'nav lib-sec' },
      el('button', { class: 'navbtn', type: 'button', title: 'Process Inbox', onclick: processInbox }, icon('tune', 18), el('span', { class: 'nav-label' }, 'Process Inbox'), inbox ? el('span', { class: 'n' }, inbox) : ''),
      viewBtn('engage', 'Engage', 'check', n || ''), viewBtn('review', 'Weekly review', 'wand', reviewDue() ? '!' : ''))];
};

/* ---------- Engage ---------- */
const ENG = Object.assign({ ctx: '', time: 0, energy: '' }, PREFS.json('eng', {}));
const saveEng = () => { PREFS.setJson('eng', ENG); render(); };
const ENERGY = { low: 1, med: 2, high: 3 };
function row(it, o) {
  o = o || {};
  const done = !!it.done, p = it.proj && liveItem(it.proj);
  return el('div', { class: 'gr' + (done ? ' done' : '') },
    isTask(it) ? el('button', { class: 'gcheck' + (done ? ' on' : ''), type: 'button', 'aria-label': 'Mark as done', title: 'Mark as done', onclick: () => setDone(it, !done) }, icon('check', 12))
      : el('button', { class: 'gcheck tk', type: 'button', title: 'Clarify', 'aria-label': 'Clarify', onclick: () => process([it.id], { title: 'Clarify', single: true }) }, icon('wand', 12)),
    el('button', { class: 'gr-t', type: 'button', title: 'Open in ' + it.cat, onclick: () => goItem(it) }, labelOf(it)),
    window.gtdChips(it) || '',
    el('span', { class: 'gr-h' }, it.cat));
}
function renderEngage() {
  const root = $('#engage'), t = todayStr();
  const all = engageItems(), ctxs = [...new Set(all.map(i => i.ctx).filter(Boolean))].sort();
  if (ENG.ctx && !ctxs.includes(ENG.ctx)) ENG.ctx = '';
  const fits = i => (!ENG.ctx || i.ctx === ENG.ctx) && (!ENG.time || !i.est || i.est <= ENG.time) && (!ENG.energy || !i.energy || ENERGY[i.energy] <= ENERGY[ENG.energy]);
  const sorter = (a, b) => (a.due || '9999') .localeCompare(b.due || '9999') || (a.est || 999) - (b.est || 999) || (a.ts || 0) - (b.ts || 0);
  const dueIds = new Set(dueNow().map(i => i.id));
  const due = all.filter(i => dueIds.has(i.id) && fits(i)).sort(sorter), rest = all.filter(i => !dueIds.has(i.id) && fits(i)).sort(sorter);
  const chip = (txt, on, fn) => el('button', { type: 'button', class: 'gf' + (on ? ' on' : ''), onclick: fn }, txt);
  const time = selectOf([['0', 'Any time'], ['5', '5 min or less'], ['15', '15 min or less'], ['30', '30 min or less'], ['60', '1 hour or less'], ['120', '2 hours or less']], String(ENG.time));
  time.onchange = () => { ENG.time = +time.value; saveEng(); };
  const sec = (title, list, cls) => list.length ? el('section', { class: 'gsec ' + (cls || '') }, el('h3', {}, title, el('small', {}, list.length)), ...list.map(i => row(i))) : '';
  root.replaceChildren(
    el('div', { class: 'gfilters' },
      el('div', { class: 'gf-row' }, el('span', { class: 'gf-l' }, 'Where / with what'), chip('All', !ENG.ctx, () => { ENG.ctx = ''; saveEng(); }), ...ctxs.map(c => chip(c, ENG.ctx === c, () => { ENG.ctx = c; saveEng(); }))),
      el('div', { class: 'gf-row' }, el('span', { class: 'gf-l' }, 'Time available'), time, el('span', { class: 'gf-l', style: 'margin-left:14px' }, 'Energy'),
        ...[['', 'Any'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']].map(([v, l]) => chip(l, ENG.energy === v, () => { ENG.energy = v; saveEng(); })))),
    sec('Due today and overdue', due, 'due'),
    sec('Next actions', rest),
    !due.length && !rest.length ? el('div', { class: 'empty' }, el('div', { class: 'big' }, icon('check', 26)), el('b', {}, all.length ? 'Nothing matches these filters' : 'No next actions yet'),
      el('p', {}, all.length ? 'Loosen the context, time or energy filters.' : 'Process your Inbox to turn what you captured into next actions.'),
      all.length ? '' : el('button', { class: 'pri', type: 'button', onclick: processInbox }, 'Process Inbox')) : '');
}

/* ---------- Weekly review ---------- */
const RV = { done: {}, swept: 0 };
function renderReview() {
  const root = $('#review'), a = document.activeElement;
  if (root.contains(a) && a.matches('input,textarea')) return;   // don't wipe a half-typed capture
  const inbox = live().filter(i => i.cat === INBOX), na = nextActions(), noCtx = na.filter(i => !i.ctx).length;
  const doneNA = live().filter(i => i.cat === NA && isTask(i) && i.done);
  const wf = live().filter(i => i.cat === WF && !i.done).sort((x, y) => (x.waitTs || x.ts) - (y.waitTs || y.ts));
  const st = stalled(), prj = projects(), t = todayStr(), horizon = dayStr(Date.now() + 14 * DAY);
  const ahead = live().filter(i => !i.done && i.due && i.due <= horizon).sort((x, y) => x.due.localeCompare(y.due));
  const sm = live().filter(i => i.cat === SM);
  const last = lastReview();
  const btn = (txt, fn, cls) => el('button', { type: 'button', class: cls || '', onclick: fn }, txt);
  const sweep = el('input', { type: 'text', class: 'gd-sweep', placeholder: 'Anything on your mind? Type it and press Enter', maxlength: '300' });
  sweep.onkeydown = async e => { if (e.key !== 'Enter' || !sweep.value.trim()) return; const v = sweep.value.trim(); sweep.value = ''; RV.swept++; await createItem(v, INBOX, {}); toast('Captured to Inbox', true); };
  const steps = [
    ['sweep', 'Get clear: empty your head', 'Capture everything still on your mind: commitments, ideas, worries. Don’t organize yet.', [sweep, RV.swept ? el('small', { class: 'gr-note' }, RV.swept + ' captured this session') : '']],
    ['inbox', 'Get clear: process the Inbox', inbox.length ? inbox.length + ' item' + (inbox.length === 1 ? '' : 's') + ' waiting to be clarified.' : 'Inbox zero.', [inbox.length ? btn('Process Inbox', processInbox, 'pri') : '']],
    ['na', 'Get current: review Next Actions', na.length + ' open' + (noCtx ? ', ' + noCtx + ' without a context' : '') + '. Mark finished ones done, drop what no longer matters.',
      [btn('Open Next Actions', () => openHub(NA)), btn('Engage view', () => { S.view = 'engage'; render(); }), doneNA.length ? btn('Clear ' + doneNA.length + ' completed', () => clearDone(doneNA)) : '']],
    ['wf', 'Get current: review Waiting For', wf.length ? 'Follow up on anything that has been quiet too long.' : 'Nothing is waiting on anyone.', [el('div', { class: 'grs' }, ...wf.map(i => {
      const w = i.waitTs || i.ts, stale = Date.now() - w > WAIT_STALE;
      return el('div', { class: 'gr' }, el('button', { class: 'gr-t', type: 'button', onclick: () => goItem(i) }, labelOf(i)), window.gtdChips(i) || '',
        btn(stale ? 'Followed up' : 'Reset clock', () => upd(i, { waitTs: Date.now() })), btn('Received', () => setDone(i, true)));
    }))]],
    ['pr', 'Get current: review Projects', prj.length ? (st.length ? st.length + ' stalled: every project needs a next action.' : 'Every project has a next action.') : 'No projects yet.',
      [el('div', { class: 'grs' }, ...prj.map(p => el('div', { class: 'gr' }, el('button', { class: 'gr-t', type: 'button', onclick: () => goItem(p) }, labelOf(p)), window.gtdChips(p) || '',
        !openTasksOf(p.id).length ? btn('Add next action', () => addNextTo(p), 'pri') : '')))]],
    ['tk', 'Get current: look ahead', ahead.length ? 'Due or scheduled in the next 14 days.' : 'Nothing dated in the next 14 days.',
      [el('div', { class: 'grs' }, ...ahead.map(i => row(i)))]],
    ['sm', 'Get creative: Someday / Maybe', sm.length ? sm.length + ' parked idea' + (sm.length === 1 ? '' : 's') + '. Anything worth starting now?' : 'No parked ideas.',
      [el('div', { class: 'grs' }, ...sm.slice(0, 8).map(i => el('div', { class: 'gr' }, el('button', { class: 'gr-t', type: 'button', onclick: () => goItem(i) }, labelOf(i)),
        btn('Activate', () => { upd(i, { cat: INBOX, task: false }); toast('Moved to Inbox to clarify', true); }))))]]
  ];
  const n = steps.filter(s => RV.done[s[0]]).length;
  root.replaceChildren(
    el('div', { class: 'gr-top' }, el('div', {}, el('b', {}, last ? 'Last review ' + (ageDays(last) ? ageDays(last) + ' days ago' : 'today') : 'You haven’t done a review yet'),
      el('small', {}, reviewDue() ? 'A weekly review is due.' : 'You’re current.')), el('span', { class: 'sp' }), el('span', { class: 'gr-prog' }, n + ' / ' + steps.length)),
    ...steps.map(([k, title, sub, body], i) => el('section', { class: 'gstep' + (RV.done[k] ? ' ok' : '') },
      el('button', { class: 'gcheck' + (RV.done[k] ? ' on' : ''), type: 'button', 'aria-label': 'Mark step reviewed', onclick: () => { RV.done[k] = !RV.done[k]; render(); } }, icon('check', 12)),
      el('div', { class: 'gstep-b' }, el('h3', {}, (i + 1) + '. ' + title), el('p', {}, sub), ...(() => { const ok = body.filter(Boolean), lists = ok.filter(b => b.classList && b.classList.contains('grs')), other = ok.filter(b => !lists.includes(b)); return [other.length ? el('div', { class: 'gstep-a' }, ...other) : '', ...lists]; })()))),
    el('div', { class: 'gr-foot' }, el('button', { class: 'pri', type: 'button', onclick: () => { PREFS.set('gtd_review', Date.now()); RV.done = {}; RV.swept = 0; toast('Review complete. See you next week.', true); render(); } }, 'Complete review')));
}
function clearDone(list) {
  const ids = list.map(i => i.id);
  mutate('bulkdel', { ids }, () => { S.items = S.items.filter(x => !ids.includes(x.id)); }).then(ok => ok && toast('Cleared ' + ids.length + ' completed', true));
}

/* ---------- hub bar, empty states, composer hint, window title ---------- */
const bar = document.getElementById('gtd-bar'), txt = document.getElementById('txt'), DEFAULT_PH = txt ? txt.placeholder : '';
const HINT = {
  'Inbox': 'Capture anything. Don’t organize yet: just get it out of your head.',
  'Next Actions': 'Add a next action. Start with a verb (e.g. “Email Sam the draft”).',
  'Waiting For': 'Something you’re waiting on from someone else…',
  'Projects': 'Name an outcome that needs more than one step…',
  'Someday/Maybe': 'An idea you might do someday…',
  'Tickler': 'Something to be reminded about later (then set a date from its menu)…',
  'Reference': 'Information you may need again…'
};
const EMPTY = {
  'Inbox': ['Inbox zero', 'Nothing to process. Capture anything new here, then clarify it with “Process Inbox”.'],
  'Next Actions': ['No next actions', 'Clarify your Inbox to fill this list with concrete, doable steps.'],
  'Waiting For': ['Nothing pending', 'Delegated something? Track it here so nothing slips.'],
  'Projects': ['No projects yet', 'A project is any outcome that needs more than one step.'],
  'Someday/Maybe': ['Nothing parked', 'Ideas you aren’t committing to yet live here.'],
  'Tickler': ['Nothing scheduled', 'Set a date on an item to have it come back when it matters.'],
  'Reference': ['No reference material', 'File useful information that needs no action.']
};
function paintBar() {
  const c = S.cat, items = live().filter(i => i.cat === c), parts = [], b = (t, fn, cls) => el('button', { type: 'button', class: cls || '', onclick: fn }, t);
  if (S.view === 'hub' && isSys(c)) {
    if (c === INBOX && items.length) parts.push(el('span', { class: 'gb-t' }, el('b', {}, items.length), ' to clarify'), b('Process Inbox', processInbox, 'pri'));
    if (c === NA) { const o = items.filter(i => isTask(i) && !i.done).length, d = items.filter(i => i.done); parts.push(el('span', { class: 'gb-t' }, el('b', {}, o), ' open' + (d.length ? ' · ' + d.length + ' done' : '')), d.length ? b('Clear completed', () => clearDone(d)) : '', b('Engage view', () => { S.view = 'engage'; render(); })); }
    if (c === WF) { const w = items.filter(i => !i.done), old = w.filter(i => Date.now() - (i.waitTs || i.ts) > WAIT_STALE).length; parts.push(el('span', { class: 'gb-t' }, el('b', {}, w.length), ' waiting' + (old ? ' · ' + old + ' to follow up' : ''))); }
    if (c === PR) { const s = stalled().length; parts.push(el('span', { class: 'gb-t' }, el('b', {}, items.length), ' project' + (items.length === 1 ? '' : 's') + (s ? ' · ' + s + ' stalled' : ''))); }
    if (c === TK) parts.push(el('span', { class: 'gb-t' }, el('b', {}, items.length), ' scheduled'));
    if (c === INBOX || c === NA) if (reviewDue()) parts.push(el('span', { class: 'sp' }), el('span', { class: 'gb-t warn' }, 'Weekly review due'), b('Start review', () => { S.view = 'review'; render(); }));
  }
  bar.replaceChildren(...parts.filter(Boolean)); bar.hidden = !parts.length;
}
function hook() {
  const v = S.view;
  $('#engage').hidden = v !== 'engage'; $('#review').hidden = v !== 'review';
  if (v === 'engage') { $('#ptitle').textContent = 'Engage'; $('#psub').textContent = 'What can you do right now?'; renderEngage(); }
  else if (v === 'review') { $('#ptitle').textContent = 'Weekly review'; $('#psub').textContent = 'Get clear, get current, get creative'; renderReview(); }
  paintBar();
  if (txt) txt.placeholder = S.view === 'hub' && HINT[S.cat] ? HINT[S.cat] : DEFAULT_PH;
  const e = document.querySelector('#grid > .empty');
  if (e && S.view === 'hub' && EMPTY[S.cat] && !S.q && S.type === 'all' && SET.connected) e.replaceChildren(el('div', { class: 'big' }, icon(S.cat === INBOX ? 'check' : 'hub', 26)), el('b', {}, EMPTY[S.cat][0]), el('p', {}, EMPTY[S.cat][1]));
  const n = live().filter(i => i.cat === INBOX).length; document.title = (n ? '(' + n + ') ' : '') + 'Sync Hub';
}
onRender('gtd', hook);

/* nudge once a day when the weekly review is overdue */
setTimeout(() => { try { if (SET.connected && reviewDue() && PREFS.get('gtd_nudge', '') !== todayStr()) { PREFS.set('gtd_nudge', todayStr()); toast('Your weekly review is due. Open GTD > Weekly review.'); } } catch (e) {} }, 6000);
})();
