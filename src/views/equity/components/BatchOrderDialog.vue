<script setup>
import { computed, inject, nextTick, ref } from 'vue'
import { Document, Download, UploadFilled, Plus } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import BaseDialog from '../../../components/BaseDialog.vue'
import DialogActions from '../../../components/DialogActions.vue'
import OutlineActionButton from '../../../components/OutlineActionButton.vue'
import BatchOrderTime from './BatchOrderTime.vue'
import TradingTable from '../../../components/trading/TradingTable.vue'
import { tradingTimeErrorKey } from '../../../composables/useTradingTime.js'
import { marketInstruments } from '../variantData'
import { choices, fields, findInstrument, isNumericField, maxRows, checkOrder, checkSelection } from '../batchOrder.js'
import { orderTemplate, readOrders } from '../batchOrderExcel.js'

const props = defineProps({ accounts: Array, accountId: String, algorithm: String, positions: Array, paused: Boolean, acceptOrder: Function })
const emit = defineEmits(['close'])
const tradingTimeError = inject(tradingTimeErrorKey, () => '')
const fileInput = ref(null)
const table = ref(null)
const filename = ref('')
const rows = ref([])
const reading = ref(false)
const submitting = ref(false)
const dragging = ref(false)
const confirming = ref(false)
const page = ref(1)
const pageSize = 30
let nextId = 1

const selected = computed(() => rows.value.filter(row => row.checked))
const buyCount = computed(() => selected.value.filter(row => row.side === '买入').length)
const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const checkedAt = ref(new Date())
const validatedRows = computed(() => selected.value.filter(row => row.validated))
function setChecked(row, checked) {
  row.checked = checked
  if (!checked) row.validated = false
}
const results = computed(() => {
  const context = { accounts: props.accounts, positions: props.positions, instruments: marketInstruments }
  const checked = checkSelection(validatedRows.value, context, checkedAt.value)
  const byId = new Map(validatedRows.value.map((row, index) => [row.id, checked[index]]))
  // 导入预览只做单行提示，勾选订单的合计校验仍在提交时执行。
  for (const row of pageRows.value) {
    if (row.imported && !row.validated) byId.set(row.id, checkOrder(row, context, checkedAt.value))
  }
  return byId
})
const firstInvalidRow = computed(() => validatedRows.value.find(row => !results.value.get(row.id).order))
function symbolFor(row) {
  return results.value.get(row.id)?.symbol ?? findInstrument(row.code, marketInstruments)
}
function submissionError() {
  if (props.paused) return '系统已中断，暂不能下单'
  if (!props.accounts.length) return '当前登录人没有匹配的交易账户'
  if (!rows.value.length) return '请先上传文件或添加订单'
  if (!selected.value.length) return '请勾选需要提交的订单'
  checkedAt.value = new Date()
  for (const row of selected.value) row.validated = true
  const problem = firstInvalidRow.value
  if (problem) {
    goTo(Math.floor(rows.value.indexOf(problem) / pageSize) + 1)
    return '第 ' + problem.line + ' 行：' + reason(problem)
  }
  return tradingTimeError()
}
function reason(row) {
  return [...new Set(Object.values(results.value.get(row.id)?.errors || {}))].join('，')
}
function download() {
  const url = URL.createObjectURL(new Blob([orderTemplate(props.accounts)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }))
  const link = document.createElement('a')
  link.href = url
  link.download = '权益批量下单模板.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function goTo(n) {
  page.value = n
  nextTick(() => table.value?.setScrollTop(0))
}
async function upload(file) {
  dragging.value = false
  if (!file || reading.value || confirming.value) return
  fileInput.value.value = ''
  if (!/\.xlsx?$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    ElMessage.warning('请上传不超过 5MB 的 .xls 或 .xlsx 文件')
    return
  }
  reading.value = true
  try {
    const data = readOrders(await file.arrayBuffer())
    checkedAt.value = new Date()
    rows.value = data.map(row => ({ ...row, imported: true, checked: false, id: nextId++ }))
    filename.value = file.name
    goTo(1)
  } catch (error) {
    ElMessage.error(/[\u4e00-\u9fff]/.test(error.message) ? error.message : '文件无法读取，请使用下载的 Excel 模板')
  } finally {
    reading.value = false
  }
}
function add() {
  const row = Object.fromEntries(fields.map(([key]) => [key, '']))
  const line = rows.value.length ? rows.value.at(-1).line + 1 : 2
  rows.value.push({ ...row, id: nextId++, checked: false, line, account: props.accountId || '', type: '限价', algorithm: props.algorithm || '' })
  goTo(Math.ceil(rows.value.length / pageSize))
  nextTick(() => table.value?.setScrollTop(Number.MAX_SAFE_INTEGER))
}
function remove(ids) {
  rows.value = rows.value.filter(row => !ids.has(row.id))
  if (!rows.value.length) filename.value = ''
  if (page.value > 1 && !pageRows.value.length) goTo(Math.max(1, Math.ceil(rows.value.length / pageSize)))
}
function onEnter(event, final) {
  if (event.isComposing || event.defaultPrevented) return
  if (event.repeat) {
    event.preventDefault()
    return
  }
  // 表单编辑和按钮保留原生回车行为，勾选后可直接进入确认。
  if (event.target.closest('button, a, .el-select, input:not([type="checkbox"]), textarea')) return
  event.preventDefault()
  submit(final)
}
function submit(final) {
  if (submitting.value || reading.value || final !== confirming.value) return
  const error = submissionError()
  if (error) {
    confirming.value = false
    ElMessage.warning(error)
    return
  }
  if (!final) {
    confirming.value = true
    return
  }
  submitting.value = true
  const accepted = new Set()
  const batchId = Date.now()
  const snapshots = selected.value.map(row => ({ row, ...results.value.get(row.id) }))
  try {
    for (const { row, order } of snapshots) {
      const id = batchId * 1000 + accepted.size
      const payload = { ...order, id, orderNo: 'WT' + id }
      if (!props.acceptOrder(payload)) break
      accepted.add(row.id)
    }
  } finally {
    const complete = accepted.size === snapshots.length
    remove(accepted)
    submitting.value = false
    confirming.value = false
    goTo(1)
    if (!complete) ElMessage.warning('已提交 ' + accepted.size + ' 笔，其余订单未提交，请检查')
    else ElMessage.success('已提交 ' + accepted.size + ' 笔订单')
    if (!rows.value.length) emit('close')
  }
}
</script>

