'use strict';
/* Rich-text helpers (loaded before app.js; uses el/icon/highlight from app.js at call time only).
   - cleanHtml(): rebuilds pasted HTML from a whitelist, so Teams/Outlook/web content keeps its look but can never run code
   - isRich(): decides whether a clipboard HTML payload is worth keeping (vs. plain text copied from an editor)
   - hlEditor(): a textarea with live syntax colouring
   - richPaste(): paste handler for contenteditable areas (pages, popup editor) */

const OK_TAGS=new Set('p div span br strong b em i u s strike del a ul ol li blockquote pre code h1 h2 h3 h4 h5 h6 table thead tbody tfoot tr td th img hr sup sub mark font small'.split(' '));
const DROP_TAGS=new Set('script style iframe object embed link meta head title svg math form input button textarea select noscript template audio video'.split(' '));
const OK_STYLE=new Set('color background background-color font-weight font-style font-size font-family text-decoration text-align border border-left border-right border-top border-bottom border-radius padding padding-left padding-right padding-top padding-bottom margin margin-left margin-right margin-top margin-bottom text-indent list-style-type list-style-position white-space vertical-align width max-width height line-height'.split(' '));
const OK_CLASS=/^(paper|code|wrapped|tk-(?:n|s|id|e|d|keyword|meta|tag|attr|entity|op|comment|json-bool))$/;

