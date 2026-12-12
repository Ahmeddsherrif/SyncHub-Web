/* categories.js: give each hub a category (Work, Love, Play, Health, or your own), filter the hub list by category, and hide categories.
   Stored on this device (like hub colours). */
(()=>{
const LS=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch{return d}};
const SV=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const PAL=['#5a7cf0','#e0489a','#e08a14','#22a45d','#8b5cf6','#14a3b8','#d6453d','#7a8aa0'];
let defs=LS('sh_cat_defs',null);
if(!Array.isArray(defs)||!defs.every(d=>d&&d.n&&d.c))defs=[{n:'Work',c:'#5a7cf0'},{n:'Love',c:'#e0489a'},{n:'Play',c:'#e08a14'},{n:'Health',c:'#22a45d'}];
let map=LS('sh_hub_cat',{});if(!map||typeof map!=='object')map={};
let hidden=new Set(LS('sh_cat_hidden',[]));
let filter=LS('sh_cat_filter','all');
const saveDefs=()=>SV('sh_cat_defs',defs),saveMap=()=>SV('sh_hub_cat',map),saveHidden=()=>SV('sh_cat_hidden',[...hidden]),saveFilter=()=>SV('sh_cat_filter',filter);
const def=n=>defs.find(d=>d.n===n);
const catOf=h=>{const n=map[h];return n&&def(n)?n:null};
const colorOf=n=>(def(n)||{}).c||'var(--acc)';
const hubsIn=n=>S.cats.filter(h=>catOf(h)===n).length;
if(filter!=='all'&&filter!=='__none'&&!def(filter))filter='all';
function visible(h){const c=catOf(h);
  if(filter==='all')return !c||!hidden.has(c);
  if(filter==='__none')return !c;
  return c===filter}
const side=()=>{try{renderSide()}catch(e){console.error(e)}};
function setCat(h,n){if(n)map[h]=n;else delete map[h];saveMap();side();mountInfo()}

/* ---- keep the hub list and renames in step ---- */
const hg0=window.hubGroups;
if(typeof hg0==='function')window.hubGroups=function(){const gs=hg0.apply(this,arguments);
  return gs.map(g=>({...g,list:g.list.filter(x=>visible(x.c))})).filter(g=>g.list.length)};
const mh0=window.moveHubColor;
if(typeof mh0==='function')window.moveHubColor=function(a,b){const r=mh0.apply(this,arguments);if(map[a]){map[b]=map[a];delete map[a];saveMap()}return r};

/* ---- assign menu ---- */
function assignMenu(e,h){
  const cur=catOf(h);
  showContextMenu(e,h,[
    {label:'Select',icon:'check',run:()=>window.hubSelStart&&hubSelStart(h)},
    {label:ARCH.has(h)?'Unarchive':'Archive',icon:'archive',run:()=>setArchived([h],!ARCH.has(h))},
    {label:'Delete hub',icon:'trash',danger:true,run:()=>window.delHub&&delHub(h)},
    '-',
    {heading:'Assign category'},
    ...defs.map(d=>({label:d.n,color:d.c,active:cur===d.n,meta:hubsIn(d.n)||'',run:()=>setCat(h,d.n)})),
    {label:'No category',icon:'x',active:false,run:()=>setCat(h,null),...(cur?{}:{icon:'check'})},
    {heading:'Organize'},
    {label:'New category…',icon:'plus',run:()=>newCat(h)},{label:'Manage categories…',icon:'sliders',run:manage}])}
async function newCat(h){
  const n=await ask({title:'New category',label:'Category name',ok:'Create'});if(n===null)return;
  const name=String(n).trim().slice(0,24);if(!name)return;
  if(!def(name)){defs.push({n:name,c:PAL[defs.length%PAL.length]});saveDefs()}
  if(h)setCat(h,name);else side()}

/* ---- manage dialog ---- */
function manage(){
  try{closeMenu()}catch{}
  document.querySelectorAll('.cm-back').forEach(x=>x.remove());
  const back=el('div',{class:'cm-back'}),box=el('div',{class:'cm',role:'dialog','aria-label':'Categories'});back.append(box);document.body.append(back);
  const esc=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){e.stopPropagation();close()}};
  const close=()=>{back.remove();removeEventListener('keydown',esc,true)};
  back.addEventListener('mousedown',e=>{if(e.target===back)close()});addEventListener('keydown',esc,true);
  const row=d=>{
    const sw=el('button',{class:'cm-sw',type:'button',title:'Change colour','aria-label':'Change colour',style:'--cc:'+d.c,onclick:()=>{d.c=PAL[(PAL.indexOf(d.c)+1)%PAL.length];saveDefs();side();paint()}});
    const nm=el('button',{class:'cm-n',type:'button',title:'Rename',onclick:async()=>{const v=await ask({title:'Rename category',label:'Category name',value:d.n,ok:'Save'});if(v===null)return;const nn=String(v).trim().slice(0,24);
      if(!nn||nn===d.n||def(nn))return;for(const h in map)if(map[h]===d.n)map[h]=nn;if(hidden.delete(d.n))hidden.add(nn);if(filter===d.n)filter=nn;d.n=nn;saveDefs();saveMap();saveHidden();saveFilter();side();paint()}},d.n);
    const eye=el('button',{class:'cm-i cm-eye'+(hidden.has(d.n)?' off':''),type:'button',title:hidden.has(d.n)?'Hidden from the hub list · click to show':'Shown in the hub list · click to hide','aria-pressed':String(!hidden.has(d.n)),
      onclick:()=>{hidden.has(d.n)?hidden.delete(d.n):hidden.add(d.n);saveHidden();side();paint()}},icon('eye',16));
    const del=el('button',{class:'cm-i cm-del',type:'button',title:'Delete category',onclick:async()=>{
      if(!await ask({title:'Delete “'+d.n+'”?',msg:'Its hubs stay, they just lose this category.',ok:'Delete',input:false,danger:true}))return;
      defs=defs.filter(x=>x!==d);for(const h in map)if(map[h]===d.n)delete map[h];hidden.delete(d.n);if(filter===d.n)filter='all';saveDefs();saveMap();saveHidden();saveFilter();side();mountInfo();paint()}},icon('trash',15));
    return el('div',{class:'cm-row'+(hidden.has(d.n)?' hid':'')},sw,nm,el('small',{},hubsIn(d.n)+' hub'+(hubsIn(d.n)===1?'':'s')),eye,del)};
  function paint(){
    const inp=el('input',{class:'cm-in',type:'text',placeholder:'New category',maxlength:'24',autocomplete:'off',spellcheck:'false'});
    const add=()=>{const n=inp.value.trim().slice(0,24);if(!n||def(n))return;defs.push({n,c:PAL[defs.length%PAL.length]});saveDefs();side();paint();const x=box.querySelector('.cm-in');x&&x.focus()};
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
    box.replaceChildren(
      el('div',{class:'cm-h'},el('b',{},'Categories'),el('button',{class:'iconbtn',type:'button','aria-label':'Close',onclick:close},icon('x',16))),
      el('p',{class:'cm-p'},'Group your hubs by area of life. Hide a category to take its hubs out of the list.'),
      el('div',{class:'cm-list'},...defs.map(row),defs.length?'':el('p',{class:'cm-p'},'No categories yet.')),
      el('div',{class:'cm-add'},inp,el('button',{class:'cm-addb',type:'button',onclick:add},icon('plus',15),'Add')))}
  paint();const f=box.querySelector('.cm-in');f&&f.focus()}
