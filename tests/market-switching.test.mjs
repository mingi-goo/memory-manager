import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, advance, defaultDecision} from '../src/engine/index.ts';
import {clearMarket, projectSales} from '../src/engine/market.ts';
import {allocateCustomerOrders} from '../src/engine/marketRules.ts';
import {CUSTOMER_SWITCHING} from '../src/engine/market-config.ts';
import {PRODUCTS, goods} from '../src/engine/types.ts';
import {near} from './checks.mjs';

const I='incumbent', C='challenger';
const offer=(id,price=0,options={})=>({id,weight:Math.exp(-0.04*price),quantity:200,tier:2,
  willing:1,valuePrice:price,...options});
const history=(p,tiers=[{[I]:60,[C]:40}])=>({demand:100,salesByTier:tiers,...CUSTOMER_SWITCHING[p]});

test('시장 확대분은 전량 공개 경쟁이며 재주문 강도는 HBM, DRAM, NAND 순서다',()=>{
  const retained=[];
  for(const p of ['HBM','DRAM','NAND']){
    const h=history(p), sellers=[offer(I),offer(C),offer('entrant')];
    const normal=allocateCustomerOrders(100,sellers,[1],h);
    const growth=allocateCustomerOrders(150,sellers,[1],h);
    near(growth.customerDemand.newDemand-normal.customerDemand.newDemand,50);
    near(growth.customerDemand.repeat,normal.customerDemand.repeat);
    near(growth.retained[I],normal.retained[I]);
    assert.ok(growth.sales.entrant>normal.sales.entrant);
    near(growth.retained.entrant,0);
    retained.push(growth.retained[I]);
    const noHistory=allocateCustomerOrders(100,sellers,[1]);
    near(noHistory.customerDemand.newDemand,100);
    near(noHistory.customerDemand.repeat,0);
  }
  assert.ok(retained[0]>retained[1] && retained[1]>retained[2]);
});

test('연구 우위와 저가 대안은 기존 공급선 재입찰을 늘리며 작은 대체 재고의 영향은 제한된다',()=>{
  const run=(alternate)=>allocateCustomerOrders(100,[offer(I,16),alternate],[1],history('DRAM'));
  const parity=run(offer(C,16));
  const cheap=run(offer(C,0));
  const advanced=run(offer(C,0,{valuePrice:-8}));
  const scarce=run(offer(C,0,{quantity:0.01}));
  assert.ok(parity.retained[I]>cheap.retained[I] && cheap.retained[I]>advanced.retained[I]);
  assert.ok(parity.retained[I]-scarce.retained[I]<0.01);
  assert.ok(advanced.customerDemand.released>cheap.customerDemand.released);
});

test('갱신은 다른 회사의 공개 호가, 경쟁 입찰은 이번 가격을 기준으로 삼는다',()=>{
  function run(posted,current) {
    const rival=offer(C,current,{standing:{valuePrice:posted,willing:1}});
    return allocateCustomerOrders(100,[offer(I,14),rival,offer('third',13)],[1],history('DRAM'));
  }
  const unchanged=run(14,14),cut=run(14,-10),known=run(-10,-10);
  near(unchanged.retained[I],cut.retained[I]);
  assert.ok(cut.sales[C]>unchanged.sales[C]);
  assert.ok(known.retained[I]<cut.retained[I]);
});

test('예산·재고·자격·집중도 상한은 재주문에도 적용되고 실패분은 재입찰 또는 미충족으로 남는다',()=>{
  const h=history('NAND',[{[I]:35,[C]:5},{[I]:30},{[I]:30}]);
  const bids=[offer(I,50,{willing:.015}),offer(C,0,{tier:0}),offer('empty',0,{quantity:0})];
  const r=allocateCustomerOrders(100,bids,[.4,.3,.3],h);
  assert.ok(r.sales[I]<=1.5+1e-8);
  assert.ok(r.sales[C]<=28+1e-8);
  assert.equal(r.sales.empty,0);
  assert.ok(r.customerDemand.released>20 && r.customerDemand.unfilled>60);
  const unable=allocateCustomerOrders(100,[offer(I,0,{quantity:0}),offer(C)],[1],history('HBM'));
  near(unable.retained[I],0); near(unable.sales[C],100);
  assert.deepEqual(allocateCustomerOrders(100,[...bids].reverse(),[.4,.3,.3],h),r);
});

test('경쟁사 제시가가 유지된 경우 당사 판매안의 재주문·경쟁수주가 결산과 일치하고 이력 조회는 순수하다',()=>{
  let s=createGame(42);
  s=advance(s,defaultDecision(s),0);
  const draft=goods(5,10,-5),before=JSON.stringify(s);
  const preview=projectSales(s,draft);
  assert.equal(JSON.stringify(s),before);
  const c=structuredClone(s);
  c.companies[0].policy.sales=draft;
  const row=clearMarket(c.world,c.companies,1,goods());
  for(const p of PRODUCTS){
    const d=row.customerDemand[p];
    near(d.repeat+d.rebid+d.newDemand,row.demand[p]);
    const retained=Object.values(row.retainedSales).reduce((a,x)=>a+x[p],0);
    const contested=Object.values(row.contestedSales).reduce((a,x)=>a+x[p],0);
    near(d.repeat-retained,d.released);
    near(d.rebid+d.newDemand+d.released,contested+d.unfilled);
    near(preview[p].retained,row.retainedSales.sasung[p]);near(preview[p].contested,row.contestedSales.sasung[p]);
    near(preview[p].retained+preview[p].contested,preview[p].quantity);
    for(const firm of s.companies){
      near(row.retainedSales[firm.id][p]+row.contestedSales[firm.id][p],row.sales[firm.id][p]);
      near(row.salesByTier[p].reduce((a,t)=>a+t[firm.id],0),row.sales[firm.id][p]);
    }
  }
});

test('직전 분기에 구매자 등급별 원장이 없는 이전 저장에서도 실제 납품량에서만 재주문이 발생한다',()=>{
  let s=createGame(42); s=advance(s,defaultDecision(s),0);
  delete s.world.last.salesByTier;
  const prior=s.world.last;
  const row=clearMarket(s.world,s.companies,1,goods());
  for (const p of PRODUCTS){
    assert.ok(row.customerDemand[p].repeat>0);
    const firm=s.companies[0];
    assert.ok(row.retainedSales[firm.id][p]<=prior.sales[firm.id][p]+1e-8);
    near(row.customerDemand[p].repeat+row.customerDemand[p].rebid+row.customerDemand[p].newDemand,row.demand[p]);
  }
});
