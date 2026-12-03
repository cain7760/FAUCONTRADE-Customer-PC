<template>
  <el-descriptions class="trading-dialog-details" :column="2" border size="small">
    <slot />
  </el-descriptions>
</template>

<style>

.ft-dialog-frame .trading-dialog-details .el-descriptions__body {
  background: transparent;
}
.ft-dialog-frame .trading-dialog-details .el-descriptions__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}
.ft-dialog-frame .trading-dialog-details .el-descriptions__cell {
  padding: 4px 10px;
  border-color: #3a414b;
  background: transparent;
  font-size: 12px;
  line-height: 18px;
  vertical-align: middle;
}
.ft-dialog-frame .trading-dialog-details .el-descriptions__label.el-descriptions__cell {
  width: var(--trading-detail-label-width, 76px);
  color: #9eaaba;
  font-weight: 400;
}
.ft-dialog-frame .trading-dialog-details .el-descriptions__content.el-descriptions__cell {
  color: #e1e6ed;
}

.ft-dialog-frame .trading-dialog-details.wrap-values {
  --trading-detail-label-width: min(112px, 21vw);
}

.ft-dialog-frame .trading-dialog-details.wrap-values .el-descriptions__content {
  overflow-wrap: anywhere;
  white-space: normal !important;
}

@media (max-width: 600px) {
  .ft-dialog-frame .trading-dialog-details.wrap-values .el-descriptions__label.el-descriptions__cell {
    white-space: normal;
  }
}
</style>
