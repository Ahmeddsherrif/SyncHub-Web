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
const _startRename=window.startRename;
if(_startRename)window.startRename=function(c){if(MQ.matches&&inChat())B.classList.remove('m-chat');return _startRename.apply(this,arguments)};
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
  if(!MQ.matches||e.target.closest('button,a,input,textarea,select,summary,.bar,pre,img,video,[contenteditable]'))return;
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
menu.append(item('Upload files',UPL,()=>up.click()),item('Paste clipboard',PST,()=>paste&&paste.click()),item('Camera',CAM,()=>camIn.click()));
plus.onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden;plus.classList.toggle('on',!menu.hidden)};
document.addEventListener('click',e=>{if(!menu.hidden&&!menu.contains(e.target)){menu.hidden=true;plus.classList.remove('on')}});
row.prepend(plus);const mic=$i('mic');(mic||$i('save')||row.lastElementChild).before(cam);
comp.append(menu,camIn);
})();
