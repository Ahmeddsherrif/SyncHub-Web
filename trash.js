'use strict';
/* Trash view: loading, rendering, restore and permanent delete. Loaded after app.js (shares its globals), before boot.js. */
let trashLoading=false,trashAgain=false;
async function loadTrash(quiet){
  if(trashLoading){trashAgain=true;return}
  trashLoading=true;
  try{const result=await api('trashlist',{},quiet?{bg:true}:{});
    const srv=(result.items||[]).filter(it=>!TPURGING.has(it.id)),have=new Set(srv.map(it=>it.id));
    const keep=S.trash.filter(it=>it.optimistic&&!have.has(it.id)&&!S.items.some(x=>x.id===it.id)&&Date.now()-(it.deletedAt||0)<60000);   // just deleted, server hasn't listed it yet
    S.trash=[...keep,...srv];const ids=new Set(S.trash.map(it=>it.id));S.trashSelected=new Set([...S.trashSelected].filter(id=>ids.has(id)));render()}
  catch(e){if(!quiet)toast('Could not load Trash: '+apiActionError(e,'Trash','trashlist'))}
  finally{trashLoading=false;if(trashAgain){trashAgain=false;loadTrash(true)}}}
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
  const CTI={all:['all','hub'],snippets:['snippet','code'],text:['text','text'],link:['link','link'],image:['image','image'],file:['file','file']};
  $('#trash-chips').replaceChildren(...types.map(([type,name])=>el('button',{class:'ct-'+CTI[type][0]+(S.trashType===type?' on':''),onclick:()=>{S.trashType=type;localStorage.setItem('sh_trash_type',type);render()}},icon(CTI[type][1],14),name,el('small',{},count(type)))));
  const items=matched.filter(it=>matchesType(it,S.trashType));
  const nameOf=it=>(it.comment||it.name||it.title||it.text||'').trim().split('\n')[0].toLowerCase();
  const sorters={
    new:(a,b)=>(b.deletedAt||0)-(a.deletedAt||0),
    old:(a,b)=>(a.deletedAt||0)-(b.deletedAt||0),
    az:(a,b)=>nameOf(a).localeCompare(nameOf(b),undefined,{numeric:true}),
    za:(a,b)=>nameOf(b).localeCompare(nameOf(a),undefined,{numeric:true})
  };
  items.sort(sorters[S.trashSort]||sorters.new);
  try{paintTrashBulk(items)}catch(e){console.error(e)}   // selection header first: same bar as the hub, never blocked by a card that fails to draw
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
  const secs=groups.slice().reverse().map(([group,gi])=>el('section',{class:'sec'},S.trashGroup==='none'?'':el('h3',{},group,el('small',{},gi.length)),el('div',{class:'grid'},...gi.slice().reverse().map(trashCard))));
  $('#trash-fold-all').hidden=$('#trash-unfold-all').hidden=!items.length;
  const feed=$('#grid'),key='trash|'+S.trashType+'|'+S.q,stick=!holdStick&&(feed.scrollHeight-feed.scrollTop-feed.clientHeight<120||feed.dataset.hub!==key);
  feed.dataset.hub=key;
  const pb=$('#pinbar');if(pb)pb.hidden=true;
  feed.replaceChildren(...(secs.length?secs:[el('div',{class:'empty'},
    el('div',{class:'big'},icon('trash',26)),
    el('b',{},S.trash.length?'No matching items':'Trash is empty'),
    el('p',{},S.trash.length?'Try changing the search or filters.':'Deleted items stay here for 30 days and can be restored.'))]));
  if(stick)toBottom(feed)
}
/* Trash fold state: same model as the hub (global default + per-item overrides), stored separately. */
const TFOLD=(()=>{try{const o=JSON.parse(localStorage.getItem('sh_trash_fold')||'{}');return{def:!!o.def,ov:o.ov&&typeof o.ov==='object'?o.ov:{}}}catch(e){return{def:false,ov:{}}}})();
const saveTFold=()=>{try{localStorage.setItem('sh_trash_fold',JSON.stringify(TFOLD))}catch(e){}};
const isTFolded=id=>Object.prototype.hasOwnProperty.call(TFOLD.ov,id)?!!TFOLD.ov[id]:TFOLD.def;
const setTFold=(id,v)=>{if(v===TFOLD.def)delete TFOLD.ov[id];else TFOLD.ov[id]=v;saveTFold()};
const tFoldAll=v=>{TFOLD.def=v;TFOLD.ov={};saveTFold();render()};
const trashCard=it=>card(it,true);
const daysChip=it=>{const d=Math.max(0,Math.ceil(((it.deletedAt||Date.now())+30*864e5-Date.now())/864e5));return el('span',{class:'trash-chip'+(d<=3?' warn':''),title:'Deleted permanently after 30 days'},d+'d left')};
/* The only things that differ from a hub card: Restore and Delete permanently instead of Pin / Edit / Move to Trash */
function trashBar(it,getRoot){
  return el('div',{class:'bar'},
    it.type!=='file'?ib('copy','Copy',()=>copyItem(it,getRoot()),'acc'):'',
    ib('expand','Expand',()=>openPreview(it)),
    it.type==='file'||it.type==='image'?ib('dl','Download',()=>download(it)):'',
    el('i',{class:'act-sep','aria-hidden':'true'}),
    ib('up','Restore',()=>restoreTrashItem(it),'acc'),
    ib('trash','Delete permanently',()=>openTrashPurgeDialog(false,[it]),'del'))}
