'use strict';
const $=s=>document.querySelector(s);
const S={dev:'',view:'hub',items:[],trash:[],trashSelected:new Set(),selected:new Set(),cats:['Inbox'],cat:localStorage.getItem('sh_hub')||'Inbox',grp:'date',srt:'new',trashType:localStorage.getItem('sh_trash_type')||'all',trashGroup:localStorage.getItem('sh_trash_group')||'date',trashSort:localStorage.getItem('sh_trash_sort')||'new',renaming:null,hgrp:({none:'none',act:'act'})[localStorage.getItem('sh_hgrp')]||'act',hsrt:localStorage.getItem('sh_hsrt')||'old',type:'all',q:'',ver:null,busy:0,hold:0,seq:0,dseq:0,authFail:false,sideCollapsed:localStorage.getItem('sh_side_collapsed')==='1'};
const COMPACT_KEY='sh_compact';
const MOBILE=matchMedia('(max-width:720px)');
document.body.classList.toggle('compact',localStorage.getItem(COMPACT_KEY)==='1');
/* Fold state: a global default plus per-item overrides, so "Fold all" / "Unfold all" are instant and single cards can still differ. */
const FOLD_KEY='sh_fold',PEEK_KEY='sh_peek';
const FOLD=(()=>{try{const o=JSON.parse(localStorage.getItem(FOLD_KEY)||'{}');return{def:!!o.def,ov:o.ov&&typeof o.ov==='object'?o.ov:{}}}catch(e){return{def:false,ov:{}}}})();
const saveFold=()=>{try{localStorage.setItem(FOLD_KEY,JSON.stringify(FOLD))}catch(e){}};
const isFolded=id=>Object.prototype.hasOwnProperty.call(FOLD.ov,id)?!!FOLD.ov[id]:FOLD.def;
const setFold=(id,v)=>{if(v===FOLD.def)delete FOLD.ov[id];else FOLD.ov[id]=v;saveFold()};
const foldAll=v=>{FOLD.def=v;FOLD.ov={};saveFold();hidePreview();render()};
const peekOn=()=>{try{return localStorage.getItem(PEEK_KEY)!=='0'}catch(e){return true}};
const canHover=()=>matchMedia('(hover:hover) and (pointer:fine)').matches;
const D={id:null,rootId:null,data:null,sig:'',cache:{},selected:new Set(),downloading:false};     // Drive view state (cache = instant folder navigation)
const SY={n:0,last:0,err:'',until:0,show:0,t:0,trayState:'',trayDetail:''};       // sync indicator state
let SET={connected:false},FS=[];
const RT={url:'',secret:false,pw:false};
const CE=new Map();                                           // card element cache (no rebuild/flicker on refresh)

/* ---------- helpers ---------- */
const IC={
  sliders:'<path d="M4 6h9"/><path d="M17 6h3"/><circle cx="15" cy="6" r="2"/><path d="M4 12h3"/><path d="M11 12h9"/><circle cx="9" cy="12" r="2"/><path d="M4 18h11"/><path d="M19 18h1"/><circle cx="17" cy="18" r="2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert:'<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M9.5 4v16"/>',
  more:'<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  wand:'<path d="m15 4 1 2 2 1-2 1-1 2-1-2-2-1 2-1Z"/><path d="m4 20 11-11"/><path d="M18 14l.6 1.4L20 16l-1.4.6L18 18l-.6-1.4L16 16l1.4-.6Z"/>',
  tune:'<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h2"/><path d="M10 17h10"/><circle cx="8" cy="17" r="2"/>',
  term:'<path d="m5 8 4 4-4 4"/><path d="M12 17h7"/>',
  fold:'<path d="m7 5 5 5 5-5"/><path d="m7 19 5-5 5 5"/>',
  unfold:'<path d="m7 9 5-5 5 5"/><path d="m7 15 5 5 5-5"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  pin:'<path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3Z"/>',
  dl:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  code:'<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m14 5-4 14"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
  x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  sync:'<path d="M21 12a9 9 0 0 0-15.5-6.2L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.2L21 16"/><path d="M16 16h5v5"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  paste:'<path d="M9 4h6v3H9z"/><path d="M15 5.5h2a2 2 0 0 1 2 2V20a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h2"/>',
  upload:'<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  plus:'<path d="M12 5v14"/><path d="M5 12h14"/>',
  expand:'<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
  check:'<path d="m5 12 5 5 9-10"/>',
  hub:'<path d="M4 4h16v10h-4l-2 3h-4l-2-3H4Z"/><path d="M4 18v2h16v-2"/>',
  drive:'<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5Z"/>',
  fsync:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9.5 14.5a3 3 0 0 1 5-1.2l.5.7"/><path d="M15 11.5V14h-2.5"/>',
  text:'<path d="M5 6h14"/><path d="M5 12h14"/><path d="M5 18h9"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m21 16-5-5-8 8"/>',
  file:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/>',
  tray:'<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6Z"/>',
  chev:'<path d="m9 6 6 6-6 6"/>',
  archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><path d="M10 12h4"/>',
  back:'<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  trash:'<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="m6 7 1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  page:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>',
  rich:'<path d="M4 5h16v11H10l-4 4v-4H4Z"/><path d="M8 9h8"/><path d="M8 12h5"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  up:'<path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  pause:'<path d="M7 4h3v16H7z"/><path d="M14 4h3v16h-3z"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a15.7 15.7 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.6 8.5 2 12 2 12s3.5 7 10 7c1.2 0 2.3-.2 3.3-.6"/>',
  group:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  sort:'<path d="M7 4v16"/><path d="m3 16 4 4 4-4"/><path d="M17 20V4"/><path d="m13 8 4-4 4 4"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  power:'<path d="M12 3v9"/><path d="M6.4 6.4a8 8 0 1 0 11.2 0"/>',
  keys:'<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7 14h10"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 1.4-3.4 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 3-3A8.5 8.5 0 0 0 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
};
const TI={text:'text',image:'image',file:'file',rich:'rich',page:'page',link:'link'};
/* Inbox: the GTD capture hub. Always exists, always pinned first, can't be deleted, renamed or archived. */
const INBOX='Inbox';
const GTD_HUBS=[INBOX,'Next Actions','Waiting For','Projects','Someday/Maybe','Tickler','Reference'];
const GTD_COLORS={'Inbox':'#5a7cf0','Next Actions':'#22a45d','Waiting For':'#e08a14','Projects':'#8b5cf6','Someday/Maybe':'#14a3b8','Tickler':'#e0489a','Reference':'#7a8aa0'};
const isInbox=c=>c===INBOX,isSys=c=>GTD_HUBS.includes(c);
const sysAsked=new Set();
function normCats(cats){return[...GTD_HUBS,...(cats||[]).filter(c=>!isSys(c))]}
const HI=()=>S.items.filter(i=>i.type!=='page');   // old Pages (from earlier versions) are ignored; a Hub is what used to be a category
const TL={text:'Text',image:'Image',file:'File'};
const HUB_COLOR_PALETTE=[['Blue','#5a7cf0'],['Pink','#e0489a'],['Green','#22a45d'],['Orange','#e08a14'],['Purple','#8b5cf6'],['Teal','#14a3b8'],['Red','#d6453d'],['Slate','#7a8aa0']];
const HUBCOL=HUB_COLOR_PALETTE.map(([,color])=>color);
const HUB_COLOR_KEY='sh_hub_colors';
const HUB_CUSTOM_COLORS=(()=>{
  try{
    const saved=JSON.parse(localStorage.getItem(HUB_COLOR_KEY)||'{}');
    return Object.fromEntries(Object.entries(saved).filter(([,color])=>typeof color==='string'&&/^#[\da-f]{6}$/i.test(color)));
  }catch(e){return{}}
})();
const catColor=c=>{if(HUB_CUSTOM_COLORS[c])return HUB_CUSTOM_COLORS[c];if(GTD_COLORS[c])return GTD_COLORS[c];const i=S.cats.indexOf(c);if(i>-1)return HUBCOL[i%HUBCOL.length];let h=7;for(const ch of c)h=(h*33+ch.charCodeAt(0))>>>0;return HUBCOL[h%HUBCOL.length]};   // each hub gets its own colour
function saveHubColors(){localStorage.setItem(HUB_COLOR_KEY,JSON.stringify(HUB_CUSTOM_COLORS))}
function moveHubColor(from,to){window.moveHubPic&&moveHubPic(from,to);const color=HUB_CUSTOM_COLORS[from];if(!color)return;delete HUB_CUSTOM_COLORS[from];HUB_CUSTOM_COLORS[to]=color;saveHubColors()}
function setHubColor(c,color){if(!/^#[\da-f]{6}$/i.test(color))return;HUB_CUSTOM_COLORS[c]=color.toLowerCase();saveHubColors();render()}
const icon=(n,s=16)=>{const w=document.createElement('span');w.className='ic';w.innerHTML=`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[n]||''}</svg>`;return w};
document.querySelectorAll('[data-ic]').forEach(n=>n.prepend(icon(n.dataset.ic,+n.dataset.size||16)));

function el(t,a={},...k){const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(x==='class')e.className=v;else if(x.startsWith('on'))e.addEventListener(x.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(x,v)}k.flat().forEach(c=>c!=null&&c!==false&&e.append(c));return e}
function toast(m,ok){if(!ok)desk.writeLog(String(m));const t=$('#toast');t.style.pointerEvents='';t.replaceChildren(...(ok?[icon('check',15)]:[]),m);t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),ok?1500:2800)}
const fmtSize=n=>n>1e6?(n/1e6).toFixed(1)+' MB':Math.max(1,Math.round(n/1e3))+' KB';
const sentTime=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const ago=t=>{const s=(Date.now()-t)/1e3;return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':new Date(t).toLocaleDateString()};
const agoS=t=>{const s=Math.floor((Date.now()-t)/1e3);return s<8?'just now':s<60?s+'s ago':ago(t)};
const KIND={img:'png jpg jpeg gif webp svg bmp ico heic',doc:'doc docx pdf txt md rtf odt xls xlsx csv ppt pptx',zip:'zip rar 7z tar gz',code:'js ts json html css py java c cpp cs go rs sh bat ps1 xml yml yaml',media:'mp3 wav flac mp4 mkv mov avi webm'};
const kindOf=n=>{const e=(n.includes('.')?n.split('.').pop():'').toLowerCase();return Object.keys(KIND).find(k=>KIND[k].split(' ').includes(e))||''};
const ext=n=>(n.includes('.')?n.split('.').pop():'file').slice(0,4).toUpperCase();
const readB64=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(',')[1]);r.onerror=rej;r.readAsDataURL(f)});
const BIG_UPLOAD=20e6,CHUNK=16*1024*1024;   // CHUNK must be a multiple of 256 KiB; files above BIG_UPLOAD stream to Drive in chunks (no size limit)

function b64blob(b,m){const a=atob(b),u=new Uint8Array(a.length);for(let i=0;i<a.length;i++)u[i]=a.charCodeAt(i);return new Blob([u],{type:m})}
const stamp=()=>new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
function flash(n){n.classList.remove('flash');void n.offsetWidth;n.classList.add('flash')}

/* In-app dialogs. Electron has no window.prompt(), which is why "New folder" did nothing before. */
function ask({title,label='',value='',ok='OK',msg='',input=true,danger=false}){
  return new Promise(res=>{
    const d=$('#ask'),i=$('#ask-i'),b=$('#ask-ok');
    $('#ask-t').textContent=title;$('#ask-m').textContent=msg;$('#ask-m').hidden=!msg;
    i.hidden=!input;i.value=value;i.placeholder=label;b.textContent=ok;b.className=danger?'danger':'pri';
    const done=v=>{d.close();res(v)};
    b.onclick=()=>done(input?(i.value.trim()||null):true);
    $('#ask-x').onclick=()=>done(null);
    d.oncancel=e=>{e.preventDefault();done(null)};
    i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();b.click()}};
    d.showModal();if(input){i.focus();i.select()}else b.focus()})}

/* ---------- API + sync indicator ---------- */
/* Delta sync: state-returning calls carry the revision this device holds ("since"); the server answers with only what changed
   (or {nm:true} for a list when nothing did). expandDelta() turns that back into a full list so every caller works unchanged. */
const SINCE_ACT=new Set(['list','add','upload','update','bulkupdate','del','bulkdel','restore','trashpurge','addcat','renamecat','delcat','batch','migratethumbs']);
function expandDelta(j){
  const rm=new Set(j.rm||[]),ch=new Map((j.items||[]).map(x=>[x.id,x])),seen=new Set();
  const keep=S.items.filter(i=>!i.pending&&!rm.has(i.id)).map(i=>{seen.add(i.id);return ch.get(i.id)||i});
  const add=[...ch.values()].filter(x=>!seen.has(x.id)&&!rm.has(x.id));
  return{...j,delta:false,items:[...add,...keep]}}
async function api(action,body={},o={}){   // the Electron main process talks to Apps Script and adds the passcode
  if(!SET.connected)throw new Error('Not connected');
  if(SINCE_ACT.has(action)&&S.rv!=null&&body.since==null){body={...body,since:S.rv};if(action==='list'&&S.ver&&body.ifVer==null)body.ifVer=S.ver}
  const track=!o.quiet,spin=track&&!o.bg;    // quiet: image loads. bg: background polling (updates the time, never spins)
  if(spin){SY.n++;paintSync()}
  const act=spin?actStart(action,body):null;
  try{let j=await callRetry(action,body);if(!j)throw new Error('No response');if(j.error)throw friendlyErr(j.error);if(j.delta)j=expandDelta(j);if(track){SY.last=Date.now();SY.err=''}actEnd(act,true);return j}
  catch(e){if(track)SY.err=e.message||'Error';actEnd(act,false,e.message);throw e}
  finally{if(track){if(spin)SY.n=Math.max(0,SY.n-1);paintSync()}}}

/* ---------- Sync activity (like Google Drive's "Sync activity" tab) ---------- */
const ACT_KEY='sh_activity',ACT_MAX=200;
let ACT=(()=>{try{const a=JSON.parse(localStorage.getItem(ACT_KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id).map(x=>x.status==='syncing'?{...x,status:'failed',error:'Interrupted'}:x):[]}catch(e){return[]}})();
const ACT_LABELS={batch:'Synced changes',migratethumbs:'Moved link thumbnails to Drive',add:'Saved snippet',upload:'Uploaded',update:'Updated',bulkupdate:'Updated items',del:'Moved to Trash',bulkdel:'Moved to Trash',renamecat:'Renamed hub',delcat:'Deleted hub',addcat:'Created hub',trashrestore:'Restored',restore:'Restored',purge:'Deleted permanently',trashpurge:'Deleted permanently',dmove:'Moved in Drive',dmkdir:'Created folder',drename:'Renamed in Drive',ddel:'Deleted in Drive',dupload:'Uploaded to Drive',file:'Downloaded'};
const ACT_SKIP=new Set(['migratethumbs','upbegin','upchunk','list','ping','dlist','trashlist','logs','thumb','preview','dloc','locate']);
const saveAct=()=>{try{localStorage.setItem(ACT_KEY,JSON.stringify(ACT.slice(0,ACT_MAX)))}catch(e){}};
function actStart(action,b){
  if(ACT_SKIP.has(action)||((action==='upload'||action==='dupload')&&b.fid))return null;
  const first=t=>String(t||'').split('\n').find(x=>x.trim())||'';
  const name=b.name||(b.comment&&String(b.comment))||first(b.text)||(b.to&&String(b.to))||(b.ids?b.ids.length+' items':'')||(b.id?'Item':'')||'',
        size=b.b64?Math.round(b.b64.length*0.75):b.text?new Blob([b.text]).size:0;
  const a={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),ts:Date.now(),label:ACT_LABELS[action]||action,name:name.slice(0,120),size,status:'syncing',action};
  if(!ACT.some(x=>x.status==='syncing'))ACT_BATCH={total:0,done:0};   // a fresh burst of work starts a fresh percentage
  ACT_BATCH.total++;
  ACT.unshift(a);if(ACT.length>ACT_MAX)ACT.length=ACT_MAX;actChanged();return a}
let ACT_BATCH={total:0,done:0};
const folderFrac=f=>{const m=/^(\d+)\/(\d+)$/.exec(f.progress||'');return m?{done:+m[1],total:+m[2]}:null};
/* Real progress only: finished operations in this burst + files done in syncing folders */
function syncProgress(){
  let done=ACT_BATCH.done,total=ACT_BATCH.total;
  if(!ACT.some(x=>x.status==='syncing')){done=0;total=0}
  for(const a of ACT)if(a.status==='syncing'&&a.pct!=null)done+=a.pct/100;
  for(const f of FS){if(f.status!=='syncing')continue;const fr=folderFrac(f);if(fr){done+=fr.done;total+=fr.total}else total+=1}
  return{done,total,pct:total?Math.min(100,Math.floor(done/total*100)):0}}
function actEnd(a,ok,err){if(!a)return;ACT_BATCH.done++;a.status=ok?'done':'failed';a.end=Date.now();if(!ok)a.error=err||'Failed';actChanged()}
let actT=0;
function actChanged(){clearTimeout(actT);actT=setTimeout(()=>{saveAct();if(S.view==='activity')renderActivity()},120)}
function syncSummary(){
  const working=SY.n>0||UP.summary().n>0||FS.some(f=>f.status==='syncing'&&f.progress),bad=SY.err||FS.some(f=>f.status==='error'),queued=pendingQueueCount();
  if(!SET.connected)return{k:'off',t:'Not connected',s:'Open Settings to connect your Google Drive.'};
  if(working)return{k:'spin',t:'Syncing…',s:(()=>{const p=syncProgress();return p.total?`${p.done} of ${p.total} item${p.total===1?'':'s'} · ${p.pct}%`:'Working…'})(),pct:syncProgress().pct};
  if(bad)return{k:'err',t:'Sync problem',s:SY.err||'A folder failed to sync. Click Sync now to retry.'};
  if(queued>0)return{k:'queue',t:queued+' waiting to sync',s:'Kept safely on this device until you are back online.'};
  const last=Math.max(SY.last,...FS.map(f=>f.lastSync||0),0);
  return{k:'ok',t:'Up to date',s:last?'Synced '+agoS(last):'Everything is in sync'}}
