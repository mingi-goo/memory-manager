import test from 'node:test';
import assert from 'node:assert/strict';
import {advance, createGame, defaultDecision, serialize} from '../src/engine/index.ts';
import {goods} from '../src/engine/types.ts';
import {openOps, projection} from '../src/engine/operations.ts';
import {DIES_PER_STACK, FACTORY} from '../src/engine/ops-config.ts';
import {factoryForecastTable, factoryOutlook, packagingStatus, packagingSummary} from '../src/ui/operations-forecast.ts';
import {productionEstimate} from '../src/ui/dashboard-controls.ts';
import {renderPage} from '../src/ui/pages.ts';
import {dashboard} from '../src/ui/dashboard.ts';
import {choose,referenceSeed} from './policies.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
const settle=s=>advance(s,defaultDecision(s),s.quarterIndex);
const forecast=(s,d,p)=>{const estimate=productionEstimate(s,d); return factoryOutlook(s,d,p,estimate.funded.starts,estimate.offers);};

test('웨이퍼 제안은 2분기 후 공급만 바꾼다. 자금 미집행 시 기존 WIP와 개장 재고는 보존한다',()=>{
  const s=createGame(42),d=defaultDecision(s),c=s.companies[0];
  const before=serialize(s),savedDraft=structuredClone(d);
  for(const p of ['NAND','DRAM']) {
    const offered=forecast(s,d,p),off=structuredClone(d);
    off.policy.dramUtil=0; off.policy.nandUtil=0;
    const stopped=forecast(s,off,p);
    assert.equal(offered.recentCount,0);assert.equal(offered.recentRate,null); near(offered.rate,offered.currentSales);
    assert.deepEqual(offered.rows.map(r=>r.committed),stopped.rows.map(r=>r.committed));
    assert.deepEqual(offered.rows.map(r=>r.proposal>0),[false,true,false,false]);
    assert.ok(offered.rows[0].committed>0);near(offered.rows[1].proposal,offered.fundedWafers*c.ops.yields[p]);
    assert.equal(stopped.proposalTotal,0);near(offered.startingStock,offered.openingStock-offered.currentSales);
    let last=offered.startingStock;
    for(const row of offered.rows){near(row.end,Math.max(0,last+row.committed+row.proposal-row.rate));last=row.end;}
    const repeat=offered.rows.at(-1);assert.ok(repeat.later>0);assert.ok(repeat.continuedEnd>=repeat.end);
  }
  assert.equal(serialize(s),before);assert.deepEqual(d,savedDraft);
  c.cash=0; d.policy.sales=goods(50,50,50);
  const limited=productionEstimate(s,d),v=forecast(s,d,'NAND');
  assert.ok(limited.funded.fundingFraction<1);near(v.rows[1].proposal,limited.funded.starts.NAND*c.ops.yields.NAND);
});

test('FIFO 패키징에서 이번 웨이퍼는 3·4분기의 슬롯을 차지하며 후속 투입과 구별된다',()=>{
  const s=createGame(42),d=defaultDecision(s),c=s.companies[0],o=c.ops;
  o.wip=[];o.dieSources=[];o.dieValue=o.dieBank=0;
  o.baseCapacity.packaging=o.capacity.packaging=8;
  d.policy.dramUtil=d.policy.hbmMix=100;
  const starts=goods(0,25,0),openState=serialize(s),f=factoryOutlook(s,d,'HBM',starts);
  assert.equal(f.firstProposal,3);assert.equal(f.rows[0].proposal,0);assert.equal(f.rows[1].proposal,0);
  near(f.rows[2].proposal,8*FACTORY.packageYield);near(f.rows[3].proposal,8*FACTORY.packageYield);near(f.rows[3].later,0);
  const all=projection(c,0,d.policy,starts);
  for(const [i,r] of f.rows.entries())near(r.committed+r.olderPackaging+r.proposal+r.later,all[i].committed.HBM+all[i].planned.HBM);
  assert.equal(serialize(s),openState);
  // A preceding die bank is not final-stage WIP. It uses all available slots first.
  o.dieBank=8*DIES_PER_STACK*5; o.dieValue=1200; o.dieSources=[{started:-2,quantity:o.dieBank,cost:o.dieValue}];
  const delayed=factoryOutlook(s,d,'HBM',starts);assert.equal(delayed.firstProposal,null);assert.equal(delayed.proposalTotal,0);
  near(delayed.rows[0].committed,0);near(delayed.rows[0].olderPackaging,0);
  for(const r of delayed.rows.slice(1)){near(r.olderPackaging,8*FACTORY.packageYield);near(r.committed,0);near(r.later,0);}
});

