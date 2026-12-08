'use strict';
const $=s=>document.querySelector(s);
const S={view:'hub',items:[],trash:[],trashSelected:new Set(),selected:new Set(),cats:['General'],cat:localStorage.getItem('sh_hub')||'General',grp:localStorage.getItem('sh_grp')||'date',srt:localStorage.getItem('sh_srt')||'new',trashType:localStorage.getItem('sh_trash_type')||'all',trashGroup:localStorage.getItem('sh_trash_group')||'date',trashSort:localStorage.getItem('sh_trash_sort')||'new',renaming:null,hgrp:localStorage.getItem('sh_hgrp')||'none',hsrt:localStorage.getItem('sh_hsrt')||'old',type:'all',q:'',ver:null,busy:0,hold:0,seq:0,dseq:0,authFail:false,sideCollapsed:localStorage.getItem('sh_side_collapsed')==='1'};
const COMPACT_KEY='sh_compact';
const MOBILE=matchMedia('(max-width:720px)');
document.body.classList.toggle('compact',localStorage.getItem(COMPACT_KEY)==='1');
/* Fold state: a global default plus per-item overrides, so "Fold all" / "Unfold all" are instant and single cards can still differ. */
const FOLD_KEY='sh_fold',PEEK_KEY='sh_peek';
const FOLD=(()=>{try{const o=JSON.parse(localStorage.getItem(FOLD_KEY)||'{}');return{def:!!o.def,ov:o.ov&&typeof o.ov==='object'?o.ov:{}}}catch(e){return{def:false,ov:{}}}})();
const saveFold=()=>{try{localStorage.setItem(FOLD_KEY,JSON.stringify(FOLD))}catch(e){}};
const isFolded=id=>Object.prototype.hasOwnProperty.call(FOLD.ov,id)?!!FOLD.ov[id]:FOLD.def;
const setFold=(id,v)=>{if(v===FOLD.def)delete FOLD.ov[id];else FOLD.ov[id]=v;saveFold()};
const foldAll=v=>{FOLD.def=v;FOLD.ov={};saveFold();hidePeek(true);render()};
const peekOn=()=>{try{return localStorage.getItem(PEEK_KEY)!=='0'}catch(e){return true}};
const canHover=()=>matchMedia('(hover:hover) and (pointer:fine)').matches;
const D={id:null,rootId:null,data:null,sig:'',cache:{},selected:new Set(),downloading:false};     // Drive view state (cache = instant folder navigation)
const SY={n:0,last:0,err:'',until:0,show:0,t:0,trayState:''};       // sync indicator state
let SET={connected:false},FS=[];
const CE=new Map();                                           // card element cache (no rebuild/flicker on refresh)

