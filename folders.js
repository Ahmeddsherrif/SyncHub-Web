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
  if(await ask({title:`Unlink “${f.name}”?`,msg:'Files stay where they are on this computer and on the remote; they just stop syncing.',ok:'Unlink',input:false,danger:true}))desk.sync.remove(f.id)}
function syncBadge(s){return el('span',{class:'sbadge '+(s.paused?'paused':s.status),title:syncText(s)},icon('fsync',11),s.paused?'Paused':s.status==='syncing'?'Syncing':s.status==='error'?'Sync error':'Synced')}
const syncActions=s=>[DT.act('sync','Sync now',()=>desk.sync.now(s.id)),DT.act(s.paused?'play':'pause',s.paused?'Resume sync':'Pause sync',()=>desk.sync.pause(s.id,!s.paused)),DT.act('folder','Open local folder',()=>desk.sync.open(s.id))];
const syncMenu=s=>[{label:'Sync now',icon:'sync',run:()=>desk.sync.now(s.id)},{label:s.paused?'Resume sync':'Pause sync',icon:s.paused?'play':'pause',run:()=>desk.sync.pause(s.id,!s.paused)},{label:'Open local folder',icon:'folder',run:()=>desk.sync.open(s.id)}];
const FSEL=new Set();
async function stopSelectedFolders(list){
  if(await ask({title:`Unlink ${list.length} folder${list.length===1?'':'s'}?`,msg:'Files stay where they are.',ok:'Unlink',input:false,danger:true})){
    for(const f of list)await desk.sync.remove(f.id);
    FSEL.clear();renderFolders()}}
/* ---------- Repository-style Folders: create & push on one computer, pull on another, then both stay linked automatically ---------- */
const FEXP=new Set();   // folders whose push/pull history is open
const REM={list:null,loading:false,err:'',at:0};
const RSEL=new Set();   // remote folders ticked for deletion
async function trashRemotes(list){
  if(!list.length||!await ask({title:list.length===1?`Delete “${list[0].name}” from Drive?`:`Delete ${list.length} remote folders from Drive?`,msg:'The folder and its files move to the Drive trash. Computers that have it linked will stop syncing it.',ok:'Delete',input:false,danger:true}))return;
  let bad=0;for(const r of list){try{await api('dtrash',{id:r.id});RSEL.delete(r.id);REM.list=(REM.list||[]).filter(x=>x.id!==r.id)}catch(e){bad++;toast('Could not delete “'+r.name+'”: '+e.message)}}
  if(bad<list.length)toast(list.length-bad===1?'Moved to Drive trash':(list.length-bad)+' folders moved to Drive trash',true);
  renderRemotes();loadRemotes(true)}
const remoteMenu=r=>[{label:'Pull to this computer',icon:'down',run:()=>pullRemote(r)},{label:'Copy remote link',icon:'link',run:()=>copyDriveLink(r.id,true)},'-',{label:'Delete from Drive',icon:'trash',danger:true,run:()=>trashRemotes([r])}];   // remote folders (Drive › Sync Hub) that can be pulled
async function loadRemotes(force){
  if(desk.isWeb||!SET.connected||REM.loading)return;
  if(!force&&REM.at&&Date.now()-REM.at<20000)return;
  REM.loading=true;if(S.view==='folders')renderRemotes();
  try{const x=await api('dlist',{},{bg:true});REM.list=x.folders||[];REM.err=''}catch(e){REM.err=e.message}
  REM.loading=false;REM.at=Date.now();if(S.view==='folders')renderRemotes()}
setInterval(()=>{if(S.view==='folders'&&!document.hidden)loadRemotes(true)},45000);
async function pullRemote(r){const x=await desk.sync.download(r.name,r.id);if(x&&x.error)toast(x.error);else if(x){toast('Pulled “'+r.name+'” to '+x.path+' — linked, changes now sync both ways',true);loadRemotes(true)}}
async function createAndPush(){
  const name=await ask({title:'New folder',label:'Folder name',ok:'Choose location…',msg:'Creates the folder on this computer and pushes it. Other computers can then pull it by this name.'});
  if(!name)return;
  const r=await desk.sync.create(name);
  if(r&&r.error)toast(r.error);else if(r){toast('Created and pushed “'+r.name+'” — it now syncs automatically',true);loadRemotes(true)}}
