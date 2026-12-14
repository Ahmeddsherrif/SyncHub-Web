/* archive.js: Hub export/import as ZIP (also used by Drive folder downloads). */
const ZIP_CRC_TABLE=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const ZIP_CRC_T4=(()=>{const t=new Uint32Array(1024);t.set(ZIP_CRC_TABLE);for(let i=0;i<256;i++){let c=t[i];for(let k=1;k<4;k++){c=t[c&255]^(c>>>8);t[k*256+i]=c}}return t})();
function zipCRC32(bytes){
  const t=ZIP_CRC_T4,n=bytes.length;let crc=-1,i=0;
  for(const e=n-3;i<e;i+=4){crc^=bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16|bytes[i+3]<<24;crc=t[768+(crc&255)]^t[512+((crc>>>8)&255)]^t[256+((crc>>>16)&255)]^t[crc>>>24]}
  for(;i<n;i++)crc=t[(crc^bytes[i])&255]^(crc>>>8);
  return(crc^-1)>>>0}
function zipSegment(name){return String(name||'').replace(/[\\/:*?"<>|]/g,'_').replace(/^\.+$/,'_')||'_'}
function zipBytes(b64){const raw=atob(b64||''),n=raw.length,bytes=new Uint8Array(n);for(let i=0;i<n;i++)bytes[i]=raw.charCodeAt(i);return bytes}
async function zipBytesFast(b64){   // native decoder: much faster than a JS loop on multi-MB files
  if(!b64)return new Uint8Array(0);
  if(b64.length<65536)return zipBytes(b64);
  return new Uint8Array(await(await fetch('data:application/octet-stream;base64,'+b64)).arrayBuffer())}
async function zipPool(items,limit,fn){   // run fn over items with `limit` in flight; results keep input order
  const out=new Array(items.length);let next=0,failed=null;
  const worker=async()=>{while(next<items.length&&!failed){const i=next++;try{out[i]=await fn(items[i],i)}catch(e){failed=failed||e}}};
  await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
  if(failed)throw failed;return out}
function zip16(buffer,offset,value){buffer[offset]=value&255;buffer[offset+1]=(value>>>8)&255}
function zip32(buffer,offset,value){zip16(buffer,offset,value&65535);zip16(buffer,offset+2,(value>>>16)&65535)}
function buildZip(entries){
  if(entries.length>65535)throw new Error('This folder contains too many entries for one ZIP file.');
  const encoder=new TextEncoder(),locals=[],centrals=[],now=new Date();
  const dosTime=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  const dosDate=(Math.max(1980,now.getFullYear())-1980<<9)|((now.getMonth()+1)<<5)|now.getDate();
  let offset=0,centralSize=0;
  for(const entry of entries){
    const name=encoder.encode(entry.name),data=entry.bytes||zipBytes(entry.b64),size=data.length;
    if(name.length>65535||size>0xffffffff||offset>0xffffffff)throw new Error('This folder is too large for a standard ZIP file.');
    const crc=zipCRC32(data),local=new Uint8Array(30+name.length);
    zip32(local,0,0x04034b50);zip16(local,4,20);zip16(local,6,0x0800);zip16(local,8,0);
    zip16(local,10,dosTime);zip16(local,12,dosDate);zip32(local,14,crc);zip32(local,18,size);zip32(local,22,size);
    zip16(local,26,name.length);zip16(local,28,0);local.set(name,30);
    const central=new Uint8Array(46+name.length);
    zip32(central,0,0x02014b50);zip16(central,4,20);zip16(central,6,20);zip16(central,8,0x0800);zip16(central,10,0);
    zip16(central,12,dosTime);zip16(central,14,dosDate);zip32(central,16,crc);zip32(central,20,size);zip32(central,24,size);
    zip16(central,28,name.length);zip16(central,30,0);zip16(central,32,0);zip16(central,34,0);zip16(central,36,0);
    zip32(central,38,entry.directory?0x10:0);zip32(central,42,offset);central.set(name,46);
    locals.push(local,data);centrals.push(central);offset+=local.length+size;centralSize+=central.length
  }
  if(offset>0xffffffff||centralSize>0xffffffff)throw new Error('This folder is too large for a standard ZIP file.');
  const end=new Uint8Array(22);zip32(end,0,0x06054b50);zip16(end,4,0);zip16(end,6,0);
  zip16(end,8,entries.length);zip16(end,10,entries.length);zip32(end,12,centralSize);zip32(end,16,offset);zip16(end,20,0);
  return new Blob([...locals,...centrals,end],{type:'application/zip'})
}
const HUB_ARCHIVE_MANIFEST='synchub-export.json';
const HUB_ARCHIVE_LIMIT=100*1024*1024;
function archiveMetadata(it){
  const record={id:it.id,type:it.type,cat:it.cat||'Inbox',ts:it.ts||Date.now()};
  ['text','html','title','comment','lang','name','mime','size'].forEach(key=>{if(it[key]!==undefined)record[key]=it[key]});
  if(it.pinned)record.pinned=true;
  return record}
async function exportHubArchive(){
  if(!SET.connected){toast('Connect to Google Drive before exporting');return}
  const items=S.items.filter(it=>!it.pending&&!it.deletedAt),entries=[],records=[];
  try{
    for(let i=0;i<items.length;i++){
      const it=items[i],record=archiveMetadata(it);
      if(it.fid){
        const file=await api('file',{fid:it.fid});
        if(typeof file.b64!=='string')throw new Error(`Could not download attachment for ${it.name||it.id}.`);
        record.attachment=`attachments/${i}-content`;
        entries.push({name:record.attachment,bytes:zipBytes(file.b64)});
      }
      if(it.tid){
        const thumb=await api('file',{fid:it.tid});
        if(typeof thumb.b64!=='string')throw new Error(`Could not download thumbnail for ${it.name||it.id}.`);
        record.thumbnail=`attachments/${i}-thumbnail.jpg`;
        entries.push({name:record.thumbnail,bytes:zipBytes(thumb.b64)});
      }
      records.push(record)
    }
    const manifest={format:'sync-hub',version:1,exportedAt:Date.now(),categories:S.cats,items:records};
    entries.push({name:HUB_ARCHIVE_MANIFEST,bytes:new TextEncoder().encode(JSON.stringify(manifest))});
    const total=entries.reduce((sum,entry)=>sum+entry.bytes.length,0);
    if(total>HUB_ARCHIVE_LIMIT)throw new Error('Hub export exceeds the 100 MB content limit.');
    const archive=buildZip(entries);
    if(archive.size>HUB_ARCHIVE_LIMIT)throw new Error('Hub export ZIP exceeds the 100 MB archive limit.');
    triggerDownload(archive,`sync-hub-${stamp()}.zip`);
    toast(`Exported ${items.length} Hub item${items.length===1?'':'s'}`,true)
  }catch(e){toast('Export failed: '+e.message)}}
function zipRead16(view,offset){if(offset<0||offset+2>view.byteLength)throw new Error('Invalid ZIP structure');return view.getUint16(offset,true)}
function zipRead32(view,offset){if(offset<0||offset+4>view.byteLength)throw new Error('Invalid ZIP structure');return view.getUint32(offset,true)}
async function inflateZipEntry(bytes,expected){
  if(typeof DecompressionStream!=='function')throw new Error('This app cannot decompress this ZIP method. Export with Sync Hub and try again.');
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')),reader=stream.getReader(),chunks=[];
  let length=0;
  while(true){
    const result=await reader.read();if(result.done)break;
    length+=result.value.length;
    if(length>expected||length>25*1024*1024){await reader.cancel();throw new Error('ZIP entry expands beyond its declared size.')}
    chunks.push(result.value)
  }
  if(length!==expected)throw new Error('ZIP entry size does not match its directory record.');
  const out=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}
  return out}
async function readHubZip(file){
  if(file.size>128*1024*1024)throw new Error('ZIP file exceeds the 128 MB import limit.');
  const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const min=Math.max(0,bytes.length-65557);let end=-1;
  for(let i=bytes.length-22;i>=min;i--)if(zipRead32(view,i)===0x06054b50){end=i;break}
  if(end<0||end+22+zipRead16(view,end+20)!==bytes.length)throw new Error('Not a valid ZIP archive.');
  const disk=zipRead16(view,end+4),directoryDisk=zipRead16(view,end+6),diskCount=zipRead16(view,end+8),count=zipRead16(view,end+10);
  const directorySize=zipRead32(view,end+12),directoryOffset=zipRead32(view,end+16);
  if(disk||directoryDisk||diskCount!==count||count===0xffff||directoryOffset===0xffffffff||directorySize===0xffffffff)throw new Error('Multi-disk and ZIP64 archives are not supported.');
  if(count>2000||directoryOffset+directorySize>end)throw new Error('ZIP contains too many entries or an invalid directory.');
  const decoder=new TextDecoder('utf-8',{fatal:true}),files=new Map();let cursor=directoryOffset,total=0;
  for(let i=0;i<count;i++){
    if(zipRead32(view,cursor)!==0x02014b50)throw new Error('Invalid ZIP directory entry.');
    const flags=zipRead16(view,cursor+8),method=zipRead16(view,cursor+10),crc=zipRead32(view,cursor+16);
    const compressed=zipRead32(view,cursor+20),uncompressed=zipRead32(view,cursor+24);
    const nameLength=zipRead16(view,cursor+28),extraLength=zipRead16(view,cursor+30),commentLength=zipRead16(view,cursor+32);
    const entryDisk=zipRead16(view,cursor+34),external=zipRead32(view,cursor+38),localOffset=zipRead32(view,cursor+42);
    const endName=cursor+46+nameLength;
    if(entryDisk||compressed===0xffffffff||uncompressed===0xffffffff||localOffset===0xffffffff||endName+extraLength+commentLength>directoryOffset+directorySize)throw new Error('Invalid or ZIP64 directory entry.');
    if(flags&(1|0x40))throw new Error('Encrypted ZIP entries are not supported.');
    if(method!==0&&method!==8)throw new Error('ZIP uses an unsupported compression method.');
    const name=decoder.decode(bytes.subarray(cursor+46,endName)),directory=name.endsWith('/');
    if(!name||name.startsWith('/')||name.includes('\\')||name.includes(':')||name.split('/').some(part=>part==='..'||part==='.')||/[\u0000-\u001f]/.test(name))throw new Error('ZIP contains an unsafe file path.');
    if(((external>>>16)&0xf000)===0xa000)throw new Error('Symbolic links are not allowed in Hub archives.');
    cursor=endName+extraLength+commentLength;
    if(directory){if(uncompressed!==0)throw new Error('Invalid ZIP directory data.');continue}
    if(files.has(name))throw new Error('ZIP contains duplicate file paths.');
    
    total+=uncompressed;if(total>HUB_ARCHIVE_LIMIT)throw new Error('ZIP expands beyond the 100 MB import limit.');
    if(zipRead32(view,localOffset)!==0x04034b50)throw new Error('Invalid ZIP local file header.');
    const localFlags=zipRead16(view,localOffset+6),localMethod=zipRead16(view,localOffset+8);
    const localNameLength=zipRead16(view,localOffset+26),localExtraLength=zipRead16(view,localOffset+28);
    if(localFlags!==flags||localMethod!==method)throw new Error('ZIP local and central entry details do not match.');
    const dataStart=localOffset+30+localNameLength+localExtraLength,dataEnd=dataStart+compressed;
    if(dataEnd>directoryOffset||dataEnd>bytes.length)throw new Error('ZIP entry data is outside the archive.');
    const localName=decoder.decode(bytes.subarray(localOffset+30,localOffset+30+localNameLength));
    if(localName!==name)throw new Error('ZIP local and central filenames do not match.');
    const packed=bytes.subarray(dataStart,dataEnd),data=method===0?packed:await inflateZipEntry(packed,uncompressed);
    if(data.length!==uncompressed||zipCRC32(data)!==crc)throw new Error(`ZIP entry ${name} failed its integrity check.`);
    files.set(name,data)
  }
  if(cursor!==directoryOffset+directorySize)throw new Error('ZIP directory size is inconsistent.');
  return files}
function archiveBase64(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
  return btoa(binary)}
function validateHubArchive(manifest,files){
  if(!manifest||manifest.format!=='sync-hub'||manifest.version!==1||!Array.isArray(manifest.categories)||!Array.isArray(manifest.items))throw new Error('This is not a supported Sync Hub export.');
  if(manifest.categories.length>100||manifest.items.length>2000)throw new Error('Archive contains too many hubs or items.');
  const categories=manifest.categories.map(cat=>{
    if(typeof cat!=='string'||!cat.trim()||cat.length>100)throw new Error('Archive contains an invalid hub name.');
    return cat.trim()});
  const itemTypes=new Set(['text','rich','page','file','image']);
  for(const item of manifest.items){
    if(!item||!itemTypes.has(item.type)||typeof item.cat!=='string'||!item.cat.trim())throw new Error('Archive contains invalid item metadata.');
    for(const key of ['text','html','title','comment','lang','name','mime'])if(item[key]!==undefined&&typeof item[key]!=='string')throw new Error(`Archive item has invalid ${key} metadata.`);
    if(item.comment&&item.comment.length>120)throw new Error('Archive contains a comment longer than 120 characters.');
    if(item.pinned!==undefined&&typeof item.pinned!=='boolean')throw new Error('Archive contains invalid pin metadata.');
    if(!Number.isFinite(item.ts)||item.ts<=0)throw new Error('Archive contains an invalid item timestamp.');
    if(!categories.includes(item.cat.trim())){
      if(item.cat.trim().length>100)throw new Error('Archive contains an invalid item hub.');
      categories.push(item.cat.trim())
    }
    if(item.type==='file'||item.type==='image'){
      if(typeof item.name!=='string'||!item.name||item.name.length>255||typeof item.mime!=='string'||typeof item.attachment!=='string'||!files.has(item.attachment))throw new Error('Archive attachment metadata is incomplete.');
    }else if(typeof item.text!=='string')throw new Error('Archive text item has no content.');
    if(item.thumbnail!==undefined&&(!files.has(item.thumbnail)||item.type!=='image'))throw new Error('Archive thumbnail is missing or invalid.')
  }
  return categories}
async function importHubArchive(file){
  if(!SET.connected){toast('Connect to Google Drive before importing');return}
  const button=$('#hub-import');button.disabled=true;let imported=0,totalItems=0;
  try{
    const files=await readHubZip(file),manifestData=files.get(HUB_ARCHIVE_MANIFEST);
    if(!manifestData)throw new Error('ZIP is missing its Sync Hub export manifest.');
    const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(manifestData)),categories=validateHubArchive(manifest,files);
    totalItems=manifest.items.length;
    if(!await ask({title:`Import ${manifest.items.length} Hub item${manifest.items.length===1?'':'s'}?`,msg:'This merges items into matching hubs and creates missing hubs. Existing items will not be overwritten. Attachments are included.',ok:'Import',input:false}))return;
    button.textContent='Importing…';
    const existing=new Set(S.cats);
    for(const cat of categories)if(!existing.has(cat)){await api('addcat',{name:cat});existing.add(cat)}
    for(let i=0;i<manifest.items.length;i++){
      const source=manifest.items[i],id=crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
      button.textContent=`Importing ${i+1}/${manifest.items.length}`;
      const item={...source,id,cat:source.cat.trim(),ts:source.ts};
      delete item.attachment;delete item.thumbnail;delete item.fid;delete item.tid;delete item.deletedAt;delete item.pending;
      if(item.type==='file'||item.type==='image'){
        const attachment=files.get(source.attachment),thumb=source.thumbnail?files.get(source.thumbnail):null;
        const meta={id,type:item.type,name:item.name,mime:item.mime,thumb:thumb?archiveBase64(thumb):'',cat:item.cat,comment:item.comment,lang:item.lang,pinned:item.pinned,ts:item.ts};
        if(attachment.length>BIG_UPLOAD){const fid=await UP.stream(new File([attachment],item.name||'file',{type:item.mime||''}),item.name||'file','');await api('upload',{...meta,fid})}
        else await api('upload',{...meta,b64:archiveBase64(attachment)})
      }else{
        if(item.type==='rich')item.html=cleanHtml(item.html||'');
        await addItem(item)
      }
      imported++
    }
    apply(await api('list'));toast(`Imported ${manifest.items.length} Hub item${manifest.items.length===1?'':'s'}`,true)
  }catch(e){
    let message=e.message;
    try{apply(await api('list'))}catch(refreshError){message+='; refresh failed: '+refreshError.message}
    toast(imported?`Import stopped after ${imported} of ${totalItems} items. Imported items remain in their hubs. ${message}`:'Import failed: '+message)
  }finally{button.disabled=false;button.textContent='Import ZIP'}}
