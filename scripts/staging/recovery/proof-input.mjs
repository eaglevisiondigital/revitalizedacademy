// Additional denial checks for the inert operation only. No request,
// settings, operation grant or external transport is created here.
export const maxWindowMs=10*60*1000;
const ambiguousRequest=['range','if-range','if-none-match','if-match','if-modified-since',
  'if-unmodified-since','trailer','x-http-method-override','x-method-override'];

// The proof route has no parameters. Read the original bytes with a hard
// cap, before a text decoder can strip a mark or replace malformed UTF-8.
export async function emptyProofRequest(request,checkBinding){
  const h=request.headers;
  if(ambiguousRequest.some(name=>h.has(name)) ||
      /[^\t\x20-\x7e]/.test(h.get('content-type')??'')) return false;
  const length=h.get('content-length'), transfer=h.get('transfer-encoding');
  if(h.has('content-range') || !/^identity$/i.test(h.get('content-encoding')??'identity') ||
      (transfer!==null && (length!==null || !/^chunked$/i.test(transfer))) ||
      (length!==null && (!/^[1-9][0-9]{0,3}$/.test(length) || Number(length)>2048))) return false;
  if(!request.body) return false;
  let size=0, stage=0;
  for await(const chunk of request.body){
    // Sample trusted state before the next pull can restore it. The
    // request contents never supply the reader or the stop setting.
    checkBinding?.();
    if(!(chunk instanceof Uint8Array)) return false;
    size+=chunk.byteLength;
    if(size>2048) return false;
    for(const byte of chunk){
      if(byte===32 || byte===9 || byte===10 || byte===13) continue;
      if(byte!=='{}'.charCodeAt(stage)) return false;
      stage++;
    }
  }
  return stage===2 && (length===null || size===Number(length));
}

// A zero Age does not exclude a cache hit. Only support explicit, single
// forward/miss outcomes. No cache header can establish freshness by itself.
function directReply(headers){
  if(headers.get('warning')!==null || headers.get('trailer')!==null) return false;
  const cf=headers.get('cf-cache-status'),cache=headers.get('x-cache'),status=headers.get('cache-status');
  return (cf===null || /^(?:dynamic|miss|bypass)$/i.test(cf)) &&
    (cache===null || /^(?:miss|bypass)$/i.test(cache)) &&
    (status===null || /^[a-z0-9._-]+;[ \t]*fwd=(?:uri-miss|miss|bypass)$/i.test(status));
}

export function matchesReaderResponse(result,expectedURL,bytes){
  if(result.url!==expectedURL || result.redirected!==false || result.status!==200) return false;
  if(!Number.isSafeInteger(bytes) || bytes<1 || bytes>32768) return false;
  const headers=result.headers;
  const type=headers.get('content-type');
  if(!directReply(headers) ||
     !/^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?$/i.test(type)) return false;
  const age=headers.get('age');
  if(age!==null && age!=='0') return false;
  // PostgREST may report a single row with an unspecified total. Never
  // accept a partial byte range, multiple ranges or a second decision.
  const range=headers.get('content-range'),unit=headers.get('range-unit');
  if((range!==null && range!=='0-0/*' && range!=='0-0/1') ||
      (unit!==null && unit!=='items')) return false;
  const size=headers.get('content-length');
  const transfer=headers.get('transfer-encoding');
  if(transfer!==null && (size!==null || !/^chunked$/i.test(transfer))) return false;
  const encoding=headers.get('content-encoding');
  if(encoding!==null && !/^(identity|gzip|br|deflate|zstd)$/i.test(encoding)) return false;
  if(size===null) return true;
  if(!/^[1-9][0-9]{0,4}$/.test(size) || Number(size)>32768) return false;
  // Fetch can return a decoded body with a compressed Content-Length.
  if(encoding!==null && !/^identity$/i.test(encoding)) return true;
  return Number(size)===bytes;
}

// JSON.parse keeps only the last value of repeated members. After syntax
// validation, every colon outside a string must correspond to one retained
// object member. Count across nested objects too, including escaped keys.
export function uniqueProofObject(source,onStop){
  if(typeof source!=='string' || source.length>32768) throw new Error('Invalid proof record');
  // A single leading mark invalidates evidence. Preserve the ability to
  // recognize a unique stop, just as for a malformed numeric revision.
  const marked=source.startsWith('\ufeff');
  const record=JSON.parse(marked?source.slice(1):source);
  if(!record || typeof record!=='object' || Array.isArray(record)) throw new Error('Invalid proof record');
  // Never recurse on an unvalidated reader envelope. A reviver can exhaust
  // the call stack before visiting a stop even within the 32 KiB limit.
  let members=0,tooDeep=false;
  const stack=[[record,1]];
  while(stack.length){
    const [value,depth]=stack.pop();
    if(depth>8) tooDeep=true; // The deepest valid record is a response read.
    if(!Array.isArray(value)) members+=Object.keys(value).length;
    for(const item of Object.values(value))
      if(item && typeof item==='object') stack.push([item,depth+1]);
  }
  let quoted=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted && c==='\\') i++;
    else if(c==='"') quoted=!quoted;
    else if(!quoted && c===':') members--;
  }
  if(members!==0) throw new Error('Ambiguous proof record');
  // Only a unique, explicit top-level stop can signal a denial. The callback
  // receives just the correlation fields, never the unchecked receipt.
  if(onStop && Object.hasOwn(record,'stopped') && record.stopped===true &&
      Object.hasOwn(record,'op') && Object.hasOwn(record,'nonce'))
    onStop(record.op,record.nonce);
  if(marked || tooDeep) throw new Error('Invalid proof record');
  // Only bounded, unambiguous records reach numeric token validation.
  JSON.parse(source,(_key,value,context)=>{
    if(typeof value==='number' && (!Number.isSafeInteger(value) || value<=0 ||
        context?.source!==String(value))) throw new Error('Invalid proof number');
    return value;
  });
  return record;
}

// Each revision must fit the single disposable exercise, even if two
// individually valid policy windows would otherwise extend its duration.
export function proofWindow(){
  let earliest=Infinity,latest=-Infinity;
  return (start,end)=>{
    const a=Date.parse(start),b=Date.parse(end);
    if(typeof start!=='string' || typeof end!=='string' ||
       start.length!==24 || end.length!==24 || !(a<b) ||
       new Date(a).toISOString()!==start || new Date(b).toISOString()!==end) return false;
    const low=Math.min(earliest,a),high=Math.max(latest,b);
    if(high-low>maxWindowMs) return false;
    earliest=low;
    latest=high;
    return true;
  };
}
