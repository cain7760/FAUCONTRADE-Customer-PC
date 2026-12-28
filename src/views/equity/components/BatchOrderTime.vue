<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { marketClock, orderMarket } from '../../../domain/orders/marketSession.js'
import { povExecutionTimeError } from '../../../domain/orders/povSchedule.js'
import { isTime } from '../batchOrder.js'

const props = defineProps({ row: Object, field: String, label: String, symbol: Object })
const emit = defineEmits(['apply'])
const picker = ref()
const draft = ref(null)
const value = computed(() => props.row[props.field])
watch(value, time => { draft.value = isTime(time) ? time : null }, { immediate: true })

function marketTime() {
  const now = new Date()
  const [hour, minute] = marketClock(now, orderMarket(props.symbol || {}) || 'A').time.split(':').map(Number)
  now.setHours(hour, minute, 0, 0)
  return now
}
const defaultTime = ref(marketTime())
async function refreshDefault() {
  if (draft.value) return
  const time = marketTime()
  if (time.getTime() === defaultTime.value.getTime()) return
  defaultTime.value = time
  await nextTick()
  picker.value?.handleOpen()
}

const startMinute = computed(() => {
  if (!isTime(props.row.start)) return NaN
  const [hour, minute] = props.row.start.split(':').map(Number)
  return hour * 60 + minute
})
function disabledHours() {
  return Array.from({ length: 24 }, (_, h) => h).filter(h => h * 60 + 59 <= startMinute.value)
}
function disabledMinutes(hour) {
  return Array.from({ length: 60 }, (_, m) => m).filter(m => hour * 60 + m <= startMinute.value)
}
function apply(time) {
  const { start, end } = props.row
  const range = props.field === 'start' ? [time, end] : [start, time]
  const error = time && povExecutionTimeError(props.symbol || {}, range.map(t => isTime(t) ? t : ''))
  if (error) {
    draft.value = isTime(value.value) ? value.value : null
    ElMessage.warning(error)
    return
  }
  emit('apply', { [props.field]: time || '' })
}
</script>

<template>
  <el-input v-if="row.algorithm === 'DMA'" size="small" :aria-label="label" :model-value="row[field]"
    :disabled="!row[field]" clearable @update:model-value="emit('apply', { [field]: $event })" />
  <el-time-picker v-else ref="picker" :key="defaultTime.getTime()" v-model="draft" class="bo-time-trigger"
    size="small" format="HH:mm" value-format="HH:mm" :placeholder="value || '请选择'" :aria-label="label"
    :default-value="defaultTime" :disabled-hours="field === 'end' ? disabledHours : undefined"
    :disabled-minutes="field === 'end' ? disabledMinutes : undefined"
    popper-class="variant-popper option-time-popper pov-time-popper" :popper-style="{ width: '200px' }"
    :placement="field === 'start' ? 'bottom-start' : 'bottom-end'" @focus="refreshDefault" @change="apply" />
</template>

<style>
.bo-time-trigger.el-date-editor.el-input { width: 100%; min-width: 0; }
.bo-time-trigger .el-input__wrapper { padding: 0 6px; }
.bo-time-trigger .el-input__prefix-inner > :last-child { margin-right: 4px; }
</style>
