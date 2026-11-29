<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { FileText, Package, Search, Trash2 } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import type { WldChest } from '@/core/wld';
import { useVirtualGrid } from '@/composables/useVirtualGrid';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';

const props = defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const chests = computed(() => store.worldData?.chests?.chests ?? []);
const signs = computed(() => store.worldData?.signs ?? []);

const activeSubTab = ref<'chests' | 'signs'>('chests');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'chests' | 'signs'; label: string; itemId: number }> = [];
  if (worldData.value?.canEditChests) {
    tabs.push({ id: 'chests', label: `全图箱子 (${chests.value.length})`, itemId: 48 });
  }
  if (worldData.value?.canEditSigns) {
    tabs.push({ id: 'signs', label: `全图标牌类 (${signs.value.length})`, itemId: 171 });
  }
  return tabs;
});

// 箱子列表检索与虚拟滚动
const chestQuery = ref('');
const chestFilter = ref<'all' | 'nonEmpty' | 'named'>('nonEmpty');
const chestScrollEl = ref<HTMLElement | null>(null);

function getItemName(id: number): string {
  if (id <= 0) return '空';
  return store.itemsMap.get(id)?.name ?? `物品 #${id}`;
}

function getPrefixName(prefix: number): string {
  if (prefix <= 0) return '';
  return store.prefixesMap.get(prefix)?.name ?? `词缀 #${prefix}`;
}

const filteredChests = computed(() => {
  const q = chestQuery.value.trim().toLowerCase();
  const list: Array<{ idx: number; chest: WldChest; nonEmpty: number }> = [];

  chests.value.forEach((chest, idx) => {
    const nonEmptyItems = chest.items.filter((it) => it.stack > 0 && it.id > 0);
    if (chestFilter.value === 'nonEmpty' && nonEmptyItems.length === 0) return;
    if (chestFilter.value === 'named' && !chest.name.trim()) return;

    if (q) {
      const nameMatch = chest.name.toLowerCase().includes(q);
      const coordMatch = `${chest.x},${chest.y}`.includes(q) || String(idx + 1) === q;
      const itemMatch = nonEmptyItems.some((it) => {
        if (String(it.id) === q) return true;
        const meta = store.itemsMap.get(it.id);
        if (!meta) return false;
        return (
          meta.name.toLowerCase().includes(q) ||
          meta.en.toLowerCase().includes(q) ||
          meta.py.toLowerCase().includes(q) ||
          meta.pys.toLowerCase().includes(q)
        );
      });
      if (!nameMatch && !coordMatch && !itemMatch) return;
    }

    list.push({ idx, chest, nonEmpty: nonEmptyItems.length });
  });
  return list;
});

const {
  containerHeight: chestBoxHeight,
  totalHeight: chestTotalHeight,
  visibleRows: visibleChestRows,
  onScroll: onChestScroll,
  resetScroll: resetChestScroll,
} = useVirtualGrid(filteredChests, { rowHeight: 96, containerHeight: 460 });

watch([chestQuery, chestFilter], () => {
  resetChestScroll(chestScrollEl.value);
});

// 箱子弹窗编辑状态
const activeChestIdx = ref<number | null>(null);
const activeSlotIdx = ref(0);
const itemSearchModalOpen = ref(false);
const itemSearchQuery = ref('');

const activeChest = computed(() =>
  activeChestIdx.value !== null ? chests.value[activeChestIdx.value] ?? null : null
);

const activeSlot = computed(() =>
  activeChest.value ? activeChest.value.items[activeSlotIdx.value] ?? null : null
);

const filteredDbItems = computed(() => {
  const q = itemSearchQuery.value.trim().toLowerCase();
  const list = store.itemsList;
  if (!q) return list.slice(0, 60);
  const out = [];
  for (const it of list) {
    if (
      String(it.id) === q ||
      it.name.toLowerCase().includes(q) ||
      it.en.toLowerCase().includes(q) ||
      it.py.toLowerCase().includes(q) ||
      it.pys.toLowerCase().includes(q)
    ) {
      out.push(it);
      if (out.length >= 60) break;
    }
  }
  return out;
});

