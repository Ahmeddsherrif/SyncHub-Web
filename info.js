/* info.js: right side panel for the open hub. Search + filters on top, then foldable Show / Select & transfer / Manage hub.
   Existing controls are MOVED here, so their handlers keep working. */
(()=>{
const $i=id=>document.getElementById(id),B=document.body,MQ=matchMedia('(max-width:720px)');
const info=$i('info'),btn=$i('info-btn');if(!info)return;
const LS=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:v}catch{return d}};
let open=LS('sh_info_open',innerWidth>1100?'1':'0')==='1',fold={};try{fold=JSON.parse(LS('sh_info_fold2','{}'))||{}}catch{}
if(MQ.matches){open=false;B.classList.remove('info-open')}
const ic=(n,s=16)=>typeof icon==='function'?icon(n,s):document.createTextNode('');
const mk=(t,c,kids=[])=>{const e=document.createElement(t);if(c)e.className=c;kids.forEach(k=>k!=null&&e.append(k));return e};
const row=(label,icn,fn,id)=>{const b=mk('button','ip-row',[ic(icn,16),mk('span','',[label])]);b.type='button';if(id)b.id=id;b.onclick=fn;return b};
const pill=(label,icn,fn,id)=>{const b=mk('button','ip-pill',[ic(icn,14),mk('span','',[label])]);b.type='button';if(id)b.id=id;b.onclick=fn;return b};

/* ---- hub pictures (stored on this device, keyed by hub name) ---- */
const PK='sh_hub_pics';let pics={};try{pics=JSON.parse(LS(PK,'{}'))||{}}catch{}
const savePics=()=>{try{localStorage.setItem(PK,JSON.stringify(pics))}catch{toast&&toast('Could not save the picture (storage full)')}};
window.moveHubPic=(f,t)=>{if(f!==t&&pics[f]){pics[t]=pics[f];delete pics[f];savePics()}};
function setPic(c,p){if(p)pics[c]=p;else delete pics[c];savePics();render()}
function pickPic(c){
  const f=document.createElement('input');f.type='file';f.accept='image/*';
  f.onchange=()=>{const file=f.files&&f.files[0];if(!file)return;const u=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{const N=160,k=Math.max(N/img.width,N/img.height),w=img.width*k,h=img.height*k,cv=document.createElement('canvas');cv.width=cv.height=N;
      cv.getContext('2d').drawImage(img,(N-w)/2,(N-h)/2,w,h);URL.revokeObjectURL(u);setPic(c,cv.toDataURL('image/jpeg',.85))};
    img.onerror=()=>{URL.revokeObjectURL(u);toast&&toast('That file is not an image')};img.src=u};f.click()}
function paintOne(e,c){
  if(!e)return;const p=c&&pics[c];
  if(p){e.style.backgroundImage='url("'+p+'")';e.style.backgroundSize='cover';e.style.backgroundPosition='center';e.textContent='';e.classList.add('haspic')}
  else{e.style.backgroundImage='';e.classList.remove('haspic');if(c&&e.textContent!==(c.trim()[0]||'?').toUpperCase()&&!e.children.length)e.textContent=(c.trim()[0]||'?').toUpperCase()}}
function paintPics(){
  document.querySelectorAll('#side .cat[data-hub]').forEach(r=>paintOne(r.querySelector('.av'),r.dataset.hub));
  const hub=S.view==='hub'?S.cat:null;paintOne($i('m-av'),hub)}

/* ---- shell ---- */
const closeB=mk('button','iconbtn ip-x',[mk('span','ip-xi',[ic('x',18)]),mk('span','ip-bi',[ic('back',22)])]);closeB.type='button';closeB.setAttribute('aria-label','Close panel');closeB.onclick=()=>setOpen(false);
const av=mk('button','ip-av'),camBadge=mk('i','ip-cam',[ic('image',14)]);const avL=mk('span','ip-l');av.type='button';av.title='Change hub picture';av.append(avL,camBadge);
av.onclick=()=>pickPic(S.cat);
const nm=mk('b','ip-name'),sub=mk('span','ip-sub');
const scroll=mk('div','ip-scroll');
const headT=mk('b','',['Hub info']);
info.append(mk('div','ip-head',[closeB,headT]),scroll);
const hero=mk('div','ip-hero hubonly',[av,nm,sub]);scroll.append(hero);

