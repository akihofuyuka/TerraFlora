<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowLeft, ArrowLeftRight, FolderUp } from 'lucide-vue-next';
import { isDragHoverNav, loadPlrFile, requestClosePlrFile, showToast, store } from '@/store';
import { getStorageAdapter, hasNativeLibrary, hasNativeWriteBack, pickSaveFile } from '@/platform/saveStorage';
import { getItemSpriteStyle } from '@/utils/sprite';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

const PlayerPartialTransferModal = defineAsyncComponent(
  () => import('@/components/player/PlayerPartialTransferModal.vue')
);

const { t } = useI18n();
const partialModalOpen = ref(false);

const tabs = computed(() => [
  { id: 'character' as const, label: t('player.nav.tabCharacter'), itemId: 29 },       // 生命水晶
  { id: 'inventory' as const, label: t('player.nav.tabInventory'), itemId: 48 },       // 宝箱
  { id: 'equipment' as const, label: t('player.nav.tabEquipment'), itemId: 559 },      // 神圣面具
  { id: 'buff' as const, label: t('player.nav.tabBuff'), itemId: 292 },                // 铁皮药水
  { id: 'research' as const, label: t('player.nav.tabResearch'), itemId: 149 },        // 复制研究
]);

const {
  barRef: tabNavRef,
  indicator: tabIndicator,
  tabAttr,
} = useSlidingTabs({
  current: () => store.activeTab,
  deps: [() => tabs.value],
});

const fileInput = ref<HTMLInputElement | null>(null);
const adapter = getStorageAdapter();
const nativeLibrary = hasNativeLibrary();
const nativeWriteBack = hasNativeWriteBack();

async function triggerUpload() {
  if (adapter.capabilities.pickFile) {
    try {
      const picked = await pickSaveFile('player');
      if (picked) {
        await loadPlrFile(picked.file, { sourcePath: picked.sourcePath });
      }
    } catch (err: any) {
      showToast(t('player.nav.openFailed', { error: err?.message || t('player.common.unknownError') }));
    }
    return;
  }
  fileInput.value?.click();
}

async function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    await loadPlrFile(file);
  }
  input.value = '';
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <input
      ref="fileInput"
      type="file"
      accept=".plr, application/octet-stream, application/*"
      class="hidden"
      @change="handleFileChange"
    />

    <div class="bg-card border border-border rounded-xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
      <div class="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-background border border-border text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          @click="requestClosePlrFile"
        >
          <ArrowLeft class="w-3.5 h-3.5 text-primary" />
          <span>{{ nativeLibrary ? t('player.nav.backToList') : t('player.nav.back') }}</span>
        </button>
        <span class="font-mono text-xs font-semibold text-foreground truncate" :title="store.plrSourcePath || store.fileName">
          {{ store.fileName }}
        </span>
        <span
          v-if="store.isModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-secondary/60 border border-highlight/60 text-danger-foreground shrink-0"
        >
          {{ nativeWriteBack ? t('player.nav.unsavedChanges') : t('player.nav.unexportedChanges') }}
        </span>
        <span
          v-else-if="nativeWriteBack && store.plrSourcePath"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-info-soft border border-info-border text-info-foreground shrink-0"
        >
          {{ t('player.nav.saved') }}
        </span>
        <span
          v-else-if="nativeWriteBack"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-muted border border-border text-foreground-soft shrink-0"
        >
          {{ t('player.nav.unsaved') }}
        </span>
      </div>

      <div class="flex items-center gap-1 shrink-0">
        <button
          v-if="store.player"
          type="button"
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
          @click="partialModalOpen = true"
        >
          <ArrowLeftRight class="w-3.5 h-3.5 text-primary" />
          <span>{{ t('player.nav.partialTransfer') }}</span>
        </button>

        <button
          type="button"
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
          @click="triggerUpload"
        >
          <FolderUp class="w-3.5 h-3.5 text-primary" />
          <span>{{ t('player.nav.switchPlayer') }}</span>
        </button>
      </div>
    </div>

    <PlayerPartialTransferModal
      v-if="store.player"
      :open="partialModalOpen"
      @close="partialModalOpen = false"
    />

    <nav ref="tabNavRef" class="relative bg-card border border-border rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <SlidingIndicator :state="tabIndicator" class="rounded-lg bg-info-soft border border-info-border shadow-2xs" />
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :data-tab-active="tabAttr(tab.id)"
        :data-drag-nav="tab.id === 'inventory' || tab.id === 'equipment' ? 'main-tab' : undefined"
        :data-drag-tab="tab.id === 'inventory' || tab.id === 'equipment' ? tab.id : undefined"
        :class="[
          'relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer select-none border shrink-0',
          isDragHoverNav('main-tab', tab.id)
            ? 'bg-info-soft text-info-foreground border-primary font-semibold ring-2 ring-inset ring-primary/65'
            : store.activeTab === tab.id
              ? ['text-info-foreground font-semibold', tabIndicator.fallback('bg-info-soft border-info-border shadow-2xs', 'border-transparent')]
              : 'text-foreground font-semibold border-transparent hover:bg-muted/70'
        ]"
        @click="store.activeTab = tab.id"
      >
        <span
          class="inline-block shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.15)]"
          :style="getItemSpriteStyle(tab.itemId, 18)"
        ></span>
        <span>{{ tab.label }}</span>
      </button>
    </nav>
  </div>
</template>
