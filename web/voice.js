/* voice.js: WhatsApp-style voice notes.
   Record from the composer (mic button: pause/resume, cancel, send) and play any audio file in the feed
   with play/pause, -10s / +10s, a seekable bar and speed control. */
(()=>{
const SVG=(p,s=18)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const P={
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
  play:'<path d="M7 4.5v15l12-7.5Z" fill="currentColor"/>',
  pause:'<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
  trash:'<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  send:'<path d="M4 12 20 4l-4 16-4-7Z"/><path d="m12 13 8-9"/>',
  back:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  fwd:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'};
const SKIP=(dir)=>`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${dir<0?'<path d="M5.5 8.5A8 8 0 1 1 4 13"/><path d="M5.5 3.5v5h5"/>':'<path d="M18.5 8.5A8 8 0 1 0 20 13"/><path d="M18.5 3.5v5h-5"/>'}<text x="12" y="15.6" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif" fill="currentColor" stroke="none">10</text></svg>`;
const fmt=s=>{if(!isFinite(s)||s<0)s=0;s=Math.floor(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const AUDIO_EXT=/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i;
window.isAudioItem=it=>!!it&&it.type==='file'&&(/^audio\//i.test(it.mime||'')||AUDIO_EXT.test(it.name||'')||/^voice-.*\.webm$/i.test(it.name||''));

/* ---------------- player ---------------- */
const SPEEDS=[1,1.5,2];   /* same steps as WhatsApp */
const SHARED=new Map();   /* one Audio + decoded state per file, so a rebuilt card (upload progress, sync) never stops playback */
window.voicePlayerNode=function(it){
  const key=(it.name||'')+'|'+(it.size||0)+'|'+(it.cat||'');let st=SHARED.get(key);
  if(!st){st={a:new Audio(),loaded:false,loading:null,speed:1,peaks:null,fb:0,views:new Set()};st.a.preload='metadata';st.a.setAttribute('playsinline','');st.a.preservesPitch=true;st.a.webkitPreservesPitch=true;SHARED.set(key,st)}
  for(const v of [...st.views])if(v._id===it.id)v._dispose();
  return buildPlayer(it,st)};
function buildPlayer(it,st){
  const a=st.a,L=[],on=(ev,fn)=>{a.addEventListener(ev,fn);L.push([ev,fn])};
  const btn=(cls,html,title,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.title=title;b.setAttribute('aria-label',title);b.innerHTML=html;b.addEventListener('click',e=>{e.stopPropagation();fn(e)});return b};
  const root=document.createElement('div');root.className='vp';
  const play=btn('vp-play',SVG(P.play,20),'Play',()=>toggle());
  const back=btn('vp-skip',SKIP(-1),'Back 10 seconds',()=>seek(a.currentTime-10));
  const fwd=btn('vp-skip',SKIP(1),'Forward 10 seconds',()=>seek(a.currentTime+10));
  const bar=document.createElement('canvas');bar.className='vp-wave';bar.setAttribute('role','slider');bar.setAttribute('aria-label','Seek');
  let drag=false,dragFrac=0,raf=0,lastTxt='',cw=0,chh=0,col=null;
  /* iOS resets the rate on load()/play(); keep default + current rate in step and re-apply it at every start */
  const setRate=()=>{try{a.defaultPlaybackRate=st.speed;if(a.playbackRate!==st.speed)a.playbackRate=st.speed;a.preservesPitch=true;a.webkitPreservesPitch=true}catch{}};
  const time=document.createElement('span');time.className='vp-time';time.textContent='0:00';
  const spd=btn('vp-speed',st.speed+'×','Playback speed',()=>{st.speed=SPEEDS[(SPEEDS.indexOf(st.speed)+1)%SPEEDS.length];setRate();st.views.forEach(v=>v._spd())});
  const ctrl=document.createElement('div');ctrl.className='vp-ctrl';ctrl.append(back,play,fwd);
  root.append(ctrl,bar,time,spd);
  const dur=()=>isFinite(a.duration)&&a.duration>0?a.duration:st.fb;
  const colors=()=>{const cs=getComputedStyle(root);col={on:cs.getPropertyValue('--acc').trim()||'#5a5cf0',off:cs.getPropertyValue('--mute').trim()||'#888'}};
  function measure(){const r=bar.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);
    if(w&&(bar.width!==w||bar.height!==h)){bar.width=w;bar.height=h}cw=w;chh=h;colors()}
  function draw(){   /* no layout reads or style lookups per frame: size and colours are cached */
    if(!cw||!chh){measure();if(!cw)return}if(!col)colors();
    const g=bar.getContext('2d'),dpr=devicePixelRatio||1,W=cw,H=chh,step=4*dpr,n=Math.max(1,Math.floor(W/step)),d=dur(),frac=drag?dragFrac:(d?Math.min(1,a.currentTime/d):0),pk=st.peaks;
    g.clearRect(0,0,W,H);
    for(let i=0;i<n;i++){
      const v=pk?pk[Math.min(pk.length-1,Math.floor(i/n*pk.length))]:0.12,h=Math.max(3*dpr,v*H);
      g.fillStyle=(i+.5)/n<=frac?col.on:col.off;g.fillRect(i*step,(H-h)/2,2.5*dpr,h)}}
  function paint(){const d=dur(),t=drag&&d?dragFrac*d:a.currentTime,txt=fmt(t)+(d?' / '+fmt(d):'');if(txt!==lastTxt){lastTxt=txt;time.textContent=txt}draw()}
  /* smooth progress: repaint every frame while playing (timeupdate only fires ~4x a second) */
  const loop=()=>{raf=0;if(a.paused)return;paint();raf=requestAnimationFrame(loop)};
  const startLoop=()=>{if(!raf)raf=requestAnimationFrame(loop)},stopLoop=()=>{if(raf)cancelAnimationFrame(raf);raf=0};
  const ro=new ResizeObserver(()=>{measure();draw()});ro.observe(bar);
  async function computePeaks(blobUrl){
    try{const buf=await (await fetch(blobUrl)).arrayBuffer(),Ctx=window.AudioContext||window.webkitAudioContext,c=new Ctx();
      const au=await c.decodeAudioData(buf);c.close&&c.close();
      const ch=au.getChannelData(0),N=160,blk=Math.floor(ch.length/N)||1,out=[];let mx=0;
      for(let i=0;i<N;i++){let m=0;for(let j=i*blk;j<Math.min(ch.length,(i+1)*blk);j+=Math.max(1,blk>>6))m=Math.max(m,Math.abs(ch[j]));out.push(m);mx=Math.max(mx,m)}
      st.peaks=out.map(v=>mx?Math.pow(v/mx,.7):0.1);
      if(!dur()&&au.duration&&isFinite(au.duration))st.fb=au.duration
    }catch{}
    st.views.forEach(v=>v._draw())}
  function seek(t){const d=dur();a.currentTime=Math.max(0,d?Math.min(d,t):t);paint()}
  async function load(){
    if(st.loaded)return;
    if(!st.loading)st.loading=(async()=>{
      const url=await loadUrl(it);a.src=url;setRate();
      await new Promise(res=>{a.onloadedmetadata=res;a.onerror=res});
      /* MediaRecorder webm has no duration: force the browser to compute it */
      if(a.duration===Infinity){await new Promise(res=>{a.onseeked=()=>{a.onseeked=null;res()};a.currentTime=1e101;setTimeout(res,1500)});a.currentTime=0}
      st.loaded=true;st.views.forEach(v=>v._paint());computePeaks(url)})();
    return st.loading}
  async function toggle(){
    if(a.paused){
      document.querySelectorAll('.vp.playing').forEach(x=>x._st!==st&&x._pause&&x._pause());
      try{await load();await a.play()}catch(e){if(window.toast)toast('Could not play audio')}}
    else a.pause()}
  root._pause=()=>a.pause();root._st=st;root._id=it.id;root._draw=draw;root._paint=paint;root._spd=()=>{spd.textContent=st.speed+'×'};
  root._dispose=()=>{stopLoop();L.forEach(([e,f])=>a.removeEventListener(e,f));st.views.delete(root);ro.disconnect()};
  on('play',()=>{setRate();colors();root.classList.add('playing');play.innerHTML=SVG(P.pause,20);play.title='Pause';startLoop()});
  on('playing',setRate);on('loadedmetadata',setRate);
  on('pause',()=>{stopLoop();root.classList.remove('playing');play.innerHTML=SVG(P.play,20);play.title='Play';paint()});
  on('ended',()=>{stopLoop();a.currentTime=0;root.classList.remove('playing');play.innerHTML=SVG(P.play,20);play.title='Play';paint()});
  on('timeupdate',()=>{if(!raf)paint()});on('durationchange',paint);st.views.add(root);
  if(!a.paused){root.classList.add('playing');play.innerHTML=SVG(P.pause,20);play.title='Pause';startLoop()}
  if(st.loaded)requestAnimationFrame(paint);
  /* drag = preview only (no seek per pointermove, that is what made it stutter); one seek on release, like WhatsApp */
  const fracAt=e=>{const r=bar.getBoundingClientRect();return r.width?Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)):0};
  const commit=async()=>{if(!st.loaded)await load();const d=dur();if(d)seek(dragFrac*d)};
  bar.addEventListener('pointerdown',e=>{e.stopPropagation();drag=true;dragFrac=fracAt(e);try{bar.setPointerCapture(e.pointerId)}catch{}paint();if(!st.loaded)load().then(paint).catch(()=>{})});
  bar.addEventListener('pointermove',e=>{if(!drag)return;dragFrac=fracAt(e);paint()});
  bar.addEventListener('pointerup',e=>{if(!drag)return;dragFrac=fracAt(e);const was=dragFrac;commit().finally(()=>{drag=false;paint()})});
  bar.addEventListener('pointercancel',()=>{drag=false;paint()});
  /* keyboard: space toggles, arrows skip 5s */
  root.tabIndex=0;root.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();toggle()}else if(e.key==='ArrowLeft')seek(a.currentTime-5);else if(e.key==='ArrowRight')seek(a.currentTime+5)});
  if(it.local||!it.pending)(window.lazyImg||(f=>f()))(root,()=>{load().catch(()=>{})});
  return root}

