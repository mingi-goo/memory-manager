import assert from 'node:assert/strict'

export const PRODUCTS = ['DRAM', 'HBM', 'NAND']

export function near(actual, expected, label = 'value') {
  const tolerance = 1e-7 * Math.max(1, Math.abs(expected), Math.abs(actual))
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} != ${expected} (tolerance ${tolerance})`)
}

export function nonnegative(actual, label) {
  assert.ok(Number.isFinite(actual) && actual >= -1e-8, `${label}: ${actual}`)
}

export function finiteTree(value, path = 'value') {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path}: ${value}`)
  else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) finiteTree(entry, `${path}.${key}`)
  }
}

export function minMaxTracker() {
  const fields = new Map()
  return {
    observe(name, value) {
      assert.ok(Number.isFinite(value), `${name}: ${value}`)
      const field = fields.get(name)
      if (!field) fields.set(name, [value, value])
      else {
        field[0] = Math.min(field[0], value)
        field[1] = Math.max(field[1], value)
      }
    },
    result() {
      return Object.fromEntries([...fields].map(([key, range]) => [
        key, range.map(reportNumber)
      ]))
    }
  }
}

export function reportNumber(value) {
  return Number(value.toFixed(4))
}
