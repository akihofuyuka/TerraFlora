<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FolderUp,
  Globe,
  Package,
  Sparkles,
  Sun,
  Swords,
  Users,
  Wrench,
} from 'lucide-vue-next';
import {
  exportWldFile,
  loadWldFile,
  markWorldModified,
  requestCloseWldFile,
  setActiveTool,
  setGuideSubTab,
  showToast,
  store,
} from '@/store';
import { inspectOversizedChests, repairOversizedChests } from '@/core/wld';
import { Button } from '@/components/ui/button';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WebSavePathHint from '@/components/WebSavePathHint.vue';
import WorldBasicPanel from './WorldBasicPanel.vue';
import WorldEnvironmentPanel from './WorldEnvironmentPanel.vue';
import WorldBossesPanel from './WorldBossesPanel.vue';
import WorldNpcsPanel from './WorldNpcsPanel.vue';
import WorldContainersPanel from './WorldContainersPanel.vue';
import WorldJourneyPanel from './WorldJourneyPanel.vue';
import WorldToolsPanel from './WorldToolsPanel.vue';
import WorldMapPreviewPanel from './WorldMapPreviewPanel.vue';
import { closeInteractiveWorldMap, worldMapModalState } from './worldMapModal';
import { getStorageAdapter, hasNativeLibrary, hasNativeWriteBack, pickSaveFile } from '@/platform/saveStorage';

const WorldSelectScreen = defineAsyncComponent(() => import('./WorldSelectScreen.vue'));

const props = defineProps<{
  standalone?: boolean;
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);
const isDragging = ref(false);
const adapter = getStorageAdapter();
const desktop = hasNativeLibrary();
const nativeWriteBack = hasNativeWriteBack();

const worldData = computed(() => store.worldData);

watch(
  () => store.worldFile,
  (file) => {
    if (!file && worldMapModalState.open) {
      closeInteractiveWorldMap();
    }
  }
);

const oversizedChests = computed(() => {
  const w = worldData.value;
  if (!w?.canEditChests || !w.chests) return null;
  return inspectOversizedChests(w.chests, w.version);
});

function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function onRepairOversizedChests() {
  const w = worldData.value;
  if (!w?.canEditChests || !w.chests) return;
  const res = repairOversizedChests(w.chests, w.version);
  if (res.repairedCount <= 0) return;
  markWorldModified();
  const rescuedNote = res.rescuedItems > 0 ? `，抢救 ${res.rescuedItems} 件物品` : '';
  const droppedNote = res.droppedItems > 0 ? `（${res.droppedItems} 件溢出物品因满格未迁入）` : '';
  showToast(`已修复 ${res.repairedCount} 个异常箱子${rescuedNote}${droppedNote}`, 3500);
}

const worldTabs = computed(() => {
  const w = worldData.value;
  const canEdit = Boolean(w?.canEditProperties);
  const tabs: Array<{
    id: 'basic' | 'environment' | 'bosses' | 'npcs' | 'journey' | 'containers' | 'tools';
    label: string;
    itemId: number;
    disabled?: boolean;
  }> = [
    { id: 'basic', label: '基础与种子', itemId: 4766 },
    { id: 'environment', label: '时间与环境', itemId: 3064, disabled: !canEdit },
    { id: 'bosses', label: 'Boss 与图鉴', itemId: 43, disabled: !canEdit },
    { id: 'npcs', label: '城镇 NPC', itemId: 4382, disabled: !canEdit },
  ];
  if (canEdit && w?.hasCreativePowers) {
    tabs.push({ id: 'journey', label: '旅途权限', itemId: 5437 });
  }
  if (canEdit && (w?.canEditChests || w?.canEditSigns)) {
    tabs.push({ id: 'containers', label: '箱子与标牌', itemId: 48 });
  }
  if (canEdit) {
    tabs.push({ id: 'tools', label: '快捷工具', itemId: 779 });
  }
  return tabs;
});