/* ---------------- recorder ---------------- */
const rec={mr:null,chunks:[],stream:null,t0:0,acc:0,tick:0,ctx:null,an:null,raf:0,cancelled:false,mime:''};
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const pickMime=()=>(IOS?['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus']:['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus']).find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m))||'';
const extFor=m=>/mp4/.test(m)?'m4a':/ogg/.test(m)?'ogg':'webm';
let ui=null;
function elapsed(){return rec.acc+(rec.mr&&rec.mr.state==='recording'?Date.now()-rec.t0:0)}
function cleanup(){
  clearInterval(rec.tick);cancelAnimationFrame(rec.raf);
  try{rec.stream&&rec.stream.getTracks().forEach(t=>t.stop())}catch{}
  try{rec.ctx&&rec.ctx.close()}catch{}
  rec.mr=null;rec.stream=null;rec.ctx=null;rec.an=null;rec.chunks=[];rec.acc=0;
  if(ui){ui.remove();ui=null}
  const c=document.querySelector('.composer');c&&c.classList.remove('recording')}
const bars=[];let lastPush=0;
function meter(ts){
  if(!rec.an||!ui)return;
  const d=new Uint8Array(rec.an.fftSize);rec.an.getByteTimeDomainData(d);
  let m=0;for(const v of d)m=Math.max(m,Math.abs(v-128));
  const paused=rec.mr&&rec.mr.state!=='recording';
  if(!paused&&ts-lastPush>70){lastPush=ts;bars.push(Math.min(1,m/64))}
  const cv=ui.querySelector('.rv-wave'),r=cv.getBoundingClientRect(),dpr=devicePixelRatio||1;
  if(cv.width!==Math.round(r.width*dpr)){cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr)}
  const g=cv.getContext('2d'),W=cv.width,H=cv.height,step=4*dpr,n=Math.floor(W/step);
  g.clearRect(0,0,W,H);g.fillStyle=getComputedStyle(cv).color;
  const vis=bars.slice(-n);
  vis.forEach((v,i)=>{const h=Math.max(2*dpr,v*H),x=W-(vis.length-i)*step;g.fillRect(x,(H-h)/2,2*dpr,h)});
  rec.raf=requestAnimationFrame(meter)}
