import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, checkedDecision, defaultDecision, serialize } from '../src/engine/index.ts';
import { clearMarket, projectSales } from '../src/engine/market.ts';
import { goods, PRODUCTS } from '../src/engine/types.ts';
import { near } from './checks.mjs';

test('제시가는 -50%부터 +50%까지 허용하며 양쪽 경계를 넘으면 입력을 거부한다', () => {
  const game = createGame(42);
  const d = defaultDecision(game);
  for (const value of [-50, -15, 0, 30, 50]) {
    d.policy.sales = goods(value, value, value);
    assert.deepEqual(checkedDecision(game, d).policy.sales, d.policy.sales);
  }
  for (const product of PRODUCTS) for (const value of [-50.01, 50.01, NaN, Infinity]) {
    d.policy.sales = {...goods(), [product]:value};
    assert.throws(() => checkedDecision(game, d));
    assert.throws(() => projectSales(game, d.policy.sales));
  }
});

test('가결산은 상대사의 이전 제시가가 유지되면 실제 배분과 일치하고, 조회한 원장을 바꾸지 않는다', () => {
  const game = createGame(42);
  const original = serialize(game);
  for (const premiums of [goods(-50,50,25), goods(50,-50,-50), goods()]) {
    const forecast = projectSales(game, premiums);
    const copy = structuredClone(game);
    const player = copy.companies.find(c => c.id === 'sasung');
    player.policy.sales = premiums;
    const traded = clearMarket(copy.world, copy.companies, copy.quarterIndex, goods());
    for (const p of PRODUCTS) {
      const result = forecast[p];
      near(result.unitPrice, game.world.prices[p] * (1 + premiums[p] / 100));
      near(result.quantity, traded.sales.sasung[p]);
      near(result.revenue, traded.byProductRevenue.sasung[p]);
      near(result.revenue, result.quantity * result.unitPrice);
      near(result.grossProfit, result.revenue - result.cogs);
      near(result.available, result.remaining + result.quantity);
    }
    assert.deepEqual(projectSales(game, premiums), forecast);
    assert.equal(serialize(game), original);
  }
});

test('할인은 경합 중인 주문을 더 확보하며, 가용 재고가 0이면 제시가와 무관하게 매출도 0이다', () => {
  const game = createGame(42);
  const cheap = projectSales(game, goods(-50,0,-50));
  const premium = projectSales(game, goods(50,0,50));
  assert.ok(cheap.NAND.quantity > premium.NAND.quantity);
  const player = game.companies[0];
  player.ops.inventory.NAND = 0;
  player.ops.inventoryValue.NAND = 0;
  const noStock = projectSales(game, goods(0,0,-50)).NAND;
  assert.deepEqual([noStock.quantity,noStock.revenue,noStock.cogs,noStock.remaining], [0,0,0,0]);
});
