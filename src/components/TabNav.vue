<script setup lang="ts">
import { ref } from 'vue';
import { FolderUp, X } from 'lucide-vue-next';
import { closePlrFile, loadPlrFile, store } from '@/store';
import { getItemSpriteStyle } from '@/utils/sprite';

const tabs = [
  { id: 'character', label: '属性', itemId: 29 },       // 生命水晶
  { id: 'inventory', label: '背包仓库', itemId: 48 },    // 宝箱
  { id: 'equipment', label: '装备配置', itemId: 559 },   // 神圣面具
  { id: 'buff', label: '状态增益', itemId: 292 },         // 铁皮药水
  { id: 'research', label: '旅途图鉴', itemId: 149 }      // 复制研究
] as const;

const fileInput = ref<HTMLInputElement | null>(null);

function triggerUpload() {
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
  <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 flex flex-col xl:flex-row xl:items-center justify-between gap-1.5 shadow-2xs">
    <input
      ref="fileInput"
      type="file"
      accept=".plr, application/octet-stream, application/*"
      class="hidden"
      @change="handleFileChange"
    />

    <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
          :style="{ ...getItemSpriteStyle(t.itemId, 18), imageRendering: 'pixelated' }"
        ></span>
        <span>{{ t.label }}</span>
      </button>
    </div>

    <div class="flex items-center justify-end gap-1.5 shrink-0 xl:ml-auto border-t border-[#EADFD9]/60 pt-1.5 xl:border-t-0 xl:pt-0 xl:border-l xl:pl-2">
      <span
        v-if="store.isModified"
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
        <span>更换角色</span>
      </button>
      <button
        type="button"
        class="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-[#8E807C] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer"
        @click="closePlrFile"
      >
        <X class="w-3.5 h-3.5" />
        <span>关闭</span>
      </button>
    </div>
  </nav>
</template>
