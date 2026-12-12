/* folders.js: synced Folders page, Add folder dialog and the Drive folder picker. */
/* ---------- Folders view ---------- */
const syncOf=f=>FS.find(s=>s.remoteId===f.id);
const syncSig=()=>FS.map(f=>[f.remoteId,f.status,f.paused].join(':')).join('|');let driveSyncSig='';
desk.onSync(l=>{FS=l;paintSync();renderSide();renderHead();if(S.view==='folders')renderFolders();if(S.view==='activity')renderActivity();
  if(S.view==='drive'){const g=syncSig();if(g!==driveSyncSig){driveSyncSig=g;renderDrive()}}});
desk.onGoto(()=>{S.view='folders';desk.sync.list().then(l=>{FS=l;render()})});
desk.onSyncError(m=>toast(m));
const syncText=f=>f.paused?'Paused':f.status==='syncing'?'Syncing… '+(f.progress||''):f.status==='error'?'Error':(f.lastSync?'Up to date · '+ago(f.lastSync):'Waiting to sync');
const failVerb={up:'Upload',down:'Download',conflict:'Conflict',dellocal:'Delete locally',delremote:'Delete on Drive',mkdir:'Create folder',delremotedir:'Delete Drive folder'};
function folderIssue(f){
  if(f.status==='error'){
    const fails=f.fails||[],shown=fails.slice(0,3);
    return el('div',{class:'ferr',role:'alert'},icon('alert',16),
      el('div',{class:'ferr-t'},el('b',{},f.error||f.msg||'Sync failed'),
        ...shown.map(x=>el('small',{title:x.msg},`${failVerb[x.action]||x.action}: ${x.path} — ${x.msg}`)),
        fails.length>shown.length?el('small',{},`…and ${fails.length-shown.length} more (see Activity log)`):'',
        el('small',{class:'ferr-hint'},f.retryAt&&f.retryAt>Date.now()?'Retries automatically every 30 s.':'Retrying…')),
      el('button',{class:'pri ferr-retry',type:'button',onclick:()=>desk.sync.now(f.id)},icon('sync',14),'Retry'))}
  if(f.msg&&!f.paused)return el('div',{class:'fwarn'},icon('alert',15),el('span',{},f.msg));
  return ''}
async function stopSyncFolder(f){
  await desk.sync.remove(f.id);await loadUnlinked();toast('Unlinked. Files were kept, and you can relink from the list.',true)}
function syncBadge(s){return el('span',{class:'sbadge '+(s.paused?'paused':s.status),title:syncText(s)},icon('fsync',11),s.paused?'Paused':s.status==='syncing'?'Syncing':s.status==='error'?'Sync error':'Synced')}
const syncActions=s=>[DT.act('sync','Sync now',()=>syncNow(s.id)),DT.act(s.paused?'play':'pause',s.paused?'Resume sync':'Pause sync',()=>desk.sync.pause(s.id,!s.paused)),DT.act('folder','Open local folder',()=>desk.sync.open(s.id))];
const syncMenu=s=>[{label:'Sync now',icon:'sync',run:()=>syncNow(s.id)},{label:s.paused?'Resume sync':'Pause sync',icon:s.paused?'play':'pause',run:()=>desk.sync.pause(s.id,!s.paused)},{label:'Open local folder',icon:'folder',run:()=>desk.sync.open(s.id)}];
/* ---------- Sync: folder list on the left (like chats), Activity and Files on the right (like Drive) ---------- */
const REM={list:null,loading:false,err:'',at:0};
const SYV={sel:'',tab:'activity',path:'',grid:false,files:null,filesKey:'',filesAt:0,remote:new Map(),sig:{},trayOpen:true};
async function syncNow(id){
  const f=FS.find(x=>x.id===id),d=(f&&f.pendingDels)||[];
  if(d.length&&!await ask({title:`Delete ${d.length} items?`,msg:d.slice(0,12).join(' • ')+(d.length>12?` • …and ${d.length-12} more`:''),ok:'Delete them',input:false,danger:true}))return;
  desk.sync.now(id)}
async function trashRemotes(list){
  if(!list.length||!await ask({title:`Delete “${list[0].name}” from Drive?`,msg:'The folder and its files move to the Drive trash. Computers that sync it will stop.',ok:'Delete',input:false,danger:true}))return;
  for(const r of list){try{await api('dtrash',{id:r.id});REM.list=(REM.list||[]).filter(x=>x.id!==r.id);toast('Moved to Drive trash',true)}catch(e){toast('Could not delete “'+r.name+'”: '+e.message)}}
  renderFolders();loadRemotes(true)}
const remoteMenu=r=>[{label:'Link to this computer…',icon:'link',run:()=>pullRemote(r)},{label:'Copy Drive link',icon:'link',run:()=>copyDriveLink(r.id,true)},'-',{label:'Delete from Drive',icon:'trash',danger:true,run:()=>trashRemotes([r])}];
async function loadRemotes(force){
  if(desk.isWeb||!SET.connected||REM.loading)return;
  if(!force&&REM.at&&Date.now()-REM.at<20000)return;
  REM.loading=true;
  try{const x=await api('dlist',{},{bg:true});REM.list=x.folders||[];REM.err=''}catch(e){REM.err=e.message}
  REM.loading=false;REM.at=Date.now();if(S.view==='folders')renderFolders()}