test('향후 각 행의 기존 WIP와 당기 제안 수량을 실제 조업에서 추가 투입을 중지한 뒤 입고 원장과 대조한다',()=>{
  const s=createGame(42),d=defaultDecision(s),c=s.companies[0];
  // Fund all new starts and keep the actual packaging line large enough that small employment changes do not bind.
  c.cash+=10_000; c.ops.baseCapacity.packaging=c.ops.capacity.packaging=80;
  const e=productionEstimate(s,d),v=Object.fromEntries(['DRAM','HBM','NAND'].map(p=>[p,factoryOutlook(s,d,p,e.funded.starts,e.offers)]));
  let run=advance(s,d,0);
  for(let i=0;i<4;i++){
    for(const p of ['DRAM','HBM','NAND']){const row=v[p].rows[i];near(row.committed+row.olderPackaging+row.proposal,run.companies[0].ops.opening.completed[p]);}
    const stop=defaultDecision(run);stop.policy.dramUtil=stop.policy.nandUtil=0;
    run=advance(run,stop,run.quarterIndex);
  }
});

test('판매속도는 실제 결산 4개의 0판매를 포함하고 예상 재고는 가용량에서 멈춘다',()=>{
  let s=createGame(42);for(let i=0;i<6;i++)s=settle(s);
  // Isolate demand history. A zero-sales quarter is part of the moving average.
  for(let i=0;i<6;i++)s.history[i].market.sales.sasung.NAND=[900,900,60,0,20,80][i];
  const d=defaultDecision(s);d.policy.nandUtil=0;
  const f=forecast(s,d,'NAND');assert.equal(f.recentCount,4);near(f.rate,40);
  let carry=f.startingStock;
  for(const row of f.rows){const available=carry+row.committed;near(row.sales,Math.min(40,available));near(row.end,available-row.sales);carry=row.end;}
  s.history.slice(-4).forEach(r=>{r.market.sales.sasung.NAND=0;});near(forecast(s,d,'NAND').rate,0);
});

test('마지막 분기들은 캠페인 마감 안에서만 전망을 표시하고 마지막에도 조작 기준을 보존한다',()=>{
  for(const horizon of [32,60]) {
    let s=createGame(referenceSeed,horizon);
    while(s.status==='playing'&&s.quarterIndex<horizon-3)s=advance(s,choose(s,'balanced'),s.quarterIndex);
    assert.equal(s.status,'playing');
    for(let n=2;n>=0;n--){const d=defaultDecision(s),f=forecast(s,d,'HBM');assert.equal(f.rows.length,n);assert.ok(f.rows.every(r=>r.q<horizon));
      assert.match(renderPage('production',s,d,'HBM'),/이번 웨이퍼는 캠페인 종료 후에야 입고/);
      if(n===0){const html=factoryForecastTable(s,d,'HBM',goods(0,10,0));assert.match(html,/캠페인 내 남은 입고 분기가 없습니다/);assert.doesNotMatch(html,/<tr/);}
      s=settle(s);
    }
    assert.notEqual(s.status,'playing');assert.equal(forecast(s,defaultDecision(s),'DRAM').rows.length,0);
  }
});

test('패키징 명목·인력 반영·실투입 3가지를 다이/스택 단위로 구분하고 이번 웨이퍼 조작과 분리한다',()=>{
  const s=createGame(42),c=s.companies[0],d=defaultDecision(s);
  c.org.workforce.headcount=c.org.workforce.target/2;c.org.retention=.5;
  openOps(c,1,.5);s.quarterIndex=1;
  const info=packagingStatus(s);near(info.nominal,10);near(info.staffed,5);near(info.used,5);near(info.queued,info.raw/DIES_PER_STACK);assert.equal(info.reason,'인력 제약');
  const html=packagingSummary(s);for(const label of ['명목 설비','인력 반영 한도','이번 실제 투입','천 스택/분기','다이 8개'])assert.ok(html.includes(label));
  for(const draw of [()=>dashboard(s,d,'supply','HBM','package'),()=>renderPage('production',s,d,'HBM')]){
    const before=draw();d.policy.hbmMix=d.policy.hbmMix===0?100:0;const after=draw();
    assert.ok(before.includes(html)&&after.includes(html));assert.notEqual(before.match(/data-proposal-starts>(.*?)</)?.[1],after.match(/data-proposal-starts>(.*?)</)?.[1]);
  }
});