function trashMenu(it,folded,toggleFold,root){
  const isFile=it.type==='file',isImg=it.type==='image',T1='#5a7cf0',T2='#22a45d',T3='#e08a14';
  return [{heading:'Open',tone:T1},{label:'Expand',icon:'expand',tone:T1,run:()=>openPreview(it)},
    '-',{heading:'Copy & export',tone:T2},isFile?null:{label:isImg?'Copy image':'Copy',icon:'copy',tone:T2,run:()=>copyItem(it,root)},(isFile||isImg)?{label:'Download',icon:'dl',tone:T2,run:()=>download(it)}:null,
    '-',{heading:'Trash',tone:T3},{label:folded?'Unfold':'Fold',icon:'chev',tone:T3,run:toggleFold},{label:'Restore',icon:'up',tone:T3,run:()=>restoreTrashItem(it)},
    {label:'Delete permanently',icon:'trash',danger:true,run:()=>openTrashPurgeDialog(false,[it])}].filter(x=>x!==null)}
async function restoreMany(items){
  const ids=new Set(items.map(i=>i.id));S.trash=S.trash.filter(i=>!ids.has(i.id));S.trashSelected=new Set([...S.trashSelected].filter(id=>!ids.has(id)));render();
  let ok=0,last=null;
  for(const it of items){try{last=await api('restore',{id:it.id},{bg:true});ok++}catch(e){S.trash.unshift(it)}}
  if(last)apply(last);loadTrash(true);toast(`Restored ${ok} item${ok===1?'':'s'}`,true)}