setInterval(()=>{if(S.view==='folders'&&!document.hidden)loadRemotes(true)},45000);
const pullRemote=r=>linkDialog({id:r.id,name:r.name});
const said=r=>{if(r&&r.error)toast(r.error);return r&&!r.error};
const localName=f=>f.path.replace(/[\\/]+$/,'').split(/[\\/]/).pop()||f.path;
let UNLINKED=[];
async function loadUnlinked(){UNLINKED=await desk.sync.unlinked()||[];if(S.view==='folders')renderFolders()}
async function relinkOld(u){if(said(await desk.sync.link(u.path,{id:u.remoteId,name:u.name},'')))await loadUnlinked()}
/* One dialog for every link: a folder here on one side, any Drive folder (or a new name) on the other. */
function linkDialog(drive){
  let dir='',pick=drive||null;
  const d=el('dialog',{class:'sy-dlg'}),here=el('small',{},'No folder chosen'),there=el('small',{}),
    name=el('input',{type:'text',placeholder:'Name on Drive','aria-label':'Name on Drive'}),sub=el('input',{type:'text',placeholder:'Leave empty to use the chosen folder itself','aria-label':'New subfolder name'});
  const ok=el('button',{type:'button',class:'pri'},'Link'),auto=()=>dir?dir.replace(/[\\/]+$/,'').split(/[\\/]/).pop():'';
  const paint=()=>{here.textContent=dir||'No folder chosen';there.textContent=pick?'Existing folder: '+pick.name:'A new folder (or the one already using this name)';name.hidden=!!pick;name.placeholder=sub.value.trim()||auto()||'Name on Drive';ok.disabled=!dir};
  sub.oninput=paint;
  const close=()=>{d.close();d.remove()};
  ok.onclick=async()=>{ok.disabled=true;const s=sub.value.trim();
    const r=await desk.sync.link(dir,pick||{name:name.value.trim()||s||auto()},s);
    if(said(r)){close();await loadUnlinked();loadRemotes(true)}else paint()};
  d.addEventListener('cancel',close);
  d.append(el('h2',{},'Link folders'),
    el('b',{},'On this computer'),here,el('button',{type:'button',onclick:async()=>{const r=await desk.sync.pick();if(r){dir=r.path;paint()}}},'Choose folder…'),
    el('label',{},'Create a new folder inside it (optional)',sub),
    el('b',{},'On Drive'),there,name,
    el('div',{class:'sy-choices'},el('button',{type:'button',onclick:()=>pickDriveFolder(x=>{pick=x;paint()})},'Choose existing…'),el('button',{type:'button',onclick:()=>{pick=null;paint()}},'Use a new name')),
    el('small',{},'Files already on either side are merged. Nothing is deleted when you link.'),
    el('div',{class:'sy-dlg-end'},el('button',{type:'button',onclick:close},'Cancel'),ok));
  document.body.append(d);paint();d.showModal()}
async function renameFolder(f,onDrive){
  const name=await ask({title:onDrive?'Rename on Drive':'Rename on this computer',label:'Folder name',value:onDrive?f.name:localName(f),ok:'Rename',msg:onDrive?'Folder names on the computers stay as they are.':'The Drive name stays as it is.'});
  if(name&&said(await (onDrive?desk.sync.renameRemote:desk.sync.renameLocal)(f.id,name)))loadRemotes(true)}
const locate=async f=>said(await desk.sync.relink(f.id));
const remapDrive=f=>pickDriveFolder(async x=>said(await desk.sync.remap(f.id,x.id,x.name)));

const avatar=(name,cloud)=>el('span',{class:'sy-av'+(cloud?' cloud':''),style:'--h:'+([...name].reduce((a,c)=>a*31+c.charCodeAt(0),7)%360)},(name.trim()[0]||'?').toUpperCase(),cloud?el('i',{},'☁'):'');
const fileChip=l=>{const n=syBase(l.slice(2)),x=n.includes('.')?n.split('.').pop().slice(0,4):'file';return el('span',{class:'sy-ext',style:'--h:'+([...x.toLowerCase()].reduce((a,c)=>a*31+c.charCodeAt(0),7)%360)},x.toUpperCase())};
const needsYou=f=>f.status==='error'||(f.pendingDels||[]).length||(f.conflicts||[]).length||!!f.msg;
function stateOf(f){
  if(f.paused)return{k:'paused',g:'❚❚',t:'Paused'};
  if(f.status==='syncing')return{k:'busy',g:'↻',t:f.progress?'Syncing '+f.progress:'Checking…'};
  if(needsYou(f))return{k:'err',g:'!',t:(f.conflicts||[]).length?`${f.conflicts.length} conflict${f.conflicts.length>1?'s':''}`:(f.pendingDels||[]).length?'Deletions to review':'Needs attention'};
  return f.lastSync?{k:'ok',g:'✓',t:'In sync'}:{k:'wait',g:'◷',t:'Waiting'}}
const lastAct=f=>Math.max(f.hist&&f.hist[0]?f.hist[0].t:0,f.lastPushAt||0,f.lastPullAt||0);
const syBase=p=>p.replace(/\/$/,'').split('/').pop();
const syBytes=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(1)+' GB';
const syMark=s=>el('span',{class:'sy-st '+s.k,title:s.t},s.g);
const syBtn=(ic,label,run,cls='')=>el('button',{type:'button',class:cls,title:label,onclick:run},icon(ic,15),label);
const syIb=(ic,label,run)=>el('button',{type:'button',class:'iconbtn',title:label,'aria-label':label,onclick:run},icon(ic,16));
function syOnce(key,sig,build){if(SYV.sig[key]===sig)return false;SYV.sig[key]=sig;build();return true}
function selectSync(key){SYV.sel=key;SYV.path='';SYV.files=null;SYV.filesKey='';renderFolders()}

function entries(){
  const q=S.q.trim().toLowerCase(),here=new Set(FS.map(f=>f.remoteId));
  const out=FS.map(f=>({key:f.id,name:localName(f),t:lastAct(f)||f.lastSync||0,f}));
  for(const u of UNLINKED)if(!here.has(u.remoteId)){here.add(u.remoteId);out.push({key:'r:'+u.remoteId,name:u.name,t:0,r:{id:u.remoteId,name:u.name},u})}
  for(const r of REM.list||[])if(!here.has(r.id))out.push({key:'r:'+r.id,name:r.name,t:r.updated||0,r});
  return out.filter(x=>(x.name+' '+(x.f?x.f.name:'')).toLowerCase().includes(q)).sort((a,b)=>b.t-a.t)}
