import { orderTradingSession } from '../../domain/orders/marketSession.js'
import { instruments } from './inquiryModel.js'

// 合约字段、盘中行情和收盘价均为演示数据。
const demoContracts = [
  // code, months, start, expiry, principal, remaining, strike factor, participation, initial, strike price, premium %, intraday, close, rules
  ['000001', '1M', '2026-11-24', '2026-12-24', 10000000, 8000000, 100, 100, 11.72, 11.72, 5.20, 11.96, 11.90, 'T+1 / 协商敲出 / 分红调整'],
  ['00700', '3M', '2026-11-12', '2027-02-12', 20000000, 20000000, 100, 100, 618.00, 618.00, 8.15, 631.50, 630.00, 'T+1 / 5连板 / 分红调整'],
  ['600036', '2M', '2026-11-20', '2027-01-20', 5000000, 2500000, 95, 100, 42.36, 40.24, 6.10, 41.98, 42.00, 'T+1 / 无要求 / 分红调整'],
  ['002594', '3M', '2026-11-17', '2027-02-17', 7500000, 6000000, 103, 100, 94.80, 97.64, 7.20, 96.24, 96.00, 'T+1 / 5连板 / 无要求'],
  ['600519', '6M', '2026-11-09', '2027-05-09', 15000000, 10000000, 90, 100, 1456.00, 1310.40, 8.00, 1432.60, 1430.00, 'T+1 / 协商敲出 / 无要求'],
  ['03690', '1M', '2026-11-19', '2026-12-19', 4000000, 4000000, 105, 100, 102.40, 107.52, 5.90, 98.90, 99.00, 'T+1 / 5连板 / 分红调整'],
]

export function referenceOptionValuation(position) {
  const { type, structure, marketPrice, initialPrice, strikeFactor, participation, remainingPrincipal } = position
  // 只计算单一行权价的香草看涨，排除 9070 等特殊结构和看跌期权。
  if (type !== '香草看涨' || structure !== `${strikeFactor}C`) return null
  if (![marketPrice, initialPrice, strikeFactor, participation, remainingPrincipal].every(Number.isFinite)
    || initialPrice <= 0 || marketPrice < 0 || participation < 0 || remainingPrincipal < 0) return null

  const intrinsic = Math.max(marketPrice / initialPrice - strikeFactor / 100, 0)
  return Math.round(intrinsic * (participation / 100) * remainingPrincipal * 100) / 100
}

export function refreshOptionPrices(rows, mode, now = new Date()) {
  for (const row of rows) {
    const session = orderTradingSession(row, now)
    // 午休保留上午的行情快照。盘前、周末和收盘后展示最近收盘价。
    const intraday = mode ? mode === 'trading' : session?.windows.length > 0
      && session.time >= session.windows[0][0] && session.time < session.close
    row.marketPrice = intraday ? row.intradayPrice : row.closingPrice
    row.valuation = referenceOptionValuation(row)
  }
}

export function createDemoOptionPositions(mode, now) {
  const rows = demoContracts.map(([code, tenor, startDate, expiryDate, principal, remainingPrincipal, strikeFactor, participation, initialPrice, strikePrice, premiumRate, intradayPrice, closingPrice, rules]) => {
    return {
      ...instruments.find(instrument => instrument.code === code),
      id: `demo-position-${code}`,
      type: '香草看涨',
      contractStatus: '存续',
      confirmationNo: `DEMO-OPT-${code}`,
      confirmationPath: `confirmations/options/demo-position-${code}.pdf`,
      tenor,
      structure: `${strikeFactor}C`,
      startDate,
      expiryDate,
      principal,
      remainingPrincipal,
      strikeFactor,
      participation,
      initialPrice,
      strikePrice,
      premiumRate,
      // 期权费率和参与率都以百分数存储，直接相除。
      breakEvenPrice: participation > 0 ? strikePrice + premiumRate * initialPrice / participation : null,
      intradayPrice,
      closingPrice,
      rules,
    }
  })
  refreshOptionPrices(rows, mode, now)
  return rows
}

export function closeDemoOptionPosition(rows, id, amount) {
  const position = rows.find(row => row.id === id)
  if (!position || !Number.isFinite(amount) || amount <= 0 || amount > position.remainingPrincipal) return null

  const remainingPrincipal = Math.round((position.remainingPrincipal - amount) * 100) / 100
  if (remainingPrincipal === 0) return rows.filter(row => row.id !== id)

  const updated = { ...position, remainingPrincipal }
  updated.valuation = referenceOptionValuation(updated)
  return rows.map(row => row.id === id ? updated : row)
}