function openChestModal(idx: number) {
  activeChestIdx.value = idx;
  activeSlotIdx.value = 0;
}

function clearChestSlot(slotIdx: number) {
  if (!activeChest.value) return;
  activeChest.value.items[slotIdx] = { id: 0, stack: 0, prefix: 0 };
  markWorldModified();
}

function clearWholeChest() {
  if (!activeChest.value) return;
  activeChest.value.items = activeChest.value.items.map(() => ({ id: 0, stack: 0, prefix: 0 }));
  markWorldModified();
  showToast('已清空该箱子内的全部物品');
}

function updateSlotId(rawId: number) {
  if (!activeChest.value) return;
  const cleanId = Math.max(0, Number.isFinite(rawId) ? Math.trunc(rawId) : 0);
  const cur = activeChest.value.items[activeSlotIdx.value];
  if (cleanId <= 0) {
    activeChest.value.items[activeSlotIdx.value] = { id: 0, stack: 0, prefix: 0 };
  } else {
    activeChest.value.items[activeSlotIdx.value] = {
      id: cleanId,
      stack: cur && cur.stack > 0 ? cur.stack : 1,
      prefix: cur?.prefix ?? 0,
    };
  }
  markWorldModified();
}

function pickDbItem(itemId: number, defaultStack: number) {
  if (!activeChest.value) return;
  const cur = activeChest.value.items[activeSlotIdx.value];
  activeChest.value.items[activeSlotIdx.value] = {
    id: itemId,
    stack: cur && cur.stack > 0 ? Math.min(defaultStack || 9999, cur.stack) : 1,
    prefix: cur?.prefix ?? 0,
  };
  markWorldModified();
  itemSearchModalOpen.value = false;
  itemSearchQuery.value = '';
}

// 告示牌检索
const signQuery = ref('');
const filteredSigns = computed(() => {
  const q = signQuery.value.trim().toLowerCase();
  return signs.value
    .map((sign, idx) => ({ idx, sign }))
    .filter(({ sign, idx }) => {
      if (!q) return true;
      return (
        sign.text.toLowerCase().includes(q) ||
        `${sign.x},${sign.y}`.includes(q) ||
        String(idx + 1) === q
      );
    });
});
</script>