const folderMenu=f=>[{label:'Sync now',icon:'sync',run:()=>syncNow(f.id)},{label:f.paused?'Resume':'Pause',icon:f.paused?'play':'pause',run:()=>desk.sync.pause(f.id,!f.paused)},{label:'Open local folder',icon:'folder',run:()=>desk.sync.open(f.id)},{label:'Copy Drive link',icon:'link',run:()=>copyDriveLink(f.remoteId,true)},'-',{label:'Rename on this computer…',icon:'folder',run:()=>renameFolder(f,false)},{label:'Rename on Drive…',icon:'fsync',run:()=>renameFolder(f,true)},{label:'Change local folder…',icon:'folder',run:()=>locate(f)},{label:'Change Drive folder…',icon:'fsync',run:()=>remapDrive(f)},'-',{label:'Unlink',icon:'x',danger:true,run:()=>stopSyncFolder(f)}];
function listRow(x){
  const f=x.f,s=f&&stateOf(f),h=f&&f.hist&&f.hist[0],last=h&&h.files&&h.files[0];
  const sub=!f?(x.u?'Unlinked · '+x.u.path:'On Drive only'):f.status==='syncing'||needsYou(f)||f.paused?s.t:f.name!==x.name?'Drive: '+f.name:last?last:s.t;
  const row=el('div',{class:'sy-row'+(SYV.sel===x.key?' on':''),tabindex:'0',role:'button',onclick:()=>{SYV.mob='detail';selectSync(x.key)},onkeydown:e=>{if(e.key==='Enter'){SYV.mob='detail';selectSync(x.key)}}},
    avatar(x.name,!f),
    el('div',{class:'sy-txt'},el('b',{title:x.name},x.name),el('small',{title:sub},sub)),
    el('div',{class:'sy-meta'},el('small',{},x.t?ago(x.t):''),f?syMark(s):el('button',{type:'button',class:'pri sy-get',onclick:e=>{e.stopPropagation();x.u?relinkOld(x.u):pullRemote(x.r)}},x.u?'Relink':'Link')));
  row.addEventListener('contextmenu',e=>showContextMenu(e,x.name,f?folderMenu(f):remoteMenu(x.r)));
  return row}

async function resolveConflict(f,c,choice){const r=await desk.sync.resolve(f.id,c.cn,choice);if(r&&r.error)toast(r.error)}
function bubbles(f){
  const out=[];let day='';
  const bubble=(mine,t,lines)=>{if(!lines.length)return;
    const verb={'↑':'uploaded','↓':'received','−':'deleted','×':'deleted'};
    const kinds=[...new Set(lines.map(l=>l[0]))],title=lines.length===1?syBase(lines[0].slice(2))+' '+(verb[kinds[0]]||''):lines.length+' files '+(kinds.length===1?verb[kinds[0]]:'changed');
    out.push(el('div',{class:'sy-bub '+(mine?'me':'them')},el('small',{},(mine?'This computer':'Another computer')+' · '+new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})),
      lines.length>1?el('details',{},el('summary',{},title),...lines.map(l=>el('div',{title:l.slice(2)},l))):el('div',{class:'sy-one'},fileChip(lines[0]),el('b',{title:lines[0].slice(2)},title)),
      mine?el('span',{class:'sy-tick',title:'On Drive'},'✓'):''))};
  for(const e of [...(f.hist||[])].reverse()){
    const d=new Date(e.t).toDateString();if(d!==day){day=d;out.push(el('div',{class:'sy-day'},d===new Date().toDateString()?'Today':new Date(e.t).toLocaleDateString()))}
    if(e.linked){out.push(el('div',{class:'sy-day'},'Folder linked'));continue}
    const files=e.files||[];bubble(false,e.t,files.filter(l=>l[0]==='↓'||l[0]==='×'));bubble(true,e.t,files.filter(l=>l[0]==='↑'||l[0]==='−'))}
  for(const c of f.conflicts||[])out.push(el('div',{class:'sy-bub them warn'},el('small',{},'Conflict · changed on both computers'),el('b',{},c.p),el('small',{},'Your version is saved as '+syBase(c.cn)),
    el('div',{class:'sy-choices'},el('button',{type:'button',onclick:()=>resolveConflict(f,c,'mine')},'Keep mine'),el('button',{type:'button',onclick:()=>resolveConflict(f,c,'theirs')},'Keep theirs'),el('button',{type:'button',onclick:()=>resolveConflict(f,c,'both')},'Keep both'))));
  if((f.pendingDels||[]).length)out.push(el('div',{class:'sy-bub me warn'},el('b',{},f.pendingDels.length+' deletions were held back'),el('div',{class:'sy-choices'},el('button',{type:'button',onclick:()=>syncNow(f.id)},'Review'))));
  return out.length?out:[el('div',{class:'sy-day'},'No changes yet')]}

async function openSynced(f,p){const e=await desk.sync.openFile(f.id,p);if(e)toast(e)}
const driveView=id=>window.open('https://drive.google.com/file/d/'+encodeURIComponent(id)+'/view','_blank','noopener');
function loadFiles(f,r){
  const key=(f?f.id:r.id)+'|'+SYV.path,stamp=f?f.status+f.lastSync+(f.active||[]).length:'';
  if(SYV.filesKey===key&&SYV.stamp===stamp&&Date.now()-SYV.filesAt<(f?3000:60000))return;
  if(SYV.filesKey!==key)SYV.files=null;
  SYV.filesKey=key;SYV.stamp=stamp;SYV.filesAt=Date.now();
  const cur=SYV.path.split('/').pop();
  const get=f?desk.sync.files(f.id,SYV.path):api('dlist',{cur:cur||r.id},{bg:true}).then(x=>({items:[...(x.folders||[]).map(d=>({name:d.name,path:d.id,dir:true})),...(x.files||[]).map(d=>({name:d.name,path:d.id,rid:d.id,size:d.size,mtime:d.updated}))]}));
  get.catch(e=>({error:e.message})).then(x=>{if(SYV.filesKey===key){SYV.files=x;if(S.view==='folders')renderFolders()}})}
