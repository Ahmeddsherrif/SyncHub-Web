/* Quick Add hover preview window (the stage). It stays on screen at opacity 0 while Quick Add is open; main flips it
   to opacity 1 only after we report "ready". Before that we: decode the card's images, swap the card in, wait for
   web fonts, and let two frames paint. The blurred backdrop is pre-decoded when it arrives, never during a hover.
   So the first visible frame is the final frame: no glitch, no font swap, no backdrop pop-in. */
const bg = document.getElementById('bg'), pk = document.getElementById('pk');
let tok = 0;
// load the card's web fonts up front, so the first hover never shows a fallback font and then swaps
for (const f of ['400 13px "JetBrains Mono"', '500 13px "JetBrains Mono"', '400 12px "Bricolage Grotesque"', '600 12px "Bricolage Grotesque"']) document.fonts.load(f).catch(() => {});
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
pv.onShot(async (u) => { const im = new Image(); im.src = u; try { await im.decode(); } catch (e) { return; } bg.style.backgroundImage = `url("${u}")`; });
pv.onHtml(async (o) => {
  const my = ++tok;
  const tmp = document.createElement('div'); tmp.innerHTML = o.html;
  await PreviewCard.settle(tmp);
  if (my !== tok) return;
  document.documentElement.className = o.cls || '';
  if (o.theme) document.documentElement.setAttribute('data-theme', o.theme); else document.documentElement.removeAttribute('data-theme');
  pk.replaceChildren(...tmp.childNodes);
  void pk.offsetHeight;   // force layout so any font the card needs starts loading now
  try { await document.fonts.ready; } catch (e) {}
  await frames();
  if (my === tok) pv.ready();
});
pv.onHide(() => { tok++; });   // keep the last card in place (invisible); the next hover replaces it in one frame