/* ---------- helpers ---------- */
const IC={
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
const catColor=c=>{if(HUB_CUSTOM_COLORS[c])return HUB_CUSTOM_COLORS[c];const i=S.cats.indexOf(c);if(i>-1)return HUBCOL[i%HUBCOL.length];let h=7;for(const ch of c)h=(h*33+ch.charCodeAt(0))>>>0;return HUBCOL[h%HUBCOL.length]};   // each hub gets its own colour
function saveHubColors(){localStorage.setItem(HUB_COLOR_KEY,JSON.stringify(HUB_CUSTOM_COLORS))}
function moveHubColor(from,to){const color=HUB_CUSTOM_COLORS[from];if(!color)return;delete HUB_CUSTOM_COLORS[from];HUB_CUSTOM_COLORS[to]=color;saveHubColors()}
function setHubColor(c,color){if(!/^#[\da-f]{6}$/i.test(color))return;HUB_CUSTOM_COLORS[c]=color.toLowerCase();saveHubColors();render()}
const icon=(n,s=16)=>{const w=document.createElement('span');w.className='ic';w.innerHTML=`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[n]||''}</svg>`;return w};
document.querySelectorAll('[data-ic]').forEach(n=>n.prepend(icon(n.dataset.ic,+n.dataset.size||16)));

function el(t,a={},...k){const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(x==='class')e.className=v;else if(x.startsWith('on'))e.addEventListener(x.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(x,v)}k.flat().forEach(c=>c!=null&&c!==false&&e.append(c));return e}
function toast(m,ok){if(!ok)desk.writeLog(String(m));const t=$('#toast');t.style.pointerEvents='';t.replaceChildren(...(ok?[icon('check',15)]:[]),m);t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),ok?1500:2800)}
const fmtSize=n=>n>1e6?(n/1e6).toFixed(1)+' MB':Math.max(1,Math.round(n/1e3))+' KB';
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
async function api(action,body={},o={}){   // the Electron main process talks to Apps Script and adds the passcode
  if(!SET.connected)throw new Error('Not connected');
  const track=!o.quiet,spin=track&&!o.bg;    // quiet: image loads. bg: background polling (updates the time, never spins)
  if(spin){SY.n++;paintSync()}
  const act=spin?actStart(action,body):null;
  try{const j=await callRetry(action,body);if(!j)throw new Error('No response');if(j.error)throw friendlyErr(j.error);if(track){SY.last=Date.now();SY.err=''}actEnd(act,true);return j}
  catch(e){if(track)SY.err=e.message||'Error';actEnd(act,false,e.message);throw e}
  finally{if(track){if(spin)SY.n=Math.max(0,SY.n-1);paintSync()}}}

/* ---------- Sync activity (like Google Drive's "Sync activity" tab) ---------- */
const ACT_KEY='sh_activity',ACT_MAX=200;
let ACT=(()=>{try{const a=JSON.parse(localStorage.getItem(ACT_KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id).map(x=>x.status==='syncing'?{...x,status:'failed',error:'Interrupted'}:x):[]}catch(e){return[]}})();
const ACT_LABELS={add:'Saved snippet',upload:'Uploaded',update:'Updated',bulkupdate:'Updated items',del:'Moved to Trash',bulkdel:'Moved to Trash',renamecat:'Renamed hub',delcat:'Deleted hub',addcat:'Created hub',trashrestore:'Restored',restore:'Restored',purge:'Deleted permanently',trashpurge:'Deleted permanently',dmove:'Moved in Drive',dmkdir:'Created folder',drename:'Renamed in Drive',ddel:'Deleted in Drive',dupload:'Uploaded to Drive',file:'Downloaded'};
const ACT_SKIP=new Set(['upbegin','upchunk','list','ping','dlist','trashlist','logs','thumb','preview','dloc','locate']);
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
  if(SY.trayState!==state){SY.trayState=state;window.desk.setTrayStatus(state)}
  d.className='syncdock '+state+(now<SY.show?' show':'');
  const queuedLabel=queued>0?` · ${queued} queued`:'';
  const txt=!SET.connected?'Not connected'+queuedLabel:spin?(UP.summary().n?`${UP.summary().n} uploading${UP.summary().pct?' · '+UP.summary().pct+'%':''}`:'Syncing…'):bad?'Sync problem'+queuedLabel+' · click to retry':queued>0?`${queued} queued · waiting to sync`:last?'Synced '+agoS(last):'Not synced yet';
  $('#synctxt').textContent=txt;
  d.title=!SET.connected?'Open Settings to connect'+queuedLabel:(bad&&!spin?'⚠ '+(SY.err||'A folder failed to sync')+'\n':'')+(last?'Last sync '+new Date(last).toLocaleTimeString()+'. ':'')+(queued>0?'Queued snippets are kept on this computer until sync succeeds. ':'')+'Click to sync now.'}
function pendingQueueCount(){
  try{const queue=JSON.parse(localStorage.getItem('sh_q')||'[]');if(!Array.isArray(queue))throw new Error('Queue data is not a list');return queue.length+UP.waiting()}
  catch(e){SY.err='Could not read the pending sync queue: '+e.message;return-1}}

/* ---------- Hub data ---------- */
function apply(j){
  if(j.items){const tmp=S.items.filter(i=>i.pending&&!j.items.some(x=>x.id===i.id));S.items=[...tmp,...j.items];S.cats=j.cats;S.ver=j.ver;if(!S.cats.includes(S.cat))S.cat=S.cats[0]}
  render()}
function apiActionError(error,feature,action){
  return /Unknown action/i.test(error.message||'')
    ?`${feature} failed because the Apps Script URL configured in Sync Hub does not recognize "${action||'this action'}". Verify Settings → Connection uses the web app URL for the deployment you updated.`
    :error.message||'Unknown error'}
async function mutate(action,body,opt){   // optimistic: show the change now, reconcile with the server after
  if(opt){opt();render()}
  const my=++S.seq;S.busy++;
  try{const j=await api(action,body);if(my===S.seq)apply(j);return true}
  catch(e){toast(apiActionError(e,action==='bulkdel'?'Bulk Trash':'This action',action));if(opt){try{apply(await api('list'))}catch(x){}}return false}
  finally{S.busy--}}
async function poll(){
  if(S.busy||S.hold||S.authFail||document.hidden||!SET.connected)return;
  try{
    if(S.view==='drive'){const d=await api('dlist',{id:D.id,cur:D.id},{bg:true});if(S.busy)return;D.cache[d.id]=d;if(JSON.stringify(d)!==D.sig)setDrive(d)}
    else{const{ver}=await api('ping',{},{bg:true});await flush();if(S.busy)return;if(ver!==S.ver)apply(await api('list',{},{bg:true}))}
  }catch(e){if(/passcode|Too many/i.test(e.message))S.authFail=true}}
let idle=0;const bump=()=>{idle=0};['pointerdown','keydown','paste'].forEach(e=>addEventListener(e,bump,true));
(function loop(){poll();idle++;setTimeout(loop,idle<15?4000:idle<60?10000:30000)})();
document.addEventListener('visibilitychange',()=>{bump();poll()});addEventListener('focus',()=>{bump();poll()});
async function flush(){UP.resumeWaiting();const q=JSON.parse(localStorage.getItem('sh_q')||'[]');if(!Array.isArray(q))throw new Error('Pending sync queue is not a list');if(!q.length){paintSync();return}localStorage.removeItem('sh_q');paintSync();
  for(let i=0;i<q.length;i++){try{const before=new Set(S.items.map(x=>x.id));const{j}=q[i].type==='rich'?await addItem(q[i]):{j:await api('add',q[i])};keepUnfolded(j,before);apply(j)}catch(e){localStorage.setItem('sh_q',JSON.stringify(q.slice(i)));paintSync();return}}toast('Synced saved items',true);paintSync()}
function queue(text,cat,extra={}){const q=JSON.parse(localStorage.getItem('sh_q')||'[]');q.push({text,cat,...extra});localStorage.setItem('sh_q',JSON.stringify(q));paintSync()}

/* ---------- images / files: cached, max 3 downloads at once ---------- */
const blobs={},urls={};let fq=0;const fw=[];
const slot=()=>new Promise(r=>{fq<3?(fq++,r()):fw.push(r)});
const free=()=>{const n=fw.shift();n?n():fq--};
function loadBlob(fid){
  if(!blobs[fid])blobs[fid]=(async()=>{await slot();try{const r=await api('file',{fid},{quiet:true});return b64blob(r.b64,r.mime)}finally{free()}})().catch(e=>{delete blobs[fid];throw e});
  return blobs[fid]}
function loadUrl(it,thumb){
  if(it.local)return Promise.resolve(it.local);
  const id=thumb&&it.tid?it.tid:it.fid;
  if(!urls[id])urls[id]=loadBlob(id).then(b=>URL.createObjectURL(b)).catch(e=>{delete urls[id];throw e});
  return urls[id]}
const toPng=b=>new Promise(res=>{const i=new Image();i.onload=()=>{const c=el('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);c.toBlob(res,'image/png')};i.src=URL.createObjectURL(b)});
function makeThumb(f){return new Promise(res=>{const i=new Image();i.onload=()=>{const k=Math.min(1,480/i.width),c=el('canvas');c.width=Math.max(1,i.width*k);c.height=Math.max(1,i.height*k);c.getContext('2d').drawImage(i,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',.75).split(',')[1])};i.onerror=()=>res(null);i.src=URL.createObjectURL(f)})}

/* ---------- rendering ---------- */
function render(){
  renderSide();renderHead();
  $('#folders').hidden=S.view!=='folders';$('#hub').hidden=S.view!=='hub';$('#drive').hidden=S.view!=='drive';$('#trash').hidden=S.view!=='trash';$('#logs').hidden=S.view!=='logs';$('#activity').hidden=S.view!=='activity';document.querySelector('.scroll').classList.toggle('logs-mode',S.view==='logs');
  $('#toolbar').hidden=S.view!=='hub';$('#trash-toolbar').hidden=S.view!=='trash';$('#searchbox').hidden=S.view==='folders'||S.view==='logs'||S.view==='activity';
  if(S.view==='logs');else if(S.view==='activity')renderActivity();else if(S.view==='folders')renderFolders();else if(S.view==='drive')renderDrive();else if(S.view==='trash')renderTrash();else renderHub();
  if($('#viewer').open)paintVHead()}
const hubItems=c=>HI().filter(i=>i.cat===c&&!i.pending);
function renderHead(){
  const hub=S.view==='hub',n=hubItems(S.cat).length;
  $('#ptitle').textContent=hub?S.cat:S.view==='logs'?'Activity log':S.view==='drive'?'Drive':S.view==='trash'?'Trash':'Synced folders';
  $('#psub').textContent=hub?`Hub · ${n} item${n===1?'':'s'}`:S.view==='logs'?'Everything the app did, kept for the retention period you choose':S.view==='drive'?'Your Sync Hub folder on Google Drive':S.view==='trash'?`${S.trash.length} deleted item${S.trash.length===1?'':'s'} · kept for 30 days`:`${FS.length} folder${FS.length===1?'':'s'} mirrored to Drive`;
  $('#q').placeholder=S.view==='drive'?'Search this folder':hub?'Search or use hub:, type:, lang:, label:':S.view==='trash'?'Search trash or use hub:, type:, lang:, label:':'Search';
  $('#saved-searches').hidden=!hub;
  $('#hacts').replaceChildren(...(hub?[el('button',{class:'iconbtn',title:'Rename hub','aria-label':'Rename hub',onclick:()=>startRename(S.cat)},icon('edit',18)),el('button',{class:'iconbtn hub-more',title:'Hub options','aria-label':'Hub options',onclick:e=>showContextMenu(e,S.cat,hubMenuItems(S.cat))},icon('more',18))]:[]))}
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
  menu.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-menu.offsetHeight-8))+'px';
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
function renderSide(){
  if(S.renaming)return;          // don't wipe the box while a hub is being renamed
  $('#side').replaceChildren(
    el('div',{class:'logo'},el('span',{class:'mark'},el('img',{src:'assets/icon.png',alt:''})),el('span',{class:'brand'},'Sync Hub'),
      el('button',{class:'side-toggle',type:'button',title:S.sideCollapsed?'Expand sidebar':'Collapse sidebar','aria-label':S.sideCollapsed?'Expand sidebar':'Collapse sidebar','aria-expanded':String(!S.sideCollapsed),onclick:toggleSide},icon('panel',17))),
    el('div',{class:'side-scroll'},
      el('div',{class:'side-h'},el('span',{},'Hubs'),el('span',{class:'side-n'},S.cats.length),el('button',{class:'side-plus',type:'button',title:'New hub','aria-label':'New hub',onclick:newHub},icon('plus',14))),
      el('div',{class:'hctls'},hctl('group',HG,'hgrp','Group hubs by'),hctl('sort',HS,'hsrt','Sort hubs by')),
      el('div',{class:'cats'},...hubGroups().flatMap(g=>[g.h?el('div',{class:'hgroup'},g.h,el('small',{},g.list.length)):null,...g.list.map(x=>hubBtn(x.c))]),
        el('div',{class:'cat add',tabindex:0,title:'New hub',onclick:newHub,onkeydown:e=>e.key==='Enter'&&newHub()},icon('plus',14),el('span',{},'New hub'))),
      el('div',{class:'side-h'},el('span',{},'Library')),
      el('nav',{class:'nav'},viewBtn('drive','Drive','drive'),viewBtn('folders','Folders','fsync',FS.length),viewBtn('trash','Trash','trash',S.trash.length)),
      el('div',{class:'side-h'},el('span',{},'System')),
      el('nav',{class:'nav'},viewBtn('activity','Sync activity','sync',ACT.filter(a=>a.status==='failed').length||''),viewBtn('logs','Activity log','page'))),
    el('div',{class:'side-foot'},
      el('button',{class:'conn settings-shortcut'+(SET.connected?'':' off'),onclick:()=>openCfg(),title:'Settings (Ctrl+,)'},
        el('span',{class:'pulse-dot'}),
        el('span',{class:'txt'},el('b',{},'Settings'),el('small',{},SET.connected?'Connected · Google Drive':'Not connected')),icon('gear',16))));
  $('#side').classList.toggle('collapsed',S.sideCollapsed&&!MOBILE.matches)}
function viewBtn(v,l,ic,n){return el('button',{class:'navbtn'+(S.view===v?' on':''),title:l,onclick:()=>{if(v!=='hub')S.selected.clear();S.view=v;render();if(v==='drive')driveGo(D.id);if(v==='folders')desk.sync.list().then(x=>{FS=x;render()});if(v==='trash')loadTrash();if(v==='logs'){LOGS.follow=true;syncFollow();loadLogs()}}},icon(ic,18),el('span',{class:'nav-label'},l),n?el('span',{class:'n'},n):'')}
function openHub(c){S.view='hub';S.cat=c;S.type='all';S.q='';S.selected.clear();$('#q').value='';localStorage.setItem('sh_hub',c);render()}
/* ---- group / sort for the hub list ---- */
const HG={none:['No grouping','None'],act:['Last activity','Activity'],size:['With items or empty','Content']};
const HS={old:['Oldest first','Oldest'],new:['Newest first','Newest'],az:['Name A to Z','A–Z'],za:['Name Z to A','Z–A'],most:['Most items','Largest'],recent:['Recently active','Recent']};
function hubGroups(){
  const L=S.cats.map((c,i)=>{const it=hubItems(c);return{c,i,n:it.length,t:it.reduce((m,x)=>Math.max(m,x.ts||0),0)}});
  const num=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
  L.sort({old:(a,b)=>a.i-b.i,new:(a,b)=>b.i-a.i,az:(a,b)=>num(a.c,b.c),za:(a,b)=>num(b.c,a.c),most:(a,b)=>b.n-a.n||a.i-b.i,recent:(a,b)=>b.t-a.t||a.i-b.i}[S.hsrt]||((a,b)=>a.i-b.i));
  if(S.hgrp==='none')return[{h:null,list:L}];
  const act=S.hgrp==='act',key=x=>!x.n?'Empty':act?bucket({ts:x.t}):'With items';
  const order=act?['Today','Yesterday','This week','This month','Earlier','Empty']:['With items','Empty'];
  return order.map(h=>({h,list:L.filter(x=>key(x)===h)})).filter(g=>g.list.length)}
let MENU=null;
function closeMenu(){if(MENU){MENU.el.remove();MENU=null}}
function showContextMenu(e,title,items){
  if(e.target.closest('input,textarea,select,a'))return;
  e.preventDefault();e.stopPropagation();closeMenu();
  const menu=el('div',{class:'pop context-pop',role:'menu','aria-label':title},
    title?el('div',{class:'pop-h'},title):'',
    ...items.map(item=>item==='-'?el('div',{class:'pop-sep','aria-hidden':'true'}):
      el('button',{class:'pop-i'+(item.danger?' danger':''),role:'menuitem',onclick:e=>{const r=e.currentTarget.getBoundingClientRect();closeMenu();item.run(r)}},
        icon(item.icon,15),el('span',{class:'context-label'},item.label))));
  document.body.append(menu);
  const target=e.currentTarget.getBoundingClientRect();
  const x=e.clientX||target.left+16,y=e.clientY||target.top+16;
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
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
  menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
  MENU={el:menu,kind:'context'};
  menu.querySelector('.pop-i')?.focus()
}
function hctl(ic,opts,st,title){
  const dflt=st==='hgrp'?'none':'old',cur=S[st];
  return el('button',{class:'hctl'+(cur!==dflt?' on':''),title,'aria-label':title,'aria-haspopup':'menu',onclick:e=>{
      const b=e.currentTarget;if(MENU&&MENU.kind===st){closeMenu();return}
      closeMenu();
      const m=el('div',{class:'pop',role:'menu'},el('div',{class:'pop-h'},title),
        ...Object.entries(opts).map(([k,[l]])=>el('button',{class:'pop-i'+(k===cur?' on':''),role:'menuitemradio','aria-checked':k===cur,onclick:()=>{closeMenu();S[st]=k;localStorage.setItem('sh_'+st,k);renderSide()}},el('span',{},l),k===cur?icon('check',15):'')));
      document.body.append(m);const r=b.getBoundingClientRect();
      m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';m.style.top=(r.bottom+6)+'px';MENU={el:m,kind:st}},},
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
  let k=S.cats.length+1;while(S.cats.includes('Hub '+k))k++;
  const n='Hub '+k;mutate('addcat',{name:n},()=>{S.cats.push(n)});openHub(n);setTimeout(()=>$('#txt').focus(),50)}
function startRename(c){
  S.renaming=null;renderSide();
  const row=[...document.querySelectorAll('#side .cat[data-hub]')].find(r=>r.dataset.hub===c);if(!row)return;
  const inp=el('input',{class:'cat-in',value:c,spellcheck:'false','aria-label':'Hub name'});
  row.querySelector('.hn').replaceWith(inp);S.renaming=c;inp.focus();inp.select();
  let done=false;
  const end=ok=>{if(done)return;done=true;S.renaming=null;const n=inp.value.trim();renderSide();if(ok&&n&&n!==c)commitRename(c,n)};
  inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape'){e.preventDefault();end(false)}};
  inp.onblur=()=>end(true);inp.onclick=e=>e.stopPropagation();inp.ondblclick=e=>e.stopPropagation()}
function commitRename(c,n){
  if(S.cats.includes(n)){toast('A hub with that name already exists');return}
  const color=HUB_CUSTOM_COLORS[c];
  mutate('renamecat',{from:c,to:n},()=>{S.cats=S.cats.map(x=>x===c?n:x);S.items.forEach(i=>{if(i.cat===c)i.cat=n});if(S.cat===c)S.cat=n;localStorage.setItem('sh_hub',S.cat)})
    .then(ok=>{if(ok&&color){moveHubColor(c,n);render()}})
}
async function delHub(c){   // empty hubs vanish at once; a hub with items asks first
  if(S.cats.length<2)return;const n=hubItems(c).length;
  if(n&&!await ask({title:`Delete “${c}”?`,msg:`This hub and its ${n} active item${n===1?'':'s'} will be removed. Items already in Trash will stay there and restore to Misplaced.`,ok:'Delete',input:false,danger:true}))return;
  const i=S.cats.indexOf(c),next=S.cats[i+1]||S.cats[i-1];
  mutate('delcat',{name:c,purge:true},()=>{S.items=S.items.filter(x=>x.cat!==c);S.cats=S.cats.filter(x=>x!==c);if(S.cat===c)openHub(next)})}
const hubMenuItems=c=>[
  {label:'Open hub',icon:'hub',run:()=>openHub(c)},
  {label:'Rename',icon:'edit',run:()=>startRename(c)},
  {label:'Change color',icon:'palette',run:r=>showHubPalette(c,r)},
  ...(S.cats.length>1?['-',{label:'Delete hub',icon:'trash',danger:true,run:()=>delHub(c)}]:[])];
function hubBtn(c){
  const on=S.view==='hub'&&S.cat===c;
  return el('div',{class:'cat'+(on?' on':''),'data-hub':c,style:'--cc:'+catColor(c),tabindex:0,'aria-haspopup':'menu',title:S.sideCollapsed?c:'Double-click to rename',onclick:()=>openHub(c),ondblclick:()=>startRename(c),onkeydown:e=>e.key==='Enter'&&openHub(c),oncontextmenu:e=>showContextMenu(e,c,hubMenuItems(c))},
    el('i',{class:'dot'}),el('span',{class:'av','aria-hidden':'true'},(c.trim()[0]||'?').toUpperCase()),el('span',{class:'hn'},c),el('small',{},hubItems(c).length),
    S.cats.length>1?el('button',{class:'cx',title:'Delete hub','aria-label':'Delete hub',onclick:e=>{e.stopPropagation();delHub(c)}},icon('x',13)):'')}

const BUCKETS=['Pinned','Today','Yesterday','This week','This month','Earlier'];
function bucket(it){
  if(it.pinned)return 'Pinned';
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
  return S.grp==='none'?(a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||base(a,b):base}
const groupOf=it=>S.grp==='none'?'Items':it.pinned?'Pinned':S.grp==='type'?(isLinkItem(it)?'Links':it.type==='file'?'Files':it.type==='image'?'Images':'Text'):bucket(it);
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
  const fields=[it.text,it.name,it.comment,it.title,it.cat,it.mime].filter(Boolean).join('\n').toLowerCase();
  if(!query.terms.every(term=>fields.includes(term)))return false;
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
function renderHub(){
  const q=S.q.trim(),query=parseHubSearch(q),tm=(i,t)=>t==='all'||(t==='text'&&(i.type==='text'||i.type==='rich')&&!isLinkItem(i))||(t==='link'&&isLinkItem(i))||(t!=='text'&&t!=='link'&&i.type===t),scope=(query.filters.hub||S.allHubs)?HI():HI().filter(i=>i.cat===S.cat),base=scope.filter(i=>matchesHubSearch(i,query));
  const cnt=t=>base.filter(i=>tm(i,t)).length;
  $('#chips').replaceChildren(...[['all','All','hub'],['text','Text','text'],['link','Links','link'],['image','Images','image'],['file','Files','file']].map(([k,l,ic])=>el('button',{class:S.type===k?'on':'',onclick:()=>{S.type=k;S.selected.clear();render()}},icon(ic,14),l,el('small',{},cnt(k)))));
  const list=base.filter(i=>tm(i,S.type)).sort(sorter());
  $('#select-visible').onclick=()=>{if(list.length&&list.every(it=>S.selected.has(it.id)))list.forEach(it=>S.selected.delete(it.id));else list.forEach(it=>S.selected.add(it.id));render()};
  $('#select-visible').hidden=!list.length;
  $('#select-visible').textContent=list.length&&list.every(it=>S.selected.has(it.id))?'Clear selection':'Select visible';
  $('#trash-fold-all').onclick=()=>tFoldAll(true);$('#trash-unfold-all').onclick=()=>tFoldAll(false);$('#fold-all').onclick=()=>foldAll(true);$('#unfold-all').onclick=()=>foldAll(false);
  $('#fold-all').hidden=$('#unfold-all').hidden=!list.length;
  S.vis=list.map(i=>i.id);
  paintBulkBar(list.filter(it=>S.selected.has(it.id)));
  const els=[],seen=new Set(),catSig=S.cat,groups={};
  for(const it of list){
    const sig=JSON.stringify(it)+catSig+S.selected.has(it.id)+isFolded(it.id);let c=CE.get(it.id);
    if(!c||c.sig!==sig){c={sig,el:card(it)};CE.set(it.id,c)}
    seen.add(it.id);const g=groupOf(it);(groups[g]||(groups[g]=[])).push(c.el)}
  for(const k of [...CE.keys()])if(!seen.has(k))CE.delete(k);
  const order=S.grp==='none'?['Items']:S.grp==='type'?['Pinned','Links','Text','Images','Files']:S.srt==='old'?['Pinned',...BUCKETS.slice(1).reverse()]:BUCKETS;
  const secs=order.filter(b=>groups[b]).map(b=>el('section',{class:'sec'},S.grp==='none'?'':el('h3',{class:b==='Pinned'?'pin':''},b==='Pinned'?icon('pin',13):'',b,el('small',{},groups[b].length)),el('div',{class:'grid'},groups[b])));
  $('#grid').replaceChildren(...(secs.length?secs:[el('div',{class:'empty'},
    el('div',{class:'big'},icon(SET.connected?'hub':'gear',26)),
    SET.connected?(q||S.type!=='all'?[el('b',{},'No matches'),el('p',{},'Try a different search or filter.')]:[el('b',{},'Nothing here yet'),el('p',{},'Press Ctrl+V anywhere to save your clipboard, drop files onto the window, or type in the box above.')])
      :[el('b',{},'Connect your Google Drive'),el('p',{},'Open Settings and paste your Apps Script web app URL and passcode.'),el('button',{class:'pri',onclick:()=>openCfg()},'Open Settings')]  )]))}
function paintBulkBar(selected){
  const bar=$('#bulkbar');
  if(!selected.length){bar.hidden=true;bar.replaceChildren();return}
  const ids=selected.map(it=>it.id),allPinned=selected.every(it=>it.pinned);
  const attachments=[...new Map(selected.filter(it=>(it.type==='file'||it.type==='image')&&it.fid).map(it=>[it.fid,it])).values()];
  const move=el('select',{'aria-label':'Move selected items to hub',onchange:e=>{
    const cat=e.target.value;
    mutate('bulkupdate',{ids,patch:{cat}},()=>{selected.forEach(it=>{it.cat=cat});S.selected.clear()}).then(ok=>ok&&toast(`Moved ${ids.length} item${ids.length===1?'':'s'}`,true))
  }},el('option',{value:'',selected:true},'Choose hub…'),...S.cats.map(cat=>el('option',{value:cat},cat)));
  bar.hidden=false;
  bar.replaceChildren(
    el('div',{class:'bulkbar-summary'},
      el('span',{class:'bulkbar-count'},el('b',{},String(ids.length)),` item${ids.length===1?'':'s'} selected`),
      el('button',{class:'bulkbar-clear',onclick:()=>{S.selected.clear();render()}},'Clear selection')),
    el('label',{class:'bulkbar-move'},el('span',{},'Move to'),move),
    el('div',{class:'bulkbar-actions'},
      el('button',{onclick:()=>bulkCopy(ids)},icon('copy',14),'Copy text'),
      attachments.length?el('button',{onclick:()=>bulkDownload(ids)},icon('dl',14),`Download (${attachments.length})`):'',
      attachments.length?el('button',{class:'bulkbar-drive',title:'Move selected attachments into a Drive folder',onclick:()=>openDriveMovePicker(attachments)},icon('folder',14),`Move files (${attachments.length})`):'',
      el('button',{onclick:()=>mutate('bulkupdate',{ids,patch:{pinned:!allPinned}},()=>{selected.forEach(it=>{it.pinned=!allPinned});render()})},icon('pin',14),allPinned?'Unpin':'Pin'),
      el('button',{class:'del',onclick:async()=>{
      bulkSoftDel(ids)
      }},icon('trash',14),'Move to Trash'))
  )
}
async function loadTrash(){
  try{const result=await api('trashlist');S.trash=result.items||[];const ids=new Set(S.trash.map(it=>it.id));S.trashSelected=new Set([...S.trashSelected].filter(id=>ids.has(id)));render()}
  catch(e){toast('Could not load Trash: '+apiActionError(e,'Trash','trashlist'))}}
function renderTrash(){
  const selectedCount=S.trashSelected.size;
  $('#trash-purge-selected').disabled=!selectedCount;
  $('#trash-purge-selected-label').textContent=selectedCount?`Delete selected (${selectedCount})`:'Delete selected';
  $('#trash-purge-all').hidden=!S.trash.length;
  const query=parseHubSearch(S.q.trim()),matched=S.trash.filter(it=>matchesHubSearch(it,query));
  const types=[['all','All'],['snippets','Snippets'],['text','Text'],['link','Links'],['image','Images'],['file','Files']];
  const matchesType=(it,type)=>{
    if(type==='all')return true;
    if(type==='snippets')return it.type==='text'&&isSnippet(it.text||'');
    if(type==='text')return(it.type==='text'&&!isSnippet(it.text||'')||it.type==='rich')&&!isLinkItem(it);
    if(type==='link')return isLinkItem(it);
    return it.type===type
  };
  const count=type=>matched.filter(it=>matchesType(it,type)).length;
  $('#trash-chips').replaceChildren(...types.map(([type,name])=>el('button',{class:S.trashType===type?'on':'',onclick:()=>{S.trashType=type;localStorage.setItem('sh_trash_type',type);render()}},name,el('small',{},count(type)))));
  const items=matched.filter(it=>matchesType(it,S.trashType));
  const nameOf=it=>(it.comment||it.name||it.title||it.text||'').trim().split('\n')[0].toLowerCase();
  const sorters={
    new:(a,b)=>(b.deletedAt||0)-(a.deletedAt||0),
    old:(a,b)=>(a.deletedAt||0)-(b.deletedAt||0),
    az:(a,b)=>nameOf(a).localeCompare(nameOf(b),undefined,{numeric:true}),
    za:(a,b)=>nameOf(b).localeCompare(nameOf(a),undefined,{numeric:true})
  };
  items.sort(sorters[S.trashSort]||sorters.new);
  const typeName=it=>isLinkItem(it)?'Links':it.type==='image'?'Images':it.type==='file'?'Files':it.type==='rich'?'Rich text':isSnippet(it.text||'')?'Snippets':'Text';
  const deletedGroup=it=>{
    const age=Math.max(0,Math.floor((Date.now()-(it.deletedAt||Date.now()))/864e5));
    return age===0?'Today':age===1?'Yesterday':age<7?'This week':age<30?'This month':'Earlier'
  };
  const groupOf=it=>S.trashGroup==='hub'?(it.cat||'General'):S.trashGroup==='type'?typeName(it):S.trashGroup==='date'?deletedGroup(it):'Deleted items';
  const groupOrder=S.trashGroup==='date'?['Today','Yesterday','This week','This month','Earlier']:
    S.trashGroup==='type'?['Snippets','Text','Rich text','Links','Images','Files']:null;
  const grouped=new Map();
  items.forEach(it=>{const key=groupOf(it);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(it)});
  let groups=[...grouped.entries()];
  if(groupOrder)groups.sort((a,b)=>groupOrder.indexOf(a[0])-groupOrder.indexOf(b[0]));
  else if(S.trashGroup==='hub')groups.sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true}));
  const cards=groups.flatMap(([group,groupItems])=>[
    ...(S.trashGroup==='none'?[]:[el('h3',{class:'trash-group'},group,el('small',{},groupItems.length))]),
    el('div',{class:'grid'},...groupItems.map(trashCard))
  ]);
  $('#trash-fold-all').hidden=$('#trash-unfold-all').hidden=!items.length;
  $('#trash').replaceChildren(...(cards.length?cards:[el('div',{class:'empty'},
    el('div',{class:'big'},icon('trash',26)),
    el('b',{},S.trash.length?(S.q||S.trashType!=='all'?'No matching items':'No items in this filter'):'Trash is empty'),
    el('p',{},S.trash.length?'Try changing the search or filters.':'Deleted items stay here for 30 days and can be restored.'))]))
}
/* Trash fold state: same model as the hub (global default + per-item overrides), stored separately. */
const TFOLD=(()=>{try{const o=JSON.parse(localStorage.getItem('sh_trash_fold')||'{}');return{def:!!o.def,ov:o.ov&&typeof o.ov==='object'?o.ov:{}}}catch(e){return{def:false,ov:{}}}})();
const saveTFold=()=>{try{localStorage.setItem('sh_trash_fold',JSON.stringify(TFOLD))}catch(e){}};
const isTFolded=id=>Object.prototype.hasOwnProperty.call(TFOLD.ov,id)?!!TFOLD.ov[id]:TFOLD.def;
const setTFold=(id,v)=>{if(v===TFOLD.def)delete TFOLD.ov[id];else TFOLD.ov[id]=v;saveTFold()};
const tFoldAll=v=>{TFOLD.def=v;TFOLD.ov={};saveTFold();render()};
function trashCard(it){
  const title=trashTitle(it),folded=isTFolded(it.id);
  const days=Math.max(0,Math.ceil(((it.deletedAt||Date.now())+30*864e5-Date.now())/864e5));
  const linkItem=isLinkItem(it);
  let preview=null;
  if(!folded){
    if(it.type==='image'){
      preview=el('img',{class:'trash-image',alt:it.name||'Deleted image'});
      loadUrl(it,true).then(url=>preview.src=url).catch(()=>{preview.alt='Image preview unavailable'})
    }else if(it.type==='rich')preview=richNode(it.html||'', 'trash-rich');
    else if(it.type==='text')preview=snippetView(it.text||'',snippetMode(it),'card');
    else preview=el('div',{class:'file'},el('div',{class:'ftag'},ext(it.name)),el('div',{},el('b',{},it.name||'File'),el('span',{},fmtSize(it.size||0))));
  }
  const toggleFold=()=>{setTFold(it.id,!folded);render()};
  const check=el('input',{type:'checkbox','aria-label':'Select '+title,checked:S.trashSelected.has(it.id),onchange:e=>{
    if(e.target.checked)S.trashSelected.add(it.id);else S.trashSelected.delete(it.id);render()}});
  const head=el('div',{class:'chead',onclick:e=>{if(folded&&!e.target.closest('button,a,label,input,select'))toggleFold()}},
    el('button',{class:'fold-btn',type:'button',title:folded?'Unfold':'Fold','aria-label':folded?'Unfold':'Fold','aria-expanded':String(!folded),onclick:e=>{e.stopPropagation();toggleFold()}},icon('chev',14)),
    el('label',{class:'item-select',title:'Select item',onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},check),
    el('span',{class:'tbadge t-'+(linkItem?'link':it.type==='rich'?'text':it.type)},icon(linkItem?'link':TI[it.type],14)),
    el('span',{class:'tlabel',title},title),
    el('span',{class:'ago',title:'Deleted '+new Date(it.deletedAt||it.ts).toLocaleString()},ago(it.deletedAt||it.ts)),
    el('span',{class:'trash-chip',title:'Hub it was deleted from'},it.cat||'General'),
    el('span',{class:'trash-chip'+(days<=3?' warn':''),title:'Deleted permanently after 30 days'},`${days}d left`),
    folded?el('span',{class:'peekline'},foldLine(it)):el('span',{class:'sp'}));
  const bar=el('div',{class:'bar'},
    ib(it.type==='file'?'expand':'eye',it.type==='file'?'View file':'View',()=>openViewer(it,false,true)),
    it.type==='file'||it.type==='image'?ib('dl','Download',()=>download(it)):'',
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('up','Restore',()=>restoreTrashItem(it),'acc'));
  return el('div',{class:'item trash-item'+(folded?' folded':'')+(S.trashSelected.has(it.id)?' selected':'')},head,folded?'':el('div',{class:'body '+it.type},preview),bar)
}
function trashTitle(it){return it.comment||it.name||it.title||(it.text||'').trim().split('\n')[0]||'Untitled item'}
async function restoreTrashItem(it){
  try{
    const result=await api('restore',{id:it.id});
    const restored=result.items&&result.items.find(item=>item.id===it.id);
    S.trash=S.trash.filter(item=>item.id!==it.id);
    S.trashSelected.delete(it.id);
    apply(result);render();toast(restored&&restored.cat!==it.cat?`Restored to ${restored.cat}`:'Item restored',true)
  }catch(e){toast('Could not restore item: '+apiActionError(e,'Trash restore','restore'))}
}
let trashPurgeBusy=false,trashPurgeMode='selected';
function updateTrashPurgeSelection(syncCards){
  const list=$('#trash-purge-list'),checks=[...list.querySelectorAll('input[type="checkbox"]')],selected=checks.filter(check=>check.checked);
  const selectAll=$('#trash-purge-select-all');
  selectAll.checked=checks.length>0&&selected.length===checks.length;
  selectAll.indeterminate=selected.length>0&&selected.length<checks.length;
  $('#trash-purge-count').textContent=`${selected.length} of ${checks.length} selected`;
  const confirm=$('#trash-purge-confirm');
  confirm.disabled=!selected.length||trashPurgeBusy;
  confirm.textContent=trashPurgeBusy?'Deleting…':selected.length?`Permanently delete (${selected.length})`:'Permanently delete';
  if(syncCards&&trashPurgeMode==='selected'){
    checks.forEach(check=>{
      if(check.checked)S.trashSelected.add(check.value);else S.trashSelected.delete(check.value)
    });
    render()
  }
}
function openTrashPurgeDialog(all=false){
  if(trashPurgeBusy)return;
  trashPurgeMode=all?'all':'selected';
  const items=all?S.trash.slice():S.trash.filter(it=>S.trashSelected.has(it.id));
  if(!items.length){toast(all?'Trash is already empty':'Select items to permanently delete');return}
  const dialog=$('#trash-purge-dialog'),list=$('#trash-purge-list');
  $('#trash-purge-title').textContent=all?'Delete all items permanently?':'Delete selected items permanently?';
  $('#trash-purge-warning').textContent='This cannot be undone. Checked items and their associated Drive files will be permanently deleted.';
  $('#trash-purge-error').hidden=true;
  list.replaceChildren(...items.map(it=>el('label',{class:'trash-purge-row','data-purge-id':it.id},
    el('input',{type:'checkbox',value:it.id,checked:true,onchange:()=>updateTrashPurgeSelection(true)}),
    el('span',{class:'trash-purge-item'},
      el('b',{},trashTitle(it)),
      el('small',{},`${it.cat||'General'} · ${it.type==='file'?'File':it.type==='image'?'Image':it.type==='rich'?'Rich text':isSnippet(it.text||'')?'Snippet':'Text'} · deleted ${ago(it.deletedAt||it.ts)}`)))));
  $('#trash-purge-select-all').onchange=e=>{
    list.querySelectorAll('input[type="checkbox"]').forEach(check=>{check.checked=e.target.checked});
    updateTrashPurgeSelection(true)
  };
  $('#trash-purge-cancel').onclick=()=>{if(!trashPurgeBusy)dialog.close()};
  dialog.oncancel=e=>{if(trashPurgeBusy)e.preventDefault()};
  $('#trash-purge-confirm').onclick=async()=>{
    const ids=[...list.querySelectorAll('input[type="checkbox"]:checked')].map(check=>check.value);
    if(!ids.length||trashPurgeBusy)return;
    trashPurgeBusy=true;$('#trash-purge-cancel').disabled=true;$('#trash-purge-error').hidden=true;
    updateTrashPurgeSelection(false);
    const removed=[];
    try{
      for(let offset=0;offset<ids.length;offset+=200){
        const batch=ids.slice(offset,offset+200),result=await api('trashpurge',{ids:batch}),purged=result.purged;
        if(!Array.isArray(purged)||purged.length!==batch.length||batch.some(id=>!purged.includes(id)))throw new Error('The server did not confirm permanent deletion for every selected item.');
        const completed=new Set(purged);
        removed.push(...purged);
        S.trash=S.trash.filter(it=>!completed.has(it.id));
        S.trashSelected=new Set([...S.trashSelected].filter(id=>!completed.has(id)));
        [...list.children].forEach(row=>{if(completed.has(row.dataset.purgeId))row.remove()});
        render();updateTrashPurgeSelection(false)
      }
      dialog.close();toast(`Permanently deleted ${removed.length} item${removed.length===1?'':'s'}`,true)
    }catch(error){
      const detail=error&&error.message?error.message:String(error);
      $('#trash-purge-error').textContent=(removed.length?`Permanently deleted ${removed.length}. `:'Could not permanently delete items. ')+detail;
      $('#trash-purge-error').hidden=false;
      toast($('#trash-purge-error').textContent)
    }finally{
      trashPurgeBusy=false;$('#trash-purge-cancel').disabled=false;updateTrashPurgeSelection(false)
    }
  };
  dialog.showModal();updateTrashPurgeSelection(false)
}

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
  return el('div',{class:'file'},el('div',{class:'ftag'},ext(it.name)),el('div',{},el('b',{},it.name),el('span',{},fmtSize(it.size||0))))}
/* One-line summary shown on a folded card */
function foldLine(it){
  if(it.type==='file')return it.name+' · '+fmtSize(it.size||0);
  if(it.type==='image')return it.name||'Image';
  const raw=String(it.type==='rich'?(it.text||it.html||'').replace(/<[^>]+>/g,' '):it.text||''),lines=raw.split('\n').filter(l=>l.trim());
  const first=(lines[0]||'').replace(/\s+/g,' ').trim().slice(0,240);
  return first+(lines.length>1?'  ⏎ '+lines.length+' lines':'')}
/* ---- peek: hover a folded card to see everything without unfolding ---- */
let peekEl=null,peekTimer=0,peekFor=null;
function hidePeek(now){
  clearTimeout(peekTimer);
  const go=()=>{if(peekEl){peekEl.remove();peekEl=null;peekFor=null}};
  if(now)go();else peekTimer=setTimeout(go,140)}
function showPeek(it,anchor){
  clearTimeout(peekTimer);
  if(peekFor===it.id&&peekEl)return;
  peekTimer=setTimeout(()=>{
    if(peekEl)peekEl.remove();
    peekFor=it.id;
    const pop=el('div',{class:'peek',role:'tooltip',onmouseenter:()=>clearTimeout(peekTimer),onmouseleave:()=>hidePeek()},
      el('div',{class:'peek-h'},el('b',{},it.comment||kindOf2(it)),el('span',{},new Date(it.ts).toLocaleString())),
      el('div',{class:'peek-b'},cardContent(it,'card peek-view')));
    document.body.appendChild(pop);peekEl=pop;
    const r=anchor.getBoundingClientRect(),vw=innerWidth,vh=innerHeight,w=Math.min(620,vw-24);
    pop.style.width=w+'px';
    const h=pop.offsetHeight,below=vh-r.bottom-10,above=r.top-10,top=below>=Math.min(h,260)||below>=above?r.bottom+6:Math.max(8,r.top-h-6);
    pop.style.top=Math.max(8,Math.min(top,vh-Math.min(h,vh-16)-8))+'px';
    pop.style.left=Math.max(12,Math.min(r.left+28,vw-w-12))+'px';
    pop.style.maxHeight=Math.max(160,(top>r.top?below:above))+'px';
  },260)}
document.addEventListener('scroll',()=>hidePeek(true),true);
function card(it){
  let body,ct;
  const txt=it.type==='text',multi=txt&&isSnippet(it.text);   // logs, tables, code: keep columns, scroll sideways like Notion
  const folded=isFolded(it.id)&&!it.pending;
  if(!folded)body=cardContent(it);
  // single click copies (after a short wait, so a double click can open the editor instead)
  const box=folded?null:el('div',{class:'body '+it.type,onclick:e=>{if(it.pending||e.target.closest('a,textarea,button')||getSelection().toString())return;clearTimeout(ct);ct=setTimeout(()=>{it.type==='file'?download(it):copyItem(it,root)},230)}},body);
  const editable=txt||it.type==='rich';
  const previewable=it.type==='rich'||txt&&!!textDocumentKind(it.text);
  const linkItem=isLinkItem(it);
  const check=el('input',{type:'checkbox','aria-label':'Select '+(it.comment||it.name||kindOf2(it)),checked:S.selected.has(it.id),disabled:!!it.pending,onclick:e=>{
    const id=it.id;
    if(e.shiftKey&&S.anchor&&S.vis){const a=S.vis.indexOf(S.anchor),b=S.vis.indexOf(id);if(a>-1&&b>-1){const[lo,hi]=a<b?[a,b]:[b,a];S.vis.slice(lo,hi+1).forEach(x=>S.selected.add(x));S.anchor=id;render();return}}
    S.anchor=id;e.target.checked?S.selected.add(id):S.selected.delete(id);render()
  }});
  const toggleFold=()=>{hidePeek(true);setFold(it.id,!folded);render()};
  const head=el('div',{class:'chead',onclick:e=>{if(folded&&!e.target.closest('button,a,label,input,select'))toggleFold()}},
    it.pending?'':el('button',{class:'fold-btn',type:'button',title:folded?'Unfold':'Fold','aria-label':folded?'Unfold':'Fold','aria-expanded':String(!folded),onclick:e=>{e.stopPropagation();toggleFold()}},icon('chev',14)),
    el('label',{class:'item-select',title:'Select item',onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},check),
    el('span',{class:'tbadge t-'+(linkItem?'link':it.type==='rich'?'text':it.type)},icon(linkItem?'link':TI[it.type],14)),
    el('span',{class:'tlabel'},it.comment||kindOf2(it)),
    el('span',{class:'ago','data-ts':it.ts,title:new Date(it.ts).toLocaleString()},it.pending?(it.pct!=null?it.pct+'%':'saving…'):ago(it.ts)),
    folded?el('span',{class:'peekline'},foldLine(it)):el('span',{class:'sp'}),
    '');
  const bar=el('div',{class:'bar'},
    it.type!=='file'?ib('copy','Copy',()=>copyItem(it,root),'acc'):'',
    editable?ib(previewable?'expand':'edit',previewable?'Preview':'Edit',()=>openViewer(it,!previewable)):'',
    it.type==='image'?ib('expand','Expand',()=>lightbox(it)):'',
    !editable?ib('dl','Download',()=>download(it)):'',
    it.type==='file'||it.type==='image'?ib('folder','Move to Drive folder',()=>openDriveMovePicker(it)):'',
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('pin',it.pinned?'Unpin':'Pin',()=>mutate('update',{id:it.id,patch:{pinned:!it.pinned}},()=>{it.pinned=!it.pinned}),it.pinned?'on':''),
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('trash','Move to Trash',()=>softDel(it),'del'));
  const root=el('div',{class:'item'+(folded?' folded':'')+(multi||(editable&&(it.text||'').length>140)?' wide':'')+(it.pinned?' pinned':'')+(it.pending?' pending':''),'aria-haspopup':'menu'},head,box||'',it.pending?'':bar,it.pending&&it.pct!=null?el('div',{class:'ring',style:'--p:'+it.pct,role:'progressbar','aria-label':'Uploading','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(it.pct)},it.pct+'%'):'');
  if(folded){
    const nameEl=root.querySelector('.tlabel');   // peek only while the pointer is on the snippet's name
    if(nameEl){nameEl.classList.add('peekable');
      nameEl.addEventListener('mouseenter',()=>{if(peekOn()&&canHover())showPeek(it,root)});
      nameEl.addEventListener('mouseleave',()=>hidePeek())}
    root.addEventListener('focusin',e=>{if(peekOn()&&e.target.matches('.fold-btn'))showPeek(it,root)});
    root.addEventListener('focusout',()=>hidePeek())}
  /* Drag by the card header onto a hub in the sidebar to move it (drags every selected item if this one is selected). */
  if(!it.pending){
    head.addEventListener('mousedown',e=>{if(e.button===0&&!e.target.closest('button,input,label,a,select'))root.draggable=true});
    root.addEventListener('mouseup',()=>{root.draggable=false});
    root.addEventListener('dragstart',e=>{
      if(!root.draggable)return;
      const ids=S.selected.has(it.id)?[...S.selected]:[it.id];
      e.dataTransfer.setData(HUB_DRAG_MIME,JSON.stringify(ids));e.dataTransfer.effectAllowed='move';
      const n=ids.length,ghost=el('div',{class:'hub-drag-ghost'},icon(TI[it.type]||'text',14),n>1?`${n} items`:(it.comment||kindOf2(it)));
      document.body.append(ghost);e.dataTransfer.setDragImage(ghost,14,14);setTimeout(()=>ghost.remove(),0);
      hidePeek(true);root.classList.add('dragging');document.body.classList.add('hub-dnd')});
    root.addEventListener('dragend',()=>{root.draggable=false;root.classList.remove('dragging');document.body.classList.remove('hub-dnd');document.querySelectorAll('#side .cat.drop-target').forEach(x=>x.classList.remove('drop-target'))})}
  root.addEventListener('contextmenu',e=>{
    if(it.pending)return;
    const actions=it.type==='file'
      ?[{label:'Preview',icon:'expand',run:()=>openViewer(it,true)},{label:'Download',icon:'dl',run:()=>download(it)}]
      :it.type==='image'
        ?[{label:'Preview',icon:'expand',run:()=>lightbox(it)},{label:'Copy image',icon:'copy',run:()=>copyItem(it,root)},{label:'Download',icon:'dl',run:()=>download(it)}]
        :it.type==='rich'
          ?[{label:'Preview',icon:'expand',run:()=>openViewer(it,false)},{label:'Edit HTML',icon:'edit',run:()=>openViewer(it,true)},{label:'Copy',icon:'copy',run:()=>copyItem(it,root)}]
          :textDocumentKind(it.text)
            ?[{label:'Preview',icon:'expand',run:()=>openViewer(it,false)},{label:'Edit source',icon:'edit',run:()=>openViewer(it,true)},{label:'Copy',icon:'copy',run:()=>copyItem(it,root)}]
          :[{label:'Copy',icon:'copy',run:()=>copyItem(it,root)},{label:'Edit',icon:'edit',run:()=>openViewer(it,true)}];
    if(it.type==='file'||it.type==='image')actions.push('-',{label:'Move to Drive folder…',icon:'folder',run:()=>openDriveMovePicker(it)});
    if(it.type==='text'||it.type==='rich')actions.push('-',{label:it.comment?'Edit comment':'Add comment',icon:'edit',run:async()=>{
      const comment=await ask({title:it.comment?'Edit snippet comment':'Add snippet comment',label:'Comment or label',value:it.comment||'',ok:'Save'});
      if(comment!==null)mutate('update',{id:it.id,patch:{comment}},()=>{it.comment=comment});
    }});
    actions.push('-',{label:it.pinned?'Unpin':'Pin',icon:'pin',run:()=>mutate('update',{id:it.id,patch:{pinned:!it.pinned}},()=>{it.pinned=!it.pinned})},'-',{label:'Delete',icon:'trash',danger:true,run:()=>softDel(it)});
    showContextMenu(e,it.name||kindOf2(it),actions);
  });
  root.addEventListener('dblclick',e=>{if(it.pending||e.target.closest('a,button,select,label'))return;clearTimeout(ct);getSelection().removeAllRanges();openViewer(it,false)});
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
  if(text.length>30000)return linkify(text);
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
  select.title=`Auto-detected language: ${detected}`
}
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
function fitCodePane(box,dialog){
  if(!box||!box.isConnected||!box.offsetParent)return;
  const sc=box.querySelector(PANE_SCROLLER),gut=box.querySelector('.hl-gutter,.snippet-gutter,.preview-gutter'),pre=box.querySelector('.hl');
  if(!sc)return;
  const boxCss=getComputedStyle(box),sbs=parseFloat(boxCss.getPropertyValue('--sbsize'))||11;
  const scCss=getComputedStyle(sc),lh=parseFloat(scCss.lineHeight)||22,pad=parseFloat(scCss.paddingTop)+parseFloat(scCss.paddingBottom);
  const border=parseFloat(boxCss.borderTopWidth)+parseFloat(boxCss.borderBottomWidth);
  const lines=sc.tagName==='TEXTAREA'?sc.value.split('\n').length:gut?gut.textContent.split('\n').length:1;
  let cap=PANE_MAX;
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
function lightbox(it){const o=el('div',{id:'lb',onclick:()=>o.remove()},el('img'));document.body.append(o);loadUrl(it).then(u=>o.firstChild.src=u)}
function softDel(it){
  const i=S.items.findIndex(item=>item.id===it.id);if(i<0)return;const deleted=S.items[i];S.items.splice(i,1);S.hold++;render();
  const t=$('#toast');let tm;const done=()=>{t.classList.remove('show');t.style.pointerEvents='';S.hold--};
  clearTimeout(toast.t);
  t.replaceChildren('Moved to Trash',el('button',{onclick:()=>{clearTimeout(tm);done();if(!S.items.some(item=>item.id===deleted.id))S.items.splice(Math.min(i,S.items.length),0,deleted);render()}},'Undo'));
  t.classList.add('show');t.style.pointerEvents='auto';
  tm=setTimeout(async()=>{
    done();
    const ok=await mutate('del',{id:deleted.id});
    if(ok){
      S.trash=[{...deleted,deletedAt:Date.now()},...S.trash.filter(item=>item.id!==deleted.id)];
    }else if(!S.items.some(item=>item.id===deleted.id)){
      S.items.splice(Math.min(i,S.items.length),0,deleted);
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
const catNow=()=>S.cat;
async function saveText(t){
  const box=$('#txt'),commentBox=$('#snippet-comment'),fromBox=t===undefined;if(fromBox)t=box.value;if(!t||!t.trim())return;
  const comment=commentBox.value.trim();
  if(fromBox){box.value='';composerEditor.paint();updateComposerLanguage('');commentBox.value='';resizeComposer()}
  const cat=catNow(),tmp={id:'tmp'+Math.random(),type:'text',text:t,cat,ts:Date.now(),pending:true};
  if(comment)tmp.comment=comment;
  S.items.unshift(tmp);render();
  S.busy++;try{const before=new Set(S.items.map(i=>i.id));const j=await api('add',{text:t,cat,comment});S.items=S.items.filter(i=>i!==tmp);keepUnfolded(j,before);apply(j);toast('Saved to Hub',true)}
  catch(e){S.items=S.items.filter(i=>i!==tmp);render();queue(t,cat,{comment});toast('Offline. Kept safe and will sync when back.')}finally{S.busy--}}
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
async function saveRich(html,text){
  const clean=cleanHtml(html);
  if(!text||!text.trim())text=richPlainText(clean);
  if(!clean.trim())return saveText(text);
  if(clean.length>500000){toast('Too large to keep formatting. Saved as plain text.');return saveText(text)}
  const comment=$('#snippet-comment').value.trim();
  $('#snippet-comment').value='';
  const cat=catNow(),tmp={id:'tmp'+Math.random(),type:'rich',html:clean,text,cat,ts:Date.now(),pending:true};
  if(comment)tmp.comment=comment;
  S.items.unshift(tmp);render();S.busy++;
  try{const{j}=await addItem({type:'rich',html:clean,text,cat,comment});S.items=S.items.filter(i=>i!==tmp);apply(j);toast('Saved to Hub',true)}
  catch(e){S.items=S.items.filter(i=>i!==tmp);render();queue(text,cat,{type:'rich',html:clean,comment});toast('Offline. Kept safe and will sync when back.')}finally{S.busy--}}
async function uploadFiles(files){
  if(S.view==='drive')return driveUpload(files);
  const cat=catNow();
  for(const f of files){
    const name=f.name&&f.name!=='image.png'?f.name:`pasted-${stamp()}.${(f.type.split('/')[1]||'bin').split('+')[0]}`;
    const tmp={id:'tmp'+Math.random(),type:f.type.startsWith('image/')?'image':'file',name,size:f.size,cat,ts:Date.now(),pending:true,local:URL.createObjectURL(f)};
    S.items.unshift(tmp);render();
    UP.add({file:f,name,kind:'hub',cat,tmpId:tmp.id})}}
async function pasteClipboard(){
  const c=await desk.clipRead();
  const code=codeClipboardText(c.html,c.text);
  if(code!==null)return saveText(code);
  if(c.html&&isRich(c.html))return saveRich(c.html,c.text||'');
  if(c.text)return saveText(c.text);
  if(c.png)return uploadFiles([new File([b64blob(c.png,'image/png')],'image.png',{type:'image/png'})]);
  toast('Clipboard is empty')}
const copyNewest=()=>{const it=HI().find(i=>!i.pending&&i.type!=='file');if(it)copyItem(it);else toast('Nothing to copy yet')};

function resizeComposer(){
  const box=$('#txt');
  const editor=box.closest('.hlbox');
  box.style.height='auto';
  editor.style.height='auto';
  const maxHeight=Math.max(64,Math.floor(window.innerHeight/2)-120);
  const height=Math.min(Math.max(box.scrollHeight,64),maxHeight);
  box.style.height=height+'px';
  editor.style.height=height+'px'}
function updateComposerLanguage(text){
  const language=sourceLanguage(text);
  $('#composer-language').textContent=text.trim()?'Detected '+languageLabel(language):''}
const originalComposer=$('#txt'),composerEditor=hlEditor('',{
  highlightText:text=>snippetHighlight(text,'auto'),
  lineNumbers:true,
  onInput:text=>{resizeComposer();updateComposerLanguage(text)}
});
composerEditor.ta.id='txt';
composerEditor.ta.setAttribute('aria-label','Text to save');
const desktopPlaceholder=originalComposer.placeholder,setPlaceholder=()=>{composerEditor.ta.placeholder=MOBILE.matches?'Type or paste a snippet…':desktopPlaceholder};
setPlaceholder();MOBILE.addEventListener('change',()=>{setPlaceholder();renderSide();resizeComposer()});
originalComposer.replaceWith(composerEditor.root);
window.addEventListener('resize',resizeComposer);
$('#grp').value=S.grp;$('#srt').value=S.srt;
$('#grp').onchange=e=>{S.grp=e.target.value;localStorage.setItem('sh_grp',S.grp);render()};
$('#srt').onchange=e=>{S.srt=e.target.value;localStorage.setItem('sh_srt',S.srt);render()};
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
$('#hub-export').onclick=exportHubArchive;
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
  if(files.length){e.preventDefault();uploadFiles(files);return}
  if(inBox)return;   // normal paste inside a text box
  const t=e.clipboardData.getData('text');
  if(t&&t.trim()){e.preventDefault();saveText(t)}});
let dc=0;
const fromOutside=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files');
addEventListener('dragenter',e=>{if(!fromOutside(e))return;e.preventDefault();dc++;document.body.classList.add('dragging')});
addEventListener('dragleave',e=>{if(!fromOutside(e))return;if(--dc<=0){dc=0;document.body.classList.remove('dragging')}});
const HUB_DRAG_MIME='application/x-synchub-items';
/* Sidebar hubs accept dragged snippets. */
(()=>{const side=document.getElementById('side');if(!side)return;
  const hubOf=e=>{const r=e.target.closest&&e.target.closest('.cat[data-hub]');return r&&[...e.dataTransfer.types].includes(HUB_DRAG_MIME)?r:null};
  side.addEventListener('dragover',e=>{const r=hubOf(e);if(!r)return;e.preventDefault();e.dataTransfer.dropEffect=r.dataset.hub===S.cat?'none':'move';
    side.querySelectorAll('.cat.drop-target').forEach(x=>x!==r&&x.classList.remove('drop-target'));if(r.dataset.hub!==S.cat)r.classList.add('drop-target')});
  side.addEventListener('dragleave',e=>{const r=e.target.closest&&e.target.closest('.cat[data-hub]');if(r&&!r.contains(e.relatedTarget))r.classList.remove('drop-target')});
  side.addEventListener('drop',e=>{const r=hubOf(e);if(!r)return;e.preventDefault();e.stopPropagation();r.classList.remove('drop-target');document.body.classList.remove('hub-dnd');
    let ids=[];try{ids=JSON.parse(e.dataTransfer.getData(HUB_DRAG_MIME))}catch(x){return}
    const cat=r.dataset.hub,items=S.items.filter(x=>ids.includes(x.id)&&x.cat!==cat&&!x.pending);if(!items.length)return;
    const done=()=>{items.forEach(x=>{x.cat=cat;S.selected.delete(x.id)})};
    const req=items.length===1?mutate('update',{id:items[0].id,patch:{cat}},done):mutate('bulkupdate',{ids:items.map(x=>x.id),patch:{cat}},done);
    req.then(ok=>ok&&toast(`Moved ${items.length===1?'1 item':items.length+' items'} to ${cat}`,true))})})();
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
  if(edit)edit.hidden=previewText===null||isDocument||S.view!=='drive';
  const save=previewHeader.querySelector('.preview-save');
  if(save)save.hidden=!previewEditing||S.view!=='drive';
  const cancel=previewHeader.querySelector('.preview-cancel');
  if(cancel)cancel.hidden=!previewEditing||isDocument;
}
function setPreviewEditing(editing){
  if(!previewHeader||!previewFile||previewText===null)return;
  const body=previewDialog.querySelector('.preview-body'),scroll=paneScroll(body);   // remember where you were looking
  previewEditing=editing;
  if(editing){
    const editor=hlEditor(previewText,{
      onSave:S.view==='drive'?saveDrivePreview:null,
      highlightText:text=>snippetHighlight(text,previewMode,previewFile.name,previewMime),
      lineNumbers:true,fit:true
    });
    previewEditor=editor;
    editor.ta.addEventListener('input',()=>{updatePreviewControls();fitPreview()});
    editor.ta.classList.add('preview-edit-ta');
    editor.ta.setAttribute('aria-label','File contents');
    if(S.view!=='drive')editor.ta.readOnly=true;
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
    const ok=await driveMut('dwrite',{id:previewFile.id,text});
    if(!ok)return;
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
  previewFile=file;previewText=null;previewMime='';previewEditing=false;previewMode='auto';previewDisplay='preview';previewEditor=null;
  previewDialog.classList.remove('content-sized');
  const token=++previewToken;
  const head=el('div',{class:'vhead'},el('span',{class:'tbadge t-file'},icon('file',14)),
    el('b',{class:'vkind',title:file.name},file.name),el('span',{class:'sp'}),
    el('div',{class:'vacts'},
      el('div',{class:'seg preview-switch',hidden:true,'role':'group','aria-label':'Document view'},
        el('button',{class:'preview-html-tab',onclick:()=>setDocumentFileView('preview')},'Preview'),
        el('button',{class:'preview-code-tab',onclick:()=>setDocumentFileView('code')},'Code')),
      el('label',{class:'snippet-mode preview-language',hidden:true},'Language',el('select',{
        'aria-label':'Language (auto-detect or override)',
        onchange:e=>{previewMode=e.target.value;if(previewEditing&&previewEditor){previewEditor.paint();updatePreviewControls()}else if(previewText!==null)showPreviewText(previewText,previewFile,previewMime)}
      },...languageOptions('auto','',''))),
      el('button',{class:'vib preview-copy',title:'Copy','aria-label':'Copy',hidden:true,onclick:copyPreview},icon('copy',18)),
      el('button',{class:'vib preview-edit',title:'Edit','aria-label':'Edit',hidden:true,onclick:()=>setPreviewEditing(true)},icon('edit',18)),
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
        }else if(mime.startsWith('audio/')||mime.startsWith('video/')){
          previewUrl=URL.createObjectURL(blob);
          body.replaceChildren(el(mime.startsWith('audio/')?'audio':'video',{class:'preview-media',src:previewUrl,controls:true}));
        }else body.replaceChildren(previewEmpty('Preview is not available for this file type.','Use Download to open it in a compatible app.'));
      }
    }catch(e){if(token===previewToken)body.replaceChildren(previewEmpty('Could not preview this file.',e.message))}
  })()}
function openViewer(it,edit=false,readOnly=false){
  if(it.pending)return;
  if(it.type==='file'){openFilePreview({id:it.fid,name:it.name,mime:it.mime,size:it.size});return}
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
  const lang=!VM.readOnly&&(it.type==='text'&&(isSnippet(it.text)||contentPreview&&VM.contentMode==='code')||it.type==='rich'&&VM.contentMode==='code')?el('label',{class:'snippet-mode'},'Language',el('select',{
    'aria-label':'Language (auto-detect or override)',
    onchange:e=>{const mode=e.target.value;mutate('update',{id:it.id,patch:{lang:mode}},()=>{it.lang=mode;paintVHead();if(VM.editing)VM.paint();else paintVBody()})}
  },...languageOptions(langMode,VM.editing&&VM.ta?VM.ta.value:languageText,languageName,languageMime))):'';
  const comment=(it.type==='text'||it.type==='rich')?VM.readOnly
    ?it.comment?el('span',{class:'vchip'},it.comment):''
    :el('input',{class:'snippet-comment-box',type:'text',maxlength:'120',value:it.comment||'',placeholder:'Comment or label','aria-label':'Snippet comment or label',onchange:e=>{
    const comment=e.target.value.trim();
    mutate('update',{id:it.id,patch:{comment}},()=>{it.comment=comment});
  }}):'';
  const category=VM.readOnly?el('span',{class:'vchip'},it.cat||'General'):catPill(it);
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
      VM.readOnly?'':act('pin',it.pinned?'Unpin':'Pin',()=>mutate('update',{id:it.id,patch:{pinned:!it.pinned}},()=>{it.pinned=!it.pinned}),it.pinned?'on':''),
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
    if(VM.editing){const h=hlEditor(it.text,{onSave:finishEdit,highlightText:t=>snippetHighlight(t,snippetMode(it)),lineNumbers:true,fit:true});VM.ta=h.ta;VM.paint=h.paint;h.ta.addEventListener('input',()=>{fitViewer();refreshViewerLanguage(h.ta.value)});b.append(h.root)}
    else if(kind==='markdown')b.append(markdownPreviewNode(it.text));
    else if(kind==='html')b.append(richNode(it.text,'vrich'));
    else if(multi)b.append(snippetView(it.text,snippetMode(it),'viewer'));
    else b.append(snippetView(it.text,snippetMode(it),'viewer',highlight(it.text)))}
  else if(it.type==='rich'){
    if(VM.editing){const h=hlEditor(it.html||'',{onSave:finishEdit,highlightText:t=>snippetHighlight(t,snippetMode(it),'snippet.html','text/html'),lineNumbers:true,fit:true});VM.ta=h.ta;VM.paint=h.paint;VM.ta.setAttribute('aria-label','Rich text HTML source');h.ta.addEventListener('input',()=>{fitViewer();refreshViewerLanguage(h.ta.value)});b.append(h.root)}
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

/* ---------- Drive view ---------- */
function setDrive(d){D.data=d;D.id=d.id;if(!D.rootId)D.rootId=d.path[0]&&d.path[0].id;D.cache[d.id]=d;D.sig=JSON.stringify(d);render()}
async function driveGo(id,name){   // shows the cached folder (or a skeleton) at once, then refreshes in the background
  const key=id||D.rootId,c=key&&D.cache[key];
  if(key!==D.id)D.selected.clear();
  if(c){D.data=c;D.id=c.id;D.sig=JSON.stringify(c)}
  else{const base=D.data?D.data.path:[],i=base.findIndex(p=>p.id===id);
    D.data={id,path:i>-1?base.slice(0,i+1):name?[...base,{id,name}]:base,folders:[],files:[],loading:true};D.id=id}
  render();
  const my=++S.dseq;S.busy++;
  try{const d=await api('dlist',{id,cur:id});D.cache[d.id]=d;if(my===S.dseq)setDrive(d)}
  catch(e){toast(e.message);if(D.data&&D.data.loading){D.data.loading=false;render()}}
  finally{S.busy--}}
async function driveMut(action,body,opt){
  if(!D.data)return false;
  if(opt){opt(D.data);D.cache[D.id]=D.data;render()}
  const my=++S.dseq,cur=D.id;S.busy++;
  try{const d=await api(action,{...body,cur});D.cache[d.id]=d;if(my===S.dseq&&D.id===cur)setDrive(d);return true}
  catch(e){toast(e.message);driveGo(cur);return false}
  finally{S.busy--}}
const MOVE_PICKER={items:[],data:null,targetId:null,loading:false,moving:false,progress:{current:0,total:0},error:'',locations:{},locationLoading:false,locationError:'',seq:0,locationSeq:0};
const MOVE_ATTACHMENT_MIME='application/x-sync-hub-attachment';
function renderDriveMovePicker(){
  const {items,data,loading,moving,error,locations,locationLoading,locationError}=MOVE_PICKER;
  const list=$('#drive-move-folders'),crumbs=$('#drive-move-crumbs'),sources=$('#drive-move-sources'),button=$('#drive-move-here');
  $('#drive-move-title').textContent=items.length>1?'Move Hub attachments':'Move Hub attachment';
  $('#drive-move-description').textContent=items.length>1
    ?`Choose a destination for ${items.length} attachments. They will remain linked to their Hub items.`
    :items.length?`Choose a destination for “${items[0].name||'attachment'}”. It will remain linked to its Hub item.`:'';
  sources.replaceChildren(...items.map(it=>{
    const location=locations[it.fid];
    return el('div',{class:'drive-move-source',draggable:'true',title:'Drag this attachment onto a folder to move it there',
      ondragstart:e=>{e.dataTransfer.setData(MOVE_ATTACHMENT_MIME,it.fid);e.dataTransfer.effectAllowed='move'}},
      icon(it.type==='image'?'image':'file',15),
      el('span',{class:'drive-move-source-name'},it.name||'Untitled attachment'),
      el('small',{},Array.isArray(location)?location.join(' / '):locationLoading?'Checking location…':'Location unavailable'))
  }));
  if(locationError)sources.append(el('div',{class:'drive-location-error'},locationError,
    el('button',{type:'button',disabled:locationLoading||moving,onclick:loadDriveMoveLocations},'Retry')));
  $('#drive-move-error').textContent=error;
  $('#drive-move-error').hidden=!error;
  if(data){
    crumbs.replaceChildren(...data.path.flatMap((part,index)=>[
      ...(index?[el('i',{},'/')]:[]),
      el('button',{type:'button',class:index===data.path.length-1?'cur':'',disabled:loading||moving,'aria-current':index===data.path.length-1?'page':false,onclick:()=>loadDriveMoveFolder(part.id)},part.name)
    ]));
    const folders=data.folders.slice().sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    list.replaceChildren(...(folders.length?folders.map(folder=>el('button',{type:'button',class:'drive-move-folder',disabled:loading||moving,
      onclick:()=>loadDriveMoveFolder(folder.id),
      ondragover:e=>{if([...e.dataTransfer.types].includes(MOVE_ATTACHMENT_MIME)){e.preventDefault();e.dataTransfer.dropEffect='move';e.currentTarget.classList.add('drop-target')}},
      ondragleave:e=>e.currentTarget.classList.remove('drop-target'),
      ondrop:e=>{
        e.preventDefault();e.stopPropagation();e.currentTarget.classList.remove('drop-target');
        const fid=e.dataTransfer.getData(MOVE_ATTACHMENT_MIME),dragged=MOVE_PICKER.items.filter(item=>item.fid===fid);
        if(dragged.length)moveHubAttachmentsTo(dragged,{id:folder.id,path:[...data.path,{id:folder.id,name:folder.name}]})
      }},
      icon('folder',16),el('span',{},folder.name),el('small',{},'Drop to move'),icon('chev',14))):[el('div',{class:'drive-move-empty'},`No subfolders here. Use “Move here” to move ${items.length>1?'these attachments':'this attachment'} into this folder.`)]))
  }else{
    crumbs.replaceChildren();
    list.replaceChildren(error
      ?el('div',{class:'drive-move-empty'},'Could not load folders.',el('button',{type:'button',disabled:loading||moving,onclick:()=>loadDriveMoveFolder(MOVE_PICKER.targetId)},'Try again'))
      :el('div',{class:'drive-move-empty'},loading?'Loading Drive folders…':'Choose a destination folder.'));
  }
  button.disabled=!data||loading||moving;
  button.textContent=moving?`Moving ${MOVE_PICKER.progress.current}/${MOVE_PICKER.progress.total}…`:data?`Move ${items.length>1?'all here':'here'}: ${data.path[data.path.length-1].name}`:'Move here'
}
async function loadDriveMoveFolder(id){
  if(MOVE_PICKER.loading||MOVE_PICKER.moving)return;
  const seq=++MOVE_PICKER.seq;
  MOVE_PICKER.targetId=id||null;MOVE_PICKER.data=null;MOVE_PICKER.error='';MOVE_PICKER.loading=true;renderDriveMovePicker();
  try{
    const data=await api('dlist',id?{cur:id}:{});
    if(seq===MOVE_PICKER.seq)MOVE_PICKER.data=data
  }catch(error){if(seq===MOVE_PICKER.seq)MOVE_PICKER.error=error.message||'Could not load Drive folders'}
  finally{if(seq===MOVE_PICKER.seq){MOVE_PICKER.loading=false;renderDriveMovePicker()}}
}
async function loadDriveMoveLocations(){
  if(MOVE_PICKER.locationLoading||!MOVE_PICKER.items.length)return;
  const seq=++MOVE_PICKER.locationSeq,ids=MOVE_PICKER.items.map(it=>it.fid);
  MOVE_PICKER.locationLoading=true;MOVE_PICKER.locationError='';renderDriveMovePicker();
  const locations={};
  try{
    for(let offset=0;offset<ids.length;offset+=100){
      const result=await api('dpaths',{ids:ids.slice(offset,offset+100),cur:D.rootId});
      Object.assign(locations,result.locations||{});
    }
    if(seq===MOVE_PICKER.locationSeq)MOVE_PICKER.locations=locations;
  }catch(error){
    if(seq===MOVE_PICKER.locationSeq){
      MOVE_PICKER.locations=locations;
      MOVE_PICKER.locationError='Could not load current Drive locations: '+(error.message||String(error))
    }
  }
  finally{if(seq===MOVE_PICKER.locationSeq){MOVE_PICKER.locationLoading=false;renderDriveMovePicker()}}
}
function openDriveMovePicker(selection){
  const items=Array.isArray(selection)?selection:[selection],seen=new Set(),attachments=[];
  items.forEach(it=>{
    if(it&&it.fid&&(it.type==='file'||it.type==='image')&&!seen.has(it.fid)){seen.add(it.fid);attachments.push(it)}
  });
  if(!attachments.length){toast('Select Hub files or images to move');return}
  MOVE_PICKER.seq++;MOVE_PICKER.locationSeq++;
  MOVE_PICKER.items=attachments;MOVE_PICKER.data=null;MOVE_PICKER.targetId=null;MOVE_PICKER.error='';
  MOVE_PICKER.locations={};MOVE_PICKER.locationError='';MOVE_PICKER.loading=false;MOVE_PICKER.locationLoading=false;MOVE_PICKER.moving=false;MOVE_PICKER.progress={current:0,total:0};
  const dialog=$('#drive-move-dialog');
  dialog.oncancel=e=>{if(MOVE_PICKER.moving)e.preventDefault()};
  dialog.showModal();loadDriveMoveFolder(null);loadDriveMoveLocations()
}
async function moveHubAttachmentsTo(items,destination){
  if(!items.length||MOVE_PICKER.loading||MOVE_PICKER.moving)return;
  const ids=new Set(items.map(item=>item.fid)),movingItems=MOVE_PICKER.items.filter(item=>ids.has(item.fid));
  if(!movingItems.length)return;
  MOVE_PICKER.moving=true;MOVE_PICKER.progress={current:0,total:movingItems.length};MOVE_PICKER.error='';renderDriveMovePicker();
  const moved=[];
  try{
    for(let offset=0;offset<movingItems.length;offset+=100){
      const batch=movingItems.slice(offset,offset+100),batchIds=batch.map(item=>item.fid);
      const result=await api('dbulkmove',{ids:batchIds,to:destination.id,cur:destination.id});
      if(!Array.isArray(result.moved)||result.moved.length!==batchIds.length||batchIds.some(id=>!result.moved.includes(id)))throw new Error('The server did not confirm every attachment move.');
      moved.push(...batch);
      const done=new Set(batchIds);
      MOVE_PICKER.items=MOVE_PICKER.items.filter(item=>!done.has(item.fid));
      S.items.filter(item=>done.has(item.fid)).forEach(item=>S.selected.delete(item.id));
      MOVE_PICKER.progress.current=moved.length;
      D.cache={};
      if(S.view==='drive'&&D.id)driveGo(D.id);
      render();renderDriveMovePicker()
    }
    if(!MOVE_PICKER.items.length){
      $('#drive-move-dialog').close();
      const path=destination.path.map(part=>part.name).join(' / ');
      toast(`Moved ${moved.length} attachment${moved.length===1?'':'s'} to ${path}`,true)
    }
  }catch(error){
    MOVE_PICKER.error=`Could not confirm every move. ${moved.length} attachment${moved.length===1?' was':'s were'} confirmed before this error. Check Drive if the failed batch may have moved partially. `+(error.message||String(error));
    toast(MOVE_PICKER.error)
  }finally{MOVE_PICKER.moving=false;render();renderDriveMovePicker()}
}
$('#drive-move-here').onclick=()=>MOVE_PICKER.data&&moveHubAttachmentsTo(MOVE_PICKER.items,{id:MOVE_PICKER.data.id,path:MOVE_PICKER.data.path});
$('#drive-move-cancel').onclick=()=>{if(!MOVE_PICKER.moving)$('#drive-move-dialog').close()};
const ZIP_CRC_TABLE=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function zipCRC32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=ZIP_CRC_TABLE[(crc^byte)&255]^(crc>>>8);return(crc^0xffffffff)>>>0}
function zipSegment(name){return String(name||'').replace(/[\\/:*?"<>|]/g,'_').replace(/^\.+$/,'_')||'_'}
function zipBytes(b64){const raw=atob(b64||''),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes}
function zip16(buffer,offset,value){buffer[offset]=value&255;buffer[offset+1]=(value>>>8)&255}
function zip32(buffer,offset,value){zip16(buffer,offset,value&65535);zip16(buffer,offset+2,(value>>>16)&65535)}
function buildZip(entries){
  if(entries.length>65535)throw new Error('This folder contains too many entries for one ZIP file.');
  const encoder=new TextEncoder(),locals=[],centrals=[],now=new Date();
  const dosTime=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  const dosDate=(Math.max(1980,now.getFullYear())-1980<<9)|((now.getMonth()+1)<<5)|now.getDate();
  let offset=0,centralSize=0;
  for(const entry of entries){
    const name=encoder.encode(entry.name),data=entry.bytes||zipBytes(entry.b64),size=data.length;
    if(name.length>65535||size>0xffffffff||offset>0xffffffff)throw new Error('This folder is too large for a standard ZIP file.');
    const crc=zipCRC32(data),local=new Uint8Array(30+name.length);
    zip32(local,0,0x04034b50);zip16(local,4,20);zip16(local,6,0x0800);zip16(local,8,0);
    zip16(local,10,dosTime);zip16(local,12,dosDate);zip32(local,14,crc);zip32(local,18,size);zip32(local,22,size);
    zip16(local,26,name.length);zip16(local,28,0);local.set(name,30);
    const central=new Uint8Array(46+name.length);
    zip32(central,0,0x02014b50);zip16(central,4,20);zip16(central,6,20);zip16(central,8,0x0800);zip16(central,10,0);
    zip16(central,12,dosTime);zip16(central,14,dosDate);zip32(central,16,crc);zip32(central,20,size);zip32(central,24,size);
    zip16(central,28,name.length);zip16(central,30,0);zip16(central,32,0);zip16(central,34,0);zip16(central,36,0);
    zip32(central,38,entry.directory?0x10:0);zip32(central,42,offset);central.set(name,46);
    locals.push(local,data);centrals.push(central);offset+=local.length+size;centralSize+=central.length
  }
  if(offset>0xffffffff||centralSize>0xffffffff)throw new Error('This folder is too large for a standard ZIP file.');
  const end=new Uint8Array(22);zip32(end,0,0x06054b50);zip16(end,4,0);zip16(end,6,0);
  zip16(end,8,entries.length);zip16(end,10,entries.length);zip32(end,12,centralSize);zip32(end,16,offset);zip16(end,20,0);
  return new Blob([...locals,...centrals,end],{type:'application/zip'})
}
const HUB_ARCHIVE_MANIFEST='synchub-export.json';
const HUB_ARCHIVE_LIMIT=100*1024*1024;
function archiveMetadata(it){
  const record={id:it.id,type:it.type,cat:it.cat||'General',ts:it.ts||Date.now()};
  ['text','html','title','comment','lang','name','mime','size'].forEach(key=>{if(it[key]!==undefined)record[key]=it[key]});
  if(it.pinned)record.pinned=true;
  return record}
async function exportHubArchive(){
  if(!SET.connected){toast('Connect to Google Drive before exporting');return}
  const items=S.items.filter(it=>!it.pending&&!it.deletedAt),entries=[],records=[];
  try{
    for(let i=0;i<items.length;i++){
      const it=items[i],record=archiveMetadata(it);
      if(it.fid){
        const file=await api('file',{fid:it.fid});
        if(typeof file.b64!=='string')throw new Error(`Could not download attachment for ${it.name||it.id}.`);
        record.attachment=`attachments/${i}-content`;
        entries.push({name:record.attachment,bytes:zipBytes(file.b64)});
      }
      if(it.tid){
        const thumb=await api('file',{fid:it.tid});
        if(typeof thumb.b64!=='string')throw new Error(`Could not download thumbnail for ${it.name||it.id}.`);
        record.thumbnail=`attachments/${i}-thumbnail.jpg`;
        entries.push({name:record.thumbnail,bytes:zipBytes(thumb.b64)});
      }
      records.push(record)
    }
    const manifest={format:'sync-hub',version:1,exportedAt:Date.now(),categories:S.cats,items:records};
    entries.push({name:HUB_ARCHIVE_MANIFEST,bytes:new TextEncoder().encode(JSON.stringify(manifest))});
    const total=entries.reduce((sum,entry)=>sum+entry.bytes.length,0);
    if(total>HUB_ARCHIVE_LIMIT)throw new Error('Hub export exceeds the 100 MB content limit.');
    const archive=buildZip(entries);
    if(archive.size>HUB_ARCHIVE_LIMIT)throw new Error('Hub export ZIP exceeds the 100 MB archive limit.');
    triggerDownload(archive,`sync-hub-${stamp()}.zip`);
    toast(`Exported ${items.length} Hub item${items.length===1?'':'s'}`,true)
  }catch(e){toast('Export failed: '+e.message)}}
function zipRead16(view,offset){if(offset<0||offset+2>view.byteLength)throw new Error('Invalid ZIP structure');return view.getUint16(offset,true)}
function zipRead32(view,offset){if(offset<0||offset+4>view.byteLength)throw new Error('Invalid ZIP structure');return view.getUint32(offset,true)}
async function inflateZipEntry(bytes,expected){
  if(typeof DecompressionStream!=='function')throw new Error('This app cannot decompress this ZIP method. Export with Sync Hub and try again.');
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')),reader=stream.getReader(),chunks=[];
  let length=0;
  while(true){
    const result=await reader.read();if(result.done)break;
    length+=result.value.length;
    if(length>expected||length>25*1024*1024){await reader.cancel();throw new Error('ZIP entry expands beyond its declared size.')}
    chunks.push(result.value)
  }
  if(length!==expected)throw new Error('ZIP entry size does not match its directory record.');
  const out=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}
  return out}
async function readHubZip(file){
  if(file.size>128*1024*1024)throw new Error('ZIP file exceeds the 128 MB import limit.');
  const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const min=Math.max(0,bytes.length-65557);let end=-1;
  for(let i=bytes.length-22;i>=min;i--)if(zipRead32(view,i)===0x06054b50){end=i;break}
  if(end<0||end+22+zipRead16(view,end+20)!==bytes.length)throw new Error('Not a valid ZIP archive.');
  const disk=zipRead16(view,end+4),directoryDisk=zipRead16(view,end+6),diskCount=zipRead16(view,end+8),count=zipRead16(view,end+10);
  const directorySize=zipRead32(view,end+12),directoryOffset=zipRead32(view,end+16);
  if(disk||directoryDisk||diskCount!==count||count===0xffff||directoryOffset===0xffffffff||directorySize===0xffffffff)throw new Error('Multi-disk and ZIP64 archives are not supported.');
  if(count>2000||directoryOffset+directorySize>end)throw new Error('ZIP contains too many entries or an invalid directory.');
  const decoder=new TextDecoder('utf-8',{fatal:true}),files=new Map();let cursor=directoryOffset,total=0;
  for(let i=0;i<count;i++){
    if(zipRead32(view,cursor)!==0x02014b50)throw new Error('Invalid ZIP directory entry.');
    const flags=zipRead16(view,cursor+8),method=zipRead16(view,cursor+10),crc=zipRead32(view,cursor+16);
    const compressed=zipRead32(view,cursor+20),uncompressed=zipRead32(view,cursor+24);
    const nameLength=zipRead16(view,cursor+28),extraLength=zipRead16(view,cursor+30),commentLength=zipRead16(view,cursor+32);
    const entryDisk=zipRead16(view,cursor+34),external=zipRead32(view,cursor+38),localOffset=zipRead32(view,cursor+42);
    const endName=cursor+46+nameLength;
    if(entryDisk||compressed===0xffffffff||uncompressed===0xffffffff||localOffset===0xffffffff||endName+extraLength+commentLength>directoryOffset+directorySize)throw new Error('Invalid or ZIP64 directory entry.');
    if(flags&(1|0x40))throw new Error('Encrypted ZIP entries are not supported.');
    if(method!==0&&method!==8)throw new Error('ZIP uses an unsupported compression method.');
    const name=decoder.decode(bytes.subarray(cursor+46,endName)),directory=name.endsWith('/');
    if(!name||name.startsWith('/')||name.includes('\\')||name.includes(':')||name.split('/').some(part=>part==='..'||part==='.')||/[\u0000-\u001f]/.test(name))throw new Error('ZIP contains an unsafe file path.');
    if(((external>>>16)&0xf000)===0xa000)throw new Error('Symbolic links are not allowed in Hub archives.');
    cursor=endName+extraLength+commentLength;
    if(directory){if(uncompressed!==0)throw new Error('Invalid ZIP directory data.');continue}
    if(files.has(name))throw new Error('ZIP contains duplicate file paths.');
    
    total+=uncompressed;if(total>HUB_ARCHIVE_LIMIT)throw new Error('ZIP expands beyond the 100 MB import limit.');
    if(zipRead32(view,localOffset)!==0x04034b50)throw new Error('Invalid ZIP local file header.');
    const localFlags=zipRead16(view,localOffset+6),localMethod=zipRead16(view,localOffset+8);
    const localNameLength=zipRead16(view,localOffset+26),localExtraLength=zipRead16(view,localOffset+28);
    if(localFlags!==flags||localMethod!==method)throw new Error('ZIP local and central entry details do not match.');
    const dataStart=localOffset+30+localNameLength+localExtraLength,dataEnd=dataStart+compressed;
    if(dataEnd>directoryOffset||dataEnd>bytes.length)throw new Error('ZIP entry data is outside the archive.');
    const localName=decoder.decode(bytes.subarray(localOffset+30,localOffset+30+localNameLength));
    if(localName!==name)throw new Error('ZIP local and central filenames do not match.');
    const packed=bytes.subarray(dataStart,dataEnd),data=method===0?packed:await inflateZipEntry(packed,uncompressed);
    if(data.length!==uncompressed||zipCRC32(data)!==crc)throw new Error(`ZIP entry ${name} failed its integrity check.`);
    files.set(name,data)
  }
  if(cursor!==directoryOffset+directorySize)throw new Error('ZIP directory size is inconsistent.');
  return files}
function archiveBase64(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
  return btoa(binary)}
function validateHubArchive(manifest,files){
  if(!manifest||manifest.format!=='sync-hub'||manifest.version!==1||!Array.isArray(manifest.categories)||!Array.isArray(manifest.items))throw new Error('This is not a supported Sync Hub export.');
  if(manifest.categories.length>100||manifest.items.length>2000)throw new Error('Archive contains too many hubs or items.');
  const categories=manifest.categories.map(cat=>{
    if(typeof cat!=='string'||!cat.trim()||cat.length>100)throw new Error('Archive contains an invalid hub name.');
    return cat.trim()});
  const itemTypes=new Set(['text','rich','page','file','image']);
  for(const item of manifest.items){
    if(!item||!itemTypes.has(item.type)||typeof item.cat!=='string'||!item.cat.trim())throw new Error('Archive contains invalid item metadata.');
    for(const key of ['text','html','title','comment','lang','name','mime'])if(item[key]!==undefined&&typeof item[key]!=='string')throw new Error(`Archive item has invalid ${key} metadata.`);
    if(item.comment&&item.comment.length>120)throw new Error('Archive contains a comment longer than 120 characters.');
    if(item.pinned!==undefined&&typeof item.pinned!=='boolean')throw new Error('Archive contains invalid pin metadata.');
    if(!Number.isFinite(item.ts)||item.ts<=0)throw new Error('Archive contains an invalid item timestamp.');
    if(!categories.includes(item.cat.trim())){
      if(item.cat.trim().length>100)throw new Error('Archive contains an invalid item hub.');
      categories.push(item.cat.trim())
    }
    if(item.type==='file'||item.type==='image'){
      if(typeof item.name!=='string'||!item.name||item.name.length>255||typeof item.mime!=='string'||typeof item.attachment!=='string'||!files.has(item.attachment))throw new Error('Archive attachment metadata is incomplete.');
    }else if(typeof item.text!=='string')throw new Error('Archive text item has no content.');
    if(item.thumbnail!==undefined&&(!files.has(item.thumbnail)||item.type!=='image'))throw new Error('Archive thumbnail is missing or invalid.')
  }
  return categories}
async function importHubArchive(file){
  if(!SET.connected){toast('Connect to Google Drive before importing');return}
  const button=$('#hub-import');button.disabled=true;let imported=0,totalItems=0;
  try{
    const files=await readHubZip(file),manifestData=files.get(HUB_ARCHIVE_MANIFEST);
    if(!manifestData)throw new Error('ZIP is missing its Sync Hub export manifest.');
    const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(manifestData)),categories=validateHubArchive(manifest,files);
    totalItems=manifest.items.length;
    if(!await ask({title:`Import ${manifest.items.length} Hub item${manifest.items.length===1?'':'s'}?`,msg:'This merges items into matching hubs and creates missing hubs. Existing items will not be overwritten. Attachments are included.',ok:'Import',input:false}))return;
    button.textContent='Importing…';
    const existing=new Set(S.cats);
    for(const cat of categories)if(!existing.has(cat)){await api('addcat',{name:cat});existing.add(cat)}
    for(let i=0;i<manifest.items.length;i++){
      const source=manifest.items[i],id=crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
      button.textContent=`Importing ${i+1}/${manifest.items.length}`;
      const item={...source,id,cat:source.cat.trim(),ts:source.ts};
      delete item.attachment;delete item.thumbnail;delete item.fid;delete item.tid;delete item.deletedAt;delete item.pending;
      if(item.type==='file'||item.type==='image'){
        const attachment=files.get(source.attachment),thumb=source.thumbnail?files.get(source.thumbnail):null;
        const meta={id,type:item.type,name:item.name,mime:item.mime,thumb:thumb?archiveBase64(thumb):'',cat:item.cat,comment:item.comment,lang:item.lang,pinned:item.pinned,ts:item.ts};
        if(attachment.length>BIG_UPLOAD){const fid=await UP.stream(new File([attachment],item.name||'file',{type:item.mime||''}),item.name||'file','');await api('upload',{...meta,fid})}
        else await api('upload',{...meta,b64:archiveBase64(attachment)})
      }else{
        if(item.type==='rich')item.html=cleanHtml(item.html||'');
        await addItem(item)
      }
      imported++
    }
    apply(await api('list'));toast(`Imported ${manifest.items.length} Hub item${manifest.items.length===1?'':'s'}`,true)
  }catch(e){
    let message=e.message;
    try{apply(await api('list'))}catch(refreshError){message+='; refresh failed: '+refreshError.message}
    toast(imported?`Import stopped after ${imported} of ${totalItems} items. Imported items remain in their hubs. ${message}`:'Import failed: '+message)
  }finally{button.disabled=false;button.textContent='Import ZIP'}}
async function collectDriveFolder(folder,path,entries){
  const data=await api('dlist',{id:folder.id,cur:folder.id});
  for(const file of data.files||[]){
    const result=file.size>BIG_UPLOAD?await fileForZip(file):await api('file',{fid:file.id});
    if(typeof result.b64!=='string')throw new Error(`Could not download ${file.name}.`);
    entries.push({name:path+'/'+zipSegment(file.name),bytes:zipBytes(result.b64)})
  }
  for(const child of data.folders||[]){
    const childPath=path+'/'+zipSegment(child.name);
    entries.push({name:childPath+'/',b64:'',directory:true});
    await collectDriveFolder(child,childPath,entries)
  }
}
async function downloadDriveSelection(){
  if(D.downloading||!D.data||!D.selected.size)return;
  const files=D.data.files.filter(file=>D.selected.has(file.id));
  const folders=D.data.folders.filter(folder=>D.selected.has(folder.id));
  if(!files.length&&!folders.length)return;
  D.downloading=true;S.busy++;renderDrive();
  let fileCount=0,folderCount=0;
  try{
    for(const file of files){
      if(file.size>BIG_UPLOAD){triggerDownload(await fetchBig(file.id,file.size,file.name,file.mime),file.name);fileCount++;continue}
      const result=await api('file',{fid:file.id});
      if(typeof result.b64!=='string')throw new Error(`Could not download ${file.name}.`);
      triggerDownload(b64blob(result.b64,result.mime),file.name);fileCount++
    }
    const nameCounts=new Map();
    for(const folder of folders){
      toast(`Preparing ${folder.name}.zip…`);
      const root=zipSegment(folder.name),entries=[{name:root+'/',b64:'',directory:true}];
      await collectDriveFolder(folder,root,entries);
      const count=(nameCounts.get(root)||0)+1;nameCounts.set(root,count);
      triggerDownload(buildZip(entries),root+(count>1?` (${count})`:'')+'.zip');folderCount++
    }
    toast(`Downloaded ${fileCount} file${fileCount===1?'':'s'} and ${folderCount} folder archive${folderCount===1?'':'s'}`,true)
  }catch(e){toast(`Download incomplete: ${e.message}`)}
  finally{D.downloading=false;S.busy--;renderDrive()}
}
async function driveUpload(files){
  for(const f of files)UP.add({file:f,name:f.name||`pasted-${stamp()}.${f.type.split('/')[1]||'bin'}`,kind:'drive',parent:D.id||''})}
async function uploadInto(files,toId,toName){   // files dropped straight onto a folder row
  for(const f of files)UP.add({file:f,name:f.name||`pasted-${stamp()}`,kind:'folder',parent:toId});
  toast(`Uploading ${files.length} file${files.length===1?'':'s'} to ${toName}`,true)}
async function moveInto(id,toId,toName){
  delete D.cache[toId];
  const ok=await driveMut('dmove',{id,to:toId},d=>{d.folders=d.folders.filter(x=>x.id!==id);d.files=d.files.filter(x=>x.id!==id)});
  if(ok)toast('Moved to '+toName,true)}
function dropOn(node,toId,toName){   // accepts rows being moved and files dragged in from Windows
  const okType=e=>{const t=[...e.dataTransfer.types];return t.includes('text/x-move')||t.includes('Files')};
  node.addEventListener('dragover',e=>{if(okType(e)){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=[...e.dataTransfer.types].includes('Files')?'copy':'move';node.classList.add('over')}});
  node.addEventListener('dragleave',()=>node.classList.remove('over'));
  node.addEventListener('drop',e=>{
    node.classList.remove('over');const id=e.dataTransfer.getData('text/x-move');
    if(id){e.preventDefault();e.stopPropagation();document.body.classList.remove('dnd');if(id!==toId)moveInto(id,toId,toName)}
    else if(e.dataTransfer.files.length){e.preventDefault();e.stopPropagation();dc=0;document.body.classList.remove('dragging');uploadInto([...e.dataTransfer.files],toId,toName)}})}
async function newFolder(){   // created at once as "New folder", then straight into rename
  const names=new Set((D.data?D.data.folders:[]).map(f=>f.name));let n='New folder',k=1;while(names.has(n))n=`New folder ${++k}`;
  const ok=await driveMut('dmkdir',{name:n},d=>d.folders.push({id:'tmp'+Math.random(),name:n,updated:Date.now(),pending:true}));
  if(ok&&D.data){const f=D.data.folders.find(x=>x.name===n&&!x.pending);if(f)startDriveRename(f.id)}}
function startDriveRename(id){
  D.renaming=false;renderDrive();
  const row=document.querySelector(`#drive .drow[data-id="${id}"]`),f=D.data&&[...D.data.folders,...D.data.files].find(x=>x.id===id);if(!row||!f)return;
  const dir=row.classList.contains('dirrow'),b=row.querySelector('.nm b'),inp=el('input',{class:'dn-in',value:f.name,spellcheck:'false','aria-label':'Name'});
  row.draggable=false;b.replaceWith(inp);D.renaming=true;inp.focus();
  const dot=!dir&&f.name.lastIndexOf('.')>0?f.name.lastIndexOf('.'):f.name.length;inp.setSelectionRange(0,dot);   // files: select the name, not the extension
  let done=false;
  const end=ok=>{if(done)return;done=true;D.renaming=false;const n=inp.value.trim();renderDrive();
    if(ok&&n&&n!==f.name)driveMut('drename',{id,name:n},d=>{const x=(dir?d.folders:d.files).find(y=>y.id===id);if(x)x.name=n})};
  inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape'){e.preventDefault();end(false)}};
  inp.onblur=()=>end(true);inp.onclick=e=>e.stopPropagation();inp.ondblclick=e=>e.stopPropagation();inp.onmousedown=e=>e.stopPropagation()}
function delDrive(f,dir){   // files go straight to the Drive trash; a folder with contents asks first
  const known=D.cache[f.id],empty=dir&&known&&!known.folders.length&&!known.files.length;
  const go=()=>{driveMut('dtrash',{id:f.id},d=>{d.folders=d.folders.filter(x=>x.id!==f.id);d.files=d.files.filter(x=>x.id!==f.id)});toast('Moved to Drive trash',true)};
  if(dir&&!empty)ask({title:`Delete “${f.name}”?`,msg:'The folder and everything in it move to the Drive trash.',ok:'Delete',input:false,danger:true}).then(y=>y&&go());else go()}
function driveUp(){const p=D.data&&D.data.path;if(p&&p.length>1){const t=p[p.length-2];driveGo(t.id,t.name)}}
function renderDrive(){
  if(D.renaming)return;           // don't wipe the name box while renaming
  const box=$('#drive'),d=D.data;
  if(!d){box.replaceChildren(el('div',{class:'empty'},el('div',{class:'big'},icon(SET.connected?'drive':'gear',26)),el('b',{},SET.connected?'Loading…':'Not connected'),SET.connected?'':el('p',{},'Open Settings to connect your Apps Script URL.')));return}
  const currentIds=new Set([...(d.folders||[]),...(d.files||[])].map(item=>item.id));
  for(const id of D.selected)if(!currentIds.has(id))D.selected.delete(id);
  const crumbs=el('div',{class:'crumbs'});
  d.path.forEach((p,i)=>{const b=el('button',{class:i===d.path.length-1?'cur':'',onclick:()=>driveGo(p.id,p.name)},p.name);b.addEventListener('contextmenu',e=>showContextMenu(e,p.name,[{label:'Open folder',icon:'folder',run:()=>driveGo(p.id,p.name)}]));dropOn(b,p.id,p.name);crumbs.append(i?el('i',{},'/'):'',b)});
  const fin=el('input',{type:'file',multiple:true,hidden:true,onchange:e=>{driveUpload([...e.target.files]);e.target.value=''}});
  const bar=el('div',{class:'dbar'},crumbs,fin,el('button',{onclick:newFolder},icon('plus',15),'New folder'),el('button',{class:'pri',onclick:()=>fin.click()},icon('upload',15),'Upload'));
  const q=S.q.toLowerCase(),by=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true});
  const dirs=d.folders.filter(f=>f.name.toLowerCase().includes(q)).sort(by),files=d.files.filter(f=>f.name.toLowerCase().includes(q)).sort(by);
  const visible=[...dirs,...files].filter(item=>!item.pending);
  const selectedVisible=visible.filter(item=>D.selected.has(item.id)).length;
  const selectAll=el('input',{type:'checkbox','aria-label':'Select all visible Drive items',onchange:e=>{
    for(const item of visible)e.target.checked?D.selected.add(item.id):D.selected.delete(item.id);
    renderDrive()
  }});
  selectAll.checked=visible.length>0&&selectedVisible===visible.length;
  selectAll.indeterminate=selectedVisible>0&&selectedVisible<visible.length;
  selectAll.disabled=!visible.length;
  const selectAllLabel=el('label',{class:'dcheck',title:'Select all visible Drive items',onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},selectAll);
  const selectbar=D.selected.size?el('div',{class:'dbar selectbar'},
    el('b',{},`${D.selected.size} selected`),
    el('button',{class:'pri',disabled:D.downloading,onclick:downloadDriveSelection},icon('dl',15),D.downloading?'Preparing…':'Download selected'),
    el('button',{disabled:D.downloading,onclick:()=>{D.selected.clear();renderDrive()}},'Clear selection')):null;
  const par=d.path.length>1?d.path[d.path.length-2]:null;
  const up=par?el('div',{class:'drow uprow',title:'Back to '+par.name+' (Backspace). Drop here to move up one level.',onclick:driveUp},
    el('span',{class:'dcheck-sp'}),el('div',{class:'nm'},el('span',{class:'tag up'},icon('up',15)),el('b',{},'Back to '+par.name)),el('span',{}),el('span',{}),el('span',{})):null;
  if(up){dropOn(up,par.id,par.name);up.addEventListener('contextmenu',e=>showContextMenu(e,par.name,[{label:'Open parent folder',icon:'folder',run:driveUp}]))}
  const rows=d.loading?[1,2,3,4].map(()=>el('div',{class:'drow sk'},el('span',{class:'dcheck-sp'}),el('div',{class:'nm'},el('b',{}),''),el('span',{}),el('span',{}),el('span',{}))):[...dirs.map(f=>drow(f,true)),...files.map(f=>drow(f,false))];
  box.replaceChildren(bar,...(selectbar?[selectbar]:[]),el('div',{class:'dtable'},
    el('div',{class:'drow head'},selectAllLabel,el('span',{},'Name'),el('span',{class:'m'},'Last updated'),el('span',{class:'m'},'Size'),el('span',{})),
    ...(up?[up]:[]),
    ...(rows.length?rows:[el('div',{class:'empty'},el('div',{class:'big'},icon('folder',26)),el('b',{},q?'No matches':'This folder is empty'),el('p',{},q?'Try a different search.':'Drag files here from Windows or from another folder, or use Upload and New folder.'))])))}
function drow(f,dir){
  const native=!dir&&(f.mime||'').startsWith('application/vnd.google-apps');
  const ab=(n,t,fn,cls='')=>el('button',{class:'ib '+cls,title:t,'aria-label':t,onclick:e=>{e.stopPropagation();fn()}},icon(n,15));
  const checkbox=el('input',{type:'checkbox','aria-label':'Select '+f.name,onchange:e=>{e.target.checked?D.selected.add(f.id):D.selected.delete(f.id);renderDrive()}});
  checkbox.checked=D.selected.has(f.id);checkbox.disabled=!!f.pending;
  const check=el('label',{class:'dcheck',title:'Select '+f.name,onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},checkbox);
  const r=el('div',{class:'drow'+(dir?' dirrow':'')+(f.pending?' pending':'')+(D.selected.has(f.id)?' selected':''),'data-id':f.id,'aria-selected':String(D.selected.has(f.id)),'aria-haspopup':'menu',draggable:f.pending?false:'true',onclick:e=>{if(dir&&!f.pending&&!e.target.closest('button,a,input'))driveGo(f.id,f.name)}},
    check,
    el('div',{class:'nm'},dir?el('span',{class:'tag dir'},icon('folder',15)):el('span',{class:'tag '+(kindOf(f.name)?'k-'+kindOf(f.name):'')},ext(f.name)),el('b',{title:f.name},f.name)),
    el('span',{class:'m',title:new Date(f.updated).toLocaleString()},ago(f.updated)),
    el('span',{class:'m'},dir?'':fmtSize(f.size||0)),
    f.pending?el('div',{class:'acts'},el('span',{class:'m'},'saving…')):
    el('div',{class:'acts'},
      dir?'':native?el('a',{href:'https://drive.google.com/open?id='+f.id,target:'_blank',rel:'noopener',class:'ib',title:'Open in Google Drive','aria-label':'Open in Google Drive'},icon('expand',15)):ab('dl','Download',()=>download({fid:f.id,name:f.name})),
      ab('edit','Rename',()=>startDriveRename(f.id)),
      ab('x','Delete (moves to Drive trash)',()=>delDrive(f,dir),'del')));
  check.addEventListener('mousedown',()=>{
    r.draggable=false;
    document.addEventListener('mouseup',()=>{r.draggable=!f.pending},{once:true})
  });
  r.addEventListener('contextmenu',e=>{
    if(f.pending)return;
    const actions=dir
      ?[{label:'Open folder',icon:'folder',run:()=>driveGo(f.id,f.name)}]
      :native
        ?[{label:'Open in Google Drive',icon:'expand',run:()=>window.open('https://drive.google.com/open?id='+encodeURIComponent(f.id),'_blank','noopener')}]
        :[{label:'Preview',icon:'expand',run:()=>openFilePreview({id:f.id,name:f.name,mime:f.mime,size:f.size})},{label:'Download',icon:'dl',run:()=>download({fid:f.id,name:f.name})}];
    actions.push('-', {label:'Rename',icon:'edit',run:()=>startDriveRename(f.id)}, '-', {label:'Delete',icon:'trash',danger:true,run:()=>delDrive(f,dir)});
    showContextMenu(e,f.name,actions);
  });
  r.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/x-move',f.id);e.dataTransfer.effectAllowed='move';r.classList.add('dragging');document.body.classList.add('dnd')});
  r.addEventListener('dragend',()=>{r.classList.remove('dragging');document.body.classList.remove('dnd')});
  r.addEventListener('dblclick',e=>{
    if(dir||f.pending||e.target.closest('button,a,input'))return;
    if(native){window.open('https://drive.google.com/open?id='+encodeURIComponent(f.id),'_blank','noopener');return}
    openFilePreview({id:f.id,name:f.name,mime:f.mime,size:f.size});
  });
  if(dir&&!f.pending)dropOn(r,f.id,f.name);return r}

/* ---------- Folders view ---------- */
desk.onSync(l=>{FS=l;paintSync();renderSide();renderHead();if(S.view==='folders')renderFolders();if(S.view==='activity')renderActivity()});
desk.onGoto(()=>{S.view='folders';desk.sync.list().then(l=>{FS=l;render()})});
desk.onSyncError(m=>toast(m));
const syncText=f=>f.paused?'Paused':f.status==='syncing'?'Syncing… '+(f.progress||''):f.status==='error'?'⚠ '+f.msg:(f.msg||(f.lastSync?'Up to date · '+ago(f.lastSync):'Waiting to sync'));
async function stopSyncFolder(f){
  if(await ask({title:`Stop syncing “${f.name}”?`,msg:'Files stay where they are.',ok:'Stop syncing',input:false,danger:true}))desk.sync.remove(f.id)}
function renderFolders(){
  const rows=FS.map(f=>{
    const card=el('div',{class:'fcard '+(f.paused?'paused':f.status)},
    el('div',{class:'fhead'},el('span',{class:'ficon'},icon('fsync',20)),el('div',{class:'ftitle'},el('b',{title:f.name},f.name),el('small',{},'Mirrored to Drive')),
      el('span',{class:'pill',title:syncText(f)},el('span',{class:'sdot'}),el('span',{},syncText(f)))),
    el('div',{class:'fpath'},f.path,el('i',{},'→'),'Sync Hub / '+f.name),
    el('div',{class:'bar'},el('button',{class:'pri',onclick:()=>desk.sync.now(f.id)},icon('sync',14),'Sync now'),el('button',{onclick:()=>desk.sync.pause(f.id,!f.paused)},f.paused?'Resume':'Pause'),
      el('button',{onclick:()=>desk.sync.open(f.id)},icon('folder',14),'Open'),el('span',{class:'sp'}),
      el('button',{class:'ghostdanger',onclick:()=>stopSyncFolder(f)},'Stop syncing')));
    card.addEventListener('contextmenu',e=>showContextMenu(e,f.name,[
      {label:'Sync now',icon:'sync',run:()=>desk.sync.now(f.id)},
      {label:f.paused?'Resume':'Pause',icon:f.paused?'play':'pause',run:()=>desk.sync.pause(f.id,!f.paused)},
      {label:'Open folder',icon:'folder',run:()=>desk.sync.open(f.id)},
      '-',
      {label:'Stop syncing',icon:'trash',danger:true,run:()=>stopSyncFolder(f)}
    ]));
    return card;
  });
  $('#folders').replaceChildren(
    el('div',{class:'dbar'},el('span',{class:'sp'}),el('button',{class:'pri',onclick:async()=>{const r=await desk.sync.add();if(r&&r.error)toast(r.error)}},icon('plus',15),'Add folder…')),
    rows.length?el('div',{class:'fgrid'},rows):el('div',{class:'empty'},el('div',{class:'big'},icon('fsync',26)),el('b',{},'No synced folders yet'),el('p',{},'Click Add folder, or right-click any folder in Explorer and choose “Sync this folder with Sync Hub”.')))}

/* ---------- Activity log (page view) ---------- */
const LOGS={entries:[],mode:'all',level:'all',hideCat:new Set(),hideSrc:new Set(),sources:[],sel:new Set(),anchor:null,range:'all',limit:1000,search:'',expanded:new Set(),truncated:false,loading:false,follow:true};
const logTime=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3,hour12:true});
function visibleLogs(){
  const now=Date.now(),ranges={all:0,'15m':15*60e3,'1h':60*60e3,'24h':24*60*60e3,'7d':7*864e5,'30d':30*864e5},cutoff=ranges[LOGS.range]?now-ranges[LOGS.range]:0;
  let match;
  if(LOGS.search){
    try{
      const regex=/^\/([\s\S]*)\/([i]*)$/.exec(LOGS.search);
      if(regex)match=new RegExp(regex[1],regex[2]||'');
      else{const query=LOGS.search.toLowerCase();match=value=>value.toLowerCase().includes(query)}
    }catch(e){return[]}
  }
  return LOGS.entries.filter(entry=>{
    const level=entry.level==='WARNING'?'WARN':entry.level;
    if(LOGS.level!=='all'&&level!==LOGS.level)return false;
    if(LOGS.hideSrc.has(entry.source||'app')||LOGS.hideCat.has(logCat(entry)))return false;
    const cat=logCat(entry);
    if(LOGS.mode==='all'&&cat==='ping'&&level==='INFO')return false;
    if(LOGS.mode==='problem'&&level!=='WARN'&&level!=='ERROR')return false;
    if(!['all','problem'].includes(LOGS.mode)&&cat!==LOGS.mode)return false;
    if(cutoff&&Date.parse(entry.time)<cutoff)return false;
    if(match){const value=`${entry.time} ${level} ${entry.source} ${entry.message}`;if(match instanceof RegExp?!match.test(value):!match(value))return false}
    return true
  }).slice(-LOGS.limit)}
/* Category of an entry. Older log files used kind run/request/log; map them onto the new categories. */
const LOG_BG=/^POST (ping|list|dlist|trashlist|synclist|upstatus|thumb|filerange|dpaths|file|upchunk|syncput|syncdel|logs)\b/;
const LOG_CAT_LABEL={audit:'Audit',sync:'Sync',ping:'Ping',system:'System'};
function logCat(entry){
  const k=entry.kind;
  if(k==='audit'||k==='sync'||k==='ping'||k==='system')return k;
  if(k==='run')return /sync/i.test(entry.message)?(/sync started|0 operation\(s\) · 0 error/i.test(entry.message)?'ping':'sync'):'system';
  if(k==='request')return LOG_BG.test(entry.message)?'ping':'audit';
  return 'system'}
/* "POST /sync/plan 200 · 99 ms" -> method badge, path, coloured status, duration */
/* ---------- Log rendering: scale, ids, highlighting, windowed list ---------- */
const LOG_ROW=29;                                        // height of a collapsed row (px); keeps the window maths exact
const LOG_SCALES=[1000,10000,100000,1000000];
const logIdWidth=()=>String(LOGS.limit).length;          // 1k -> 4 digits, 10k -> 5, 100k -> 6, 1M -> 7
const logId=n=>String(n).padStart(logIdWidth(),'0');     // every row (old and new) is padded to the current scale
const numberLogs=list=>{list.forEach((x,i)=>{x.seq=i+1});return list};   // seq is unique per scale (1..limit) and ignores filters
LOGS.heights=new Map();LOGS.view=null;LOGS.win=null;LOGS.lastLoad=0;
/* Message highlighting: one pass, soft colours, regular weight. */
const LOG_TOKEN=new RegExp([
  '(?<str>"[^"\\n]*")',
  '(?<url>https?://[^\\s"<>]+)',
  '(?<path>[A-Za-z]:\\\\.*?(?=\\s+(?:→|->)\\s|\\s·\\s|$))',
  '(?<arrow>→|->)',
  '(?<dot>\\s·\\s)',
  '(?<bad>\\b(?:errors?|failed|failure|exception|uncaught|denied|refused|timed out|could not)\\b)',
  '(?<warn>\\b(?:warning|skipped|retry|retrying|offline|paused)\\b)',
  '(?<good>\\b(?:saved|started|synced|restored|connected|completed|created|uploaded)\\b)',
  '(?<num>(?<![\\w.])\\d+(?:[.,]\\d+)?(?:\\s?(?:ms|kb|mb|gb|s|%))?(?![\\w]))'
].join('|'),'gi');
function logRich(text){
  const out=[];let last=0;
  for(const m of text.matchAll(LOG_TOKEN)){
    if(m.index>last)out.push(text.slice(last,m.index));
    const key=Object.keys(m.groups).find(k=>m.groups[k]!==undefined);
    out.push(el('span',{class:'lt-'+key},m[0]));last=m.index+m[0].length}
  if(last<text.length)out.push(text.slice(last));
  return out}
function logMessage(text){
  const m=/^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)\s+(\d{3})(?:\s*·\s*(\d+)\s*ms)?(.*)$/.exec(text);
  if(m){
    const code=Number(m[3]);
    return[el('span',{class:'logs-method '+m[1].toLowerCase()},m[1]),el('span',{class:'logs-path'},m[2]),el('span',{class:'logs-code '+(code>=400?'bad':'ok')},m[3]),
      m[4]?el('span',{class:'logs-ms'},m[4]+' ms'):'',m[5]&&m[5].trim()?el('span',{class:'logs-rest'},...logRich(m[5].replace(/^\s*·\s*/,''))):'']}
  const label=/^([A-Z][A-Za-z ]{2,28}):\s+(.+)$/.exec(text);
  if(label){
    const items=label[1]==='Changed settings'
      ?label[2].split(/,\s*/).flatMap((x,i)=>[...(i?[el('span',{class:'lt-sep'},', ')]:[]),el('span',{class:'lt-item'},x)])
      :logRich(label[2]);
    return[el('span',{class:'logs-text'},el('span',{class:'lt-label'},...logRich(label[1]),':'),' ',...items)]}
  return[el('span',{class:'logs-text'},...logRich(text))]}
function logTimeNode(date){                              // hh:mm:ss stays bright, .milliseconds and AM/PM fade back
  const parts=logTime.formatToParts(date),nodes=[];
  parts.forEach((p,i)=>{
    if(p.type==='literal'&&parts[i+1]&&parts[i+1].type==='fractionalSecond')return;
    if(p.type==='fractionalSecond')nodes.push(el('span',{class:'lt-dim'},'.'+p.value));
    else if(p.type==='dayPeriod')nodes.push(el('span',{class:'lt-dim'},p.value));
    else nodes.push(p.value)});
  return el('time',{title:date.toLocaleString()},...nodes)}
async function copyLogEntry(entry){
  try{await desk.clipWrite({text:formatLogs([entry],'log')});toast('Log entry copied',true)}
  catch(e){toast('Could not copy log entry: '+e.message)}}
function logRows(entry,index,visible){
  const date=new Date(entry.time),expanded=LOGS.expanded.has(entry.id),flat=entry.message.replace(/\s+/g,' ');
  const preview=flat.length>400?flat.slice(0,400)+'…':flat;
  const toggle=()=>{expanded?LOGS.expanded.delete(entry.id):LOGS.expanded.add(entry.id);LOGS.follow=false;syncFollow();renderLogs()};
  const cat=logCat(entry),picked=LOGS.sel.has(entry.id);
  const pick=e=>{
    if(e.shiftKey&&LOGS.anchor){const ids=visible.map(x=>x.id),a=ids.indexOf(LOGS.anchor),b=ids.indexOf(entry.id);
      if(a>-1&&b>-1){const[lo,hi]=a<b?[a,b]:[b,a];if(!(e.ctrlKey||e.metaKey))LOGS.sel.clear();ids.slice(lo,hi+1).forEach(id=>LOGS.sel.add(id));getSelection().removeAllRanges();LOGS.follow=false;syncFollow();renderLogs();return}}
    picked?LOGS.sel.delete(entry.id):LOGS.sel.add(entry.id);LOGS.anchor=entry.id;LOGS.follow=false;syncFollow();renderLogs()};
  const row=el('article',{class:'logs-row cat-'+cat+(expanded?' expanded':'')+(picked?' selected':''),'data-id':entry.id,'aria-selected':String(picked),onclick:e=>{
    if(e.target.closest('button'))return;
    if(e.ctrlKey||e.metaKey||e.shiftKey){e.preventDefault();pick(e);return}
    if(getSelection().toString())return;
    if(LOGS.sel.size){LOGS.sel.clear();LOGS.anchor=entry.id}
    toggle()}},
    el('label',{class:'logs-check',title:picked?'Deselect line (Shift+click for a range)':'Select line (Shift+click for a range)',onclick:e=>e.stopPropagation()},el('input',{type:'checkbox',checked:picked,'aria-label':'Select log line '+logId(entry.seq||index+1),onclick:e=>{e.stopPropagation();e.preventDefault();pick(e)}})),
    el('span',{class:'logs-number'},el('button',{class:'logs-expand',type:'button',title:expanded?'Fold entry':'Expand entry','aria-expanded':String(expanded),onclick:toggle},icon('chev',12)),el('span',{class:'logs-id'},logId(entry.seq||index+1))),
    logTimeNode(date),
    el('span',{class:'logs-level '+entry.level.toLowerCase()},entry.level),
    el('span',{class:'logs-cat '+cat,title:'Source: '+entry.source},LOG_CAT_LABEL[cat]),
    el('span',{class:'logs-message',title:entry.message},logMessage(preview)),
    el('button',{class:'logs-row-copy',type:'button',title:picked&&LOGS.sel.size>1?`Copy ${LOGS.sel.size} selected lines`:'Copy line','aria-label':'Copy log line',onclick:e=>{e.stopPropagation();
      picked&&LOGS.sel.size>1?copySelectedLogs():copyLogEntry(entry).then(()=>{const b=e.currentTarget||e.target.closest('button');if(b){b.classList.add('done');setTimeout(()=>b.classList.remove('done'),1100)}})}},icon('copy',13)));
  return expanded?[row,el('div',{class:'logs-detail'},el('button',{class:'logs-copy-entry',type:'button',onclick:()=>copyLogEntry(entry)},'Copy entry'),el('pre',{},entry.message))]:[row]}
/* Only the rows near the viewport exist in the DOM, so 100k or 1M lines scroll as smoothly as 1k. */
function logTops(visible){
  if(!LOGS.expanded.size)return null;
  const n=visible.length,tops=new Float64Array(n+1);
  for(let i=0;i<n;i++){const id=visible[i].id;tops[i+1]=tops[i]+(LOGS.expanded.has(id)?(LOGS.heights.get(id)||LOG_ROW+130):LOG_ROW)}
  return tops}
const logTopOf=(v,i)=>v.tops?v.tops[i]:i*LOG_ROW;
const logTotal=v=>logTopOf(v,v.visible.length);
function logIndexAt(v,y){
  const n=v.visible.length;
  if(!v.tops)return Math.min(n,Math.max(0,Math.floor(y/LOG_ROW)));
  let lo=0,hi=n;while(lo<hi){const mid=(lo+hi)>>1;if(v.tops[mid+1]<=y)lo=mid+1;else hi=mid}
  return lo}
function paintLogWindow(force){
  const list=$('#logs-entries'),v=LOGS.view;if(!v)return;
  const n=v.visible.length;
  if(!n){list.replaceChildren(el('div',{class:'logs-empty'},'No log entries match these filters.'));LOGS.win=null;return}
  const OVER=14,top=list.scrollTop,h=list.clientHeight||700;
  const start=Math.max(0,logIndexAt(v,top)-OVER),end=Math.min(n,logIndexAt(v,top+h)+1+OVER);
  if(!force&&LOGS.win&&LOGS.win.v===v&&LOGS.win.start===start&&LOGS.win.end===end)return;
  LOGS.win={v,start,end};
  const nodes=[el('div',{class:'logs-pad',style:`height:${logTopOf(v,start)}px`})];
  for(let i=start;i<end;i++)nodes.push(...logRows(v.visible[i],i,v.visible));
  nodes.push(el('div',{class:'logs-pad',style:`height:${Math.max(0,logTotal(v)-logTopOf(v,end))}px`}));
  const keep=list.scrollTop;list.replaceChildren(...nodes);if(list.scrollTop!==keep)list.scrollTop=keep;
  measureExpandedLogs(list,v)}
function measureExpandedLogs(list,v){                    // expanded rows have free height: measure them once so the spacers stay honest
  if(!LOGS.expanded.size)return;
  let changed=false;
  list.querySelectorAll('.logs-row.expanded').forEach(row=>{
    const next=row.nextElementSibling,detail=next&&next.classList.contains('logs-detail')?next:null;
    let hgt=row.offsetHeight;
    if(detail){const cs=getComputedStyle(detail);hgt+=detail.offsetHeight+parseFloat(cs.marginTop)+parseFloat(cs.marginBottom)}
    if(Math.abs((LOGS.heights.get(row.dataset.id)||0)-hgt)>1){LOGS.heights.set(row.dataset.id,hgt);changed=true}});
  if(changed&&!LOGS.remeasuring){LOGS.remeasuring=true;v.tops=logTops(v.visible);paintLogWindow(true);LOGS.remeasuring=false}}
(()=>{let queued=false;
  $('#logs-entries').addEventListener('scroll',()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;paintLogWindow()})},{passive:true});
  addEventListener('resize',()=>{if(S.view!=='logs')return;LOGS.heights.clear();if(LOGS.view)LOGS.view.tops=logTops(LOGS.view.visible);paintLogWindow(true)})})();
function renderLogs(){
  const list=$('#logs-entries'),visible=visibleLogs(),search=$('#logs-search').value.trim();
  let regexError='';
  if(search.startsWith('/'))try{new RegExp(search.slice(1,search.lastIndexOf('/')<1?search.length:search.lastIndexOf('/')))}catch(e){regexError=e.message}
  const errors=LOGS.entries.filter(entry=>entry.level==='ERROR').length;
  $('#logs-status').textContent=regexError?`Invalid regex: ${regexError}`:`${errors} error${errors===1?'':'s'}`;
  $('#logs-status').classList.toggle('has-errors',!!errors||!!regexError);
  $('#logs-dot').classList.toggle('bad',!!errors||!!regexError);
  const days=SET.log_retention_days;
  $('#logs-count').textContent=`${visible.length} shown of ${LOGS.entries.length} loaded${LOGS.truncated?' (older entries omitted)':''} · ${days?`Kept ${days} days`:'Kept indefinitely'}`;
  const sources=[...new Set(LOGS.entries.map(entry=>entry.source).filter(Boolean))].sort();
  LOGS.sources=sources;paintLogPick();
  if(regexError){list.replaceChildren(el('div',{class:'logs-empty'},`Invalid regular expression: ${regexError}`));LOGS.view=null;return}
  list.closest('.logs-table').style.setProperty('--idw',(logIdWidth()*8+26)+'px');   // # column grows with the scale
  const wasTop=list.scrollTop,view={visible,tops:null};view.tops=logTops(visible);LOGS.view=view;
  const visIds=new Set(visible.map(x=>x.id));[...LOGS.sel].forEach(id=>{if(!visIds.has(id))LOGS.sel.delete(id)});paintLogSel();
  const total=logTotal(view);
  list.replaceChildren(el('div',{class:'logs-pad',style:`height:${total}px`}));       // gives the scroller its full height before the window is painted
  list.scrollTop=LOGS.follow?total:wasTop;
  paintLogWindow(true);
  if(LOGS.follow)list.scrollTop=list.scrollHeight}
function syncFollow(){const b=$('#logs-follow');b.classList.toggle('on',LOGS.follow);b.setAttribute('aria-pressed',String(LOGS.follow))}
addEventListener('error',e=>desk.writeLog(`Renderer error: ${e.error&&e.error.stack||e.message}`));
addEventListener('unhandledrejection',e=>{
  const reason=e.reason;
  desk.writeLog(`Renderer unhandled rejection: ${String(reason&&reason.stack||reason)}`)
});
async function loadLogs(){
  if(LOGS.loading){LOGS.again=true;return}
  LOGS.loading=true;
  try{const result=await desk.readLogs(LOGS.limit);LOGS.entries=numberLogs(result.entries.slice(-LOGS.limit));LOGS.truncated=!!result.truncated;LOGS.lastLoad=Date.now();renderLogs()}
  catch(e){$('#logs-status').textContent='Could not read logs';$('#logs-status').classList.add('has-errors');$('#logs-entries').replaceChildren(el('div',{class:'logs-empty'},e.message));toast('Could not read application logs: '+e.message)}
  finally{LOGS.loading=false;if(LOGS.again){LOGS.again=false;loadLogs()}}}
function openLogs(){
  S.selected.clear();S.view='logs';LOGS.follow=true;syncFollow();render();loadLogs()}
function formatLogs(entries,format){
  return format==='jsonl'?entries.map(entry=>JSON.stringify(entry)).join('\n'):entries.map(entry=>`${entry.time} ${entry.level} [${entry.source}] ${entry.message}`).join('\n')}
function formatVisibleLogs(format){return formatLogs(visibleLogs(),format)}
function setLogsMenu(open){
  $('#logs-menu').hidden=!open;$('#logs-more').setAttribute('aria-expanded',String(open));$('#logs-more').classList.toggle('on',open)}
$('#open-logs').onclick=()=>{dlg.close();openLogs()};
$('#logs-more').onclick=e=>{e.stopPropagation();setLogsMenu($('#logs-menu').hidden)};
document.addEventListener('mousedown',e=>{if(!$('#logs-menu').hidden&&!e.target.closest('#logs-menu,#logs-more'))setLogsMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#logs-menu').hidden)setLogsMenu(false)});
document.querySelectorAll('[data-log-level]').forEach(button=>button.onclick=()=>{
  LOGS.level=button.dataset.logLevel;document.querySelectorAll('[data-log-level]').forEach(item=>item.classList.toggle('on',item===button));renderLogs()});
document.querySelectorAll('[data-log-mode]').forEach(button=>button.onclick=()=>{
  LOGS.mode=button.dataset.logMode;document.querySelectorAll('[data-log-mode]').forEach(item=>item.classList.toggle('on',item===button));renderLogs()});
/* Checklist filter: tick the categories and sources to show. Hidden ones are remembered, so new sources show by default. */
const LOGPICK_KEY='sh_logs_pick';
(()=>{let v={};try{v=JSON.parse(localStorage.getItem(LOGPICK_KEY)||'{}')}catch(e){}
  LOGS.hideCat=new Set(Array.isArray(v.cat)?v.cat:[]);LOGS.hideSrc=new Set(Array.isArray(v.src)?v.src:[])})();
const saveLogPick=()=>{try{localStorage.setItem(LOGPICK_KEY,JSON.stringify({cat:[...LOGS.hideCat],src:[...LOGS.hideSrc]}))}catch(e){}};
function paintLogPick(){
  const cats=Object.keys(LOG_CAT_LABEL),srcs=LOGS.sources||[];
  const hc=cats.filter(c=>LOGS.hideCat.has(c)).length,hs=srcs.filter(x=>LOGS.hideSrc.has(x)).length;
  $('#logs-pick-label').textContent=!hc&&!hs?'Showing all':`${cats.length-hc}/${cats.length} categories · ${srcs.length-hs}/${srcs.length} sources`;
  $('#logs-pick').classList.toggle('on',!!(hc||hs));
  const pop=$('#logs-pick-pop');if(pop.hidden)return;
  const counts={cat:{},src:{}};for(const e of LOGS.entries){const c=logCat(e),x=e.source||'app';counts.cat[c]=(counts.cat[c]||0)+1;counts.src[x]=(counts.src[x]||0)+1}
  const change=()=>{saveLogPick();renderLogs()};
  const section=(title,items,hidden,label,cnt)=>el('section',{class:'logs-pick-sec'},
    el('div',{class:'logs-pick-head'},el('h4',{},title),el('span',{class:'sp'}),
      el('button',{type:'button',onclick:()=>{items.forEach(i=>hidden.delete(i));change()}},'All'),
      el('button',{type:'button',onclick:()=>{items.forEach(i=>hidden.add(i));change()}},'None')),
    ...(items.length?items.map(i=>el('div',{class:'logs-pick-row'},
      el('label',{},el('input',{type:'checkbox',checked:!hidden.has(i),onchange:e=>{e.target.checked?hidden.delete(i):hidden.add(i);change()}}),
        el('span',{class:'logs-pick-name'},label(i)),el('small',{},String(cnt[i]||0))),
      el('button',{type:'button',class:'logs-pick-only',title:'Show only this',onclick:()=>{items.forEach(x=>x===i?hidden.delete(x):hidden.add(x));change()}},'Only'))):[el('div',{class:'logs-pick-empty'},'Nothing logged yet')]));
  pop.replaceChildren(
    section('Categories',cats,LOGS.hideCat,c=>LOG_CAT_LABEL[c],counts.cat),
    section('Sources',srcs,LOGS.hideSrc,x=>x,counts.src),
    el('div',{class:'logs-pick-foot'},el('button',{type:'button',onclick:()=>{LOGS.hideCat.clear();LOGS.hideSrc.clear();change()}},'Reset to show everything')))}
function setLogPick(open){const pop=$('#logs-pick-pop');pop.hidden=!open;$('#logs-pick').setAttribute('aria-expanded',String(open));paintLogPick()}
$('#logs-pick').onclick=e=>{e.stopPropagation();setLogPick($('#logs-pick-pop').hidden)};
document.addEventListener('mousedown',e=>{if(!$('#logs-pick-pop').hidden&&!e.target.closest('.logs-pick-wrap'))setLogPick(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#logs-pick-pop').hidden)setLogPick(false)});
$('#logs-range').onchange=e=>{LOGS.range=e.target.value;renderLogs()};
(()=>{const saved=Number(localStorage.getItem('sh_logs_limit'));if(LOG_SCALES.includes(saved)){LOGS.limit=saved;$('#logs-limit').value=String(saved)}})();
$('#logs-limit').onchange=e=>{LOGS.limit=Number(e.target.value);try{localStorage.setItem('sh_logs_limit',String(LOGS.limit))}catch(x){}
  LOGS.heights.clear();renderLogs();loadLogs()};   // ids re-pad to the new scale at once, then more history loads in
$('#logs-search').oninput=e=>{LOGS.search=e.target.value;renderLogs()};
$('#logs-follow').onclick=()=>{LOGS.follow=!LOGS.follow;syncFollow();if(LOGS.follow)loadLogs()};
$('#logs-fold').onclick=()=>{LOGS.expanded.clear();renderLogs()};
$('#logs-unfold').onclick=()=>{LOGS.expanded=new Set(visibleLogs().map(entry=>entry.id));LOGS.follow=false;syncFollow();renderLogs()};
/* Multi-line selection: Ctrl/Cmd+click toggles a line, Shift+click selects a range, Ctrl+C copies, Esc clears. */
const selectedLogs=()=>LOGS.entries.filter(x=>LOGS.sel.has(x.id));
async function copySelectedLogs(){const list=selectedLogs();if(!list.length)return;
  try{await desk.clipWrite({text:formatLogs(list,'log')});toast(`${list.length} log line${list.length===1?'':'s'} copied`,true)}catch(e){toast('Could not copy logs: '+e.message)}}
function paintLogSel(){const bar=$('#logs-selbar');if(!bar)return;const n=LOGS.sel.size;bar.hidden=!n;
  const hc=$('#logs-checkall');if(hc){const tot=LOGS.view?LOGS.view.visible.length:0;hc.checked=!!n&&n>=tot&&tot>0;hc.indeterminate=!!n&&n<tot;document.querySelector('.logs-table').classList.toggle('has-sel',!!n)}
  if(n)bar.replaceChildren(el('b',{},`${n} line${n===1?'':'s'} selected`),
    el('button',{type:'button',class:'pri',onclick:copySelectedLogs},icon('copy',13),'Copy'),
    el('button',{type:'button',onclick:()=>{LOGS.sel=new Set(visibleLogs().map(x=>x.id));renderLogs()}},'Select all'),
    el('button',{type:'button',onclick:()=>{LOGS.sel.clear();renderLogs()}},'Clear'))}
document.addEventListener('keydown',e=>{
  if(S.view!=='logs'||e.target.closest&&e.target.closest('input,textarea,select,dialog'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&LOGS.sel.size&&!getSelection().toString()){e.preventDefault();copySelectedLogs()}
  else if(e.key==='Escape'&&LOGS.sel.size&&$('#logs-menu').hidden&&$('#logs-pick-pop').hidden){LOGS.sel.clear();renderLogs()}});
$('#logs-checkall').onclick=e=>{e.preventDefault();const v=visibleLogs();LOGS.follow=false;syncFollow();LOGS.sel=(LOGS.sel.size&&LOGS.sel.size>=v.length)?new Set():new Set(v.map(x=>x.id));renderLogs()};
const copyVisibleLogs=async()=>{setLogsMenu(false);try{await desk.clipWrite({text:formatVisibleLogs('log')});toast('Visible logs copied',true)}catch(e){toast('Could not copy logs: '+e.message)}};
$('#logs-copy').onclick=copyVisibleLogs;$('#logs-copy2').onclick=copyVisibleLogs;
document.querySelectorAll('[data-log-export]').forEach(button=>button.onclick=()=>{
  const format=button.dataset.logExport,content=formatVisibleLogs(format),mime=format==='jsonl'?'application/x-ndjson':'text/plain';
  triggerDownload(new Blob([content],{type:mime}),`synchub-log-${stamp()}.${format}`);setLogsMenu(false)});
$('#logs-fullscreen').onclick=async()=>{
  setLogsMenu(false);const shell=$('#logs-shell');
  try{if(document.fullscreenElement===shell)await document.exitFullscreen();else await shell.requestFullscreen()}
  catch(e){toast('Could not toggle full screen: '+e.message)}};
document.addEventListener('fullscreenchange',()=>{$('#logs-fs-label').textContent=document.fullscreenElement===$('#logs-shell')?'Exit full screen':'Full screen'});
const logSettings=()=>{setLogsMenu(false);openCfg().then(()=>sdTab('storage'))};
$('#logs-wizard').onclick=logSettings;$('#logs-wizard2').onclick=logSettings;
$('#logs-folder').onclick=async()=>{setLogsMenu(false);try{await desk.openLogFolder()}catch(e){toast('Could not open log folder: '+e.message)}};
const clearLogs=async()=>{
  setLogsMenu(false);
  if(!await ask({title:'Clear application logs?',msg:'This permanently deletes the local diagnostic log files.',ok:'Clear logs',input:false,danger:true}))return;
  try{const result=await desk.clearLogs();LOGS.entries=[];LOGS.truncated=false;renderLogs();toast(`Cleared ${result.removed} log file${result.removed===1?'':'s'}`,true)}
  catch(e){toast('Could not clear logs: '+e.message)}};
$('#logs-clear').onclick=clearLogs;$('#logs-trash').onclick=clearLogs;
setInterval(()=>{if(S.view==='logs'&&LOGS.follow&&Date.now()-LOGS.lastLoad>=(LOGS.limit>10000?15000:1900))loadLogs()},2000);   // big scales poll gently

/* ---------- Sync button, settings, keys ---------- */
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
async function openCfg(){
  SET=await desk.getSettings();$('#url').value=SET.url;$('#pw').value='';setPasswordVisible(false);$('#pw').placeholder=SET.connected?'Saved. Leave blank to keep it':'';
  $('#o_enter_save').checked=SET.enter_to_save;$('#o_compact').checked=localStorage.getItem(COMPACT_KEY)==='1';$('#o_peek').checked=peekOn();updateComposerSubmitHint();
  $('#o_ctx').checked=SET.context_menu;$('#o_login').checked=SET.launch_at_startup;$('#o_min').checked=SET.start_minimized;$('#o_mtray').checked=SET.minimize_to_tray;$('#o_ctray').checked=SET.close_to_tray;$('#log_retention').value=String(SET.log_retention_days);
  $('#startup-folder').disabled=!SET.startup_shortcut_supported;
  $('#startup-status').textContent=!SET.startup_shortcut_supported?'Only available on Windows':SET.startup_error?SET.startup_error:SET.startup_shortcut_exists?'Shortcut is in the Startup folder'+(SET.startup_dev?' (dev build: launches electron with this app folder)':''):SET.launch_at_startup?'Shortcut missing: press Save to recreate it':'Off: turn on "Launch at startup" and Save';
  $('#sdstatus').className='sd-status'+(SET.connected?'':' off');$('#sdstatus-t').textContent=SET.connected?'Connected to Google Drive':'Not connected. Paste your web app URL and passcode.';sdTab('conn');dlg.showModal()}
async function reload(){S.authFail=false;S.ver=null;D.cache={};D.data=null;render();paintSync();if(!SET.connected)return;if(S.view==='drive')driveGo(null);else mutate('list')}
$('#dx').onclick=()=>dlg.close();
$('#sdnav').addEventListener('click',e=>{const b=e.target.closest('button[data-tab]');if(b)sdTab(b.dataset.tab)});
function sdTab(t){document.querySelectorAll('#sdnav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));document.querySelectorAll('.sd-pane').forEach(p=>p.classList.toggle('on',p.dataset.pane===t))}
$('#startup-folder').onclick=async()=>{try{const r=await desk.openStartupFolder();$('#startup-status').textContent=r.exists?'Shortcut found in Startup folder':'No shortcut found in Startup folder'}catch(e){toast(e.message)}};
$('#ds').onclick=async()=>{try{SET=await desk.saveSettings({url:$('#url').value.trim(),pw:$('#pw').value,context_menu:$('#o_ctx').checked,launch_at_startup:$('#o_login').checked,start_minimized:$('#o_min').checked,minimize_to_tray:$('#o_mtray').checked,close_to_tray:$('#o_ctray').checked,enter_to_save:$('#o_enter_save').checked,log_retention_days:Number($('#log_retention').value)});if(SET.startup_error)toast(SET.startup_error);localStorage.setItem(COMPACT_KEY,$('#o_compact').checked?'1':'0');try{localStorage.setItem(PEEK_KEY,$('#o_peek').checked?'1':'0')}catch(e){}hidePeek(true);document.body.classList.toggle('compact',$('#o_compact').checked);updateComposerSubmitHint();dlg.close();reload()}catch(e){toast('Could not save settings: '+e.message)}};
$('#dforget').onclick=async()=>{if(!await ask({title:'Forget credentials?',msg:'The saved URL and passcode are removed from this computer.',ok:'Forget',input:false,danger:true}))return;SET=await desk.saveSettings({forget:true});S.items=[];D.data=null;D.cache={};dlg.close();reload()};
desk.onOpenSettings(openCfg);
desk.onAction(a=>{if(a==='paste')pasteClipboard();else if(a==='copy-latest')copyNewest()});
addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key===','){e.preventDefault();openCfg();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'&&!MOBILE.matches){e.preventDefault();toggleSide();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openQuickSwitcher();return}
  if(e.key==='Escape')$('#lb')?.remove();
  if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)||document.activeElement.isContentEditable||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
  if(e.key==='/'){e.preventDefault();$('#q').focus()}
  if(e.key==='Backspace'&&S.view==='drive'){e.preventDefault();driveUp()}
  if((e.key==='n'||e.key==='N')&&S.view==='hub'){e.preventDefault();$('#txt').focus()}
  if((e.key==='c'||e.key==='C')&&S.view==='hub'&&!getSelection().toString()){e.preventDefault();copyNewest()}});
setInterval(paintSync,5000);setInterval(()=>{if(S.view==='activity'&&!document.hidden)renderActivity()},15000);
setInterval(()=>document.querySelectorAll('.ago[data-ts]').forEach(n=>{n.textContent=ago(+n.dataset.ts)}),30000);

render();paintSync();
desk.sync.list().then(l=>{FS=l;paintSync()});
desk.getSettings().then(s=>{SET=s;updateComposerSubmitHint();render();paintSync();if(s.connected)mutate('list');else openCfg()});