<template>
  <BaseDialog :model-value="true" append-to-body align-center class="batch-order-dialog"
    title="批量下单" width="950px" @keydown.enter.exact="onEnter($event, false)"
    :close-on-click-modal="false" @update:model-value="emit('close')">
    <div class="bo-template">
      <span>上传前请按 Excel 模板填写订单，仅导入「填写页」</span>
      <a href="#" @click.prevent="download"><el-icon><Download /></el-icon>下载 Excel 模板</a>
    </div>
    <div class="bo-toolbar">
      <OutlineActionButton :disabled="reading" @click="fileInput.click()">{{ rows.length ? '重新上传' : '上传文件' }}</OutlineActionButton>
      <OutlineActionButton :disabled="reading || rows.length >= maxRows" @click="add"><el-icon><Plus /></el-icon>添加行</OutlineActionButton>
      <div v-if="rows.length" class="bo-selection">
        <span v-if="filename" class="bo-filename" :title="filename">
          <el-icon><Document /></el-icon><span>已导入文件</span>
          <span class="bo-file-name">{{ filename.slice(0, filename.lastIndexOf('.')) }}</span>
          <span>{{ filename.slice(filename.lastIndexOf('.')) }}</span>
        </span>
        <span v-if="selected.length && validatedRows.length === selected.length && !firstInvalidRow" class="bo-valid">校验通过</span>
        <el-button class="bo-bulk-delete" link type="danger" :disabled="reading || !selected.length" @click="remove(new Set(selected.map(row => row.id)))">批量删除（{{ selected.length }}）</el-button>
      </div>
    </div>
    <input ref="fileInput" type="file" accept=".xls,.xlsx" hidden aria-label="上传批量下单文件" @change="upload($event.target.files[0])">
    <button v-if="!rows.length" type="button" class="bo-drop" :class="{ dragging }" :disabled="reading"
      @click="fileInput.click()" @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent="upload($event.dataTransfer.files[0])">
      <el-icon><UploadFilled /></el-icon>
      <strong>{{ reading ? '正在读取文件…' : '点击上传，或将文件拖拽至此区域' }}</strong>
      <span>支持 .xls、.xlsx，最多 {{ maxRows }} 条，文件不超过 5MB</span>
    </button>
    <TradingTable v-else ref="table" class="bo-table" border scrollbar-always-on :data="pageRows" table-layout="fixed" height="100%" row-key="id">
      <el-table-column key="check" fixed="left" width="38" align="center">
        <template #header>
          <el-checkbox aria-label="全选全部订单" :model-value="selected.length === rows.length"
            :indeterminate="selected.length > 0 && selected.length < rows.length"
            @change="value => rows.forEach(row => setChecked(row, value))" />
        </template>
        <template #default="{ row }"><el-checkbox :model-value="row.checked" @change="setChecked(row, $event)" :aria-label="'选择第' + row.line + '行'" /></template>
      </el-table-column>
      <el-table-column prop="line" label="行号" width="46" align="center" />
      <el-table-column v-for="[key,label,width] in fields" :key="key" :label="label" :min-width="width"
        :align="isNumericField(key) ? 'right' : 'left'">
        <template #default="{ row }">
          <div class="bo-field" :class="{ invalid: row.validated && results.get(row.id)?.errors[key] }"
            :title="(row.validated && results.get(row.id)?.errors[key]) || (key === 'code' ? symbolFor(row)?.name : row[key])">
            <el-select v-if="key === 'account' || choices[key]" v-model="row[key]" :aria-label="label"
              popper-class="variant-popper" :filterable="key === 'account'" placeholder="请选择" size="small">
              <template v-if="key === 'account'">
                <el-option v-for="item in accounts" :key="item.id" :value="item.id" :label="item.id + '·' + item.name" />
              </template>
              <el-option v-for="item in choices[key]" :key="item" :value="item" :label="item" />
            </el-select>
            <BatchOrderTime v-else-if="key === 'start' || key === 'end'" :row="row" :field="key" :label="label"
              :symbol="symbolFor(row)" @apply="Object.assign(row, $event)" />
            <el-input v-else v-model.trim="row[key]" :aria-label="label" size="small" placeholder="请输入" />
          </div>
        </template>
      </el-table-column>
      <el-table-column key="actions" class-name="bo-actions" fixed="right" label="操作" width="80" align="center">
        <template #default="{ row }">
          <el-button link type="danger" @click="remove(new Set([row.id]))">删除</el-button>
          <el-tooltip v-if="reason(row)" :content="reason(row)" placement="top-end" popper-class="order-help-popper bo-error-tip">
            <span class="bo-error" tabindex="0" :aria-label="reason(row)">!</span>
          </el-tooltip>
        </template>
      </el-table-column>
    </TradingTable>
    <div class="bo-summary">
      <span v-if="rows.length">共 {{ rows.length }} 条，已选 {{ selected.length }} 条 · 横向滚动查看全部字段</span>
      <span v-else>委托数量与委托金额二选一，市价单请留空委托价格。</span>
      <el-pagination v-if="rows.length > pageSize" small layout="prev, pager, next" :pager-count="5"
        :page-size="pageSize" :current-page="page" :total="rows.length" @current-change="goTo" />
    </div>
    <template #footer>
      <DialogActions cancel-text="取消[Esc]" confirm-text="批量下单[Enter]" :loading="submitting" :confirm-disabled="reading"
        @cancel="emit('close')" @confirm="submit(false)" />
    </template>
  </BaseDialog>
  <BaseDialog v-model="confirming" append-to-body align-center destroy-on-close class="batch-order-confirm"
    title="确认批量下单" width="800px" @keydown.enter.exact="onEnter($event, true)" :close-on-click-modal="false">
    <div class="bo-review">
      <strong>将提交 {{ selected.length }} 笔系统单</strong>
      <span>买入 {{ buyCount }} 笔</span><span>卖出 {{ selected.length - buyCount }} 笔</span>
    </div>
    <TradingTable class="bo-review-table" :data="selected" row-key="id" table-layout="fixed" max-height="46vh" scrollbar-always-on>
      <el-table-column prop="line" label="行号" width="46" align="right" fixed="left" />
      <el-table-column label="交易账户 / 标的代码" min-width="128">
        <template #default="{ row }">{{ row.account }}<small>{{ results.get(row.id)?.order?.code }}</small></template>
      </el-table-column>
      <el-table-column label="交易方向" min-width="68">
        <template #default="{ row }">{{ row.side }}<small>{{ row.type }}</small></template>
      </el-table-column>
      <el-table-column label="委托价格" min-width="76" align="right">
        <template #default="{ row }">{{ row.price || '—' }}</template>
      </el-table-column>
      <el-table-column label="委托数量 / 金额" min-width="110" align="right">
        <template #default="{ row }">
          {{ results.get(row.id)?.order?.quantity.toLocaleString('en-US') }} 股
          <small v-if="row.amount">{{ row.amount }} {{ results.get(row.id)?.order?.currency }}</small>
        </template>
      </el-table-column>
      <el-table-column label="策略 / 成交占比" min-width="104">
        <template #default="{ row }">
          {{ row.algorithm }}<template v-if="row.participation"> · {{ results.get(row.id)?.order?.algorithmParams?.participation }}%</template>
          <small v-if="row.algorithm !== 'DMA'">{{ row.start || '当前' }} – {{ row.end || '收盘' }}</small>
        </template>
      </el-table-column>
    </TradingTable>
    <template #footer>
      <DialogActions cancel-text="返回修改[Esc]" confirm-text="确认下单[Enter]" :loading="submitting"
        @cancel="confirming = false" @confirm="submit(true)" />
    </template>
  </BaseDialog>
