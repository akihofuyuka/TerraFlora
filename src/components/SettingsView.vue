<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Cloud, Globe, Info, Monitor, Moon, Palette, SlidersHorizontal, Sun } from 'lucide-vue-next';
import { updateState } from '@/platform/updateChecker';
import AboutContent from '@/components/AboutContent.vue';
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';
import BackupRestorePanel from '@/components/settings/BackupRestorePanel.vue';
import {
  THEME_PALETTES,
  setThemeMode,
  setThemePalette,
  themeState,
  type ThemeMode,
} from '@/utils/theme';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

type SettingsSection = 'general' | 'backup' | 'about';

const { t } = useI18n();
const activeSection = ref<SettingsSection>('general');
const tabRefs = ref<Array<HTMLButtonElement | null>>([]);

const sections = computed(() => [
  { id: 'general' as const, label: t('common.settings.tabs.general'), icon: SlidersHorizontal },
  { id: 'backup' as const, label: t('common.settings.tabs.backup'), icon: Cloud },
  { id: 'about' as const, label: t('common.settings.tabs.about'), icon: Info, dot: updateState.hasUpdate },
]);

const modeOptions = computed<Array<{ id: ThemeMode; label: string; icon: typeof Sun }>>(() => [
  { id: 'light', label: t('common.settings.general.modeLight'), icon: Sun },
  { id: 'dark', label: t('common.settings.general.modeDark'), icon: Moon },
  { id: 'system', label: t('common.settings.general.modeSystem'), icon: Monitor },
]);

const {
  barRef: sectionNavRef,
  indicator: sectionIndicator,
  animClass: panelAnimClass,
  tabAttr: sectionTabAttr,
} = useSlidingTabs({
  order: ['general', 'backup', 'about'] as const,
  current: () => activeSection.value,
  deps: [() => sections.value],
});
const {
  barRef: modeBarRef,
  indicator: modeIndicator,
  tabAttr: modeTabAttr,
} = useSlidingTabs({
  current: () => themeState.mode,
  deps: [() => modeOptions.value],
});

function onTabKeydown(e: KeyboardEvent, index: number) {
  const list = sections.value;
  let nextIdx = -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIdx = (index + 1) % list.length;
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIdx = (index - 1 + list.length) % list.length;
  } else if (e.key === 'Home') {
    nextIdx = 0;
  } else if (e.key === 'End') {
    nextIdx = list.length - 1;
  }
  if (nextIdx >= 0) {
    e.preventDefault();
    activeSection.value = list[nextIdx].id;
    tabRefs.value[nextIdx]?.focus();
  }
}
</script>

