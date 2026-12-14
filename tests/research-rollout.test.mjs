import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, advance, defaultDecision, restore, serialize } from '../src/engine/index.ts';
import * as previous from '../src/legacy-v070/index.ts';
import { certifiedLevel, openOps, packagingYield, planProduction, rampLoss, researchTerms, runOps } from '../src/engine/operations.ts';
import { MAX_TECH, RESEARCH_SPECS } from '../src/engine/ops-config.ts';
import { productQualification } from '../src/engine/market.ts';
import { investmentDialog, renderPage } from '../src/ui/pages.ts';
import { near } from './checks.mjs';
import { executiveBriefing } from '../src/ui/executive-briefing.ts';

const kindList=['yield','stack','nand'];

test('생산비 정산 후 남는 소수점 오차로 시제품 검증을 소진하지 않는다',()=>{
  const s=createGame(41);
  const c=s.companies[0], d=defaultDecision(s);
  c.ops.projects=[];
  c.ops.research={kind:'yield',started:-3,progress:60,target:100,total:280,paid:168,minQuarters:4,reviewed:false};
  const plan=planProduction(c,d.policy);
  const cashAvailable=plan.fixedCash+plan.variableCash+1e-11;
  const legacy=structuredClone(c);
  runOps(legacy,0,d,{cashAvailable,legacyResearch:true});
  assert.equal(legacy.ops.research.reviewed,true);
  const result=runOps(c,0,d,{cashAvailable});
  assert.equal(c.ops.research.reviewed,false);
  assert.equal(result.researchCash,0);
});

test('단계별 연구비·재검증 위험과 첫 지급 조건은 공급사마다 같은 기준을 쓴다',()=>{
  const [own,rival]=createGame(42).companies;
  for(const kind of kindList){
    let previous;
    for(let level=0;level<MAX_TECH;level++){
      own.ops.tech[kind]=rival.ops.tech[kind]=level;
      const terms=researchTerms(own.ops,kind);
      assert.deepEqual(terms,researchTerms(rival.ops,kind));
      if(previous){
        assert.ok(terms.cost>previous.cost);
        assert.ok(terms.minQuarters>=previous.minQuarters);
        assert.ok(terms.delayRisk>previous.delayRisk && terms.delayRisk<1);
      } else assert.equal(terms.cost,RESEARCH_SPECS[kind].cost);
      previous=terms;
    }
  }
  const s=createGame(42),o=s.companies[0].ops;
  o.tech.yield=2;
  const terms=researchTerms(o,'yield'), d=defaultDecision(s);
  d.research='yield';
  const panel=investmentDialog(s,d).body;
  assert.ok(panel.includes(`총 ${terms.cost}억 원`));
  for(const label of ['착수 필요액','1분기 지연 확률','고객 인증','초기 수율'])assert.ok(panel.includes(label));
  const started=runOps(s.companies[0],0,d,{cashAvailable:5000,seed:42});
  assert.equal(o.research.total,terms.cost);
  near(started.researchCash,o.research.paid);
});

test('시제품 재검증은 시드로 재현되며 해당 분기에 이중 지출이나 진척이 없다',()=>{
  function run(seed){
    let s=createGame(seed), count=0, spent=0;
    for(let q=0;q<10 && !s.companies[0].ops.tech.yield;q++){
      const d=defaultDecision(s), previous=s.companies[0].ops.research;
      if(!q)d.research='yield';
      const next=advance(s,d,q);
      const work=next.history.at(-1).accounts.sasung.ops.researchSpending[0];
      spent+=work.cash;
      if(work.delayed){
        count++;
        assert.equal(work.cash,0);
        const remarks=executiveBriefing(next,q).voices[4];
        assert.match(remarks.headline,/시제품을 다시 검증/);
        assert.match(remarks.speech,/연구비 집행을 다음 분기로/);
        near(work.progress,previous.progress);
        assert.match(renderPage('investment',next,defaultDecision(next)),/시제품 재검증으로 1분기 지연/);
        assert.deepEqual(advance(restore(serialize(s)),d,q),next);
      }
      s=next;
    }
    near(spent,RESEARCH_SPECS.yield.cost);
    assert.equal(s.companies[0].ops.tech.yield,1);
    assert.deepEqual(restore(serialize(s)),s);
    return count;
  }
  assert.equal(run(1),1);
  assert.equal(run(3),0);
});

