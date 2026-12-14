import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, defaultDecision, advance } from '../src/engine/index.ts'
import { openOrg, closeOrg, payroll, peerOffers, workforceFactors, initializePeople, debtInterest, laborSlowdown } from '../src/engine/organization.ts'
import { openOps } from '../src/engine/operations.ts'
import { LABOR } from '../src/engine/org-config.ts'
import { near } from './checks.mjs'

function subject() {
  const s = createGame(721)
  return {c: s.companies[0], d: defaultDecision(s)}
}
function close(c, d, q, operatingCash, peerOffer = 100) {
  openOrg(c,q,721)
  return closeOrg(c,d,q,operatingCash,{operatingCash,peerOffer,seed:721})
}

test('미세한 부채·현금 오차로 차입이나 신용 경색을 만들지 않고 소액 성과급은 0원으로 표시하지 않는다', () => {
  const {c,d}=subject()
  c.cash=-2e-13
  c.debt=3e-14
  assert.equal(debtInterest(c),0)
  const result=close(c,d,0,-20)
  assert.equal(c.debt,0)
  assert.equal(c.cash,0)
  assert.equal(result.borrowed,0)
  assert.equal(result.liquidity.stressQuarters,0)
  c.cash=1000
  for(let q=1;q<=3;q++)close(c,d,q,10)
  c.cash=0.04
  const paid=close(c,d,4,100)
  near(paid.bonusPaid,0.04)
  assert(paid.notes.some(note=>note.includes('0.1억 원 미만 지급')))
})

test('누적 협상 결렬은 인력 충족률 외에도 가동을 제약하고 합의하면 회복한다', () => {
  const {c,d}=subject()
  const freeze={...d,wageRaise:0,bonusRate:0}
  for(let q=0;q<7;q++){
    close(c,freeze,q,100)
    assert.equal(laborSlowdown(c.org),0)
  }
  const disrupted=close(c,freeze,7,100)
  const w=c.org.workforce
  assert(disrupted.people.slowdown>0)
  assert(disrupted.people.capacityFactor<w.headcount/w.target)
  assert(disrupted.notes.some(note=>note.includes('생산능력')))
  const tense=structuredClone(c)
  tense.org.laborTension=0
  assert(workforceFactors(tense).researchFactor>workforceFactors(c).researchFactor)
  assert(workforceFactors(tense).yieldFactor>workforceFactors(c).yieldFactor)
  for(let q=8;q<=11;q++)close(c,{...d,wageRaise:4},q,100)
  assert.equal(c.org.conflict,false)
  assert.equal(laborSlowdown(c.org),0)
})

test('동종사 보상 우위가 지속되면 숙련 인력 유출과 갈등이 누적된다', () => {
  const {c,d}=subject()
  const competitive=structuredClone(c)
  for(let q=0;q<4;q++){
    const a=close(c,d,q,100,145)
    const b=close(competitive,d,q,100,100)
    assert(a.people.skilledExits>b.people.skilledExits)
  }
  assert(c.org.laborTension>competitive.org.laborTension)
  assert(c.org.workforce.skilled<competitive.org.workforce.skilled)
})

test('채용·퇴사·숙련 장부는 실제 인원이며 임금 경쟁력에 따라 후속 가동·수율·연구가 변한다', () => {
  const {c,d} = subject()
  const low = structuredClone(c), high = structuredClone(c)
  low.org.wageIndex = 75
  high.org.wageIndex = 125
  const skillBefore = low.org.workforce.skilled
  const a = close(low,d,0,200).people, b = close(high,d,0,200).people
  for (const x of [a,b]) {
    assert.equal(x.opening+x.hires-x.exits,x.closing)
    assert.equal(skillBefore+x.skilledHires-x.skilledExits+x.trained,x.skilled)
    for (const count of [x.hires,x.exits,x.closing,x.skilled,x.trained]) assert.ok(Number.isSafeInteger(count) && count>=0)
  }
  assert.ok(a.exits > b.exits)
  assert.ok(a.closing < b.closing)
  assert.ok(a.capacityFactor < b.capacityFactor)
  assert.ok(a.yieldFactor < b.yieldFactor)
  assert.ok(a.researchFactor < b.researchFactor)
  near(payroll(low), low.org.basePayroll*0.75*a.closing/low.org.workforce.baseline)
  high.id='kynix'
  assert.deepEqual(peerOffers([low,high]), peerOffers([high,low]))
  near(peerOffers([low,high])[low.id],125)
  near(peerOffers([low,high])[high.id],75)
})

