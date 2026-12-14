/* drive.js: Drive page + Hub-attachment move picker. Loaded after app.js; uses its globals at call time. */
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

async function collectDriveFolder(folder,path,entries){
  const data=await api('dlist',{id:folder.id,cur:folder.id});
  const used=new Set(),uniq=n=>{const m=/^(.*?)(\.[^.]*)?$/.exec(n);let k=n,c=1;while(used.has(k.toLowerCase()))k=m[1]+' ('+(++c)+')'+(m[2]||'');used.add(k.toLowerCase());return k};
  const files=data.files||[],folders=data.folders||[];
  const names=files.map(f=>uniq(zipSegment(f.name)));
  const tasks=[];
  tasks.push(zipPool(files,6,async(file,i)=>{   // files in this folder download in parallel
    const result=file.size>BIG_UPLOAD?await fileForZip(file):await api('file',{fid:file.id});
    if(typeof result.b64!=='string')throw new Error(`Could not download ${file.name}.`);
    entries.push({name:path+'/'+names[i],bytes:await zipBytesFast(result.b64)})}));
  folders.forEach(child=>{const childPath=path+'/'+zipSegment(child.name);   // sub-folders are listed in parallel with the files
    entries.push({name:childPath+'/',bytes:new Uint8Array(0),directory:true});
    tasks.push(collectDriveFolder(child,childPath,entries))});
  await Promise.all(tasks)
}
async function downloadDriveSelection(forceZip){
  if(D.downloading||!D.data||!D.selected.size)return;
  const files=D.data.files.filter(file=>D.selected.has(file.id));
  const folders=D.data.folders.filter(folder=>D.selected.has(folder.id));
  if(!files.length&&!folders.length)return;
  D.downloading=true;S.busy++;renderDrive();
  try{
    if(files.length===1&&!folders.length&&!forceZip){   // a lone file downloads as itself
      const file=files[0];
      if(file.size>BIG_UPLOAD)triggerDownload(await fetchBig(file.id,file.size,file.name,file.mime),file.name);
      else{const result=await api('file',{fid:file.id});
        if(typeof result.b64!=='string')throw new Error(`Could not download ${file.name}.`);
        triggerDownload(b64blob(result.b64,result.mime),file.name)}
      toast('Downloaded 1 file',true);return}
    // anything else: ONE ZIP with everything selected, built from parallel downloads
    toast(`Preparing ZIP of ${files.length+folders.length} items…`);
    const entries=[],used=new Set(),uniq=n=>{let k=n,c=1;while(used.has(k.toLowerCase()))k=n+' ('+(++c)+')';used.add(k.toLowerCase());return k};
    const tasks=[];
    tasks.push(zipPool(files,6,async file=>{
      const result=file.size>BIG_UPLOAD?await fileForZip(file):await api('file',{fid:file.id});
      if(typeof result.b64!=='string')throw new Error(`Could not download ${file.name}.`);
      entries.push({name:zipSegment(file.name),bytes:await zipBytesFast(result.b64)})}));
    for(const folder of folders){const root=uniq(zipSegment(folder.name));
      entries.push({name:root+'/',bytes:new Uint8Array(0),directory:true});
      tasks.push(collectDriveFolder(folder,root,entries))}
    await Promise.all(tasks);
    // keep file names unique at the archive root
    const seen=new Set();entries.forEach(e=>{if(e.directory||e.name.includes('/'))return;let n=e.name,c=1;const m=/^(.*?)(\.[^.]*)?$/.exec(n);while(seen.has(n.toLowerCase())||used.has(n.toLowerCase()))n=m[1]+' ('+(++c)+')'+(m[2]||'');seen.add(n.toLowerCase());e.name=n});
    triggerDownload(buildZip(entries),(folders.length===1&&!files.length?zipSegment(folders[0].name):'sync-hub-'+stamp())+'.zip');
    toast(`Downloaded ${files.length} file${files.length===1?'':'s'} and ${folders.length} folder${folders.length===1?'':'s'} in one ZIP`,true)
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
    else if(e.dataTransfer.files.length){e.preventDefault();e.stopPropagation();dc=0;document.body.classList.remove('dragging');droppedFiles(e.dataTransfer).then(f=>{if(f.length)uploadInto(f,toId,toName)})}})}
async function newFolder(){   // created at once as "New folder", then straight into rename
  const names=new Set((D.data?D.data.folders:[]).map(f=>f.name));let n='New folder',k=1;while(names.has(n))n=`New folder ${++k}`;
  const ok=await driveMut('dmkdir',{name:n},d=>d.folders.push({id:'tmp'+Math.random(),name:n,updated:Date.now(),pending:true}));
  if(ok&&D.data){const f=D.data.folders.find(x=>x.name===n&&!x.pending);if(f)startDriveRename(f.id)}}
