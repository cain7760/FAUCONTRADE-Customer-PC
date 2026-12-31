<script setup>
import FeatureAnnotation from '../../components/FeatureAnnotation.vue'
defineProps({ target: { type: Object, required: true } })
</script>

<template>
  <FeatureAnnotation number="01" title="重询" :target="target">
      <h4>功能说明</h4>
      <ol>
        <li>所选组内任一报价已有下单记录时，提示「当前报价已有下单记录，不支持重询。」批量重询整批不提交。</li>
        <li>校验通过后弹出确认窗口，取消不改变任何记录。</li>
        <li>确认后沿用所选组的询价参数（批量重询为全部勾选组），生成独立的新询价组，原始记录保留。</li>
        <li>原询价整组变为「报价已失效」，旧报价不可继续下单。</li>
        <li>新组等待反馈时显示「重询中…」，收到反馈后展示报价或「暂无报价」。</li>
        <li>本轮询价发起后满两小时仍未收到报价的组合，自动显示「暂无报价」。</li>
        <li>重询全天可提交。北京时间 00:00 至 08:30、15:00 至 24:00 提醒盘后报价仅供参考，11:30 至 12:50 提醒反馈可能延迟。各时段含起点、不含终点。系统中断时不可提交。</li>
        <li>服务端需同步使原询价失效，并校验旧报价不可下单。客户侧不区分系统自动反馈或交易员手动反馈；如需修改参数，应重新发起询价。</li>
      </ol>
    </FeatureAnnotation>
</template>
