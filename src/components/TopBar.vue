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
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';
import { getItemSpriteStyle } from '@/utils/sprite';
import { hasNativeWriteBack } from '@/platform/saveStorage';
import { updateState } from '@/platform/updateChecker';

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
  { id: 'guide' as const, itemId: 149, label: t('common.nav.guide'), shortLabel: t('common.nav.guideShort') },
  { id: 'about' as const, itemId: 757, label: t('common.nav.about'), shortLabel: t('common.nav.about'), title: t('common.nav.aboutTitle'), showUpdateDot: true },
]);
</script>

<template>
  <header class="bg-white border-b border-[#EADFD9] sticky top-0 z-40 px-3 md:px-4 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-xs">
    <div class="max-w-6xl mx-auto flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 min-h-[36px]">
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer"
            @click="setActiveTool('plr')"
          >
            <img src="/logo.png" alt="Logo" class="w-7 h-7 object-contain drop-shadow-xs" />
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <h1
              class="text-sm font-bold text-[#4A3F3D] leading-tight cursor-pointer"
              @click="setActiveTool('plr')"
            >
              TerraFlora
            </h1>

            <!-- 桌面端内联功能切换器 -->
            <div class="hidden md:flex items-center gap-1 ml-2 bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-0.5">
              <button
                v-for="nav in navItems"
                :key="nav.id"
                type="button"
                :title="nav.title"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === nav.id
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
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

        <!-- 右侧：存档保存/导出操作与语言切换器 -->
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
                    ? 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm'
                    : 'border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dfeBF5]'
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
                    ? 'border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]'
                    : 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm'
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
              class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-2.5"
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
                    ? 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm'
                    : 'border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dfeBF5]'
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
                    ? 'border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]'
                    : 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm'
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
              class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-2.5"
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
                    ? 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm'
                    : 'border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dfeBF5]'
                ]"
                @click="activeGameAction.save()"
              >
                <span v-if="activeGameAction.modified" class="w-1.5 h-1.5 rounded-full bg-white/95 shrink-0"></span>
                <span>{{ t('common.actions.saveWriteBack') }}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="h-8 text-xs font-semibold px-2.5 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="activeGameAction.exportFile()"
              >
                {{ t(activeGameAction.exportLabelKey) }}
              </Button>
            </template>
            <Button
              v-else
              variant="default"
              size="sm"
              class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-2.5"
              @click="activeGameAction.exportFile()"
            >
              {{ t(activeGameAction.exportLabelKey) }}
            </Button>
          </div>

          <LanguageSwitcher />
        </div>
      </div>

      <!-- 移动端紧凑功能切换栏 -->
      <div class="grid grid-cols-6 gap-1 md:hidden bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-0.5">
        <button
          v-for="nav in navItems"
          :key="nav.id"
          type="button"
          :title="nav.title"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap min-w-0',
            store.activeTool === nav.id
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          @click="setActiveTool(nav.id)"
        >
          <span class="shrink-0" :style="getItemSpriteStyle(nav.itemId, 13)"></span>
          <span class="sm:hidden truncate">{{ nav.shortLabel }}</span>
          <span class="hidden sm:inline truncate">{{ nav.label }}</span>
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
