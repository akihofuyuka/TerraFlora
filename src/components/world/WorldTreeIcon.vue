<script setup lang="ts">
import { computed } from 'vue';
import { Globe } from 'lucide-vue-next';
import type { WldHeaderInfo } from '@/core/wld';
import { ATLAS_VERSION } from '@/utils/sprite';

const props = defineProps<{
  header: WldHeaderInfo | null;
}>();

const CELL_W = 60;
const CELL_H = 58;
const ATLAS_W = CELL_W * 8;
const ATLAS_H = CELL_H * 4;
const ATLAS_URL = `${import.meta.env.BASE_URL}atlas/world_icons.png?v=${ATLAS_VERSION}`;

const spriteStyle = computed(() => {
  const h = props.header;
  if (!h) return null;

  const hallow = h.hardMode ? 2 : 0;
  let row = hallow + (h.isCrimson ? 1 : 0);
  let col = 0;

  if (h.zenithWorld) {
    row = hallow + 1;
    col = 1;
  } else if (h.drunkWorld) {
    row = hallow;
    col = 1;
  } else if (h.remixWorld) {
    col = 6;
  } else if (h.getGoodWorld) {
    col = 2;
  } else if (h.tenthAnniversaryWorld) {
    col = 3;
  } else if (h.dontStarveWorld) {
    col = 4;
  } else if (h.notTheBeesWorld) {
    col = 5;
  } else if (h.noTrapsWorld) {
    col = 7;
  }

  return {
    width: `${CELL_W}px`,
    height: `${CELL_H}px`,
    backgroundImage: `url("${ATLAS_URL}")`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${ATLAS_W}px ${ATLAS_H}px`,
    backgroundPosition: `-${col * CELL_W}px -${row * CELL_H}px`,
    imageRendering: 'pixelated' as const,
  };
});
</script>

<template>
  <span
    v-if="spriteStyle"
    class="inline-block shrink-0 scale-[0.9] origin-center"
    :style="spriteStyle"
    aria-hidden="true"
  ></span>
  <Globe v-else class="w-7 h-7 text-muted-foreground" aria-hidden="true" />
</template>
