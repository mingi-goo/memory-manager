import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { goods, PRODUCTS } from '../src/engine/types.ts';
import { clearMarket, productQualification, projectSales, recommendSalesPrices, salesStrategyContext } from '../src/engine/market.ts';
import { allocateCustomerOrders, MARKET_RULES } from '../src/engine/marketRules.ts';
import { CUSTOMER_SWITCHING, PRICE_ADJUSTMENT_LIMIT } from '../src/engine/market-config.ts';
import { payroll, debtInterest } from '../src/engine/organization.ts';
import { priceObjective, priceControls, productionEstimate, recommendedSales } from '../src/ui/dashboard-controls.ts';
import { near } from './checks.mjs';

test('점유율 방어·재고 소진·공급 부족 대응이 101개 가격의 실제 판매 전망과 일치한다',()=>{
  const initial=createGame(42), d=defaultDecision(initial);
  d.policy.sales=goods(-25,0,-30);
  const s=advance(initial,d,0);
  s.world.demand.HBM*=3;
  s.world.demand.NAND*=.5;
  const snapshot=serialize(s);
  const choices=recommendSalesPrices(s);
  const all=[];
  for(let n=-PRICE_ADJUSTMENT_LIMIT;n<=PRICE_ADJUSTMENT_LIMIT;n++) all.push(projectSales(s,goods(n,n,n)));
  assert.equal(salesStrategyContext(s,'HBM').shortage,true);
  assert.equal(salesStrategyContext(s,'NAND').shortage,false);
  for(const p of PRODUCTS) {
    const rows=all.map(r=>r[p]);
    const defense=projectSales(s,choices.shareDefense)[p], clearing=projectSales(s,choices.clearance)[p];
    const ctx=salesStrategyContext(s,p);
    const target=s.world.last.sales.sasung[p]/s.world.last.sold[p];
    near(ctx.targetShare,target);
    const achievable=Math.min(target,Math.max(...rows.map(r=>r.share)));
    assert.ok(defense.share>=achievable-1e-9);
    near(defense.grossProfit,Math.max(...rows.filter(r=>r.share>=achievable-1e-10).map(r=>r.grossProfit)));
    near(clearing.quantity,Math.max(...rows.map(r=>r.quantity)));
    near(clearing.revenue,Math.max(...rows.filter(r=>r.quantity>=clearing.quantity-1e-10).map(r=>r.revenue)));
    if(ctx.shortage) {
      const minimum=projectSales(s,choices.revenue)[p].quantity*.9;
      assert.equal(choices.scarcity[p],rows.findLastIndex(r=>r.quantity>=minimum)-PRICE_ADJUSTMENT_LIMIT);
    } else assert.equal(choices.scarcity[p],choices.grossProfit[p]);
  }
  assert.equal(serialize(s),snapshot);
});

test('신규 시장에선 균등 점유율을 목표로 하고 거래가 불가능하면 모든 안에서 기존 가격을 지킨다',()=>{
  const s=createGame(42), c=s.companies[0];
  near(salesStrategyContext(s,'NAND').targetShare,1/4);
  c.policy.sales=goods(-13,5,25);
  c.ops.inventory.DRAM=0;
  s.world.demand.HBM=s.world.demand.NAND=0;
  for(const prices of Object.values(recommendSalesPrices(s))) assert.deepEqual(prices,c.policy.sales);
});

