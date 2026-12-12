/* logs.js: Activity log page. */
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
const logIdWidth=()=>Math.max(String(LOGS.limit).length,String(LOGS.entries.length).length);          // 1k -> 4 digits, 10k -> 5, 100k -> 6, 1M -> 7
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
  const tag=/^\[(Folder|Watch|Queue|Realtime|Run|Scan|Drive|Plan|Job|Manifest|API)\]\s*/.exec(text);
  if(tag)return[el('span',{class:'logs-text'},el('span',{class:'lt-tag tag-'+tag[1].toLowerCase()},tag[1]),...logRich(text.slice(tag[0].length)))];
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
/* Shared audit trail: every device's changes ("PC: Moved to Trash — …"), kept on the server so all devices see the same list. */
async function sharedAudit(){
  if(!SET.connected)return[];
  try{const r=await desk.call({action:'auditlist'});if(!r||!Array.isArray(r.audit))return[];
    return r.audit.map(a=>({time:new Date(a.t).toISOString(),level:'INFO',source:a.dev||'Unknown',kind:'audit',message:`${a.dev||'Unknown'}: ${(ACT_LABELS[a.a]||a.a)}${a.n?' — '+a.n:''}`}))}
  catch(e){return[]}}
async function loadLogs(){
  if(LOGS.loading){LOGS.again=true;return}
  LOGS.loading=true;
  try{const want=LOGS.range!=='all'?Math.max(LOGS.limit,100000):LOGS.limit;const result=await desk.readLogs(want);const shared=await sharedAudit();LOGS.entries=numberLogs([...result.entries,...shared].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).slice(-want));LOGS.truncated=!!result.truncated;LOGS.lastLoad=Date.now();renderLogs()}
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
/* time range: chips, remembered; a range reaches back past the normal line limit (the filter only sees lines that were loaded) */
const paintRange=()=>document.querySelectorAll('#logs-range [data-log-range]').forEach(b=>{const on=b.dataset.logRange===LOGS.range;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
(()=>{try{const r=localStorage.getItem('sh_logs_range');if(['all','15m','1h','24h','7d','30d'].includes(r))LOGS.range=r}catch(x){}paintRange()})();
$('#logs-range').addEventListener('click',e=>{const b=e.target.closest('[data-log-range]');if(!b)return;LOGS.range=b.dataset.logRange;try{localStorage.setItem('sh_logs_range',LOGS.range)}catch(x){}paintRange();renderLogs();loadLogs()});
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
