<script setup lang="ts">
import { PTooltip } from '@cloudforet-test/mirinae';

/**
 * One line of text that ends in "…" when it does not fit, with the whole text in a tooltip
 * on hover. Used in table cells, where mirinae keeps a fixed-height row on one line but
 * only clips the text (no ellipsis), and a long value stretches the column.
 *
 * mirinae's PTooltip keeps the content it had when first rendered, so it is keyed by the
 * text and re-rendered when the text changes (DESIGN-MIRINAE 1.12). Its default style is
 * white-space: pre, so a long text gets a class that wraps it.
 * The full text is also exposed as data-full-text for tests.
 */
const tooltipOptions = { classes: ['p-tooltip', 'ellipsis-text-tooltip'] };
interface IProps {
  text?: string;
  maxWidth?: string;
  testid?: string;
}
withDefaults(defineProps<IProps>(), {
  text: '',
  maxWidth: '20rem',
  testid: undefined,
});
</script>

<template>
  <p-tooltip
    v-if="text"
    :key="text"
    :contents="text"
    position="top"
    :options="tooltipOptions"
  >
    <span
      class="ellipsis-text"
      :style="{ maxWidth }"
      :data-full-text="text"
      :data-testid="testid"
      >{{ text }}</span
    >
  </p-tooltip>
  <span v-else class="ellipsis-text" data-full-text="" :data-testid="testid" />
</template>

<style scoped lang="postcss">
.ellipsis-text {
  display: inline-block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: middle;
}
</style>

<style lang="postcss">
/* The tooltip is appended to body, outside this component's scope. */
.p-tooltip.ellipsis-text-tooltip .tooltip-inner {
  max-width: 420px;
  white-space: normal;
  word-break: break-all;
}
</style>
