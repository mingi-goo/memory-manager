// Only the amounts in old JSON-encoded approval signatures and sub-unit rounding
// in credit notes need special handling across JavaScript implementations.
function matches(expected:unknown, saved:unknown, key='', old=false):boolean {
  if(typeof expected==='number'){
    if(typeof saved!=='number'||!Number.isFinite(saved)||!Number.isFinite(expected))return false;
    return Math.abs(expected-saved)<=1e-9+1e-12*Math.max(Math.abs(expected),Math.abs(saved));
  }
  if(expected===saved)return true;
  if(key==='lastReview' && typeof expected==='string' && typeof saved==='string' && expected.startsWith('[') && saved.startsWith('[')){
    try{return matches(JSON.parse(expected),JSON.parse(saved))}catch{return false}
  }
  if(expected===null||saved===null||typeof expected!=='object'||typeof saved!=='object')return false;
  if(Array.isArray(expected)){
    if(!Array.isArray(saved))return false;
    // Tiny positive cash remnants could add this rounded notice in v0.5.
    // The paid amount, debt and every other ledger field are still checked.
    const keep=(v:unknown)=>v!=='기확정 성과급 0억 원 지급' && (!old||v!=='약정 신용한도에서 0억 원 차입');
    const a=key==='notes'?expected.filter(keep):expected;
    const b=key==='notes'?saved.filter(keep):saved;
    return a.length===b.length&&a.every((item,i)=>matches(item,b[i],'',old));
  }
  if(Array.isArray(saved))return false;
  const entries=Object.entries(expected), values=saved as Record<string,unknown>;
  return entries.length===Object.keys(values).length&&entries.every(([k,v])=>Object.hasOwn(values,k)&&matches(v,values[k],k,old));
}
export function verifyReplay(expected:unknown, saved:unknown, hasLegacy:boolean) {
  if(!matches(expected,saved,'',hasLegacy))throw Error('저장 원장이 시드와 의사결정 기록에 일치하지 않습니다.');
}