async function start(){
  if(rec.mr)return;
  if(!navigator.mediaDevices||!window.MediaRecorder){toast('Recording is not supported here');return}
  try{rec.stream=await navigator.mediaDevices.getUserMedia({audio:true})}
  catch(e){toast('Microphone blocked. Allow microphone access and try again.');return}
  rec.mime=pickMime();rec.chunks=[];rec.acc=0;rec.cancelled=false;
  rec.mr=new MediaRecorder(rec.stream,rec.mime?{mimeType:rec.mime}:undefined);
  rec.mr.ondataavailable=e=>{if(e.data&&e.data.size)rec.chunks.push(e.data)};
  rec.mr.onstop=()=>{
    const cancelled=rec.cancelled,type=(rec.mr&&rec.mr.mimeType)||rec.mime||'audio/webm',chunks=rec.chunks,ms=rec.acc;
    cleanup();
    if(cancelled||!chunks.length||ms<400)return;
    const base=type.split(';')[0],d=new Date(),p=n=>String(n).padStart(2,'0');
    const name=`voice-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${extFor(type)}`;
    uploadFiles([new File(chunks,name,{type:base})])};
  try{rec.ctx=new (window.AudioContext||window.webkitAudioContext)();rec.an=rec.ctx.createAnalyser();rec.an.fftSize=512;rec.ctx.createMediaStreamSource(rec.stream).connect(rec.an)}catch{}
  bars.length=0;rec.t0=Date.now();rec.mr.start(250);
  buildUI();rec.tick=setInterval(()=>{if(ui)ui.querySelector('.rv-time').textContent=fmt(elapsed()/1000)},200);rec.raf=requestAnimationFrame(meter)}