async function pushExisting(){
  const r=await desk.sync.upload();
  if(r&&r.error)toast(r.error);else if(r){toast('Pushing “'+r.name+'” — it now syncs automatically',true);loadRemotes(true)}}
const agoOr=(t,none='never')=>t?ago(t):none;
function statusText(f){
  if(f.paused)return'Paused';
  if(f.status==='syncing'){const u=f.nUp||0,d=f.nDown||0;return u&&d?`Pushing ↑${u} · Pulling ↓${d}`:u?`Pushing ↑ ${u}`:d?`Pulling ↓ ${d}`:'Checking…'}
  if(f.status==='error')return'Error';
  return f.lastSync?'In sync':'Waiting'}
const FV={shell:null,shown:[]};
function folderShell(){   // built once; sync progress then only touches the rows that changed
  if(FV.shell)return FV.shell;
  FV.all=DT.selectAll('Select all visible folders',()=>FV.shown,FSEL,renderFolders);
  FV.body=el('div',{class:'dbody'});FV.empty=el('div',{});FV.sel=el('div',{class:'selslot'});FV.selSig='';FV.rem=el('div',{class:'frem'});
  return FV.shell=[
    el('div',{class:'dbar fbar'},el('div',{class:'crumbs'},el('button',{class:'cur'},'This computer')),
      el('button',{onclick:()=>pickDriveFolder()},icon('down',15),'Pull…'),
      el('button',{onclick:pushExisting},icon('up',15),'Push existing…'),
      el('button',{class:'pri',onclick:createAndPush},icon('plus',15),'New folder')),
    FV.sel,
    el('div',{class:'dtable'},DT.head(['Name','Status',['Last push · pull','m'],''],FV.all,'fsrow'),FV.body,FV.empty),
    FV.rem]}
function renderRemotes(){
  if(!FV.rem)return;
  const here=new Set(FS.map(f=>f.remoteId)),names=new Set(FS.map(f=>f.name));
  const avail=(REM.list||[]).filter(r=>!here.has(r.id)&&!names.has(r.name)).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  for(const id of [...RSEL])if(!avail.some(r=>r.id===id))RSEL.delete(id);
  const sel=avail.filter(r=>RSEL.has(r.id));
  const allBox=avail.length?el('label',{class:'dcheck frem-all',title:'Select all'},el('input',{type:'checkbox','aria-label':'Select all remote folders',checked:sel.length===avail.length,onchange:e=>{e.target.checked?avail.forEach(r=>RSEL.add(r.id)):RSEL.clear();renderRemotes()}})):'';
  const head=el('div',{class:'frem-h'},allBox,el('b',{},'Available to pull'),el('small',{},REM.loading?'Checking the remote…':REM.err?'Could not reach the remote: '+REM.err:REM.at?'Updated '+ago(REM.at):''),
    el('button',{type:'button',class:'ib',title:'Refresh','aria-label':'Refresh',onclick:()=>loadRemotes(true)},icon('sync',15)));
  const bar=sel.length?el('div',{class:'dbar selectbar'},el('b',{},`${sel.length} selected`),
    el('button',{class:'pri',type:'button',onclick:()=>sel.forEach(pullRemote)},icon('down',15),'Pull'),
    el('button',{type:'button',onclick:()=>trashRemotes(sel)},icon('trash',15),'Delete from Drive'),
    el('button',{type:'button',onclick:()=>{RSEL.clear();renderRemotes()}},'Clear selection')):'';
  const rows=avail.map(r=>{
    const row=el('div',{class:'drow fsrow frem-row'+(RSEL.has(r.id)?' selected':'')},
      DT.check('Select '+r.name,RSEL.has(r.id),e=>{e.target.checked?RSEL.add(r.id):RSEL.delete(r.id);renderRemotes()}),
      el('div',{class:'nm'},el('span',{class:'tag dir'},icon('folder',15)),el('div',{class:'fsname'},el('b',{title:r.name},r.name),el('small',{},'On the remote · not on this computer'))),
      el('span',{}),el('span',{class:'m'},r.updated?ago(r.updated):''),
      el('div',{class:'acts'},el('button',{class:'pri',type:'button',onclick:()=>pullRemote(r)},icon('down',14),'Pull'),
        el('button',{class:'iconbtn',type:'button',title:'Folder options','aria-label':'Folder options for '+r.name,onclick:e=>showContextMenu(e,r.name,remoteMenu(r))},icon('more',16))));
    row.addEventListener('contextmenu',e=>showContextMenu(e,r.name,remoteMenu(r)));return row});
  FV.rem.replaceChildren(head,bar,...(rows.length?[el('div',{class:'dtable'},...rows)]:[el('p',{class:'frem-none'},REM.list?'Every remote folder is already on this computer.':'')]))}
