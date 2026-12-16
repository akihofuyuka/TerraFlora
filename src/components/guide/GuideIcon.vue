<script setup lang="ts">
import { computed } from 'vue';
import { getItemSpriteStyle } from '@/utils/sprite';

const props = withDefaults(
  defineProps<{
    itemId: number;
    size?: number;
  }>(),
  {
    size: 20,
  }
);

const spriteStyle = computed(() => getItemSpriteStyle(props.itemId, props.size));
</script>

<template>
  <span
    v-if="spriteStyle"
    class="inline-block shrink-0"
    :style="spriteStyle"
  ></span>
  <slot v-else />
</template>
