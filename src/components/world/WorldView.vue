<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  AlertTriangle,
  ArrowLeft,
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
  loadWldFile,
  markWorldModified,
  requestCloseWldFile,
  setActiveTool,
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
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const WorldSelectScreen = defineAsyncComponent(() => import('./WorldSelectScreen.vue'));

const { t } = useI18n();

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
  const key =
    res.rescuedItems > 0 && res.droppedItems > 0
      ? 'world.view.oversizedChests.repairedRescuedDropped'
      : res.rescuedItems > 0
        ? 'world.view.oversizedChests.repairedRescued'
        : res.droppedItems > 0
          ? 'world.view.oversizedChests.repairedDropped'
          : 'world.view.oversizedChests.repaired';
  showToast(
    t(key, { count: res.repairedCount, rescued: res.rescuedItems, dropped: res.droppedItems }),
    3500
  );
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
    { id: 'basic', label: t('world.view.tabs.basic'), itemId: 4766 },
    { id: 'environment', label: t('world.view.tabs.environment'), itemId: 3064, disabled: !canEdit },
    { id: 'bosses', label: t('world.view.tabs.bosses'), itemId: 43, disabled: !canEdit },
    { id: 'npcs', label: t('world.view.tabs.npcs'), itemId: 4382, disabled: !canEdit },
  ];
  if (canEdit && w?.hasCreativePowers) {
    tabs.push({ id: 'journey', label: t('world.view.tabs.journey'), itemId: 5437 });
  }
  if (canEdit && (w?.canEditChests || w?.canEditSigns)) {
    tabs.push({ id: 'containers', label: t('world.view.tabs.containers'), itemId: 48 });
  }
  if (canEdit) {
    tabs.push({ id: 'tools', label: t('world.view.tabs.tools'), itemId: 779 });
  }
  return tabs;
});

const {
  barRef: worldNavRef,
  indicator: worldTabIndicator,
  animClass: worldTabAnimClass,
  tabAttr: worldTabAttr,
} = useSlidingTabs({
  order: ['basic', 'environment', 'bosses', 'npcs', 'journey', 'containers', 'tools'] as const,
  current: () => store.worldActiveTab,
  deps: [() => worldTabs.value],
});

