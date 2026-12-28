<script setup>
import { defineAsyncComponent, inject, ref } from 'vue'
import { tradingContextKey } from '../tradingContext'

defineProps({ accounts: Array, accountId: String, algorithm: String })

const BatchOrderDialog = defineAsyncComponent(() => import('./BatchOrderDialog.vue'))
const { systemRunning, allPositionRows, acceptOrder } = inject(tradingContextKey)
const open = ref(false)
</script>

<template>
  <el-button class="batch-order-entry" :disabled="!systemRunning" @pointerdown.stop @click.stop="open = true">
    <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path d="M10 1 19 5.5 10 10 1 5.5Z M1 10 4 8.5 10 11.5 16 8.5 19 10 10 14.5Z M1 14.5 4 13 10 16 16 13 19 14.5 10 19Z"/>
    </svg>批量下单
  </el-button>
  <BatchOrderDialog v-if="open" :accounts="accounts" :account-id="accountId" :algorithm="algorithm" :positions="allPositionRows" :paused="!systemRunning"
    :accept-order="acceptOrder" @close="open = false" />
</template>

<style scoped>
.batch-order-entry.el-button {
  height: var(--ft-height-filter);
  margin-right: 6px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--ft-radius-compact);
  background: #bb984a1a;
  color: var(--ft-color-primary);
  font-size: 12px;
  font-weight: 400;
}
.batch-order-entry.el-button:hover:not(:disabled) { background: #bb984a30; color: var(--ft-color-query-hover-text); }
.batch-order-entry svg { margin-right: 4px; }
</style>