test('기술 격차는 고객의 가격 평가와 고급·모바일 입찰 자격에 반영되고 비활성 기업은 기준에서 제외된다',()=>{
  for(const [p,track] of [['DRAM','yield'],['NAND','nand']]){
    const s=createGame(42), [own,rival]=s.companies;
    const access=()=>productQualification(s.companies,own,p).eligibleDemand;
    const projected=()=>projectSales(s,goods())[p].quantity;
    near(access(),1);
    const before=projected();
    rival.ops.tech[track]=1;
    assert.ok(projected()<before);
    rival.ops.tech[track]=MARKET_RULES.enterpriseMaxLag+1;
    near(access(),MARKET_RULES.exposure[0]+MARKET_RULES.exposure[1]);
    rival.ops.tech[track]=MARKET_RULES.mobileMaxLag+1;
    near(access(),MARKET_RULES.exposure[0]);
    const row=clearMarket(s.world,s.companies,0,goods());
    assert.equal(row.salesByTier[p][2].sasung,0);
    assert.equal(row.salesByTier[p][1].sasung,0);
    rival.active=false;
    near(access(),1);
  }
});

test('HBM 최신 적층 인증을 회복하면 고급 발주가 열리고 구세대 재고로 인증 수요를 대체할 수 없다',()=>{
  const s=createGame(23), [own,rival]=s.companies;
  s.world.demand.HBM=100;
  own.ops.inventory.HBM=90;
  for(const c of s.companies.slice(1)) c.ops.inventory.HBM=0;
  rival.ops.tech.stack=1;
  near(productQualification(s.companies,own,'HBM').eligibleDemand,MARKET_RULES.hbmExposure[0]);
  // The player has enough stock to serve all compatible customers. A shortage
  // among buyers they cannot serve should not trigger a price hike.
  assert.equal(salesStrategyContext(s,'HBM').shortage,false);
  const outdated=clearMarket(structuredClone(s.world),s.companies,0,goods());
  assert.equal(outdated.salesByTier.HBM[1].sasung,0);
  own.ops.tech.stack=1;
  const qualified=clearMarket(structuredClone(s.world),s.companies,0,goods());
  near(productQualification(s.companies,own,'HBM').eligibleDemand,1);
  assert.ok(qualified.salesByTier.HBM[1].sasung>0);
  assert.ok(qualified.sales.sasung.HBM>outdated.sales.sasung.HBM);
  assert.equal(salesStrategyContext(s,'HBM').shortage,true);
});

test('상위 고객에게 이미 소진된 경쟁 재고는 일반 고객의 재주문을 빼앗지 않는다',()=>{
  const prior={demand:100,salesByTier:[{main:40},{}],...CUSTOMER_SWITCHING.DRAM};
  const offers=[{id:'main',valuePrice:20,quantity:100,weight:1,tier:0},
    {id:'rival',valuePrice:0,quantity:30,weight:1,tier:1}];
  const result=allocateCustomerOrders(100,offers,[.6,.4],prior);
  near(result.salesByTier[1].rival,30);
  near(result.retained.main,40*prior.repeatRate*(1-prior.newBuyerRate));
});

test('인증 고객 납품으로 재주문 여력이 줄어도 경쟁사의 가격 인상이 판매량을 늘리지 않는다',()=>{
  // Rounded HBM order book from seed 11, quarter 37. At the prior boundary,
  // raising the compatible offer from -32% to -31% increased sales.
  const history={...CUSTOMER_SWITCHING.HBM,demand:66,
    salesByTier:[{a:11,b:18,c:17},{a:0,b:14,c:5}]};
  const offer=(id,tier,quantity,base,valuePrice)=>({
    id,tier,quantity,valuePrice,weight:base*Math.exp(-valuePrice*.031),
    willing:1/(1+Math.exp((valuePrice-20)/8.2)),
  });
  let last=Infinity;
  for(let price=-50;price<=50;price++){
    const result=allocateCustomerOrders(66,[
      offer('a',0,73,3.7,price+3.5),offer('b',1,25,6.9,-16),offer('c',1,20,4.8,1),
    ],[.7,.3],history);
    assert.ok(result.sales.a<=last+1e-7,`HBM ${price}% 판매 ${result.sales.a} > ${last}`);
    last=result.sales.a;
  }
});

