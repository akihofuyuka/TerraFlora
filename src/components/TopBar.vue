<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  store,
  exportPlrFile,
  exportWldFile,
  savePlrToDisk,
  savePlrAs,
  saveWldToDisk,
  saveWldAs,
  getActiveGameFileAction,
  setActiveTool,
} from '@/store';
import { Button } from '@/components/ui/button';
import { getItemSpriteStyle } from '@/utils/sprite';
import { hasNativeWriteBack } from '@/platform/saveStorage';
import { updateState } from '@/platform/updateChecker';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

const { t } = useI18n();
const nativeWriteBack = hasNativeWriteBack();
const canSavePlrDirect = computed(() => Boolean(store.plrSourcePath || store.plrTargetDir));
const activeGameAction = computed(() =>
  store.activeTool === 'game' ? getActiveGameFileAction() : null
);

const navItems = computed(() => [
  { id: 'plr' as const, itemId: 48, label: t('common.nav.player'), shortLabel: t('common.nav.playerShort') },
  { id: 'wld' as const, itemId: 893, label: t('common.nav.world'), shortLabel: t('common.nav.worldShort') },
  { id: 'game' as const, itemId: 1344, label: t('common.nav.game'), shortLabel: t('common.nav.gameShort') },
  { id: 'pixelart' as const, itemId: 1071, label: t('common.nav.pixelart'), shortLabel: t('common.nav.pixelartShort') },
  { id: 'lookup' as const, itemId: 393, label: t('common.nav.lookup'), shortLabel: t('common.nav.lookupShort'), title: t('common.nav.lookupTitle') },
  { id: 'guide' as const, itemId: 149, label: t('common.nav.guide'), shortLabel: t('common.nav.guideShort') },
  { id: 'about' as const, itemId: 509, label: t('common.nav.settings'), shortLabel: t('common.nav.settingsShort'), title: t('common.nav.settingsTitle'), showUpdateDot: true },
]);

const {
  barRef: desktopNavRef,
  indicator: desktopIndicator,
  tabAttr: desktopTabAttr,
} = useSlidingTabs({
  current: () => store.activeTool,
  deps: [() => navItems.value],
});
const {
  barRef: mobileNavRef,
  indicator: mobileIndicator,
  tabAttr: mobileTabAttr,
} = useSlidingTabs({
  current: () => store.activeTool,
  deps: [() => navItems.value],
});
</script>