/* ---- search + quick toggles (always at the top) ---- */
const allSw=mk('button','ip-switch',[mk('span','',['Search all hubs']),mk('i','ip-sw')]);allSw.type='button';allSw.id='ip-allhubs';allSw.setAttribute('role','switch');
allSw.onclick=()=>window.toggleAllHubs&&toggleAllHubs();
const clear=mk('button','ip-clear',['Clear search & filters']);clear.type='button';
clear.onclick=()=>{S.q='';$i('q').value='';S.type='all';S.dev='';S.allHubs=false;S.selected.clear();render()};
const searchSec=section('search','Search','search',[mk('div','ip-top',[$i('searchbox'),allSw,clear])],'ip-searchsec');

function section(key,title,icn,kids,cls,defClosed){
  const body=mk('div','ip-body',kids),head=mk('button','ip-sechead',[mk('span','ip-secic',[ic(icn,16)]),mk('span','',[title]),mk('i','ip-chev',[ic('chev',14)])]);head.type='button';
  const sec=mk('section','ip-sec '+(cls||''),[head,body]);
  const paint=()=>{const c=fold[key]===undefined?!!defClosed:!!fold[key];sec.classList.toggle('closed',c);body.hidden=c;head.setAttribute('aria-expanded',String(!c))};
  head.onclick=()=>{const c=sec.classList.contains('closed');fold[key]=!c;try{localStorage.setItem('sh_info_fold2',JSON.stringify(fold))}catch{}paint()};
  paint();scroll.append(sec);return sec}

const foldBtn=(label,icn,v,tip)=>{const b=mk('button','ip-fold',[ic(icn,16),mk('span','',[label])]);b.type='button';b.title=tip;b.onclick=()=>{try{keepScroll(()=>foldAll(v))}catch{foldAll(v)}};return b};
const foldRow=mk('div','ip-foldrow',[mk('div','ip-foldlbl',['Rows']),mk('div','ip-foldbtns',[foldBtn('Fold all','fold',true,'Collapse every item to a single row'),foldBtn('Unfold all','unfold',false,'Expand every item')])]);
section('types','Show','hub',[$i('chips'),foldRow],'hubonly');
const sendersBox=mk('div','ip-senders',[]);sendersBox.id='senders';
section('senders','Sender','hub',[sendersBox],'hubonly');
const lab=(b,t)=>{b.append(mk('span','',[t]));return b};
section('transfer','Select & transfer','dl',[$i('select-visible'),lab($i('hub-export'),'Export hub as ZIP'),lab($i('hub-import'),'Import ZIP'),$i('hub-archive-file')],'hubonly',true);
const rmPic=row('Remove picture','x',()=>setPic(S.cat,null),'ip-rmpic'),
  syncRow=row('Sync now','sync',()=>{const d=$i('syncdock');d&&d.click()},'ip-sync'),
  del=row('Delete hub','trash',()=>delHub(S.cat),'ip-del');del.classList.add('danger');
const colorB=row('Change color','palette',()=>showHubPalette(S.cat,colorB.getBoundingClientRect()));
section('manage','Manage hub','gear',[row('Change picture','image',()=>pickPic(S.cat)),rmPic,colorB,row('Rename','edit',()=>startRename(S.cat)),syncRow,del],'hubonly',true);


/* ---- Trash: every filter lives here (same panel, same look as the hub) ---- */
const sel=$i('trash-group')&&$i('trash-group').closest('label'),sel2=$i('trash-sort')&&$i('trash-sort').closest('label');
section('trash-show','Show','hub',[$i('trash-chips')],'trashonly');
section('trash-view','View','group',[mk('div','ip-foldbtns',[$i('trash-fold-all'),$i('trash-unfold-all')]),sel,sel2],'trashonly');
section('trash-clean','Clean up','trash',[$i('trash-purge-selected'),$i('trash-purge-all')],'trashonly');

/* ---- open / close ---- */
function setOpen(v,focusQ){
  if(v)try{refresh()}catch{}
  if(MQ.matches&&!document.body.classList.contains('info-open')&&!v&&!open){}
  open=!!v;info.toggleAttribute('inert',!open);B.classList.toggle('info-open',open);info.setAttribute('aria-hidden',String(!open));btn.setAttribute('aria-expanded',String(open));
  if(!MQ.matches)try{localStorage.setItem('sh_info_open',open?'1':'0')}catch{}
  if(open&&focusQ){const h=searchSec.classList.contains('closed')&&searchSec.querySelector('.ip-sechead');if(h)h.click();requestAnimationFrame(()=>$i('q').focus())}}