<template>
  <div v-if="worldData" class="flex flex-col gap-3">
    <div
      v-if="subTabs.length > 1"
      class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_#EADFD9] overflow-x-auto overflow-y-hidden no-scrollbar"
    >
      <button
        v-for="tab in subTabs"
        :key="tab.id"
        type="button"
        :class="[
          'flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
          activeSubTab === tab.id
            ? 'border-[#739CBF] text-[#2F658D] bg-white/80 font-bold'
            : 'border-transparent text-[#8E807C] font-semibold hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/40',
        ]"
        @click="activeSubTab = tab.id"
      >
        <GuideIcon :item-id="tab.itemId" :size="15" :standalone="standalone">
          <Package v-if="tab.id === 'chests'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <FileText v-else class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card v-if="activeSubTab === 'chests' && worldData.canEditChests" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center justify-between gap-2">
          <span class="flex items-center gap-1.5">
            <GuideIcon :item-id="48" :size="14" :standalone="standalone">
              <Package class="w-3.5 h-3.5 text-[#739CBF]" />
            </GuideIcon>
            <span>全图箱子检索与物品编辑</span>
          </span>
          <span class="text-[11px] font-mono text-[#8E807C]">
            匹配 {{ filteredChests.length }} / {{ chests.length }}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-wrap items-center gap-2">
          <div class="relative flex-1 min-w-[200px]">
            <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              v-model="chestQuery"
              type="text"
              placeholder="搜索箱子名、内部物品名称/拼音/ID 或坐标..."
              class="h-7 pl-8 text-xs bg-white border-[#EADFD9] text-[#4A3F3D]"
            />
          </div>

          <div class="flex items-center gap-1">
            <button
              v-for="tab in ([
                { id: 'nonEmpty', label: '仅非空' },
                { id: 'all', label: '全部' },
                { id: 'named', label: '已命名' },
              ] as const)"
              :key="tab.id"
              type="button"
              :class="[
                'h-7 px-2.5 rounded-lg text-[11px] border transition-colors cursor-pointer',
                chestFilter === tab.id
                  ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                  : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
              ]"
              @click="chestFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div
          v-if="filteredChests.length === 0"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] text-center text-xs text-[#8E807C]"
        >
          未找到符合条件的箱子
        </div>

        <div
          v-else
          ref="chestScrollEl"
          class="relative w-full overflow-y-auto border border-[#EADFD9] rounded-xl bg-[#FFF7F2] p-2"
          :style="{ height: `${chestBoxHeight}px` }"
          @scroll="onChestScroll"
        >
          <div class="relative w-full" :style="{ height: `${chestTotalHeight}px` }">
            <div
              v-for="vRow in visibleChestRows"
              :key="vRow.rowIndex"
              class="grid grid-cols-1 md:grid-cols-2 gap-2 px-0.5"
              :style="{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '96px',
                transform: `translateY(${vRow.offsetY}px)`,
              }"
            >
              <button
                v-for="entry in vRow.items"
                :key="entry.idx"
                type="button"
                class="h-[88px] p-2.5 rounded-xl bg-white hover:bg-[#EFE7E2]/70 border border-[#EADFD9] text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer overflow-hidden"
                @click="openChestModal(entry.idx)"
              >
                <div class="flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="px-1.5 py-0.5 rounded bg-[#FFF7F2] border border-[#EADFD9] font-mono text-[10px] text-[#8E807C] shrink-0">
                      #{{ entry.idx + 1 }}
                    </span>
                    <span class="font-bold text-[#4A3F3D] truncate">
                      {{ entry.chest.name.trim() || '未命名箱子' }}
                    </span>
                  </div>
                  <span class="font-mono text-[11px] text-[#2F658D] shrink-0">
                    ({{ entry.chest.x }}, {{ entry.chest.y }}) · {{ entry.nonEmpty }}/{{ entry.chest.maxItems }}
                  </span>
                </div>

                <div class="flex items-center gap-1 overflow-hidden">
                  <template
                    v-for="(slot, sIdx) in entry.chest.items.filter((i) => i.stack > 0 && i.id > 0).slice(0, 4)"
                    :key="sIdx"
                  >
                    <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FFF7F2] border border-[#EADFD9] text-[10px] text-[#4A3F3D] shrink-0">
                      <GuideIcon :item-id="slot.id" :size="13" :standalone="props.standalone" />
                      <span class="max-w-[58px] truncate">{{ getItemName(slot.id) }}</span>
                      <span v-if="slot.stack > 1" class="font-mono text-[#8E807C]">×{{ slot.stack }}</span>
                    </span>
                  </template>
                  <span v-if="entry.nonEmpty === 0" class="text-[11px] text-[#8E807C]">空箱</span>
                  <span v-else-if="entry.nonEmpty > 4" class="text-[10px] text-[#8E807C] shrink-0">
                    +{{ entry.nonEmpty - 4 }}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else-if="worldData.canEditSigns" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center justify-between gap-2">
          <span class="flex items-center gap-1.5">
            <GuideIcon :item-id="171" :size="14" :standalone="standalone">
              <FileText class="w-3.5 h-3.5 text-[#739CBF]" />
            </GuideIcon>
            <span>全图标牌类文字编辑</span>
            <span class="text-[10px] font-normal text-[#8E807C]">（含告示牌 / 墓碑 / 广播盒）</span>
          </span>
          <span class="text-[11px] font-mono text-[#8E807C]">共 {{ signs.length }} 个</span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div v-if="signs.length > 0" class="relative">
          <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="signQuery"
            type="text"
            placeholder="搜索标牌、墓碑或广播盒文字与坐标..."
            class="h-8 pl-8 text-xs bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
          />
        </div>

        <div
          v-if="filteredSigns.length === 0"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] text-center text-xs text-[#8E807C]"
        >
          {{ signs.length === 0 ? '该地图暂无已写入文字的标牌类对象' : '未找到匹配的标牌类记录' }}
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div
            v-for="item in filteredSigns"
            :key="`${item.idx}-${item.sign.x}-${item.sign.y}`"
            class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5 text-xs"
          >
            <div class="flex items-center justify-between text-[11px] text-[#8E807C]">
              <span class="font-bold text-[#4A3F3D]">标牌 #{{ item.idx + 1 }}</span>
              <span class="font-mono text-[#2F658D]">({{ item.sign.x }}, {{ item.sign.y }})</span>
            </div>
            <textarea
              :value="item.sign.text"
              rows="3"
              class="w-full p-2 rounded-lg border border-[#EADFD9] bg-white text-xs text-[#4A3F3D] outline-none resize-y focus:border-[#739CBF]"
              @input="item.sign.text = ($event.target as HTMLTextAreaElement).value; markWorldModified()"
            ></textarea>
          </div>
        </div>
      </CardContent>
    </Card>

    <AppModal
      :open="activeChest !== null"
      :title="activeChest ? `编辑箱子 #${(activeChestIdx ?? 0) + 1}` : '编辑箱子'"
      :subtitle="activeChest ? `图块坐标 (${activeChest.x}, ${activeChest.y}) · 共 ${activeChest.maxItems} 格` : undefined"
      max-width-class="max-w-2xl"
      body-class="p-3 overflow-y-auto overscroll-contain flex flex-col gap-3"
      @close="activeChestIdx = null"
    >
      <template #icon>
        <GuideIcon :item-id="48" :size="16" :standalone="standalone">
          <Package class="w-4 h-4 text-[#739CBF]" />
        </GuideIcon>
      </template>

      <template v-if="activeChest">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-semibold text-[#4A3F3D] shrink-0">箱子名称</span>
          <Input
            :model-value="activeChest.name"
            type="text"
            placeholder="未命名箱子"
            class="h-7 flex-1 min-w-[160px] text-xs bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
            @update:model-value="(val: string | number) => { if (activeChest) { activeChest.name = String(val); markWorldModified(); } }"
          />
          <Button
            variant="outline"
            size="xs"
            class="h-7 px-2 border-[#EADFD9] bg-white text-[#B84A5A] hover:bg-[#FDECEF] gap-1"
            @click="clearWholeChest"
          >
            <Trash2 class="w-3 h-3" />
            <span>清空此箱</span>
          </Button>
        </div>

        <div class="grid grid-cols-5 sm:grid-cols-8 gap-1.5">
          <button
            v-for="(slot, sIdx) in activeChest.items"
            :key="sIdx"
            type="button"
            :title="slot.stack > 0 ? `${getPrefixName(slot.prefix)} ${getItemName(slot.id)} ×${slot.stack}` : `空槽位 #${sIdx + 1}`"
            :class="[
              'relative h-12 rounded-lg border flex flex-col items-center justify-center p-1 transition-all cursor-pointer',
              activeSlotIdx === sIdx
                ? 'bg-[#EEF4F9] border-[#739CBF] ring-1 ring-[#739CBF] shadow-2xs'
                : 'bg-[#FFF7F2] border-[#EADFD9] hover:bg-[#EFE7E2]',
            ]"
            @click="activeSlotIdx = sIdx"
          >
            <template v-if="slot.stack > 0 && slot.id > 0">
              <GuideIcon :item-id="slot.id" :size="20" :standalone="standalone">
                <span class="text-[10px] font-mono text-[#2F658D]">#{{ slot.id }}</span>
              </GuideIcon>
              <span
                v-if="slot.stack > 1"
                class="absolute bottom-0.5 right-1 text-[9px] font-mono font-bold text-[#4A3F3D]"
              >
                {{ slot.stack }}
              </span>
            </template>
            <span v-else class="text-[9px] font-mono text-[#8E807C]/50">{{ sIdx + 1 }}</span>
          </button>
        </div>

        <div
          v-if="activeSlot"
          class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col gap-2 text-xs"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold text-[#4A3F3D]">
              槽位 #{{ activeSlotIdx + 1 }}：
              <span class="text-[#2F658D]">
                {{ activeSlot.stack > 0 && activeSlot.id > 0 ? getItemName(activeSlot.id) : '空' }}
              </span>
            </span>
            <div class="flex items-center gap-1.5">
              <Button
                v-if="store.itemsList.length > 0"
                variant="secondary"
                size="xs"
                class="h-6 px-2 text-[11px] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dce9f5]"
                @click="itemSearchModalOpen = true"
              >
                选择物品
              </Button>
              <Button
                variant="outline"
                size="xs"
                class="h-6 px-2 text-[11px] border-[#EADFD9] bg-white text-[#8E807C]"
                @click="clearChestSlot(activeSlotIdx)"
              >
                清空此格
              </Button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label class="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C] shrink-0">物品 ID</span>
              <input
                :value="activeSlot.id"
                type="number"
                min="0"
                class="w-20 h-6 text-center font-mono font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                @input="updateSlotId(Number(($event.target as HTMLInputElement).value))"
              />
            </label>

            <label class="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C] shrink-0">数量</span>
              <input
                :value="activeSlot.stack"
                type="number"
                min="0"
                max="32767"
                :disabled="activeSlot.id <= 0"
                class="w-20 h-6 text-center font-mono font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none disabled:opacity-50"
                @input="activeSlot.stack = Math.max(0, Math.min(32767, Number(($event.target as HTMLInputElement).value) || 0)); markWorldModified()"
              />
            </label>

            <label class="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C] shrink-0">词缀</span>
              <select
                v-if="store.prefixesList.length > 0"
                :value="activeSlot.prefix"
                :disabled="activeSlot.id <= 0"
                class="flex-1 min-w-0 h-6 rounded border border-[#EADFD9] bg-[#FFF7F2] text-[11px] font-semibold text-[#4A3F3D] outline-none"
                @change="activeSlot.prefix = Number(($event.target as HTMLSelectElement).value); markWorldModified()"
              >
                <option :value="0">无词缀</option>
                <option v-for="pfx in store.prefixesList" :key="pfx.id" :value="pfx.id">
                  #{{ pfx.id }} {{ pfx.name }}
                </option>
              </select>
              <input
                v-else
                :value="activeSlot.prefix"
                type="number"
                min="0"
                max="255"
                :disabled="activeSlot.id <= 0"
                class="w-16 h-6 text-center font-mono font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none disabled:opacity-50"
                @input="activeSlot.prefix = Math.max(0, Math.min(255, Number(($event.target as HTMLInputElement).value) || 0)); markWorldModified()"
              />
            </label>
          </div>
        </div>
      </template>
    </AppModal>

    <AppModal
      :open="itemSearchModalOpen"
      title="选择放入箱子的物品"
      max-width-class="max-w-lg"
      z-index-class="z-[80]"
      body-class="p-2.5 overflow-y-auto overscroll-contain flex flex-col gap-2"
      @close="itemSearchModalOpen = false; itemSearchQuery = ''"
    >
      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          v-model="itemSearchQuery"
          type="text"
          placeholder="搜索物品中文名、英文名、拼音或 ID..."
          class="h-8 pl-8 text-xs bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
        />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <button
          v-for="it in filteredDbItems"
          :key="it.id"
          type="button"
          class="p-1.5 rounded-lg border border-[#EADFD9] bg-[#FFF7F2] hover:bg-[#EFE7E2] text-left flex items-center gap-2 transition-colors cursor-pointer"
          @click="pickDbItem(it.id, it.stack)"
        >
          <div class="w-6 h-6 rounded bg-white border border-[#EADFD9] flex items-center justify-center shrink-0">
            <GuideIcon :item-id="it.id" :size="18" :standalone="standalone" />
          </div>
          <span class="text-xs font-semibold text-[#4A3F3D] truncate flex-1">{{ it.name }}</span>
          <span class="text-[10px] font-mono text-[#8E807C] shrink-0">#{{ it.id }}</span>
        </button>
      </div>
    </AppModal>
  </div>
</template>