<template>
  <header class="bg-card border-b border-border sticky top-0 z-40 px-3 md:px-4 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-xs">
    <div class="max-w-6xl mx-auto flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 min-h-[36px]">
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer"
            @click="setActiveTool('plr')"
          >
            <img src="/logo.png" alt="Logo" class="w-7 h-7 object-contain drop-shadow-xs" />
          </div>

          <div class="flex items-center gap-1.5 min-w-0">
            <h1
              class="text-sm font-bold text-foreground leading-tight cursor-pointer shrink-0"
              @click="setActiveTool('plr')"
            >
              TerraFlora
            </h1>

            <!-- 桌面端内联功能切换器 -->
            <div ref="desktopNavRef" class="relative hidden md:flex items-center gap-0.5 lg:gap-1 ml-1.5 lg:ml-2 bg-background border border-border rounded-xl p-0.5 overflow-x-auto no-scrollbar">
              <SlidingIndicator :state="desktopIndicator" class="rounded-lg bg-primary shadow-2xs" />
              <button
                v-for="nav in navItems"
                :key="nav.id"
                type="button"
                :data-tab-active="desktopTabAttr(nav.id)"
                :title="nav.title"
                :class="[
                  'relative z-10 flex items-center gap-1 lg:gap-1.5 px-2 lg:px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none whitespace-nowrap shrink-0',
                  store.activeTool === nav.id
                    ? ['text-white', desktopIndicator.fallback('bg-primary shadow-2xs')]
                    : 'text-foreground hover:bg-muted/70'
                ]"
                @click="setActiveTool(nav.id)"
              >
                <span :style="getItemSpriteStyle(nav.itemId, 14)"></span>
                <span>{{ nav.label }}</span>
                <span
                  v-if="nav.showUpdateDot && updateState.hasUpdate"
                  :class="[
                    'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0',
                    store.activeTool === nav.id ? 'ring-1 ring-white/80' : ''
                  ]"
                  :title="t('common.nav.newVersion', { version: updateState.latestVersion })"
                ></span>
              </button>
            </div>
          </div>
        </div>

        <!-- 右侧：存档保存/导出操作 -->
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div v-if="store.activeTool === 'plr' && store.player" class="flex items-center gap-1.5 md:gap-2 shrink-0">
            <template v-if="nativeWriteBack">
              <Button
                v-if="canSavePlrDirect"
                :variant="store.isModified ? 'default' : 'outline'"
                size="sm"
                :class="[
                  'h-8 text-xs font-semibold px-2.5 gap-1.5',
                  store.isModified
                    ? 'bg-primary hover:bg-primary-hover text-white shadow-sm'
                    : 'border-info-border bg-info-soft text-info-foreground hover:bg-info-hover'
                ]"
                @click="savePlrToDisk"
              >
                <span v-if="store.isModified" class="w-1.5 h-1.5 rounded-full bg-white/95 shrink-0"></span>
                <span>{{ store.plrSourcePath ? t('common.actions.saveWriteBack') : t('common.actions.saveToDir') }}</span>
              </Button>
              <Button
                :variant="canSavePlrDirect ? 'outline' : 'default'"
                size="sm"
                :class="[
                  'h-8 text-xs font-semibold px-2.5',
                  canSavePlrDirect
                    ? 'border-border bg-card text-foreground hover:bg-muted'
                    : 'bg-primary hover:bg-primary-hover text-white shadow-sm'
                ]"
                @click="savePlrAs"
              >
                {{ canSavePlrDirect ? t('common.actions.saveAs') : t('common.actions.savePlr') }}
              </Button>
            </template>
            <Button
              v-else
              variant="default"
              size="sm"
              class="h-8 text-xs font-semibold bg-primary hover:bg-primary-hover text-white shadow-sm px-2.5"
              @click="exportPlrFile"
            >
              {{ t('common.actions.exportPlr') }}
            </Button>
          </div>
          <div v-else-if="store.activeTool === 'wld' && store.worldFile" class="flex items-center gap-1.5 md:gap-2 shrink-0">
            <template v-if="nativeWriteBack">
              <Button
                v-if="store.worldSourcePath"
                :variant="store.worldModified ? 'default' : 'outline'"
                size="sm"
                :class="[
                  'h-8 text-xs font-semibold px-2.5 gap-1.5',
                  store.worldModified
                    ? 'bg-primary hover:bg-primary-hover text-white shadow-sm'
                    : 'border-info-border bg-info-soft text-info-foreground hover:bg-info-hover'
                ]"
                @click="saveWldToDisk"
              >
                <span v-if="store.worldModified" class="w-1.5 h-1.5 rounded-full bg-white/95 shrink-0"></span>
                <span>{{ t('common.actions.saveWriteBack') }}</span>
              </Button>
              <Button
                :variant="store.worldSourcePath ? 'outline' : 'default'"
                size="sm"
                :class="[
                  'h-8 text-xs font-semibold px-2.5',
                  store.worldSourcePath
                    ? 'border-border bg-card text-foreground hover:bg-muted'
                    : 'bg-primary hover:bg-primary-hover text-white shadow-sm'
                ]"
                @click="saveWldAs"
              >
                {{ store.worldSourcePath ? t('common.actions.saveAs') : t('common.actions.saveWld') }}
              </Button>
            </template>
            <Button
              v-else
              variant="default"
              size="sm"
              class="h-8 text-xs font-semibold bg-primary hover:bg-primary-hover text-white shadow-sm px-2.5"
              @click="exportWldFile"
            >
              {{ t('common.actions.exportWld') }}
            </Button>
          </div>
          <div v-else-if="store.activeTool === 'game' && activeGameAction" class="flex items-center gap-1.5 md:gap-2 shrink-0">
            <template v-if="nativeWriteBack && activeGameAction.canWriteBack">
              <Button
                :variant="activeGameAction.modified ? 'default' : 'outline'"
                size="sm"
                :class="[
                  'h-8 text-xs font-semibold px-2.5 gap-1.5',
                  activeGameAction.modified
                    ? 'bg-primary hover:bg-primary-hover text-white shadow-sm'
                    : 'border-info-border bg-info-soft text-info-foreground hover:bg-info-hover'
                ]"
                @click="activeGameAction.save()"
              >
                <span v-if="activeGameAction.modified" class="w-1.5 h-1.5 rounded-full bg-white/95 shrink-0"></span>
                <span>{{ t('common.actions.saveWriteBack') }}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="h-8 text-xs font-semibold px-2.5 border-border bg-card text-foreground hover:bg-muted"
                @click="activeGameAction.exportFile()"
              >
                {{ t(activeGameAction.exportLabelKey) }}
              </Button>
            </template>
            <Button
              v-else
              variant="default"
              size="sm"
              class="h-8 text-xs font-semibold bg-primary hover:bg-primary-hover text-white shadow-sm px-2.5"
              @click="activeGameAction.exportFile()"
            >
              {{ t(activeGameAction.exportLabelKey) }}
            </Button>
          </div>
        </div>
      </div>

      <!-- 移动端紧凑功能切换栏（横滑自适应，支持扩展） -->
      <div ref="mobileNavRef" class="relative flex items-center gap-1 md:hidden overflow-x-auto no-scrollbar bg-background border border-border rounded-xl p-0.5">
        <SlidingIndicator :state="mobileIndicator" class="rounded-lg bg-primary shadow-2xs" />
        <button
          v-for="nav in navItems"
          :key="nav.id"
          type="button"
          :data-tab-active="mobileTabAttr(nav.id)"
          :title="nav.title"
          :class="[
            'relative z-10 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 grow',
            store.activeTool === nav.id
              ? ['text-white', mobileIndicator.fallback('bg-primary shadow-2xs')]
              : 'text-foreground hover:bg-muted/70'
          ]"
          @click="setActiveTool(nav.id)"
        >
          <span class="shrink-0" :style="getItemSpriteStyle(nav.itemId, 13)"></span>
          <span class="sm:hidden">{{ nav.shortLabel }}</span>
          <span class="hidden sm:inline">{{ nav.label }}</span>
          <span
            v-if="nav.showUpdateDot && updateState.hasUpdate"
            :class="[
              'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0',
              store.activeTool === nav.id ? 'ring-1 ring-white/80' : ''
            ]"
            :title="t('common.nav.newVersion', { version: updateState.latestVersion })"
          ></span>
        </button>
      </div>
    </div>
  </header>
</template>
