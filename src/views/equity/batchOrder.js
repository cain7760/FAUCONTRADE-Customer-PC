import { orderTypeError } from './orderMarketRules.js'
import { povOrderTimeError, povParametersError, resolvePovExecutionTime } from '../../domain/orders/povSchedule.js'
import { executionDurationMinutes } from '../../domain/orders/executionSchedule.js'

export const maxRows = 500
export const isNumericField = key => ['price', 'quantity', 'amount', 'participation'].includes(key)
export const fields = [
  ['account', '交易账户', 168], ['code', '标的代码', 96], ['type', '委托类型', 92],
  ['price', '委托价格', 92], ['quantity', '委托数量', 96], ['amount', '委托金额', 108],
  ['side', '交易方向', 92], ['algorithm', '策略类型', 94],
  ['start', '策略开始时间', 104], ['end', '策略停止时间', 104], ['participation', '市场成交占比（%）', 134],
]
export const choices = { type: ['市价', '限价'], side: ['买入', '卖出'], algorithm: ['POV', 'DMA', 'TWAP', 'VWAP'] }

export function findInstrument(code, instruments) {
  const match = /^(\d{1,6})(?:\.?(SZ|SH|HK))?$/.exec(code.toUpperCase())
  if (!match) return
  const [, digits, market] = match
  const exact = instruments.find(item => item.code === digits && (!market || item.market === market))
  if (exact) return exact
  const matches = instruments.filter(item => (!market || item.market === market) &&
    item.code === digits.padStart(item.market === 'HK' ? 5 : 6, '0'))
  if (matches.length === 1) return matches[0]
}

const positive = value => /^\d+(\.\d+)?$/.test(value) && Number(value) > 0 && Number(value) <= Number.MAX_SAFE_INTEGER
export const isTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

export function checkOrder(row, { accounts, instruments, positions }, now = new Date()) {
  const errors = {}
  const account = accounts.find(item => row.account === item.id)
  const symbol = findInstrument(row.code, instruments)
  if (!account) errors.account = '请选择本人的交易账户'
  if (!symbol) errors.code = '请填写有效的标的代码'
  for (const [key, label] of fields) {
    if (choices[key] && !choices[key].includes(row[key])) errors[key] = '请选择' + label
  }
  const type = row.type === '市价' ? 'market' : 'limit'
  const typeError = orderTypeError(type, symbol)
  if (typeError) errors.type = typeError
  if (type === 'market' && row.price) errors.price = '市价单不能填写委托价格'
  if (type === 'limit' && !positive(row.price)) errors.price = '限价单须填写大于 0 的委托价格'
  const price = type === 'market' ? symbol?.price : Number(row.price)
  const lot = symbol?.lotSize || 100
  const quantity = row.amount ? Math.floor(Number(row.amount) / price / lot) * lot : Number(row.quantity)
  if (!!row.quantity === !!row.amount) {
    errors.quantity = errors.amount = '委托数量和委托金额必须且只能填写一个'
  } else if (row.quantity && (!/^\d+$/.test(row.quantity) || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity % lot)) {
    errors.quantity = '委托数量须为 ' + lot + ' 股的正整数倍'
  } else if (row.amount && !positive(row.amount)) {
    errors.amount = '委托金额须大于 0'
  } else if (row.amount && price > 0 && (!Number.isSafeInteger(quantity) || quantity < lot)) {
    errors.amount = '委托金额无法换算为有效的整手数量'
  }
  const position = positions.find(item => item.account === account?.id && item.code === symbol?.code)
  const available = position?.available ?? 0
  const estimate = price * quantity
  const sizeKey = row.amount ? 'amount' : 'quantity'
  if (!errors[sizeKey] && !errors.price && account && symbol) {
    if (row.side === '买入' && estimate > account.cash) errors[sizeKey] = '账户可用资金不足'
    if (row.side === '卖出' && quantity > available) errors[sizeKey] = '超出最大可卖数量'
  }
  let algorithmParams
  if (row.algorithm === 'DMA') {
    for (const key of ['start', 'end', 'participation']) if (row[key]) errors[key] = 'DMA 无需填写策略时间和市场成交占比'
  } else if (!errors.algorithm) {
    for (const key of ['start', 'end']) {
      if (row[key] && !isTime(row[key])) errors[key] = '策略时间须为 HH:MM，不含秒'
    }
    if (isTime(row.start) && isTime(row.end) && row.end <= row.start) errors.end = '结束时间须晚于开始时间'
    const participation = Number(row.participation.replace(/%$/, ''))
    if (!/^\d+%?$/.test(row.participation) || participation < 1 || participation > 25) errors.participation = '市场成交占比须为 1%–25% 的整数'
    if (symbol && !errors.start && !errors.end && !errors.participation) {
      const range = [row.start, row.end]
      const error = povParametersError(symbol, { executionTime: range, participation }, now)
      const executionTime = resolvePovExecutionTime(symbol, range, now)
      const [start, end] = executionTime
      if (error) errors.start = error
      else if (!start || !end || start >= end) errors.end = '停止时间须晚于开始时间'
      const duration = executionDurationMinutes(symbol, executionTime.map(t => t?.slice(0, 5)), now, true, true)
      algorithmParams = { executionTime, participation, hours: Math.floor(duration / 60), minutes: duration % 60 }
    }
  }
  const cutoff = symbol && povOrderTimeError({ ...symbol, algorithm: row.algorithm, executionType: 'lowTouch' }, now)
  if (cutoff) errors.algorithm = cutoff
  if (Object.keys(errors).length) return { errors, symbol }
  const currency = symbol.currency || (symbol.market === 'HK' ? 'HKD' : 'CNY')
  const order = {
    account: account.id, accountLabel: account.id + ' - ' + account.name,
    code: symbol.code, name: symbol.name, market: symbol.market, currency, lotSize: lot,
    type, quantity, price: type === 'market' ? null : price, estimate, inputAmount: row.amount ? Number(row.amount) : null,
    side: row.side === '买入' ? 'buy' : 'sell', executionType: 'lowTouch', isManual: false,
    algorithm: row.algorithm, ...(algorithmParams ? { algorithmParams } : {}),
    status: '待报', runStatus: '正常', openClose: '开', filledQuantity: 0, filledPrice: null, note: '',
    attribute: row.type + '·' + (row.amount ? '金额' : '数量'), orderValueNumber: Number(row.amount || quantity),
    orderValue: row.amount ? Number(row.amount).toFixed(2) + ' ' + currency : quantity.toLocaleString('en-US') + ' 股',
  }
  return { errors, symbol, order, account, available, position }
}

// 资金和可卖数量只累计本次勾选的行，不能逐行重复使用同一份余额。
export function checkSelection(rows, context, now = new Date()) {
  const totals = new Map()
  return rows.map(row => {
    const result = checkOrder(row, context, now)
    const { order, account, available } = result
    if (!order || !row.checked) return result
    const buy = order.side === 'buy'
    const key = buy ? account.id : account.id + ':' + order.code
    const total = (totals.get(key) || 0) + (buy ? order.estimate : order.quantity)
    totals.set(key, total)
    if (total > (buy ? account.cash : available)) {
      result.errors[row.amount ? 'amount' : 'quantity'] = buy ? '勾选订单合计超出可用资金' : '勾选订单合计超出可卖数量'
      result.order = null
    }
    return result
  })
}
