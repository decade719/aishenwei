import legacy from './upgrade-21.json' with {type: 'json'};
import bridge from './upgrade-22.json' with {type:'json'};
import release from './tongxing.json' with {type: 'json'};

const piece=20*1024*1024;
export async function download(request,env) {
  const url=new URL(request.url), path=url.pathname;
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  // Pre-0.16.1 clients only know the cloud upgrade record. Keep this APK available.
  const selected=[legacy,bridge].find(r=>path==='/api/tongxing/tongxing-'+r.code+'.apk')??release;
  const name='tongxing-'+selected.code+'.apk';
  if(path==='/api/tongxing/latest.json'){
    const body={...release,url:'https://aishenwei.com/api/tongxing/'+name};
    return new Response(request.method==='HEAD'?null:JSON.stringify(body),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  }
  if(!['/api/tongxing/latest.apk','/api/tongxing/'+name].includes(path))return new Response(null,{status:404});
  const size=selected.bytes;
  let start=0,end=size-1;
  const range=request.headers.get('Range');
  if (range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(m){
      start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
      end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
    }
    if(!m||start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  }
  const headers={'Content-Type':'application/vnd.android.package-archive','Content-Length':String(end-start+1),
    'Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store, no-transform',
    'Accept-Ranges':'bytes','ETag':'"'+selected.sha256+'"','X-Content-Type-Options':'nosniff'};
  if(range) headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  const init={headers,status:range?206:200};
  if(request.method==='HEAD')return new Response(null,init);
  let idx=Math.floor(start/piece);
  const last=Math.floor(end/piece);
  const stream=new ReadableStream({
    async pull(controller){
      const base=idx*piece;
      const asset=new URL('/_android/'+selected.sha256+'-'+idx+'.bin',url);
      const res=await env.ASSETS.fetch(new Request(asset));
      if(res.status!==200)throw Error('Missing part');
      const chunk=new Uint8Array(await res.arrayBuffer());
      if(chunk.length!==Math.min(size-base,piece))throw Error('Truncated part');
      controller.enqueue(chunk.subarray(Math.max(0,start-base),end-base+1));
      if(++idx>last)controller.close();
    }
  },{highWaterMark:0});
  return new Response(stream,init);
}
