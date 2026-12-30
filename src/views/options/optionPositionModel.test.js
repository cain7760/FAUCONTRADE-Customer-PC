import test from 'node:test'
import assert from 'node:assert/strict'
import { closeDemoOptionPosition, createDemoOptionPositions, referenceOptionValuation, refreshOptionPrices } from './optionPositionModel.js'

const call = {
  type: '香草看涨', structure: '95C', strikeFactor: 95, participation: 100,
  initialPrice: 100, closingPrice: 80, marketPrice: 105, principal: 2000000, remainingPrincipal: 500000,
}

test('实值按当前市价和剩余名义本金估值，平值和虚值为零', () => {
  assert.equal(referenceOptionValuation(call), 50000)
  assert.equal(referenceOptionValuation({ ...call, marketPrice: 95 }), 0)
  assert.equal(referenceOptionValuation({ ...call, marketPrice: 90 }), 0)
  assert.equal(referenceOptionValuation({ ...call, marketPrice: null }), null)
  assert.equal(referenceOptionValuation({ ...call, initialPrice: 0 }), null)
})

test('看跌和 9070 结构不使用香草看涨估值公式', () => {
  assert.equal(referenceOptionValuation({ ...call, type: '香草看跌', structure: '95P' }), null)
  assert.equal(referenceOptionValuation({ ...call, structure: '9070', strikeFactor: 90, participation: 70 }), null)
})

test('演示持仓仅保留普通香草看涨，部分平仓后用剩余本金重新估值', () => {
  const rows = createDemoOptionPositions('trading')
  assert.ok(rows.every(row => row.type === '香草看涨' && row.participation === 100))
  const bank = rows.find(row => row.code === '600036')
  assert.equal(bank.valuation, 102573.18)
  const [remaining] = closeDemoOptionPosition([bank], bank.id, 1500000)
  assert.equal(remaining.valuation, 41029.27)
})

test('各市场按各自收盘时点切换市价和估值，午休保留行情快照', () => {
  const at = time => new Date('2026-12-29T' + time + '+08:00')
  const rows = ['SZ', 'HK'].map(market => ({ ...call, market, intradayPrice: 105 }))
  for (const [time, expected] of [
    ['09:29:59', [80, 80]], ['09:30:00', [105, 105]], ['12:30:00', [105, 105]],
    ['15:00:00', [80, 105]], ['16:10:00', [80, 80]],
  ]) {
    refreshOptionPrices(rows, null, at(time))
    assert.deepEqual(rows.map(row => row.marketPrice), expected)
    assert.deepEqual(rows.map(row => row.valuation), expected.map(price => price === 105 ? 50000 : 0))
  }
})

test('演示切换盘中和盘后时，盈亏平衡价仍使用合约行权价，估值使用行权价格系数', () => {
  const rows = createDemoOptionPositions('trading')
  const row = rows.find(item => item.code === '600036')
  assert.equal(row.strikePrice, 40.24)
  assert.equal(row.breakEvenPrice.toFixed(2), '42.82')
  assert.equal(row.valuation, 102573.18)
  refreshOptionPrices(rows, 'non-trading')
  assert.equal(row.marketPrice, 42)
  assert.equal(row.valuation, 103753.54)
  assert.equal(row.breakEvenPrice.toFixed(2), '42.82')
})
