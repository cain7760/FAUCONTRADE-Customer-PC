<script setup>
import { computed } from 'vue'
import TradingTable from '../../components/trading/TradingTable.vue'
import ClosedOptionRecords from './ClosedOptionRecords.vue'

const props = defineProps({ kind: { type: String, required: true } })
const confirmationTitle = computed(() => props.kind === 'opening-confirmations' ? '开仓交易确认书' : '平仓交易确认书')
const columns = computed(() => [
  ['instrument', '标的名称', 176],
  ['structure', '期权结构', 90],
  ['tenor', '期限', 64],
  ['rules', '交易规则', 178],
  ['confirmationNo', `${confirmationTitle.value}编号`, 172],
  ['strikePrice', '行权价格', 98, 'right'],
  ['initialPrincipal', '期初名义本金', 122, 'right'],
  ['tradeTime', '交易时间', 156],
  ['orderNo', '订单编号', 152],
  ['confirmation', '交易确认书', 98, 'center'],
])
</script>

<template>
  <ClosedOptionRecords v-if="kind === 'closed-options'" />
  <TradingTable v-else :key="kind" :data="[]" :aria-label="confirmationTitle" class="original-fields option-confirmations-table"
    table-layout="fixed" height="100%">
    <el-table-column width="36" align="center">
      <template #header><el-checkbox aria-label="选择本页全部确认书" disabled /></template>
    </el-table-column>
    <el-table-column v-for="[key, label, minWidth, align] in columns" :key="key" :prop="key" :label="label"
      :min-width="minWidth" :align="align" :class-name="key === 'structure' || key === 'tenor' ? 'table-numeric' : undefined" />
    <template #empty><span aria-hidden="true" /></template>
  </TradingTable>
</template>

<style scoped>
.option-confirmations-table.el-table :deep(.el-scrollbar__view) {
  min-width: 0;
}
</style>
