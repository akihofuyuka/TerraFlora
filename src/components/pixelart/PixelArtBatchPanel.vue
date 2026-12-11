<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { Ban, ChevronDown, ChevronUp, Copy, Download, PackagePlus, Plus, Stamp, Star, X } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { showToast, store } from '@/store';
import { copyText } from '@/platform/clipboard';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  exportBlueprintPng,
  materialKey,
  normalizeKeyList,
  toggleKeyInList,
  type BatchConvertResult,
  type BomEntry,
  type MatchOptions,
  type MaterialsRepository,
  type TagCounts,
} from '@/core/pixelArt';
import PixelArtFilterBar from './PixelArtFilterBar.vue';
import PixelArtStampModal from './PixelArtStampModal.vue';

const props = defineProps<{
  result: BatchConvertResult;
  previewCanvas: HTMLCanvasElement | null;
  options: MatchOptions;
  repository: MaterialsRepository;
  tagCounts: TagCounts;
  dithering: boolean;
  skipTransparent: boolean;
  maxColors: number | null;
  despeckle: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:options', value: MatchOptions): void;
  (e: 'update:dithering', value: boolean): void;
  (e: 'update:skipTransparent', value: boolean): void;
  (e: 'update:maxColors', value: number | null): void;
  (e: 'update:despeckle', value: boolean): void;
}>();

const exportingBlueprint = ref(false);
const showDetails = ref(false);
const showStampModal = ref(false);
const MAX_PLR_STACK = 2_147_483_647;

const colorLimitPresets: Array<number | null> = [null, 8, 16, 24, 32, 64];
const customMaxColorsText = ref('');
let colorLimitTimer: ReturnType<typeof setTimeout> | null = null;

function clearColorLimitTimer() {
  if (colorLimitTimer !== null) {
    clearTimeout(colorLimitTimer);
    colorLimitTimer = null;
  }
}

watch(
  () => props.maxColors,
  (val) => {
    if (val == null) {
      customMaxColorsText.value = '';
    }
  }
);

onUnmounted(() => {
  clearColorLimitTimer();
});

function selectColorLimitPreset(preset: number | null) {
  clearColorLimitTimer();
  customMaxColorsText.value = '';
  emit('update:maxColors', preset);
}

function commitCustomColorLimit(normalizeText = false) {
  clearColorLimitTimer();
  const raw = customMaxColorsText.value.trim();
  if (!raw) {
    emit('update:maxColors', null);
    return;
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    customMaxColorsText.value = '';
    emit('update:maxColors', null);
    return;
  }
  const clamped = Math.max(2, Math.min(256, parsed));
  if (normalizeText) {
    customMaxColorsText.value = String(clamped);
  }
  emit('update:maxColors', clamped);
}

function onCustomColorInput(e: Event) {
  const input = e.target as HTMLInputElement;
  const clean = input.value.replace(/\D/g, '').slice(0, 3);
  customMaxColorsText.value = clean;
  if (input.value !== clean) {
    input.value = clean;
  }
  clearColorLimitTimer();
  if (!clean) {
    emit('update:maxColors', null);
    return;
  }
  colorLimitTimer = setTimeout(() => {
    commitCustomColorLimit(false);
  }, 180);
}

interface PaintSummary {
  paintId: number;
  paintName: string;
  paintItemId: number;
  count: number;
}

