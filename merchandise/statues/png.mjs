import {invariant} from './policy.mjs';
const signature=[137,80,78,71,13,10,26,10];
export async function boundedBytes(request,max) {
 invariant(!request.headers.has('content-length') || Number(request.headers.get('content-length'))<=max,'FILE_TOO_LARGE',413);
 const reader=request.body?.getReader(); invariant(reader,'EMPTY_BODY');
 let total=0; const parts=[];
 try { for(;;) { const {done,value}=await reader.read();if(done)break;total+=value.length;invariant(total<=max,'FILE_TOO_LARGE',413);parts.push(value); } }
 catch(e){await reader.cancel();throw e;}
 const bytes=new Uint8Array(total);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return bytes;
}
function crc32(bytes) {let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
// Browser decodes/re-encodes JPG/PNG before upload. Remove ancillary metadata on the server too.
export function cleanPng(input,{minEdge=256,maxPixels=24000000}={}) {
 const b=new Uint8Array(input);invariant(signature.every((v,i)=>b[i]===v),'PNG_REQUIRED');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let offset=8,width,height,ended=false,hasData=false;const chunks=[b.slice(0,8)];
 while(offset+12<=b.length){
  const len=v.getUint32(offset);invariant(len<=b.length-offset-12,'INVALID_PNG');
  const type=String.fromCharCode(...b.slice(offset+4,offset+8));
  invariant(v.getUint32(offset+8+len)===crc32(b.subarray(offset+4,offset+8+len)),'INVALID_PNG_CRC');
  if(offset===8)invariant(type==='IHDR'&&len===13,'INVALID_PNG');
  if(type==='IHDR'){
   invariant(!width&&len===13,'INVALID_PNG');width=v.getUint32(offset+8);height=v.getUint32(offset+12);
   invariant(width>=minEdge&&height>=minEdge&&width*height<=maxPixels,'PHOTO_DIMENSIONS_INVALID');
   invariant(b[offset+18]===0&&b[offset+19]===0&&b[offset+20]===0,'UNSUPPORTED_PNG');
  }
  if(type==='IDAT')hasData=true;
  if(['IHDR','PLTE','tRNS','IDAT','IEND','sRGB','gAMA'].includes(type))chunks.push(b.slice(offset,offset+len+12));
  else invariant(!/^[A-Z]/.test(type),'UNSUPPORTED_PNG');
  offset+=len+12;
  if(type==='IEND'){invariant(len===0&&offset===b.length,'INVALID_PNG');ended=true;break;}
 }
 invariant(ended&&hasData,'INVALID_PNG');
 const out=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}
 return {bytes:out,width,height,mime:'image/png'};
}
export async function digest(value) {const bytes=typeof value==='string'?new TextEncoder().encode(value):value;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}

// Decode incrementally to reject forged PNGs and decompression bombs before storage.
// The renderer only accepts non-interlaced PNG, which browser canvas produces.
export async function validatePng(input,options={}) {
 const image=cleanPng(input,options),b=image.bytes;
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength),depth=b[24],color=b[25];
 const channels={0:1,2:3,3:1,4:2,6:4}[color];
 const depths=color===3?[1,2,4,8]:color===0?[1,2,4,8,16]:[8,16];
 invariant(channels&&depths.includes(depth),'UNSUPPORTED_PNG');
 const rowSize=1+Math.ceil(image.width*channels*depth/8),expected=rowSize*image.height;
 invariant(expected<=200000000,'PHOTO_DIMENSIONS_INVALID');
 const idat=[];let offset=8,palette=false,endedData=false;
 while(offset+12<=b.length){const size=view.getUint32(offset),type=String.fromCharCode(...b.subarray(offset+4,offset+8));
  if(type==='PLTE'){invariant(size>0&&size%3===0&&size<=768&&!idat.length,'INVALID_PNG');palette=true;}
  if(type==='IDAT'){invariant(!endedData,'INVALID_PNG');idat.push(b.subarray(offset+8,offset+8+size));}
  else if(idat.length)endedData=true;
  offset+=size+12;
 }
 invariant(color!==3||palette,'INVALID_PNG');
 const compressed=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'));
 const reader=compressed.getReader();let seen=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;invariant(seen+value.length<=expected,'INVALID_PNG_PIXELS');
  for(let i=(rowSize-seen%rowSize)%rowSize;i<value.length;i+=rowSize)invariant(value[i]<=4,'INVALID_PNG_PIXELS');
  seen+=value.length;
 }}catch(e){await reader.cancel().catch(()=>{});if(e.status)throw e;invariant(false,'INVALID_PNG_PIXELS');}
 invariant(seen===expected,'INVALID_PNG_PIXELS');return image;
}
