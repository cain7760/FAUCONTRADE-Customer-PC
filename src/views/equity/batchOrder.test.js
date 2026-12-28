import test from 'node:test'
import assert from 'node:assert/strict'
import { CFB, read, utils, write } from 'xlsx'
import { checkOrder, checkSelection, fields } from './batchOrder.js'
import { orderTemplate, readOrders } from './batchOrderExcel.js'

const now = new Date('2026-12-24T10:00:00+08:00')
const accounts = [{ id: 'A1', email: 'kevin.zhang@example.com', name: '自营', cash: 1500 }]
const context = {
  accounts,
  instruments: [{ code: '000001', market: 'SZ', price: 10 }, { code: '00700', market: 'HK', price: 300 }],
  positions: [{ code: '000001', account: 'A1', available: 100 }],
}
const draft = { checked: true, account: 'A1', code: '000001', type: '限价', price: '10', quantity: '100',
  amount: '', side: '买入', algorithm: 'DMA', start: '', end: '', participation: '' }
const check = patch => checkOrder({ ...draft, ...patch }, context, now)

test('批量交易账户以面板传入的下单账户列表为准', () => {
  assert.equal(check({ account: 'A1' }).order.account, 'A1')
  assert.ok(check({ account: 'B2' }).errors.account)
})

test('下载模板含填写和范例两张表，第一张表提供下拉且不带示例订单', () => {
  const bytes = orderTemplate(accounts)
  const wb = read(bytes, { type: 'array' })
  assert.deepEqual(wb.SheetNames, ['填写页', '说明范例'])
  assert.equal(wb.Sheets.说明范例.B2.v, '000001')
  assert.throws(() => readOrders(bytes), /没有订单/)
  const xml = new TextDecoder().decode(CFB.find(CFB.read(bytes, { type: 'array' }), 'sheet1.xml').content)
  assert.match(xml, /state="frozen"/)
  assert.match(xml, /r="B2" s="4"/)
  assert.match(xml, /r="D501" s="6"/)
  assert.match(xml, /市价,限价/)
  assert.match(xml, /A2:A501/)
  assert.match(xml, /POV,DMA,TWAP,VWAP/)
})

test('调整工作表顺序不导入说明范例，缺少填写页时拒绝导入', () => {
  const wb = utils.book_new()
  const sheet = code => utils.aoa_to_sheet([fields.map(([, label]) => label), ['A1', code]])
  const parse = () => readOrders(write(wb, { type: 'array', bookType: 'xlsx' }))
  utils.book_append_sheet(wb, sheet('600036'), '说明范例')
  assert.throws(parse, /缺少「填写页」/)
  utils.book_append_sheet(wb, sheet('000001'), '填写页')
  assert.deepEqual(parse().map(row => row.code), ['000001'])
})

for (const bookType of ['xls', 'xlsx']) {
  test(bookType + ' 只读 Sheet1，正确解析 Excel 时间和百分数，保留原行号', () => {
    const wb = utils.book_new()
    const sheet = utils.aoa_to_sheet([fields.map(([, label]) => label), [],
      ['A1', '000001', '市价', '', 100, '', '买入', 'POV', 0.5, 13 / 24, 0.15]])
    sheet.K3.z = '0%'
    utils.book_append_sheet(wb, sheet, 'Sheet1')
    utils.book_append_sheet(wb, sheet, 'Sheet2')
    const rows = readOrders(write(wb, { bookType, type: 'array' }))
    assert.equal(rows.length, 1)
    assert.deepEqual([rows[0].line, rows[0].start, rows[0].end, rows[0].participation], [3, '12:00', '13:00', '15'])
    assert.equal(check(rows[0]).order.price, null)
  })
}

test('市价禁止填价，限价必填价，数量和金额严格二选一', () => {
  assert.ok(check({ type: '市价' }).errors.price)
  assert.ok(check({ price: '' }).errors.price)
  assert.ok(check({ type: '市价', price: '', code: '00700' }).errors.type)
  assert.ok(check({ amount: '1000' }).errors.amount)
  assert.ok(check({ quantity: '' }).errors.quantity)
  assert.ok(check({ quantity: '15' }).errors.quantity)
  assert.equal(check({ amount: '1234', quantity: '' }).order.quantity, 100)
})

test('策略时间限时分，检查先后顺序和市场成交占比', () => {
  const params = { start: '11:00', end: '13:00', participation: '10', algorithm: 'POV' }
  assert.ok(check({ ...params, start: '11:00:00' }).errors.start)
  assert.ok(check({ ...params, start: '12:60' }).errors.start)
  for (const end of ['10:59', '11:00']) {
    assert.equal(check({ ...params, end, participation: '', code: '' }).errors.end, '结束时间须晚于开始时间')
    assert.ok(check({ ...params, end }).errors.end)
  }
  assert.ok(check({ ...params, end: '11:01' }).order)
  assert.ok(check({ ...params, participation: '26' }).errors.participation)
  assert.equal(check({ ...params, algorithm: 'TWAP' }).order.algorithmParams.participation, 10)
  assert.equal(check({ ...params, algorithm: 'VWAP' }).order.algorithm, 'VWAP')
})

test('只对勾选行合计资金与可卖持仓，取消勾选后恢复', () => {
  for (const side of ['买入', '卖出']) {
    const row = { ...draft, side }
    assert.ok(checkSelection([row, row], context, now)[1].errors.quantity)
    assert.ok(checkSelection([{ ...row, checked: false }, row], context, now)[1].order)
  }
})
