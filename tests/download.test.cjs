const test=require('node:test');
const assert=require('node:assert/strict');
const meta=require('../worker/tongxing.json');
const chunk=20*1024*1024;
const {readFileSync}=require('node:fs');
const serve=async (file,init,env={})=>{
 const {download}=await import('../worker/tongxing.mjs');
 return download(new Request('https://aishenwei.com/api/tongxing/'+file,init),env);
};
test('download and app use the same release',async()=>{
 const detail=await (await serve('latest.json')).json();
 assert.equal(detail.code,meta.code);
 assert.equal(detail.sha256,meta.sha256);
 const response=await serve('latest.apk',{method:'HEAD'});
 assert.equal(response.headers.get('Content-Length'),String(meta.bytes));
 assert.equal(response.headers.get('Content-Type'),'application/vnd.android.package-archive');
 assert.equal((await serve('tongxing-0.apk')).status,404);
 assert.equal((await serve('latest.apk',{method:'POST'})).status,405);
 assert.equal((await serve('latest.apk',{headers:{Range:'bytes='+meta.bytes+'-'}})).status,416);
 assert.match(readFileSync('index.html','utf8'),/href="download.html"/);
});
test('resuming an APK download across a chunk boundary',async()=>{
 const parts=[];
 const env={ASSETS:{fetch:async req=>{
   const i=Number(req.url.match(/-(\d+)\.bin$/)[1]);
   parts.push(i);return new Response(new Uint8Array(Math.min(meta.bytes-i*chunk,chunk)).fill(i+1));
 }}};
 const pos=Math.min(chunk,meta.bytes-2);
 const res=await serve('tongxing-'+meta.code+'.apk',{headers:{Range:'bytes='+(pos-1)+'-'+(pos+1)}},env);
 assert.equal(res.status,206);
 assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],[pos-1,pos,pos+1].map(n=>1+Math.floor(n/chunk)));
 assert.deepEqual(parts,Array.from(new Set([Math.floor((pos-1)/chunk),Math.floor((pos+1)/chunk)])));
});

test('old apps can still upgrade to the first version supporting website updates',async()=>{
 const res=await serve('tongxing-21.apk',{method:'HEAD'});
 assert.equal(res.status,200);
 assert.equal(res.headers.get('content-length'),'56636550');
 assert.equal(res.headers.get('etag'),'"9005e3f44c2cec0974a1216312ed066d25692510cf445853e915811114fc52ac"');
});

test('legacy upgrade feed can install the first managed image analysis app',async()=>{
 const res=await serve('tongxing-22.apk',{method:'HEAD'});
 assert.equal(res.status,200);
 assert.equal(res.headers.get('content-length'),'56652938');
 assert.equal(res.headers.get('etag'),'"4ed540cc4a86cebc94dafa0a3ddd2a98b8b89f955ace8ae39dddc9860a1ae932"');
});
