<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AlertTriangle,
  Download,
  FolderUp,
  Globe,
  MapPin,
  Package,
  Sparkles,
  Sun,
  Swords,
  Users,
  Wrench,
  X,
} from 'lucide-vue-next';
import {
  closeWldFile,
  exportWldFile,
  loadWldFile,
  setActiveTool,
  setGuideSubTab,
  store,
} from '@/store';
import { Button } from '@/components/ui/button';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldBasicPanel from './WorldBasicPanel.vue';
import WorldEnvironmentPanel from './WorldEnvironmentPanel.vue';
import WorldBossesPanel from './WorldBossesPanel.vue';
import WorldNpcsPanel from './WorldNpcsPanel.vue';
import WorldContainersPanel from './WorldContainersPanel.vue';
import WorldJourneyPanel from './WorldJourneyPanel.vue';
import WorldToolsPanel from './WorldToolsPanel.vue';

const props = defineProps<{
  standalone?: boolean;
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);
const isDragging = ref(false);

const worldData = computed(() => store.worldData);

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

function triggerUpload() {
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

  <div v-if="!store.worldFile || !worldData" class="max-w-xl w-full mx-auto flex flex-col gap-3.5">
    <div class="bg-white rounded-2xl border border-[#EADFD9] shadow-sm p-5 md:p-6 text-center flex flex-col gap-4">
      <div class="flex flex-col items-center gap-1.5">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#F9D6DB]/55 border border-[#E598A3]/60 text-[#4A3F3D]">
          <GuideIcon :item-id="893" :size="14" :standalone="standalone">
            <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>地图存档</span>
        </span>
        <h2 class="text-base font-bold text-[#4A3F3D]">载入泰拉瑞亚地图</h2>
        <p class="text-xs text-[#8E807C]">本地解析与编辑 .wld 地图属性，支持国际服与心动版互转</p>
      </div>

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
        <span class="text-xs text-[#8E807C]">支持官方国际服与心动版</span>
      </div>

      <div class="bg-[#F9D6DB]/35 border border-[#E598A3]/60 rounded-xl p-3 text-left text-xs text-[#4A3F3D] leading-relaxed">
        如果你是在浏览器中使用本工具，且为 <strong>Android 11</strong> 及以上版本，请先将存档移动到浏览器可访问的目录（例如：<code class="px-1 py-0.5 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">Download</code> 文件夹）。如果你找不到存档位置，可以访问：<button type="button" class="font-bold text-[#739CBF] hover:underline cursor-pointer" @click="openGuide">存档寻找向导</button>。
      </div>

      <div class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-3 text-left text-xs text-[#8E807C] flex flex-col gap-1">
        <div class="font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="149" :size="14" :standalone="standalone">
            <MapPin class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>系统默认存档路径：</span>
        </div>
        <p>• <strong>Windows：</strong>文档 \ My Games \ Terraria \ Worlds</p>
        <p>• <strong>Android：</strong>Android/data/com.and.games505.TerrariaPaid/Worlds</p>
        <p>• <strong>iOS / iPad：</strong>文件 App \ 我的 iPhone/iPad \ Terraria \ Worlds</p>
      </div>
    </div>
  </div>

  <div v-else class="max-w-4xl w-full mx-auto flex flex-col gap-3">
    <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-1.5 shadow-2xs">
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
      </div>

      <div class="flex items-center justify-end gap-1.5 shrink-0 lg:ml-auto border-t border-[#EADFD9]/60 pt-1.5 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-2">
        <span
          v-if="store.worldModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F9D6DB]/60 border border-[#E598A3]/60 text-[#B84A5A]"
        >
          未导出修改
        </span>
        <button
          type="button"
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer"
          @click="triggerUpload"
        >
          <FolderUp class="w-3.5 h-3.5 text-[#739CBF]" />
          <span>更换地图</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-[#8E807C] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer"
          @click="closeWldFile"
        >
          <X class="w-3.5 h-3.5" />
          <span>关闭</span>
        </button>
      </div>
    </nav>

    <div
      v-if="!worldData.canEditProperties && worldData.editDisabledReason"
      class="px-3 py-2 rounded-xl bg-[#F9D6DB]/35 border border-[#E598A3]/60 text-xs text-[#4A3F3D] flex items-start gap-2 leading-relaxed"
    >
      <AlertTriangle class="w-4 h-4 text-[#B84A5A] shrink-0 mt-0.5" />
      <span>{{ worldData.editDisabledReason }}</span>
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
  </div>
</template>
