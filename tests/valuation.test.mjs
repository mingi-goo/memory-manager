import test from 'node:test';
import assert from 'node:assert/strict';
import {initOps,assetDepreciation,markFinishedInventory,sellGoods} from '../src/engine/operations.ts';
import {goods} from '../src/engine/types.ts';
import {near} from './checks.mjs';

test('신설 설비는 준공 후 20분기에 실제 납부액을 한 번씩 상각한다',()=>{
  const ops=initOps('sasung');
  ops.baseCapacity={dram:0,nand:0,packaging:0};
  ops.projects=[{kind:'fab',ready:11,total:3200,paid:3200},{kind:'packaging',ready:14,total:640,paid:640},{kind:'fab',ready:null,total:3200,paid:320}];
  const charges=Array.from({length:40},(_,q)=>assetDepreciation(ops,q));
  assert.equal(charges[10].front,0);
  assert.equal(charges[11].front,160);
  assert.equal(charges[30].front,160);
  assert.equal(charges[31].front,0);
  assert.equal(charges.reduce((n,c)=>n+c.front+c.packaging,0),3840);
});

test('미판매 재고 평가손실과 환입은 매각 후 남은 원가 한도에서 장부에 반영한다',()=>{
  const ops=initOps('sasung');
  ops.inventory=goods(10,5,0);
  ops.inventoryValue=goods(100,100,0);
  const cash=1200,c={ops,cash};
  assert.deepEqual(markFinishedInventory(ops,goods(6,1,0),goods(1,0,0)),goods(40,0,0));
  near(sellGoods(c,goods(4,0,0)),24);
  assert.deepEqual(markFinishedInventory(ops,goods(20,1,0),goods(1,0,0)),goods(-24,0,0));
  assert.deepEqual(ops.inventoryValue,goods(60,100,0));
  assert.deepEqual(ops.inventoryAllowance,goods());
  assert.deepEqual(markFinishedInventory(ops,goods(20,1,0),goods(1,0,0)),goods());
  assert.equal(c.cash,cash);
});