test('신세대 전공정은 신규 투입에서만 첫 두 분기 수율이 떨어지고 이후 정상화된다',()=>{
  const s=createGame(42), c=s.companies[0], d=defaultDecision(s);
  const expectedLoss=researchTerms(c.ops,'yield').initialLoss;
  c.ops.research={kind:'yield',started:-4,progress:99,target:100,total:280,paid:277.2,minQuarters:4,reviewed:true};
  runOps(c,0,d,{cashAvailable:5000});
  assert.equal(c.ops.tech.yield,1);
  const old=structuredClone(c.ops.wip.find(l=>l.start===0 && l.product==='DRAM'));
  assert.equal(old.generation,1);
  for(const q of [1,2,3]){
    const stable=structuredClone(c);
    delete stable.ops.rollouts;
    openOps(stable,q);
    const opening=openOps(c,q);
    const loss=expectedLoss*[0,1,.5,0][q];
    near(rampLoss(c.ops,'yield'),loss);
    for(const p of ['DRAM','HBM'])near(stable.ops.yields[p]-c.ops.yields[p],loss);
    near(stable.ops.yields.NAND,c.ops.yields.NAND);
    if(q===1)assert.deepEqual(c.ops.wip.find(l=>l.id===old.id),old);
    if(q===2)near(opening.completed.DRAM,old.quantity);
    runOps(c,q,d,{cashAvailable:5000});
    const next=c.ops.wip.find(l=>l.start===q && l.product==='DRAM');
    near(next.yieldAtStart,c.ops.yields.DRAM);
    assert.equal(next.generation,2);
  }
});

test('이전 버전에서 시작한 연구는 약정 금액과 최소 기간을 지키고 다음 과제부터 새 비용을 적용한다',()=>{
  let archived=previous.createGame(1);
  const first=previous.defaultDecision(archived);
  first.research='yield';
  archived=previous.advance(archived,first,0);
  while(archived.companies[0].ops.research){
    archived=previous.advance(archived,previous.defaultDecision(archived),archived.quarterIndex);
  }
  const second=previous.defaultDecision(archived);
  second.research='yield';
  archived=previous.advance(archived,second,archived.quarterIndex);
  const contract=archived.companies[0].ops.research;
  let state=restore(previous.serialize(archived)),spent=contract.paid;
  assert.deepEqual(state.companies[0].ops.research,contract);
  assert.ok(researchTerms(state.companies[0].ops,'yield').cost>contract.total);
  while(state.companies[0].ops.research) {
    state=advance(state,defaultDecision(state),state.quarterIndex);
    const work=state.history.at(-1).accounts.sasung.ops.researchSpending[0];
    assert.equal(work.delayed,undefined);
    spent+=work.cash;
  }
  near(spent,contract.total);
  assert.equal(state.companies[0].ops.tech.yield,2);
  assert.equal(certifiedLevel(state.companies[0].ops,'yield'),1);
  assert.deepEqual(restore(serialize(state)),state);
});

test('HBM 적층 연구가 끝나도 이전 인증으로만 입찰하며 인증일부터 신세대 주문을 받는다',()=>{
  const s=createGame(42),[own,rival]=s.companies;
  const terms=researchTerms(own.ops,'stack');
  rival.ops.tech.stack=1;
  own.ops.research={kind:'stack',started:-5,progress:99,target:100,total:360,paid:356.4,minQuarters:5,reviewed:true};
  runOps(own,0,defaultDecision(s),{cashAvailable:5000});
  const effective=1+terms.qualificationQuarters;
  for(let q=1;q<=effective;q++){
    openOps(own,q);
    s.quarterIndex=q;
    const qual=productQualification(s.companies,own,'HBM');
    assert.equal(certifiedLevel(own.ops,'stack'),q<effective?0:1);
    assert.equal(qual.tier,q<effective?0:1);
    const batch=own.ops.wip.find(l=>l.stage==='packaging' && l.start===q);
    near(batch.yieldAtStart,packagingYield(own.ops));
    const proposal=planProduction(own,own.policy);
    near(proposal.expected.HBM,proposal.starts.HBM*own.ops.yields.HBM*packagingYield(own.ops,effective));
    near(rampLoss(own.ops,'stack'),terms.initialLoss*[0,1,.5,0][q]);
    if(q===1)assert.match(renderPage('market',s,defaultDecision(s),'HBM'),/2세대 고객 인증 중/);
    const result=runOps(own,q,defaultDecision(s),{cashAvailable:5000});
    if(q===effective)assert.ok(result.notes.some(n=>n.includes('2세대 고객 인증을 완료')));
  }
});

test('GXMT는 패키징 설비와 첫 적층 고객 인증이 모두 갖춰진 뒤에만 HBM에 진입한다',()=>{
  const s=createGame(42),g=s.companies.find(c=>c.id==='gxmt');
  g.active=true;
  g.entryStage=3;
  g.ops.tech.stack=1;
  g.ops.capacity.packaging=9;
  g.ops.rollouts={stack:{level:1,completed:20,qualifies:23,initialLoss:.035}};
  g.ops.opening.q=22;
  const tier=()=>productQualification(s.companies,g,'HBM').tier;
  assert.equal(tier(),-1);
  g.ops.opening.q=23;
  assert.equal(tier(),1);
  g.ops.capacity.packaging=0;
  assert.equal(tier(),-1);
});