function cleanStyle(s){
  const out=[];
  for(const part of s.split(';')){
    const i=part.indexOf(':');if(i<1)continue;
    const p=part.slice(0,i).trim().toLowerCase(),v=part.slice(i+1).trim();
    if(!OK_STYLE.has(p)||!v||/url\s*\(|expression|javascript|@import|var\(|!important/i.test(v))continue;
    out.push(p+':'+v)}
  return out.join(';')}
function safeColor(v){v=(v||'').trim();return v&&!/url\s*\(|expression|javascript|var\(/i.test(v)&&CSS.supports('color',v)?v:''}

function cleanInto(src,dst){
  for(const c of src.childNodes){
    if(c.nodeType===3){dst.append(document.createTextNode(c.nodeValue));continue}
    if(c.nodeType!==1)continue;
    const t=c.tagName.toLowerCase();
    if(DROP_TAGS.has(t))continue;
    if(!OK_TAGS.has(t)){cleanInto(c,dst);continue}            // unknown wrapper: keep its content
    const e=document.createElement(t==='font'?'span':t);
    const st=c.getAttribute('style');if(st){const cs=cleanStyle(st);if(cs)e.setAttribute('style',cs)}
    const color=safeColor(c.getAttribute('color'));
    if(t==='font'&&color&&!e.style.color)e.style.color=color;
    const bgcolor=safeColor(c.getAttribute('bgcolor'));
    if(bgcolor&&!e.style.background&&!e.style.backgroundColor)e.style.backgroundColor=bgcolor;
    const cls=(c.getAttribute('class')||'').split(/\s+/).filter(x=>OK_CLASS.test(x));if(cls.length)e.className=cls.join(' ');
    if(t==='a'){const h=c.getAttribute('href')||'';if(/^(https?:|mailto:|tel:)/i.test(h)){e.setAttribute('href',h);e.setAttribute('target','_blank');e.setAttribute('rel','noopener noreferrer')}}
    if(t==='img'){
      const s=c.getAttribute('src')||'';
      if(!(/^https?:\/\//i.test(s)||/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(s)))continue;
      if(s.startsWith('data:')&&s.length>260000)continue;     // keep the stored page small
      e.setAttribute('src',s);e.setAttribute('referrerpolicy','no-referrer');e.setAttribute('loading','lazy');
      if(c.getAttribute('alt'))e.setAttribute('alt',c.getAttribute('alt'));
      for(const a of['width','height']){const n=parseInt(c.getAttribute(a)||'',10);if(n>0&&n<4000)e.setAttribute(a,n)}}
    if(t==='td'||t==='th'){for(const a of['colspan','rowspan']){const n=parseInt(c.getAttribute(a)||'',10);if(n>1&&n<50)e.setAttribute(a,n)}}
    if(t==='ol'){const n=parseInt(c.getAttribute('start')||'',10);if(n>0&&n<10000)e.setAttribute('start',n);const type=c.getAttribute('type')||'';if(/^[1AaIi]$/.test(type))e.setAttribute('type',type)}
    if(t==='li'){const n=parseInt(c.getAttribute('value')||'',10);if(n>0&&n<10000)e.setAttribute('value',n)}
    cleanInto(c,e);dst.append(e)}}

function cleanHtml(html){
  if(!html)return'';
  const doc=new DOMParser().parseFromString(html,'text/html'),box=document.createElement('div');   // DOMParser never runs scripts or loads images
  cleanInto(doc.body,box);
  const htmlStyle=cleanStyle(doc.documentElement.getAttribute('style')||''),bodyStyle=cleanStyle(doc.body.getAttribute('style')||'');
  let style=[htmlStyle,bodyStyle].filter(Boolean).join(';');
  const bodyColor=safeColor(doc.body.getAttribute('bgcolor')),htmlColor=safeColor(doc.documentElement.getAttribute('bgcolor'));
  if(bodyColor&&!/background(?:-color)?\s*:/i.test(bodyStyle))style+=(style?';':'')+'background-color:'+bodyColor;
  else if(htmlColor&&!/background(?:-color)?\s*:/i.test(style))style+=(style?';':'')+'background-color:'+htmlColor;
  if(!style)return box.innerHTML;
  const root=document.createElement('div');root.setAttribute('style',style);root.innerHTML=box.innerHTML;return root.outerHTML}
function applyRichHtml(target,html){
  const clean=cleanHtml(html),doc=new DOMParser().parseFromString(clean,'text/html'),root=doc.body.firstElementChild;
  if(doc.body.childElementCount===1&&root.tagName==='DIV'&&root.hasAttribute('style')){
    const style=cleanStyle(root.getAttribute('style')||'');
    if(style){target.setAttribute('style',style);target.innerHTML=root.innerHTML;return}}
  target.innerHTML=clean}
function richNode(html,cls=''){const d=document.createElement('div');d.className='paper '+cls;applyRichHtml(d,html);return d}

function isRich(html){   // true for formatted content (Teams, Outlook, web pages); false for plain text wrapped in spans (editors, terminals)
  const doc=new DOMParser().parseFromString(html||'','text/html'),b=doc.body;
  if(b.querySelector('strong,b,em,i,u,s,img,table,ul,ol,li,blockquote,pre,code,font,h1,h2,h3,h4,h5,h6,mark,hr'))return true;
  if(b.querySelectorAll('p').length>1)return true;
  if([...b.querySelectorAll('[style]')].some(n=>/\bfont-weight\s*:\s*(?:bold|[6-9]00)\b|\bfont-style\s*:\s*(?:italic|oblique)\b|\btext-decoration(?:-line)?\s*:[^;]*(?:underline|line-through|overline)|\btext-align\s*:\s*(?:center|right|justify)\b|\bbackground(?:-color)?\s*:\s*(?!transparent\b)[^;]+/i.test(n.getAttribute('style')||'')))return true;
  if([...b.querySelectorAll('[class]')].some(n=>/\bmsonormal\b|\bmso-listparagraph\b/i.test(typeof n.className==='string'?n.className:'')))return true;
  if([...b.querySelectorAll('[style]')].some(n=>/\bmso-list\s*:/i.test(n.getAttribute('style')||'')))return true;
  if(b.querySelector('a[href]'))return (b.textContent||'').trim().includes('\n')||b.querySelectorAll('p,div').length>2;
  return false}
const isMulti=t=>/\n/.test(t.trim())||/\t| {3,}/.test(t);

/* ---------- highlighted editor: transparent textarea on top of a coloured copy of the text ---------- */
function hlEditor(value,{onInput,onSave,highlightText=highlight,lineNumbers=false,fit=false}={}){
  const pre=el('pre',{class:'hl','aria-hidden':'true'}),ta=el('textarea',{class:'hlta',wrap:'off',spellcheck:'false'});
  const gutter=lineNumbers?el('div',{class:'hl-gutter','aria-hidden':'true'}):null;
  const layer=lineNumbers?el('div',{class:'hllayer'},pre,ta):null;
  const root=el('div',{class:'hlbox'+(lineNumbers?' numbered':'')+(fit?' fit':'')},...(lineNumbers?[gutter,layer]:[pre,ta]));
  let lines=-1,tm=0;
  const paintGutter=()=>{if(!gutter)return;const n=ta.value.split('\n').length;if(n!==lines){lines=n;gutter.textContent=Array.from({length:n},(_,i)=>i+1).join('\n')}};
  const paintNow=()=>{clearTimeout(tm);tm=0;root.classList.remove('hl-late');pre.replaceChildren(...highlightText(ta.value+'\n'));paintGutter()};   // trailing newline keeps both layers the same height
  /* Big text: colouring the whole file on every key is what made typing crawl. Cheap work (line numbers) stays instant; the colours catch up once typing pauses. */
  const paint=()=>{if(ta.value.length<6000){paintNow();return}paintGutter();root.classList.add('hl-late');clearTimeout(tm);tm=setTimeout(paintNow,140)};
  ta.value=value;paintNow();
  ta.addEventListener('input',()=>{paint();onInput&&onInput(ta.value)});
  ta.addEventListener('scroll',()=>{pre.scrollTop=ta.scrollTop;pre.scrollLeft=ta.scrollLeft;if(gutter)gutter.scrollTop=ta.scrollTop});
  ta.addEventListener('keydown',e=>{
    if(e.key==='Tab'&&!e.shiftKey){e.preventDefault();document.execCommand('insertText',false,'\t')}
    else if((e.ctrlKey||e.metaKey)&&(e.key==='Enter'||e.key.toLowerCase()==='s')){e.preventDefault();onSave&&onSave()}});
  return{root,ta,paint:paintNow}}

/* ---------- paste into a contenteditable (page body, popup editor) ---------- */
let plainNext=false;     // Ctrl+Shift+V = paste as plain text
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='v')plainNext=true},true);
addEventListener('paste',()=>setTimeout(()=>{plainNext=false},0),true);

function codeHtml(text){const d=document.createElement('div');d.append(...highlight(text));return d.innerHTML}
async function imgToDataUrl(f){
  const bmp=await createImageBitmap(f),k=Math.min(1,1000/bmp.width),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.72)}
function insertBlock(ed,node){   // own block after the current line (execCommand would merge the first line into the caret line and copy its styles)
  const sel=getSelection();let n=sel.rangeCount&&ed.contains(sel.anchorNode)?sel.anchorNode:null;
  while(n&&n.parentNode!==ed)n=n.parentNode;
  const after=document.createElement('p');after.innerHTML='<br>';
  if(n&&n.nodeType===1&&!n.textContent.trim()&&!n.querySelector('img,pre,.paper'))n.replaceWith(node,after);   // reuse an empty line
  else if(n)n.after(node,after);else ed.append(node,after);
  const r=document.createRange();r.setStart(after,0);r.collapse(true);sel.removeAllRanges();sel.addRange(r);
  ed.dispatchEvent(new Event('input',{bubbles:true}))}
async function richPaste(e,block){   // block=true (pages): formatted content lands in its own "paper" block, multi-line text in a code block
  e.preventDefault();e.stopPropagation();
  const ed=e.currentTarget,cd=e.clipboardData,html=cd.getData('text/html'),text=cd.getData('text/plain'),plain=plainNext;
  const img=[...(cd.files||[])].find(f=>f.type.startsWith('image/'));
  const ins=h=>document.execCommand('insertHTML',false,h);
  if(img&&!(html&&isRich(html))){
    try{const u=await imgToDataUrl(img);if(u.length>450000)toast('Image too large for a page. Save it in the Hub instead.');else ins(`<img src="${u}">`)}catch(x){toast('Could not paste that image')}
    return}
  if(!plain&&html&&isRich(html)){const c=cleanHtml(html);if(c.trim()){if(block)insertBlock(ed,richNode(c));else ins(c);return}}
  if(block&&!plain&&isMulti(text)){const pre=document.createElement('pre');pre.className='code';pre.append(...highlight(text));insertBlock(ed,pre);return}
  document.execCommand('insertText',false,text)}
