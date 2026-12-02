<script setup lang="ts">
import { computed } from 'vue';
import {
  store,
  exportPlrFile,
  exportWldFile,
  savePlrToDisk,
  savePlrAs,
  saveWldToDisk,
  saveWldAs,
  setActiveTool,
} from '@/store';
import { Button } from '@/components/ui/button';
import { getItemSpriteStyle } from '@/utils/sprite';
import { hasNativeWriteBack } from '@/platform/saveStorage';
import { updateState } from '@/platform/updateChecker';

const nativeWriteBack = hasNativeWriteBack();
const canSavePlrDirect = computed(() => Boolean(store.plrSourcePath || store.plrTargetDir));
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
                type="button"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === 'plr'
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
                ]"
                @click="setActiveTool('plr')"
              >
                <span :style="getItemSpriteStyle(48, 14)"></span>
                <span>角色存档</span>
              </button>
              <button
                type="button"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === 'wld'
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
                ]"
                @click="setActiveTool('wld')"
              >
                <span :style="getItemSpriteStyle(893, 14)"></span>
                <span>地图存档</span>
              </button>
              <button
                type="button"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === 'pixelart'
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
                ]"
                @click="setActiveTool('pixelart')"
              >
                <span :style="getItemSpriteStyle(1071, 14)"></span>
                <span>像素画选色</span>
              </button>
              <button
                type="button"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === 'guide'
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
                ]"
                @click="setActiveTool('guide')"
              >
                <span :style="getItemSpriteStyle(149, 14)"></span>
                <span>存档向导</span>
              </button>
              <button
                type="button"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none',
                  store.activeTool === 'about'
                    ? 'bg-[#739CBF] text-white shadow-2xs'
                    : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
                ]"
                title="关于与客户端下载"
                @click="setActiveTool('about')"
              >
                <span :style="getItemSpriteStyle(757, 14)"></span>
                <span>关于</span>
                <span
                  v-if="updateState.hasUpdate"
                  :class="[
                    'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0',
                    store.activeTool === 'about' ? 'ring-1 ring-white/80' : ''
                  ]"
                  :title="`发现新版本 v${updateState.latestVersion}`"
                ></span>
              </button>
            </div>
          </div>
        </div>

        <!-- 右侧：存档保存/导出操作 -->
        <div class="flex items-center gap-2 shrink-0">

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
              <span>{{ store.plrSourcePath ? '保存写回' : '保存到目录' }}</span>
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
              {{ canSavePlrDirect ? '另存为' : '保存 .plr' }}
            </Button>
          </template>
          <Button
            v-else
            variant="default"
            size="sm"
            class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-2.5"
            @click="exportPlrFile"
          >
            导出 .plr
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
              <span>保存写回</span>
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
              {{ store.worldSourcePath ? '另存为' : '保存 .wld' }}
            </Button>
          </template>
          <Button
            v-else
            variant="default"
            size="sm"
            class="h-8 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-sm px-2.5"
            @click="exportWldFile"
          >
            导出 .wld
          </Button>
        </div>
        </div>
      </div>

      <!-- 移动端紧凑功能切换栏 -->
      <div class="grid grid-cols-5 gap-1 md:hidden bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-0.5">
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap',
            store.activeTool === 'plr'
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          @click="setActiveTool('plr')"
        >
          <span :style="getItemSpriteStyle(48, 13)"></span>
          <span class="sm:hidden">角色</span>
          <span class="hidden sm:inline">角色存档</span>
        </button>
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap',
            store.activeTool === 'wld'
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          @click="setActiveTool('wld')"
        >
          <span :style="getItemSpriteStyle(893, 13)"></span>
          <span class="sm:hidden">地图</span>
          <span class="hidden sm:inline">地图存档</span>
        </button>
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap',
            store.activeTool === 'pixelart'
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          @click="setActiveTool('pixelart')"
        >
          <span :style="getItemSpriteStyle(1071, 13)"></span>
          <span class="sm:hidden">像素画</span>
          <span class="hidden sm:inline">像素画选色</span>
        </button>
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap',
            store.activeTool === 'guide'
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          @click="setActiveTool('guide')"
        >
          <span :style="getItemSpriteStyle(149, 13)"></span>
          <span class="sm:hidden">向导</span>
          <span class="hidden sm:inline">存档向导</span>
        </button>
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer select-none whitespace-nowrap',
            store.activeTool === 'about'
              ? 'bg-[#739CBF] text-white shadow-2xs'
              : 'text-[#4A3F3D] hover:bg-[#EFE7E2]'
          ]"
          title="关于与客户端下载"
          @click="setActiveTool('about')"
        >
          <span :style="getItemSpriteStyle(757, 13)"></span>
          <span>关于</span>
          <span
            v-if="updateState.hasUpdate"
            :class="[
              'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0',
              store.activeTool === 'about' ? 'ring-1 ring-white/80' : ''
            ]"
            :title="`发现新版本 v${updateState.latestVersion}`"
          ></span>
        </button>
      </div>
    </div>
  </header>
</template>