window.manageCategories=manage;window.assignHubCategory=assignMenu;

/* ---- filter bar above the hub list ---- */
function bar(){
  const w=el('div',{class:'cat-bar',role:'toolbar','aria-label':'Filter hubs by category'});
  const chip=(key,label,color,n,cls)=>el('button',{class:'cat-chip'+(filter===key?' on':'')+(cls||''),type:'button',style:color?'--cc:'+color:null,'aria-pressed':String(filter===key),
    onclick:()=>{filter=filter===key&&key!=='all'?'all':key;saveFilter();side()}},color?el('i',{class:'cd'}):null,el('span',{},label),n!=null?el('small',{},n):null);
  const shown=S.cats.filter(h=>{const c=catOf(h);return !c||!hidden.has(c)}).length;
  w.append(chip('all','All',null,shown));
  defs.forEach(d=>w.append(chip(d.n,d.n,d.c,hubsIn(d.n),hidden.has(d.n)?' hid':'')));
  const none=S.cats.filter(h=>!catOf(h)).length;if(none&&none<S.cats.length)w.append(chip('__none','Other',null,none));
  w.append(el('button',{class:'cat-chip cat-edit',type:'button',title:'Manage categories','aria-label':'Manage categories',onclick:manage},icon('sliders',14)));
  return w}
function mount(){
  const sc=document.querySelector('#side .side-scroll'),cats=sc&&sc.querySelector('.cats');if(!cats)return;
  sc.querySelectorAll('.cat-bar').forEach(x=>x.remove());cats.before(bar());
  document.querySelectorAll('#side .cat[data-hub]').forEach(r=>{
    r.querySelectorAll('.cat-tag').forEach(x=>x.remove());
    const c=catOf(r.dataset.hub),hn=r.querySelector('.hn');
    if(c&&hn)hn.append(el('i',{class:'cat-tag',style:'--cc:'+colorOf(c),title:c},el('b',{}),el('span',{},c)));
    r.oncontextmenu=e=>{e.preventDefault();assignMenu(e,r.dataset.hub)}});
  const none=!cats.querySelector('.cat[data-hub]');
  sc.querySelectorAll('.cat-empty').forEach(x=>x.remove());
  if(none&&S.cats.length)cats.before(el('div',{class:'cat-empty'},'No hubs in this view.',el('button',{type:'button',onclick:()=>{filter='all';hidden.clear();saveFilter();saveHidden();side()}},'Show all')))}
const r0=window.renderSide;
if(typeof r0==='function')window.renderSide=function(){const o=r0.apply(this,arguments);try{mount()}catch(e){console.error(e)}return o};

/* ---- row in the info panel (Manage hub) ---- */
let infoRow=null;
function mountInfo(){
  const h=[...document.querySelectorAll('#info .ip-sechead')].find(x=>/Manage hub/i.test(x.textContent));
  const body=h&&h.parentNode.querySelector('.ip-body');if(!body)return;
  if(!infoRow||!body.contains(infoRow)){
    infoRow=el('button',{class:'ip-row ip-catrow',type:'button',onclick:e=>assignMenu(e,S.cat)},icon('hub',16),el('span',{},'Category'),el('span',{class:'cr-v'}));
    const anchor=[...body.children].find(x=>/Change color/i.test(x.textContent));anchor?anchor.after(infoRow):body.prepend(infoRow)}
  const c=catOf(S.cat),v=infoRow.querySelector('.cr-v');v.replaceChildren(...(c?[el('i',{class:'cd',style:'--cc:'+colorOf(c)}),c]:['None']))}
onRender('categories',mountInfo);
try{mountInfo()}catch{}
})();
