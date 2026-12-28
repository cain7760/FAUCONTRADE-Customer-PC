import { CFB, read, utils, write } from 'xlsx'
import { choices, fields, isNumericField, maxRows } from './batchOrder.js'

// SheetJS 社区版不写对齐和填充。两张表共用以下单元格格式，序号对应 cellXfs。
function templateStyles() {
  const xf = (align, format = 0, fill = 0, font = 0) =>
    '<xf xfId="0" fontId="' + font + '" fillId="' + fill + '" borderId="1" numFmtId="' + format +
    '" applyAlignment="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1">' +
    '<alignment horizontal="' + align + '" vertical="center" indent="1"/></xf>'
  const formats = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    xf('left', 0, 2, 1), xf('right', 0, 2, 1), xf('left'), xf('left', 49), xf('left', 164),
    xf('right', 165, 3), xf('right', 3, 3), xf('right', 4, 3), xf('left', 0, 4, 2),
  ]
  const fill = rgb => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>'
  const font = (rgb, bold) => '<font><name val="Microsoft YaHei"/><sz val="10"/><color rgb="FF' + rgb + '"/>' + (bold ? '<b/>' : '') + '</font>'
  return '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="hh:mm"/><numFmt numFmtId="165" formatCode="#,##0.00####"/></numFmts>' +
    '<fonts count="3">' + font('24272C') + font('FFFFFF', true) + font('795B1A', true) + '</fonts>' +
    '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    fill('292F39') + fill('F4F7FB') + fill('FBF4E4') + '</fills>' +
    '<borders count="2"><border/><border>' +
    ['left', 'right', 'top', 'bottom'].map(side => `<${side} style="thin"><color rgb="FFCBD2DC"/></${side}>`).join('') +
    '</border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="' + formats.length + '">' + formats.join('') + '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
}

function styleSheet(xml, examples = false) {
  const view = '<sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>'
  const styles = { code: 4, start: 5, end: 5, price: 6, quantity: 7, amount: 8, participation: 7 }
  return xml.replace(/<sheetView [^>]*\/>/, view)
    .replace(/<c r="([A-K])(\d+)"([^>]*)>/g, (_, col, row, attrs) => {
      const [key] = fields[col.charCodeAt(0) - 65]
      if (examples && Number(row) >= 5 && col === 'A') return '<c r="A' + row + '" s="9"' + attrs + '>'
      const style = row === '1' ? (isNumericField(key) ? 2 : 1) : (styles[key] || 3)
      return '<c r="' + col + row + '" s="' + style + '"' + attrs.replace(/ s="\d+"/, '') + '>'
    })
}

function updateXml(zip, path, transform) {
  const file = CFB.find(zip, '/xl/' + path)
  file.content = new TextEncoder().encode(transform(new TextDecoder().decode(file.content)))
  file.size = file.content.length
}