const paintSummaries = computed<PaintSummary[]>(() => {
  const map = new Map<number, PaintSummary>();
  for (const entry of props.result.bom) {
    if (entry.paintId <= 0 || !entry.paintItemId) continue;
    const prev = map.get(entry.paintId);
    if (prev) {
      prev.count += entry.count;
    } else {
      map.set(entry.paintId, {
        paintId: entry.paintId,
        paintName: entry.paintName,
        paintItemId: entry.paintItemId,
        count: entry.count,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
});

function getEmptyPlayerSlots(): Array<{ id: number; stack: number; prefix: number }> {
  const player = store.player;
  if (!player) return [];
  const containers = [
    player.inventory.slice(0, 50),
    player.bank,
    player.bank2,
    player.bank3,
    player.bank4,
  ];
  const slots: Array<{ id: number; stack: number; prefix: number }> = [];
  for (const box of containers) {
    for (const slot of box) {
      if (slot && slot.id === 0) slots.push(slot);
    }
  }
  return slots;
}

const availableEmptySlotCount = computed(() => getEmptyPlayerSlots().length);

const includedSet = computed(() => new Set(normalizeKeyList(props.options.includedMaterialKeys)));

function excludeBomMaterial(entry: BomEntry) {
  const key = materialKey(entry.material);
  const { next } = toggleKeyInList(props.options.excludedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    excludedMaterialKeys: next,
  });
  showToast(`已屏蔽 ${entry.material.name} 并重新计算整图`);
}

function toggleIncludeBom(entry: BomEntry) {
  const key = materialKey(entry.material);
  const { next, added } = toggleKeyInList(props.options.includedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    includedMaterialKeys: next,
  });
  showToast(
    added
      ? `已将 ${entry.material.name} 加入自选清单（共 ${next.length} 项）`
      : `已将 ${entry.material.name} 移出自选清单`
  );
}

async function copyBomText() {
  if (props.result.bom.length === 0) return;
  const lines = [
    `TerraFlora 像素画材料清单 (${props.result.columns}×${props.result.rows} 图格，共 ${props.result.filledCells} 格)`,
    ...props.result.bom.map(
      (b) =>
        `- ${b.material.name} [${b.material.kind === 'tile' ? '方块' : '墙壁'}] | 物品ID ${b.material.itemId}-${b.paintName}-#${b.hex} | ${b.count} 个`
    ),
  ];
  if (paintSummaries.value.length > 0) {
    lines.push('', '油漆总需求：');
    for (const p of paintSummaries.value) {
      lines.push(`- ${p.paintName} (物品ID ${p.paintItemId}): ${p.count} 桶`);
    }
  }
  const ok = await copyText(lines.join('\n'), '材料采购清单');
  showToast(ok ? '已复制完整材料采购清单' : '复制失败，请手动复制');
}

async function downloadBlueprint() {
  if (!props.previewCanvas || exportingBlueprint.value) return;
  exportingBlueprint.value = true;
  try {
    const blob = await exportBlueprintPng(props.previewCanvas);
    const res = await exportFile({
      fileName: `terraflora-blueprint-${props.result.columns}x${props.result.rows}.png`,
      mimeType: 'image/png',
      category: 'image',
      data: blob,
    });
    if (!res.cancelled) showToast(formatExportToast('施工图纸', res));
  } catch {
    showToast('图纸导出失败（画布可能过大）');
  } finally {
    exportingBlueprint.value = false;
  }
}

async function downloadRawPixelPng() {
  if (!props.previewCanvas) return;
  const blob = await new Promise<Blob | null>((resolve) =>
    props.previewCanvas!.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    showToast('导出失败');
    return;
  }
  const res = await exportFile({
    fileName: `terraflora-pixels-${props.result.columns}x${props.result.rows}.png`,
    mimeType: 'image/png',
    category: 'image',
    data: blob,
  });
  if (!res.cancelled) showToast(formatExportToast('1:1 像素图', res));
}

function grantMaterialsToPlayer() {
  const player = store.player;
  if (!player) return;

  const itemCounts = new Map<number, number>();
  for (const entry of props.result.bom) {
    itemCounts.set(entry.material.itemId, (itemCounts.get(entry.material.itemId) ?? 0) + entry.count);
    if (entry.paintItemId) {
      itemCounts.set(entry.paintItemId, (itemCounts.get(entry.paintItemId) ?? 0) + entry.count);
    }
  }

  const emptySlots = getEmptyPlayerSlots();
  let slotCursor = 0;
  let placedSlots = 0;
  let overflowSlots = 0;

  for (const [itemId, totalCount] of itemCounts.entries()) {
    let remaining = totalCount;
    while (remaining > 0) {
      const amt = Math.min(remaining, MAX_PLR_STACK);
      remaining -= amt;
      if (slotCursor < emptySlots.length) {
        emptySlots[slotCursor].id = itemId;
        emptySlots[slotCursor].stack = amt;
        emptySlots[slotCursor].prefix = 0;
        slotCursor++;
        placedSlots++;
      } else {
        overflowSlots++;
      }
    }
  }

  if (placedSlots > 0) {
    store.isModified = true;
  }

  if (placedSlots === 0) {
    showToast('当前角色背包与仓库已满，未能放入材料');
  } else if (overflowSlots > 0) {
    showToast(`已向「${player.name}」放入 ${placedSlots} 格材料，另有 ${overflowSlots} 项因空位不足未放入`);
  } else {
    showToast(`已向「${player.name}」背包与仓库放入全部 ${placedSlots} 种材料（单格直写）！`);
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 区块 1：画面调节与材料范围 -->
    <Card class="border-[#EADFD9]">
      <CardHeader class="p-3.5 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(1071, 14)"></span>
          <span>画面调节与材料范围</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3.5 pt-0 flex flex-col gap-2.5">
        <!-- 限制配色数量 -->
        <div class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[11px] font-semibold text-[#8E807C]">限制配色数</span>
            <div class="flex items-center bg-white border border-[#EADFD9] rounded-lg p-0.5 gap-0.5 flex-wrap">
              <button
                v-for="preset in colorLimitPresets"
                :key="preset === null ? 'unlimited' : preset"
                type="button"
                :class="[
                  'px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer select-none border font-mono',
                  maxColors === preset && !customMaxColorsText
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                    : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
                ]"
                @click="selectColorLimitPreset(preset)"
              >
                {{ preset === null ? '不限' : preset }}
              </button>
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <input
              :value="customMaxColorsText"
              type="text"
              inputmode="numeric"
              placeholder="自定义"
              title="输入 2~256 自定义颜色上限，留空即不限"
              class="w-16 h-7 text-center font-mono text-[11px] font-semibold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none focus:border-[#739CBF] placeholder:text-[#A89A96]"
              @input="onCustomColorInput"
              @keydown.enter="commitCustomColorLimit(true)"
              @blur="commitCustomColorLimit(true)"
            />
            <span class="text-[11px] text-[#8E807C]">种</span>
          </div>
        </div>

        <!-- 抖动、去杂点与透明开关 -->
        <div class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl px-2.5 py-2 flex items-center gap-3.5 flex-wrap">
          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#4A3F3D]">
            <Switch
              :checked="dithering"
              @update:checked="emit('update:dithering', $event)"
            />
            <span>颜色抖动</span>
          </label>

          <label
            :class="[
              'flex items-center gap-2 text-xs font-semibold',
              dithering ? 'opacity-50 cursor-not-allowed text-[#8E807C]' : 'cursor-pointer text-[#4A3F3D]'
            ]"
            :title="dithering ? '开启颜色抖动时自动跳过，避免破坏抖动纹理' : '清除 8 邻域完全孤立的 1×1 单格杂点'"
          >
            <Switch
              :checked="despeckle"
              :disabled="dithering"
              @update:checked="emit('update:despeckle', $event)"
            />
            <span>去孤立杂点</span>
          </label>

          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#4A3F3D]">
            <Switch
              :checked="skipTransparent"
              @update:checked="emit('update:skipTransparent', $event)"
            />
            <span>跳过透明格</span>
          </label>
        </div>

        <PixelArtFilterBar
          :options="options"
          :tag-counts="tagCounts"
          :repository="repository"
          collapsible
          @update:options="emit('update:options', $event)"
        />
      </CardContent>
    </Card>

    <!-- 区块 2：导出与材料清单 -->
    <Card class="border-[#EADFD9]">
      <CardHeader class="p-3.5 pb-2 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
            <span :style="getItemSpriteStyle(149, 14)"></span>
            <span>导出与材料清单</span>
          </CardTitle>
          <div class="text-[11px] flex items-center gap-1.5 flex-wrap">
            <span class="px-2 py-0.5 rounded-md bg-[#FFF7F2] border border-[#EADFD9] text-[#4A3F3D] font-semibold">
              {{ result.bom.length }} 种配色
            </span>
            <span class="text-[#8E807C] font-mono">{{ result.durationMs }}ms</span>
          </div>
        </div>
      </CardHeader>

      <CardContent class="p-3.5 pt-0 flex flex-col gap-3">
        <!-- 导出与写入操作按钮 -->
        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1.5"
            @click="copyBomText"
          >
            <Copy class="w-3.5 h-3.5 text-[#739CBF]" />
            <span>复制清单</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1.5"
            :disabled="exportingBlueprint"
            @click="downloadBlueprint"
          >
            <Download class="w-3.5 h-3.5 text-[#739CBF]" />
            <span>{{ exportingBlueprint ? '生成中…' : '导出图纸 PNG' }}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1.5"
            @click="downloadRawPixelPng"
          >
            <Download class="w-3.5 h-3.5" />
            <span>1:1 像素图</span>
          </Button>

          <Button
            v-if="store.player"
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3 gap-1.5"
            :title="`将清单中的所有方块、墙壁和油漆放入当前角色背包与仓库（当前空位 ${availableEmptySlotCount} 格）`"
            @click="grantMaterialsToPlayer"
          >
            <PackagePlus class="w-3.5 h-3.5" />
            <span>放入「{{ store.player.name }}」背包（空位 {{ availableEmptySlotCount }}）</span>
          </Button>

          <Button
            :variant="store.worldData?.canEditProperties ? 'default' : 'outline'"
            size="sm"
            :class="[
              'h-8 text-xs font-bold px-3 gap-1.5',
              store.worldData?.canEditProperties
                ? 'bg-[#2F658D] hover:bg-[#255274] text-white'
                : 'border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#DFEBF5]',
            ]"
            title="在交互地图上选择落点，将当前像素画方块、背景墙与油漆直接写入 .wld 存档"
            @click="showStampModal = true"
          >
            <Stamp class="w-3.5 h-3.5" />
            <span>
              {{
                store.worldData?.canEditProperties
                  ? `写入「${store.worldData.worldName || store.worldData.fileName}」`
                  : '写入地图 (.wld)'
              }}
            </span>
          </Button>
        </div>

        <!-- 折叠材料与油漆明细（平时隐藏，需要屏蔽或核对再展开） -->
        <div
          v-if="result.bom.length === 0"
          class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl py-6 px-4 text-center text-xs text-[#8E807C] flex flex-col items-center gap-2"
        >
          <span>
            {{
              (options.filterMode ?? 'exclude') === 'include' && includedSet.size === 0
                ? '当前「自选」清单为空，请在上方「材料范围 → 筛选 → 管理清单」添加材料。'
                : '当前筛选条件下无可用材料输出。'
            }}
          </span>
          <button
            v-if="(options.filterMode ?? 'exclude') === 'include'"
            type="button"
            class="text-[11px] px-2.5 py-1 rounded-lg bg-white border border-[#EADFD9] text-[#4A3F3D] font-semibold hover:bg-[#F9D6DB]/40 cursor-pointer"
            @click="emit('update:options', { ...options, filterMode: 'exclude' })"
          >
            切回全库
          </button>
        </div>

        <template v-else>
          <button
            type="button"
            class="w-full flex items-center justify-between gap-2 bg-[#FFF7F2] border border-[#EADFD9] hover:border-[#C4D6E5] rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer select-none"
            @click="showDetails = !showDetails"
          >
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="text-[11px] font-semibold text-[#8E807C]">材料与油漆明细</span>
              <span class="text-xs font-bold text-[#4A3F3D]">
                {{ result.bom.length }} 种配色
                <template v-if="paintSummaries.length > 0">· {{ paintSummaries.length }} 种油漆</template>
              </span>
            </div>
            <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2F658D] shrink-0">
              <span>{{ showDetails ? '收起' : '展开查看 / 屏蔽' }}</span>
              <ChevronUp v-if="showDetails" class="w-3.5 h-3.5" />
              <ChevronDown v-else class="w-3.5 h-3.5" />
            </span>
          </button>

          <div v-if="showDetails" class="flex flex-col gap-2.5">
            <!-- 油漆汇总条 -->
            <div v-if="paintSummaries.length > 0" class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-2.5 flex flex-col gap-1.5">
              <div class="text-[11px] font-bold text-[#4A3F3D]">油漆消耗汇总</div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <div
                  v-for="p in paintSummaries"
                  :key="p.paintId"
                  class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#EADFD9] text-xs"
                >
                  <span :style="getItemSpriteStyle(p.paintItemId, 16)"></span>
                  <span class="font-semibold text-[#4A3F3D]">{{ p.paintName }}</span>
                  <span class="font-mono text-[#2F658D] font-bold">×{{ p.count.toLocaleString() }}</span>
                </div>
              </div>
            </div>

            <!-- 方块/墙壁材料清单 -->
            <div class="bg-white border border-[#EADFD9] rounded-xl divide-y divide-[#EADFD9]/70 max-h-[360px] overflow-y-auto">
              <div
                v-for="b in result.bom"
                :key="b.key"
                class="px-3 py-2 flex items-center gap-2.5 hover:bg-[#FFF7F2] transition-colors"
              >
                <div
                  class="w-6 h-6 rounded-lg border border-[#EADFD9] shrink-0"
                  :style="{ backgroundColor: `#${b.hex}` }"
                ></div>

                <div class="relative w-8 h-8 rounded-lg bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
                  <span :style="getItemSpriteStyle(b.material.itemId, 24)"></span>
                  <span
                    v-if="b.paintItemId"
                    class="absolute -bottom-1 -right-1 w-4 h-4 rounded-md bg-white border border-[#EADFD9] flex items-center justify-center shadow-2xs"
                    :title="b.paintName"
                  >
                    <span :style="getItemSpriteStyle(b.paintItemId, 12)"></span>
                  </span>
                </div>

                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-[#4A3F3D] truncate">{{ b.material.name }}</span>
                    <span
                      :class="[
                        'text-[10px] px-1.5 py-0 rounded font-semibold border',
                        b.material.kind === 'tile'
                          ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                          : 'bg-[#F9D6DB]/60 text-[#4A3F3D] border-[#E598A3]/50'
                      ]"
                    >
                      {{ b.material.kind === 'tile' ? '方块' : '墙壁' }}
                    </span>
                  </div>
                  <div class="text-[11px] font-mono text-[#5E504D] mt-0.5 truncate">
                    物品ID {{ b.material.itemId }}-{{ b.paintName }}-#{{ b.hex }}
                  </div>
                </div>

                <div class="text-right shrink-0">
                  <div class="text-xs font-bold font-mono text-[#4A3F3D] tabular-nums">
                    {{ b.count.toLocaleString() }} 个
                  </div>
                </div>

                <button
                  v-if="(options.filterMode ?? 'exclude') === 'include'"
                  type="button"
                  class="p-1.5 rounded-lg text-[#8E807C] hover:text-[#B84A5A] hover:bg-[#FDECEF] transition-colors cursor-pointer shrink-0"
                  title="从自选清单移出并重算整图"
                  @click="toggleIncludeBom(b)"
                >
                  <X class="w-3.5 h-3.5" />
                </button>

                <template v-else>
                  <button
                    type="button"
                    :class="[
                      'p-1.5 rounded-lg transition-colors cursor-pointer shrink-0',
                      includedSet.has(materialKey(b.material))
                        ? 'bg-[#EEF4F9] text-[#2F658D] hover:bg-[#FDECEF] hover:text-[#B84A5A]'
                        : 'text-[#8E807C] hover:text-[#2F658D] hover:bg-[#EEF4F9]'
                    ]"
                    :title="includedSet.has(materialKey(b.material)) ? '已在自选清单（点击取消）' : '加入自选清单'"
                    @click="toggleIncludeBom(b)"
                  >
                    <Star
                      v-if="includedSet.has(materialKey(b.material))"
                      class="w-3.5 h-3.5 fill-current"
                    />
                    <Plus v-else class="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    class="p-1.5 rounded-lg text-[#8E807C] hover:text-[#B84A5A] hover:bg-[#FDECEF] transition-colors cursor-pointer shrink-0"
                    title="屏蔽此材料并重新生成整图"
                    @click="excludeBomMaterial(b)"
                  >
                    <Ban class="w-3.5 h-3.5" />
                  </button>
                </template>
              </div>
            </div>
          </div>
        </template>
      </CardContent>
    </Card>

    <PixelArtStampModal
      :open="showStampModal"
      :result="result"
      :preview-canvas="previewCanvas"
      @close="showStampModal = false"
    />
  </div>
</template>