function stopRec(cancel){
  if(!rec.mr)return;rec.cancelled=!!cancel;
  if(rec.mr.state==='recording')rec.acc+=Date.now()-rec.t0;
  if(rec.mr.state!=='inactive')rec.mr.stop();else cleanup()}
function pauseResume(){
  if(!rec.mr)return;
  if(rec.mr.state==='recording'){rec.acc+=Date.now()-rec.t0;rec.mr.pause();ui.classList.add('paused')}
  else if(rec.mr.state==='paused'){rec.t0=Date.now();rec.mr.resume();ui.classList.remove('paused')}
  ui.querySelector('.rv-pause').innerHTML=SVG(rec.mr.state==='paused'?P.mic:P.pause,20);
  ui.querySelector('.rv-pause').title=rec.mr.state==='paused'?'Resume recording':'Pause recording'}
function buildUI(){
  const c=document.querySelector('.composer');if(!c)return;
  c.classList.add('recording');
  ui=document.createElement('div');ui.className='rv';
  ui.innerHTML=`<button type="button" class="rv-cancel" title="Discard" aria-label="Discard recording">${SVG(P.trash,20)}</button>
    <span class="rv-dot"></span><span class="rv-time">0:00</span>
    <canvas class="rv-wave"></canvas>
    <button type="button" class="rv-pause" title="Pause recording" aria-label="Pause or resume recording">${SVG(P.pause,20)}</button>
    <button type="button" class="rv-send" title="Send voice note" aria-label="Send voice note">${SVG(P.send,20)}</button>`;
  ui.querySelector('.rv-cancel').onclick=()=>stopRec(true);
  ui.querySelector('.rv-pause').onclick=pauseResume;
  ui.querySelector('.rv-send').onclick=()=>stopRec(false);
  c.append(ui)}
function init(){
  const up=document.getElementById('up');if(!up||document.getElementById('mic'))return;
  const b=document.createElement('button');b.id='mic';b.type='button';b.title='Record voice note';b.setAttribute('aria-label','Record voice note');
  b.innerHTML=`<span class="ic">${SVG(P.mic,20)}</span>`;
  b.addEventListener('click',start);up.after(b);
  /* WhatsApp-style: icon-only buttons, send arrow instead of "Save" */
  const sv=document.getElementById('save');if(sv){sv.innerHTML=SVG(P.send,20);sv.title='Save';sv.setAttribute('aria-label','Save')}
  const upb=document.getElementById('up');if(upb)upb.title='Attach files'}
addEventListener('keydown',e=>{if(e.key==='Escape'&&rec.mr)stopRec(true)});
init();
})();
