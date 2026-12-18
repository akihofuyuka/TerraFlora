<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowLeft, FolderUp } from 'lucide-vue-next';
import { isDragHoverNav, loadPlrFile, requestClosePlrFile, showToast, store } from '@/store';
import { getStorageAdapter, hasNativeLibrary, hasNativeWriteBack, pickSaveFile } from '@/platform/saveStorage';
import { getItemSpriteStyle } from '@/utils/sprite';

const { t } = useI18n();

const tabs = computed(() => [
  { id: 'character' as const, label: t('player.nav.tabCharacter'), itemId: 29 },       // 生命水晶
  { id: 'inventory' as const, label: t('player.nav.tabInventory'), itemId: 48 },       // 宝箱
  { id: 'equipment' as const, label: t('player.nav.tabEquipment'), itemId: 559 },      // 神圣面具
  { id: 'buff' as const, label: t('player.nav.tabBuff'), itemId: 292 },                // 铁皮药水
  { id: 'research' as const, label: t('player.nav.tabResearch'), itemId: 149 },        // 复制研究
]);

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

    <div class="bg-white border border-[#EADFD9] rounded-xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
      <div class="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#FFF7F2] border border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] transition-colors cursor-pointer shrink-0"
          @click="requestClosePlrFile"
        >
          <ArrowLeft class="w-3.5 h-3.5 text-[#739CBF]" />
          <span>{{ nativeLibrary ? t('player.nav.backToList') : t('player.nav.back') }}</span>
        </button>
        <span class="font-mono text-xs font-semibold text-[#4A3F3D] truncate" :title="store.plrSourcePath || store.fileName">
          {{ store.fileName }}
        </span>
        <span
          v-if="store.isModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F9D6DB]/60 border border-[#E598A3]/60 text-[#B84A5A] shrink-0"
        >
          {{ nativeWriteBack ? t('player.nav.unsavedChanges') : t('player.nav.unexportedChanges') }}
        </span>
        <span
          v-else-if="nativeWriteBack && store.plrSourcePath"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EEF4F9] border border-[#C4D6E5] text-[#2F658D] shrink-0"
        >
          {{ t('player.nav.saved') }}
        </span>
        <span
          v-else-if="nativeWriteBack"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFE7E2] border border-[#EADFD9] text-[#6E5D59] shrink-0"
        >
          {{ t('player.nav.unsaved') }}
        </span>
      </div>

      <button
        type="button"
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer shrink-0"
        @click="triggerUpload"
      >
        <FolderUp class="w-3.5 h-3.5 text-[#739CBF]" />
        <span>{{ t('player.nav.switchPlayer') }}</span>
      </button>
    </div>

    <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :data-drag-nav="tab.id === 'inventory' || tab.id === 'equipment' ? 'main-tab' : undefined"
        :data-drag-tab="tab.id === 'inventory' || tab.id === 'equipment' ? tab.id : undefined"
        :class="[
          'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer select-none border shrink-0',
          isDragHoverNav('main-tab', tab.id)
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#739CBF] font-bold ring-2 ring-inset ring-[#739CBF]/65'
            : store.activeTab === tab.id
              ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
              : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]/70'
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