async function triggerUpload() {
  if (adapter.capabilities.pickFile) {
    try {
      const picked = await pickSaveFile('world');
      if (picked) {
        await loadWldFile(picked.file, { sourcePath: picked.sourcePath });
      }
    } catch (err: any) {
      showToast(`打开文件失败：${err?.message || '未知错误'}`);
    }
    return;
  }
  fileInputRef.value?.click();
}

function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) {
    loadWldFile(file);
  }
}

function onDrop(e: DragEvent) {
  isDragging.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    loadWldFile(file);
  }
}

function openGuide() {
  if (props.standalone) {
    setGuideSubTab('path');
  } else {
    setActiveTool('guide');
  }
}
</script>

<template>
  <input
    ref="fileInputRef"
    type="file"
    accept=".wld, application/octet-stream, application/*"
    class="hidden"
    @change="onFileSelected"
  />

  <template v-if="!store.worldFile || !worldData">
    <WorldSelectScreen v-if="desktop" />
    <div v-else class="max-w-xl w-full mx-auto flex flex-col gap-3.5">
      <div class="bg-white rounded-2xl border border-[#EADFD9] shadow-sm p-5 md:p-6 text-center flex flex-col gap-4">
        <div
          :class="[
            'border-2 border-dashed rounded-xl p-6 flex flex-col items-center gap-2 cursor-pointer transition-colors',
            isDragging
              ? 'border-[#739CBF] bg-[#EEF4F9]/70'
              : 'border-[#739CBF]/60 bg-[#FFF7F2] hover:bg-[#F9D6DB]/40',
          ]"
          @click="triggerUpload"
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="onDrop"
        >
          <GuideIcon :item-id="893" :size="32" :standalone="standalone">
            <Globe class="w-8 h-8 text-[#739CBF]" />
          </GuideIcon>
          <span class="text-xs font-bold text-[#739CBF]">点击或拖入 .wld 存档</span>
        </div>

        <WebSavePathHint kind="Worlds" :standalone="standalone" @open-guide="openGuide" />
      </div>
    </div>
  </template>

  <div v-else class="max-w-4xl w-full mx-auto flex flex-col gap-3">
    <div class="bg-white border border-[#EADFD9] rounded-xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
      <div class="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#FFF7F2] border border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] transition-colors cursor-pointer shrink-0"
          @click="requestCloseWldFile"
        >
          <ArrowLeft class="w-3.5 h-3.5 text-[#739CBF]" />
          <span>{{ desktop ? '返回列表' : '返回' }}</span>
        </button>
        <span class="font-mono text-xs font-semibold text-[#4A3F3D] truncate" :title="store.worldSourcePath || worldData.fileName">
          {{ worldData.fileName || store.worldFile.name }}
        </span>
        <span
          v-if="store.worldModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F9D6DB]/60 border border-[#E598A3]/60 text-[#B84A5A] shrink-0"
        >
          {{ nativeWriteBack ? '未保存修改' : '未导出修改' }}
        </span>
        <span
          v-else-if="nativeWriteBack && store.worldSourcePath"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EEF4F9] border border-[#C4D6E5] text-[#2F658D] shrink-0"
        >
          已保存
        </span>
        <span
          v-else-if="nativeWriteBack"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFE7E2] border border-[#EADFD9] text-[#6E5D59] shrink-0"
        >
          未保存
        </span>
      </div>

      <button
        type="button"
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer shrink-0"
        @click="triggerUpload"
      >
        <FolderUp class="w-3.5 h-3.5 text-[#739CBF]" />
        <span>更换地图</span>
      </button>
    </div>

    <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <button
        v-for="tab in worldTabs"
        :key="tab.id"
        type="button"
        :disabled="tab.disabled"
        :class="[
          'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all duration-150 select-none border shrink-0',
          store.worldActiveTab === tab.id
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs cursor-pointer'
            : tab.disabled
              ? 'text-[#8E807C]/50 border-transparent cursor-not-allowed'
              : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]/70 cursor-pointer',
        ]"
        @click="!tab.disabled && (store.worldActiveTab = tab.id)"
      >
        <GuideIcon :item-id="tab.itemId" :size="16" :standalone="standalone">
          <Globe v-if="tab.id === 'basic'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Sun v-else-if="tab.id === 'environment'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Swords v-else-if="tab.id === 'bosses'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Users v-else-if="tab.id === 'npcs'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Package v-else-if="tab.id === 'containers'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Wrench v-else-if="tab.id === 'tools'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Sparkles v-else class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </nav>

    <div
      v-if="!worldData.canEditProperties && worldData.editDisabledReason"
      class="px-3 py-2 rounded-xl bg-[#F9D6DB]/35 border border-[#E598A3]/60 text-xs text-[#4A3F3D] flex items-start gap-2 leading-relaxed"
    >
      <AlertTriangle class="w-4 h-4 text-[#B84A5A] shrink-0 mt-0.5" />
      <span>{{ worldData.editDisabledReason }}</span>
    </div>

    <div
      v-if="oversizedChests"
      class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300/80 text-xs text-[#4A3F3D] flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2 min-w-0">
        <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          检测到 <b>{{ oversizedChests.affectedCount }}</b> 个异常容量箱子（最大 {{ oversizedChests.maxSlots }} 格，可省约 {{ formatCompactBytes(oversizedChests.reclaimableBytes) }}）
        </span>
      </div>
      <Button
        size="xs"
        class="h-7 px-2.5 bg-[#739CBF] hover:bg-[#5f87a8] text-white shrink-0"
        @click="onRepairOversizedChests"
      >
        修复为 40 格
      </Button>
    </div>

    <WorldBasicPanel v-if="store.worldActiveTab === 'basic'" :standalone="standalone" />
    <WorldEnvironmentPanel
      v-else-if="store.worldActiveTab === 'environment' && worldData.canEditProperties"
      :standalone="standalone"
    />
    <WorldBossesPanel
      v-else-if="store.worldActiveTab === 'bosses' && worldData.canEditProperties"
      :standalone="standalone"
    />
    <WorldNpcsPanel
      v-else-if="store.worldActiveTab === 'npcs' && worldData.canEditProperties"
      :standalone="standalone"
    />
    <WorldContainersPanel
      v-else-if="store.worldActiveTab === 'containers' && worldData.canEditProperties && (worldData.canEditChests || worldData.canEditSigns)"
      :standalone="standalone"
    />
    <WorldJourneyPanel
      v-else-if="store.worldActiveTab === 'journey' && worldData.canEditProperties && worldData.hasCreativePowers"
      :standalone="standalone"
    />
    <WorldToolsPanel
      v-else-if="store.worldActiveTab === 'tools' && worldData.canEditProperties"
      :standalone="standalone"
    />

    <div v-if="standalone" class="flex justify-end">
      <Button
        variant="default"
        size="sm"
        class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-3 gap-1.5"
        @click="exportWldFile"
      >
        <Download class="w-3.5 h-3.5" />
        <span>导出 .wld</span>
      </Button>
    </div>

    <AppModal
      :open="worldMapModalState.open && Boolean(worldData?.canEditProperties)"
      title="交互地图 · 全图雷达与选点"
      :subtitle="worldData?.props ? `${worldData.worldName || worldData.fileName} (${worldData.props.maxTilesX} × ${worldData.props.maxTilesY})` : undefined"
      max-width-class="max-w-6xl"
      panel-class="max-h-[94dvh]"
      body-class="p-3 overflow-y-auto overscroll-contain flex-1 min-h-0"
      @close="closeInteractiveWorldMap"
    >
      <WorldMapPreviewPanel
        v-if="worldMapModalState.open"
        embedded
        :standalone="standalone"
        :initial-pick-mode="worldMapModalState.pickMode"
        :initial-radar-preset="worldMapModalState.radarPresetId"
        :initial-focus-point="worldMapModalState.focusPoint"
        :request-seq="worldMapModalState.requestSeq"
      />
    </AppModal>
  </div>
</template>
