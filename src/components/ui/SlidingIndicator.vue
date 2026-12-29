<script setup lang="ts">
import type { SlidingIndicatorState } from '@/utils/motion';

defineProps<{
  state: SlidingIndicatorState;
}>();
</script>

<template>
  <span
    v-show="state.ready"
    :class="[
      state.mode === 'underline' ? 'tf-sliding-bar' : 'tf-sliding-pill',
      state.animated && 'tf-sliding-animated',
    ]"
    :style="state.style"
    aria-hidden="true"
  />
</template>
