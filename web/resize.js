/* resize.js: drag the edge of the left (hubs) and right (hub info) sidebars to change their width. Double-click a handle to reset. Widths are remembered. */
(()=>{
const B=document.body,R=document.documentElement,side=document.getElementById('side'),info=document.getElementById('info');
if(!side||!info)return;
const MQ=matchMedia('(max-width:720px)');
const LS=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:v}catch{return d}};
const cfg={side:{key:'sh_side_w2',min:300,max:620,def:420,v:'--side-w'},info:{key:'sh_info_w',min:280,max:560,def:320,v:'--info-w'}};
const set=(n,w)=>{const c=cfg[n];w=Math.max(c.min,Math.min(c.max,Math.round(w)));R.style.setProperty(c.v,w+'px');return w};
for(const n in cfg){const s=parseInt(LS(cfg[n].key,''),10);if(s)set(n,s)}
function handle(n,host,edge){
  const h=document.createElement('div');h.className='rz rz-'+n;h.setAttribute('role','separator');h.setAttribute('aria-orientation','vertical');h.title='Drag to resize · double-click to reset';
  host.append(h);
  h.addEventListener('dblclick',()=>{set(n,cfg[n].def);try{localStorage.removeItem(cfg[n].key)}catch{}});
  h.addEventListener('pointerdown',e=>{
    if(MQ.matches||e.button>0||(n==='side'&&side.classList.contains('collapsed')))return;
    e.preventDefault();h.setPointerCapture(e.pointerId);B.classList.add('rz-drag');h.classList.add('on');
    const x0=e.clientX,w0=host.getBoundingClientRect().width;
    const mv=ev=>{const d=ev.clientX-x0;set(n,edge==='right'?w0+d:w0-d)};
    const up=()=>{h.releasePointerCapture&&h.releasePointerCapture(e.pointerId);h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up);h.removeEventListener('pointercancel',up);
      B.classList.remove('rz-drag');h.classList.remove('on');try{localStorage.setItem(cfg[n].key,parseInt(getComputedStyle(R).getPropertyValue(cfg[n].v),10))}catch{}};
    h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up)});
}
handle('side',side,'right');handle('info',info,'left');
/* the side panel re-renders its contents; make sure the handle survives */
new MutationObserver(()=>{if(!side.querySelector(':scope>.rz'))handle('side',side,'right')}).observe(side,{childList:true});
})();
