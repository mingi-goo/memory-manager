// Only the amounts in old JSON-encoded approval signatures and sub-unit rounding
// in credit notes need special handling across JavaScript implementations.
function matches(expected:unknown, saved:unknown, key='', old=false):boolean {
  if(typeof expected==='number'){
    if(typeof saved!=='number'||!Number.isFinite(saved)||!Number.isFinite(expected))return false;
    // Dividing by near-zero interest magnifies engine rounding. Only this
    // derived ratio gets extra tolerance. Both underlying cash amounts still
    // pass through the ordinary ledger checks.
    const relative=key==='interestCoverage'?1e-9:1e-12;
    return Math.abs(expected-saved)<=1e-9+relative*Math.max(Math.abs(expected),Math.abs(saved));
  }
  if(expected===saved)return true;
  if(key==='lastReview' && typeof expected==='string' && typeof saved==='string' && expected.startsWith('[') && saved.startsWith('[')){
    try{return matches(JSON.parse(expected),JSON.parse(saved))}catch{return false}
  }
  if(expected===null||saved===null||typeof expected!=='object'||typeof saved!=='object')return false;
  if(Array.isArray(expected)){
    if(!Array.isArray(saved))return false;
    const keep=(v:unknown)=>v!=='약정 신용한도에서 0억 원 차입';
    const a=old&&key==='notes'?expected.filter(keep):expected;
    const b=old&&key==='notes'?saved.filter(keep):saved;
    return a.length===b.length&&a.every((item,i)=>matches(item,b[i],'',old));
  }
  if(Array.isArray(saved))return false;
  const entries=Object.entries(expected), values=saved as Record<string,unknown>;
  return entries.length===Object.keys(values).length&&entries.every(([k,v])=>Object.hasOwn(values,k)&&matches(v,values[k],k,old));
}
export function verifyReplay(expected:unknown, saved:unknown, hasLegacy:boolean) {
  if(!matches(expected,saved,'',hasLegacy))throw Error('저장 원장이 시드와 의사결정 기록에 일치하지 않습니다.');
}
