import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { goods, PRODUCTS } from '../src/engine/types.ts';
import { DIES_PER_STACK, DIES_PER_WAFER, TECH_EFFECT } from '../src/engine/ops-config.ts';
import { baselineDemand, demandGrowth, forecastMarket, MARKET_RULES } from '../src/engine/market.ts';
import { GROWTH_RANGE, PRODUCT_MARKETS } from '../src/engine/market-config.ts';
import { planProduction } from '../src/engine/operations.ts';
import { payroll, debtInterest } from '../src/engine/organization.ts';
import { dashboard } from '../src/ui/dashboard.ts';
import { renderPage } from '../src/ui/pages.ts';

test('시드별 제품 성장 추세는 정책에 무관하고 구버전은 기존 성장률로 이어진다',()=>{
  const s=createGame(11,60), stop=defaultDecision(s), normal=defaultDecision(s);
  stop.policy.dramUtil=stop.policy.nandUtil=0;
  assert.notDeepEqual(s.world.trend,createGame(23,60).world.trend);
  const after=advance(s,stop,0).world;
  assert.deepEqual(after.trend,advance(s,normal,0).world.trend);
  assert.deepEqual(after.trend,s.world.trend);
  assert.deepEqual(baselineDemand(s.world,0),s.world.baseDemand);
  for(const p of PRODUCTS){
    const [lo,hi]=GROWTH_RANGE[p];
    assert.ok(demandGrowth(after,p)>=lo&&demandGrowth(after,p)<=hi);
    assert.equal(baselineDemand(after,20)[p],after.baseDemand[p]*(1+after.trend[p])**20);
    assert.equal(demandGrowth({...after,trend:undefined},p),PRODUCT_MARKETS[p].quarterlyGrowth);
  }
});

test('신공정의 추가 산출은 신규 웨이퍼에만 적용되고 기존 로트는 원래 수량으로 입고된다',()=>{
  const s=createGame(42), c=s.companies[0], d=defaultDecision(s);
  const old=c.ops.wip.filter(l=>l.due===1&&l.stage==='frontEnd');
  c.ops.tech.yield=c.ops.tech.nand=2;
  const expected=planProduction(c,d.policy,c.org.retention);
  const n=advance(s,d,0).companies[0].ops;
  for(const p of PRODUCTS){
    const lot=n.wip.find(l=>l.product===p && l.start===0 && l.stage==='frontEnd');
    assert.equal(lot.bitFactor,1+2*TECH_EFFECT.bitsPerLevel[p]);
    assert.equal(lot.quantity,lot.wafers*DIES_PER_WAFER[p]*lot.yieldAtStart*lot.bitFactor);
    assert.ok(Math.abs(lot.wafers-expected.starts[p])<1e-8);
    const arrived=p==='HBM'?n.opening.receivedDies:n.opening.completed[p];
    assert.equal(arrived,old.find(l=>l.product===p).quantity);
  }
});

test('투입을 멈춰도 기존 HBM 다이가 가격 전망에 반영되고 모든 가격 경로는 분기 변동 한도를 지킨다',()=>{
  const s=createGame(42), c=s.companies[0], o=c.ops;
  const d=defaultDecision(s);
  d.policy.dramUtil=d.policy.nandUtil=0;
  o.wip=o.wip.filter(l=>l.product!=='HBM');
  o.dieBank=0; o.dieSources=[]; o.dieValue=0;
  const predict=()=>forecastMarket(s.world,s.companies,0,d.policy.sales,{policy:d.policy,starts:goods()});
  const empty=predict();
  o.dieBank=DIES_PER_STACK*50; o.dieValue=250;
  o.dieSources=[{started:-2,quantity:o.dieBank,cost:o.dieValue}];
  const before=serialize(s),rows=predict();
  assert.equal(serialize(s),before);
  assert.deepEqual(rows.slice(0,2),empty.slice(0,2));
  assert.ok(rows[3].prices.HBM<empty[3].prices.HBM);
  for(let i=1;i<rows.length;i++)for(const p of PRODUCTS){
    assert.ok(rows[i].low[p]<=rows[i].prices[p] && rows[i].prices[p]<=rows[i].high[p]);
    for(const k of ['low','prices','high'])assert.ok(Math.abs(rows[i][k][p]/rows[i-1][k][p]-1)<=MARKET_RULES.maxQuarterMove+1e-10);
  }
});

test('이자만큼 생산 예산을 미리 비워 금리 비용을 차입으로 충당하지 않는다',()=>{
  const s=createGame(42), c=s.companies[0], d=defaultDecision(s);
  c.ops.inventory=goods();c.ops.inventoryValue=goods();
  c.debt=3000;
  const plan=planProduction(c,d.policy,c.org.retention);
  c.cash=payroll(c)+plan.fixedCash+plan.variableCash;
  const a=advance(s,d,0).history[0].accounts.sasung;
  assert.equal(a.revenue,0);
  assert.equal(a.interest,debtInterest(c));
  assert.equal(a.borrowed,0);
  assert.ok(Math.abs(plan.variableCash-a.ops.variableCash-a.interest)<1e-7);
});

test('해임 전 경고와 경쟁사 정보 및 연구별 기술 격차를 플레이 중에 볼 수 있다',()=>{
  const s=createGame(42), d=defaultDecision(s);
  s.companies[0].org.trust=12;
  s.companies[0].org.reviewQuarters=3;
  assert.match(dashboard(s,d,'price','NAND'),/현재 3분기 연속/);
  assert.match(renderPage('market',s,d,'HBM'),/경쟁사별 투자 성향/);
  assert.match(renderPage('investment',s,d,'HBM'),/업계 최고 2세대/);
  const equal=createGame(42,32,'easy');
  assert.match(renderPage('investment',equal,defaultDecision(equal),'HBM'),/업계 최고 1세대/);
});