function folderSelectBar(sel){return el('div',{class:'dbar selectbar'},
  el('b',{},`${sel.length} selected`),
  el('button',{class:'pri',onclick:()=>sel.forEach(f=>desk.sync.now(f.id))},icon('sync',15),'Sync now'),
  el('button',{onclick:()=>sel.forEach(f=>desk.sync.pause(f.id,true))},icon('pause',15),'Pause'),
  el('button',{onclick:()=>sel.forEach(f=>desk.sync.pause(f.id,false))},icon('play',15),'Resume'),
  el('button',{onclick:()=>stopSelectedFolders(sel)},icon('trash',15),'Unlink'),
  el('button',{onclick:()=>{FSEL.clear();renderFolders()}},'Clear selection'))}
const folderSig=f=>JSON.stringify([f.name,f.path,f.remoteId,f.paused,f.status,f.progress,f.nUp,f.nDown,f.lastSync&&ago(f.lastSync),f.lastPushAt&&ago(f.lastPushAt),f.lastPullAt&&ago(f.lastPullAt),f.origin,(f.hist||[]).length&&f.hist[0].t,f.error,f.msg,(f.fails||[]).length,(f.fails||[]).slice(0,3).map(x=>x.msg),!!(f.retryAt&&f.retryAt>Date.now()),FSEL.has(f.id),FEXP.has(f.id)]);
function folderHistory(f){
  const h=f.hist||[];
  return el('div',{class:'fhist'},...(h.length?h.slice(0,10).map(e=>el('div',{class:'fhist-r'},
    el('span',{class:'fhist-c'},e.linked?'● Linked':(e.push?`↑ ${e.push} pushed`:'')+(e.push&&e.pull?' · ':'')+(e.pull?`↓ ${e.pull} pulled`:'')),
    el('small',{title:(e.files||[]).join('\n')},(e.files||[]).slice(0,3).map(x=>x.replace(/^[↑↓] /,'')).join(', ')),
    el('span',{class:'m',title:new Date(e.t).toLocaleString()},ago(e.t)))):[el('small',{},'No changes pushed or pulled yet.')]))}
