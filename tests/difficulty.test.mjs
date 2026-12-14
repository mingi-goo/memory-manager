import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts';
import { DEFAULT_DIFFICULTY, DIFFICULTIES, isDifficulty } from '../src/engine/difficulty.ts';
import { productQualification, MARKET_RULES } from '../src/engine/market.ts';
import { certifiedLevel, packagingYield, researchTerms, runOps } from '../src/engine/operations.ts';
import { workforceFactors } from '../src/engine/organization.ts';
import { baseDecision } from '../src/engine/types.ts';

const company=(s,id)=>s.companies.find(c=>c.id===id);
const tracks={kynix:'stack',nanocron:'yield',hioxia:'nand'};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('기본 난이도는 보통이며 등록된 네 단계만 허용한다',()=>{
  assert.equal(DEFAULT_DIFFICULTY,'normal');
  assert.deepEqual(createGame(42),createGame(42,32,'normal'));
  assert.deepEqual(Object.keys(DIFFICULTIES),['easy','normal','hard','hell']);
  for(const key of Object.keys(DIFFICULTIES))assert.equal(isDifficulty(key),true);
  for(const value of [null,1,{},['normal'],'HARD','constructor','__proto__']) {
    assert.equal(isDifficulty(value),false);
    assert.throws(()=>createGame(42,60,value),/난이도/);
  }
});

test('개시 혜택은 기존 경쟁 3사에만 적용하고 시장과 전임자가 투입한 생산 물량은 유지한다',()=>{
  const base=createGame(42,60,'easy');
  for(const [key,bonus] of Object.entries({easy:0,normal:0,hard:.2,hell:.4})) {
    const s=createGame(42,60,key);
    assert.equal(s.difficulty,key);
    assert.deepEqual(s.world,base.world);
    for(const id of ['sasung','hmtc','gxmt'])assert.deepEqual(company(s,id),company(base,id));
    for(const [id,track] of Object.entries(tracks)) {
      const c=company(s,id), original=company(base,id);
      assert.equal(c.cash,original.cash+original.cash*bonus);
      assert.equal(c.debt,original.debt);
      assert.deepEqual(c.ops.tech,{yield:0,stack:0,nand:0,[track]:key==='easy'?0:1});
      assert.equal(certifiedLevel(c.ops,track),c.ops.tech[track]);
      assert.deepEqual(c.ops.opening.completed,original.ops.opening.completed);
      assert.deepEqual(c.ops.wip.filter(lot=>lot.start<0),original.ops.wip.filter(lot=>lot.start<0));
      assert.equal(c.researchBoost,({hard:.05,hell:.15})[key]);
    }
  }
});

test('보통부터 Kynix가 첫 분기 최신 HBM 인증을 보유하고 Sasung은 호환 시장에 판매한다',()=>{
  const easy=createGame(42,32,'easy'),normal=createGame(42);
  const hbm=(s,id)=>productQualification(s.companies,company(s,id),'HBM');
  assert.equal(hbm(easy,'sasung').eligibleDemand,1);
  assert.equal(hbm(normal,'kynix').generation,2);
  assert.equal(hbm(normal,'kynix').eligibleDemand,1);
  assert.equal(hbm(normal,'sasung').eligibleDemand,MARKET_RULES.hbmExposure[0]);
  assert.ok(packagingYield(company(normal,'kynix').ops)>packagingYield(company(easy,'kynix').ops));
  const [compatible,latest]=advance(normal,defaultDecision(normal),0).history[0].market.salesByTier.HBM;
  assert.ok(compatible.sasung>0);
  assert.equal(latest.sasung,0);
  assert.ok(latest.kynix>0);
});

test('어려움 +5%와 지옥 +15%는 경쟁 3사 연구에만 적용하고 진척 상한과 비용을 지킨다',()=>{
  const normal=createGame(42,60,'normal'),hell=createGame(42,60,'hell');
  const start=(c,researches)=>runOps(c,0,{...baseDecision(c),researches},{seed:42,...workforceFactors(c)});
  const pair=['yield','nand'];
  const a=start(company(normal,'kynix'),pair);
  for(const [level,rate] of [['hard',1.05],['hell',1.15]]){
    const s=createGame(42,60,level);
    for(const id of Object.keys(tracks)) {
      const standard=workforceFactors(company(normal,id));
      assert.deepEqual(workforceFactors(company(s,id)),{...standard,researchFactor:Math.min(1.15,standard.researchFactor*rate)});
    }
    const b=start(company(s,'kynix'),pair);
    for(const [i,r] of a.researchSpending.entries())close(b.researchSpending[i].progress,r.progress*rate);
    close(b.researchCash,a.researchCash*rate);
  }
  const single=company(hell,'nanocron');
  const spec=researchTerms(single.ops,'stack');
  const capped=start(single,['stack']);
  close(capped.researchSpending[0].progress,100/spec.minQuarters);
  close(capped.researchCash,spec.cost/spec.minQuarters);
  const skilled=company(hell,'hioxia');
  skilled.org.workforce.skilled=skilled.org.workforce.headcount;
  assert.equal(workforceFactors(skilled).researchFactor,1.15);
});

test('개시 현금은 최초 한 번만 반영하고 분기 진행과 저장 복원으로 중복되지 않는다',()=>{
  for(const key of Object.keys(DIFFICULTIES)) {
    const s=createGame(42,32,key);
    const next=advance(s,defaultDecision(s),0);
    const loaded=restore(serialize(next));
    assert.deepEqual(loaded,next);
    const later=advance(loaded,defaultDecision(loaded),1);
    for(const id of Object.keys(tracks)) {
      const [first,second]=later.history.map(row=>row.accounts[id]);
      close(first.openingCash,company(s,id).cash);
      close(second.openingCash,first.cash);
    }
  }
});