/* Files pane: File Explorer style. Address bar, command toolbar, grouped sections (Folders, then one per file type), Name / Date modified / Size. */
const exSize=n=>n==null?'':Math.max(1,Math.ceil(n/1024)).toLocaleString()+' KB';
const exDate=t=>{if(!t)return '';const d=new Date(t);return d.toLocaleDateString()+' '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
const exExt=n=>{const i=n.lastIndexOf('.');return i>0?n.slice(i+1).toUpperCase():''};
SYV.pick=SYV.pick||new Set();SYV.sort=SYV.sort||{k:'name',d:1};SYV.q=SYV.q||'';
function filesPane(f,r){
  const x=SYV.files;
  if(!x)return[el('div',{class:'sy-day'},'Loading…')];
  if(x.error)return[el('div',{class:'sy-day'},x.error)];
  const parts=SYV.path?SYV.path.split('/'):[];
  const go=p=>{SYV.pick.clear();SYV.q='';SYV.path=p;renderFolders()};
  const names=SYV.names=SYV.names||{};
  const items=x.items,local=!!f&&!!desk.sync.fs;
  const keyOf=i=>i.path;
  const refresh=()=>{SYV.filesAt=0;SYV.filesKey='';SYV.files=null;SYV.pick.clear();renderFolders()};
  const open=i=>{if(i.dir){names[i.path]=i.name;go(f?i.path:[...parts,i.path].join('/'))}else if(f)openSynced(f,i.path);else driveView(i.rid)};
  const fsDo=async(op,a,okMsg)=>{const res=await desk.sync.fs(f.id,op,a);if(res&&res.error){toast(res.error);return false}if(okMsg)toast(okMsg,true);refresh();return true};
  const sel=()=>items.filter(i=>SYV.pick.has(keyOf(i)));
  const clip=()=>SYV.clip&&SYV.clip.items.length?SYV.clip:null;
  const setClip=(move)=>{const s=sel();if(!s.length)return;SYV.clip={fid:f.id,move,items:s.map(i=>i.path)};toast((move?'Cut ':'Copied ')+(s.length===1?'“'+s[0].name+'”':s.length+' items'),true);paint()};
  const paste=dir=>{const c=clip();if(!c)return;fsDo('paste',{from:c.fid,rels:c.items,dir:dir??SYV.path,move:c.move},'Pasted').then(ok=>{if(ok&&c.move)SYV.clip=null})};
  const create=async(kind)=>{const nm=await ask({title:kind==='mkdir'?'New folder':'New text document',label:'Name',value:kind==='mkdir'?'New folder':'New document.txt',ok:'Create'});if(nm)fsDo(kind,{dir:SYV.path,name:nm})};
  const rename=async i=>{const nm=await ask({title:'Rename',label:'New name',value:i.name,ok:'Rename'});if(nm&&nm!==i.name)fsDo('rename',{rel:i.path,name:nm})};
  const del=async list=>{if(!list.length)return;const one=list.length===1;
    if(!await ask({title:one?`Delete “${list[0].name}”?`:`Delete ${list.length} items?`,msg:'They move to the Recycle Bin on this computer. Sync removes them from Drive as well.',ok:'Delete',input:false,danger:true}))return;
    fsDo('trash',{rels:list.map(i=>i.path)},one?'Deleted':list.length+' items deleted')};
  const copyLink=i=>i.rid?copyDriveLink(i.rid,false):toast('Drive link is available once the file has synced');
  const selectAll=()=>{items.forEach(i=>SYV.pick.add(keyOf(i)));paint()};
  const sortItem=(k,label)=>({label:'Sort by '+label,icon:'sort',active:SYV.sort.k===k,meta:SYV.sort.k===k?(SYV.sort.d>0?'▲':'▼'):'',run:()=>{SYV.sort=SYV.sort.k===k?{k,d:-SYV.sort.d}:{k,d:1};paint()}});
  const D=(label,icon,run,o={})=>({label,icon,run,...o});
  const itemMenu=i=>{const s=sel(),multi=s.length>1,one=s[0]||i;
    return[
      {heading:'Open',tone:'var(--acc)'},
      D(i.dir?'Open folder':'Open',i.dir?'folder':'eye',()=>open(i),{disabled:multi,meta:'Enter'}),
      ...(local?[D('Show in file explorer','expand',()=>desk.sync.fs(f.id,'reveal',{rel:i.path}),{disabled:multi})]:[]),
      {heading:'Edit',tone:'var(--ok)'},
      D('Cut','fold',()=>setClip(true),{disabled:!local,meta:'Ctrl+X'}),
      D('Copy','copy',()=>setClip(false),{disabled:!local,meta:'Ctrl+C'}),
      ...(i.dir&&!multi?[D('Paste into folder','paste',()=>paste(i.path),{disabled:!local||!clip(),meta:'Ctrl+V'})]:[]),
      D('Rename','edit',()=>rename(one),{disabled:!local||multi,meta:'F2'}),
      {heading:'Share',tone:'var(--warn)'},
      D('Copy Drive link','link',()=>copyLink(one),{disabled:multi||!one.rid}),
      ...(one.rid?[D('Version history (in Drive)','expand',()=>driveView(one.rid),{disabled:multi})]:[]),
      '-',
      D(multi?`Delete ${s.length} items`:'Delete','trash',()=>del(s.length?s:[i]),{danger:true,disabled:!local,meta:'Del'})]};
  const bgMenu=()=>[
    {heading:'View',tone:'var(--acc)'},
    D('List view','sort',()=>{SYV.grid=false;renderFolders()},{active:!SYV.grid}),
    D('Grid view','group',()=>{SYV.grid=true;renderFolders()},{active:SYV.grid}),
    sortItem('name','name'),sortItem('date','date modified'),sortItem('size','size'),
    {heading:'New',tone:'var(--ok)'},
    D('New folder','plus',()=>create('mkdir'),{disabled:!local,meta:'Ctrl+Shift+N'}),
    D('New text document','page',()=>create('newfile'),{disabled:!local}),
    D('Add files…','upload',async()=>{const a=await desk.sync.addFiles(f.id);if(a&&a.error)toast(a.error);else if(a)refresh()},{disabled:!local}),
    {heading:'Edit',tone:'var(--warn)'},
    D('Paste','paste',()=>paste(),{disabled:!local||!clip(),meta:'Ctrl+V'}),
    D('Select all','check',selectAll,{disabled:!items.length,meta:'Ctrl+A'}),
    {heading:'Folder',tone:'var(--mute)'},
    D('Refresh','sync',refresh,{meta:'F5'}),
    ...(f?[D('Sync now','fsync',()=>syncNow(f.id)),D('Open in file explorer','folder',()=>desk.sync.fs(f.id,'reveal',{rel:SYV.path}))]:[])];
  const tb=(ic,label,run,o={})=>el('button',{type:'button',class:'ex-btn'+(o.danger?' danger':''),title:label+(o.key?' ('+o.key+')':''),'aria-label':label,disabled:o.off?true:null,onclick:run},icon(ic,17));
  const crumb=(label,path,last)=>el('button',{type:'button',class:last?'cur':'',onclick:()=>go(path)},label);
  const upTo=parts.length?parts.slice(0,-1).join('/'):null;
  const addr=el('div',{class:'ex-addr'},
    el('button',{type:'button',class:'ex-btn',title:'Back',disabled:upTo===null,onclick:()=>go(upTo)},icon('back',17)),
    el('button',{type:'button',class:'ex-btn ex-up',title:'Up one level',disabled:upTo===null,onclick:()=>go(upTo)},icon('up',17)),
    tb('sync','Refresh',refresh,{key:'F5'}),
    el('nav',{class:'ex-path','aria-label':'Folder path'},icon('folder',15),el('i',{},'›'),crumb(f?localName(f):r.name,'',!parts.length),
      ...parts.flatMap((p,i)=>[el('i',{},'›'),crumb(f?p:names[p]||'folder',parts.slice(0,i+1).join('/'),i===parts.length-1)])));
  const list=el('div',{class:'ex-list'+(SYV.grid?' grid':'')});
  const count=el('small',{class:'ex-count'});
  const filter=el('input',{type:'search',class:'ex-filter',placeholder:'Filter…','aria-label':'Filter this folder',value:SYV.q,oninput:e=>{SYV.q=e.target.value;paint()}});
  const bar={};let box=null;
  const mk=(k,ic,label,run,o)=>bar[k]=Object.assign(tb(ic,label,run,o),{});
  const cmd=el('div',{class:'ex-cmd'+(SYV.q?' fo':'')},
    mk('new','plus','New folder',()=>create('mkdir'),{off:!local,key:'Ctrl+Shift+N'}),
    el('span',{class:'ex-sep'}),
    mk('cut','fold','Cut',()=>setClip(true),{key:'Ctrl+X'}),mk('copy','copy','Copy',()=>setClip(false),{key:'Ctrl+C'}),mk('paste','paste','Paste',()=>paste(),{key:'Ctrl+V'}),
    mk('ren','edit','Rename',()=>{const s=sel();if(s.length===1)rename(s[0])},{key:'F2'}),
    mk('del','trash','Delete',()=>del(sel()),{danger:true,key:'Del'}),
    el('span',{class:'ex-sep'}),
    ...[['New','plus',()=>[{heading:'Create',tone:'var(--ok)'},D('New folder','plus',()=>create('mkdir'),{disabled:!local,meta:'Ctrl+Shift+N'}),D('New text document','page',()=>create('newfile'),{disabled:!local}),D('Add files…','upload',async()=>{const a=await desk.sync.addFiles(f.id);if(a&&a.error)toast(a.error);else if(a)refresh()},{disabled:!local})]],
      ['Edit','edit',()=>{const s=sel(),p=s.length>0;return[{heading:'Clipboard',tone:'var(--acc)'},D('Cut','fold',()=>setClip(true),{disabled:!local||!p,meta:'Ctrl+X'}),D('Copy','copy',()=>setClip(false),{disabled:!local||!p,meta:'Ctrl+C'}),D('Paste','paste',()=>paste(),{disabled:!local||!clip(),meta:'Ctrl+V'}),{heading:'Manage',tone:'var(--warn)'},D('Rename','edit',()=>rename(s[0]),{disabled:!local||s.length!==1,meta:'F2'}),D('Select all','check',selectAll,{disabled:!items.length,meta:'Ctrl+A'}),'-',D(s.length>1?`Delete ${s.length} items`:'Delete','trash',()=>del(s),{danger:true,disabled:!local||!p,meta:'Del'})]}],
      ['View','group',()=>bgMenu().slice(0,6)]].map(([l,ic,fn])=>el('button',{type:'button',class:'ex-btn ex-m',title:l,onclick:e=>showContextMenu(e,l,fn())},icon(ic,16),l,icon('chev',12))),
    el('button',{type:'button',class:'ex-btn ex-m ex-srch',title:'Filter','aria-label':'Filter',onclick:e=>{cmd.classList.toggle('fo');if(cmd.classList.contains('fo'))filter.focus()}},icon('search',16)),
    el('button',{type:'button',class:'ex-btn ex-view',title:'View',onclick:e=>showContextMenu(e,'View',bgMenu().slice(0,6))},icon('group',16),'View',icon('chev',12)),
    el('span',{class:'ex-grow'}),count,el('label',{class:'ex-search'},icon('search',14),filter));
  function sorted(a){const {k,d}=SYV.sort,c=(p,q)=>p.name.localeCompare(q.name,undefined,{numeric:true,sensitivity:'base'});
    return [...a].sort((p,q)=>k==='date'?d*((p.mtime||0)-(q.mtime||0))||c(p,q):k==='size'?d*((p.size||0)-(q.size||0))||c(p,q):d*c(p,q))}
  const toggle=i=>SYV.pick.has(keyOf(i))?SYV.pick.delete(keyOf(i)):SYV.pick.add(keyOf(i));
  function row(i){
    const on=SYV.pick.has(keyOf(i)),cut=SYV.clip&&SYV.clip.move&&SYV.clip.fid===(f&&f.id)&&SYV.clip.items.includes(i.path);
    const cb=el('input',{type:'checkbox','aria-label':'Select '+i.name,onclick:e=>e.stopPropagation(),onchange:e=>{e.target.checked?SYV.pick.add(keyOf(i)):SYV.pick.delete(keyOf(i));paint()}});cb.checked=on;
    return el('div',{class:'ex-row'+(on?' on':'')+(cut?' cut':''),tabindex:'0',title:i.name,'data-p':i.path,
      onclick:e=>{if(e.target.closest('input,label'))return;if(e.ctrlKey||e.metaKey)toggle(i);else{SYV.pick.clear();SYV.pick.add(keyOf(i))}paint()},
      ondblclick:e=>{if(!e.target.closest('input,label'))open(i)},
      oncontextmenu:e=>{e.stopPropagation();if(!SYV.pick.has(keyOf(i))){SYV.pick.clear();SYV.pick.add(keyOf(i));paint()}showContextMenu(e,sel().length>1?sel().length+' items selected':i.name,itemMenu(i))}},
      el('label',{class:'ex-chk',onclick:e=>e.stopPropagation()},cb),
      i.dir?el('span',{class:'ex-ic dir'},icon('folder',20)):el('span',{class:'ex-ic'},fileChip('  '+i.name)),
      el('span',{class:'ex-name'},el('b',{},i.name),el('small',{},[i.dir?'':exSize(i.size||0),exDate(i.mtime)].filter(Boolean).join(' · '))),
      el('span',{class:'ex-date'},exDate(i.mtime)),el('span',{class:'ex-size'},i.dir?'':exSize(i.size||0)),
      el('button',{type:'button',class:'ex-more',title:'Options','aria-label':'Options for '+i.name,onclick:e=>{e.stopPropagation();if(!SYV.pick.has(keyOf(i))){SYV.pick.clear();SYV.pick.add(keyOf(i));paint()}showContextMenu(e,sel().length>1?sel().length+' items selected':i.name,itemMenu(i))}},icon('more',16)))}
  const th=(k,label,cls)=>el('button',{type:'button',class:'ex-th '+cls+(SYV.sort.k===k?' on':''),onclick:()=>{SYV.sort=SYV.sort.k===k?{k,d:-SYV.sort.d}:{k,d:1};paint()}},label,SYV.sort.k===k?el('i',{},SYV.sort.d>0?'▲':'▼'):'');
  const all=el('input',{type:'checkbox','aria-label':'Select all',onchange:e=>{const q=SYV.q.trim().toLowerCase();for(const i of items)if(!q||i.name.toLowerCase().includes(q))e.target.checked?SYV.pick.add(keyOf(i)):SYV.pick.delete(keyOf(i));paint()}});
  const head=el('div',{class:'ex-head'},el('label',{class:'ex-chk'},all),el('span',{}));
  function paint(){
    const keep=box&&box.contains(document.activeElement);
    const q=SYV.q.trim().toLowerCase(),vis=items.filter(i=>!q||i.name.toLowerCase().includes(q));
    const groups=new Map();
    for(const i of vis){const g=i.dir?'Folders':(exExt(i.name)||'No extension')+' files';(groups.get(g)||groups.set(g,[]).get(g)).push(i)}
    const keys=[...groups.keys()].sort((a,b)=>a==='Folders'?-1:b==='Folders'?1:a.localeCompare(b));
    const out=[];
    for(const g of keys){const g0=sorted(groups.get(g));out.push(el('section',{class:'ex-grp'},el('h4',{},g+' ',el('span',{},'('+g0.length+')')),el('div',{class:'ex-rows'},...g0.map(row))))}
    list.replaceChildren(...(out.length?out:[el('div',{class:'sy-empty'},icon('folder',42),el('b',{},q?'No matches':'This folder is empty'),el('small',{},q?'Try a different filter.':local?'Right-click to create a folder or add files.':'Nothing on Drive here yet.'))]));
    const n=items.length,p=sel().length,one=p===1;
    count.textContent=p?p+' of '+n+' selected':n===1?'1 item':n+' items';
    all.checked=!!vis.length&&vis.every(i=>SYV.pick.has(keyOf(i)));all.indeterminate=!all.checked&&vis.some(i=>SYV.pick.has(keyOf(i)));
    bar.cut.disabled=bar.copy.disabled=bar.del.disabled=!local||!p;bar.ren.disabled=!local||!one;bar.paste.disabled=!local||!clip();
    for(const t of head.querySelectorAll('.ex-th'))t.remove();
    head.append(th('name','Name','nm'),th('date','Date modified','dt'),th('size','Size','sz'));
    if(keep)box.focus({preventScroll:true})}
  paint();
  box=el('div',{class:'ex'+(SYV.grid?' grid':''),tabindex:'-1',
    oncontextmenu:e=>{if(e.target.closest('.ex-row'))return;if(SYV.pick.size){SYV.pick.clear();paint()}showContextMenu(e,localName(f||{path:r.name}),bgMenu())},
    onclick:e=>{if(!e.target.closest('.ex-row,.ex-head')&&SYV.pick.size){SYV.pick.clear();paint()}},
    onkeydown:e=>{if(e.target.closest('input[type=search]'))return;const k=e.key.toLowerCase(),c=e.ctrlKey||e.metaKey,s=sel();
      if(k==='f5'){e.preventDefault();refresh()}
      else if(c&&k==='a'){e.preventDefault();selectAll()}
      else if(!local)return;
      else if(c&&k==='c'&&s.length){e.preventDefault();setClip(false)}
      else if(c&&k==='x'&&s.length){e.preventDefault();setClip(true)}
      else if(c&&k==='v'&&clip()){e.preventDefault();paste()}
      else if(c&&e.shiftKey&&k==='n'){e.preventDefault();create('mkdir')}
      else if(k==='f2'&&s.length===1){e.preventDefault();rename(s[0])}
      else if(k==='delete'&&s.length){e.preventDefault();del(s)}
      else if(k==='enter'&&s.length===1&&!e.target.closest('input')){e.preventDefault();open(s[0])}
      else if(k===' '&&e.target.closest('.ex-row')&&!e.target.closest('input')){e.preventDefault();const i=items.find(v=>v.path===e.target.closest('.ex-row').dataset.p);if(i){toggle(i);paint()}}}},
    SYV.grid?'':head,list);
  return[addr,cmd,box]}

function detail(FVp,x){
  if(!x){syOnce('head','none',()=>FVp.head.replaceChildren());syOnce('body','none',()=>FVp.body.replaceChildren(el('div',{class:'sy-day'},'Upload a folder or download one from Drive to start syncing.')));syOnce('foot','none',()=>FVp.foot.replaceChildren());return}
  const f=x.f,r=x.r,tab=f?SYV.tab:'files',s=f?stateOf(f):null;
  syOnce('head',JSON.stringify([x.key,x.name,tab,s&&s.t,f&&f.paused,f&&f.path,f&&f.name]),()=>FVp.head.replaceChildren(
    avatar(x.name,!f),el('div',{class:'sy-txt'},el('div',{class:'sy-title'},el('b',{},x.name),s?el('span',{class:'sy-chip '+s.k},s.t):el('span',{class:'sy-chip'},x.u?'Unlinked':'On Drive only')),
      el('small',{title:f?f.path+'  ⇄  Drive: '+f.name:''},f?f.path+'  ⇄  Drive: '+f.name:x.u?'Was '+x.u.path:'Not on this computer yet')),
    f?el('div',{class:'sy-tabs'},...[['activity','Activity','sync'],['files','Files','folder']].map(([t,l,ic])=>el('button',{type:'button',class:tab===t?'on':'',onclick:()=>{SYV.tab=t;renderFolders()}},icon(ic,14),l))):'',
    ...(f?[el('div',{class:'sy-acts'},syIb('sync','Sync now',()=>syncNow(f.id)),syIb(f.paused?'play':'pause',f.paused?'Resume':'Pause',()=>desk.sync.pause(f.id,!f.paused)),syIb('folder','Open local folder',()=>desk.sync.open(f.id)),syIb('more','More',e=>showContextMenu(e,x.name,folderMenu(f))))]:[syBtn('link','Link…',()=>pullRemote(r),'pri')])));
  if(tab==='files'){loadFiles(f,r);
    syOnce('body',JSON.stringify([x.key,'files',SYV.path,SYV.grid,SYV.files,SYV.shown===x.key+'files']),()=>FVp.body.replaceChildren(...filesPane(f,r)))}
  else{const el0=FVp.body,atEnd=el0.scrollHeight-el0.scrollTop-el0.clientHeight<40,fresh=SYV.shown!==x.key+tab;
    const drew=syOnce('body',JSON.stringify([x.key,tab,f.hist&&f.hist[0]&&f.hist[0].t,f.conflicts,(f.pendingDels||[]).length]),()=>el0.replaceChildren(...bubbles(f)));
    if(drew&&(fresh||atEnd))el0.scrollTop=el0.scrollHeight}
  FVp.body.dataset.tab=tab;SYV.shown=x.key+tab;
  syOnce('foot',JSON.stringify([x.key,!!f,f&&f.fails,f&&f.error,f&&f.status]),()=>FVp.foot.replaceChildren(...(f?[folderIssue(f),f.status==='error'&&!f.lastSync||/not found/i.test(f.error||'')?syBtn('folder','Locate folder',()=>locate(f)):'',syBtn('plus','Add files',async()=>{const a=await desk.sync.addFiles(f.id);if(a&&a.error)toast(a.error)},'sy-addfiles')]:[])))}

/* Bottom bar for phones and tablets: Folders (the list) / Activity / Files of the chosen folder. */
function paintNav(all){
  const m=SYV.mob||'list',cur=all.find(x=>x.key===SYV.sel),f=cur&&cur.f,tab=f?SYV.tab:'files';
  FV.root.dataset.m=m;FV.root.parentNode.dataset.m=m;
  const attn=FS.filter(needsYou).length;
  const item=(on,ic,label,run,dot,off)=>el('button',{type:'button',class:'sy-nv'+(on?' on':''),disabled:off?true:null,'aria-current':on?'page':null,onclick:run},el('span',{class:'sy-nv-i'},icon(ic,20),dot?el('i',{class:'sy-nv-dot'}):''),el('span',{},label));
  const to=t=>()=>{SYV.mob='detail';SYV.tab=t;renderFolders()};
  const sig=JSON.stringify([m,tab,!!cur,!!f,attn,SYV.sel]);
  if(FV.nav.dataset.sig===sig)return;FV.nav.dataset.sig=sig;
  FV.nav.replaceChildren(
    item(m==='list','fsync','Folders',()=>{SYV.mob='list';renderFolders()},attn>0),
    item(m==='detail'&&tab==='activity','sync','Activity',to('activity'),false,!f),
    item(m==='detail'&&tab==='files','folder','Files',to('files'),false,!cur))}

let FV=null;
function renderFolders(){
  const host=$('#folders');
  if(!FV||FV.root.parentNode!==host){
    FV={list:el('div',{class:'sy-list'}),head:el('div',{class:'sy-head'}),body:el('div',{class:'sy-body'}),foot:el('div',{class:'sy-foot'})};
    const add=e=>showContextMenu(e,'Add a synced folder',[{label:'Upload a folder',icon:'fsync',run:()=>linkDialog()},{label:'Download a folder',icon:'down',run:()=>pickDriveFolder(x=>linkDialog(x))}]);
    FV.nav=el('nav',{class:'sy-nav','aria-label':'Folders sections'});
    FV.root=el('div',{class:'sy'},el('div',{class:'sy-left'},el('div',{class:'sy-add'},el('b',{},'Folders'),syBtn('plus','Add',add,'pri')),FV.list),el('div',{class:'sy-right'},FV.head,FV.body,FV.foot),FV.nav);
    SYV.sig={};host.replaceChildren(FV.root);loadUnlinked()}
  const all=entries();
  if(!all.some(x=>x.key===SYV.sel)){SYV.sel=all[0]?all[0].key:'';SYV.path='';SYV.files=null;SYV.filesKey=''}
  syOnce('list',JSON.stringify([SYV.sel,REM.err,all.map(x=>[x.key,x.name,x.t&&ago(x.t),x.f&&stateOf(x.f).t,x.f&&x.f.name,!!x.u,x.f&&x.f.hist&&x.f.hist[0]&&x.f.hist[0].t])]),()=>FV.list.replaceChildren(...all.map(listRow),REM.err?el('div',{class:'sy-day'},'Could not reach Drive: '+REM.err):''));
  detail(FV,all.find(x=>x.key===SYV.sel));
  paintNav(all);
  loadRemotes(false)}

/* Transfer tray: every file folder sync is moving right now, without blocking the window. */
function renderTray(){
  let t=$('#sy-tray');if(!t){t=el('div',{id:'sy-tray'});document.body.append(t)}
  const live=FS.filter(f=>(f.active||[]).length||f.status==='error'||(f.paused&&f.status==='syncing'));
  const n=live.reduce((a,f)=>a+(f.active||[]).length,0);
  const sig=JSON.stringify([SYV.trayOpen,live.map(f=>[f.id,f.active,f.status,f.paused])]);
  if(t.dataset.sig===sig)return;t.dataset.sig=sig;t.hidden=!live.length;if(!live.length)return t.replaceChildren();
  t.replaceChildren(el('button',{type:'button',class:'sy-th',onclick:()=>{SYV.trayOpen=!SYV.trayOpen;renderTray()}},el('b',{},n?`Syncing ${n} file${n>1?'s':''}`:'Sync needs attention'),el('span',{},SYV.trayOpen?'▾':'▴')),
    ...(SYV.trayOpen?live.map(f=>el('div',{class:'sy-tf'},el('div',{class:'sy-tfh'},el('b',{},f.name),
      f.status==='error'?syIb('sync','Retry',()=>syncNow(f.id)):'',syIb(f.paused?'play':'pause',f.paused?'Resume':'Pause after current files',()=>desk.sync.pause(f.id,!f.paused))),
      ...(f.active||[]).map(([p,pc])=>el('div',{class:'sy-ti'},el('span',{title:p},syBase(p)),el('progress',{max:'100',...(pc?{value:pc}:{})}))),
      f.status==='error'?el('small',{},f.error||f.msg):'')):[]))}
desk.onSync(()=>renderTray());

/* Drive folder browser: the Drive page's own look (breadcrumbs, table, folder tags), used to pick a folder to download. */
function pickDriveFolder(onPick){
  const d=$('#dpick'),box=$('#dpick-list'),crumbs=$('#dpick-path'),q=$('#dpick-q'),sel=$('#dpick-sel'),ok=$('#dpick-ok');
  const used=new Set(FS.map(f=>f.remoteId).filter(Boolean)),usedNames=new Set(FS.map(f=>f.name));
  let cur=null,picked=null,seq=0,loading=false;const cache=new Map();
  const atRoot=()=>!cur||!cur.path||cur.path.length<=1;
  const isUsed=f=>used.has(f.id);
  const parent=()=>cur&&cur.path&&cur.path.length>1?(cur.path.length>2?cur.path[cur.path.length-2]:{id:'',name:'Sync Hub'}):null;
  function paintCrumbs(){
    const p=(cur&&cur.path)||[{id:'',name:'Sync Hub'}];
    crumbs.replaceChildren(...p.flatMap((c,i)=>[...(i?[el('i',{},'/')]:[]),el('button',{type:'button',class:i===p.length-1?'cur':'',onclick:()=>go(i?c.id:'')},i?c.name:'Sync Hub')]))}
  function paintSel(){
    const cn=!atRoot()?cur.path[cur.path.length-1]:null,t=picked||(cn?{id:cn.id,name:cn.name}:null);
    sel.value=t?t.name:'';ok.disabled=!t||used.has(t.id);ok.dataset.id=t?t.id:'';ok.dataset.name=t?t.name:''}
  function paintList(){
    const term=q.value.trim().toLowerCase(),by=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true});
    const dirs=((cur&&cur.folders)||[]).filter(f=>!term||f.name.toLowerCase().includes(term)).sort(by);
    const par=parent();
    const up=par?DT.back(par.name,'Back to '+par.name+' (Backspace)',()=>go(par.id),{cls:'dirrow'}):null;
    const rows=loading?DT.skeleton(4,1):dirs.map(f=>{
      const u=isUsed(f),on=picked&&picked.id===f.id;
      const cb=el('input',{type:'checkbox','aria-label':'Select '+f.name,disabled:u,onchange:e=>{picked=e.target.checked?{id:f.id,name:f.name}:null;paintList();paintSel()}});cb.checked=!!on;
      return el('div',{class:'drow dirrow'+(on?' selected':'')+(u?' used':''),'data-id':f.id,title:u?'Already synced on this computer':'Double-click to open',
        onclick:e=>{if(e.target.closest('input,label'))return;if(!u){picked=on?null:{id:f.id,name:f.name};paintList();paintSel()}},ondblclick:e=>{if(!e.target.closest('input,label'))go(f.id)}},
        el('label',{class:'dcheck',onclick:e=>e.stopPropagation()},cb),
        el('div',{class:'nm'},el('span',{class:'tag dir'},icon('folder',15)),el('b',{title:f.name},f.name),...(u?[el('em',{},'already synced')]:[])),
        el('span',{class:'m',title:new Date(f.updated).toLocaleString()},ago(f.updated)))});
    box.replaceChildren(DT.table(DT.head(['Name',['Last updated','m']]),rows,
      DT.empty('folder',term?'No matches':'No subfolders here',term?'Try a different search.':'Use Select Folder to download this folder, or go back.'),up))}
  async function go(id){
    const my=++seq,key=id||'';picked=null;q.value='';
    if(cache.has(key)){cur=cache.get(key);loading=false}else loading=true;
    paintCrumbs();paintList();paintSel();
    try{const x=await api('dlist',key?{cur:key}:{});if(my!==seq)return;cache.set(key,x);cur=x;loading=false;paintCrumbs();paintList();paintSel()}
    catch(e){if(my!==seq)return;loading=false;box.replaceChildren(el('div',{class:'empty'},el('b',{},'Could not load this Drive folder'),el('p',{},e.message)))}}
  $('#dpick-refresh').onclick=()=>{const k=atRoot()?'':cur.id;cache.delete(k);go(k)};
  q.oninput=paintList;
  const close=()=>d.close();$('#dpick-x').onclick=close;$('#dpick-cancel').onclick=close;d.oncancel=e=>{e.preventDefault();close()};
  box.onkeydown=e=>{if(e.key==='Enter'&&picked)go(picked.id);else if(e.key==='Backspace'){const p=parent();if(p)go(p.id)}};
  ok.onclick=async()=>{const id=ok.dataset.id,name=ok.dataset.name;if(!id)return;close();if(onPick)return onPick({id,name});
    const r=await desk.sync.download(name,id);if(r&&r.error)toast(r.error);else if(r)toast('Downloading “'+name+'” to '+r.path,true)};
  cur=null;d.showModal();go('')}
