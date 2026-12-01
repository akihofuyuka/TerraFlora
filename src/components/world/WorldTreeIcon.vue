<script setup lang="ts">
import { computed } from 'vue';
import type { WldHeaderInfo } from '@/core/wld';

const props = defineProps<{
  header: WldHeaderInfo | null;
}>();

interface TreePalette {
  leftMain: string;
  leftLight: string;
  leftDark: string;
  rightMain: string;
  rightLight: string;
  rightDark: string;
  leftGrass: string;
  rightGrass: string;
  trunk: string;
  trunkDark: string;
  accent?: string;
}

const palette = computed<TreePalette>(() => {
  const h = props.header;
  if (!h) {
    return {
      leftMain: '#B9C4CC',
      leftLight: '#CFD8DF',
      leftDark: '#95A3AE',
      rightMain: '#A6B3BD',
      rightLight: '#BCC7CF',
      rightDark: '#85939E',
      leftGrass: '#9BA8B2',
      rightGrass: '#8D9BA6',
      trunk: '#94867E',
      trunkDark: '#73655E',
    };
  }

  const evilMain = h.isCrimson ? '#C84B59' : '#7B5EA7';
  const evilLight = h.isCrimson ? '#E26A76' : '#9B7EC6';
  const evilDark = h.isCrimson ? '#93303C' : '#573E7D';
  const evilGrass = h.isCrimson ? '#B4404E' : '#6C5194';

  const forest = {
    main: '#48A852',
    light: '#6EC86A',
    dark: '#2F7D3C',
    grass: '#45A049',
  };
  const hallow = {
    main: '#59BCE3',
    light: '#8CD7F5',
    dark: '#388FB8',
    grass: '#5CC3E6',
  };

  if (h.zenithWorld) {
    return {
      leftMain: '#383268',
      leftLight: '#584E96',
      leftDark: '#231F47',
      rightMain: '#4B2B5C',
      rightLight: '#73448A',
      rightDark: '#301A3D',
      leftGrass: '#4E4387',
      rightGrass: '#6E3E7B',
      trunk: '#6C564C',
      trunkDark: '#473630',
      accent: '#FFD95A',
    };
  }
  if (h.drunkWorld) {
    return {
      leftMain: '#7B5EA7',
      leftLight: '#9B7EC6',
      leftDark: '#573E7D',
      rightMain: '#C84B59',
      rightLight: '#E26A76',
      rightDark: '#93303C',
      leftGrass: '#6C5194',
      rightGrass: '#B4404E',
      trunk: '#8B5E3C',
      trunkDark: '#634128',
    };
  }
  if (h.notTheBeesWorld) {
    return {
      leftMain: '#E8A825',
      leftLight: '#F9CA4F',
      leftDark: '#B87B14',
      rightMain: '#D9941C',
      rightLight: '#F2B83B',
      rightDark: '#9E640F',
      leftGrass: '#DF9B1D',
      rightGrass: '#C88415',
      trunk: '#7C542B',
      trunkDark: '#56391B',
      accent: '#FFF0A8',
    };
  }
  if (h.tenthAnniversaryWorld) {
    return {
      leftMain: '#E9779B',
      leftLight: '#F69EB9',
      leftDark: '#BD5274',
      rightMain: '#5CC5EA',
      rightLight: '#93DCF6',
      rightDark: '#3B95B8',
      leftGrass: '#DF6D92',
      rightGrass: '#54B7DB',
      trunk: '#8D6145',
      trunkDark: '#63412C',
      accent: '#FFF4A3',
    };
  }
  if (h.remixWorld) {
    return {
      leftMain: '#4776D1',
      leftLight: '#76A2F0',
      leftDark: '#2C4F9B',
      rightMain: evilMain,
      rightLight: evilLight,
      rightDark: evilDark,
      leftGrass: '#3D69C2',
      rightGrass: evilGrass,
      trunk: '#8E7B6D',
      trunkDark: '#615247',
      accent: '#B5D2FF',
    };
  }
  if (h.dontStarveWorld) {
    return {
      leftMain: '#69727A',
      leftLight: '#89929B',
      leftDark: '#474E54',
      rightMain: evilMain,
      rightLight: evilLight,
      rightDark: evilDark,
      leftGrass: '#5A636B',
      rightGrass: evilGrass,
      trunk: '#6E5648',
      trunkDark: '#4A382E',
    };
  }
  if (h.getGoodWorld) {
    return {
      leftMain: '#B84A39',
      leftLight: '#DC6B54',
      leftDark: '#822C20',
      rightMain: evilMain,
      rightLight: evilLight,
      rightDark: evilDark,
      leftGrass: '#9C3B2D',
      rightGrass: evilGrass,
      trunk: '#5E4239',
      trunkDark: '#3E2922',
    };
  }

  const good = h.hardMode ? hallow : forest;
  return {
    leftMain: good.main,
    leftLight: good.light,
    leftDark: good.dark,
    rightMain: evilMain,
    rightLight: evilLight,
    rightDark: evilDark,
    leftGrass: good.grass,
    rightGrass: evilGrass,
    trunk: '#8B5E3C',
    trunkDark: '#5E3E26',
    accent: h.hardMode ? '#F6B8D0' : undefined,
  };
});
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    class="w-12 h-12 select-none"
    shape-rendering="crispEdges"
    aria-hidden="true"
  >
    <!-- 左侧树冠 -->
    <rect x="6" y="3" width="6" height="2" :fill="palette.leftMain" />
    <rect x="4" y="5" width="8" height="7" :fill="palette.leftMain" />
    <rect x="3" y="7" width="1" height="4" :fill="palette.leftMain" />
    <rect x="6" y="4" width="3" height="2" :fill="palette.leftLight" />
    <rect x="5" y="6" width="2" height="2" :fill="palette.leftLight" />
    <rect x="4" y="11" width="8" height="2" :fill="palette.leftDark" />
    <rect x="6" y="13" width="4" height="1" :fill="palette.leftDark" />

    <!-- 右侧树冠 -->
    <rect x="12" y="3" width="6" height="2" :fill="palette.rightMain" />
    <rect x="12" y="5" width="8" height="7" :fill="palette.rightMain" />
    <rect x="20" y="7" width="1" height="4" :fill="palette.rightMain" />
    <rect x="14" y="4" width="3" height="2" :fill="palette.rightLight" />
    <rect x="16" y="6" width="2" height="2" :fill="palette.rightLight" />
    <rect x="12" y="11" width="8" height="2" :fill="palette.rightDark" />
    <rect x="14" y="13" width="4" height="1" :fill="palette.rightDark" />

    <!-- 特殊高光/神圣星点 -->
    <rect v-if="palette.accent" x="7" y="8" width="1" height="1" :fill="palette.accent" />
    <rect v-if="palette.accent" x="15" y="9" width="1" height="1" :fill="palette.accent" />
    <rect v-if="palette.accent" x="11" y="5" width="2" height="1" :fill="palette.accent" />

    <!-- 树干与树根 -->
    <rect x="10" y="12" width="4" height="7" :fill="palette.trunk" />
    <rect x="12" y="12" width="2" height="7" :fill="palette.trunkDark" />
    <rect x="9" y="17" width="1" height="2" :fill="palette.trunk" />
    <rect x="14" y="17" width="1" height="2" :fill="palette.trunkDark" />

    <!-- 地面草皮与泥土 -->
    <rect x="3" y="19" width="9" height="1" :fill="palette.leftGrass" />
    <rect x="12" y="19" width="9" height="1" :fill="palette.rightGrass" />
    <rect x="3" y="20" width="18" height="2" fill="#8C6247" />
    <rect x="5" y="21" width="4" height="1" fill="#704B34" />
    <rect x="14" y="21" width="5" height="1" fill="#704B34" />
  </svg>
</template>