function folderItem(f){
  const open=FEXP.has(f.id);
  const row=el('div',{class:'drow fsrow'+(FSEL.has(f.id)?' selected':''),ondblclick:e=>{if(!e.target.closest('button,input,label'))desk.sync.open(f.id)}},
    DT.check('Select '+f.name,FSEL.has(f.id),e=>{e.target.checked?FSEL.add(f.id):FSEL.delete(f.id);renderFolders()}),
    el('div',{class:'nm'},el('span',{class:'tag dir'},icon('folder',15)),
      el('div',{class:'fsname'},el('b',{title:f.name},f.name,el('em',{class:'forigin'},f.origin==='pull'?'pulled':'pushed from here')),el('small',{title:f.path+'  ⇄  remote “'+f.name+'”'},f.path+'  ⇄  remote “'+f.name+'”'))),
    el('span',{class:'pill',title:syncText(f)},el('span',{class:'sdot'}),el('span',{},statusText(f))),
    el('span',{class:'m',title:`Last push: ${f.lastPushAt?new Date(f.lastPushAt).toLocaleString():'never'}\nLast pull: ${f.lastPullAt?new Date(f.lastPullAt).toLocaleString():'never'}`},`↑ ${agoOr(f.lastPushAt)} · ↓ ${agoOr(f.lastPullAt)}`),
    el('div',{class:'acts'},
      DT.act('chev',open?'Hide activity':'Show activity',()=>{open?FEXP.delete(f.id):FEXP.add(f.id);renderFolders()}),
      DT.act('sync','Push & pull now',()=>desk.sync.now(f.id)),
      DT.act(f.paused?'play':'pause',f.paused?'Resume':'Pause',()=>desk.sync.pause(f.id,!f.paused)),
      DT.act('folder','Open folder',()=>desk.sync.open(f.id)),
      DT.act('link','Copy remote link',()=>copyDriveLink(f.remoteId,true)),
      DT.act('x','Unlink',()=>stopSyncFolder(f),'del')));
  row.addEventListener('contextmenu',e=>showContextMenu(e,f.name,[{label:'Push & pull now',icon:'sync',run:()=>desk.sync.now(f.id)},{label:f.paused?'Resume':'Pause',icon:f.paused?'play':'pause',run:()=>desk.sync.pause(f.id,!f.paused)},{label:'Open local folder',icon:'folder',run:()=>desk.sync.open(f.id)},{label:'Copy remote link',icon:'link',run:()=>copyDriveLink(f.remoteId,true)},'-',{label:'Unlink',icon:'trash',danger:true,run:()=>stopSyncFolder(f)}]));
  return el('div',{class:'fsitem fcard '+(f.paused?'paused':f.status),'data-id':f.id},row,...(open?[folderHistory(f)]:[]),folderIssue(f))}
function renderFolders(){
  const host=$('#folders'),ids=new Set(FS.map(f=>f.id));for(const id of FSEL)if(!ids.has(id))FSEL.delete(id);
  const nodes=folderShell();if(host.childNodes.length!==nodes.length||nodes.some((n,i)=>host.childNodes[i]!==n))host.replaceChildren(...nodes);
  const q=S.q.trim().toLowerCase();
  const shown=FV.shown=FS.filter(f=>(f.name+' '+f.path).toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  FV.all.paint();
  const sel=FS.filter(f=>FSEL.has(f.id)),sig=sel.map(f=>f.id).join(',');
  if(sig!==FV.selSig){FV.selSig=sig;FV.sel.replaceChildren(...(sel.length?[folderSelectBar(sel)]:[]))}
  DT.reconcile(FV.body,shown.map(f=>({key:f.id,sig:folderSig(f),build:()=>folderItem(f)})));
  FV.empty.replaceChildren(...(shown.length?[]:[DT.empty('fsync',q?'No matches':'No linked folders yet','Computer A: click New folder (or Push existing) to create it and push it. Computer B: it appears under “Available to pull” — click Pull. After that both stay linked and sync automatically.')]));
  const rsig=FS.map(f=>f.id).join(',');if(FV.remSig!==rsig){FV.remSig=rsig;renderRemotes()}
  loadRemotes(false)}

/* Drive folder browser: the Drive page's own look (breadcrumbs, table, folder tags), used to pick a folder to download. */
function pickDriveFolder(){
  const d=$('#dpick'),box=$('#dpick-list'),crumbs=$('#dpick-path'),q=$('#dpick-q'),sel=$('#dpick-sel'),ok=$('#dpick-ok');
  const used=new Set(FS.map(f=>f.remoteId).filter(Boolean)),usedNames=new Set(FS.map(f=>f.name));
  let cur=null,picked=null,seq=0,loading=false;const cache=new Map();
  const atRoot=()=>!cur||!cur.path||cur.path.length<=1;
  const isUsed=f=>used.has(f.id)||(atRoot()&&usedNames.has(f.name));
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
  ok.onclick=async()=>{const id=ok.dataset.id,name=ok.dataset.name;if(!id)return;close();
    const r=await desk.sync.download(name,id);if(r&&r.error)toast(r.error);else if(r)toast('Downloading “'+name+'” to '+r.path,true)};
  cur=null;d.showModal();go('')}
