import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export async function stageAndroid(root) {
  const meta=JSON.parse(await readFile(join(root,'worker/tongxing.json'),'utf8'));
  const legacy=JSON.parse(await readFile(join(root,'worker/upgrade-21.json'),'utf8'));
  const bridge=JSON.parse(await readFile(join(root,'worker/upgrade-22.json'),'utf8'));
  if(meta.code<bridge.code || (meta.code===bridge.code && meta.sha256!==bridge.sha256))
    throw Error('Do not replace the legacy upgrade APK');
  await stagePackage(root,meta);
  await stagePackage(root,legacy);
  if(meta.code!==bridge.code)await stagePackage(root,bridge);
  const {version,bytes,sha256}=meta;
  const html=await readFile(join(root,'download.html'),'utf8');
  await writeFile(join(root,'dist','download.html'),html.replaceAll('{{VERSION}}',version)
    .replaceAll('{{MB}}',(bytes/1e6).toFixed(1)).replaceAll('{{SHA256}}',sha256));
}
async function stagePackage(root,{code,version,bytes,sha256}) {
  if (!Number.isSafeInteger(code)||code<1||!/^\d+\.\d+\.\d+$/.test(version)||!/^[0-9a-f]{64}$/.test(sha256)
      ||!Number.isSafeInteger(bytes)||bytes<1||bytes>200*1024*1024) throw Error('Invalid APK metadata');
  const cache=join(root,'.wrangler','tongxing',sha256+'.apk');
  let apk;
  try { apk=await readFile(cache); }
  catch(e) {
    if (e.code!=='ENOENT') throw e;
    const r=await fetch('https://github.com/decade719/aishenwei/releases/download/tongxing-'+code+'/tongxing-'+code+'.apk',
        {signal:AbortSignal.timeout(120000)});
    if(!r.ok)throw Error('Cannot retrieve approved APK: '+r.status);
    apk=Buffer.from(await r.arrayBuffer());
  }
  if (apk.length!==bytes || createHash('sha256').update(apk).digest('hex')!==sha256)
    throw Error('APK hash/length mismatch. Refusing to publish.');
  const out=join(root,'dist'), dir=join(out,'_android');
  await mkdir(dir,{recursive:true});
  const limit=20*1024*1024;
  for(let offset=0,i=0;offset<bytes;offset+=limit,i++){
    await writeFile(join(dir,sha256+'-'+i+'.bin'),apk.subarray(offset,offset+limit));
  }
}
