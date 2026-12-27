// Additional denial checks for the inert operation only. No request,
// settings, operation grant or external transport is created here.
export const maxWindowMs=10*60*1000;

export function matchesReaderResponse(result,expectedURL,bytes){
  if(result.url!==expectedURL || result.redirected!==false || result.status!==200) return false;
  if(!Number.isSafeInteger(bytes) || bytes<1 || bytes>32768) return false;
  const headers=result.headers;
  const type=headers.get('content-type');
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(type)) return false;
  const age=headers.get('age');
  if(age!==null && age!=='0') return false;
  const size=headers.get('content-length');
  if(size===null) return true;
  if(!/^[1-9][0-9]{0,4}$/.test(size) || Number(size)>32768) return false;
  // Fetch can return a decoded body with a compressed Content-Length.
  const encoding=headers.get('content-encoding');
  if(encoding!==null && encoding!=='identity') return /^(gzip|br|deflate|zstd)$/i.test(encoding);
  return Number(size)===bytes;
}

// JSON.parse keeps only the last value of repeated members. After syntax
// validation, every colon outside a string must correspond to one retained
// object member. Count across nested objects too, including escaped keys.
export function uniqueProofObject(source){
  if(typeof source!=='string' || source.length>32768) throw new Error('Invalid proof record');
  let members=0;
  const record=JSON.parse(source,(_key,value)=>{
    if(value && typeof value==='object' && !Array.isArray(value)) members+=Object.keys(value).length;
    return value;
  });
  if(!record || typeof record!=='object' || Array.isArray(record)) throw new Error('Invalid proof record');
  let quoted=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted && c==='\\') i++;
    else if(c==='"') quoted=!quoted;
    else if(!quoted && c===':') members--;
  }
  if(members!==0) throw new Error('Ambiguous proof record');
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
