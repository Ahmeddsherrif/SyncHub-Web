/* find.js: VS Code style find & replace for the hub.
   Highlights matches in the cards, Enter / Shift+Enter (or the arrows, F3) jump between them, with Match Case, Whole Word, Regex and Replace / Replace All. */
(()=>{
const $i=id=>document.getElementById(id),MQ=matchMedia('(max-width:720px)');
const top=document.querySelector('.ip-top'),sb=$i('searchbox'),q=$i('q');if(!top||!sb||!q)return;
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const mk=(t,c,h)=>{const e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e};
const SV=p=>`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICO={up:SV('<path d="m6 15 6-6 6 6"/>'),down:SV('<path d="m6 9 6 6 6-6"/>'),chev:SV('<path d="m9 6 6 6-6 6"/>'),
  one:SV('<path d="M4 7h10a4 4 0 0 1 0 8H8"/><path d="m11 18-3-3 3-3"/>'),all:SV('<path d="M3 6h9a3 3 0 0 1 0 6H7"/><path d="m9 15-2-3 2-3" transform="translate(0 0)"/><path d="M3 18h12a3 3 0 0 0 0-6" opacity=".55"/>'),x:SV('<path d="M18 6 6 18M6 6l12 12"/>')};

/* ---------- engine ---------- */
const F=window.FINDF={case:false,word:false,regex:false,replOpen:false,cur:-1,marks:[],bad:false,key:'',
  raw(){return (S.q||'').replace(/(^|\s)(hub|type|lang|label|is|date|size):("[^"]*"|\S+)/gi,' ').trim()},
  active(){return (F.case||F.word||F.regex)&&!!F.raw()},
  build(g=true){
    F.bad=false;let src,flags;
    if(F.active()){src=F.regex?F.raw():esc(F.raw());if(F.word)src='\\b(?:'+src+')\\b';flags=F.case?'':'i'}
    else{const t=parseHubSearch(S.q||'').terms.filter(Boolean);if(!t.length)return null;src=t.map(esc).join('|');flags='i'}
    try{return new RegExp(src,flags+(g?'g':''))}catch{F.bad=true;return null}},
  test(str){const r=F.build(false);return !!r&&r.test(str)}};

/* ---------- UI ---------- */
const chev=mk('button','fd-chev',ICO.chev);chev.type='button';chev.title='Toggle Replace (Ctrl+H)';chev.setAttribute('aria-label','Toggle Replace');
const row1=mk('div','fd-row1');top.insertBefore(row1,sb);row1.append(chev,sb);
const opt=(txt,title,k)=>{const b=mk('button','fd-opt',txt);b.type='button';b.title=title;b.dataset.k=k;b.setAttribute('aria-pressed','false');b.onclick=()=>{F[k]=!F[k];F.key='';render();q.focus()};return b};
const oc=opt('Aa','Match Case (Alt+C)','case'),ow=opt('<u>ab</u>','Match Whole Word (Alt+W)','word'),orx=opt('.*','Use Regular Expression (Alt+R)','regex');
const lab=sb.querySelector('label.search'),kbd=lab&&lab.querySelector('kbd');
if(lab){const g=mk('span','fd-opts');g.append(oc,ow,orx);kbd?lab.insertBefore(g,kbd):lab.append(g)}
const cnt=mk('span','fd-count'),bPrev=mk('button','fd-btn',ICO.up),bNext=mk('button','fd-btn',ICO.down);
bPrev.type=bNext.type='button';bPrev.title='Previous Match (Shift+Enter)';bNext.title='Next Match (Enter)';
const row2=mk('div','fd-row2');row2.append(cnt,bPrev,bNext);top.insertBefore(row2,row1.nextSibling);
if(q.placeholder){q.title=q.placeholder;q.placeholder='Find in hub'}
const rin=mk('input','fd-rin');rin.type='text';rin.placeholder='Replace';rin.setAttribute('aria-label','Replace with');rin.autocomplete='off';
const bOne=mk('button','fd-btn',ICO.one),bAll=mk('button','fd-btn',ICO.all);bOne.type=bAll.type='button';bOne.title='Replace (Enter)';bAll.title='Replace All (Ctrl+Alt+Enter)';
const row3=mk('div','fd-row3');row3.append(rin,bOne,bAll);top.insertBefore(row3,row2.nextSibling);
/* phone: a small bar over the chat so you can step through matches with the panel closed */
const fl=mk('div','fd-float');const fc=mk('span','fd-count'),fp=mk('button','fd-btn',ICO.up),fn=mk('button','fd-btn',ICO.down),fx=mk('button','fd-btn',ICO.x);
fp.type=fn.type=fx.type='button';fx.title='Clear search';fl.append(fc,fp,fn,fx);document.body.append(fl);

/* ---------- highlight ---------- */
const SKIP='textarea,input,button,script,style,canvas,select,.vp,.ago,.fold-btn';
function unwrap(root){root.querySelectorAll('mark.fm').forEach(m=>{const p=m.parentNode;p.replaceChild(document.createTextNode(m.textContent),m);p.normalize()})}
function paintMarks(){
  const grid=$i('grid');if(!grid)return;unwrap(grid);F.marks=[];
  if(S.view!=='hub'){return}
  const re=F.build(true);if(!re)return;
  const nodes=[],w=document.createTreeWalker(grid,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.nodeValue.trim()&&!(n.parentElement&&n.parentElement.closest(SKIP))?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT});
  while(w.nextNode())nodes.push(w.currentNode);
  let total=0;
  for(const n of nodes){
    if(total>2000)break;const t=n.nodeValue;re.lastIndex=0;let m,last=0,frag=null;
    while((m=re.exec(t))){if(!m[0].length){re.lastIndex++;continue}
      frag=frag||document.createDocumentFragment();frag.append(t.slice(last,m.index));
      const k=mk('mark','fm');k.textContent=m[0];frag.append(k);last=m.index+m[0].length;total++;if(total>2000)break}
    if(frag){frag.append(t.slice(last));n.parentNode.replaceChild(frag,n)}}
  F.marks=[...grid.querySelectorAll('mark.fm')]}
function setCur(i,scroll,unfold){
  const N=F.marks.length;F.marks.forEach(m=>m.classList.remove('cur'));
  if(!N){F.cur=-1;paintCount();return}
  F.cur=((i%N)+N)%N;let m=F.marks[F.cur];
  /* Next / Previous on a match inside a folded card: unfold that card, then land on its first match */
  if(unfold){const card=m.closest('.item');
    if(card&&card.classList.contains('folded')&&card.dataset.id&&typeof setFold==='function'){
      const id=card.dataset.id;try{setFold(id,false);render()}catch(e){console.error(e)}
      const nc=document.querySelector('.item[data-id="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]'),first=nc&&nc.querySelector('mark.fm'),ix=first?F.marks.indexOf(first):-1;
      if(ix>=0){F.marks.forEach(x=>x.classList.remove('cur'));F.cur=ix;m=F.marks[ix]}
      else if(F.marks.length){F.cur=Math.min(F.cur,F.marks.length-1);m=F.marks[F.cur]}}}
  m.classList.add('cur');
  if(scroll)m.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});
  paintCount()}
function paintCount(){
  const raw=F.raw(),N=F.marks.length;let t='',bad=false;
  if(raw||(S.q||'').trim()){ if(F.bad){t='Invalid regex';bad=true} else if(!(S.q||'').trim()){t=''} else t=N?`${F.cur+1} of ${N}${N>=2000?'+':''}`:(raw||F.build(false)?'No results':'')}
  cnt.textContent=fc.textContent=t;cnt.classList.toggle('bad',bad);
  q.classList.toggle('fd-bad',bad);lab&&lab.classList.toggle('fd-bad',bad);
  bPrev.disabled=bNext.disabled=fp.disabled=fn.disabled=!N;
  const on=!!(N||bad||F.build(false));fl.classList.toggle('on',!!(S.q||'').trim()&&S.view==='hub')}
function sync(){
  [[oc,'case'],[ow,'word'],[orx,'regex']].forEach(([b,k])=>{b.classList.toggle('on',F[k]);b.setAttribute('aria-pressed',String(F[k]))});
  row3.hidden=!F.replOpen;chev.classList.toggle('open',F.replOpen);
  row1.parentNode.classList.toggle('fd-hub',S.view==='hub');
  const hasQ=!!(S.q||'').trim();row2.hidden=false;if(q.placeholder!=='Find in hub'){if(q.placeholder)q.title=q.placeholder;q.placeholder='Find in hub'}
  const key=(S.q||'')+'|'+F.case+F.word+F.regex+'|'+S.cat+S.type;
  paintMarks();
  const fresh=key!==F.key;F.key=key;
  if(fresh)setCur(F.marks.length-1,!!F.marks.length&&hasQ);else setCur(F.cur<0?F.marks.length-1:F.cur,false);
  bOne.disabled=bAll.disabled=!F.marks.length}
const next=d=>{if(F.marks.length)setCur(F.cur+d,true,true)};
bNext.onclick=fn.onclick=()=>next(1);bPrev.onclick=fp.onclick=()=>next(-1);
fx.onclick=()=>{S.q='';q.value='';S.selected.clear();render()};
chev.onclick=()=>{F.replOpen=!F.replOpen;sync();if(F.replOpen)rin.focus()};

/* ---------- replace ---------- */
const textOf=it=>it&&(it.type==='text')?String(it.text||''):null;
function repFor(re,hit){return F.regex?hit.replace(new RegExp(re.source,re.flags.replace('g','')),rin.value):rin.value}
async function replaceOne(){
  const m=F.marks[F.cur];if(!m)return;const card=m.closest('.item'),id=card&&card.dataset.id,it=S.items.find(x=>x.id===id),t=textOf(it);
  if(t===null){toast&&toast(it&&it.type==='rich'?'Rich text items can’t be replaced in place':'Only text and snippet items can be replaced');return}
  const re=F.build(true),all=[...t.matchAll(re)].filter(x=>x[0].length);if(!all.length){toast&&toast('That match is in the name or label, not the text');return}
  const k=Math.min([...card.querySelectorAll('mark.fm')].indexOf(m),all.length-1),hit=all[Math.max(0,k)],rep=repFor(re,hit[0]);
  const nt=t.slice(0,hit.index)+rep+t.slice(hit.index+hit[0].length),keep=F.cur;
  F.key=(S.q||'')+'|'+F.case+F.word+F.regex+'|'+S.cat+S.type;F.cur=keep;
  await mutate('update',{id:it.id,patch:{text:nt}},()=>{const x=liveItem(it.id);if(x)x.text=nt});
  requestAnimationFrame(()=>setCur(keep,true))}
async function replaceAll(){
  const re=F.build(true);if(!re)return;
  const ids=new Set(S.vis||[]),hits=S.items.filter(i=>ids.has(i.id)&&textOf(i)!==null&&[...textOf(i).matchAll(re)].some(x=>x[0].length));
  const n=hits.reduce((a,i)=>a+[...textOf(i).matchAll(re)].filter(x=>x[0].length).length,0);
  if(!n){toast&&toast('No replaceable matches (only text and snippet items are changed)');return}
  if(!await ask({title:`Replace ${n} match${n===1?'':'es'} in ${hits.length} item${hits.length===1?'':'s'}?`,msg:'This changes the saved text and cannot be undone.',ok:'Replace all',input:false,danger:true}))return;
  for(const it of hits){const nt=textOf(it).replace(re,(...a)=>{const hit=a[0];return repFor(re,hit)});
    await mutate('update',{id:it.id,patch:{text:nt}},()=>{const x=liveItem(it.id);if(x)x.text=nt})}
  toast&&toast(`Replaced ${n} match${n===1?'':'es'}`)}
bOne.onclick=replaceOne;bAll.onclick=replaceAll;

/* ---------- keys ---------- */
q.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.ctrlKey&&!e.altKey){e.preventDefault();next(e.shiftKey?-1:1);if(MQ.matches&&F.marks.length)window.setInfoOpen&&setInfoOpen(false)}
  else if(e.altKey&&!e.ctrlKey){const k={c:'case',w:'word',r:'regex'}[e.key.toLowerCase()];if(k){e.preventDefault();F[k]=!F[k];F.key='';render()}}});
rin.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.ctrlKey&&e.altKey){e.preventDefault();replaceAll()}
  else if(e.key==='Enter'){e.preventDefault();replaceOne()}
  else if(e.altKey&&!e.ctrlKey){const k={c:'case',w:'word',r:'regex'}[e.key.toLowerCase()];if(k){e.preventDefault();F[k]=!F[k];F.key='';render()}}});
addEventListener('keydown',e=>{
  if(S.view!=='hub')return;
  if(e.key==='F3'){e.preventDefault();next(e.shiftKey?-1:1)}
  else if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.key==='f'||e.key==='F')){e.preventDefault();window.openInfo&&openInfo(true);q.select()}
  else if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.key==='h'||e.key==='H')){e.preventDefault();F.replOpen=true;window.openInfo&&openInfo(true);sync();q.select()}},true);

addEventListener('DOMContentLoaded',()=>{
  onRender('find',sync);
  try{sync()}catch{}});
})();