function startDriveRename(id){
  D.renaming=false;renderDrive();
  const row=document.querySelector(`#drive .drow[data-id="${id}"]`),f=D.data&&[...D.data.folders,...D.data.files].find(x=>x.id===id);if(!row||!f)return;
  const dir=row.classList.contains('dirrow'),b=row.querySelector('.nm b'),inp=el('input',{class:'dn-in',value:f.name,spellcheck:'false','aria-label':'Name'});
  row.draggable=false;if(!b||!(window.safeSwap?safeSwap(b,inp):(b.replaceWith(inp),true))){D.renaming=false;return}D.renaming=true;inp.focus();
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
  const selectAllLabel=DT.selectAll('Select all visible Drive items',()=>visible,D.selected,renderDrive);
  const selectbar=D.selected.size?el('div',{class:'dbar selectbar'},
    el('b',{},`${D.selected.size} selected`),
    el('button',{class:'pri',disabled:D.downloading,onclick:downloadDriveSelection},icon('dl',15),D.downloading?'Preparing…':'Download selected'),
    el('button',{disabled:D.downloading,onclick:()=>{D.selected.clear();renderDrive()}},'Clear selection')):null;
  const par=d.path.length>1?d.path[d.path.length-2]:null;
  const up=par?DT.back(par.name,'Back to '+par.name+' (Backspace). Drop here to move up one level.',driveUp,{cells:3}):null;
  if(up){dropOn(up,par.id,par.name);up.addEventListener('contextmenu',e=>showContextMenu(e,par.name,[{label:'Open parent folder',icon:'folder',run:driveUp}]))}
  const rows=d.loading?DT.skeleton(4,3):[...dirs.map(f=>drow(f,true)),...files.map(f=>drow(f,false))];
  box.replaceChildren(bar,...(selectbar?[selectbar]:[]),DT.table(
    DT.head(['Name',['Last updated','m'],['Size','m'],''],selectAllLabel),rows,
    DT.empty('folder',q?'No matches':'This folder is empty',q?'Try a different search.':'Drag files here from Windows or from another folder, or use Upload and New folder.'),up))}
async function copyDriveLink(id,dir){
  if(!id){toast('No Drive link yet. Sync this folder first.');return}
  const url=dir?'https://drive.google.com/drive/folders/'+encodeURIComponent(id):'https://drive.google.com/file/d/'+encodeURIComponent(id)+'/view';
  try{await desk.clipWrite({text:url});toast('Drive link copied',true)}
  catch(e){toast('Could not copy link: '+e.message)}}
function drow(f,dir){
  const native=!dir&&(f.mime||'').startsWith('application/vnd.google-apps');
  const ab=DT.act,sy=dir?syncOf(f):null;   // a folder that is synced with a local path gets a badge and the sync actions right here
  const check=DT.check('Select '+f.name,D.selected.has(f.id),e=>{e.target.checked?D.selected.add(f.id):D.selected.delete(f.id);renderDrive()},{disabled:!!f.pending});
  const r=el('div',{class:'drow'+(dir?' dirrow':'')+(f.pending?' pending':'')+(D.selected.has(f.id)?' selected':''),'data-id':f.id,'aria-selected':String(D.selected.has(f.id)),'aria-haspopup':'menu',draggable:f.pending?false:'true',onclick:e=>{if(dir&&!f.pending&&!e.target.closest('button,a,input'))driveGo(f.id,f.name)}},
    check,
    el('div',{class:'nm'},dir?el('span',{class:'tag dir'},icon('folder',15)):el('span',{class:'tag '+(kindOf(f.name)?'k-'+kindOf(f.name):'')},ext(f.name)),el('b',{title:f.name},f.name),...(sy?[syncBadge(sy)]:[])),
    el('span',{class:'m',title:new Date(f.updated).toLocaleString()},ago(f.updated)),
    el('span',{class:'m'},dir?'':fmtSize(f.size||0)),
    f.pending?el('div',{class:'acts'},el('span',{class:'m'},'saving…')):
    el('div',{class:'acts'},
      dir?'':native?el('a',{href:'https://drive.google.com/open?id='+f.id,target:'_blank',rel:'noopener',class:'ib',title:'Open in Google Drive','aria-label':'Open in Google Drive'},icon('expand',15)):ab('dl','Download',()=>download({fid:f.id,name:f.name})),
      ab('link','Copy Drive link',()=>copyDriveLink(f.id,dir)),
      ...(sy?syncActions(sy):[]),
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
    if(sy)actions.push(...syncMenu(sy));
    actions.push({label:'Copy Drive link',icon:'link',run:()=>copyDriveLink(f.id,dir)});
    const picked=D.selected.has(f.id)&&D.selected.size>1;
    actions.push({label:picked?`Create ZIP from ${D.selected.size} selected`:'Create ZIP',icon:'dl',run:()=>{if(!D.selected.has(f.id))D.selected=new Set([f.id]);downloadDriveSelection(true)}});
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
