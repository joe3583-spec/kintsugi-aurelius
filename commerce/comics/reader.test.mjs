import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from './worker.mjs';
import {COMICS} from './pages.mjs';
import {readFile} from 'node:fs/promises';
const sourceRoot=process.env.COMIC_TEST_SOURCE_ROOT;
const env={FILES:{async get(key,options){const book=Object.values(COMICS).find(b=>b.key===key);assert.ok(book,'Only approved free episodes are read');const bytes=await readFile(`${sourceRoot}/${book.file}`);const part=options?.range?bytes.subarray(options.range.offset,options.range.offset+options.range.length):bytes;return {arrayBuffer:async()=>part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength),body:part,size:bytes.length,httpEtag:'"fixture"'};}}};
test('Every reader image matches the original approved EPUB image', {skip:!sourceRoot},async()=>{
 for(const [episode,book] of Object.entries(COMICS)){
  const response=await worker.fetch(new Request(`https://comic.test/read/${episode}/manifest.json`),env);assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-origin'),'https://kintsugiaurelius.com');const manifest=await response.json();assert.equal(manifest.pages.length,episode==='1'?38:31);assert.ok(!JSON.stringify(manifest).includes('offset'));
  for(let i=0;i<book.pages.length;i++){
   const page=book.pages[i];if(page.copyright)continue;
   const result=await worker.fetch(new Request(`https://comic.test/read/${episode}/page/${i}.jpg`),env);assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/jpeg');const bytes=new Uint8Array(await result.arrayBuffer());assert.equal(bytes.length,page.size);assert.equal(createHash('sha256').update(bytes).digest('hex'),page.sha256);
  }
 }
});
test('Reader cannot expose a paid episode, other book, arbitrary key or write operation',async()=>{
 for(const path of ['/read/3/manifest.json','/read/1/page/900.jpg','/read/1/page/-1.jpg','/read/1/page/1.jpg','/when-i-was-light/final/downloads/When_I_Was_Light.epub','/read/1/page/../../secret'])assert.equal((await worker.fetch(new Request('https://comic.test'+path),env)).status,404,path);
 assert.equal((await worker.fetch(new Request('https://comic.test/read/1/manifest.json',{method:'POST'}),env)).status,404);
});