function paintTrashBulk(list){
  const bar=$('#bulkbar'),sel=list.filter(it=>S.trashSelected.has(it.id));
  if(!sel.length){bar.hidden=true;bar.replaceChildren();return}
  bar.hidden=false;
  const act=(cls,ic,label,fn)=>el('button',{class:'bb-act'+(cls?' '+cls:''),type:'button',onclick:fn},icon(ic,15),el('span',{},label));
  const all=list.length>0&&list.every(it=>S.trashSelected.has(it.id));
  bar.replaceChildren(
    el('div',{class:'bulkbar-summary'},el('span',{class:'bulkbar-count'},el('b',{},String(sel.length)),el('span',{},'selected')),
      list.length>sel.length||all?el('button',{class:'bulkbar-all'+(all?' on':''),type:'button',onclick:()=>{list.forEach(it=>all?S.trashSelected.delete(it.id):S.trashSelected.add(it.id));keepScroll(render)}},all?'Deselect all':`Select all ${list.length}`):'',
      el('button',{class:'bulkbar-clear',type:'button',onclick:()=>{S.trashSelected.clear();keepScroll(render)}},icon('x',13),'Clear')),
    el('div',{class:'bulkbar-move'}),
    el('div',{class:'bulkbar-actions'},el('div',{class:'bb-grp'},
      act('','up','Restore',()=>restoreMany(sel)),
      act('del','trash','Delete permanently',()=>openTrashPurgeDialog(false)))))}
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
const TPURGING=new Set();let trashPurgeMode='selected';
function updateTrashPurgeSelection(){
  const list=$('#trash-purge-list'),checks=[...list.querySelectorAll('input[type="checkbox"]')],n=checks.filter(c=>c.checked).length;
  const selectAll=$('#trash-purge-select-all');
  selectAll.checked=checks.length>0&&n===checks.length;
  selectAll.indeterminate=n>0&&n<checks.length;
  $('#trash-purge-count').textContent=`${n} of ${checks.length} selected`;
  const confirm=$('#trash-purge-confirm');
  confirm.disabled=!n;
  confirm.textContent=n?`Permanently delete (${n})`:'Permanently delete'
}
/* Permanent delete runs in the background: the dialog closes at once, rows vanish at once, and a progress chip shows the rest. */
let trashJobs=0,trashJobTotal=0,trashJobDone=0;
function paintTrashProgress(){
  const b=$('#trash-progress');if(!b)return;
  b.hidden=!trashJobs;
  if(trashJobs){const pct=trashJobTotal?Math.round(trashJobDone/trashJobTotal*100):0;
    b.querySelector('.tp-text').textContent=`Deleting permanently… ${trashJobDone} of ${trashJobTotal}`;b.querySelector('.tp-bar i').style.width=pct+'%'}
}
async function purgeInBackground(items){
  const ids=items.map(it=>it.id),idSet=new Set(ids);
  ids.forEach(id=>TPURGING.add(id));
  S.trash=S.trash.filter(it=>!idSet.has(it.id));
  S.trashSelected=new Set([...S.trashSelected].filter(id=>!idSet.has(id)));
  trashJobs++;trashJobTotal+=ids.length;paintTrashProgress();render();
  let done=0,failed=null;
  try{
    for(let o=0;o<ids.length;o+=200){
      const batch=ids.slice(o,o+200);
      const r=await api('trashpurge',{ids:batch},{bg:true}),purged=Array.isArray(r.purged)?r.purged:[];
      purged.forEach(id=>TPURGING.delete(id));
      done+=purged.length;trashJobDone+=batch.length;paintTrashProgress();
      if(purged.length!==batch.length)throw new Error('The server did not confirm every item.')
    }
  }catch(e){failed=e}
  ids.forEach(id=>TPURGING.delete(id));
  trashJobs--;if(!trashJobs){trashJobTotal=trashJobDone=0}paintTrashProgress();
  if(failed){toast(`Deleted ${done} of ${ids.length}. ${failed.message||failed}`);loadTrash()}
  else toast(`Permanently deleted ${done} item${done===1?'':'s'}`,true)
}
function openTrashPurgeDialog(all=false,only=null){
  trashPurgeMode=all?'all':'selected';
  const items=only||(all?S.trash.slice():S.trash.filter(it=>S.trashSelected.has(it.id)));
  if(!items.length){toast(all?'Trash is already empty':'Select items to permanently delete');return}
  const dialog=$('#trash-purge-dialog'),list=$('#trash-purge-list');
  $('#trash-purge-title').textContent=all?'Empty Trash?':'Delete selected permanently?';
  $('#trash-purge-warning').textContent='This cannot be undone. Checked items and their Drive files are deleted for good. It runs in the background, so you can keep working.';
  const byId=new Map(items.map(it=>[it.id,it]));
  const kind=it=>it.type==='file'?'File':it.type==='image'?'Image':it.type==='rich'?'Rich text':isSnippet(it.text||'')?'Snippet':'Text';
  list.replaceChildren(...items.map(it=>el('label',{class:'trash-purge-row','data-purge-id':it.id},
    el('input',{type:'checkbox',value:it.id,checked:true,onchange:updateTrashPurgeSelection}),
    el('span',{class:'trash-purge-item'},el('b',{},trashTitle(it)),
      el('small',{},`${it.cat||'General'} · ${kind(it)} · deleted ${ago(it.deletedAt||it.ts)}`)))));
  $('#trash-purge-select-all').onchange=e=>{list.querySelectorAll('input[type="checkbox"]').forEach(c=>{c.checked=e.target.checked});updateTrashPurgeSelection()};
  $('#trash-purge-cancel').onclick=()=>dialog.close();
  $('#trash-purge-confirm').onclick=()=>{
    const picked=[...list.querySelectorAll('input[type="checkbox"]:checked')].map(c=>byId.get(c.value)).filter(Boolean);
    if(!picked.length)return;
    dialog.close();purgeInBackground(picked)
  };
  dialog.showModal();updateTrashPurgeSelection()
}