async function triggerUpload() {
  if (adapter.capabilities.pickFile) {
    try {
      const picked = await pickSaveFile('world');
      if (picked) {
        await loadWldFile(picked.file, { sourcePath: picked.sourcePath });
      }
    } catch (err: any) {
      showToast(t('world.view.toastOpenFailed', { error: err?.message || t('world.select.toast.unknownError') }));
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
  setActiveTool('guide');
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
      <div class="bg-card rounded-2xl border border-border shadow-sm p-5 md:p-6 text-center flex flex-col gap-4">
        <div
          :class="[
            'border-2 border-dashed rounded-xl p-6 flex flex-col items-center gap-2 cursor-pointer transition-colors',
            isDragging
              ? 'border-primary bg-info-soft/70'
              : 'border-primary/60 bg-background hover:bg-secondary/40',
          ]"
          @click="triggerUpload"
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="onDrop"
        >
          <GuideIcon :item-id="893" :size="32">
            <Globe class="w-8 h-8 text-primary" />
          </GuideIcon>
          <span class="text-xs font-bold text-primary">{{ t('world.view.uploadHint') }}</span>
        </div>

        <WebSavePathHint kind="Worlds" @open-guide="openGuide" />
      </div>
    </div>
  </template>

  <div v-else class="max-w-4xl w-full mx-auto flex flex-col gap-3">
    <div class="bg-card border border-border rounded-xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
      <div class="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-background border border-border text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          @click="requestCloseWldFile"
        >
          <ArrowLeft class="w-3.5 h-3.5 text-primary" />
          <span>{{ desktop ? t('world.view.backToList') : t('world.view.back') }}</span>
        </button>
        <span class="font-mono text-xs font-semibold text-foreground truncate" :title="store.worldSourcePath || worldData.fileName">
          {{ worldData.fileName || store.worldFile.name }}
        </span>
        <span
          v-if="store.worldModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-secondary/60 border border-highlight/60 text-danger-foreground shrink-0"
        >
          {{ nativeWriteBack ? t('world.view.unsaved') : t('world.view.unexported') }}
        </span>
        <span
          v-else-if="nativeWriteBack && store.worldSourcePath"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-info-soft border border-info-border text-info-foreground shrink-0"
        >
          {{ t('world.view.saved') }}
        </span>
        <span
          v-else-if="nativeWriteBack"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-muted border border-border text-foreground-soft shrink-0"
        >
          {{ t('world.view.notSaved') }}
        </span>
      </div>

      <button
        type="button"
        class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
        @click="triggerUpload"
      >
        <FolderUp class="w-3.5 h-3.5 text-primary" />
        <span>{{ t('world.view.changeWorld') }}</span>
      </button>
    </div>

    <nav ref="worldNavRef" class="relative bg-card border border-border rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <SlidingIndicator :state="worldTabIndicator" class="rounded-lg bg-info-soft border border-info-border shadow-2xs" />
      <button
        v-for="tab in worldTabs"
        :key="tab.id"
        type="button"
        :data-tab-active="worldTabAttr(tab.id)"
        :disabled="tab.disabled"
        :class="[
          'relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 select-none border shrink-0',
          store.worldActiveTab === tab.id
            ? ['text-info-foreground font-semibold cursor-pointer', worldTabIndicator.fallback('bg-info-soft border-info-border shadow-2xs', 'border-transparent')]
            : tab.disabled
              ? 'text-muted-foreground/50 border-transparent cursor-not-allowed'
              : 'text-foreground font-semibold border-transparent hover:bg-muted/70 cursor-pointer',
        ]"
        @click="!tab.disabled && (store.worldActiveTab = tab.id)"
      >
        <GuideIcon :item-id="tab.itemId" :size="16">
          <Globe v-if="tab.id === 'basic'" class="w-3.5 h-3.5 text-primary" />
          <Sun v-else-if="tab.id === 'environment'" class="w-3.5 h-3.5 text-primary" />
          <Swords v-else-if="tab.id === 'bosses'" class="w-3.5 h-3.5 text-primary" />
          <Users v-else-if="tab.id === 'npcs'" class="w-3.5 h-3.5 text-primary" />
          <Package v-else-if="tab.id === 'containers'" class="w-3.5 h-3.5 text-primary" />
          <Wrench v-else-if="tab.id === 'tools'" class="w-3.5 h-3.5 text-primary" />
          <Sparkles v-else class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </nav>

    <div
      v-if="!worldData.canEditProperties && worldData.editDisabledCode"
      class="px-3 py-2 rounded-xl bg-secondary/35 border border-highlight/60 text-xs text-foreground flex items-start gap-2 leading-relaxed"
    >
      <AlertTriangle class="w-4 h-4 text-danger-foreground shrink-0 mt-0.5" />
      <span>{{ t(`world.view.editDisabled.${worldData.editDisabledCode}`) }}</span>
    </div>

    <div
      v-if="oversizedChests"
      class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300/80 text-xs text-foreground flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2 min-w-0">
        <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          {{ t('world.view.oversizedChests.detected', { count: oversizedChests.affectedCount, maxSlots: oversizedChests.maxSlots, bytes: formatCompactBytes(oversizedChests.reclaimableBytes) }) }}
        </span>
      </div>
      <Button
        size="xs"
        class="h-7 px-2.5 bg-primary hover:bg-primary-hover text-white shrink-0"
        @click="onRepairOversizedChests"
      >
        {{ t('world.view.oversizedChests.repairBtn') }}
      </Button>
    </div>

    <div :key="store.worldActiveTab" :class="worldTabAnimClass">
    <WorldBasicPanel v-if="store.worldActiveTab === 'basic'" />
    <WorldEnvironmentPanel
      v-else-if="store.worldActiveTab === 'environment' && worldData.canEditProperties"
    />
    <WorldBossesPanel
      v-else-if="store.worldActiveTab === 'bosses' && worldData.canEditProperties"
    />
    <WorldNpcsPanel
      v-else-if="store.worldActiveTab === 'npcs' && worldData.canEditProperties"
    />
    <WorldContainersPanel
      v-else-if="store.worldActiveTab === 'containers' && worldData.canEditProperties && (worldData.canEditChests || worldData.canEditSigns)"
    />
    <WorldJourneyPanel
      v-else-if="store.worldActiveTab === 'journey' && worldData.canEditProperties && worldData.hasCreativePowers"
    />
    <WorldToolsPanel
      v-else-if="store.worldActiveTab === 'tools' && worldData.canEditProperties"
    />
    </div>

    <AppModal
      :open="worldMapModalState.open && Boolean(worldData?.canEditProperties)"
      :title="t('world.view.mapModalTitle')"
      :subtitle="worldData?.props ? `${worldData.worldName || worldData.fileName} (${worldData.props.maxTilesX} × ${worldData.props.maxTilesY})` : undefined"
      max-width-class="max-w-6xl"
      panel-class="max-h-[94dvh]"
      body-class="p-3 overflow-y-auto overscroll-contain flex-1 min-h-0"
      @close="closeInteractiveWorldMap"
    >
      <WorldMapPreviewPanel
        v-if="worldMapModalState.open"
        embedded
        :initial-pick-mode="worldMapModalState.pickMode"
        :initial-radar-preset="worldMapModalState.radarPresetId"
        :initial-focus-point="worldMapModalState.focusPoint"
        :request-seq="worldMapModalState.requestSeq"
      />
    </AppModal>
  </div>
</template>
