<script setup>
import { computed, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import SortHeader from '../../components/trading/SortHeader.vue'
import TradingTable from '../../components/trading/TradingTable.vue'
import { money, price, signedMoney } from '../equity/variantData.js'
import { demoClosedOptions } from './demoClosedOptions.js'

const columns = [
  ['name', '标的名称', 176],
  ['type', '期权类型', 88],
  ['tenor', '期限', 72],
  ['structure', '期权结构', 96],
  ['startDate', '起始日', 106],
  ['expiryDate', '到期日', 106],
  ['closeDate', '平仓日', 106],
  ['paymentDate', '结算支付日', 106],
  ['closedPrincipal', '平仓名义本金', 128],
  ['initialPrice', '期初价格', 96],
  ['closePrice', '平仓价格', 96],
  ['settlementAmount', '平仓结算金额', 128],
  ['netPnl', '净收益', 110],
  ['paymentStatus', '结算支付状态', 112],
]
const columnClasses = {
  name: 'closed-option-name-column',
  tenor: 'table-numeric',
  structure: 'table-numeric',
}
const formatters = {
  closedPrincipal: money,
  initialPrice: price,
  closePrice: price,
  settlementAmount: money,
  netPnl: signedMoney,
}
const paymentStatusClass = { 已支付: 'is-success', 待支付: 'is-exception' }
const defaultFilters = { symbol: '', tenor: '', paymentStatus: '' }
const filters = ref({ ...defaultFilters })
const appliedFilters = ref(defaultFilters)
const tenors = [...new Set(demoClosedOptions.map(row => row.tenor))]
const paymentStatuses = [...new Set(demoClosedOptions.map(row => row.paymentStatus))]
const sort = ref({ key: '', direction: null })
const rows = computed(() => {
  const { key, direction } = sort.value
  const { symbol, tenor, paymentStatus } = appliedFilters.value
  const matches = demoClosedOptions.filter(row =>
    (!symbol || `${row.name}${row.code}`.toLowerCase().includes(symbol))
    && (!tenor || row.tenor === tenor)
    && (!paymentStatus || row.paymentStatus === paymentStatus))
  if (!direction) return matches
  return matches.sort((a, b) => {
    const left = a[key]
    const right = b[key]
    const comparison = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left ?? '').localeCompare(String(right ?? ''), 'zh-CN', { numeric: true })
    return direction === 'ascending' ? comparison : -comparison
  })
})

function applyFilters() {
  appliedFilters.value = { ...filters.value, symbol: filters.value.symbol.trim().toLowerCase() }
}

function resetFilters() {
  filters.value = { ...defaultFilters }
  applyFilters()
}

function toggleSort(key) {
  const current = sort.value
  sort.value = {
    key,
    direction: current.key !== key || !current.direction ? 'ascending' : current.direction === 'ascending' ? 'descending' : null,
  }
}

function formatCell(row, key) {
  const value = row[key]
  if (value == null || value === '') return '--'
  return formatters[key]?.(value, row.market) ?? value
}
</script>

<template>
  <div class="order-filters" role="group" aria-label="已了结期权查询">
    <el-input v-model="filters.symbol" class="order-symbol-filter" :prefix-icon="Search" placeholder="标的名称 / 代码"
      aria-label="搜索已了结期权标的" clearable @keyup.enter="applyFilters" />
    <el-select v-model="filters.tenor" class="order-filter-optional" placeholder="期限"
      aria-label="期限筛选" popper-class="variant-popper" :offset="2">
      <el-option label="全部期限" value="" />
      <el-option v-for="tenor in tenors" :key="tenor" :label="tenor" :value="tenor" />
    </el-select>
    <el-select v-model="filters.paymentStatus" class="order-filter-optional closed-option-payment-filter" placeholder="结算支付状态"
      aria-label="结算支付状态筛选" popper-class="variant-popper" :offset="2">
      <el-option label="全部支付状态" value="" />
      <el-option v-for="status in paymentStatuses" :key="status" :label="status" :value="status" />
    </el-select>
    <el-button class="filter-query" @click="applyFilters">查询</el-button>
    <el-button link @click="resetFilters">重置</el-button>
  </div>
  <TradingTable :data="rows" class="original-fields closed-options-table" row-key="id" height="100%" table-layout="fixed"
    aria-label="已了结期权" empty-text="暂无已了结期权">
    <el-table-column v-for="[key, label, minWidth] in columns" :key="key" :prop="key" :label="label" :min-width="minWidth"
      :fixed="key === 'name' ? 'left' : undefined" :align="formatters[key] ? 'right' : 'left'"
      :class-name="columnClasses[key]">
      <template #header>
        <SortHeader v-if="key !== 'name'" :label="label" :numeric="!!formatters[key]" :direction="sort.key === key ? sort.direction : null"
          @sort="toggleSort(key)" />
        <span v-else>{{ label }}</span>
      </template>
      <template #default="{ row }">
        <template v-if="key === 'name'">{{ row.name }}（{{ row.code }}）</template>
        <span v-else-if="key === 'paymentStatus'" class="order-status" :class="paymentStatusClass[row.paymentStatus]">{{ row.paymentStatus }}</span>
        <span v-else-if="key === 'netPnl'" :class="{ up: row.netPnl > 0, down: row.netPnl < 0 }">{{ formatCell(row, key) }}</span>
        <template v-else>{{ formatCell(row, key) }}</template>
      </template>
    </el-table-column>
  </TradingTable>
  <footer class="positions-footer">共 {{ rows.length }} 条 · 演示数据</footer>
</template>

<style scoped>
.closed-option-payment-filter {
  flex: 0 0 132px;
}
/* 固定布局由列宽计算决定滚动范围。 */
.closed-options-table.el-table :deep(.el-scrollbar__view) {
  min-width: 0;
}
.closed-options-table.el-table :deep(.closed-option-name-column > .cell) {
  padding-left: 12px;
}
</style>
