<script setup lang="ts">
import { ref } from 'vue';
import { ArrowLeft, FolderUp } from 'lucide-vue-next';
import { loadPlrFile, requestClosePlrFile, showToast, store } from '@/store';
import { getStorageAdapter, hasNativeLibrary, hasNativeWriteBack, pickSaveFile } from '@/platform/saveStorage';
import { getItemSpriteStyle } from '@/utils/sprite';

const tabs = [
  { id: 'character', label: '属性', itemId: 29 },       // 生命水晶
  { id: 'inventory', label: '背包仓库', itemId: 48 },    // 宝箱
  { id: 'equipment', label: '装备配置', itemId: 559 },   // 神圣面具
  { id: 'buff', label: '状态增益', itemId: 292 },         // 铁皮药水
  { id: 'research', label: '旅途图鉴', itemId: 149 }      // 复制研究
] as const;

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
      showToast(`打开文件失败：${err?.message || '未知错误'}`);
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
          <span>{{ nativeLibrary ? '返回列表' : '返回' }}</span>
        </button>
        <span class="font-mono text-xs font-semibold text-[#4A3F3D] truncate" :title="store.plrSourcePath || store.fileName">
          {{ store.fileName }}
        </span>
        <span
          v-if="store.isModified"
          class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F9D6DB]/60 border border-[#E598A3]/60 text-[#B84A5A] shrink-0"
        >
          {{ nativeWriteBack ? '未保存修改' : '未导出修改' }}
        </span>
        <span
          v-else-if="nativeWriteBack && store.plrSourcePath"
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
        <span>更换角色</span>
      </button>
    </div>

    <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        :class="[
          'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer select-none border shrink-0',
          store.activeTab === t.id
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
            : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]/70'
        ]"
        @click="store.activeTab = t.id"
      >
        <span
          class="inline-block shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.15)]"
          :style="getItemSpriteStyle(t.itemId, 18)"
        ></span>
        <span>{{ t.label }}</span>
      </button>
    </nav>
  </div>
</template>
