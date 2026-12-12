/* table.js: the one table component behind Drive, Folders and the Drive folder picker.
   Loaded before app.js; uses el/icon from app.js at call time only. */
const DT={
  // icon button used in every row's action cell
  act(ic,title,fn,cls=''){return el('button',{class:'ib'+(cls?' '+cls:''),type:'button',title,'aria-label':title,onclick:e=>{e.stopPropagation();fn()}},icon(ic,15))},
  // row checkbox
  check(label,checked,onchange,o={}){
    const c=el('input',{type:'checkbox','aria-label':label,onchange});c.checked=!!checked;c.disabled=!!o.disabled;
    return el('label',{class:'dcheck',title:label,onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},c)},
  // header checkbox; items() returns the visible rows, sel is the Set of selected ids; w.paint() refreshes it in place
  selectAll(label,items,sel,done){
    const c=el('input',{type:'checkbox','aria-label':label,onchange:e=>{for(const i of items())e.target.checked?sel.add(i.id):sel.delete(i.id);done()}});
    const w=el('label',{class:'dcheck',title:label,onclick:e=>e.stopPropagation(),onmousedown:e=>e.stopPropagation()},c);
    w.paint=()=>{const v=items(),n=v.filter(i=>sel.has(i.id)).length;c.checked=v.length>0&&n===v.length;c.indeterminate=n>0&&n<v.length;c.disabled=!v.length};
    w.paint();return w},
  // header row: cols are 'Name' or ['Last updated','m']; select is the header checkbox (or nothing)
  head(cols,select,rowCls=''){
    return el('div',{class:'drow head'+(rowCls?' '+rowCls:'')},select||el('span',{class:'dcheck-sp'}),...cols.map(c=>{const[l,k]=Array.isArray(c)?c:[c,''];return el('span',k?{class:k}:{},l)}))},
  skeleton(n=4,cells=1){return Array.from({length:n},()=>el('div',{class:'drow sk'},el('span',{class:'dcheck-sp'}),el('div',{class:'nm'},el('b',{})),...Array.from({length:cells},()=>el('span',{}))))},
  back(name,title,onclick,o={}){
    return el('div',{class:'drow uprow'+(o.cls?' '+o.cls:''),title,onclick},el('span',{class:'dcheck-sp'}),el('div',{class:'nm'},el('span',{class:'tag up'},icon('up',15)),el('b',{},'Back to '+name)),...Array.from({length:o.cells??1},()=>el('span',{})))},
  empty(ic,title,text){return el('div',{class:'empty'},el('div',{class:'big'},icon(ic,26)),el('b',{},title),el('p',{},text))},
  table(head,rows,empty,up){return el('div',{class:'dtable'},head,...(up?[up]:[]),...(rows.length?rows:[empty]))},
  // Keyed update: entries are {key,sig,build}. A row is rebuilt only when its sig changes; the rest keep their DOM
  // (and keyboard focus). If a rebuilt row held focus, focus moves to the same control in the new row.
  reconcile(host,entries){
    const old=host._dt||new Map(),next=new Map();let prev=null;
    for(const e of entries){
      let r=old.get(e.key);
      if(!r||r.sig!==e.sig){
        const node=e.build(),a=document.activeElement,focus=r&&a&&r.node.contains(a)?a.getAttribute('aria-label'):null;
        if(r)r.node.replaceWith(node);
        r={sig:e.sig,node};
        if(focus){const t=[...node.querySelectorAll('[aria-label]')].find(x=>x.getAttribute('aria-label')===focus);if(t)t.focus()}
      }
      old.delete(e.key);next.set(e.key,r);
      const want=prev?prev.nextSibling:host.firstChild;
      if(r.node!==want)host.insertBefore(r.node,want);
      prev=r.node}
    for(const r of old.values())r.node.remove();
    host._dt=next}
};
