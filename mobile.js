/* mobile.js: WhatsApp-style navigation on phones.
   Screen 1 = chat list (the hubs), screen 2 = the chat (one hub) with a back arrow. */
(()=>{
const MQ=matchMedia('(max-width:720px)'),B=document.body,$i=id=>document.getElementById(id);
const side=$i('side'),grid=$i('grid'),av=$i('m-av'),pt=$i('ptitle'),q=$i('q');
const inChat=()=>B.classList.contains('m-chat');
function toBottom(){const f=grid;if(f)requestAnimationFrame(()=>{f.scrollTop=f.scrollHeight})}
function openChat(push){
  if(!MQ.matches||inChat())return;
  B.classList.add('m-chat');if(push)history.pushState({mchat:1},'');toBottom()}
function closeChat(fromPop){
  if(!inChat())return;
  B.classList.remove('m-chat','m-searching');
  if(!fromPop&&history.state&&history.state.mchat)history.back()}
/* every way of opening a hub also opens the chat screen */
const _openHub=window.openHub;
window.openHub=function(c){_openHub.apply(this,arguments);openChat(true)};
/* renaming happens inline in the chat list, so go there first */
/* phones: rename opens a WhatsApp-style "Enter name" card (current name shown, counter, Cancel / Save) that sits in the upper part of the screen so the keyboard never covers it */
const _startRename=window.startRename;
if(_startRename)window.startRename=function(c){
  if(!MQ.matches)return _startRename.apply(this,arguments);
  if(document.getElementById('rn-ov'))return;
  const MAX=60,ov=document.createElement('div');ov.id='rn-ov';
  ov.innerHTML='<div class="rn-card" role="dialog" aria-modal="true" aria-labelledby="rn-t"><h3 id="rn-t">Rename hub</h3><div class="rn-av"></div><div class="rn-field"><input class="rn-in" type="text" enterkeyhint="done" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="Hub name"><span class="rn-ct"></span></div><div class="rn-acts"><button type="button" class="rn-x">Cancel</button><button type="button" class="rn-ok">Save</button></div></div>';
  const $=q=>ov.querySelector(q),inp=$('.rn-in'),ct=$('.rn-ct'),ok=$('.rn-ok'),av=$('.rn-av');
  inp.maxLength=MAX;inp.value=c;av.textContent=(c.trim()[0]||'?').toUpperCase();
  av.style.setProperty('--mc',typeof catColor==='function'?catColor(c):'var(--acc)');
  const vv=window.visualViewport,fit=()=>{const h=vv?vv.height:innerHeight,t=vv?vv.offsetTop:0;ov.style.setProperty('--vh',h+'px');ov.style.setProperty('--vt',t+'px')};
  const upd=()=>{const n=inp.value.trim();ct.textContent=inp.value.length+'/'+MAX;ok.disabled=!n||n===c};
  const close=()=>{if(vv){vv.removeEventListener('resize',fit);vv.removeEventListener('scroll',fit)}ov.remove()};
  const save=()=>{const n=inp.value.trim();if(!n||n===c){close();return}close();if(typeof commitRename==='function')commitRename(c,n)};
  inp.oninput=upd;inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();save()}else if(e.key==='Escape'){e.preventDefault();close()}};
  $('.rn-x').onclick=close;ok.onclick=save;ov.addEventListener('click',e=>{if(e.target===ov)close()});
  if(vv){vv.addEventListener('resize',fit);vv.addEventListener('scroll',fit)}
  fit();upd();document.body.appendChild(ov);
  setTimeout(()=>{inp.focus();inp.select()},30)};
/* Library / System rows (Drive, Trash, Logs...) open as a chat-style screen too */
side.addEventListener('click',e=>{if(MQ.matches&&e.target.closest('.navbtn'))openChat(true)});
$i('m-back').addEventListener('click',()=>closeChat(false));
addEventListener('popstate',()=>{if(inChat())closeChat(true)});
MQ.addEventListener('change',()=>{if(!MQ.matches)B.classList.remove('m-chat','m-searching')});
/* header search icon toggles the search row */
$i('m-search').addEventListener('click',()=>{
  const on=B.classList.toggle('m-searching');
  if(on)q.focus();else if(q.value){q.value='';q.dispatchEvent(new Event('input',{bubbles:true}))}});
/* avatar follows the title */
function paintAv(){av.textContent=(pt.textContent.trim()[0]||'?').toUpperCase();
  av.style.setProperty('--mc',S.view==='hub'?catColor(S.cat):'var(--acc)')}