export function orderTemplate(accounts) {
  const book = utils.book_new()
  const headers = fields.map(([, label]) => label)
  const blank = headers.map(() => '')
  const sheet = utils.aoa_to_sheet([headers, ...Array(maxRows).fill(blank)])
  sheet['!cols'] = [20, 16, 15, 16, 16, 18, 14, 14, 18, 18, 23].map(wch => ({ wch }))
  sheet['!rows'] = Array.from({ length: maxRows + 1 }, (_, i) => ({ hpt: i ? 21 : 29 }))
  const account = accounts[0]?.id || ''
  const examples = utils.aoa_to_sheet([
    headers,
    [account, '000001', '限价', 11.78, 100, '', '买入', 'DMA', '', '', ''],
    [account, '600036', '市价', '', '', 10000, '买入', 'POV', '14:00', '14:45', 15],
    [],
    ['填写说明', '仅导入「填写页」，每行一笔系统单。示例仅供参考，请按当前时间和账户填写。'],
    ['交易账户', '从下拉列表选择本人账户编号。标的代码保留前导零，港股仅限价。'],
    ['委托价格', '限价必填正数，市价留空。'],
    ['数量与金额', '只填一项。数量单位为股，须为整手。金额按委托价或当前价向下换算到整手。'],
    ['交易方向', '买入、卖出'],
    ['策略类型', 'DMA 不填时间和占比。POV、TWAP、VWAP 填写市场成交占比。'],
    ['策略时间', '24 小时制 HH:MM，开始或停止留空时按单笔规则取当前时间或收盘时间。'],
    ['市场成交占比', '填 1 至 25 的整数，如 15 表示 15%。'],
  ])
  examples['!cols'] = sheet['!cols']
  examples['!rows'] = sheet['!rows'].slice(0, 12)
  examples['!merges'] = Array.from({ length: 8 }, (_, i) => utils.decode_range('B' + (i + 5) + ':K' + (i + 5)))
  utils.book_append_sheet(book, sheet, '填写页')
  utils.book_append_sheet(book, examples, '说明范例')
  // SheetJS 社区版不写下拉校验。仅补充第一张表的标准 Excel 列表校验。
  const bytes = write(book, { type: 'array', bookType: 'xlsx' })
  const zip = CFB.read(new Uint8Array(bytes), { type: 'array' })
  updateXml(zip, 'styles.xml', templateStyles)
  const lists = { A: accounts.map(item => item.id), C: choices.type, G: choices.side, H: choices.algorithm }
  const rules = Object.entries(lists).filter(([, list]) => list.length).map(([col, list]) =>
    '<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="' + col + '2:' + col + (maxRows + 1) +
    '"><formula1>"' + list.join(',') + '"</formula1></dataValidation>')
  const validation = '<dataValidations count="' + rules.length + '">' + rules.join('') + '</dataValidations>'
  updateXml(zip, 'worksheets/sheet1.xml', xml => styleSheet(xml).replace('</sheetData>', '</sheetData>' + validation))
  updateXml(zip, 'worksheets/sheet2.xml', xml => styleSheet(xml, true))
  return new Uint8Array(CFB.write(zip, { fileType: 'zip', type: 'array', compression: true }))
}

function cellText(key, cell) {
  if (cell?.f) return '=' + cell.f
  const value = cell?.v
  if (typeof value === 'number') {
    if (key === 'start' || key === 'end') {
      const minutes = Math.round(value * 1440)
      if (value >= 0 && value < 1 && Math.abs(minutes - value * 1440) < 1e-7) {
        return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':')
      }
    }
    if (key === 'participation' && cell.z?.includes('%')) return String(Number((value * 100).toFixed(10)))
    if (key === 'code' && /^\d{5,6}$/.test(cell.w)) return cell.w
  }
  return String(value ?? '').trim()
}

export function readOrders(buffer) {
  const opts = { type: 'array', cellNF: true, sheetRows: maxRows + 2 }
  const { SheetNames } = read(buffer, { ...opts, bookSheets: true })
  // 兼容旧版模板，即使调整标签顺序也不读取范例。
  const name = SheetNames.includes('填写页') ? '填写页' : SheetNames.find(n => /^sheet1$/i.test(n))
  if (!name) throw new Error('缺少「填写页」，请使用下载的模板')
  const sheet = read(buffer, { ...opts, sheets: [name] }).Sheets[name]
  if (!sheet?.['!ref']) throw new Error('工作表为空，请在「填写页」录入订单')
  const range = utils.decode_range(sheet['!fullref'] || sheet['!ref'])
  if (range.e.r > maxRows) throw new Error('每次最多导入 ' + maxRows + ' 行')
  const clean = value => String(value ?? '').replace(/\s/g, '').replace('（', '(').replace('）', ')')
  const headers = Array.from({ length: range.e.c + 1 }, (_, c) => clean(sheet[utils.encode_cell({ r: 0, c })]?.v))
  const columns = fields.map(([key, label]) => {
    const col = headers.indexOf(clean(label))
    if (col < 0 || headers.lastIndexOf(clean(label)) !== col) throw new Error('模板字段「' + label + '」缺失或重复')
    return [key, utils.encode_col(col)]
  })
  const rows = []
  for (let line = 2; line <= range.e.r + 1; line++) {
    const values = Object.fromEntries(columns.map(([key, col]) => [key, cellText(key, sheet[col + line])]))
    if (Object.values(values).some(Boolean)) rows.push({ ...values, line })
  }
  if (!rows.length) throw new Error('「填写页」中没有订单，请填写后重新上传')
  return rows
}