</template>

<style>
.batch-order-dialog.el-dialog {
  display: flex;
  flex-direction: column;
  height: 650px;
  max-width: calc(100vw - 32px);
  max-height: calc(100dvh - 32px);
  padding: 0;
}
.batch-order-dialog .el-dialog__header,
.batch-order-dialog .el-dialog__footer { flex-shrink: 0; }
.batch-order-dialog .el-dialog__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  padding: 16px;
  overflow: auto;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.batch-order-confirm.el-dialog { padding: 0; max-width: calc(100vw - 32px); }
.batch-order-confirm .el-dialog__body { padding: 16px; font-size: 12px; color: var(--el-text-color-regular); }
.bo-template, .bo-review {
  display: flex;
  align-items: center;
  gap: 8px 20px;
  flex-wrap: wrap;
  padding: 12px 14px;
  background: var(--el-fill-color-light);
}
.bo-template a { display: inline-flex; align-items: center; gap: 6px; color: var(--el-color-primary); text-decoration: none; }
.bo-toolbar, .bo-summary, .bo-selection { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.bo-toolbar { margin: 16px 0; }
.bo-toolbar .el-button + .el-button { margin-left: 0; }
.bo-toolbar .el-icon { margin-right: 4px; }
@media (max-width: 840px) {
  .bo-selection { flex-basis: 100%; }
}
/* 删除提示使用独立警示色，避免跟随行情涨跌配色。 */
.batch-order-dialog .el-button--danger.is-link {
  --el-color-danger: var(--el-color-error);
  --el-button-hover-link-text-color: var(--el-color-error-light-3);
}
.bo-toolbar .bo-bulk-delete.el-button:disabled { color: var(--el-text-color-placeholder); }
.bo-filename { display: inline-flex; align-items: center; max-width: 100%; white-space: nowrap; }
.bo-filename .el-icon { font-size: 14px; color: var(--el-color-primary); }
.bo-filename .el-icon + span { color: var(--el-text-color-secondary); }
.bo-file-name { margin-left: 6px; max-width: 280px; overflow: hidden; text-overflow: ellipsis; }
.bo-drop {
  flex: 1;
  min-height: 160px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  border: 1px dashed #555d68;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
}
.bo-drop strong { font-size: 14px; color: var(--el-text-color-primary); }
.bo-drop .el-icon { font-size: 42px; }
.bo-drop:hover, .bo-drop.dragging { border-color: var(--el-color-primary); color: var(--el-color-primary); }
.bo-summary { justify-content: space-between; margin-top: 12px; color: var(--el-text-color-secondary); }
.bo-review { margin-bottom: 12px; }
.bo-review-table.el-table .cell { padding: 0 5px; white-space: normal; overflow-wrap: anywhere; }
.bo-review-table.el-table td.is-right > .cell { min-width: 0; }
.bo-review-table small { display: block; font-size: 12px; color: var(--el-text-color-secondary); }
.bo-valid { color: var(--ft-color-down); }
.bo-table.el-table td.is-right > .cell { min-width: 0; overflow: hidden; }
.bo-table td.is-right .el-input__inner { text-align: right; font-variant-numeric: tabular-nums; }
.bo-table.el-table { flex: 1; min-height: 148px; }
.bo-table.el-table td.el-table__cell { height: 44px; }
.bo-table.el-table .cell { padding: 0 5px; }
.bo-table.el-table .el-checkbox { height: 24px; vertical-align: middle; }
.bo-table td.bo-actions .cell {
  display: grid;
  grid-template-columns: auto 16px;
  padding: 0 11px 0 2px;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.el-popper.bo-error-tip { max-width: min(320px, calc(100vw - 32px)) !important; white-space: normal; }
.bo-table .bo-error {
  display: grid;
  cursor: help;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--ft-color-up-surface);
  color: var(--ft-color-up);
  font-weight: bold;
  line-height: 1;
}
.bo-field .el-input, .bo-field .el-select { height: var(--ft-height-filter); }
.bo-field .el-input__wrapper, .bo-field .el-select__wrapper {
  height: var(--ft-height-filter);
  background: var(--ft-color-panel);
  font-size: 12px;
}
.bo-field.invalid .el-input__wrapper, .bo-field.invalid .el-select__wrapper { box-shadow: inset 0 0 0 1px var(--ft-color-up-border); }
</style>