new MutationObserver(paintAv).observe(pt,{childList:true,characterData:true,subtree:true});paintAv();
/* tap a bubble to show its actions (like WhatsApp's message menu) */
grid.addEventListener('click',e=>{
  if(!MQ.matches||e.target.closest('button,a,input,textarea,select,summary,.bar,.vp,pre,img,video,[contenteditable]'))return;
  const it=e.target.closest('.item');if(!it)return;
  const was=it.classList.contains('m-open');
  grid.querySelectorAll('.item.m-open').forEach(x=>x.classList.remove('m-open'));
  if(!was)it.classList.add('m-open')});
})();

/* WhatsApp-style composer on phones: [+ menu] [ message ] [camera] [mic | send], all on one row.
   "+" groups Upload / Paste clipboard / Camera. The old Upload + Paste buttons stay in the DOM (hidden) so their handlers keep working. */
(()=>{
const $i=id=>document.getElementById(id),up=$i('up'),paste=$i('pasteclip'),file=$i('file'),row=up&&up.parentElement;
if(!row||$i('plus'))return;
const comp=row.closest('.composer'),svg=(p,s=22)=>`<span class="ic"><svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg></span>`;
const CAM='<path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.6"/>';
const PLUS='<path d="M12 5v14"/><path d="M5 12h14"/>',UPL='<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',PST='<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/>';
const mkb=(id,label,p)=>{const b=document.createElement('button');b.id=id;b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=svg(p);return b};
const plus=mkb('plus','Attach',PLUS),cam=mkb('cam','Camera',CAM);
const camIn=document.createElement('input');camIn.type='file';camIn.accept='image/*';camIn.setAttribute('capture','environment');camIn.hidden=true;
camIn.onchange=()=>{const f=[...camIn.files];camIn.value='';if(f.length&&typeof uploadFiles==='function')uploadFiles(f)};
cam.onclick=()=>camIn.click();
const menu=document.createElement('div');menu.id='plusmenu';menu.hidden=true;
const item=(label,p,fn)=>{const b=document.createElement('button');b.type='button';b.innerHTML=svg(p,20)+'<span>'+label+'</span>';b.onclick=()=>{menu.hidden=true;plus.classList.remove('on');fn()};return b};
/* iOS anchors its Photo Library / Take Photo / Choose Files sheet to the file input, so park the (invisible) input exactly on the + button first */
const anchorFile=()=>{if(!file)return;const r=plus.getBoundingClientRect(),st=file.style,S=(k,v)=>st.setProperty(k,v,'important');
  S('display','block');S('position','fixed');S('left',r.left+'px');S('top',r.top+'px');S('bottom','auto');S('right','auto');S('width',r.width+'px');S('height',r.height+'px');S('opacity','0');S('pointer-events','none');S('z-index','-1')};
menu.append(item('Upload files',UPL,()=>{anchorFile();up.click()}),item('Paste clipboard',PST,()=>paste&&paste.click()),item('Camera',CAM,()=>camIn.click()));
plus.onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden;plus.classList.toggle('on',!menu.hidden)};
document.addEventListener('click',e=>{if(!menu.hidden&&!menu.contains(e.target)){menu.hidden=true;plus.classList.remove('on')}});
row.prepend(plus);const mic=$i('mic');(mic||$i('save')||row.lastElementChild).before(cam);
comp.append(menu,camIn);
})();

/* Swipe gestures on phones.
   Hubs (chat list): swipe right = archive / unarchive, swipe left = delete.  Items (inside a hub): swipe left = delete only. */