window.openInfo=focusQ=>setOpen(true,focusQ);window.setInfoOpen=v=>setOpen(v);
btn.onclick=()=>setOpen(!open);
['m-av','ptitle','psub'].forEach(id=>{const e=$i(id);if(e)e.addEventListener('click',()=>{if(MQ.matches)setOpen(true)})});
$i('chips').addEventListener('click',()=>{if(MQ.matches)setTimeout(()=>setOpen(false),120)});

const swap=id=>{const o=$i(id);if(!o)return null;const n=o.cloneNode(true);o.replaceWith(n);return n};
const ms=swap('m-search'),md=swap('hdr-dots');
if(ms)ms.onclick=()=>setOpen(true,true);
if(md){md.onclick=e=>{e.stopPropagation();setOpen(!open)};md.removeAttribute('aria-haspopup')}
addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target.closest&&e.target.closest('input,textarea,select,[contenteditable]'))&&S.view!=='folders')setOpen(true,true);
  else if(e.key==='Escape'&&open&&MQ.matches&&!document.querySelector('dialog[open]'))setOpen(false)},true);
MQ.addEventListener('change',()=>{if(MQ.matches)setOpen(false)});

/* ---- smooth hand-over when the view changes (Hub -> Trash -> Drive ...) ---- */
let lastView=null;
function swapAnim(){
  [scroll,info.querySelector('.ip-head b')].forEach(e=>{if(!e)return;e.classList.remove('ip-swap');void e.offsetWidth;e.classList.add('ip-swap')});
  setTimeout(()=>{scroll.classList.remove('ip-swap');headT.classList.remove('ip-swap')},400)}

/* ---- keep in sync with the app ---- */
function refresh(){
  info.classList.toggle('is-trash',S.view==='trash');info.classList.toggle('not-hub',S.view!=='hub');
  const hub=S.view==='hub',name=($i('ptitle')||{}).textContent||'Hub',filt=!!(S.q||S.type!=='all'||S.dev||S.allHubs);
  if(lastView!==S.view){const first=lastView===null;lastView=S.view;if(!first)swapAnim()}
  info.classList.toggle('not-hub',!hub);info.classList.toggle('is-trash',S.view==='trash');headT.textContent={hub:'Hub info',trash:'Trash',drive:'Drive',folders:'Synced folders',activity:'Sync activity',logs:'Activity log'}[S.view]||'Details';searchSec.classList.toggle('has-q',!!(S.q||'').trim());
  nm.textContent=name;sub.textContent=($i('psub')||{}).textContent||'';
  av.style.setProperty('--mc',hub?catColor(S.cat):'var(--acc)');
  allSw.classList.toggle('on',!!S.allHubs);allSw.setAttribute('aria-checked',String(!!S.allHubs));allSw.hidden=!hub;clear.hidden=!filt;
  info.style.setProperty('--mc',hub?catColor(S.cat):'var(--acc)');
  del.hidden=!S.cats.length;rmPic.hidden=!(hub&&pics[S.cat]);
  const st=$i('synctxt');syncRow.lastChild.textContent='Sync now'+(st&&st.textContent.trim()?' · '+st.textContent.trim():'');
  const dot=btn.querySelector('.ib-dot');if(dot)dot.hidden=!(hub&&filt);
  const hc=hub?catColor(S.cat):'var(--acc)';
  [$i('m-av'),av,info].forEach(e=>e&&e.style.setProperty('--mc',hc));   /* one hub colour everywhere */
  const pic=hub&&pics[S.cat];av.style.backgroundImage=pic?'url("'+pic+'")':'';av.classList.toggle('haspic',!!pic);
  avL.textContent=pic?'':(name.trim()[0]||'?').toUpperCase();
  paintPics();
  requestAnimationFrame(paintPics)}
addEventListener('DOMContentLoaded',()=>{
  onRender('info',refresh);   /* hooks run even when drawing the page throws, so the panel still follows the view */
  const sc=window.saveHubColors;
  if(typeof sc==='function')window.saveHubColors=function(){const r=sc.apply(this,arguments);try{refresh();document.querySelectorAll('#side .cat[data-hub]').forEach(x=>x.style.setProperty('--cc',catColor(x.dataset.hub)))}catch{}return r};
  setOpen(open);try{refresh()}catch{}});
if(document.readyState!=='loading'){setOpen(open);try{refresh()}catch{}}
})();
