import assert from 'node:assert/strict'
import { DIES_PER_STACK, DIES_PER_WAFER, FACTORY } from '../src/engine/ops-config.ts'
import { PRODUCTS, finiteTree, near, nonnegative } from './checks.mjs'

// Inspect every material stage and group separately. This also catches a
// redistribution error that would cancel out in an industry-wide sum.
function bookValue(c) {
  return Object.values(c.ops.inventoryValue).reduce((a, b) => a + b, 0)
    + c.ops.dieValue + c.ops.wip.reduce((a, l) => a + l.cost, 0)
}
function newPackagingCost(c) {
  const o = c.ops.opening
  const pool = o.packageFixedPool ?? c.ops.capacity.packaging * (FACTORY.packageFixedCash + FACTORY.packageDepreciation)
  return o.packageVariable + pool - o.packageIdle
}

export function auditQuarter(before, after, q) {
  const r = after.history.at(-1)
  const m = r.market
  let material = 0, numeric = 0
  function equalMaterial(a, b, label) {
    near(a, b, label)
    material++
  }
  function validAmount(x, label) {
    nonnegative(x, label)
    numeric++
  }
  assert.equal(r.q, q)
  assert.equal(after.history.length, q + 1)
  assert.equal(after.decisions.length, q + 1)
  assert.equal(after.quarterIndex, after.status === 'playing' ? q + 1 : q)
  finiteTree(r)
  finiteTree(after.companies)
  assert.ok(!after.companies.some(c => c.id === 'liquidigm'))
  for (const [id, a] of Object.entries(r.accounts)) {
    const c = after.companies.find(c => c.id === id)
    const prev = before.companies.find(c => c.id === id)
    const o = a.ops.opening
    assert.ok(c && prev)
    assert.ok(c.org.trust >= 0 && c.org.trust <= 100)
    assert.ok(c.debt <= c.org.creditLimit + 1e-8, 'credit ceiling')
    validAmount(c.subsidy, 'remaining conditional subsidy')
    validAmount(c.org.treasury, 'group funds')
    assert.ok(c.org.directives.filter(d => ['accepted', 'revised', 'open'].includes(d.status)).length <= 2)
    equalMaterial(o.dieBefore + o.receivedDies, o.usedDies + o.dieAfter, id + ' die bank')
    equalMaterial(o.usedDies, o.packageAttempts * DIES_PER_STACK, id + ' stack conversion')
    equalMaterial(o.packageAttempts, o.packagedGood + o.packageScrap, id + ' package yield')
    for (const p of PRODUCTS) {
      validAmount(a.inventory[p], id + ' closing stock ' + p)
      validAmount(m.sales[id][p], id + ' volume ' + p)
      equalMaterial(o.inventoryBefore[p] + o.completed[p], m.sales[id][p] + a.inventory[p], id + ' finished goods ' + p)
      if (q >= 2 && after.history[q - 2]?.accounts[id]) {
        equalMaterial(after.history[q - 2].accounts[id].ops.starts[p], o.maturedWafers[p], id + ' front WIP ' + p)
      }
    }
    if (q >= 1 && after.history[q - 1]?.accounts[id]) {
      equalMaterial(after.history[q - 1].accounts[id].ops.opening.packagedGood, o.completed.HBM, id + ' package WIP')
    }
    for (const lot of c.ops.wip) {
      validAmount(lot.quantity, id + ' WIP')
      validAmount(lot.cost, id + ' WIP cost')
      assert.equal(lot.due - lot.start, lot.stage === 'packaging' ? 1 : 2)
      if (lot.stage === 'frontEnd')
        equalMaterial(lot.quantity, lot.wafers * DIES_PER_WAFER[lot.product] * lot.yieldAtStart * (lot.bitFactor ?? 1), id + ' lot material')
    }
    // The state is at the next planning boundary: opening may have capitalized
    // another package batch. Remove only that next opening cost for a fair rollforward.
    const openingBook = bookValue(prev) - newPackagingCost(prev)
    const closingBook = bookValue(c) - (c.ops.opening.q === q + 1 ? newPackagingCost(c) : 0)
    near(closingBook, openingBook + a.ops.variableCash + a.ops.fixedCash + a.ops.depreciation
        + a.ops.researchCash - a.ops.periodExpense - a.cogs, id + ' inventory cost rollforward')
    near(a.openingCash + a.subsidy + a.transfer + a.opCash - a.ops.capex - a.interest + a.borrowed - a.repaid, a.cash, id + ' cash ledger')
    near(prev.debt + a.borrowed - a.repaid, a.debt, id + ' debt ledger')
    near(prev.org.treasury - a.transfer, c.org.treasury, id + ' shared group funds')
    near(a.preBonusProfit, a.revenue - a.cogs - a.payroll - a.ops.periodExpense, id + ' pre-bonus profit')
    near(a.opCash, a.revenue - a.ops.fixedCash - a.ops.variableCash - a.ops.researchCash - a.payroll - a.bonusPaid, id + ' operating cash')
    if (c.id === 'sasung') {
      assert.equal(c.org.awards.length, Math.floor((q + 1) / 4))
      if (q % 4 === 3) {
        const yearProfit = after.history.slice(-4).reduce((n, past) => n + past.accounts.sasung.preBonusProfit, 0)
        near(c.org.awards.at(-1).profitBeforeBonus, yearProfit, 'annual performance')
        near(c.org.awards.at(-1).awarded, a.bonusExpense, 'annual expense')
      } else near(a.bonusExpense, 0, 'off-cycle compensation')
    }
    near(a.operatingProfit, a.preBonusProfit - a.bonusExpense, id + ' net operating profit')
    near(a.revenue, m.revenues[id], id + ' group revenue')
  }
  for (const p of PRODUCTS) {
    validAmount(m.inventory[p], 'industry inventory ' + p)
    validAmount(m.prices[p], 'ASP ' + p)
    assert.ok(m.sold[p] <= m.offered[p] + 1e-7 && m.sold[p] <= m.demand[p] + 1e-7)
    equalMaterial(m.brandSales.kynix[p] + m.brandSales.liquidigm[p], m.sales.kynix[p], 'subsidiary allocation ' + p)
    equalMaterial(Object.values(m.brandSales).reduce((n, s) => n + s[p], 0), m.sold[p], 'group sales ' + p)
    const totalValue = Object.values(m.byProductRevenue).reduce((n, x) => n + x[p], 0)
    if (m.sold[p] > 1e-8) near(m.prices[p] * m.sold[p], totalValue, 'weighted ASP')
  }
  for (const [id, threshold] of [['hmtc', 8], ['gxmt', 16]]) {
    if (q < threshold) for (const p of PRODUCTS) equalMaterial(m.sales[id][p], 0, id + ' pre-entry')
  }
  if (after.status === 'insolvent') assert.ok(after.reason && after.reason.trim().length)
  return { material, numeric }
}