(()=>{
const MQ=matchMedia('(max-width:720px)'),side=document.getElementById('side'),grid=document.getElementById('grid');
if(!side||!grid)return;
const GO=90,LOCK=10;
function hScrolls(t,root){for(let n=t;n&&n!==root;n=n.parentElement){if(n.scrollWidth>n.clientWidth+2&&/(auto|scroll)/.test(getComputedStyle(n).overflowX))return true}return false}
function attach(host,sel,{right,left,ignore}){
  let st=null;
  const reset=el=>{if(!el)return;el.classList.remove('swipe-on');el.style.removeProperty('--sx');el.removeAttribute('data-swipe');el.removeAttribute('data-swl')};
  host.addEventListener('touchstart',e=>{
    st=null;if(!MQ.matches||e.touches.length!==1)return;
    const el=e.target.closest(sel);if(!el||!host.contains(el)||(ignore&&ignore(e.target,el)))return;
    st={el,x:e.touches[0].clientX,y:e.touches[0].clientY,dx:0,lock:''}},{passive:true});
  host.addEventListener('touchmove',e=>{
    if(!st)return;const t=e.touches[0],dx=t.clientX-st.x,dy=t.clientY-st.y;
    if(!st.lock){
      if(Math.abs(dx)<LOCK&&Math.abs(dy)<LOCK)return;
      if(Math.abs(dy)>Math.abs(dx)||hScrolls(e.target,st.el)){st=null;return}
      st.lock='h';st.el.classList.add('swipe-on')}
    const dir=dx>0?'right':'left',a=dir==='right'?right:left;
    st.dx=dx;
    if(!a){st.el.style.setProperty('--sx','0px');st.el.removeAttribute('data-swipe');return}
    st.el.dataset.swipe=dir;st.el.dataset.swl=a.label(st.el);
    st.el.style.setProperty('--sx',Math.min(Math.abs(dx),160)+'px');
    st.el.classList.toggle('swipe-go',Math.abs(dx)>=GO);
    if(e.cancelable)e.preventDefault()},{passive:false});
  const end=()=>{
    if(!st)return;const {el,dx}=st;st=null;
    const go=Math.abs(dx)>=GO,a=dx>0?right:left;el.classList.remove('swipe-go');
    if(go&&a){el.dataset.swipeDone='1';setTimeout(()=>{reset(el);delete el.dataset.swipeDone},50);a.run(el)}else reset(el)};
  host.addEventListener('touchend',end);host.addEventListener('touchcancel',()=>{if(st){reset(st.el);st=null}});
  /* a swipe must never count as a tap */
  host.addEventListener('click',e=>{if(e.target.closest('[data-swipe-done]')){e.stopPropagation();e.preventDefault()}},true);
}
attach(side,'.cat[data-hub]',{
  ignore:()=>typeof HSEL!=='undefined'&&!!HSEL,
  right:{label:el=>ARCH.has(el.dataset.hub)?'Unarchive':'Archive',run:el=>{const c=el.dataset.hub;setArchived([c],!ARCH.has(c))}},
  left:{label:()=>'Delete',run:el=>delHub(el.dataset.hub)}});
attach(grid,'.item[data-id]',{
  ignore:(t,el)=>el.classList.contains('trash-item')||el.classList.contains('pending')||!!t.closest('input,textarea,select,video,audio,[contenteditable],.vp')||S.view==='trash',
  left:{label:()=>'Delete',run:el=>{const it=S.items.find(x=>x.id===el.dataset.id);if(it)softDel(it)}}});
})();

/* iOS ignores user-scalable=no for pinch: block pinch and double-tap zoom gestures explicitly */
['gesturestart','gesturechange','gestureend'].forEach(t=>document.addEventListener(t,e=>e.preventDefault(),{passive:false}));

/* Tap and hold an item on a phone = copy it (text, snippet, link, rich text or image). Moving the finger (scroll / swipe) cancels it. */
(()=>{
const MQ=matchMedia('(max-width:720px)'),grid=document.getElementById('grid');
if(!grid)return;
const HOLD=450,SLOP=10,SKIP='button,a,input,textarea,select,summary,video,audio,[contenteditable],.vp,.zipv';
let t=0,st=null,fired=false;
const clear=()=>{clearTimeout(t);t=0;st=null};
grid.addEventListener('touchstart',e=>{
  clear();fired=false;
  if(!MQ.matches||e.touches.length!==1||e.target.closest(SKIP))return;
  const node=e.target.closest('.item[data-id]');if(!node||node.classList.contains('pending')||node.classList.contains('trash-item')||S.view==='trash')return;
  const it=S.items.find(x=>x.id===node.dataset.id);if(!it||it.type==='file')return;
  st={x:e.touches[0].clientX,y:e.touches[0].clientY};
  t=setTimeout(()=>{t=0;st=null;fired=true;
    try{navigator.vibrate&&navigator.vibrate(18)}catch(x){}
    node.classList.add('m-copied');setTimeout(()=>node.classList.remove('m-copied'),450);
    try{getSelection().removeAllRanges()}catch(x){}
    copyItem(it,node)},HOLD)},{passive:true});
grid.addEventListener('touchmove',e=>{if(!st)return;const p=e.touches[0];if(Math.abs(p.clientX-st.x)>SLOP||Math.abs(p.clientY-st.y)>SLOP)clear()},{passive:true});
['touchend','touchcancel'].forEach(n=>grid.addEventListener(n,clear));
/* the release after a hold must not also open/toggle anything, and the OS long-press menu must not appear */
grid.addEventListener('click',e=>{if(fired){fired=false;e.stopPropagation();e.preventDefault()}},true);
grid.addEventListener('contextmenu',e=>{if(MQ.matches&&(fired||t)&&!e.target.closest('input,textarea,[contenteditable]'))e.preventDefault()});
})();