<template>
  <div class="flex flex-col md:flex-row gap-4 items-start">
    <!-- 左侧 / 顶部导航 -->
    <nav ref="sectionNavRef" role="tablist" class="relative w-full md:w-48 shrink-0 bg-card rounded-2xl border border-border shadow-xs p-2 grid grid-cols-3 md:flex md:flex-col gap-1">
      <SlidingIndicator :state="sectionIndicator" class="rounded-xl bg-primary shadow-2xs" />
      <button
        v-for="(sec, idx) in sections"
        :key="sec.id"
        :id="`settings-tab-${sec.id}`"
        :ref="(el) => { tabRefs[idx] = el as HTMLButtonElement | null; }"
        type="button"
        role="tab"
        :data-tab-active="sectionTabAttr(sec.id)"
        :tabindex="activeSection === sec.id ? 0 : -1"
        :aria-selected="activeSection === sec.id"
        :aria-controls="`settings-panel-${sec.id}`"
        :class="[
          'relative z-10 flex items-center justify-center md:justify-start gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer select-none',
          activeSection === sec.id
            ? ['text-white', sectionIndicator.fallback('bg-primary shadow-2xs')]
            : 'text-foreground hover:bg-background/70'
        ]"
        @click="activeSection = sec.id"
        @keydown="onTabKeydown($event, idx)"
      >
        <component :is="sec.icon" class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ sec.label }}</span>
        <span
          v-if="sec.dot"
          :class="[
            'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0 md:ml-auto',
            activeSection === sec.id ? 'ring-1 ring-white/80' : ''
          ]"
        ></span>
      </button>
    </nav>

    <!-- 右侧内容卡片 -->
    <div
      :id="`settings-panel-${activeSection}`"
      role="tabpanel"
      :aria-labelledby="`settings-tab-${activeSection}`"
      class="flex-1 min-w-0 w-full bg-card rounded-2xl border border-border shadow-xs p-4 md:p-6 overflow-x-clip"
    >
      <div :key="activeSection" :class="panelAnimClass">
      <!-- 常规设置 -->
      <div v-if="activeSection === 'general'" class="flex flex-col divide-y divide-border">
        <section class="pb-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <Globe class="w-4 h-4 text-primary shrink-0" />
            <h3 class="text-sm font-bold text-foreground">{{ t('common.settings.general.languageTitle') }}</h3>
          </div>
          <LanguageSwitcher />
        </section>

        <!-- 外观模式 -->
        <section class="py-4 flex items-center justify-between gap-3 flex-wrap">
          <div class="flex items-center gap-2.5">
            <Moon v-if="themeState.resolvedDark" class="w-4 h-4 text-primary shrink-0" />
            <Sun v-else class="w-4 h-4 text-primary shrink-0" />
            <h3 class="text-sm font-bold text-foreground">{{ t('common.settings.general.appearanceTitle') }}</h3>
          </div>
          <div ref="modeBarRef" class="relative inline-flex items-center gap-1 p-1 rounded-xl bg-background border border-border">
            <SlidingIndicator :state="modeIndicator" class="rounded-lg bg-primary shadow-2xs" />
            <button
              v-for="opt in modeOptions"
              :key="opt.id"
              type="button"
              :data-tab-active="modeTabAttr(opt.id)"
              :aria-pressed="themeState.mode === opt.id"
              :class="[
                'relative z-10 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none',
                themeState.mode === opt.id
                  ? ['text-white', modeIndicator.fallback('bg-primary shadow-2xs')]
                  : 'text-foreground-soft hover:bg-card/70'
              ]"
              @click="setThemeMode(opt.id, { event: $event })"
            >
              <component :is="opt.icon" class="w-3.5 h-3.5 shrink-0" />
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </section>

        <!-- 主题配色 -->
        <section class="pt-4 flex flex-col gap-3">
          <div class="flex items-center gap-2.5">
            <Palette class="w-4 h-4 text-primary shrink-0" />
            <h3 class="text-sm font-bold text-foreground">{{ t('common.settings.general.paletteTitle') }}</h3>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <button
              v-for="pal in THEME_PALETTES"
              :key="pal.id"
              type="button"
              :aria-pressed="themeState.palette === pal.id"
              :class="[
                'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer select-none',
                themeState.palette === pal.id
                  ? 'border-primary bg-info-soft text-info-foreground shadow-2xs'
                  : 'border-border bg-background/70 text-foreground hover:bg-background'
              ]"
              @click="setThemePalette(pal.id, { event: $event })"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="inline-flex items-center -space-x-1 shrink-0">
                  <span
                    v-for="(swatch, sIdx) in (themeState.resolvedDark ? pal.darkPreview : pal.lightPreview)"
                    :key="sIdx"
                    class="w-3.5 h-3.5 rounded-full border border-border shadow-2xs"
                    :style="{ backgroundColor: swatch }"
                  ></span>
                </span>
                <span class="truncate">{{ t(pal.labelKey) }}</span>
              </div>
              <Check v-if="themeState.palette === pal.id" class="w-3.5 h-3.5 text-primary shrink-0" />
            </button>
          </div>
        </section>
      </div>

      <!-- 备份与恢复 -->
      <BackupRestorePanel v-else-if="activeSection === 'backup'" />

      <!-- 关于 -->
      <AboutContent
        v-else
        :show-brand="true"
        :show-downloads="true"
        :show-credits="true"
      />
      </div>
    </div>
  </div>
</template>