test('보상은 다음 분기 채용시장에 반영되고 체불액보다 실지급액의 유인 효과가 크다', () => {
  const {c,d} = subject()
  c.cash=10000
  c.debt=0
  const hi = structuredClone(c), lo = structuredClone(c)
  const rich = {...d,wageRaise:4,bonusRate:15}, poor = {...d,wageRaise:4,bonusRate:0}
  for (let q=0;q<4;q++) {
    const a = close(hi,rich,q,250), b=close(lo,poor,q,250)
    near(a.people.offer,b.people.offer)
  }
  const unpaid = structuredClone(hi)
  unpaid.cash=0
  const paid = close(hi,rich,4,250), owed=close(unpaid,rich,4,250), none=close(lo,poor,4,250)
  near(paid.people.offer,owed.people.offer)
  assert.ok(paid.people.offer>none.people.offer)
  assert.ok(paid.bonusPaid>0)
  assert.equal(owed.bonusPaid,0)
  unpaid.cash=10000
  assert.ok(close(hi,rich,5,250).people.offer > close(unpaid,rich,5,250).people.offer)
})

test('일회성 현금 소진은 차입으로 넘기며 회복하면 금융 경고가 해제된다', () => {
  const {c,d}=subject()
  c.debt=120; c.cash=-20
  const transient=close(c,d,0,-100)
  near(c.cash,0)
  assert.equal(transient.insolvent,false)
  assert.equal(transient.liquidity.stressQuarters,1)
  assert.equal(transient.liquidity.cashRunway,0)
  assert.ok(transient.liquidity.creditRunway>0)
  c.cash=1000
  const recovered=close(c,d,1,180)
  assert.equal(recovered.liquidity.stressQuarters,0)
  assert.equal(recovered.liquidity.defaultQ,null)
  assert.equal(recovered.liquidity.cashRunway,null)
  assert.equal(transient.liquidity.stressQuarters,1)
})

test('연속 서비스 적자와 현금 소진 뒤 실제 미지급 필수비용이 생기면 추가 차입이 끊긴다', () => {
  const {c,d}=subject()
  c.debt=80
  for(let q=0;q<LABOR.stressLimit;q++){
    c.cash=-20
    const oldDebt=c.debt, oldCash=c.cash
    const out=close(c,d,q,-32)
    near(c.cash,oldCash-out.interest+out.borrowed-out.repaid-out.bonusPaid)
    near(c.debt,oldDebt+out.borrowed-out.repaid)
    if(q<LABOR.stressLimit-1) {
      assert.ok(!out.insolvent && out.borrowed>0)
      assert.equal(c.cash,0)
    } else {
      assert.ok(out.insolvent && out.borrowed===0 && c.debt<c.org.creditLimit)
      assert.equal(out.liquidity.defaultQ,q)
      assert.match(out.insolvencyReason,/추가 차입 중단/)
      assert.equal(out.people.closing,0)
      assert.ok(out.people.closureExits>0)
    }
  }
  assert.throws(()=>close(c,d,LABOR.stressLimit,-20),/종료/)
})

test('지급불능 경쟁사는 이후 파일럿 개시·지원·고용·판매를 재개하지 않는다', () => {
  let s=createGame(31)
  const target=s.companies.find(c=>c.id==='hmtc')
  target.active=true
  openOrg(target,0,31)
  openOps(target,0)
  target.cash=-10000
  target.debt=target.org.creditLimit
  for(let q=0;q<11;q++) {
    s=advance(s,defaultDecision(s),q)
    const c=s.companies.find(c=>c.id==='hmtc')
    assert.equal(c.active,false)
    assert.equal(c.org.liquidity.defaultQ,0)
    assert.equal(c.org.workforce.headcount,0)
    if(q>0) {
      assert.equal(s.history.at(-1).accounts.hmtc,undefined)
      assert.deepEqual(s.history.at(-1).market.sales.hmtc,{DRAM:0,HBM:0,NAND:0})
    }
  }
})

test('구형 인력 유지율로 새 장부를 초기화하고 과거 인원 이동을 만들어내지 않는다', () => {
  const {c}=subject()
  delete c.org.workforce
  delete c.org.liquidity
  c.org.retention=.8
  initializePeople(c,[])
  assert.equal(c.org.workforce.headcount,Math.round(c.org.workforce.baseline*.8))
  assert.equal(c.org.workforce.migrated,true)
  assert.equal(c.org.workforce.lastFlow,null)
  const snapshot=structuredClone(c)
  initializePeople(c,[])
  assert.deepEqual(c,snapshot)
  assert.ok(workforceFactors(c).researchFactor<1)
})