function renderActivity(){
  const box=$('#activity');if(!box)return;
  $('#ptitle').textContent='Sync activity';$('#psub').textContent='Everything Sync Hub saved or synced from this device';
  const sm=syncSummary(),queued=Math.max(0,pendingQueueCount());
const folderRows=FS.filter(f=>f.status==='syncing'||f.status==='error').map(f=>{const fr=folderFrac(f);return{id:'f'+f.id,ts:f.lastSync||Date.now(),label:f.status==='error'?'Folder problem':'Syncing folder'+(fr?` · ${fr.done} of ${fr.total} files`:''),name:f.name||f.path||'Folder',size:0,status:f.status==='error'?'failed':'syncing',error:f.error||f.msg||'',pct:fr?Math.floor(fr.done/fr.total*100):null}});
  const rows=[...folderRows,...ACT];
  const stIc={ok:'check',spin:'sync',err:'x',queue:'upload',off:'gear'}[sm.k];
  const statusCell=a=>a.status==='syncing'?el('span',{class:'act-st spin'},icon('sync',14),a.pct!=null?a.pct+'%':'Syncing'):a.status==='failed'?el('span',{class:'act-st bad',title:a.error||''},icon('x',14),'Failed',a.jobId&&UP.get(a.jobId)?el('button',{class:'act-retry',type:'button',onclick:()=>UP.retry(a.jobId)},'Retry'):''):el('span',{class:'act-st ok'},icon('check',14),'Synced');
  box.replaceChildren(
    el('div',{class:'act-hero '+sm.k},el('span',{class:'act-badge'},icon(stIc,22)),
      el('div',{class:'act-hero-t'},el('h2',{},sm.t,sm.k==='spin'?el('span',{class:'act-pct'},sm.pct+'%'):''),el('p',{},sm.s),
        sm.k==='spin'?el('div',{class:'act-bar',role:'progressbar','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(sm.pct)},el('i',{style:'width:'+Math.max(sm.pct,4)+'%'})):''),
      el('span',{class:'sp'}),
      el('button',{class:'act-now',onclick:()=>$('#syncdock').click()},icon('sync',15),'Sync now'),
      rows.length?el('button',{class:'act-clear',onclick:()=>{ACT=[];saveAct();renderActivity()}},'Clear'):''),
    queued>0?el('div',{class:'act-note'},icon('upload',15),`${queued} snippet${queued===1?'':'s'} queued offline. They upload automatically when sync succeeds.`):'',
    el('div',{class:'act-table'},
      el('div',{class:'act-row head'},el('span',{},'Name'),el('span',{class:'c-size'},'File size'),el('span',{class:'c-when'},'When'),el('span',{class:'c-status'},'Status')),
      ...(rows.length?rows.map(a=>el('div',{class:'act-row '+a.status},
        el('span',{class:'act-name'},el('b',{},a.name||a.label),el('small',{},a.label+(a.status==='failed'&&a.error?' · '+a.error:'')),
          a.status==='syncing'?el('div',{class:'act-bar thin'+(a.pct==null?' indet':''),role:'progressbar','aria-label':'Progress',...(a.pct==null?{}:{'aria-valuenow':String(a.pct),'aria-valuemin':'0','aria-valuemax':'100'})},el('i',{style:a.pct==null?'':'width:'+Math.max(a.pct,4)+'%'})):''),
        el('span',{class:'c-size'},a.size?fmtSize(a.size):'–'),
        el('span',{class:'c-when',title:new Date(a.ts).toLocaleString()},ago(a.ts)),
        el('span',{class:'c-status'},statusCell(a)))):
        [el('div',{class:'act-empty'},
          el('div',{class:'act-art'},icon('sync',34)),
          el('b',{},'No activity yet'),el('p',{},'Activities on your files and folders will show up here.'))])))}

function paintSync(){
  const d=$('#syncdock');if(!d)return;
  const now=Date.now(),working=SY.n>0||UP.summary().n>0||FS.some(f=>f.status==='syncing'&&f.progress);   // idle folder checks don't spin it
  if(working)SY.until=now+900;                                   // always finish a full roll
  const spin=working||now<SY.until;
  const wait=Math.max(SY.until,SY.show)-now;
  if(wait>0&&!working){clearTimeout(SY.t);SY.t=setTimeout(paintSync,wait+30)}
  const last=Math.max(SY.last,...FS.map(f=>f.lastSync||0));
  const queued=pendingQueueCount();
  const bad=SY.err||FS.some(f=>f.status==='error');
  const state=!SET.connected?'off':spin?'spin':bad?'err':'idle';
  const errF=FS.filter(f=>f.status==='error'),tdetail=!SET.connected?'':(bad?(errF.length?`${errF[0].name}: ${errF[0].error||errF[0].msg}`+(errF.length>1?` (+${errF.length-1} more)`:''):SY.err):'')+(queued>0?`${bad?' · ':''}${queued} waiting to upload`:'');
  if(SY.trayState!==state||SY.trayDetail!==tdetail){SY.trayState=state;SY.trayDetail=tdetail;window.desk.setTrayStatus(state,tdetail)}
  {const qs=state+'|'+tdetail+'|'+last+'|'+queued;if(SY.quickSig!==qs&&window.desk.quickStatus){SY.quickSig=qs;window.desk.quickStatus({state,detail:tdetail,last,queued})}}
  d.className='syncdock '+state+(now<SY.show?' show':'');
  const queuedLabel=queued>0?` · ${queued} queued`:'';
  const txt=!SET.connected?'Not connected'+queuedLabel:spin?(UP.summary().n?`${UP.summary().n} uploading${UP.summary().pct?' · '+UP.summary().pct+'%':''}`:'Syncing…'):bad?'Sync problem'+queuedLabel+' · click to retry':queued>0?`${queued} queued · waiting to sync`:last?'Synced '+agoS(last):'Not synced yet';
  $('#synctxt').textContent=txt;
  {const chip=$('#livechip'),show=!!SET.connected,k=rtLive?'live':RT.url?'wait':'off';
   chip.hidden=!show;$('#livesep').hidden=!show;chip.className='livechip '+k;
   $('#livetxt').textContent=k==='live'?'Live':k==='wait'?'Connecting':'Not live';
   chip.title=k==='live'?'Live: changes from your other devices appear instantly':k==='wait'?'Realtime is set up but not connected yet. Retrying…':RT.url===''?'Not live: checking for changes every few seconds. Set up the realtime database in Settings.':''}
  d.title=(SET.connected?(rtLive?'● Live\n':'○ Not live\n'):'')+(!SET.connected?'Open Settings to connect'+queuedLabel:(bad&&!spin?'⚠ '+(SY.err||'A folder failed to sync')+'\n':'')+(last?'Last sync '+new Date(last).toLocaleTimeString()+'. ':'')+(queued>0?'Queued snippets are kept on this computer until sync succeeds. ':'')+'Click to sync now.')}
function pendingQueueCount(){
  try{const queue=JSON.parse(localStorage.getItem('sh_q')||'[]');if(!Array.isArray(queue))throw new Error('Queue data is not a list');return queue.length+UP.waiting()}
  catch(e){SY.err='Could not read the pending sync queue: '+e.message;return-1}}

/* ---------- Hub data ---------- */
const GONE=new Set();   // ids deleted here whose server delete is still pending: a stale list from another device/poll must not resurrect them
function apply(j){
  if(j.nm){if(j.ver)S.ver=j.ver;return}                                  // nothing changed on the server
  if(j.rv!=null&&S.rv!=null&&j.rv<S.rv)return;                            // an older reply that arrived late must never undo a newer state
  if(j.items){if(j.rv!=null)S.rv=j.rv;const seen=new Set();j.items=j.items.filter(x=>!GONE.has(x.id)&&!(x.id&&seen.has(x.id)&&1)&&(seen.add(x.id),true));const tmp=S.items.filter(i=>i.pending&&!j.items.some(x=>x.id===i.id));S.items=[...tmp,...j.items];keepLinkData();const missing=GTD_HUBS.filter(h=>!(j.cats||[]).includes(h)&&!sysAsked.has(h));S.cats=normCats(j.cats);S.ver=j.ver;if(missing.length){missing.forEach(h=>sysAsked.add(h));setTimeout(async()=>{for(const h of missing){try{await mutate('addcat',{name:h})}catch(e){}}},0)}if(!S.cats.includes(S.cat))S.cat=INBOX;if(S.view==='trash')loadTrash(true)}
  if(j.items){snapSave();if(S.items.some(i=>typeof i.tdata==='string'))setTimeout(migrateThumbsKick,3000)}
  render()}
function apiActionError(error,feature,action){
  return /Unknown action/i.test(error.message||'')
    ?`${feature} failed because the Apps Script URL configured in Sync Hub does not recognize "${action||'this action'}". Verify Settings → Connection uses the web app URL for the deployment you updated.`
    :error.message||'Unknown error'}
const TRASH_ACTS=new Set(['del','bulkdel','restore','delcat']);
/* Changes made close together (bulk moves, pin + move, quick edits) travel as ONE request: one Apps Script run, one index write, one realtime signal. */
const BATCHABLE=new Set(['update','bulkupdate','del','bulkdel']),BQ={q:[],t:0};
async function flushBQ(){
  clearTimeout(BQ.t);const q=BQ.q;BQ.q=[];if(!q.length)return;
  if(q.length===1){const x=q[0];try{x.res(await api(x.action,x.body))}catch(e){x.rej(e)}return}
  try{const j=await api('batch',{ops:q.map(x=>({action:x.action,...x.body}))}),errs=j.errs||[];q.forEach((x,i)=>errs[i]?x.rej(new Error(errs[i])):x.res(j))}
  catch(e){q.forEach(x=>x.rej(e))}}
async function sendMut(action,body){
  if(!BATCHABLE.has(action)){if(BQ.q.length)await flushBQ();return api(action,body)}
  return new Promise((res,rej)=>{BQ.q.push({action,body,res,rej});clearTimeout(BQ.t);BQ.t=setTimeout(flushBQ,80)})}
let reconP=null;   // after a failed change, ONE full refresh (not one per failed item) puts the screen back in line with the server
const recon=()=>reconP||(reconP=api('list',{since:-1,ifVer:''}).then(apply).finally(()=>{reconP=null}));
async function mutate(action,body,opt){   // optimistic: show the change now, reconcile with the server after
  const gone=action==='del'&&body&&body.id?[body.id]:action==='bulkdel'&&body&&Array.isArray(body.ids)?body.ids:[];gone.forEach(id=>GONE.add(id));
  /* moving anything back to the Inbox clears its date: the Inbox is for un-clarified items, so a Tickler/due date must not follow it */
  if((action==='update'||action==='bulkupdate')&&body&&body.patch&&body.patch.cat===INBOX&&!('due' in body.patch)){
    body.patch.due=null;const ids=action==='update'?[body.id]:(body.ids||[]),o=opt;
    opt=()=>{if(o)o();ids.forEach(id=>{const x=liveItem(id);if(x)x.due=null})}}
  if(opt){opt();render()}
  const my=++S.seq;S.busy++;
  try{const j=await sendMut(action,body);gone.forEach(id=>GONE.delete(id));if(my===S.seq)apply(j);if(TRASH_ACTS.has(action))loadTrash(true);return true}
  catch(e){gone.forEach(id=>GONE.delete(id));toast(apiActionError(e,action==='bulkdel'?'Bulk Trash':'This action',action));if(opt){try{await recon()}catch(x){}}return false}
  finally{S.busy--}}
let POLLT=0;
async function poll(){
  if(S.busy||S.hold||S.authFail||(document.hidden&&!window.desk)||!SET.connected)return;
  const now=Date.now();if(now-POLLT<2500)return;POLLT=now;   // focus + visibility + timer firing together count once
  try{
    if(S.view==='drive'&&!document.hidden){const d=await api('dlist',{id:D.id,cur:D.id},{bg:true});if(S.busy)return;D.cache[d.id]=d;if(JSON.stringify(d)!==D.sig)setDrive(d)}
    else{await flush();if(S.busy)return;const j=await api('list',{},{bg:true});if(S.busy||S.hold)return;apply(j)}   // one request: {nm:true} (a few bytes) when nothing changed, else only the changed items
  }catch(e){if(/passcode|Too many/i.test(e.message))S.authFail=true}}
let rtLive=false;   // true while the realtime push connection is up: polling then only runs as a slow safety net
async function rtKick(v,tries){
  if((document.hidden&&!window.desk)||S.authFail||!SET.connected)return;   // desktop: refresh even when hidden so the Quick Add popup shows new items live
  if(S.view!=='drive'&&v&&v===S.ver)return;                       // our own change, or another device's non-snippet change
  if(S.busy||S.hold){if((tries||0)<20)setTimeout(()=>rtKick(v,(tries||0)+1),250);return}
  if(S.view==='drive'&&!document.hidden)return poll();
  try{await flush();if(S.busy)return;const j=await api('list',{},{bg:true});if(S.busy||S.hold){setTimeout(()=>rtKick(null,20),1500);return}apply(j)}catch(e){if(/passcode|Too many/i.test(e.message))S.authFail=true}}
if(window.desk&&desk.onRealtime)desk.onRealtime(on=>{rtLive=!!on;paintSync();if(on)rtKick(null)});
if(window.desk&&desk.onSignal)desk.onSignal(v=>{bump();rtKick(v)});
let idle=0;const bump=()=>{idle=0};['pointerdown','keydown','paste'].forEach(e=>addEventListener(e,bump,true));
(function loop(){poll();idle++;setTimeout(loop,rtLive?120000:idle<15?6000:idle<60?20000:60000)})();
document.addEventListener('visibilitychange',()=>{bump();poll()});addEventListener('focus',()=>{bump();poll()});
/* Offline-first queue: every snippet is written to the queue BEFORE any network call, shown at once with a "Pending" badge, and removed when Drive confirms it. */
const QSEND=new Set();
function readQ(){
  const q=JSON.parse(localStorage.getItem('sh_q')||'[]');if(!Array.isArray(q))throw new Error('Pending sync queue is not a list');
  let fixed=false;for(const e of q)if(!e.qid){e.qid=newId();e.ts=e.ts||Date.now();fixed=true}
  if(fixed)localStorage.setItem('sh_q',JSON.stringify(q));return q}
const newId=()=>crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now();
function queue(text,cat,extra={}){const e={qid:newId(),text,cat,ts:Date.now(),...extra};const q=readQ();q.push(e);localStorage.setItem('sh_q',JSON.stringify(q));paintSync();return e}
function dequeue(qid){try{localStorage.setItem('sh_q',JSON.stringify(readQ().filter(x=>x.qid!==qid)))}catch(e){}paintSync()}
function tmpFromQueue(e){const t={id:e.qid,qid:e.qid,type:e.type==='rich'?'rich':'text',text:e.text||'',cat:e.cat,ts:e.ts||Date.now(),pending:true,offline:true};if(e.html)t.html=e.html;if(e.comment)t.comment=e.comment;return t}
function hydrateQueue(){try{for(const e of readQ())if(!S.items.some(x=>x.id===e.qid))S.items.unshift(tmpFromQueue(e))}catch(e){}}
async function sendQueued(e){
  if(QSEND.has(e.qid))return false;QSEND.add(e.qid);
  try{
    const{qid,...p}=e;p.id=qid;const before=new Set(S.items.map(x=>x.id));
    const j=p.type==='rich'?(await addItem(p)).j:await api('add',p);
    dequeue(qid);S.items=S.items.filter(x=>x.qid!==qid);keepUnfolded(j,before);apply(j);return true
  }catch(err){const t=S.items.find(x=>x.qid===e.qid);if(t){t.offline=true;t.qerr=err.message}throw err}
  finally{QSEND.delete(e.qid)}}
async function flush(){UP.resumeWaiting();const q=readQ();if(!q.length){paintSync();return}
  let sent=0;for(const e of q){if(QSEND.has(e.qid))continue;try{if(await sendQueued(e))sent++}catch(err){break}}
  if(sent)toast('Synced saved items',true);paintSync()}
async function retryQueued(){S.authFail=false;render();try{await flush()}catch(e){}render()}

/* ---------- images / files: cached, max 3 downloads at once ---------- */
const blobs={},urls={};let fq=0;const fw=[];
const slot=()=>new Promise(r=>{fq<6?(fq++,r()):fw.push(r)});
const free=()=>{const n=fw.shift();n?n():fq--};
/* ---------- Persistent cache (IndexedDB) ----------
   "idx": the last item list + its server revision, so the app opens instantly and only asks for what changed since.
   "blobs": downloaded images/files/thumbnails (immutable per Drive file id), so a reload or restart never downloads them twice. Oldest are dropped past ~200 MB. */
const IDB={p:null,
  open(){if(!IDB.p)IDB.p=new Promise(res=>{try{const r=indexedDB.open('synchub',1);r.onupgradeneeded=()=>{['kv','blobs','bmeta'].forEach(n=>r.result.createObjectStore(n))};r.onsuccess=()=>res(r.result);r.onerror=r.onblocked=()=>res(null)}catch(e){res(null)}});return IDB.p},
  async tx(stores,mode,fn){const d=await IDB.open();if(!d)return null;return new Promise(res=>{try{const t=d.transaction(stores,mode);let out;const r=fn(stores.map(n=>t.objectStore(n)));if(r&&'onsuccess' in r)r.onsuccess=()=>{out=r.result};t.oncomplete=()=>res(out);t.onerror=t.onabort=()=>res(null)}catch(e){res(null)}})},
  get(store,k){return IDB.tx([store],'readonly',([s])=>s.get(k))},
  put(store,k,v){return IDB.tx([store],'readwrite',([s])=>{s.put(v,k)})},
  putBlob(id,b){if(!(b instanceof Blob))return;IDB.tx(['blobs','bmeta'],'readwrite',([x,m])=>{x.put(b,id);m.put({id,ts:Date.now(),size:b.size},id)}).then(()=>IDB.pruneSoon())},
  pt:0,
  pruneSoon(){clearTimeout(IDB.pt);IDB.pt=setTimeout(async()=>{const all=await IDB.tx(['bmeta'],'readonly',([m])=>m.getAll());if(!all)return;let tot=all.reduce((n,x)=>n+(x.size||0),0);const CAP=200e6;if(tot<=CAP)return;
    const drop=[];for(const x of all.sort((a,b)=>a.ts-b.ts)){if(tot<=CAP*.8)break;drop.push(x.id);tot-=x.size||0}
    IDB.tx(['blobs','bmeta'],'readwrite',([x,m])=>{drop.forEach(id=>{x.delete(id);m.delete(id)})})},5000)}};
let snapT=0;
function snapSave(){clearTimeout(snapT);snapT=setTimeout(()=>{if(!SET||!SET.connected||S.ver==null||S.rv==null)return;
  IDB.put('kv','idx',{url:SET.url||'',items:S.items.filter(i=>!i.pending&&!i.qid&&!i.local),cats:S.cats,ver:S.ver,rv:S.rv,t:Date.now()})},1200)}
async function snapLoad(){const x=await IDB.get('kv','idx');if(!x||x.url!==(SET.url||'')||!Array.isArray(x.items)||x.rv==null)return false;
  S.items=x.items;S.cats=normCats(x.cats);S.ver=x.ver;S.rv=x.rv;return true}
/* link thumbnails live in Drive files (item.ltid), fetched once per device; legacy items still carry the base64 inline (tdata) until the server moves it */
const LTD=new Map(),LTP=new Map();
function thumbDataUrl(id){if(!LTP.has(id))LTP.set(id,loadBlob(id).then(b=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>{LTD.set(id,f.result);ok(f.result)};f.onerror=no;f.readAsDataURL(b)})).catch(e=>{LTP.delete(id);throw e}));return LTP.get(id)}
function linkImg(it,cls){const im=el('img',{alt:'',class:cls||''}),d=/^data:image\//.test(it.tdata||'')?it.tdata:it.ltid&&LTD.get(it.ltid);
  if(d)im.src=d;else if(it.ltid)thumbDataUrl(it.ltid).then(u=>{im.src=u}).catch(()=>im.remove());return im}
function linkThumbData(it){if(/^data:image\//.test(it.tdata||''))return it.tdata;if(!it.ltid)return'';const d=LTD.get(it.ltid);if(d)return d;thumbDataUrl(it.ltid).then(()=>{hubSig='';pushHubs()}).catch(()=>{});return''}
let MIG=0;
async function migrateThumbsKick(){   // one-time: the server moves old inline thumbnails into Drive files and drops them from the index
  if(MIG||!SET||!SET.connected)return;MIG=1;
  try{for(let n=0;n<15&&S.items.some(i=>typeof i.tdata==='string');n++)apply(await api('migratethumbs',{},{quiet:true}))}catch(e){}}
function loadBlob(fid){
  if(!blobs[fid])blobs[fid]=(async()=>{const c=await IDB.get('blobs',fid);if(c instanceof Blob)return c;await slot();try{const r=await api('file',{fid},{quiet:true}),b=b64blob(r.b64,r.mime);IDB.putBlob(fid,b);return b}finally{free()}})().catch(e=>{delete blobs[fid];throw e});
  return blobs[fid]}
function loadUrl(it,thumb){
  if(it.local)return Promise.resolve(it.local);
  const id=thumb&&it.tid?it.tid:it.fid;
  if(!urls[id])urls[id]=loadBlob(id).then(b=>URL.createObjectURL(b)).catch(e=>{delete urls[id];throw e});
  return urls[id]}
const toPng=b=>new Promise(res=>{const i=new Image();i.onload=()=>{const c=el('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);c.toBlob(res,'image/png')};i.src=URL.createObjectURL(b)});
function makeThumb(f,max=480,q=.75){return new Promise(res=>{const i=new Image();i.onload=()=>{const k=Math.min(1,max/i.width),c=el('canvas');c.width=Math.max(1,i.width*k);c.height=Math.max(1,i.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',q).split(',')[1])};i.onerror=()=>res(null);i.src=URL.createObjectURL(f)})}

/* ---------- Link thumbnails: a desktop app that can reach the site fetches the image once; every device then loads it from Drive ---------- */
function linkUrlOf(it){
  if(!isLinkItem(it))return'';
  let raw=String(it.text||'').trim().split(/\s+/)[0]||'';
  if(it.html&&!isLinkOnly(it.text||'')){const x=new DOMParser().parseFromString(cleanHtml(it.html),'text/html').querySelector('a[href]');raw=x?x.getAttribute('href'):''}
  raw=raw.replace(/^[<([{]+|[>}),.;!?]+$/g,'');
  if(!raw||/^[^\s@]+@[^\s@]+$/.test(raw))return'';
  try{const u=new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(raw)?raw:'https://'+raw);return/^https?:$/.test(u.protocol)&&u.href.length<=2000?u.href:''}catch(e){return''}}
/* Title, channel/site and thumbnail are kept in the item itself, so they sync with no Apps Script change. */
const linkMeta=it=>it.tmeta&&it.turl===linkUrlOf(it)?it.tmeta:null;
const hasLinkThumb=it=>(!!it.ltid||/^data:image\//.test(it.tdata||''))&&it.turl===linkUrlOf(it);
function linkCard(it){
  const url=linkUrlOf(it);if(!url)return null;
  let x=linkMeta(it);if(!x){const u=new URL(url);x={title:u.hostname.replace(/^www\./,''),site:decodeURI(u.pathname==='/'?'':u.pathname).slice(0,120)}}   // every link gets a card, even before (or without) a preview
  return el('a',{class:'lcard',href:linkUrlOf(it),target:'_blank',rel:'noopener'},
    hasLinkThumb(it)?linkImg(it):'',
    x?el('span',{class:'lc-info'},el('b',{},x.title||linkUrlOf(it)),el('small',{},[x.author,x.site].filter(Boolean).join(' · ')),x.desc?el('span',{},x.desc):''):'')}
const linkDone=it=>{const x=linkMeta(it);return!!x&&!!x.title&&(hasLinkThumb(it)||x.noimg===2)};   // a missing picture stays wanted, so another computer can add it
const LT={run:0,wait:new Set(),fail:new Map(),got:new Map(),save:Promise.resolve()};
function keepLinkData(){for(const x of S.items){const g=LT.got.get(x.id);if(g&&!linkDone(x)&&linkUrlOf(x)===g.turl)Object.assign(x,g)}}   // a refresh must not hide what is still being saved
function linkThumbs(){   // several at once: each shows as soon as it is read, saving to Drive follows in the background
  if(!window.desk||!desk.linkImage||!SET.connected)return;
  for(const it of S.items){
    if(LT.run>=4)return;
    if(it.pending||it.qid||it.fid)continue;
    const url=linkUrlOf(it),key=it.id+url;
    if(!url||LT.wait.has(key)||linkDone(it))continue;
    LT.run++;LT.wait.add(key);
    readLink(it.id,url).catch(e=>{console.warn('Link preview: '+e.message);return false}).then(done=>{LT.run--;
      if(!done){const n=LT.fail.get(key)||0;LT.fail.set(key,n+1);setTimeout(()=>{LT.wait.delete(key);linkThumbs()},[15e3,12e4,18e5][Math.min(n,2)])}
      linkThumbs()})}}
async function readLink(id,url){
  const r=await desk.linkImage(url);if(!r)return false;
  const b64=r.bytes&&await makeThumb(new Blob([r.bytes],{type:r.type}),320,.65);
  const it=S.items.find(x=>x.id===id);if(!it||linkUrlOf(it)!==url)return true;
  const old=linkMeta(it)||{},patch={turl:url,tmeta:{title:r.title||old.title||'',author:r.author||old.author||'',site:r.site||old.site||'',desc:r.desc||old.desc||'',noimg:r.noimg?2:0}};
  if(b64)patch.tdata='data:image/jpeg;base64,'+b64;
  if(!b64&&JSON.stringify(patch.tmeta)===JSON.stringify(it.tmeta))return linkDone(it);   // nothing new to save
  Object.assign(it,patch);LT.got.set(id,{...patch,...(it.tdata?{tdata:it.tdata}:{})});if(!S.hold)render();
  const send=n=>api('update',{id,patch},{quiet:true}).then(j=>{const x=b64&&j&&j.items&&j.items.find(i=>i.id===id);if(x&&x.ltid){const bl=b64blob(b64,'image/jpeg');blobs[x.ltid]=Promise.resolve(bl);IDB.putBlob(x.ltid,bl);LTD.set(x.ltid,patch.tdata);const cur=S.items.find(i=>i.id===id);if(cur){cur.ltid=x.ltid;delete cur.tdata;render()}}}).catch(e=>{if(n>2)console.warn('Link preview save: '+e.message);else return new Promise(ok=>setTimeout(ok,3000*n)).then(()=>send(n+1))});
  LT.save=LT.save.then(()=>send(1));
  return linkDone(it)}

/* ---------- rendering ---------- */
/* One render pipeline: renderCore() draws the page, then every registered hook runs in registration order.
   A hook that throws is logged and never stops the others (or the next render). */
const RENDER_HOOKS=[];
function onRender(name,fn){RENDER_HOOKS.push({name,fn})}
function render(){
  try{renderCore()}
  finally{for(const h of RENDER_HOOKS){try{h.fn()}catch(e){console.error('[render hook: '+h.name+']',e)}}}}
function renderCore(){
  renderSide();renderHead();setTimeout(linkThumbs,0);
  $('#folders').hidden=S.view!=='folders';$('#hub').hidden=S.view!=='hub'&&S.view!=='trash';document.body.classList.toggle('in-trash',S.view==='trash');document.body.classList.toggle('no-hubs',S.view==='hub'&&!S.cats.length);$('#drive').hidden=S.view!=='drive';$('#trash').hidden=S.view!=='trash';$('#logs').hidden=S.view!=='logs';$('#activity').hidden=S.view!=='activity';document.querySelector('.scroll').classList.toggle('logs-mode',S.view==='logs');document.querySelector('.scroll').classList.toggle('hub-mode',S.view==='hub'||S.view==='trash');
  $('#toolbar').hidden=S.view!=='hub';$('#trash-toolbar').hidden=S.view!=='trash';$('#searchbox').hidden=S.view==='logs'||S.view==='activity';
  if(S.view==='logs'||S.view==='engage'||S.view==='review');else if(S.view==='activity')renderActivity();else if(S.view==='folders')renderFolders();else if(S.view==='drive')renderDrive();else if(S.view==='trash')renderTrash();else if(!S.cats.length)renderNoHubs();else renderHub();
  if($('#viewer').open)paintVHead();
  pushHubs()}
let hubSig='';
/* Newest copyable item per hub, for the Quick Add popup's "Latest" strip (fast copy between machines). */
const qthumbs={},qreq={},qbyname={};
function quickThumb(it){
  const k=it.id;if(qthumbs[k])return qthumbs[k];
  const alt=it.name&&qbyname[(it.cat||'')+'|'+it.name];if(alt)return alt;   // same file, id changed when the upload finished: no flicker
  if((qreq[k]||0)>=3||qreq['b'+k])return '';qreq['b'+k]=1;qreq[k]=(qreq[k]||0)+1;
  (async()=>{
    const src=it.local?await (await fetch(it.local)).blob():await loadBlob(it.tid||it.fid);
    const bm=await createImageBitmap(src),k2=Math.min(1,96/Math.max(bm.width,bm.height)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(bm.width*k2));c.height=Math.max(1,Math.round(bm.height*k2));c.getContext('2d').drawImage(bm,0,0,c.width,c.height);
    const u=c.toDataURL('image/jpeg',.7);qthumbs[k]=u;if(it.name)qbyname[(it.cat||'')+'|'+it.name]=u
  })().catch(()=>{}).finally(()=>{delete qreq['b'+k];hubSig='';pushHubs()});
  return ''}
function latestPerHub(){const by={};for(const it of HI()){if(it.type==='page')continue;const c=it.cat||'Inbox';(by[c]=by[c]||[]).push(it)}
  const m={};for(const c in by){m[c]=by[c].sort((x,y)=>(y.ts||0)-(x.ts||0)).slice(0,6).map(it=>({id:it.id,type:it.type==='file'?'file':it.type==='image'?'image':isLinkItem(it)?'link':it.type==='rich'?'rich':'text',ts:it.ts||0,
    title:it.comment||kindOf2(it),full:it.type==='image'||it.type==='file'?'':String(it.type==='rich'?(it.text||richPlainText(cleanHtml(it.html||''))):(it.text||'')).slice(0,6000),snip:it.type==='text'&&!isLinkItem(it)&&isSnippet(it.text||''),ext:it.type==='file'?ext(it.name||''):'',pending:!!it.pending,pct:it.pending&&typeof it.pct==='number'?it.pct:null,offline:!!it.pending&&(!!it.offline||!navigator.onLine),
    thumb:it.type==='image'?quickThumb(it):hasLinkThumb(it)?linkThumbData(it):'',preview:linkMeta(it)&&linkMeta(it).title?linkMeta(it).title:it.type==='image'||it.type==='file'?(it.name||it.type):String(it.type==='rich'?(it.text||richPlainText(cleanHtml(it.html||''))):(it.text||'')).slice(0,400)}))}return m}
function pushHubs(){if(!desk.quickHubs)return;try{warmQuick()}catch(e){}const latest=latestPerHub(),sig=S.cats.join('\u0001')+'\u0002'+S.cat+'\u0002'+Object.keys(latest).map(k=>k+latest[k].map(x=>x.id+x.ts+(x.thumb?1:0)+(x.pending?'p'+x.pct+(x.offline?'o':''):'')).join(',')).join('|');if(sig===hubSig)return;hubSig=sig;desk.quickHubs(S.cats.slice(),S.cat,latest)}
const hubItems=c=>HI().filter(i=>i.cat===c&&!i.pending);
function renderHead(){
  const hub=S.view==='hub',n=hubItems(S.cat).length;
  $('#ptitle').textContent=hub?(S.cat||'No hubs'):S.view==='logs'?'Activity log':S.view==='drive'?'Drive':S.view==='trash'?'Trash':'Sync';
  $('#psub').textContent=hub?`Hub · ${n} item${n===1?'':'s'}`:S.view==='logs'?'Everything the app did, kept for the retention period you choose':S.view==='drive'?'Your Sync Hub folder on Google Drive':S.view==='trash'?`${S.trash.length} deleted item${S.trash.length===1?'':'s'} · kept for 30 days`:`${FS.length} folder${FS.length===1?'':'s'} mirrored to Drive`;
  $('#q').placeholder=S.view==='drive'?'Search this folder':hub?'Search or use hub:, type:, lang:, label:':S.view==='trash'?'Search trash or use hub:, type:, lang:, label:':S.view==='folders'?'Search folders':'Search';
  $('#saved-searches').hidden=!hub;
  $('#hacts').replaceChildren(...(false?[el('button',{class:'iconbtn',title:'Rename hub','aria-label':'Rename hub',onclick:()=>startRename(S.cat)},icon('edit',18)),el('button',{class:'iconbtn hub-more',title:'Hub options','aria-label':'Hub options',onclick:e=>showContextMenu(e,S.cat,hubMenuItems(S.cat))},icon('more',18))]:[]))}
const SAVED_SEARCH_KEY='sh_saved_searches';
function getSavedSearches(){
  try{
    const list=JSON.parse(localStorage.getItem(SAVED_SEARCH_KEY)||'[]');
    return Array.isArray(list)?list.filter(x=>x&&typeof x.name==='string'&&typeof x.query==='string'):[]
  }catch(e){return[]}}
function saveSavedSearches(list){localStorage.setItem(SAVED_SEARCH_KEY,JSON.stringify(list))}
async function saveCurrentSearch(){
  const query=$('#q').value.trim();if(!query)return;
  const name=await ask({title:'Save search',label:'Name this search',value:query,ok:'Save'});
  if(!name)return;
  const searches=getSavedSearches();
  if(searches.some(x=>x.name.toLowerCase()===name.toLowerCase())){toast('A saved search already has that name');return}
  try{searches.push({id:Date.now()+'-'+Math.random().toString(36).slice(2),name,query});saveSavedSearches(searches);toast('Search saved',true)}
  catch(e){toast('Could not save search: '+e.message)}}
function showSavedSearches(e){
  closeMenu();
  const current=$('#q').value.trim(),saved=getSavedSearches(),menu=el('div',{class:'pop saved-search-pop',role:'menu','aria-label':'Saved searches'},
    el('div',{class:'pop-h'},'Saved searches'),
    el('button',{class:'pop-i',disabled:!current,onclick:()=>{closeMenu();saveCurrentSearch()}},icon('plus',15),el('span',{},'Save current search')));
  if(saved.length)menu.append(el('div',{class:'pop-sep','aria-hidden':'true'}));
  for(const search of saved){
    const label=el('button',{class:'pop-i',role:'menuitem',onclick:()=>{closeMenu();S.q=search.query;S.type='all';S.selected.clear();$('#q').value=search.query;render()}},
      icon('search',14),el('span',{class:'saved-main'},el('b',{},search.name),el('small',{class:'saved-query'},search.query)));
    const remove=el('button',{class:'saved-remove',title:'Remove saved search','aria-label':'Remove '+search.name,onclick:e=>{
      e.stopPropagation();closeMenu();
      try{saveSavedSearches(saved.filter(x=>x.id!==search.id));toast('Saved search removed',true)}
      catch(error){toast('Could not remove saved search: '+error.message)}
    }},icon('x',14));
    menu.append(el('div',{class:'saved-search-row'},label,remove))}
  document.body.append(menu);
  const rect=e.currentTarget.getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))+'px';
  placeDown(menu,rect.bottom+6);
  MENU={el:menu,kind:'context'};
  menu.querySelector('.pop-i')?.focus()
}
const QSW={entries:[],active:0};
function paintQuickSwitcher(){
  const q=$('#qsw-input').value.trim().toLowerCase();
  const hubs=S.cats.filter(c=>!q||c.toLowerCase().includes(q)).map(name=>({type:'hub',name}));
  const items=HI().filter(it=>!it.pending).filter(it=>{
    const value=[it.comment,it.name,it.text,it.cat].filter(Boolean).join('\n').toLowerCase();
    return!q||value.includes(q)
  }).map(item=>({type:'item',item,name:item.comment||item.name||(item.text||'').trim().split('\n')[0]}));
  const cmds=EXTRA_CMDS().filter(c=>q&&c.name.toLowerCase().includes(q)).map(c=>({type:'cmd',name:c.name,run:c.run}));
  QSW.entries=[...hubs,...cmds,...items].slice(0,14);
  QSW.active=Math.min(QSW.active,Math.max(0,QSW.entries.length-1));
  $('#qsw-results').replaceChildren(...(QSW.entries.length?QSW.entries.map((entry,i)=>el('button',{
    class:'qsw-option'+(i===QSW.active?' on':''),role:'option','aria-selected':String(i===QSW.active),onclick:()=>openQuickEntry(entry)
  },icon(entry.type==='hub'?'hub':entry.type==='cmd'?'gear':entry.item.type==='file'?'file':entry.item.type==='image'?'image':'text',15),
  el('span',{},entry.name||'Untitled'),el('span',{class:'qsw-kind'},entry.type==='hub'?'Hub':entry.type==='cmd'?'Command':kindOf2(entry.item)))):[el('div',{class:'qsw-empty'},'No matching hubs or items')]))}
function openQuickEntry(entry){
  $('#quick-switcher').close();
  if(entry.type==='cmd'){entry.run();return}
  if(entry.type==='hub'){openHub(entry.name);return}
  const it=S.items.find(item=>item.id===entry.item.id);
  if(!it)return;
  if(it.cat!==S.cat)openHub(it.cat);
  openViewer(it,false)}
function openQuickSwitcher(){
  closeMenu();
  const dialog=$('#quick-switcher');
  if(dialog.open)return;
  $('#qsw-input').value='';QSW.active=0;paintQuickSwitcher();dialog.showModal();$('#qsw-input').focus()}
$('#qsw-input').addEventListener('input',()=>{QSW.active=0;paintQuickSwitcher()});
$('#qsw-input').addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();if(QSW.entries.length)QSW.active=(QSW.active+(e.key==='ArrowDown'?1:-1)+QSW.entries.length)%QSW.entries.length;paintQuickSwitcher()
  }else if(e.key==='Enter'&&QSW.entries[QSW.active]){e.preventDefault();openQuickEntry(QSW.entries[QSW.active])}
});
function toggleSide(){S.sideCollapsed=!S.sideCollapsed;localStorage.setItem('sh_side_collapsed',S.sideCollapsed?'1':'0');renderSide()}
/* ---- phone home screen (WhatsApp style): top buttons, big title, search pill, floating tab bar ---- */
const ML=(()=>{const inp=el('input',{type:'search',placeholder:'Search hubs and items','aria-label':'Search hubs and items',autocomplete:'off',oninput:()=>mlFilter()});
  return{inp,box:el('div',{class:'m-sbar m-only'},el('label',{class:'search'},icon('search',17),inp))}})();
function mlFilter(){const v=ML.inp.value.trim().toLowerCase();
  document.querySelectorAll('#side .cats .cat[data-hub]').forEach(r=>{r.style.display=v&&!r.textContent.toLowerCase().includes(v)?'none':''});
  document.querySelectorAll('#side .hgroup').forEach(g=>{g.style.display=v?'none':''});
  mlResults(v)}
/* phone home search also looks INSIDE every hub: snippets, text, links, file names, comments */
function mlResults(v){
  let box=document.getElementById('ml-results');
  if(!v){if(box)box.remove();return}
  if(!box){box=el('div',{id:'ml-results',class:'ml-results m-only'});ML.box.after(box)}
  const query=parseHubSearch(v),esc=t=>String(t).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  const hits=HI().filter(i=>!i.pending&&matchesHubSearch(i,query)).sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,60);
  const word=v.toLowerCase();
  const line=it=>{
    const t=esc(it.comment?it.comment+' · '+(it.text||it.name||''):(it.text||it.name||''));
    const k=t.toLowerCase().indexOf(word);
    if(k<0)return el('span',{},t.slice(0,120)||pinPreview(it));
    const a=Math.max(0,k-28),b=Math.min(t.length,k+word.length+70);
    return el('span',{},(a?'…':'')+t.slice(a,k),el('mark',{},t.slice(k,k+word.length)),t.slice(k+word.length,b)+(b<t.length?'…':''))};
  box.replaceChildren(...(hits.length?[el('div',{class:'ml-h'},'Items',el('small',{},hits.length)),...hits.map(it=>
    el('button',{class:'ml-hit',type:'button',onclick:()=>{ML.inp.value='';openHub(it.cat);mlFilter();setTimeout(()=>jumpTo(it.id),300)}},
      el('span',{class:'tbadge t-'+(isSnippet(it.text||'')?'snippet':'text')},icon(TI[it.type]||'text',14)),
      el('span',{class:'ml-main'},el('span',{class:'ml-top'},el('b',{},it.cat||'Inbox'),el('time',{},sentTime(it.ts))),el('span',{class:'ml-line'},line(it)))))]:
    [el('div',{class:'ml-none'},'No items match')]))}
function mlNav(title){const b=document.querySelector('#side .lib-sec .navbtn[title="'+title+'"]');if(b)b.click()}
function mlMenu(e){
  /* grouped menu: primary actions on top, hub arrangement as chips, activity as tiles, settings last */
  const b=e.currentTarget,r=b.getBoundingClientRect();
  closeMenu();
  const failed=ACT.filter(a=>a.status==='failed').length,go=fn=>()=>{closeMenu();fn()};
  const chip=(label,on,fn)=>el('button',{class:'mlm-chip'+(on?' on':''),type:'button',role:'menuitemradio','aria-checked':String(on),onclick:go(fn)},on?icon('check',13):'',el('span',{},label));
  const tile=(ic,label,fn,badge)=>el('button',{class:'mlm-tile',type:'button',role:'menuitem',onclick:go(fn)},el('span',{class:'mlm-ic'},icon(ic,17)),el('span',{class:'mlm-tx'},label),badge?el('b',{class:'mlm-badge'},badge):'');
  const menu=el('div',{class:'pop context-pop mlm',role:'menu','aria-label':'Menu'},
    el('div',{class:'mlm-top'},
      el('button',{class:'mlm-new',type:'button',role:'menuitem',onclick:go(newHub)},icon('plus',18),el('span',{},'New hub')),
      el('button',{class:'mlm-cat',type:'button',role:'menuitem',title:'Manage categories',onclick:go(()=>window.manageCategories&&manageCategories())},icon('hub',17),el('span',{},'Categories'))),
    el('div',{class:'mlm-sec'},el('div',{class:'mlm-h'},'Arrange hubs'),
      el('div',{class:'mlm-sub'},'Group by'),
      el('div',{class:'mlm-chips'},...Object.entries(HG).map(([k,[l]])=>chip(l,S.hgrp===k,()=>{S.hgrp=k;localStorage.setItem('sh_hgrp',k);renderSide()}))),
      el('div',{class:'mlm-sub'},'Sort by'),
      el('div',{class:'mlm-chips'},...Object.entries(HS).map(([k,[l]])=>chip(l,S.hsrt===k,()=>{S.hsrt=k;localStorage.setItem('sh_hsrt',k);renderSide()})))),
    el('div',{class:'mlm-sec'},el('div',{class:'mlm-h'},'Activity'),
      el('div',{class:'mlm-tiles'},tile('sync','Sync activity',()=>mlNav('Sync activity'),failed?failed+' failed':''),tile('page','Activity log',()=>mlNav('Activity log')))),
    el('button',{class:'mlm-set',type:'button',role:'menuitem',onclick:go(()=>openCfg())},el('span',{class:'mlm-ic'},icon('gear',17)),el('span',{class:'mlm-tx'},'Settings'),el('span',{class:'mlm-go'},icon('chev',14))));
  (([...document.querySelectorAll('dialog[open]')].pop())||document.body).append(menu);
  menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';
  placeDown(menu,r.bottom+6);
  MENU={el:menu,kind:'context'};
  menu.querySelector('.mlm-new')?.focus()}
function mTop(){return el('div',{class:'m-top m-only'},
  el('button',{class:'m-circle',type:'button','aria-label':'Menu','aria-haspopup':'menu',title:'Menu',onclick:mlMenu},icon('more',20)),
  el('button',{class:'m-circle m-plus',type:'button','aria-label':'New hub',title:'New hub',onclick:newHub},icon('plus',22)))}
function waRail(){
  const rb=(v,l,ic,n)=>{const x=viewBtn(v,l,ic,n);x.classList.add('rail-btn');x.setAttribute('aria-label',l);return x};
  const failed=ACT.filter(a=>a.status==='failed').length;
  return el('nav',{class:'wa-rail d-only','aria-label':'Navigation'},
    rb('hub','Hubs','hub',hubItems(INBOX).length||''),rb('engage','Engage','check'),rb('review','Weekly review','wand'),rb('drive','Drive','drive'),desk.isWeb?'':rb('folders','Sync','fsync',FS.length),rb('trash','Trash','trash',S.trash.length),
    rb('activity','Sync activity','sync',failed||''),rb('logs','Activity log','page'),
    el('span',{class:'sp'}),
    el('button',{class:'rail-btn',type:'button',title:S.sideCollapsed?'Show hub list':'Hide hub list','aria-label':'Toggle hub list',onclick:toggleSide},icon('panel',21)),
    el('button',{class:'rail-btn rail-set'+(SET.connected?'':' off'),type:'button',title:SET.connected?'Settings · Connected':'Settings · Not connected','aria-label':'Settings',onclick:()=>openCfg()},icon('gear',22),el('i',{class:'rail-dot'})))}
function waHead(){return el('div',{class:'wa-head d-only'},el('h2',{},'Sync Hub'),
  el('div',{class:'wa-acts'},
    el('button',{class:'wa-ib',type:'button','aria-label':'Menu','aria-haspopup':'menu',title:'Menu',onclick:mlMenu},icon('more',20)),
    el('button',{class:'wa-ib wa-plus',type:'button','aria-label':'New hub',title:'New hub',onclick:newHub},icon('plus',22))))}
function mTabs(){
  const tab=(v,l,ic,n)=>{const b=viewBtn(v,l,ic,n);b.classList.add('tabbtn');return b};
  const hubs=el('button',{class:'navbtn-x tabbtn m-tab-hubs on',type:'button',title:'Hubs',onclick:()=>{const sc=document.querySelector('#side .side-scroll');if(sc)sc.scrollTo({top:0,behavior:'smooth'})}},icon('hub',22),el('span',{class:'nav-label'},'Hubs'));
  const set=el('button',{class:'tabbtn m-tab-set'+(SET.connected?'':' off'),type:'button',title:'Settings',onclick:()=>openCfg()},el('span',{class:'tab-ic'},icon('gear',22),el('i',{class:'tab-dot'})),el('span',{class:'nav-label'},'Settings'));
  return el('nav',{class:'m-tabs m-only','aria-label':'Main'},hubs,tab('drive','Drive','drive'),desk.isWeb?'':tab('folders','Sync','fsync',FS.length),tab('trash','Trash','trash',S.trash.length),set)}
function renderSide(){
  if(S.renaming)return;          // don't wipe the box while a hub is being renamed
  const hadML=document.activeElement===ML.inp;
  $('#side').replaceChildren(
    waRail(),mTop(),el('div',{class:'m-title m-only'},'Hubs'),waHead(),ML.box,
    el('div',{class:'logo'},el('span',{class:'mark'},el('img',{src:'assets/icon.png',alt:''})),el('span',{class:'brand'},'Sync Hub'),
      el('button',{class:'side-toggle',type:'button',title:S.sideCollapsed?'Expand sidebar':'Collapse sidebar','aria-label':S.sideCollapsed?'Expand sidebar':'Collapse sidebar','aria-expanded':String(!S.sideCollapsed),onclick:toggleSide},icon('panel',17))),
    el('div',{class:'side-scroll'},
      el('div',{class:'side-h'},el('span',{},'Hubs'),el('span',{class:'side-n'},S.cats.length),el('button',{class:'side-plus',type:'button',title:'New hub','aria-label':'New hub',onclick:newHub},icon('plus',14))),
      el('div',{class:'hctls'},hctl('group',HG,'hgrp','Group hubs by'),hctl('sort',HS,'hsrt','Sort hubs by')),
      HSEL?hubSelBar():'',SHOWARCH?el('button',{class:'arch-row back',type:'button',onclick:()=>{SHOWARCH=false;renderSide()}},icon('back',16),el('span',{},'Archived hubs')):(archivedCount()?el('button',{class:'arch-row',type:'button',onclick:()=>{SHOWARCH=true;renderSide()}},icon('archive',16),el('span',{},'Archived'),el('small',{},archivedCount())):''),el('div',{class:'cats'},...hubGroups().flatMap(g=>[g.h?el('div',{class:'hgroup'},g.h,el('small',{},g.list.length)):null,...g.list.map(x=>hubBtn(x.c)),g.pinned?el('div',{class:'pin-sep','aria-hidden':'true'}):null]),
        el('div',{class:'cat add',tabindex:0,title:'New hub',onclick:newHub,onkeydown:e=>e.key==='Enter'&&newHub()},icon('plus',14),el('span',{},'New hub'))),
      ...(window.gtdNav?gtdNav():[]),
      el('div',{class:'side-h lib-sec'},el('span',{},'Library')),
      el('nav',{class:'nav lib-sec'},viewBtn('drive','Drive','drive'),desk.isWeb?'':viewBtn('folders','Sync','fsync',FS.length),viewBtn('trash','Trash','trash',S.trash.length)),
      el('div',{class:'side-h lib-sec'},el('span',{},'System')),
      el('nav',{class:'nav lib-sec'},viewBtn('activity','Sync activity','sync',ACT.filter(a=>a.status==='failed').length||''),viewBtn('logs','Activity log','page'))),
    el('div',{class:'side-foot'},
      el('button',{class:'conn settings-shortcut'+(SET.connected?'':' off'),onclick:()=>openCfg(),title:'Settings (Ctrl+,)'},
        el('span',{class:'pulse-dot'}),
        el('span',{class:'txt'},el('b',{},'Settings'),el('small',{},SET.connected?'Connected · Google Drive':'Not connected')),icon('gear',16))),
    mTabs());
  mlFilter();if(hadML)ML.inp.focus();
  $('#side').classList.toggle('collapsed',S.sideCollapsed&&!MOBILE.matches)}
function viewBtn(v,l,ic,n){return el('button',{class:'navbtn'+(S.view===v?' on':''),title:l,onclick:()=>{if(v!=='hub')S.selected.clear();if(S.view!==v){S.q='';$('#q').value=''}S.view=v;render();if(v==='drive')driveGo(D.id);if(v==='folders')desk.sync.list().then(x=>{FS=x;render()});if(v==='trash')loadTrash();if(v==='logs'){LOGS.follow=true;syncFollow();loadLogs()}}},icon(ic,18),el('span',{class:'nav-label'},l),n?el('span',{class:'n'+(v==='folders'&&FS.some(f=>f.status==='error')?' bad':'')},n):'')}
function openHub(c){c=c||'';S.folder='';ML.inp.value='';S.view='hub';S.cat=c;S.type='all';S.dev='';S.q='';S.selected.clear();$('#q').value='';localStorage.setItem('sh_hub',c);render()}
/* ---- group / sort for the hub list ---- */
const HG={none:['No grouping','None'],act:['By date','Date']};
const HS={old:['Oldest first','Oldest'],new:['Newest first','Newest'],az:['Name A to Z','A–Z'],za:['Name Z to A','Z–A'],most:['Most items','Largest'],recent:['Recently active','Recent']};
/* Archived hubs (like WhatsApp): hidden from the main list, one "Archived" row opens them. Stored on this device. */
const ARCH=new Set(PREFS.json('arch',[]));
const saveArch=()=>PREFS.setJson('arch',[...ARCH]);
let SHOWARCH=false;
function setArchived(list,v){list=list.filter(c=>!isSys(c));list.forEach(c=>v?ARCH.add(c):ARCH.delete(c));saveArch();if(!archivedCount())SHOWARCH=false;if(HSEL)HSEL=null;renderSide();toast(`${v?'Archived':'Unarchived'} ${list.length} hub${list.length===1?'':'s'}`,true)}
const archivedCount=()=>S.cats.filter(c=>ARCH.has(c)).length;
/* An empty hub has no item dates, so remember when each hub was first seen/created and group by that. */
const HTS=PREFS.json('hubts',{});
const saveHTS=()=>PREFS.setJson('hubts',HTS);
function hubStamp(c){if(!HTS[c]){HTS[c]=Date.now();saveHTS()}return HTS[c]}
function hubGroups(){
  const L=S.cats.filter(c=>!isSys(c)&&(SHOWARCH?ARCH.has(c):!ARCH.has(c))).map(c=>{const it=hubItems(c),i=S.cats.indexOf(c);return{c,i,n:it.length,t:it.length?it.reduce((m,x)=>Math.max(m,x.ts||0),0):hubStamp(c)}});
  const num=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
  L.sort({old:(a,b)=>a.i-b.i,new:(a,b)=>b.i-a.i,az:(a,b)=>num(a.c,b.c),za:(a,b)=>num(b.c,a.c),most:(a,b)=>b.n-a.n||a.i-b.i,recent:(a,b)=>b.t-a.t||a.i-b.i}[S.hsrt]||((a,b)=>a.i-b.i));
  const pin=SHOWARCH?[]:[{h:null,pinned:true,list:S.cats.filter(isSys).map((c,i)=>({c,i:-1-i,n:hubItems(c).length,t:0}))}];
  if(S.hgrp!=='act')return[...pin,{h:null,list:L}];
  const order=['Today','Yesterday','This week','This month','Earlier'];
  const gs=order.map(h=>({h,list:L.filter(x=>bucket({ts:x.t})===h)})).filter(g=>g.list.length);
  return[...pin,...gs]}
let MENU=null;
/* Every dropdown opens DOWNWARD from its anchor, in every view. If the space below is short, the menu scrolls inside
   instead of flipping up (it only nudges up when fewer than 160px are left, so it stays usable). */
function placeDown(menu,y){
  const minH=160,top=Math.max(8,Math.min(y,innerHeight-minH-8));
  menu.style.top=top+'px';menu.style.bottom='auto';
  const room=innerHeight-top-8;
  if(menu.offsetHeight>room){menu.style.maxHeight=room+'px';menu.style.overflowY='auto'}}
function closeMenu(){if(MENU){MENU.el.remove();MENU=null}}
function showContextMenu(e,title,items){
  if(e.target.closest('input,textarea,select,a'))return;
  e.preventDefault();e.stopPropagation();closeMenu();
  const menu=el('div',{class:'pop context-pop',role:'menu','aria-label':title},
    title?el('div',{class:'pop-h'},title):'',
    ...items.map(item=>item==='-'?el('div',{class:'pop-sep','aria-hidden':'true'}):item.heading?el('div',{class:'pop-sec',role:'presentation',style:item.tone?'--tone:'+item.tone:''},item.heading):
      el('button',{class:'pop-i'+(item.danger?' danger':'')+(item.disabled?' off':'')+(item.active?' on':'')+(item.color?' has-dot':''),style:item.color?'--cc:'+item.color:item.tone?'--tone:'+item.tone:'',role:item.color?'menuitemradio':'menuitem','aria-checked':item.color?String(!!item.active):null,disabled:item.disabled?true:null,onclick:e=>{const r=e.currentTarget.getBoundingClientRect();closeMenu();item.run(r)}},
        item.color?el('span',{class:'pop-dot'+(item.active?' on':'')},item.active?icon('check',11):''):icon(item.icon,15),
        el('span',{class:'context-label'},item.label),item.meta!=null?el('small',{class:'pop-meta'},item.meta):''))); 
  (([...document.querySelectorAll('dialog[open]')].pop())||document.body).append(menu);   /* inside an open modal dialog, or it would sit behind it */
  const target=e.currentTarget.getBoundingClientRect();
  const x=e.clientX||target.left+16,y=e.clientY||target.top+16;
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
  placeDown(menu,y);
  MENU={el:menu,kind:'context'};
  menu.querySelector('.pop-i')?.focus();
}
function showHubPalette(c,anchor){
  closeMenu();
  const menu=el('div',{class:'pop context-pop hub-color-pop',role:'menu','aria-label':`Change ${c} color`},
    el('div',{class:'pop-h'},'Hub color'),
    ...HUB_COLOR_PALETTE.map(([name,color])=>el('button',{
      class:'pop-i hub-swatch'+(catColor(c)===color?' on':''),
      role:'menuitemradio','aria-checked':String(catColor(c)===color),
      'aria-label':name+' hub color',title:name,
      onclick:()=>{closeMenu();setHubColor(c,color)}
    },el('i',{class:'hub-color-dot',style:'--swatch:'+color}),el('span',{class:'context-label'},name),catColor(c)===color?icon('check',14):'')));
  document.body.append(menu);
  const x=anchor?anchor.left:innerWidth/2,y=anchor?anchor.bottom:innerHeight/2;
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
  placeDown(menu,y);
  MENU={el:menu,kind:'context'};
  menu.querySelector('.pop-i')?.focus()
}
function hctl(ic,opts,st,title){
  const dflt=st==='hgrp'?'act':'old',cur=S[st];
  return el('button',{class:'hctl'+(cur!==dflt?' on':''),title,'aria-label':title,'aria-haspopup':'menu',onclick:e=>{
      const b=e.currentTarget;if(MENU&&MENU.kind===st){closeMenu();return}
      closeMenu();
      const m=el('div',{class:'pop',role:'menu'},el('div',{class:'pop-h'},title),
        ...Object.entries(opts).map(([k,[l]])=>el('button',{class:'pop-i'+(k===cur?' on':''),role:'menuitemradio','aria-checked':k===cur,onclick:()=>{closeMenu();S[st]=k;localStorage.setItem('sh_'+st,k);renderSide()}},el('span',{},l),k===cur?icon('check',15):'')));
      document.body.append(m);const r=b.getBoundingClientRect();
      m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';placeDown(m,r.bottom+6);MENU={el:m,kind:st}},},
    icon(ic,15),el('span',{class:'hv'},opts[cur]?opts[cur][1]:''),icon('down',12))}
document.addEventListener('mousedown',e=>{if(MENU&&!MENU.el.contains(e.target)&&!e.target.closest('.hctl'))closeMenu()});
addEventListener('keydown',e=>{
  if(!MENU)return;
  if(e.key==='Escape'){closeMenu();return}
  if(MENU.kind!=='context'||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const options=[...MENU.el.querySelectorAll('.pop-i')],index=options.indexOf(document.activeElement);
  e.preventDefault();
  if(e.key==='Home')options[0]?.focus();
  else if(e.key==='End')options[options.length-1]?.focus();
  else options[(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();
});
addEventListener('blur',closeMenu);
function newHub(){   // instant: create it, switch to it, rename later (pencil / double-click)
  ML.inp.value='';   // a leftover home-screen search would hide the new hub
  let k=S.cats.length+1;while(S.cats.includes('Hub '+k))k++;
  const n='Hub '+k;hubStamp(n);mutate('addcat',{name:n},()=>{S.cats.push(n)});openHub(n);setTimeout(()=>$('#txt').focus(),50)}
/* replaceWith() throws when a blur handler moved the node first (focused inputs fire blur while being removed); swap defensively instead */
function safeSwap(oldN,newN){
  const p=oldN&&oldN.parentNode;if(!p||!newN)return false;
  try{p.replaceChild(newN,oldN);return true}
  catch(e){try{if(oldN.parentNode)oldN.parentNode.removeChild(oldN);if(!newN.parentNode&&p.isConnected)p.appendChild(newN)}catch(_){}return false}}
window.safeSwap=safeSwap;
function startRename(c){
  if(isSys(c)){toast(c+' is a GTD system hub and can’t be renamed');return}
  S.renaming=null;renderSide();
  const row=[...document.querySelectorAll('#side .cat[data-hub]')].find(r=>r.dataset.hub===c);if(!row)return;
  const inp=el('input',{class:'cat-in',value:c,spellcheck:'false','aria-label':'Hub name'});
  const hn=row.querySelector('.hn');if(!hn||!safeSwap(hn,inp)){S.renaming=null;return}S.renaming=c;inp.focus();inp.select();
  let done=false;
  const end=ok=>{if(done)return;done=true;S.renaming=null;const n=inp.value.trim();renderSide();if(ok&&n&&n!==c)commitRename(c,n)};
  inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape'){e.preventDefault();end(false)}};
  inp.onblur=()=>end(true);inp.onclick=e=>e.stopPropagation();inp.ondblclick=e=>e.stopPropagation()}
function commitRename(c,n){
  if(S.cats.includes(n)){toast('A hub with that name already exists');return}
  const color=HUB_CUSTOM_COLORS[c];
  mutate('renamecat',{from:c,to:n},()=>{S.cats=S.cats.map(x=>x===c?n:x);S.items.forEach(i=>{if(i.cat===c)i.cat=n});if(S.cat===c)S.cat=n;localStorage.setItem('sh_hub',S.cat)})
    .then(ok=>{if(ok){if(HTS[c]){HTS[n]=HTS[c];delete HTS[c];saveHTS()}moveHubColor(c,n);if(ARCH.delete(c)){ARCH.add(n);saveArch()}render()}})
}
async function delHub(c){   // empty hubs vanish at once; a hub with items asks first
  if(isSys(c)){toast(c+' is a GTD system hub and can’t be deleted');return}
  const n=hubItems(c).length;
  if(n&&!await ask({title:`Delete “${c}”?`,msg:`This hub and its ${n} active item${n===1?'':'s'} will be removed. Items already in Trash will stay there and restore to Misplaced.`,ok:'Delete',input:false,danger:true}))return;
  const i=S.cats.indexOf(c),next=S.cats[i+1]||S.cats[i-1]||'';
  mutate('delcat',{name:c,purge:true},()=>{S.items=S.items.filter(x=>x.cat!==c);S.cats=S.cats.filter(x=>x!==c);if(S.cat===c)openHub(next)})}
/* WhatsApp-style multi-select of hubs: right-click > Select, tick more, Delete from the bar. */
let HSEL=null;
function hubSelStart(c){HSEL=new Set(c&&!isSys(c)?[c]:[]);if(!HSEL.size)HSEL=null;renderSide()}
function hubSelEnd(){HSEL=null;renderSide()}
function hubSelToggle(c){if(!HSEL||isSys(c))return;HSEL.has(c)?HSEL.delete(c):HSEL.add(c);if(!HSEL.size)HSEL=null;renderSide()}
async function hubSelDelete(){
  if(!HSEL||!HSEL.size)return;
  const names=[...HSEL].filter(c=>!isSys(c));if(!names.length)return;
  const n=names.reduce((a,c)=>a+hubItems(c).length,0);
  if(!await ask({title:`Delete ${names.length} hub${names.length===1?'':'s'}?`,msg:n?`These hubs and their ${n} active item${n===1?'':'s'} will be removed. Items already in Trash will stay there and restore to Misplaced.`:'These hubs are empty and will be removed.',ok:'Delete',input:false,danger:true}))return;
  HSEL=null;
  for(const c of names){
    const i=S.cats.indexOf(c),next=S.cats.find(x=>x!==c&&!names.includes(x))||S.cats[i+1]||S.cats[i-1]||'';
    await mutate('delcat',{name:c,purge:true},()=>{S.items=S.items.filter(x=>x.cat!==c);S.cats=S.cats.filter(x=>x!==c);if(S.cat===c)openHub(next)})}
  renderSide();toast(`Deleted ${names.length} hub${names.length===1?'':'s'}`,true)}
function hubSelBar(){
  const n=HSEL.size,all=S.cats.filter(c=>!isSys(c)).every(c=>HSEL.has(c));
  return el('div',{class:'hsel-bar'},
    el('button',{class:'hsel-x',type:'button',title:'Cancel selection','aria-label':'Cancel selection',onclick:hubSelEnd},icon('x',16)),
    el('b',{},`${n} selected`),el('span',{class:'sp'}),
    el('button',{class:'hsel-all',type:'button',onclick:()=>{all?HSEL.clear():S.cats.forEach(c=>{if(!isSys(c))HSEL.add(c)});if(!HSEL.size)HSEL=null;renderSide()}},all?'Clear':'Select all'),
    el('button',{class:'hsel-all',type:'button',title:'Archive selected hubs',onclick:()=>setArchived([...HSEL],![...HSEL].every(c=>ARCH.has(c)))},icon('archive',15),[...HSEL].every(c=>ARCH.has(c))?'Unarchive':'Archive'),el('button',{class:'hsel-del',type:'button',title:'Delete selected hubs',onclick:hubSelDelete},icon('trash',15),'Delete'))}
addEventListener('keydown',e=>{if(e.key==='Escape'&&HSEL&&!document.querySelector('dialog[open]'))hubSelEnd()});
const hubMenuItems=c=>isSys(c)?[{label:'Open hub',icon:'hub',run:()=>openHub(c)},{label:'Change color',icon:'palette',run:r=>showHubPalette(c,r)}]:[
  {label:'Select',icon:'check',run:()=>hubSelStart(c)},{label:ARCH.has(c)?'Unarchive':'Archive',icon:'archive',run:()=>setArchived([c],!ARCH.has(c))},{label:'Open hub',icon:'hub',run:()=>openHub(c)},
  {label:'Rename',icon:'edit',run:()=>startRename(c)},
  {label:'Change color',icon:'palette',run:r=>showHubPalette(c,r)},
  '-',{label:'Delete hub',icon:'trash',danger:true,run:()=>delHub(c)}];
function hubBtn(c){
  const on=S.view==='hub'&&S.cat===c;
  /* chat-list row (phones): last item as the message preview + its time */
  const last=hubItems(c).reduce((x,y)=>!x||(y.ts||0)>(x.ts||0)?y:x,null),
    pv=!last?'No items yet':last.type==='image'?'\u{1F4F7} Photo':last.type==='file'?'\u{1F4C4} '+(last.name||'File'):(String(last.comment||last.text||'').replace(/\s+/g,' ').trim().slice(0,90)||'Snippet'),
    lt=last&&last.ts?new Date(last.ts):null,
    tm=lt?(lt.toDateString()===new Date().toDateString()?lt.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):lt.toLocaleDateString([],{month:'short',day:'numeric'})):'';
  return el('div',{class:'cat'+(isSys(c)?' sys-hub':'')+(on?' on':'')+(HSEL&&HSEL.has(c)?' hsel':'')+(hubItems(c).length?'':' is-empty'),'data-hub':c,style:'--cc:'+catColor(c),tabindex:0,'aria-haspopup':'menu',title:S.sideCollapsed?c:isSys(c)?c+' · pinned GTD hub':'Double-click to rename',onclick:()=>HSEL?hubSelToggle(c):openHub(c),ondblclick:()=>{if(!HSEL)startRename(c)},onkeydown:e=>e.key==='Enter'&&(HSEL?hubSelToggle(c):openHub(c)),oncontextmenu:e=>showContextMenu(e,c,hubMenuItems(c))},
    el('i',{class:'dot'}),el('span',{class:'av','aria-hidden':'true'},HSEL&&HSEL.has(c)?icon('check',20):(c.trim()[0]||'?').toUpperCase()),el('span',{class:'hn'},c),el('span',{class:'hpv'},pv),el('span',{class:'htm'},tm),isSys(c)?el('span',{class:'hcnt'},hubItems(c).length?el('small',{},hubItems(c).length):'',el('span',{class:'hpin',title:'Pinned','aria-label':'Pinned'},icon('pin',15))):(hubItems(c).length?el('small',{},hubItems(c).length):el('small',{class:'empty-tag'},'Empty')),
    isSys(c)?'':el('button',{class:'cx',title:'Delete hub','aria-label':'Delete hub',onclick:e=>{e.stopPropagation();delHub(c)}},icon('x',13)))}

/* Pin / unpin always acts on the LIVE item. Cards are cached by content, so a card's closure can hold an old copy of the item
   (replaced by the server's reply); flipping that stale copy was why Unpin did nothing. */
function liveItem(id){return S.items.find(x=>x.id===id)}
function togglePin(id,force){
  const it=liveItem(id);if(!it)return;const v=typeof force==='boolean'?force:!it.pinned;
  return mutate('update',{id,patch:{pinned:v}},()=>{const x=liveItem(id);if(x)x.pinned=v})}
const BUCKETS=['Pinned','Today','Yesterday','This week','This month','Earlier'];
function bucket(it){
  const sod=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime(),d=Math.round((sod(new Date())-sod(new Date(it.ts)))/864e5);
  return d<=0?'Today':d===1?'Yesterday':d<7?'This week':d<31?'This month':'Earlier'}
function isLinkOnly(text){
  const links=String(text||'').trim().split(/\s+/).filter(Boolean);
  if(!links.length)return false;
  return links.every(value=>{
    const raw=value.replace(/^[<([{]+|[>}),.;!?]+$/g,'');
    if(!raw)return false;
    if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw))return true;
    const explicit=/^(?:https?|ftp):\/\//i.test(raw),special=/^(?:mailto|tel):/i.test(raw);
    if(!explicit&&!special&&!/^(?:www\.)?(?:localhost|(?:[\da-z-]+\.)+[a-z]{2,}|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?(?:[/?#]|$)/i.test(raw))return false;
    try{
      const url=new URL(explicit||special?raw:'https://'+raw);
      return ['http:','https:','ftp:','mailto:','tel:'].includes(url.protocol)&&
        (explicit||url.hostname.includes('.')||url.hostname==='localhost'||/^(?:mailto:|tel):/i.test(raw));
    }catch(e){return false}
  })}
const richLinkCache=new WeakMap();
function isLinkItem(it){
  if((it.type==='text'||it.type==='rich')&&isLinkOnly(it.text||''))return true;
  if(it.type!=='rich'||!it.html)return false;
  const cached=richLinkCache.get(it);
  if(cached&&cached.html===it.html)return cached.value;
  const doc=new DOMParser().parseFromString(cleanHtml(it.html),'text/html');
  const anchors=[...doc.querySelectorAll('a[href]')],walker=doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT);
  let node,outside=false;
  while((node=walker.nextNode()))if(node.nodeValue.trim()&&!node.parentElement.closest('a')){outside=true;break}
  const value=anchors.length>0&&!outside;
  richLinkCache.set(it,{html:it.html,value});
  return value
}
const label=i=>(i.name||i.text||'').trim().split('\n')[0].toLowerCase();
function sorter(){
  const base=S.srt==='old'?(a,b)=>a.ts-b.ts:S.srt==='az'?(a,b)=>label(a).localeCompare(label(b),undefined,{numeric:true}):S.srt==='za'?(a,b)=>label(b).localeCompare(label(a),undefined,{numeric:true}):(a,b)=>b.ts-a.ts;
  return base}
const groupOf=it=>S.grp==='none'?'Items':S.grp==='type'?(it.type==='folder'?'Files':isLinkItem(it)?'Links':it.type==='file'?'Files':it.type==='image'?'Images':'Text'):bucket(it);
function parseHubSearch(query){
  const terms=[],filters={},tokens=/([a-z]+):"([^"]+)"|([a-z]+):(\S+)|"([^"]+)"|(\S+)/gi;
  const supported=new Set(['hub','type','lang','label','is','date','size']);
  let match;
  while((match=tokens.exec(query))){
    const key=(match[1]||match[3]||'').toLowerCase(),value=match[2]||match[4];
    if(key&&supported.has(key)&&value){(filters[key]||(filters[key]=[])).push(value.toLowerCase());continue}
    terms.push((match[5]||match[6]||(key?`${key}:${value||''}`:'')).toLowerCase())
  }
  return{terms,filters}}
function itemTypeSearch(it){
  if(isLinkItem(it))return'link';
  if(it.type==='image'||it.type==='file')return it.type;
  if(it.type==='rich')return'rich';
  return isSnippet(it.text||'')?'snippet':'text'}
function matchesHubSearch(it,query){
  const raw=[it.text,it.name,it.comment,it.title,it.cat,it.mime].filter(Boolean).join('\n'),fields=raw.toLowerCase();
  if(window.FINDF&&FINDF.active()){if(!FINDF.test(raw))return false}
  else if(!query.terms.every(term=>fields.includes(term)))return false;
  return Object.entries(query.filters).every(([key,values])=>values.every(value=>{
    if(key==='hub')return String(it.cat||'').toLowerCase().includes(value);
    if(key==='label')return String(it.comment||'').toLowerCase().includes(value);
    if(key==='type'){
      const type=itemTypeSearch(it),aliases={code:'snippet',snippets:'snippet',texts:'text',links:'link',images:'image',files:'file',richtext:'rich'};
      return(type===aliases[value]||type===value)
    }
    if(key==='lang'){
      const mode=it.lang&&it.lang!=='auto'?it.lang:sourceLanguage(it.text||'',it.name||'',it.mime||'');
      const ext=LANGUAGE_EXT[mode]||mode,label=languageLabel(mode).toLowerCase();
      const aliases={javascript:'js',typescript:'js',ts:'js',py:'python',bash:'shell',sh:'shell',html:'markup',xml:'markup',yaml:'config',yml:'config'};
      return mode===value||ext===value||label.includes(value)||(aliases[value]||'')===mode
    }
    if(key==='date'){const m=/^(\d+)([dhw]?)$/.exec(value),days=value==='today'?1:m?(+m[1])*(m[2]==='h'?1/24:m[2]==='w'?7:1):0;return days>0&&Date.now()-(it.ts||0)<=days*864e5}
    if(key==='size'){const m=/^([<>])?(\d+(?:\.\d+)?)(kb|mb|gb)?$/.exec(value);if(!m)return true;const n=+m[2]*({kb:1e3,mb:1e6,gb:1e9}[m[3]]||1),sz=it.size||0;return m[1]==='<'?sz<n:sz>=n}
    if(key==='is'&&(value==='image'||value==='file'))return it.type===value;
    return value==='pinned'&&!!it.pinned
  })) }
function renderNoHubs(){
  const b=$('#bulkbar');if(b){b.hidden=true;b.replaceChildren()}
  const pb=$('#pinbar');if(pb)pb.hidden=true;
  $('#chips').replaceChildren();S.vis=[];
  $('#grid').replaceChildren(el('div',{class:'empty'},el('div',{class:'big'},icon('hub',26)),el('b',{},'No hubs yet'),el('p',{},'Create a hub to start saving snippets, text, images and files.'),
    el('button',{class:'pri',type:'button',style:'margin-top:12px',onclick:newHub},icon('plus',14),' New hub')))}
function renderHub(){
  const q=S.q.trim(),query=parseHubSearch(q),tm=(i,t)=>t==='all'||(t==='text'&&(i.type==='text'||i.type==='rich')&&!isLinkItem(i)&&!(i.type==='text'&&isSnippet(i.text||'')))||(t==='snippet'&&i.type==='text'&&!isLinkItem(i)&&isSnippet(i.text||''))||(t==='link'&&isLinkItem(i))||(t==='audio'&&window.isAudioItem&&isAudioItem(i))||(t!=='text'&&t!=='link'&&t!=='audio'&&t!=='snippet'&&i.type===t),scope=(query.filters.hub||S.allHubs)?HI():HI().filter(i=>i.cat===S.cat),base=scope.filter(i=>matchesHubSearch(i,query));
  const cnt=t=>base.filter(i=>tm(i,t)).length;
  $('#chips').replaceChildren(...[['all','All','hub'],['text','Text','text'],['snippet','Snippets','code'],['link','Links','link'],['image','Images','image'],['audio','Audio','mic'],['file','Files','file']].map(([k,l,ic])=>el('button',{class:'ct-'+k+(S.type===k?' on':''),onclick:()=>{S.type=k;S.selected.clear();render()}},icon(ic,14),l,el('small',{},cnt(k)))));
  /* sender filter: one chip per device that sent items in this scope */
  const sndr=$('#senders');
  if(sndr){const names=[...new Set(base.map(i=>i.dev||''))].sort((a,b)=>a.localeCompare(b));
    if(S.dev&&!names.includes(S.dev==='\u0000'?'':S.dev))S.dev='';
    const sc=d=>base.filter(i=>(i.dev||'')===d).length;
    sndr.replaceChildren(...(names.length>1||names.some(Boolean)?[el('button',{class:'snd'+(!S.dev?' on':''),type:'button',onclick:()=>{S.dev='';S.selected.clear();render()}},'Everyone',el('small',{},base.length)),...names.map(d=>el('button',{class:'snd'+(S.dev===d&&d?' on':''),type:'button',title:d||'Saved before device names existed',onclick:()=>{S.dev=d||'\u0000';S.selected.clear();render()}},d||'Older',el('small',{},sc(d))))]:[]));
    sndr.querySelectorAll('.snd').forEach((b,i)=>{if(i>0&&S.dev==='\u0000'&&names[i-1]==='')b.classList.add('on')});
    if(!sndr.children.length)sndr.replaceChildren(el('p',{class:'snd-none'},'No sender info yet. New snippets are tagged with the device name once Code.gs is redeployed and a name is set in Settings.'))}
  let list=base.filter(i=>tm(i,S.type)&&(!S.dev||(S.dev==='\u0000'?!i.dev:i.dev===S.dev))).sort(sorter());
  if(window.HF)list=HF.arrange(list,q);   // items of one folder collapse into a folder card; an open folder shows only its items
  const selList=list.flatMap(i=>i.type!=='folder'?[i]:i.ids.map(id=>S.items.find(x=>x.id===id)).filter(x=>x&&!x.pending));
  $('#select-visible').onclick=()=>{if(selList.length&&selList.every(it=>S.selected.has(it.id)))selList.forEach(it=>S.selected.delete(it.id));else selList.forEach(it=>S.selected.add(it.id));keepScroll(render)};
  $('#select-visible').hidden=!selList.length;
  $('#select-visible').textContent=selList.length&&selList.every(it=>S.selected.has(it.id))?'Clear selection':'Select visible';
  $('#trash-fold-all').onclick=()=>tFoldAll(true);$('#trash-unfold-all').onclick=()=>tFoldAll(false);
  S.vis=selList.map(i=>i.id);
  paintBulkBar(selList.filter(it=>S.selected.has(it.id)));
  const els=[],seen=new Set(),catSig=S.cat,groups={};
  for(const it of list){
    const sig=JSON.stringify(it)+catSig+S.selected.has(it.id)+isFolded(it.id)+(it.type==='folder'?it.ids.filter(id=>S.selected.has(id)).length:'');let c=CE.get(it.id);
    if(!c||c.sig!==sig){c={sig,el:card(it)};CE.set(it.id,c)}
    seen.add(it.id);const g=groupOf(it);(groups[g]||(groups[g]=[])).push(c.el)}
  for(const k of [...CE.keys()])if(!seen.has(k))CE.delete(k);
  const order=S.grp==='none'?['Items']:S.grp==='type'?['Links','Text','Images','Files']:S.srt==='old'?BUCKETS.slice(1).reverse():BUCKETS.slice(1);
  /* Chat layout: oldest at the top, newest right above the composer. Pinned items stay in place (WhatsApp style) and show in the pin banner. */
  const chatOrder=order.slice().reverse();
  const secs=chatOrder.filter(b=>groups[b]).map(b=>el('section',{class:'sec'},S.grp==='none'?'':el('h3',{},b,el('small',{},groups[b].length)),el('div',{class:'grid'},groups[b].slice().reverse())));
  const feed=$('#grid'),hubKey=S.cat+'|'+S.type+'|'+S.dev+'|'+S.q+'|'+S.allHubs,atBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<120,stick=!holdStick&&(atBottom||chatStick||feed.dataset.hub!==hubKey);
  feed.dataset.hub=hubKey;chatStick=false;
  $('#grid').replaceChildren(...(secs.length?secs:[el('div',{class:'empty'},
    el('div',{class:'big'},icon(SET.connected?'hub':'gear',26)),
    SET.connected?(q||S.type!=='all'?[el('b',{},'No matches'),el('p',{},'Try a different search or filter.')]:[el('b',{},'Nothing here yet'),el('p',{},'Press Ctrl+V anywhere to save your clipboard, drop files onto the window, or type in the box below.')])
      :[el('b',{},'Connect your Google Drive'),el('p',{},'Open Settings and paste your Apps Script web app URL and passcode.'),el('button',{class:'pri',onclick:()=>openCfg()},'Open Settings')]  )]));
  paintPinBar(base);if(window.HF)HF.paintBar();
  if(stick)toBottom(feed)}
var chatStick=true,holdStick=false;
/* re-render without moving the feed: selecting / unselecting must never scroll the chat */
function keepScroll(fn){
  const f=document.getElementById('grid'),t=f.scrollTop,was=holdStick;
  holdStick=true;try{fn()}finally{holdStick=was}
  const fix=()=>{if(Math.abs(f.scrollTop-t)>1)f.scrollTop=t};fix();requestAnimationFrame(()=>{fix();requestAnimationFrame(fix)})}
/* WhatsApp-style pinned banner: one pinned item at a time under the header. Click = jump to it and step to the next pin; X = unpin. */
let PINIX=0;
function pinPreview(it){return it.type==='image'?'\u{1F4F7} '+(it.comment||'Photo'):it.type==='file'?'\u{1F4C4} '+(it.comment||it.name||'File'):(String(it.comment||it.text||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,140)||'Snippet')}
function jumpTo(id){
  const c=CE.get(id);if(!c||!c.el.isConnected)return;
  c.el.scrollIntoView({block:'center',behavior:'smooth'});
  c.el.classList.remove('flash');void c.el.offsetWidth;c.el.classList.add('flash');setTimeout(()=>c.el.classList.remove('flash'),1600)}
function paintPinBar(scope){
  let bar=document.getElementById('pinbar');
  if(!bar){bar=el('div',{id:'pinbar',class:'pinbar',hidden:true});const g=$('#grid');g.parentNode.insertBefore(bar,g)}
  const pins=scope.filter(i=>i.pinned&&!i.pending).sort((a,b)=>(b.ts||0)-(a.ts||0));
  if(!pins.length){bar.hidden=true;bar.replaceChildren();PINIX=0;return}
  if(PINIX>=pins.length)PINIX=0;
  const it=pins[PINIX],n=pins.length;
  bar.hidden=false;
  bar.replaceChildren(
    el('div',{class:'pin-ticks','aria-hidden':'true'},...pins.map((_,i)=>el('i',{class:i===PINIX?'on':''}))),
    el('button',{class:'pin-main',type:'button',title:'Go to pinned item'+(n>1?' (click again for the next one)':''),onclick:()=>{jumpTo(it.id);if(n>1){PINIX=(PINIX+1)%n;paintPinBar(scope)}}},
      icon('pin',16),
      el('span',{class:'pin-txt'},el('b',{},n>1?`Pinned ${PINIX+1} of ${n}`:'Pinned'),el('span',{},pinPreview(it)))),
    el('button',{class:'pin-x',type:'button',title:'Unpin','aria-label':'Unpin',onclick:()=>togglePin(it.id,false)},icon('x',16)))}
function toBottom(f){const go=()=>{f.scrollTop=f.scrollHeight};go();requestAnimationFrame(()=>{go();setTimeout(go,120)});f.querySelectorAll('img').forEach(im=>{if(!im.complete)im.addEventListener('load',()=>{if(f.scrollHeight-f.scrollTop-f.clientHeight<400)go()},{once:true})})}

function paintBulkBar(selected){
  const bar=$('#bulkbar');
  if(!selected.length){bar.hidden=true;bar.replaceChildren();return}
  const ids=selected.map(it=>it.id),allPinned=selected.every(it=>it.pinned);
  const attachments=[...new Map(selected.filter(it=>(it.type==='file'||it.type==='image')&&it.fid).map(it=>[it.fid,it])).values()];
  const doMove=cat=>mutate('bulkupdate',{ids,patch:{cat}},()=>{selected.forEach(it=>{it.cat=cat});S.selected.clear()}).then(ok=>ok&&toast(`Moved ${ids.length} item${ids.length===1?'':'s'} to ${cat}`,true));
  const here=new Set(selected.map(it=>it.cat));
  const move=el('button',{class:'bb-move',type:'button','aria-haspopup':'menu',title:'Move selected items to another hub',onclick:e=>{
    showContextMenu(e,'Move to hub',[{heading:'Choose a hub'},...S.cats.map(c=>({label:c,color:catColor(c),active:here.size===1&&here.has(c),meta:hubItems(c).length||'',run:()=>{if(!(here.size===1&&here.has(c)))doMove(c)}}))])}},
    el('span',{class:'bb-ic'},icon('hub',15)),el('span',{class:'bb-lbl'},'Move to hub…'),icon('chev',14));
  bar.hidden=false;
  const act=(cls,ic,label,fn,title)=>el('button',{class:'bb-act'+(cls?' '+cls:''),type:'button',title:title||label,onclick:fn},icon(ic,15),el('span',{},label));
  bar.replaceChildren(
    el('div',{class:'bulkbar-summary'},
      el('span',{class:'bulkbar-count'},el('b',{},String(ids.length)),el('span',{},'selected')),
      (()=>{const vis=S.vis||[],all=vis.length>0&&vis.every(id=>S.selected.has(id));
        return vis.length>ids.length||all?el('button',{class:'bulkbar-all'+(all?' on':''),type:'button',title:all?'Deselect every visible item':`Select all ${vis.length} visible items`,onclick:()=>{if(all)vis.forEach(id=>S.selected.delete(id));else vis.forEach(id=>S.selected.add(id));keepScroll(render)}},icon('check',13),all?'Deselect all':`Select all ${vis.length}`):''})(),
      el('button',{class:'bulkbar-clear',type:'button',onclick:()=>{S.selected.clear();keepScroll(render)}},icon('x',13),'Clear')),
    el('div',{class:'bulkbar-move'},move),
    el('div',{class:'bulkbar-actions'},
      el('div',{class:'bb-grp','aria-label':'Copy and export'},
        act('','copy','Copy',()=>bulkCopy(ids),'Copy text of selected items'),
        act('','dl','Download',()=>bulkDownload(ids),ids.length>1?`Download ${ids.length} items as one ZIP`:'Download'),
        attachments.length?act('bulkbar-drive','folder','Drive',()=>openDriveMovePicker(attachments),'Move selected attachments into a Drive folder'):''),
      el('div',{class:'bb-grp','aria-label':'Organize'},
        act('','pin',allPinned?'Unpin':'Pin',()=>mutate('bulkupdate',{ids,patch:{pinned:!allPinned}},()=>{ids.forEach(id=>{const x=liveItem(id);if(x)x.pinned=!allPinned})})),
        act('del','trash','Trash',()=>bulkSoftDel(ids),'Move selected items to Trash')))
  )
}
/* Trash view lives in trash.js */
const ib=(n,t,fn,cls='')=>el('button',{class:'ib '+cls,title:t,'aria-label':t,onclick:fn},icon(n,15));
const kindOf2=it=>it.type==='file'?ext(it.name)+' file':it.type==='image'?'Image':isLinkItem(it)?'Link':it.type==='rich'?'Rich text':isSnippet(it.text||'')?'Snippet':'Text';
function catPill(it){
  const sel=el('select',{'aria-label':'Hub',title:'Move to another hub',onchange:e=>{const v=e.target.value;mutate('update',{id:it.id,patch:{cat:v}},()=>{it.cat=v})}},...S.cats.map(c=>el('option',{value:c,selected:c===it.cat},c)));
  return el('label',{class:'catpill',style:'--cc:'+catColor(it.cat||''),title:'Hub'},el('i',{class:'dot'}),sel)}
function cardContent(it,variant){
  const txt=it.type==='text';
  if(txt)return snippetView(it.text,snippetMode(it),variant||'card');
  if(it.type==='rich')return richNode(it.html,'cardrich');
  if(it.type==='image'){const im=el('img',{alt:it.name});lazyImg(im,()=>loadUrl(it,true).then(u=>im.src=u).catch(()=>{im.alt='Could not load image'}));return im}
  if(window.isAudioItem&&isAudioItem(it)&&(it.local||!it.pending))return voicePlayerNode(it);
  const chip=el('div',{class:'file'},el('div',{class:'ftag'},ext(it.name)),el('div',{},el('b',{},it.name),el('span',{},fmtSize(it.size||0))));
  if(!isZipItem(it)||it.pending&&!it.local)return chip;
  const box=el('div',{class:'zipv-box zipv-inline'},PreviewCard.zip.note('Reading archive…'));   // ZIP: the same file list as the preview, loaded when scrolled into view
  lazyImg(box,()=>previewBodyFor(it,true).then(b=>box.replaceChildren(...b.childNodes)));
  return el('div',{class:'file-zip'},chip,box)}
const FILE_TEXT_LINES=300;   // the preview shows the start of a long file; Expand opens all of it
async function textFilePreview(it){
  try{
    const blob=it.local?await (await fetch(it.local)).blob():await loadBlob(it.fid);
    const lines=(await blob.text()).split(/\r?\n/),text=lines.slice(0,FILE_TEXT_LINES).join('\n');
    const box=el('div',{class:'file-text'},snippetView(text,'auto','card peek-view',snippetHighlight(text,'auto',it.name,it.mime||'')));
    if(lines.length>FILE_TEXT_LINES)box.append(el('p',{class:'preview-note'},`First ${FILE_TEXT_LINES} of ${lines.length} lines.`));
    return box
  }catch(e){return el('p',{class:'preview-note'},'Could not load the text: '+e.message)}
}
/* One-line summary shown on a folded card */
function foldLine(it){
  if(it.type==='file')return it.name+' · '+fmtSize(it.size||0);
  if(it.type==='image')return it.name||'Image';
  const raw=String(it.type==='rich'?(it.text||it.html||'').replace(/<[^>]+>/g,' '):it.text||''),lines=raw.split('\n').filter(l=>l.trim());
  const first=(lines[0]||'').replace(/\s+/g,' ').trim().slice(0,240);
  return first+(lines.length>1?'  ⏎ '+lines.length+' lines':'')}
/* ---- preview: one component (PreviewCard) for icon hover, Expand and Quick Add ---- */
const ytIdOf=u=>{try{const x=new URL(u),h=x.hostname.replace(/^www\.|^m\./,'');if(h==='youtu.be')return x.pathname.slice(1,12);if(h==='youtube.com'||h==='music.youtube.com')return x.searchParams.get('v')||(/^\/(shorts|embed|live)\/([\w-]{11})/.exec(x.pathname)||[])[2]||''}catch(e){}return''};
/* Link preview: enlarged thumbnail + video/page info (title, channel, description) + the URL; falls back to the plain card when there is nothing to show */
function linkPreviewBody(it){
  const url=linkUrlOf(it);if(!url)return null;
  const box=el('div',{class:'lpv'}),yt=ytIdOf(url);
  if(yt&&!hasLinkThumb(it)){const im=el('img',{class:'lpv-yt',alt:'',src:'https://i.ytimg.com/vi/'+yt+'/hqdefault.jpg'});im.onerror=()=>im.remove();box.append(im)}
  const lc=linkCard(it);if(lc)box.append(lc);
  box.append(el('div',{class:'lpv-url'},url));return box}
function previewCardFor(it,imgUrl,body){
  if(!body&&it.type!=='image'&&isLinkItem(it))body=linkPreviewBody(it);
  const c=PreviewCard.card({title:it.comment||kindOf2(it),meta:new Date(it.ts).toLocaleString(),image:it.type==='image'?(imgUrl||''):'',body:it.type==='image'?null:(body||cardContent(it,'card peek-view'))});
  if(body&&body.classList.contains('zipv-box'))c.classList.add('pv-zip');
  return c}
/* ZIP items preview as a WinRAR-style file list. Only the listing is cached; the archive itself is never unpacked. */
const isZipItem=it=>it.type==='file'&&/\.zip$/i.test(it.name||'');
const ZIPLIST=new Map();
function zipEntriesFor(it){
  if(!ZIPLIST.has(it.id))ZIPLIST.set(it.id,(async()=>{
    if(!it.local&&(it.size||0)>BIG_PREVIEW)throw new Error('Too large to list here ('+fmtSize(it.size)+'). Download it to see what is inside.');
    const blob=it.local?await (await fetch(it.local)).blob():await loadBlob(it.fid);
    return PreviewCard.zip.entries(new Uint8Array(await blob.arrayBuffer()))})().catch(e=>{ZIPLIST.delete(it.id);throw e}));
  return ZIPLIST.get(it.id)}
async function previewBodyFor(it,interactive){   // null = the normal card content
  if(isTextFileItem(it))return textFilePreview(it);
  if(!isZipItem(it))return null;
  const box=el('div',{class:'zipv-box'});
  try{const entries=await zipEntriesFor(it);
    const onFile=async path=>{try{const e=entries.find(x=>x.path===path&&!x.dir);if(!e)return;toast('Preparing “'+path.split('/').pop()+'”…',true);
      const blob=it.local?await (await fetch(it.local)).blob():await loadBlob(it.fid);
      const bytes=await PreviewCard.zip.extract(new Uint8Array(await blob.arrayBuffer()),e);
      triggerDownload(new Blob([bytes]),path.split('/').pop());toast('Downloaded “'+path.split('/').pop()+'”',true)}catch(err){toast('Could not download: '+err.message)}};
    const show=dir=>box.replaceChildren(PreviewCard.zip.view({name:it.name,entries,dir,onOpen:interactive?show:null,onFile:interactive?onFile:null}));
    show('')}
  catch(e){box.replaceChildren(PreviewCard.zip.note(e.message||'Could not read this ZIP'))}
  return box}
const PV={node:null,id:null,mode:'',tok:0,timer:0};
function hidePreview(mode){
  clearTimeout(PV.timer);
  if(mode&&PV.mode&&PV.mode!==mode)return;   // a hover leaving never closes a preview opened by click
  PV.tok++;if(PV.node){PV.node.remove();PV.node=null;PV.id=null;PV.mode=''}}
function openPreview(it,mode='click'){
  clearTimeout(PV.timer);
  if(PV.node&&PV.id===it.id){if(mode==='click'){PV.mode='click';PV.node.classList.remove('hover')}return}
  if(mode==='hover'&&PV.mode==='click')return;
  const my=++PV.tok;
  const go=async()=>{
    let url='';if(it.type==='image'){try{url=await loadUrl(it)}catch(e){}}
    const body=await previewBodyFor(it,mode==='click');   // ZIP: folders open on click when expanded
    if(my!==PV.tok)return;
    const o=el('div',{class:'pvx pv-stage'+(mode==='hover'?' hover':''),onclick:e=>{if(!e.target.closest('.peek'))hidePreview()}},previewCardFor(it,url,body));
    await PreviewCard.settle(o);
    if(my!==PV.tok)return;
    if(PV.node)PV.node.remove();
    document.body.append(o);PV.node=o;PV.id=it.id;PV.mode=mode};
  if(mode==='hover')PV.timer=setTimeout(go,140);else go()}
function previewTrigger(node,it){   // hover = the same preview as Expand, closed as soon as the pointer leaves
  node.classList.add('pvt');
  node.addEventListener('mouseenter',()=>{if(peekOn()&&canHover())openPreview(it,'hover')});
  node.addEventListener('mouseleave',()=>hidePreview('hover'))}
document.addEventListener('scroll',()=>hidePreview('hover'),true);
function pendingBadge(it){
  const busy=QSEND.has(it.qid),tip=busy?'Uploading to Drive…':(it.qerr?'Not uploaded yet: '+it.qerr+'\nClick to retry now.':'Saved on this device. Waiting to upload. Click to retry now.');
  return el('button',{class:'pbadge'+(busy?' busy':it.offline?' off':''),type:'button',title:tip,'aria-label':busy?'Uploading':'Pending upload. Retry now',onclick:e=>{e.stopPropagation();retryQueued()}},icon(busy?'sync':'clock',12),busy?'Uploading…':'Pending')}
function waUp(it){
  const j=UP.list().find(x=>x.tmpId===it.id);if(!j)return '';
  const p=Math.max(3,j.pct||it.pct||0),stuck=['failed','paused','waiting','interrupted'].includes(j.status);
  const b=el('button',{class:'wa-up'+(stuck?' stuck':''),type:'button',style:'--p:'+p,title:stuck?'Retry upload':'Cancel upload','aria-label':stuck?'Retry upload':'Cancel upload',
    onclick:e=>{e.stopPropagation();stuck?(j.status==='interrupted'?UP.pick(j.id):j.status==='failed'?UP.retry(j.id):UP.resume(j.id)):UP.cancel(j.id)}},icon(stuck?'sync':'x',16));
  return el('div',{class:'wa-upwrap'},b,el('small',{},stuck?(j.status==='failed'?'Failed':'Paused'):(it.size?fmtSize(Math.round(it.size*p/100))+' / '+fmtSize(it.size):p+'%')))}
function card(it,T){
  if(it&&it.type==='folder'&&window.HF)return HF.card(it);
  let root;   // declared up front: menus and the action bar read it lazily and must never hit the temporal dead zone
  let body,ct;
  const txt=it.type==='text',multi=txt&&isSnippet(it.text);   // logs, tables, code: keep columns, scroll sideways like Notion
  const folded=(T?isTFolded(it.id):isFolded(it.id))&&!it.pending;
  if(!folded)body=cardContent(it);
  // single click copies (after a short wait, so a double click can open the editor instead)
  const box=folded?null:el('div',{class:'body '+it.type,ondblclick:e=>{if(it.pending||e.target.closest('a,textarea,button,input,select,.zipv,.vp'))return;e.stopPropagation();getSelection().removeAllRanges();isTextFileItem(it)?openViewer(it,true):it.type==='file'?download(it):copyItem(it,root)}},body);
  const editable=txt||it.type==='rich';
  const previewable=it.type==='rich'||txt&&!!textDocumentKind(it.text);
  // ZIPs and audio keep their own preview; every other uploaded file opens in the full file viewer
  const openFile=()=>it.pending||isZipItem(it)||window.isAudioItem&&isAudioItem(it)?openPreview(it):openViewer(it);
  const linkItem=isLinkItem(it),kindC=linkItem?'link':(window.isAudioItem&&isAudioItem(it))?'audio':it.type==='image'?'image':it.type==='file'?'file':it.type==='rich'?'text':isSnippet(it.text||'')?'snippet':'text';
  const lc=box&&linkItem&&linkCard(it);if(lc)box.prepend(lc);
  const check=el('input',{type:'checkbox','aria-label':'Select '+(it.comment||it.name||kindOf2(it)),checked:(T?S.trashSelected:S.selected).has(it.id),disabled:!!it.pending,onclick:e=>{
    const id=it.id;if(T){e.target.checked?S.trashSelected.add(id):S.trashSelected.delete(id);keepScroll(render);return}
    if(e.shiftKey&&S.anchor&&S.vis){const a=S.vis.indexOf(S.anchor),b=S.vis.indexOf(id);if(a>-1&&b>-1){const[lo,hi]=a<b?[a,b]:[b,a];S.vis.slice(lo,hi+1).forEach(x=>S.selected.add(x));S.anchor=id;keepScroll(render);return}}
    S.anchor=id;e.target.checked?S.selected.add(id):S.selected.delete(id);keepScroll(render)
  }});
  const toggleFold=()=>{hidePreview();if(T){setTFold(it.id,!folded);keepScroll(render);return}const feed=$('#grid'),old=CE.get(it.id),oldEl=old&&old.el,top=oldEl&&oldEl.isConnected?oldEl.getBoundingClientRect().top:null;setFold(it.id,!folded);holdStick=true;render();holdStick=false;const nw=CE.get(it.id),ne=nw&&nw.el;if(top!==null&&ne&&ne.isConnected){const fix=()=>{feed.scrollTop+=ne.getBoundingClientRect().top-top};fix();requestAnimationFrame(fix)}};
  /* grouped action menu: used by the mobile ⋮ button and by right-click */
  const menuItems=()=>{
    if(T)return trashMenu(it,folded,toggleFold,root);
    const A=[],TONE={Open:'#5a7cf0','Copy & export':'#22a45d',Organize:'#e08a14'},sec=(t,list)=>{list=list.filter(Boolean);if(!list.length)return;if(A.length)A.push('-');A.push({heading:t,tone:TONE[t]},...list.map(i=>({tone:TONE[t],...i})))};
    const isFile=it.type==='file',isImg=it.type==='image',isRich=it.type==='rich',doc=!isFile&&!isImg&&!isRich&&textDocumentKind(it.text);
    const view=isFile?{label:'Preview',icon:'expand',run:()=>openFile()}:isImg?{label:'Preview',icon:'expand',run:()=>openPreview(it)}:(isRich||doc)?{label:'Preview',icon:'expand',run:()=>openViewer(it,false)}:{label:'Expand',icon:'expand',run:()=>openPreview(it)};
    const edit=isFile&&isTextFileItem(it)?{label:'Edit',icon:'edit',run:()=>openViewer(it,true)}:(isFile||isImg)?null:{label:isRich?'Edit HTML':doc?'Edit source':'Edit',icon:'edit',run:()=>openViewer(it,true)};
    sec('Open',[view,edit]);
    sec('Folder',[it.fld?{label:'Remove from folder',icon:'x',run:()=>mutate('update',{id:it.id,patch:{fld:'',fldName:''}},()=>{it.fld='';it.fldName=''})}:null]);
    sec('Copy & export',[isFile?null:{label:isImg?'Copy image':'Copy',icon:'copy',run:()=>copyItem(it,root)},(isFile||isImg)?{label:'Download',icon:'dl',run:()=>download(it)}:null,S.selected.has(it.id)&&S.selected.size>1?{label:`Create ZIP from ${S.selected.size} selected`,icon:'dl',run:()=>bulkDownload([...S.selected])}:null]);
    sec('Organize',[
      {label:folded?'Unfold':'Fold',icon:'chev',run:toggleFold},
      {label:it.pinned?'Unpin':'Pin',icon:'pin',run:()=>togglePin(it.id)},
      (it.type==='text'||it.type==='rich')?{label:it.comment?'Edit comment':'Add comment',icon:'edit',run:async()=>{
        const comment=await ask({title:it.comment?'Edit snippet comment':'Add snippet comment',label:'Comment or label',value:it.comment||'',ok:'Save'});
        if(comment!==null)mutate('update',{id:it.id,patch:{comment}},()=>{it.comment=comment})}}:null,
      (isFile||isImg)?{label:'Move to Drive folder…',icon:'folder',run:()=>openDriveMovePicker(it)}:null,
      ...(window.gtdMenu?gtdMenu(it):[])]);
    A.push('-',{label:'Delete',icon:'trash',danger:true,run:()=>softDel(it)});
    return A};
  const kebab=it.pending?'':el('button',{class:'kebab',type:'button',title:'More actions','aria-label':'More actions','aria-haspopup':'menu',onclick:e=>{e.stopPropagation();const b=e.currentTarget,r=b.getBoundingClientRect();
    showContextMenu({target:b,currentTarget:b,clientX:r.right,clientY:r.bottom+4,preventDefault(){},stopPropagation(){}},it.name||kindOf2(it),menuItems())}},icon('more',18));
  const head=el('div',{class:'chead',onclick:e=>{if(folded&&!e.target.closest('button,a,label,input,select'))toggleFold()}},
    it.pending?'':el('button',{class:'fold-btn',type:'button',title:folded?'Unfold':'Fold','aria-label':folded?'Unfold':'Fold','aria-expanded':String(!folded),onclick:e=>{e.stopPropagation();toggleFold()}},icon('chev',14)),
    el('label',{class:'item-select',title:'Select item',onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},check),
    el('span',{class:'tbadge t-'+kindC},icon(kindC==='link'?'link':kindC==='audio'?'mic':kindC==='snippet'?'code':TI[it.type],14)),
    it.pinned?el('span',{class:'pinmark',title:'Pinned'},icon('pin',12)):'',
    window.gtdCheck?gtdCheck(it):'',
    el('span',{class:'tlabel'},it.comment||kindOf2(it)),
    window.gtdChips?gtdChips(it):'',
    it.dev?el('span',{class:'devchip',title:'Sent from '+it.dev},it.dev):'',
    el('span',{class:'ago'+(it.pending||it.qid?'':' ago-off'),'data-ts':it.ts,title:new Date(it.ts).toLocaleString()},it.qid?pendingBadge(it):it.pending?(it.pct!=null?it.pct+'%':'saving…'):ago(T?(it.deletedAt||it.ts):it.ts)),
    folded&&linkItem&&hasLinkThumb(it)?linkImg(it,'linkthumb-sm'):'',
    folded?el('span',{class:'peekline'},linkItem&&linkMeta(it)&&linkMeta(it).title||foldLine(it)):el('span',{class:'sp'}),
    it.pending||it.qid?'':el('time',{class:'stamp',datetime:new Date(it.ts).toISOString(),title:new Date(it.ts).toLocaleString()},sentTime(T?(it.deletedAt||it.ts):it.ts)),
    T?daysChip(it):'',kebab);
  const bar=T?trashBar(it,()=>root):el('div',{class:'bar'},
    it.type!=='file'?ib('copy','Copy',()=>copyItem(it,root),'acc'):'',
    ib('expand','Expand',()=>it.type==='file'?openFile():openPreview(it)),
    isTextFileItem(it)?ib('edit','Edit',()=>openViewer(it,true)):'',
    editable?ib('edit',previewable?'Open':'Edit',()=>openViewer(it,!previewable)):'',
    !editable?ib('dl','Download',()=>download(it)):'',
    it.type==='file'||it.type==='image'?ib('folder','Move to Drive folder',()=>openDriveMovePicker(it)):'',
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('pin',it.pinned?'Unpin':'Pin',()=>togglePin(it.id),it.pinned?'on':''),
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('trash','Move to Trash',()=>softDel(it),'del'));
  root=el('div',{class:'item k-'+kindC+(folded?' folded':'')+(multi||(editable&&(it.text||'').length>140)?' wide':'')+(it.pinned?' pinned':'')+(window.gtdClass?gtdClass(it):'')+(it.pending?' pending':'')+(it.qid?' queued':'')+(T?' trash-item'+(S.trashSelected.has(it.id)?' selected':''):''),'aria-haspopup':'menu','data-id':it.id},head,box||'',it.pending?'':bar,it.pending&&window.UP?waUp(it):'',it.pending&&it.pct!=null?el('div',{class:'ring',style:'--p:'+it.pct,role:'progressbar','aria-label':'Uploading','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(it.pct)},it.pct+'%'):'');
  previewTrigger(root.querySelector('.tbadge'),it);
  const thumb=(isTextFileItem(it)||isZipItem(it))&&root.querySelector('.body .ftag');if(thumb)previewTrigger(thumb,it);   // saving / queued items preview too
  /* hover preview lives on the type icon only; double-click the label to rename it */
  const labelEl=root.querySelector('.tlabel');
  if(labelEl&&!it.pending&&!T){
    labelEl.title='Double-click to rename';
    labelEl.addEventListener('dblclick',e=>{
      e.stopPropagation();e.preventDefault();getSelection().removeAllRanges();hidePreview();
      const shown=it.comment||kindOf2(it);
      const inp=el('input',{class:'tlabel-edit',type:'text',maxlength:'120',value:shown,'aria-label':'Rename label'});
      let done=false;
      const end=save=>{
        if(done)return;done=true;
        const v=inp.value.trim();inp.onblur=null;safeSwap(inp,labelEl);
        if(save&&v!==shown&&!(!it.comment&&v===kindOf2(it))){labelEl.textContent=v||kindOf2(it);mutate('update',{id:it.id,patch:{comment:v}},()=>{it.comment=v})}};
      ['click','dblclick','mousedown','pointerdown'].forEach(t=>inp.addEventListener(t,ev=>ev.stopPropagation()));
      inp.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.key==='Enter'){ev.preventDefault();end(true)}else if(ev.key==='Escape'){ev.preventDefault();end(false)}});
      inp.onblur=()=>end(true);
      if(!safeSwap(labelEl,inp))return;inp.focus();inp.select()})}
  /* Drag by the card header onto a hub in the sidebar to move it (drags every selected item if this one is selected). */
  if(!it.pending&&!T){
    head.addEventListener('mousedown',e=>{if(e.button===0&&!e.target.closest('button,input,label,a,select'))root.draggable=true});
    root.addEventListener('mouseup',()=>{root.draggable=false});
    root.addEventListener('dragstart',e=>{
      if(!root.draggable)return;
      const ids=S.selected.has(it.id)?[...S.selected]:[it.id];
      e.dataTransfer.setData(HUB_DRAG_MIME,JSON.stringify(ids));e.dataTransfer.effectAllowed='move';
      if(S.items.some(x=>x.fld&&ids.includes(x.id)))e.dataTransfer.setData(FOLDER_OUT_MIME,'1');
      const n=ids.length,ghost=el('div',{class:'hub-drag-ghost'},icon(TI[it.type]||'text',14),n>1?`${n} items`:(it.comment||kindOf2(it)));
      document.body.append(ghost);e.dataTransfer.setDragImage(ghost,14,14);setTimeout(()=>ghost.remove(),0);
      hidePreview();root.classList.add('dragging');document.body.classList.add('hub-dnd')});
    root.addEventListener('dragend',()=>{root.draggable=false;root.classList.remove('dragging');document.body.classList.remove('hub-dnd');document.querySelectorAll('#side .cat.drop-target').forEach(x=>x.classList.remove('drop-target'))})}
  root.addEventListener('contextmenu',e=>{if(it.pending)return;showContextMenu(e,it.name||kindOf2(it),menuItems())});
  root.addEventListener('dblclick',e=>{if(it.pending||e.target.closest('a,button,select,label,input,.tlabel,.body,.vp'))return;getSelection().removeAllRanges();openViewer(it,false,!!T)});
  return root}
const SOURCE_LANG={
  json:'json',jsonc:'json',js:'js',mjs:'js',cjs:'js',jsx:'js',ts:'js',tsx:'js',
  html:'markup',htm:'markup',xhtml:'markup',xml:'markup',svg:'markup',vue:'markup',svelte:'markup',
  css:'css',scss:'css',less:'css',py:'python',pyw:'python',java:'c',c:'c',h:'c',hh:'c',hpp:'c',hxx:'c',cc:'c',cpp:'c',cxx:'c',mm:'c',cs:'c',
  go:'c',rs:'c',kt:'c',kts:'c',swift:'c',php:'c',rb:'python',sql:'sql',
  sh:'shell',bash:'shell',zsh:'shell',bat:'shell',cmd:'shell',ps1:'shell',psm1:'shell',psd1:'shell',
  yaml:'config',yml:'config',toml:'config',ini:'config',conf:'config',env:'config',
  md:'markdown',mdown:'markdown',mkd:'markdown',mdx:'markdown',markdown:'markdown',log:'output',out:'output',stdout:'output',graphql:'js',gql:'js',proto:'c',gradle:'c',properties:'config',
  makefile:'shell',dockerfile:'shell',r:'c',lua:'c',dart:'c',pl:'python',pm:'python',groovy:'c',ex:'c',exs:'c',clj:'c',cljs:'c'
};
const SOURCE_EXTS=Object.keys(SOURCE_LANG).join('|')+'|txt|log|csv|tsv|diff|patch|rst|graphql|gql|proto|properties|gradle|makefile|dockerfile|r|lua|dart|pl|pm|groovy|vue|svelte|ex|exs|clj|cljs';
const SHELL_COMMANDS=new Set('alias apt apt-get awk bat bash brew bun cat cd choco chmod chown clear cmake cmd code conda copy cp ctest curl cut deno del dir docker dotnet echo electron env eslint export expo find findstr for ftp gh git go gradle grep head helm help hostname ifconfig ipconfig java jest journalctl jq kill kubectl less ln ls make mkdir mktemp mv mysql nano netstat ng node npm npx nslookup nuget nvm open ping pip pip3 playwright podman poetry powershell prettier ps python python3 pytest react-native rg rollup robocopy rm rmdir rustc scp screen sed set sh sort source ssh sudo systemctl tail tar taskkill tasklist terraform time touch tr tsc uname uniq unset unzip uv vagrant vercel vim vite vitest virtualenv webpack wget where winget write-output wsl yarn zsh'.split(' '));
const COMMON_WORDS=new Set('a an are as been but code each for from here help how is it me more my of open our set source that the their there these this those to us was were when where which who why with you your'.split(' '));
function looksLikeShell(text){
  const source=String(text||'');
  if(/^\s*```(?:bash|shell|sh|zsh|fish|powershell|pwsh|ps1|cmd|bat|batch|console|terminal|shellsession)\s*\r?\n[\s\S]*?\r?\n```\s*$/i.test(source))return true;
  if(/^\s*#!.*\b(?:bash|zsh|ksh|ash|dash|sh)\b/m.test(source))return true;
  const prompt=/^(?:PS\s+[^>\r\n]*>\s+|[A-Z]:\\[^>\r\n]*>\s+|(?:[\w.-]+@[\w.-]+(?::[^#$%]*)?[$#%]|[$%❯➜])\s+|#\s+)/i;
  const explicitPrompt=/^(?:PS\s+[^>\r\n]*>\s+|[A-Z]:\\[^>\r\n]*>\s+|(?:[\w.-]+@[\w.-]+(?::[^#$%]*)?[$#%]|[$%❯➜])\s+)/i;
  const greaterPrompt=/^>\s+/;
  const command=/^(?:Get|Set|New|Remove|Copy|Move|Start|Stop|Restart|Test|Invoke|Write|Read|Select|Where|ForEach|Import|Export|Convert|Format|Out|Clear|Push|Pop|Join|Split|Add|Enable|Disable|Register|Unregister|Uninstall|Install|Update|Find|Show|Open|Close|Measure|Compare|Sort)-[A-Za-z]\w*/i;
  let fenced=false;
  for(const raw of source.split(/\r?\n/)){
    if(/^\s*(?:`{3,}|~{3,})/.test(raw)){fenced=!fenced;continue}
    if(fenced)continue;
    const rawLine=raw.trim(),hadPrompt=explicitPrompt.test(rawLine);
    let line=rawLine.replace(prompt,'').replace(greaterPrompt,'').trim();
    line=line.replace(/^(?:(?:sudo|env|time|command|nohup)\s+)+/i,'').replace(/^(?:[A-Za-z_]\w*=\S+\s+)+/,'');
    const first=(line.match(/^([^\s;&|<>]+)/)||[])[1];
    if(first){
      const base=first.split(/[\\/]/).pop().toLowerCase();
      const args=line.slice(first.length).trim(),ambiguous=SHELL_COMMANDS.has(base)&&COMMON_WORDS.has((args.match(/^([^\s]+)/)||[])[1]?.toLowerCase());
      if(SHELL_COMMANDS.has(base)&&(!ambiguous||hadPrompt)||command.test(base)||hadPrompt)return true}
    if(/^(?:if|elif)\s+\[\[?|\b(?:fi|done|esac)\s*$|^(?:for|while)\s+\w+\s+in\b|^(?:export|unset|source|alias|trap|readonly|local|declare)\s+\w+/i.test(line))return true
  }
  return false
}
function looksLikeOutput(text){
  const lines=String(text||'').split(/\r?\n/);
  const level=/^\s*(?:\[(?:TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL)\]|(?:TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|[A-Za-z]*(?:Error|Exception))\s*:)/i;
  const marker=/^\s*(?:[✓✔✗✖×]\s*|BUILD\s+(?:SUCCESSFUL|FAILED)\b|(?:build|compile|compiled|test(?:s| suites)?)\s+(?:completed|finished|passed|failed|successfully|with warnings|with errors|succeeded)\b|(?:done|built|compiled)\s+in\s+\d+(?:\.\d+)?\s*(?:ms|s|sec|seconds?)\b|successfully\s+(?:built|compiled|installed|started)\b|server\s+(?:started|running|listening)\b|(?:added|removed|changed)\s+\d+\s+(?:packages?|modules?|files?|dependencies?)\b|found\s+\d+\s+(?:errors?|warnings?|vulnerabilities?)\b|(?:tests?|test suites):\s+\d+\s+(?:passed|failed)\b|at\s+[\w.$<>]+\s+\([^)]*:\d+(?::\d+)?\)|File\s+"[^"]+",\s+line\s+\d+|Traceback\b|(?:npm|yarn|pnpm)\s+(?:warn|error|info|ERR!)(?:\b|!)|[\w./-]+\s+\d+(?:\.\d+)?\s*(?:kB|MB|bytes?)\b)/i;
  return lines.some(line=>level.test(line))||lines.filter(line=>marker.test(line)).length>=2
}
function isHtmlFile(name,mime=''){return /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(mime)||/\.(?:html?|xhtml)$/i.test(name||'')}
function isMarkdownFile(name,mime=''){return /^(?:text|application)\/(?:x-)?markdown(?:;|$)/i.test(mime)||/\.(?:md|markdown|mdown|mkd|mdx)$/i.test(name||'')}
const isTextPreview=(name,mime)=>mime.startsWith('text/')||mime==='application/json'||mime.endsWith('+json')||/^application\/(?:javascript|xml|xhtml\+xml|yaml|x-yaml|sql)$/i.test(mime)||/^(?:dockerfile|makefile)$/i.test(name)||new RegExp('\\.(?:'+SOURCE_EXTS+')$','i').test(name);
function stripJsonCommentsAndTrailingCommas(text){
  let result='',quoted=false,escaped=false,lineComment=false,blockComment=false;
  for(let i=0;i<text.length;i++){
    const char=text[i],next=text[i+1];
    if(lineComment){
      if(char==='\n'||char==='\r'){lineComment=false;result+=char}else result+=' ';
      continue
    }
    if(blockComment){
      if(char==='*'&&next==='/'){blockComment=false;result+='  ';i++}
      else result+=char==='\n'||char==='\r'?char:' ';
      continue
    }
    if(quoted){
      result+=char;
      if(escaped)escaped=false;
      else if(char==='\\')escaped=true;
      else if(char==='"')quoted=false;
      continue
    }
    if(char==='"'){quoted=true;result+=char;continue}
    if(char==='/'&&next==='/'){lineComment=true;result+='  ';i++;continue}
    if(char==='/'&&next==='*'){blockComment=true;result+='  ';i++;continue}
    result+=char
  }
  return result.replace(/,\s*([}\]])/g,'$1')
}
function isJsonText(text){
  const source=String(text||'').replace(/^\uFEFF/,'').trim();
  if(!source)return false;
  try{JSON.parse(source);return true}catch{}
  const normalized=stripJsonCommentsAndTrailingCommas(source).trim();
  try{JSON.parse(normalized);return true}catch{}
  return /^\{\s*"(?:\\.|[^"\\])*"\s*:/.test(normalized)||/^\[\s*(?:\{|\[|")/.test(normalized)
}
/* JS / Apps Script style code, also when the paste lost its line breaks (so no line-anchored patterns). */
function looksLikeCode(text){
  const t=String(text||'');if(t.length<20)return false;
  const kw=(t.match(/\b(?:function\s*\w*\s*\(|(?:const|let|var)\s+[\w$]+\s*=|return\s+[\w$'"`({\[!-]|=>\s*[{(\w]|\b(?:if|for|while|catch)\s*\([^)]*\)\s*\{|try\s*\{|new\s+[A-Z]\w*\(|console\.\w+\(|\w+Service\.\w+\(|DriveApp\.|SpreadsheetApp\.|UrlFetchApp\.)/g)||[]).length;
  const punct=(t.match(/[;{}]/g)||[]).length;
  return kw>=2&&punct>=3||kw>=4}
function sourceLanguage(text,name='',mime=''){
  const ext=(name.match(/\.([^.\\/]+)$/)||[])[1]?.toLowerCase()||(/^(?:dockerfile|makefile)$/i.test(name)?name.toLowerCase():'');
  if(ext&&SOURCE_LANG[ext])return SOURCE_LANG[ext];
  if(mime==='application/json'||mime.endsWith('+json'))return'json';
  if(/(?:html|xml|svg)/i.test(mime))return'markup';
  if(/markdown/i.test(mime))return'markdown';
  if(/javascript|typescript/i.test(mime))return'js';
  if(/text\/css/i.test(mime))return'css';
  if(/python/i.test(mime))return'python';
  if(/yaml|toml|ini/i.test(mime))return'config';
  if(/sql/i.test(mime))return'sql';
  if(isJsonText(text))return'json';
  if(looksLikeCode(text))return'js';
  if(looksLikeShell(text))return'shell';
  if(/^\s*<(?:!doctype\s+html|\/?[a-z][\w:-]*(?:\s|\/?>))/i.test(text))return'markup';
  if(/^\s*(?:SELECT|WITH|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/im.test(text))return'sql';
  if(/^\s*(?:def\s+\w+|class\s+\w+|from\s+\S+\s+import\s+|import\s+\w+)/m.test(text))return'python';
  if(/^\s*(?:export\s+|import\s+|const\s+|let\s+|function\s+|(?:async\s+)?class\s+)|=>/m.test(text))return'js';
  if(/^\s*(?:#{1,6}\s|[-*+]\s|\d+\.\s|>\s|\[[^\]]+\]\(|```|~~~|\|.*\|\s*$|(?:-{3,}|\*{3,}|_{3,})\s*$)/m.test(text))return'markdown';
  if(/(?:\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/m.test(text))return'markdown';
  if(looksLikeOutput(text))return'output';
  if(/(?:^|})\s*(?:@[a-z-]+|[#.][\w-]+\s*\{|\w[\w-]*\s*:\s*[^;{}]+;)/im.test(text))return'css';
  if(/^\s*(?:[\w.-]+)\s*:\s+\S+/m.test(text)&&/^\s*(?:-\s+|\w+\s*:)/m.test(text))return'config';
  return'plain'}
function isHtmlSource(text){return/^\s*(?:<!doctype\s+html\b|<html\b|<body\b|<(?:main|article|section|div|p|h[1-6]|ul|ol|table|blockquote)\b)/i.test(String(text||''))}
function isMarkdownText(text){return sourceLanguage(text)==='markdown'||/(?:\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/.test(text)}
function textDocumentKind(text){return isHtmlSource(text)?'html':isMarkdownText(text)?'markdown':''}
function isDocumentFile(name,mime=''){return isHtmlFile(name,mime)||isMarkdownFile(name,mime)}
const markdownRenderer=window.markdownit({
  html:false,linkify:true,typographer:false,
  highlight:(code,language)=>{
    if(/^(?:text|plain|plaintext)$/i.test(language||'')){const node=document.createElement('code');node.textContent=code;return node.innerHTML}
    const alias={bash:'sh',shell:'sh',python:'py',powershell:'ps1',javascript:'js',typescript:'ts'};
    const node=document.createElement('code');node.append(...highlightSource(code,`snippet.${alias[language]||language||''}`));return node.innerHTML
  }
});
function markdownPreviewNode(text){
  const article=el('article',{class:'markdown-preview'});
  article.innerHTML=cleanHtml(markdownRenderer.render(String(text||'')));
  return article
}
const isSnippet=t=>isMulti(t)||sourceLanguage(t)!=='plain';
function sourceSpan(cls,text){return el('span',{class:cls},text)}
function highlightMarkup(text){
  const out=[],token=/<!--[\s\S]*?-->|<![^>]*>|<\/?|\/?>|\b[\w:.-]+(?=\s*=)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|&(?:#\d+|#x[\da-f]+|[\w]+);|[\w:.-]+/gi;
  let last=0,match;
  while((match=token.exec(text))){
    if(match.index>last)out.push(text.slice(last,match.index));
    const value=match[0],before=text.slice(Math.max(0,match.index-2),match.index);
    const cls=value.startsWith('<!--')?'tk-comment':value.startsWith('<!')?'tk-tag':
      value==='<'||value==='</'||value==='>'||value==='/>'?'tk-op':
      /^["']/.test(value)?'tk-s':value[0]==='&'?'tk-entity':
      /(?:<\/?)$/.test(before)?'tk-tag':/^\s*=/.test(text.slice(token.lastIndex))?'tk-attr':'';
    out.push(cls?sourceSpan(cls,value):value);last=token.lastIndex}
  if(last<text.length)out.push(text.slice(last));
  return out}
function highlightMarkdown(text){
  const out=[],token=/^#{1,6}\s.*$|```[\w-]*|~~~[\w-]*|`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\([^)]+\)|^\s*(?:>\s?|[-*+]\s|\d+\.\s)/gm;
  let last=0,match;
  while((match=token.exec(text))){
    if(match.index>last)out.push(text.slice(last,match.index));
    out.push(sourceSpan(/^#{1,6}\s/.test(match[0])?'tk-keyword':'tk-meta',match[0]));last=token.lastIndex}
  if(last<text.length)out.push(text.slice(last));
  return out}
function highlightSource(text,name='',mime=''){
  if(text.length>250000)return linkify(text);
  const lang=sourceLanguage(text,name,mime);
  if(lang==='json')return highlightJson(text);
  if(lang==='markup')return highlightMarkup(text);
  if(lang==='markdown')return highlightMarkdown(text);
  const comments=lang==='python'||lang==='shell'||lang==='config'?'#':
    lang==='sql'?'--':'//';
  const commentPattern=comments==='//'?'\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/':
    comments==='--'?'--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/':'#[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
  const shellTokens=lang==='shell'?['\\$[A-Za-z_][\\w:]*','--?[A-Za-z][\\w-]*','[A-Za-z]+-[A-Za-z][\\w-]*']:[];
  const token=new RegExp([
    'https?:\\/\\/[^\\s<>"]+',commentPattern,'"""[\\s\\S]*?"""',"'''[\\s\\S]*?'''",
    '"(?:\\\\.|[^"\\\\])*"',"'(?:\\\\.|[^'\\\\])*'",'`(?:\\\\.|[^`\\\\])*`',
    '-?\\b(?:0x[\\da-f]+|\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)\\b','@[\\w.-]+',
    ...shellTokens,'\\b[\\w.-]+(?=\\s*[:=])','\\b[A-Za-z_$][\\w$]*\\b',
    '===?','!==?','=>','<=','>=','&&','\\|\\|','\\+\\+','--','[{}()[\\].,;:+*/%=<>!&|^~?-]'
  ].join('|'),'gi');
  const common='break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new return static super switch this throw try typeof var void while with yield async await';
  const words={
    js:common+' of as interface type enum implements package private protected public true false null undefined NaN Infinity',
    python:'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield False True None self',
    c:'abstract as asm auto bool break byte case char class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implements implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while',
    sql:'add all alter as asc begin between by case cast check column commit constraint create cross current_date current_time database declare default delete desc distinct drop else end except exists foreign from full grant group having in index inner insert into is join key left like limit not null offset on or order outer primary procedure references right rollback row select set table then transaction trigger union unique update values view when where',
    shell:'case do done elif else esac fi for function if in select then time until while'
  };
  const keywords=new Set((words[lang]||'').toLowerCase().split(' '));
  const shellCommand=/^(?:Get|Set|New|Remove|Copy|Move|Start|Stop|Restart|Test|Invoke|Write|Read|Select|Where|ForEach|Import|Export|Convert|Format|Out|Clear|Push|Pop|Join|Split|Add|Enable|Disable|Register|Unregister|Uninstall|Install|Update|Find|Show|Open|Close|Measure|Compare|Sort)-[A-Za-z]\w*/i;
  const atCommandStart=index=>{
    const start=text.lastIndexOf('\n',index-1)+1,prefix=text.slice(start,index).split(/(?:\|\||&&|[|;])\s*/).pop();
    return /^(?:\s*(?:(?:PS\s+[^>\r\n]*>\s+|[A-Z]:\\[^>\r\n]*>\s+|(?:[\w.-]+@[\w.-]+(?::[^#$%]*)?[$#%]|[$#%❯➜>])\s+))?(?:(?:sudo|env|time|command|nohup)\s+)*(?:[A-Za-z_]\w*=\S+\s+)*)$/i.test(prefix)
  };
  const isPrompt=index=>{
    const start=text.lastIndexOf('\n',index-1)+1,end=text.indexOf('\n',start);
    return /^PS\s+[^>\r\n]*>\s*/i.test(text.slice(start,end<0?text.length:end))
  };
  const out=[];let last=0,match;
  while((match=token.exec(text))){
    if(match.index>last)out.push(text.slice(last,match.index));
    const value=match[0],lower=value.toLowerCase();
    let cls='';
    if(/^https?:\/\//i.test(value)){out.push(el('a',{href:value,target:'_blank',rel:'noopener'},value));last=token.lastIndex;continue}
    if(value.startsWith('//')||value.startsWith('/*')||
      (lang==='sql'&&value.startsWith('--'))||
      ((lang==='python'||lang==='shell'||lang==='config')&&value.startsWith('#')))cls='tk-comment';
    else if(/^["'`]/.test(value))cls='tk-s';
    else if(/^-?\d/.test(value))cls='tk-n';
    else if(lang==='shell'&&value.startsWith('$'))cls='tk-id';
    else if(lang==='shell'&&/^--?[A-Za-z]/.test(value))cls='tk-attr';
    else if(/^@/.test(value))cls='tk-meta';
    else if(/^(?:true|false|null|none|undefined|nil)$/i.test(value))cls='tk-json-bool';
    else if(lang==='shell'&&atCommandStart(match.index)&&!(lower==='ps'&&isPrompt(match.index))&&(SHELL_COMMANDS.has(lower)||shellCommand.test(value)))cls='tk-meta';
    else if(lang==='config'&&/^\s*[:=]/.test(text.slice(token.lastIndex)))cls='tk-attr';
    else if(lang==='css'&&/^\s*:/.test(text.slice(token.lastIndex)))cls='tk-attr';
    else if(keywords.has(lower))cls='tk-keyword';
    else if(/^(?:[A-Za-z]*Error|[A-Za-z]*Exception|err|warn(?:ing)?|fail(?:ed)?|fatal)$/i.test(value))cls='tk-e';
    else if(/^(?:info|debug|trace)$/i.test(value))cls='tk-d';
    else if((lang==='output'||lang==='shell')&&/^(?:success(?:ful(?:ly)?)?|pass(?:ed)?|done|ok)$/i.test(value))cls='tk-meta';
    else if(/^(?:===?|!==?|=>|<=|>=|&&|\|\||\+\+|--|[{}()[\].,;:+*/%=<>!&|^~?-])$/.test(value))cls='tk-op';
    out.push(cls?sourceSpan(cls,value):value);last=token.lastIndex}
  if(last<text.length)out.push(text.slice(last));
  return out}
function highlight(t){return highlightSource(t)}
const LANGUAGE_CHOICES=[
  ['json','JSON','json'],['js','JavaScript / TypeScript','js'],['markup','HTML / XML','html'],
  ['css','CSS','css'],['python','Python','py'],['c','C-family','c'],['sql','SQL','sql'],
  ['shell','Shell','sh'],['config','YAML / config','yaml'],['markdown','Markdown','md'],['output','Logs / stdout','log']
];
const LANGUAGE_EXT=Object.fromEntries(LANGUAGE_CHOICES.map(([value,,ext])=>[value,ext]));
function languageLabel(value){const choice=LANGUAGE_CHOICES.find(([mode])=>mode===value);return choice?choice[1]:'Plain text'}
function updateLanguageOption(select,text,name='',mime=''){
  if(!select||!select.options.length)return;
  const detected=languageLabel(sourceLanguage(text,name,mime));
  select.options[0].textContent=`Auto-detect (${detected} detected)`;
  select.title=`Auto-detected language: ${detected}`;
  const b=select.parentElement&&select.parentElement.querySelector('.lang-btn>span');if(b)b.textContent=select.options[select.selectedIndex].textContent
}
/* The native <select> popup does not open reliably in the desktop shell, so the language list is our own menu. The select stays (hidden) as the source of truth. */
function langPicker(select){
  const btn=el('button',{class:'lang-btn',type:'button','aria-haspopup':'menu',title:'Choose language for this snippet',onclick:e=>{
    const cur=select.value;
    showContextMenu(e,'Language',[...select.options].map(o=>({label:o.textContent,icon:o.value===cur?'check':'code',active:o.value===cur,run:()=>{select.value=o.value;btn.firstChild.textContent=o.textContent;select.dispatchEvent(new Event('change',{bubbles:true}))}})))}},
    el('span',{},select.options[select.selectedIndex]?select.options[select.selectedIndex].textContent:''),icon('chev',14));
  select.classList.add('lang-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  return[select,btn]}
function languageOptions(mode,text,name='',mime=''){
  const options=[el('option',{value:'auto',selected:mode==='auto'},`Auto-detect (${languageLabel(sourceLanguage(text,name,mime))} detected)`),el('option',{value:'plain',selected:mode==='plain'},'Plain text')];
  for(const[value,label]of LANGUAGE_CHOICES)options.push(el('option',{value,selected:mode===value},label));
  return options
}
function snippetMode(it){return it.lang==='plain'||Object.prototype.hasOwnProperty.call(LANGUAGE_EXT,it.lang)?it.lang:'auto'}
function snippetHighlight(text,mode,name='',mime=''){
  if(mode==='plain')return[text];
  if(mode!=='auto')return highlightSource(text,'snippet.'+LANGUAGE_EXT[mode]);
  return highlightSource(text,name,mime)}
function snippetView(text,mode='auto',variant='',highlighted=snippetHighlight(text,mode)){
  const gutter=el('div',{class:'snippet-gutter','aria-hidden':'true'},
    text.split('\n').map((_,i)=>String(i+1)).join('\n'));
  const code=el('pre',{class:'snippet-code'},...highlighted,...(variant==='viewer'?['\n']:[]));
  code.addEventListener('scroll',()=>{gutter.scrollTop=code.scrollTop});
  return el('div',{class:'snippet-view'+(variant?' '+variant:'')+(variant==='viewer'?' fit':'')},gutter,code)}

/* ---------- auto-sized code pane ----------
   One pane shape is shared by the snippet popup (preview + edit) and the Drive file preview (preview + edit).
   Height follows the line count: 1 line = a small card, more lines = a taller card, up to a cap, then it scrolls.
   A horizontal scrollbar only gets room when a line is actually wider than the pane. */
const PANE_MAX=640;                                    // tallest a code pane gets before it scrolls (px)
const PANE_SCROLLER='.hlta,.snippet-code,.preview-source';
function fitCodePane(box,dialog,maxCap){
  if(!box||!box.isConnected||!box.offsetParent)return;
  const sc=box.querySelector(PANE_SCROLLER),gut=box.querySelector('.hl-gutter,.snippet-gutter,.preview-gutter'),pre=box.querySelector('.hl');
  if(!sc)return;
  const boxCss=getComputedStyle(box),sbs=parseFloat(boxCss.getPropertyValue('--sbsize'))||11;
  const scCss=getComputedStyle(sc),lh=parseFloat(scCss.lineHeight)||22,pad=parseFloat(scCss.paddingTop)+parseFloat(scCss.paddingBottom);
  const border=parseFloat(boxCss.borderTopWidth)+parseFloat(boxCss.borderBottomWidth);
  const lines=sc.tagName==='TEXTAREA'?sc.value.split('\n').length:gut?gut.textContent.split('\n').length:1;
  let cap=maxCap||PANE_MAX;
  if(dialog&&dialog.open&&dialog.firstElementChild&&box.parentElement){
    const body=getComputedStyle(box.parentElement),dmax=parseFloat(getComputedStyle(dialog).maxHeight)||window.innerHeight*.86;
    cap=Math.min(PANE_MAX,dmax-dialog.firstElementChild.offsetHeight-parseFloat(body.paddingTop)-parseFloat(body.paddingBottom)-4)}
  cap=Math.max(cap,lh*3+pad+border);
  const natural=lines*lh+pad+border,inner=box.clientWidth-(gut?gut.offsetWidth:0);
  let vert=natural>cap,horiz=false;
  for(let i=0;i<2;i++){horiz=sc.scrollWidth>inner-(vert?sbs:0)+.5;vert=natural+(horiz?sbs:0)>cap}
  box.style.setProperty('--sb',horiz?sbs+'px':'0px');       // keeps gutter + colour layer the same length as the scroller
  box.style.setProperty('--sbw',vert?sbs+'px':'0px');
  box.style.height=Math.ceil(Math.min(natural+(horiz?sbs:0),cap))+'px';
  if(!vert)sc.scrollTop=0;if(!horiz)sc.scrollLeft=0;
  if(pre){pre.scrollTop=sc.scrollTop;pre.scrollLeft=sc.scrollLeft}
  if(gut)gut.scrollTop=sc.scrollTop}
const paneScroller=root=>root&&root.querySelector(PANE_SCROLLER);
const paneScroll=root=>{const s=paneScroller(root);return s?{top:s.scrollTop,left:s.scrollLeft}:null};
function restorePaneScroll(root,pos){          // same offsets in preview and edit, because both panes use identical metrics
  if(!pos)return;
  const apply=()=>{const s=paneScroller(root);if(s){s.scrollTop=pos.top;s.scrollLeft=pos.left}};
  apply();requestAnimationFrame(apply)}
function placeCaretAtScroll(ta,top){           // caret starts on the first line you were looking at, so typing never jumps the view
  const lh=parseFloat(getComputedStyle(ta).lineHeight)||22,v=ta.value,total=v.split('\n').length;
  let line=Math.min(total-1,Math.max(0,Math.round(top/lh))),off=0;
  while(line-->0){const n=v.indexOf('\n',off);if(n<0)break;off=n+1}
  ta.setSelectionRange(off,off)}
function linkify(t){return t.split(/(https?:\/\/[^\s<>"]+)/g).map((x,i)=>i%2?el('a',{href:x,target:'_blank',rel:'noopener',style:'color:var(--acc)'},x):x)}
function softDel(it){
  const i=S.items.findIndex(item=>item.id===it.id);if(i<0)return;const deleted=S.items[i];S.items.splice(i,1);S.hold++;GONE.add(deleted.id);S.trash=[{...deleted,deletedAt:Date.now(),optimistic:true},...S.trash.filter(x=>x.id!==deleted.id)];render();
  const t=$('#toast');let tm;const done=()=>{t.classList.remove('show');t.style.pointerEvents='';S.hold--};
  clearTimeout(toast.t);
  t.replaceChildren('Moved to Trash',el('button',{onclick:()=>{clearTimeout(tm);done();GONE.delete(deleted.id);S.trash=S.trash.filter(x=>x.id!==deleted.id);if(!S.items.some(item=>item.id===deleted.id))S.items.splice(Math.min(i,S.items.length),0,deleted);render()}},'Undo'));
  t.classList.add('show');t.style.pointerEvents='auto';
  tm=setTimeout(async()=>{
    done();
    const ok=await mutate('del',{id:deleted.id});
    GONE.delete(deleted.id);
    if(!ok){
      S.trash=S.trash.filter(x=>x.id!==deleted.id);
      if(!S.items.some(item=>item.id===deleted.id))S.items.splice(Math.min(i,S.items.length),0,deleted);
    }
    render()
  },5000)}

/* ---------- copy / paste ---------- */
function triggerDownload(blob,name){
  const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
async function download(it){
  try{if(it.size>BIG_UPLOAD){triggerDownload(await fetchBig(it.fid,it.size,it.name,it.mime),it.name);return}
    const r=await api('file',{fid:it.fid});triggerDownload(b64blob(r.b64,r.mime),it.name)}catch(e){toast(e.message)}}
function richPlainText(html){const d=document.createElement('div');d.innerHTML=html;return d.innerText||d.textContent||''}
function codeClipboardText(html,text=''){
  if(!html)return null;
  const doc=new DOMParser().parseFromString(html,'text/html'),pres=[...doc.body.querySelectorAll('pre')];
  const blocks=pres.length?pres:[...doc.body.querySelectorAll('code')].filter(n=>!n.closest('pre'));
  if(!blocks.length)return null;
  const code=blocks.map(n=>n.innerText||n.textContent||'').join('\n').replace(/\r\n?/g,'\n');
  if(!code.trim())return null;
  const normalize=value=>String(value||'').replace(/\r\n?/g,'\n').trim();
  if(normalize(text)&&normalize(text)===normalize(code))return text;
  const rest=doc.body.cloneNode(true);
  rest.querySelectorAll('style,script,'+(pres.length?'pre':'code')).forEach(n=>n.remove());
  if((rest.innerText||rest.textContent||'').trim())return null;
  return code
}
async function copyItem(it,node){
  try{
    if(it.type==='text')await desk.clipWrite({text:it.text});
    else if(it.type==='rich'){const html=cleanHtml(it.html);await desk.clipWrite({html,text:it.text||richPlainText(html)})}   // pastes with formatting into Teams, Outlook, Word
    else{const b=await loadBlob(it.fid);const png=b.type==='image/png'?b:await toPng(b);await desk.clipWrite({png:await readB64(png)})}
    if(node)flash(node);toast(it.type==='image'?'Image copied':'Copied',true)
  }catch(e){toast('Copy failed. Use Download instead.')}}
const catNow=()=>{   // '' when there are no hubs: callers must stop instead of silently creating one
  if(S.cats.includes(S.cat))return S.cat;
  if(S.cats.length){S.cat=S.cats[0];return S.cat}
  return ''};
const NOHUB=()=>{toast('Create a hub first');return true};
async function saveText(t){chatStick=true;
  const box=$('#txt'),commentBox=$('#snippet-comment'),fromBox=t===undefined;if(fromBox)t=box.value;if(!t||!t.trim())return;
  const comment=commentBox.value.trim();
  if(fromBox){box.value='';composerEditor.paint();updateComposerLanguage('');commentBox.value='';resizeComposer()}
  const cat=catNow();if(!cat){NOHUB();return}
  const entry=queue(t,cat,{comment}),tmp=tmpFromQueue(entry);tmp.offline=false;   // safe on this device first, then shown instantly
  S.items.unshift(tmp);render();
  S.busy++;try{await sendQueued(entry);toast('Saved to Hub',true)}
  catch(e){tmp.offline=true;render();toast('Saved on this device. It will upload when sync works.')}finally{S.busy--}}
/* New snippets you add always start unfolded, even after "Fold all"; folding one yourself still sticks. */
function keepUnfolded(j,before){(j&&Array.isArray(j.items)?j.items:[]).forEach(x=>{if(!before.has(x.id))setFold(x.id,false)})}
/* add works on the updated backend in one call; an older deployed Code.gs only stores text, so the extra fields go in a follow-up update */
async function addItem(f){
  const id=f.id||(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2));
  let j=await api('add',{...f,id});
  const stored=j.items.find(x=>x.id===id);
  setFold(id,false);
  if(stored&&(f.type!=='rich'||stored.type==='rich'&&stored.html===f.html))return{j,id};
  const rid=j.items[0].id,{text,cat,id:_i,...patch}=f;
  setFold(rid,false);
  return{j:await api('update',{id:stored?id:rid,patch}),id:stored?id:rid}}
async function saveRich(html,text){chatStick=true;
  const clean=cleanHtml(html);
  if(!text||!text.trim())text=richPlainText(clean);
  if(!clean.trim())return saveText(text);
  if(clean.length>500000){toast('Too large to keep formatting. Saved as plain text.');return saveText(text)}
  const comment=$('#snippet-comment').value.trim();
  $('#snippet-comment').value='';
  const cat=catNow();if(!cat){NOHUB();return}
  const entry=queue(text,cat,{type:'rich',html:clean,comment}),tmp=tmpFromQueue(entry);tmp.offline=false;
  S.items.unshift(tmp);render();S.busy++;
  try{await sendQueued(entry);toast('Saved to Hub',true)}
  catch(e){tmp.offline=true;render();toast('Saved on this device. It will upload when sync works.')}finally{S.busy--}}
async function uploadFiles(files,cat){
  if(S.view==='drive')return driveUpload(files);
  cat=S.cats.includes(cat)?cat:catNow();if(!cat){NOHUB();return}
  files=[...files];const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
  const loose=files.filter(f=>!f._fld),folders=new Map();   // several loose files, or a dropped folder, become one hub folder of separate items
  const cur=S.folder&&window.HF&&S.items.some(i=>i.fld===S.folder)?{id:S.folder,name:HF.nameOf(S.folder)}:null;   // an open folder: anything added now goes into it
  const folderOf=f=>{if(!f._fld&&cur)return cur;const n=f._fld||(loose.length>1?'Folder '+stamp():'');if(!n)return null;const k=f._fld?'d:'+n:'loose';if(!folders.has(k))folders.set(k,{id:uid(),name:n});return folders.get(k)};
  for(const f of files){
    const fo=folderOf(f),name=f.name&&f.name!=='image.png'?f.name:`pasted-${stamp()}.${(f.type.split('/')[1]||'bin').split('+')[0]}`;
    const tmp={id:'tmp'+Math.random(),type:f.type.startsWith('image/')?'image':'file',name,size:f.size,cat,ts:Date.now(),pending:true,local:URL.createObjectURL(f)};
    if(fo){tmp.fld=fo.id;tmp.fldName=fo.name}
    S.items.unshift(tmp);render();
    UP.add({file:f,name,kind:'hub',cat,tmpId:tmp.id,fld:fo?fo.id:'',fldName:fo?fo.name:''})}}
async function pasteClipFiles(){
  try{const r=await desk.clipFiles();
    const files=[];
    for(const x of r.items){
      if(x.kind==='folder')files.push(...folderFiles(x.name,(x.files||[]).map(f=>({path:f.path,bytes:f.bytes}))))   // same folder as dragging one in
      else files.push(new File([x.bytes],x.name,{type:x.type||''}))}
    if(files.length)uploadFiles(files);
    if(r.skipped)toast(r.skipped+(r.skipped>1?' items were':' item was')+' skipped (over 500 MB can’t be pasted)');
    return r.items.length}catch(e){return 0}}
async function pasteClipboard(){
  const c=await desk.clipRead();
  const code=codeClipboardText(c.html,c.text);
  if(code!==null)return saveText(code);
  if(c.html&&isRich(c.html))return saveRich(c.html,c.text||'');
  if(c.text)return saveText(c.text);
  if(c.png)return uploadFiles([new File([b64blob(c.png,'image/png')],'image.png',{type:'image/png'})]);
  if(desk.clipFiles&&await pasteClipFiles())return;
  toast('Clipboard is empty')}
const copyNewest=()=>{const it=HI().find(i=>!i.pending&&i.type!=='file');if(it)copyItem(it);else toast('Nothing to copy yet')};

function resizeComposer(){
  const box=$('#txt'),editor=box&&box.closest('.hlbox');
  if(!editor)return;
  const cap=Math.max(120,Math.min(280,Math.floor(window.innerHeight*.38)));
  fitCodePane(editor,null,cap)}
function updateComposerLanguage(text){
  const language=sourceLanguage(text);
  $('#composer-language').textContent=text.trim()?'Detected '+languageLabel(language):''}
const originalComposer=$('#txt'),composerEditor=hlEditor('',{
  highlightText:text=>snippetHighlight(text,'auto'),
  lineNumbers:true,fit:true,
  onInput:text=>{if(text.length<6000){resizeComposer();updateComposerLanguage(text);return}clearTimeout(composerEditor.lt);composerEditor.lt=setTimeout(()=>{resizeComposer();updateComposerLanguage(composerEditor.ta.value)},400)}
});
composerEditor.ta.id='txt';
composerEditor.ta.setAttribute('aria-label','Text to save');
const desktopPlaceholder=originalComposer.placeholder,setPlaceholder=()=>{composerEditor.ta.placeholder='Type a message'};
setPlaceholder();MOBILE.addEventListener('change',()=>{setPlaceholder();renderSide();resizeComposer()});
originalComposer.replaceWith(composerEditor.root);requestAnimationFrame(resizeComposer);
/* re-fit whenever layout settles: fonts, rotation/resize, hub shown, composer width changes. A single early fit could run before these and leave a stale height (bar not one row). */
(()=>{let t;const again=()=>{cancelAnimationFrame(t);t=requestAnimationFrame(resizeComposer)};
  [0,120,400,1200].forEach(ms=>setTimeout(again,ms));
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(again);
  addEventListener('resize',again);addEventListener('orientationchange',again);addEventListener('pageshow',again);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)again()});
  if(window.ResizeObserver){const r=composerEditor.root.parentElement;if(r)new ResizeObserver(again).observe(r)}
  new MutationObserver(again).observe(document.body,{attributes:true,attributeFilter:['class']})})();
window.addEventListener('resize',resizeComposer);
if(!['all','snippets','text','link','image','file'].includes(S.trashType))S.trashType='all';
if(!['date','hub','type','none'].includes(S.trashGroup))S.trashGroup='date';
if(!['new','old','az','za'].includes(S.trashSort))S.trashSort='new';
$('#trash-group').value=S.trashGroup;$('#trash-sort').value=S.trashSort;
$('#trash-group').onchange=e=>{S.trashGroup=e.target.value;localStorage.setItem('sh_trash_group',S.trashGroup);render()};
$('#trash-sort').onchange=e=>{S.trashSort=e.target.value;localStorage.setItem('sh_trash_sort',S.trashSort);render()};
$('#trash-purge-selected').onclick=()=>openTrashPurgeDialog(false);
$('#trash-purge-all').onclick=()=>openTrashPurgeDialog(true);
$('#save').onclick=()=>saveText();
$('#pasteclip').onclick=pasteClipboard;
$('#txt').addEventListener('keydown',e=>{if(e.key==='Enter'&&((e.ctrlKey||e.metaKey)||(SET.enter_to_save&&!e.shiftKey))){e.preventDefault();saveText()}});
$('#composer-enter-save').onchange=async e=>{
  try{SET=await desk.saveSettings({enter_to_save:e.target.checked});updateComposerSubmitHint()}
  catch(error){e.target.checked=SET.enter_to_save;toast('Could not change Enter-to-save: '+error.message)}
};
$('#up').onclick=()=>$('#file').click();
$('#file').onchange=e=>{uploadFiles([...e.target.files]);e.target.value=''};
$('#q').oninput=e=>{S.q=e.target.value;S.selected.clear();render()};
$('#hub-export').onclick=()=>exportHubArchive();
$('#hub-import').onclick=()=>$('#hub-archive-file').click();
$('#hub-archive-file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)importHubArchive(file)};
$('#saved-searches').onclick=showSavedSearches;
document.addEventListener('paste',e=>{
  const ae=document.activeElement,files=[...(e.clipboardData?.files||[])],html=e.clipboardData.getData('text/html'),txt=e.clipboardData.getData('text/plain'),inBox=['TEXTAREA','INPUT'].includes(ae.tagName);
  if(ae.isContentEditable)return;                                   // pages and the popup editor handle their own paste
  if(!inBox&&!plainNext&&html){
    const code=codeClipboardText(html,txt);
    if(code!==null){e.preventDefault();saveText(code);return}
    if(isRich(html)){e.preventDefault();saveRich(html,txt);return}
  }
  const realFiles=files.filter(f=>f.size>0||f.type);
  if(realFiles.length){e.preventDefault();uploadFiles(realFiles);return}
  if(!txt&&!html&&desk.clipFiles){e.preventDefault();pasteClipFiles();return}   // files copied in Explorer: read them from the OS clipboard
  if(inBox)return;   // normal paste inside a text box
  const t=e.clipboardData.getData('text');
  if(t&&t.trim()){e.preventDefault();saveText(t)}});
let dc=0;
const fromOutside=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files');
addEventListener('dragenter',e=>{if(!fromOutside(e))return;e.preventDefault();dc++;document.body.classList.add('dragging')});
addEventListener('dragleave',e=>{if(!fromOutside(e))return;if(--dc<=0){dc=0;document.body.classList.remove('dragging')}});
const HUB_DRAG_MIME='application/x-synchub-items';
const FOLDER_OUT_MIME='application/x-synchub-out-of-folder';   // set when single items (not a whole folder card) are dragged
/* Move items to a hub. `unfold` also takes them out of their folder; a dragged folder card keeps its folder. */
async function moveItems(ids,cat,unfold){
  const items=S.items.filter(x=>ids.includes(x.id)&&!x.pending&&(x.cat!==cat&&cat!==null||unfold&&x.fld));if(!items.length)return;
  const base=cat===null?{}:window.gtdMovePatch?gtdMovePatch(cat):{cat},patch=unfold?{...base,fld:'',fldName:''}:base;
  const apply1=list=>()=>list.forEach(x=>{Object.assign(x,cat===null||x.cat===cat?{fld:'',fldName:''}:patch);S.selected.delete(x.id)});
  let ok=true;
  // bulkupdate on the server ignores folder fields, so leaving a folder is saved item by item
  if(unfold||items.length===1){for(const x of items){const p=cat===null||x.cat===cat?{fld:'',fldName:''}:patch;ok=await mutate('update',{id:x.id,patch:p},apply1([x]))&&ok}}
  else ok=await mutate('bulkupdate',{ids:items.map(x=>x.id),patch},apply1(items));
  if(!ok)return;
  if(cat!==null&&window.gtdAfterMove)gtdAfterMove(items.map(x=>x.id),cat);
  const n=items.length===1?'1 item':items.length+' items';
  toast(cat===null?`Removed ${n} from the folder`:`Moved ${n} to ${cat}`,true)}
/* The "Back to" row and breadcrumb of an open folder accept dragged items: that takes them out of the folder. */
function folderDropTarget(node){
  const ok=e=>[...e.dataTransfer.types].includes(FOLDER_OUT_MIME);
  node.addEventListener('dragover',e=>{if(!ok(e))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';node.classList.add('drop-target')});
  node.addEventListener('dragleave',e=>{if(!node.contains(e.relatedTarget))node.classList.remove('drop-target')});
  node.addEventListener('drop',e=>{if(!ok(e))return;e.preventDefault();e.stopPropagation();node.classList.remove('drop-target');document.body.classList.remove('hub-dnd');
    let ids=[];try{ids=JSON.parse(e.dataTransfer.getData(HUB_DRAG_MIME))}catch(x){return}
    moveItems(ids,null,true)})}
/* Sidebar hubs accept dragged snippets. */
(()=>{const side=document.getElementById('side');if(!side)return;
  const hubOf=e=>{const r=e.target.closest&&e.target.closest('.cat[data-hub]');return r&&[...e.dataTransfer.types].includes(HUB_DRAG_MIME)?r:null};
  // the current hub is a valid target only for items that are inside a folder
  const useless=(e,r)=>r.dataset.hub===S.cat&&![...e.dataTransfer.types].includes(FOLDER_OUT_MIME);
  side.addEventListener('dragover',e=>{const r=hubOf(e);if(!r)return;e.preventDefault();e.dataTransfer.dropEffect=useless(e,r)?'none':'move';
    side.querySelectorAll('.cat.drop-target').forEach(x=>x!==r&&x.classList.remove('drop-target'));if(!useless(e,r))r.classList.add('drop-target')});
  side.addEventListener('dragleave',e=>{const r=e.target.closest&&e.target.closest('.cat[data-hub]');if(r&&!r.contains(e.relatedTarget))r.classList.remove('drop-target')});
  side.addEventListener('drop',e=>{const r=hubOf(e);if(!r)return;e.preventDefault();e.stopPropagation();r.classList.remove('drop-target');document.body.classList.remove('hub-dnd');
    let ids=[];try{ids=JSON.parse(e.dataTransfer.getData(HUB_DRAG_MIME))}catch(x){return}
    moveItems(ids,r.dataset.hub,[...e.dataTransfer.types].includes(FOLDER_OUT_MIME))})})();
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();dc=0;document.body.classList.remove('dragging');if([...e.dataTransfer.types].includes(HUB_DRAG_MIME))return;   /* moving a card between hubs never uploads anything */
  if(e.dataTransfer.files.length)dropEntries(e.dataTransfer)});

/* ---------- Popup viewer / editor (double-click a card) ---------- */
const VM={id:null,editing:false,readOnly:false,contentMode:'preview',ed:null,ta:null,paint:null,down:null};
window.addEventListener('resize',()=>{fitViewer();fitPreview()});
const $v=()=>$('#viewer'),curItem=()=> (VM.readOnly?S.trash:S.items).find(i=>i.id===VM.id);
let previewUrl=null,previewToken=0;
const previewDialog=$('#preview');
let previewHeader=null,previewCopy=null,previewFile=null,previewText=null,previewMime='',previewEditing=false,previewMode='auto',previewDisplay='code',previewEditor=null;
function clearPreviewUrl(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}}
previewDialog.addEventListener('close',()=>{previewDialog.classList.remove('content-sized');previewToken++;clearPreviewUrl();previewHeader=null;previewCopy=null;previewFile=null;previewText=null;previewEditing=false});
function previewEmpty(message,detail=''){
  return el('div',{class:'empty'},el('div',{class:'big'},icon('file',26)),el('b',{},message),detail?el('p',{},detail):'')}
function setPreviewCopy(content){
  previewCopy=content;
  const button=previewHeader&&previewHeader.querySelector('.preview-copy');
  if(button)button.hidden=!content;
}
async function copyPreview(){
  if(!previewCopy)return;
  try{
    if(previewEditing&&previewEditor)await desk.clipWrite({text:previewEditor.ta.value});
    else if(previewCopy.html)await desk.clipWrite({html:previewCopy.html,text:previewCopy.text});
    else await desk.clipWrite({text:previewCopy.text});
    toast('Copied',true);
  }catch(e){toast('Copy failed: '+e.message)}
}
function formatJsonPreview(text){
  try{return{formatted:JSON.stringify(JSON.parse(text),null,2),valid:true}}
  catch(e){return{formatted:text,valid:false,error:e.message}}
}
function highlightJson(text){
  const out=[],token=/"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\],:]/g;
  let last=0,match;
  while((match=token.exec(text))){
    if(match.index>last)out.push(text.slice(last,match.index));
    const value=match[0],cls=value[0]==='"'?(text.slice(token.lastIndex).match(/^\s*:/)?'tk-id':'tk-s'):value==='true'||value==='false'||value==='null'?'tk-json-bool':/^[{}\[\],:]$/.test(value)?'tk-op':'tk-n';
    out.push(el('span',{class:cls},value));last=token.lastIndex}
  if(last<text.length)out.push(text.slice(last));
  return out}
function previewCode(text,highlighted){
  const lines=el('div',{class:'preview-gutter','aria-hidden':'true'},Array.from({length:text.split('\n').length},(_,i)=>String(i+1)).join('\n'));
  const code=el('pre',{class:'preview-text preview-source'},...highlighted,'\n');
  const pane=el('div',{class:'preview-code fit'},lines,code);
  code.addEventListener('scroll',()=>{lines.scrollTop=code.scrollTop});
  return pane}
function fitPreview(){      // code panes make the dialog content-sized; rendered documents keep the fixed dialog
  if(!previewDialog.open)return;
  const box=previewDialog.querySelector('.preview-body .fit');
  previewDialog.classList.toggle('content-sized',!!box);
  if(box)fitCodePane(box,previewDialog)}
function showPreviewText(text,file,mime){
  const body=previewDialog.querySelector('.preview-body');
  if(isHtmlFile(file.name,mime)&&previewDisplay==='preview'){
    const doc=el('article',{class:'preview-html'});applyRichHtml(doc,text);
    body.replaceChildren(doc);
    setPreviewCopy({html:cleanHtml(text),text:richPlainText(cleanHtml(text))});
  }else if(isMarkdownFile(file.name,mime)&&previewDisplay==='preview'){
    const doc=markdownPreviewNode(text);
    body.replaceChildren(doc);
    setPreviewCopy({html:cleanHtml(doc.innerHTML),text:doc.innerText||doc.textContent||''});
  }else if(previewMode==='plain'){
    body.replaceChildren(previewCode(text,[text]));
    setPreviewCopy({text});
  }else if(mime==='text/csv'||/\.csv$/i.test(file.name)){
    const csv=parseCsvPreview(text),table=el('table',{class:'preview-table'});
    csv.rows.forEach((row,ri)=>table.append(el('tr',{},
      el(ri===0?'th':'td',{class:'preview-row-number'},ri===0?'#':String(ri)),
      ...row.map(value=>el(ri===0?'th':'td',{},value)))));
    body.replaceChildren(table);
    const copyTable=table.cloneNode(true);
    copyTable.querySelectorAll('.preview-row-number').forEach(cell=>cell.remove());
    setPreviewCopy({html:cleanHtml(copyTable.outerHTML),text:csv.rows.map(row=>row.join('\t')).join('\n')});
    if(csv.truncated)body.append(el('p',{class:'preview-note'},'CSV preview limited to 500 rows and 50 columns.'));
  }else if((mime==='application/json'||mime.endsWith('+json')||/\.(json|jsonc)$/i.test(file.name))&&(previewMode==='auto'||previewMode==='json')){
    const formatted=formatJsonPreview(text);
    body.replaceChildren(previewCode(formatted.formatted,highlightJson(formatted.formatted)));
    setPreviewCopy({text:formatted.formatted});
    if(!formatted.valid)body.append(el('p',{class:'preview-note'},'This file is not valid JSON, so it is shown as-is.'));
  }else{
    body.replaceChildren(previewCode(text,snippetHighlight(text,previewMode,file.name,mime)));
    setPreviewCopy({text});
  }
  fitPreview();updatePreviewControls()
}
/* Files can be edited from the Drive view and from any hub (not from Trash). */
function canEditPreview(){return S.view==='drive'||!!(previewFile&&previewFile.hub)}
/* A hub file that opens in the text viewer / editor */
function isTextFileItem(it){return it.type==='file'&&!!it.fid&&!it.pending&&!isZipItem(it)&&!(window.isAudioItem&&isAudioItem(it))&&(it.size||0)<=BIG_PREVIEW&&isTextPreview(it.name||'',it.mime||'')}
function updatePreviewControls(){
  if(!previewHeader)return;
  const isDocument=previewText!==null&&isDocumentFile(previewFile&&previewFile.name,previewMime);
  const tabs=previewHeader.querySelector('.preview-switch');
  if(tabs){
    tabs.hidden=!isDocument;
    tabs.querySelector('.preview-html-tab').classList.toggle('on',previewDisplay==='preview');
    tabs.querySelector('.preview-code-tab').classList.toggle('on',previewDisplay==='code');
  }
  const language=previewHeader.querySelector('.preview-language');
  if(language){
    language.hidden=previewText===null||(isDocument&&previewDisplay==='preview');
    const select=language.querySelector('select'),text=previewEditing&&previewEditor?previewEditor.ta.value:previewText;
    if(select&&text!==null)updateLanguageOption(select,text,previewFile&&previewFile.name,previewMime)
  }
  const edit=previewHeader.querySelector('.preview-edit');
  if(edit)edit.hidden=previewText===null||!canEditPreview()||previewEditing;
  const save=previewHeader.querySelector('.preview-save');
  if(save)save.hidden=!previewEditing||!canEditPreview();
  const cancel=previewHeader.querySelector('.preview-cancel');
  if(cancel)cancel.hidden=!previewEditing||isDocument;
}
function setPreviewEditing(editing){
  if(!previewHeader||!previewFile||previewText===null)return;
  const body=previewDialog.querySelector('.preview-body'),scroll=paneScroll(body);   // remember where you were looking
  previewEditing=editing;
  if(editing){
    const editor=hlEditor(previewText,{
      onSave:canEditPreview()?saveDrivePreview:null,
      highlightText:text=>snippetHighlight(text,previewMode,previewFile.name,previewMime),
      lineNumbers:true,fit:true
    });
    previewEditor=editor;
    let pt=0;editor.ta.addEventListener('input',()=>{clearTimeout(pt);pt=setTimeout(()=>{updatePreviewControls();fitPreview()},editor.ta.value.length>6000?400:0)});
    editor.ta.classList.add('preview-edit-ta');
    editor.ta.setAttribute('aria-label','File contents');
    if(!canEditPreview())editor.ta.readOnly=true;
    editor.ta.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();isDocumentFile(previewFile.name,previewMime)?setDocumentFileView('preview'):setPreviewEditing(false)}});
    body.classList.add('edit');
    body.replaceChildren(editor.root);fitPreview();
    if(scroll)placeCaretAtScroll(editor.ta,scroll.top);
    editor.ta.focus({preventScroll:true});restorePaneScroll(body,scroll)
  }else{
    previewEditor=null;body.classList.remove('edit');showPreviewText(previewText,previewFile,previewMime);restorePaneScroll(body,scroll)}
  updatePreviewControls()
}
function setDocumentFileView(mode){
  if(!previewFile||previewText===null||!isDocumentFile(previewFile.name,previewMime))return;
  if(mode==='preview'&&previewEditing&&previewEditor)previewText=previewEditor.ta.value;
  previewDisplay=mode==='preview'?'preview':'code';
  if(previewDisplay==='code'){if(!previewEditing)setPreviewEditing(true);else updatePreviewControls()}
  else{
    previewEditing=false;previewEditor=null;
    const body=previewDialog.querySelector('.preview-body');body.classList.remove('edit');
    showPreviewText(previewText,previewFile,previewMime);
  }
}
async function saveDrivePreview(){
  if(!previewEditing||!previewFile)return;
  const text=previewDialog.querySelector('.preview-edit-ta').value;
  const save=previewHeader.querySelector('.preview-save');
  const token=previewToken;
  save.disabled=true;
  try{
    const file=previewFile;
    if(file.hub){
      try{await api('dwrite',{id:file.id,text})}catch(e){toast('Could not save: '+e.message);return}
      // drop the cached copy so preview, copy and download show the new content
      const blob=new Blob([text],{type:previewMime||'text/plain'});
      blobs[file.id]=Promise.resolve(blob);IDB.putBlob(file.id,blob);delete urls[file.id];
      const item=S.items.find(i=>i.fid===file.id);if(item){item.size=blob.size;delete item.local;CE.delete(item.id);render()}
    }else if(!await driveMut('dwrite',{id:file.id,text}))return;
    previewText=text;
    if(token!==previewToken)return;
    if(isDocumentFile(previewFile.name,previewMime)){previewEditor.paint();toast('Saved to Drive',true);return}
    setPreviewEditing(false);
    toast('Saved to Drive',true);
  }finally{save.disabled=false}
}
function parseCsvPreview(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"'&&text[i+1]==='"'){cell+='"';i++}
      else if(ch==='"')quoted=false;
      else cell+=ch;
    }else if(ch==='"'&&cell==='')quoted=true;
    else if(ch===','){row.push(cell);cell=''}
    else if(ch==='\n'||ch==='\r'){
      if(ch==='\r'&&text[i+1]==='\n')i++;
      row.push(cell);rows.push(row);row=[];cell='';
    }else cell+=ch;
  }
  if(cell||row.length||!rows.length){row.push(cell);rows.push(row)}
  const truncated=rows.length>500||rows.some(r=>r.length>50);
  return{rows:rows.slice(0,500).map(r=>r.slice(0,50)),truncated}}
function openFilePreview(file){
  clearPreviewUrl();
  previewHeader=null;previewCopy=null;
  const wantEdit=!!file.edit;
  previewFile=file;previewText=null;previewMime='';previewEditing=false;previewMode='auto';previewDisplay='preview';previewEditor=null;
  previewDialog.classList.remove('content-sized');
  const token=++previewToken;
  const head=el('div',{class:'vhead'},el('span',{class:'tbadge t-file'},icon('file',14)),
    el('b',{class:'vkind',title:file.name},file.name),el('span',{class:'sp'}),
    el('div',{class:'vacts'},
      el('div',{class:'seg preview-switch',hidden:true,'role':'group','aria-label':'Document view'},
        el('button',{class:'preview-html-tab',onclick:()=>setDocumentFileView('preview')},'Preview'),
        el('button',{class:'preview-code-tab',onclick:()=>setDocumentFileView('code')},'Code')),
      el('div',{class:'snippet-mode preview-language',hidden:true},el('span',{class:'lm-lbl'},'Language'),...langPicker(el('select',{
        'aria-label':'Language (auto-detect or override)',
        onchange:e=>{previewMode=e.target.value;if(previewEditing&&previewEditor){previewEditor.paint();updatePreviewControls()}else if(previewText!==null)showPreviewText(previewText,previewFile,previewMime)}
      },...languageOptions('auto','','')))),
      el('button',{class:'vib preview-copy',title:'Copy','aria-label':'Copy',hidden:true,onclick:copyPreview},icon('copy',18)),
      el('button',{class:'vib preview-edit',title:'Edit','aria-label':'Edit',hidden:true,onclick:()=>isDocumentFile(previewFile.name,previewMime)?setDocumentFileView('code'):setPreviewEditing(true)},icon('edit',18)),
      el('button',{class:'vib preview-save go',title:'Save to Drive','aria-label':'Save to Drive',hidden:true,onclick:saveDrivePreview},icon('check',18)),
      el('button',{class:'vib preview-cancel',title:'Cancel editing','aria-label':'Cancel editing',hidden:true,onclick:()=>setPreviewEditing(false)},icon('x',18)),
      el('button',{class:'vib',title:'Download','aria-label':'Download',onclick:()=>download({fid:file.id,name:file.name,mime:file.mime,size:file.size})},icon('dl',18)),
      el('i',{class:'vsep'}),
      el('button',{class:'vib',title:'Close preview','aria-label':'Close preview',onclick:()=>previewDialog.close()},icon('x',18))));
  const body=el('div',{class:'preview-body'},previewEmpty('Loading preview…'));
  previewDialog.replaceChildren(head,body);
  previewHeader=head;
  if(!previewDialog.open)previewDialog.showModal();
  (async()=>{
    try{
      if(file.size>BIG_PREVIEW){body.replaceChildren(largePreviewState(file,body));return}
      const result=await desk.preview(file.id);
      if(token!==previewToken)return;
      if(result.error)throw new Error(result.error);
      if(result.kind==='document'){
        const doc=el('article',{class:'preview-doc'});applyRichHtml(doc,result.html);
        body.replaceChildren(doc);
        setPreviewCopy({html:cleanHtml(result.html),text:doc.innerText});
      }else if(result.kind==='spreadsheet'){
        const content=el('div',{class:'preview-sheets'});
        for(const sheet of result.sheets){
          const table=el('table',{class:'preview-table'});
          sheet.rows.forEach((row,ri)=>table.append(el('tr',{},...row.map(value=>el(ri===0?'th':'td',{},value)))));
          content.append(el('h3',{},sheet.name),table);
          if(sheet.truncated)content.append(el('p',{class:'preview-note'},'Preview limited to the first 100 rows and 20 columns.'));
        }
        if(result.truncatedSheets)content.append(el('p',{class:'preview-note'},'Preview limited to the first 10 sheets.'));
        body.replaceChildren(content);
        const text=result.sheets.map(sheet=>[sheet.name,...sheet.rows.map(row=>row.join('\t'))].join('\n')).join('\n\n');
        setPreviewCopy({html:cleanHtml(content.innerHTML),text});
      }else{
        const mime=result.mime||'application/octet-stream',blob=b64blob(result.b64,mime),name=file.name.toLowerCase();
        if(mime==='application/pdf'||name.endsWith('.pdf')){
          previewUrl=URL.createObjectURL(blob);
          body.replaceChildren(el('iframe',{class:'preview-frame',src:previewUrl,title:'PDF preview'}));
        }else if(mime.startsWith('image/')||/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name)){
          previewUrl=URL.createObjectURL(blob);
          body.replaceChildren(el('img',{class:'preview-image',src:previewUrl,alt:file.name}));
        }else if(isTextPreview(name,mime)){
          const text=await blob.text();
          if(token!==previewToken)return;
          previewText=text;previewMime=mime;previewDisplay=isDocumentFile(file.name,mime)?'preview':'code';
          if(previewFile)previewFile={...previewFile,mime};
          showPreviewText(text,file,mime);
          if(wantEdit&&canEditPreview()){isDocumentFile(file.name,mime)?setDocumentFileView('code'):setPreviewEditing(true)}
        }else if(mime.startsWith('audio/')||mime.startsWith('video/')){
          previewUrl=URL.createObjectURL(blob);
          body.replaceChildren(el(mime.startsWith('audio/')?'audio':'video',{class:'preview-media',src:previewUrl,controls:true}));
        }else body.replaceChildren(previewEmpty('Preview is not available for this file type.','Use Download to open it in a compatible app.'));
      }
    }catch(e){if(token===previewToken)body.replaceChildren(previewEmpty('Could not preview this file.',e.message))}
  })()}
function openViewer(it,edit=false,readOnly=false){
  if(it.pending)return;
  if(it.type==='file'){openFilePreview({id:it.fid,name:it.name,mime:it.mime,size:it.size,hub:!readOnly,edit:edit&&!readOnly});return}
  VM.id=it.id;VM.readOnly=readOnly;VM.contentMode=(it.type==='rich'||it.type==='text'&&textDocumentKind(it.text))&&edit?'code':'preview';VM.editing=!!edit&&!readOnly&&(it.type==='text'||it.type==='rich');
  paintVHead();paintVBody();if(!$v().open)$v().showModal();focusEditor();
  requestAnimationFrame(fitViewer)}
const focusEditor=scroll=>{
  if(!VM.editing)return;
  const target=VM.ta||VM.ed;if(!target)return;
  if(VM.ta&&scroll)placeCaretAtScroll(VM.ta,scroll.top);
  target.focus({preventScroll:true})};
function paintVHead(){
  const it=curItem();if(!it){closeViewer(true);return}
  const editable=it.type==='text'||it.type==='rich';
  const contentPreview=it.type==='rich'||it.type==='text'&&!!textDocumentKind(it.text);
  const languageText=it.type==='rich'?(it.html||''):it.text||'',languageName=it.type==='rich'?'snippet.html':'',languageMime=it.type==='rich'?'text/html':'',langMode=snippetMode(it);
  const act=(n,t,fn,cls='')=>el('button',{class:'vib '+cls,title:t,'aria-label':t,onclick:fn},icon(n,18));
  const contentTabs=contentPreview&&!VM.readOnly?el('div',{class:'seg preview-switch','role':'group','aria-label':'Content view'},
    el('button',{class:VM.contentMode==='preview'?'on':'','aria-pressed':String(VM.contentMode==='preview'),onclick:()=>setContentMode('preview')},'Preview'),
    el('button',{class:VM.contentMode==='code'?'on':'','aria-pressed':String(VM.contentMode==='code'),onclick:()=>setContentMode('code')},'Code')):'';
  const lang=!VM.readOnly&&(it.type==='text'&&(isSnippet(it.text)||contentPreview&&VM.contentMode==='code')||it.type==='rich'&&VM.contentMode==='code')?el('div',{class:'snippet-mode'},el('span',{class:'lm-lbl'},'Language'),...langPicker(el('select',{
    'aria-label':'Language (auto-detect or override), saved for this snippet only',
    onchange:e=>{const mode=e.target.value;mutate('update',{id:it.id,patch:{lang:mode}},()=>{it.lang=mode;paintVHead();if(VM.editing)VM.paint();else paintVBody()})}
  },...languageOptions(langMode,VM.editing&&VM.ta?VM.ta.value:languageText,languageName,languageMime)))):'';
  const comment=(it.type==='text'||it.type==='rich')?VM.readOnly
    ?it.comment?el('span',{class:'vchip'},it.comment):''
    :el('input',{class:'snippet-comment-box',type:'text',maxlength:'120',value:it.comment||'',placeholder:'Comment or label','aria-label':'Snippet comment or label',onchange:e=>{
    const comment=e.target.value.trim();
    mutate('update',{id:it.id,patch:{comment}},()=>{it.comment=comment});
  }}):'';
  const category=VM.readOnly?el('span',{class:'vchip'},it.cat||'Inbox'):catPill(it);
  const head=el('div',{class:'vhead'},
    el('span',{class:'tbadge t-'+(it.type==='rich'?'text':it.type)},icon(TI[it.type],14)),
    el('b',{class:'vkind'},it.type==='file'||it.type==='image'?it.name:kindOf2(it)),
    comment,
    VM.editing?el('span',{class:'vchip'},'Editing'):'',
    category,el('span',{class:'vtime'},ago(VM.readOnly?it.deletedAt:it.ts)),
    el('div',{class:'vacts'},
      contentTabs,
      lang,
      act('copy','Copy',copyViewer),
      VM.readOnly?'':editable?(VM.editing?act('check','Save and return to preview (Ctrl+Enter)',finishEdit,'go'):act('edit','Edit',startEdit)):'',
      !editable?act('dl','Download',()=>download(it)):'',
      VM.readOnly?'':el('i',{class:'vsep'}),
      VM.readOnly?'':act('pin',it.pinned?'Unpin':'Pin',()=>togglePin(it.id),it.pinned?'on':''),
      VM.readOnly?'':el('i',{class:'vsep'}),
      VM.readOnly?'':act('trash','Delete',()=>{closeViewer(true);softDel(it)},'del'),
      el('i',{class:'vsep'}),act('x','Close',()=>closeViewer())));
  const old=$v().querySelector('.vhead');old?old.replaceWith(head):$v().prepend(head)}
function refreshViewerLanguage(text){
  const it=curItem();if(!it||snippetMode(it)!=='auto')return;
  updateLanguageOption($v().querySelector('.snippet-mode select'),text,it.type==='rich'?'snippet.html':'',it.type==='rich'?'text/html':'')
}
function fitViewer(){
  const v=$v();if(!v.open)return;
  const box=v.querySelector('.vbody .fit');if(box)fitCodePane(box,v)}
function paintVBody(){
  const it=curItem();if(!it)return;
  $v().classList.toggle('content-sized',it.type==='text'&&!textDocumentKind(it.text)||VM.editing&&(it.type==='text'||it.type==='rich'));
  const b=el('div',{class:'vbody'+(VM.editing?' edit':'')});VM.ta=VM.ed=VM.paint=null;
  if(it.type==='text'){
    const multi=isSnippet(it.text),kind=textDocumentKind(it.text);
    if(VM.editing){const h=hlEditor(it.text,{onSave:finishEdit,highlightText:t=>snippetHighlight(t,snippetMode(it)),lineNumbers:true,fit:true});VM.ta=h.ta;VM.paint=h.paint;let vt=0;h.ta.addEventListener('input',()=>{clearTimeout(vt);vt=setTimeout(()=>{fitViewer();refreshViewerLanguage(h.ta.value)},h.ta.value.length>6000?400:0)});b.append(h.root)}
    else if(kind==='markdown')b.append(markdownPreviewNode(it.text));
    else if(kind==='html')b.append(richNode(it.text,'vrich'));
    else if(multi)b.append(snippetView(it.text,snippetMode(it),'viewer'));
    else b.append(snippetView(it.text,snippetMode(it),'viewer',highlight(it.text)))}
  else if(it.type==='rich'){
    if(VM.editing){const h=hlEditor(it.html||'',{onSave:finishEdit,highlightText:t=>snippetHighlight(t,snippetMode(it),'snippet.html','text/html'),lineNumbers:true,fit:true});VM.ta=h.ta;VM.paint=h.paint;VM.ta.setAttribute('aria-label','Rich text HTML source');let vt=0;h.ta.addEventListener('input',()=>{clearTimeout(vt);vt=setTimeout(()=>{fitViewer();refreshViewerLanguage(h.ta.value)},h.ta.value.length>6000?400:0)});b.append(h.root)}
    else b.append(richNode(it.html,'vrich'))}
  else if(it.type==='image'){const im=el('img',{class:'vimg',alt:it.name});loadUrl(it).then(u=>im.src=u).catch(()=>{im.alt='Could not load image'});b.append(im)}
  else b.append(el('div',{class:'vfile'},el('div',{class:'ftag big'},ext(it.name)),el('b',{},it.name),el('span',{},fmtSize(it.size||0)),el('button',{class:'pri',onclick:()=>download(it)},icon('dl',16),'Download')));
  $v().querySelector('.vbody')?.remove();$v().append(b);fitViewer()}
function viewerValue(){
  const it=curItem();
  if(it.type==='text')return{text:VM.ta.value};
  if(it.type==='rich'){const html=cleanHtml(VM.ta.value);return{html,text:richPlainText(html)}}
  const body=document.createElement('div'),style=cleanStyle(VM.ed.getAttribute('style')||'');
  const html=cleanHtml(VM.ed.innerHTML);
  if(!style)return{html,text:VM.ed.innerText};
  body.setAttribute('style',style);
  body.innerHTML=html;
  return{html:cleanHtml(body.outerHTML),text:VM.ed.innerText}}
function commitViewer(){
  if(VM.readOnly||!VM.editing)return;
  const it=curItem();if(!it)return;const v=viewerValue();
  const changed=it.type==='text'?v.text!==it.text:v.html!==cleanHtml(it.html||'');
  if(changed){mutate('update',{id:it.id,patch:v},()=>Object.assign(it,v));toast('Saved',true)}}
function viewerScrollPosition(){
  const body=$v().querySelector('.vbody');
  if(!body)return{top:0,left:0};
  const content=body.querySelector('.hlta,.snippet-code');
  return{top:body.scrollTop+(content?content.scrollTop:0),left:body.scrollLeft+(content?content.scrollLeft:0)}
}
function restoreViewerScroll(position){
  requestAnimationFrame(()=>{
    const body=$v().querySelector('.vbody');
    if(!body)return;
    const content=body.querySelector('.hlta,.snippet-code');
    body.scrollTop=Math.min(position.top,Math.max(0,body.scrollHeight-body.clientHeight));
    body.scrollLeft=Math.min(position.left,Math.max(0,body.scrollWidth-body.clientWidth));
    if(content){
      content.scrollTop=Math.max(0,position.top-body.scrollTop);
      content.scrollLeft=Math.max(0,position.left-body.scrollLeft)
    }
  })
}
function startEdit(){
  const it=curItem();if(!it||VM.readOnly||VM.editing||!(it.type==='text'||it.type==='rich'))return;
  const scroll=viewerScrollPosition();
  if(it.type==='rich'||it.type==='text'&&textDocumentKind(it.text))VM.contentMode='code';
  VM.editing=true;paintVHead();paintVBody();focusEditor(scroll);restoreViewerScroll(scroll)
}
function setContentMode(mode){
  const it=curItem();if(!it||!(it.type==='rich'||it.type==='text'&&textDocumentKind(it.text))||VM.contentMode===mode)return;
  const scroll=viewerScrollPosition();
  if(mode==='preview'&&VM.editing)commitViewer();
  VM.contentMode=mode;VM.editing=mode==='code'&&!VM.readOnly;paintVHead();paintVBody();focusEditor(scroll);restoreViewerScroll(scroll)}
function finishEdit(){
  if(VM.readOnly||!VM.editing)return;
  const scroll=viewerScrollPosition();
  commitViewer();VM.editing=false;VM.contentMode='preview';paintVHead();paintVBody();restoreViewerScroll(scroll)
}
function closeViewer(skipSave){if(!skipSave)commitViewer();VM.editing=false;VM.readOnly=false;VM.id=null;if($v().open)$v().close()}
async function copyViewer(){
  const it=curItem();if(!it)return;
  if((it.type==='rich'||it.type==='text'&&textDocumentKind(it.text))&&VM.contentMode==='code'&&VM.editing){
    try{await desk.clipWrite({text:VM.ta.value});toast('Copied',true)}catch(e){toast('Copy failed: '+e.message)}
    return}
  if(it.type==='text'&&textDocumentKind(it.text)&&VM.contentMode==='preview'){
    const kind=textDocumentKind(it.text),node=$v().querySelector(kind==='markdown'?'.markdown-preview':'.vrich')||(kind==='markdown'?markdownPreviewNode(it.text):richNode(it.text,'vrich')),html=cleanHtml(node.innerHTML);
    try{await desk.clipWrite({html,text:node.innerText||node.textContent||''});toast('Copied',true)}catch(e){toast('Copy failed: '+e.message)}
    return}
  copyItem(VM.editing?{...it,...viewerValue()}:it)}
$v().addEventListener('cancel',e=>{e.preventDefault();closeViewer()});
$v().addEventListener('mousedown',e=>{VM.down=e.target});
$v().addEventListener('click',e=>{if(e.target===$v()&&VM.down===$v())closeViewer()});   // click on the dimmed backdrop
$v().addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'||(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();if(VM.editing)finishEdit()}});


/* ---------- Sync button, settings, keys ---------- */
/* Phone: filter / view / group / sort live in a WhatsApp-style three-dot menu (opens downward from the header) */
(()=>{
  const tb=$('#toolbar'),dots=$('#hdr-dots'),mq=matchMedia('(max-width:720px)');
  const keep=[];
  const menu=el('div',{id:'tb-menu',class:'tb-menu',role:'menu'});
  const hubBtn=el('button',{type:'button',class:'tb-hubopts',onclick:e=>{close();
    const r=dots.getBoundingClientRect();
    showContextMenu({target:dots,currentTarget:dots,clientX:r.right-228,clientY:r.bottom+4,preventDefault(){},stopPropagation(){}},S.cat,hubMenuItems(S.cat))}},icon('more',16),'Hub options…');
  const close=()=>{tb.classList.remove('tb-open');dots.setAttribute('aria-expanded','false')};
  const place=()=>{
    if(mq.matches){menu.replaceChildren(hubBtn,...keep);tb.append(menu)}
    else{menu.remove();keep.forEach(n=>tb.append(n));close()}};
  dots.onclick=e=>{e.stopPropagation();closeMenu();const o=tb.classList.toggle('tb-open');dots.setAttribute('aria-expanded',String(o))};
  document.addEventListener('click',e=>{if(tb.classList.contains('tb-open')&&!e.target.closest('#tb-menu,#hdr-dots'))close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
  mq.addEventListener?.('change',place);place();
})();
$('#tb-more').onclick=()=>{const o=$('#toolbar').classList.toggle('tb-open');$('#tb-more').setAttribute('aria-expanded',String(o))};
$('#syncdock').onclick=async()=>{
  if(!SET.connected)return openCfg();
  S.authFail=false;SY.show=Date.now()+2500;SY.until=Date.now()+900;paintSync();FS.forEach(f=>!f.paused&&desk.sync.now(f.id));
  if(S.view==='drive')driveGo(D.id);else{await flush().catch(()=>{});mutate('list')}};
const dlg=$('#dlg');
function updateComposerSubmitHint(){
  $('#composer-enter-hint').textContent=SET.enter_to_save?'Shift+Enter for newline':'Ctrl+Enter';
  $('#composer-enter-save').checked=!!SET.enter_to_save;
  $('#shortcut-save-key').replaceChildren(...(SET.enter_to_save?[el('kbd',{},'Enter')]:[el('kbd',{},'Ctrl'),el('kbd',{},'Enter')]))}
function setPasswordVisible(visible){
  const input=$('#pw'),button=$('#pw-toggle');
  input.type=visible?'text':'password';
  button.setAttribute('aria-pressed',String(visible));
  button.setAttribute('aria-label',visible?'Hide passcode':'Show passcode');
  button.title=visible?'Hide passcode':'Show passcode';
  button.replaceChildren(icon(visible?'eyeOff':'eye',17));
}
$('#pw-toggle').onclick=()=>setPasswordVisible($('#pw').type==='password');

function paintRt(){const t=$('#rtstatus-t');if(!t)return;t.textContent=!SET.connected?'Connect first':rtLive?'Live: devices update instantly':RT.url?'Saved. Connecting…':'Not set up: devices check for changes every few seconds'}
async function loadRt(){
  $('#rtsame').checked=!!SET.rt_same;
  if(!SET.connected){RT.url='';RT.pw=false;$('#rturl').value='';syncRtSame();paintRt();return}
  try{const i=await desk.call({action:'rtinfo'});RT.url=(i&&i.url)||'';RT.pw=!!(i&&i.hasPassword);$('#rturl').value=RT.url;$('#rtsecret').value=''}catch(e){}
  syncRtSame();paintRt();paintSync()}
function syncRtSame(){const same=$('#rtsame').checked,i=$('#rtsecret');i.disabled=same;i.placeholder=same?'Uses the web app password':RT.pw?'Saved. Leave blank to keep it':'Choose any password';if(same)i.value=''}
$('#rtsame').onchange=syncRtSame;
async function openCfg(){
  SET=await desk.getSettings();loadRt();$('#url').value=SET.url;$('#pw').value='';setPasswordVisible(false);$('#pw').placeholder=SET.connected?'Saved. Leave blank to keep it':'';
  $('#o_device').value=SET.device_name||'';$('#o_enter_save').checked=SET.enter_to_save;$('#o_compact').checked=localStorage.getItem(COMPACT_KEY)==='1';$('#o_peek').checked=peekOn();updateComposerSubmitHint();
  $('#o_ctx').checked=SET.context_menu;$('#o_login').checked=SET.launch_at_startup;$('#o_min').checked=SET.start_minimized;$('#o_mtray').checked=SET.minimize_to_tray;$('#o_ctray').checked=SET.close_to_tray;$('#o_quick').checked=SET.tray_quick_add!==false;$('#o_trayshow').checked=SET.tray_always_visible!==false;setQkey(SET.quick_shortcut||'',SET.quick_shortcut_error||'');$('#log_retention').value=String(SET.log_retention_days);
  $('#startup-folder').disabled=!SET.startup_shortcut_supported;
  $('#startup-status').textContent=!SET.startup_shortcut_supported?'Only available on Windows':SET.startup_error?SET.startup_error:SET.startup_shortcut_exists?'Shortcut is in the Startup folder'+(SET.startup_dev?' (dev build: launches electron with this app folder)':''):SET.launch_at_startup?'Shortcut missing: press Save to recreate it':'Off: turn on "Launch at startup" and Save';
  $('#sdstatus').className='sd-status'+(SET.connected?'':' off');$('#sdstatus-t').textContent=SET.connected?'Connected to Google Drive':'Not connected. Paste your web app link and password.';sdTab('conn');dlg.showModal()}
async function reload(){S.authFail=false;S.ver=null;S.rv=null;D.cache={};D.data=null;render();paintSync();if(!SET.connected)return;if(S.view==='drive')driveGo(null);else mutate('list')}
$('#dx').onclick=()=>dlg.close();
$('#sdnav').addEventListener('click',e=>{const b=e.target.closest('button[data-tab]');if(b)sdTab(b.dataset.tab)});
function sdTab(t){document.querySelectorAll('#sdnav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));document.querySelectorAll('.sd-pane').forEach(p=>p.classList.toggle('on',p.dataset.pane===t))}
$('#startup-folder').onclick=async()=>{try{const r=await desk.openStartupFolder();$('#startup-status').textContent=r.exists?'Shortcut found in Startup folder':'No shortcut found in Startup folder'}catch(e){toast(e.message)}};
$('#ds').onclick=async()=>{try{SET=await desk.saveSettings({device_name:$('#o_device').value.trim(),url:$('#url').value.trim(),pw:$('#pw').value,context_menu:$('#o_ctx').checked,launch_at_startup:$('#o_login').checked,start_minimized:$('#o_min').checked,minimize_to_tray:$('#o_mtray').checked,close_to_tray:$('#o_ctray').checked,tray_quick_add:$('#o_quick').checked,tray_always_visible:$('#o_trayshow').checked,quick_shortcut:$('#o_qkey').dataset.acc||'',enter_to_save:$('#o_enter_save').checked,log_retention_days:Number($('#log_retention').value)});if(SET.startup_error)toast(SET.startup_error);
  {const rtu=$('#rturl').value.trim(),rts=$('#rtsecret').value.trim();
   const same=$('#rtsame').checked;
   if(SET.connected&&rtu&&!same&&!rts&&!RT.pw)throw new Error('Enter a realtime database password, or tick "Same as web app password"');
   if(SET.connected&&(rtu!==RT.url||rts||same!==!!SET.rt_same||(same&&rtu&&$('#pw').value))){let rr;try{rr=await desk.rtSave({url:rtu,password:rts,same})}catch(e){throw new Error('Realtime database: '+e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/,''))}RT.url=rtu;RT.pw=!!rtu&&(same||!!rts||RT.pw);SET.rt_same=same;toast(!rtu?'Realtime database turned off':rr&&rr.needsKey?'Saved. Now add channel = your password in Firebase, publish the rules, then press Save again.':'Realtime database saved',true);loadRt()}}
  localStorage.setItem(COMPACT_KEY,$('#o_compact').checked?'1':'0');try{localStorage.setItem(PEEK_KEY,$('#o_peek').checked?'1':'0')}catch(e){}hidePreview();document.body.classList.toggle('compact',$('#o_compact').checked);updateComposerSubmitHint();dlg.close();reload()}catch(e){toast('Could not save settings: '+e.message)}};
$('#dforget').onclick=async()=>{if(!await ask({title:'Forget credentials?',msg:'The saved URL and passcode are removed from this computer.',ok:'Forget',input:false,danger:true}))return;SET=await desk.saveSettings({forget:true});S.items=[];D.data=null;D.cache={};dlg.close();reload()};
desk.onOpenSettings(openCfg);
/* Quick Add popup (tray): saves straight into the offline-first queue of the chosen hub. */
async function quickSave(t,cat,comment){
  if(!t||!t.trim())return;if(!S.cats.includes(cat))cat=catNow();if(!cat){NOHUB();return}
  const entry=queue(t,cat,comment?{comment}:{}),tmp=tmpFromQueue(entry);tmp.offline=false;
  S.items.unshift(tmp);render();
  S.busy++;try{await sendQueued(entry);toast(`Saved to ${cat}`,true)}
  catch(e){tmp.offline=true;render();toast('Saved on this device. It will upload when sync works.')}finally{S.busy--}}
/* Quick Add shortcut recorder: stores an Electron accelerator ("Ctrl+Shift+Space"), shows Win for Super */
const QKEY_DEF='Ctrl+Shift+Space',QKEY_HINT='Press this anywhere to open or close Quick Add. Click the box and press your keys. Backspace clears it';
function setQkey(acc,err){const i=$('#o_qkey'),h=$('#o_qkey_hint');i.dataset.acc=acc;i.value=acc?acc.replace(/Super/g,'Win').replace(/\+/g,' + '):'';i.classList.remove('rec');h.textContent=err||QKEY_HINT;h.classList.toggle('bad',!!err)}
function accKey(e){const c=e.code;
  if(/^Key[A-Z]$/.test(c))return c.slice(3);if(/^Digit\d$/.test(c))return c.slice(5);if(/^F([1-9]|1\d|2[0-4])$/.test(c))return c;if(/^Numpad\d$/.test(c))return 'num'+c.slice(6);
  return{Space:'Space',Enter:'Enter',Tab:'Tab',ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',Home:'Home',End:'End',PageUp:'PageUp',PageDown:'PageDown',Insert:'Insert',Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/'}[c]||''}
$('#o_qkey').addEventListener('focus',()=>{const i=$('#o_qkey');i.classList.add('rec');i.value='Press keys…'});
$('#o_qkey').addEventListener('blur',()=>setQkey($('#o_qkey').dataset.acc||''));
$('#o_qkey').addEventListener('keydown',e=>{e.preventDefault();e.stopPropagation();const i=$('#o_qkey'),h=$('#o_qkey_hint');
  if(e.key==='Escape'){i.blur();return}
  if((e.key==='Backspace'||e.key==='Delete')&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&!e.metaKey){i.dataset.acc='';i.blur();return}
  const mods=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Super'].filter(Boolean),k=accKey(e);
  i.value=[...mods.map(m=>m==='Super'?'Win':m),k].filter(Boolean).join(' + ')||'Press keys…';
  if(!k)return;   // still holding modifiers
  if(!mods.length&&!/^F\d+$/.test(k)){h.textContent='Add Ctrl, Alt, Shift or Win (only F-keys work alone)';h.classList.add('bad');return}
  if(mods.length===1&&mods[0]==='Shift'&&!/^F\d+$/.test(k)){h.textContent='Shift alone would block typing. Add Ctrl, Alt or Win';h.classList.add('bad');return}
  i.dataset.acc=[...mods,k].join('+');i.blur()});
$('#o_qkey_reset').onclick=()=>setQkey(QKEY_DEF);
$('#o_tbset').onclick=e=>{e.preventDefault();e.stopPropagation();desk.openTaskbarSettings&&desk.openTaskbarSettings()};
desk.onQuickAdd(o=>quickSave(o.text,o.cat,o.comment));
desk.onQuickFiles&&desk.onQuickFiles(o=>quickFiles(o));
desk.onQuickCopy&&desk.onQuickCopy(id=>{const it=S.items.find(x=>x.id===id);if(it&&it.pending)return;if(it)(it.type==='file'?download(it):copyItem(it));else toast('That item is no longer in the hub')});
async function buildQuickPreview(id){   // Quick Add hover: the very same PreviewCard, serialized for the preview window
  try{const it=S.items.find(x=>x.id===id);if(!it)return;   // pending (saving / queued) items preview too
    let url='';
    if(it.type==='image'){const blob=it.local?await (await fetch(it.local)).blob():await loadBlob(it.fid);let out=blob;
      if(blob.size>3.5e6){const bm=await createImageBitmap(blob),k=Math.min(1,1800/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);c.getContext('2d').drawImage(bm,0,0,c.width,c.height);out=await new Promise(r=>c.toBlob(r,'image/jpeg',.9))}
      url=await readB64(out).then(b=>'data:'+(out.type||'image/png')+';base64,'+b)}
    const root=document.documentElement;
    const body=await previewBodyFor(it,false);
    desk.quickPeekData(id,{html:previewCardFor(it,url,body).outerHTML,cls:root.className,theme:root.getAttribute('data-theme')||''})}catch(e){}}
desk.onQuickPreview&&desk.onQuickPreview(id=>buildQuickPreview(id));
/* Warm every hub's newest items as soon as they exist (added here, synced from another device, or loaded at startup): thumbnails, full-size previews and rendered text peeks are all ready in the main process before the popup is ever hovered. */
const qwarm=new Set(),qqueue=[];let qrun=false;
function warmQuick(){
  const by={};for(const it of HI()){if(it.pending)continue;(by[it.cat||'Inbox']=by[it.cat||'Inbox']||[]).push(it)}
  for(const c in by)for(const[i,it]of by[c].sort((x,y)=>(y.ts||0)-(x.ts||0)).slice(0,6).entries()){
    if(it.type==='image'&&i>2)continue;   // full-size images are heavy to fetch: only the newest three per hub
    const key=it.id+'|'+(it.ts||0)+'|'+(it.text||'').length+'|'+(it.html||'').length+'|'+(it.name||'');
    if(!qwarm.has(key)){qwarm.add(key);qqueue.push(it.id)}}
  if(!qrun&&qqueue.length){qrun=true;(async()=>{while(qqueue.length){await buildQuickPreview(qqueue.shift());await new Promise(r=>setTimeout(r,25))}qrun=false})()}}
desk.onQuickDel&&desk.onQuickDel(async id=>{const i=S.items.findIndex(x=>x.id===id);if(i<0||S.items[i].pending)return;const d=S.items[i];S.items.splice(i,1);render();
  const ok=await mutate('del',{id});if(ok)S.trash=[{...d,deletedAt:Date.now()},...S.trash.filter(x=>x.id!==id)];else if(!S.items.some(x=>x.id===id))S.items.splice(Math.min(i,S.items.length),0,d);render()});
desk.onQuickUndo&&desk.onQuickUndo(async id=>{try{const r=await api('restore',{id});S.trash=S.trash.filter(x=>x.id!==id);apply(r);render()}catch(e){toast('Could not restore item: '+apiActionError(e,'Trash restore','restore'))}});
desk.onQuickExpand(o=>{if(o.cat&&S.cats.includes(o.cat))openHub(o.cat);else if(S.view!=='hub')openHub(S.cat);
  if(o.text){const box=$('#txt');box.value=o.text;composerEditor.paint();resizeComposer()}setTimeout(()=>$('#txt').focus(),50)});
desk.onAction(a=>{if(a==='paste')pasteClipboard();else if(a==='copy-latest')copyNewest();else if(a==='sync-now')$('#syncdock').click()});
addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key===','){e.preventDefault();openCfg();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'&&!MOBILE.matches){e.preventDefault();toggleSide();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openQuickSwitcher();return}
  if(e.key==='Escape'&&PV.node){hidePreview();return}
  if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)||document.activeElement.isContentEditable||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
  if(e.key==='/'){e.preventDefault();$('#q').focus()}
  if(e.key==='Backspace'&&S.view==='drive'){e.preventDefault();driveUp()}
  if((e.key==='n'||e.key==='N')&&S.view==='hub'){e.preventDefault();$('#txt').focus()}
  if((e.key==='c'||e.key==='C')&&S.view==='hub'&&!getSelection().toString()){e.preventDefault();copyNewest()}});

/* Native <select> lists open wherever the OS likes (often upward). Replace them with the app's own menu that always opens DOWNWARD. */
(function(){
  function openSelect(sel){
    closeMenu();
    const r=sel.getBoundingClientRect();
    const menu=el('div',{class:'pop context-pop select-pop',role:'listbox'},
      ...[...sel.options].filter(o=>!o.hidden).map(o=>el('button',{type:'button',role:'option',disabled:o.disabled,class:'pop-i'+(o.value===sel.value?' on':''),
        onclick:()=>{closeMenu();if(sel.value!==o.value){sel.value=o.value;sel.dispatchEvent(new Event('input',{bubbles:true}));sel.dispatchEvent(new Event('change',{bubbles:true}))}sel.focus()}},
        el('span',{class:'context-label'},o.textContent))));
    (([...document.querySelectorAll('dialog[open]')].pop())||document.body).append(menu);   // inside an open modal dialog (top layer), or the list would open behind it and look dead
    menu.style.width=Math.max(r.width,170)+'px';
    menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';
    placeDown(menu,r.bottom+6);
    MENU={el:menu,kind:'context'};
    (menu.querySelector('.on')||menu.querySelector('.pop-i'))?.focus();
  }
  document.addEventListener('mousedown',e=>{const s=e.target.closest&&e.target.closest('select');if(!s||s.disabled||s.multiple||s.size>1)return;e.preventDefault();s.focus();MENU&&MENU.el.classList.contains('select-pop')?closeMenu():openSelect(s)},true);
  document.addEventListener('keydown',e=>{const s=e.target;if(!s||s.tagName!=='SELECT'||s.disabled)return;if(e.key==='Enter'||e.key===' '||(e.key==='ArrowDown'&&e.altKey)){e.preventDefault();openSelect(s)}},true);
})();

MOBILE.addEventListener('change',()=>{try{mlFilter()}catch(e){}});
