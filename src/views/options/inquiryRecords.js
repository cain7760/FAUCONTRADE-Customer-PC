import { downloadXls } from '../../utils/downloadXls.js'
import { inquiryStatusLabel, matchesInquiryFilter } from './inquiryModel.js'

const structure = item => `${item.strike}${item.direction === 'call' ? 'C' : 'P'}`
export const formatInquiryDateTime = value => new Date(value).toLocaleString('zh-CN', { hour12: false })

export function filterInquiryRecords(items, filters, onlyBest = false) {
  const text = filters.symbol.trim().toLowerCase()
  const [start, end] = filters.dates ?? []
  const matchingTerms = entry => ['knockout', 'exercise', 'dividend'].every(key => matchesInquiryFilter(entry[key], filters[key]))
  return items.flatMap(item => {
    if (text && !`${item.name}${item.code}`.toLowerCase().includes(text)) return []
    if (filters.direction && filters.direction !== item.direction) return []
    const date = new Date(item.createdAt).toLocaleDateString('sv-SE')
    if (start && end && (date < start || date > end)) return []
    if (!matchesInquiryFilter(structure(item), filters.structure) || !matchesInquiryFilter(item.tenor, filters.tenor)) return []
    if (item.status !== 'quoted') return matchingTerms(item) ? [item] : []
    const quotes = item.quotes.filter(quote => (!onlyBest || quote.isBest) && matchingTerms(quote))
    return quotes.length ? [{ ...item, quotes }] : []
  })
}

export function exportInquiryRecords(filename, items) {
  const header = ['证券名称', '证券代码', '结构', '期限', '询价规模(万)', '报价(%)', '参考名义本金(万)', '敲出规则', '最快行权日', '分红规则', '结算币种', '询价状态', '询价时间']
  const records = items.flatMap(item => (item.status === 'quoted' ? item.quotes : [null]).map(quote => [
    item.name, item.code, structure(item), item.tenor, item.size,
    quote?.rate ?? '', quote?.capacity ?? '', quote?.knockout ?? item.knockout, quote?.exercise ?? item.exercise,
    quote?.dividend ?? item.dividend, item.currency, inquiryStatusLabel(item), formatInquiryDateTime(item.createdAt),
  ]))
  return downloadXls(filename, header, records)
}