test('상위 두 고객군 주문 한도를 채운 DRAM 공급사의 할인이 범용 주문을 줄이지 않는다',()=>{
  // Seed 1970, quarter index 12. Keep the original book independent of
  // later strategy changes. At -18% to -17% a third seller stole released bids.
  const history={...CUSTOMER_SWITCHING.DRAM,demand:151.91239,salesByTier:[
    {a:26.68305,b:14.70396,c:10.40338},{a:21.93522,b:12.0468,c:12.35675},
    {a:18.12941,b:9.85406,c:10.17787}]};
  for(const median of [18.5,19,19.5,20]){
    const offer=(id,quantity,base,valuePrice)=>({id,tier:2,quantity,valuePrice,
      standing:id==='a'?{valuePrice:0,willing:1/(1+Math.exp(-median/7.8))}:undefined,
      weight:base*Math.exp(-valuePrice*.047),willing:1/(1+Math.exp((valuePrice-median)/7.8))});
    let prior=Infinity;
    for(let price=-50;price<=50;price++){
      const r=allocateCustomerOrders(152.1842,[
        offer('a',211.64879,13.80769,price),offer('b',30.79053,8.60481,5.2),
        offer('c',25.22586,6.77283,-1)],MARKET_RULES.exposure,history);
      assert.ok(r.sales.a<=prior+1e-7,`DRAM ${median} ${price}%`);
      prior=r.sales.a;
    }
  }
});

test('남은 HBM 할당량이 부족한 거래처의 재주문과 가격을 함께 비교한다',()=>{
  // The incumbent fills its high-tier orders first. A price cut on older
  // HBM must not lose compatible customers to the third supplier.
  const history={...CUSTOMER_SWITCHING.HBM,demand:46.18527,
    salesByTier:[{a:4.90418,b:17.78983,c:9.45134},{b:13.77658}]};
  const offer=(id,tier,quantity,base,valuePrice)=>({
    id,tier,quantity,valuePrice,weight:base*Math.exp(-valuePrice*.031),
    willing:1/(1+Math.exp((valuePrice-8.89574)/8.2)),
  });
  let previous=Infinity;
  for(let price=-50;price<=50;price++){
    const result=allocateCustomerOrders(46.3368,[
      offer('a',0,47.22104,3.40269,price+3.5),offer('b',1,26.00384,7.47317,-34),
      offer('c',0,17.68658,4.68866,-3.5),
    ],[.7,.3],history);
    assert.ok(result.sales.a<=previous+1e-7);
    previous=result.sales.a;
  }
});

test('가격 화면에서 다섯 전략을 적용하고 거래 조건·물량 점유율·예상 총이익 차이를 확인할 수 있다',()=>{
  const s=createGame(42),d=defaultDecision(s);
  s.companies[1].ops.tech.stack=1;
  const offers=projectSales(s,d.policy.sales);
  const html=priceControls(s,d,offers,offers,'HBM');
  const recommendations=recommendSalesPrices(s);
  for(const key of ['revenue','grossProfit','shareDefense','clearance','scarcity']){
    assert.equal(priceObjective(key),key);
    assert.deepEqual(recommendedSales(s,key),recommendations[key]);
    assert.ok(html.includes(`data-recommend="HBM" data-objective="${key}"`));
  }
  assert.equal(priceObjective('unknown'),'revenue');
  assert.match(html,/data-recommend="all" data-objective="grossProfit"/);
  assert.match(html,/최신 적층 인증 주문은 받을 수 없습니다/);
  assert.match(html,/물량 점유율/);
  assert.match(html,/총이익은 현재안 대비/);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
});

test('생산용 현금은 급여와 차입 이자를 먼저 확보하고 계산한다',()=>{
  const s=createGame(42),c=s.companies[0],d=defaultDecision(s);
  const estimate=productionEstimate(s,d);
  const sales=PRODUCTS.reduce((v,p)=>v+estimate.offers[p].revenue,0);
  assert.ok(debtInterest(c)>0);
  near(estimate.cashAvailable,c.cash+sales-payroll(c)-debtInterest(c));
});
