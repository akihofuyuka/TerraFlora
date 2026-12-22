<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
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

const { t } = useI18n();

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

function displayPaintName(paintId: number, rawName: string): string {
  return paintId === 0 ? t('pixelart.common.noPaint') : rawName;
}

function excludeBomMaterial(entry: BomEntry) {
  const key = materialKey(entry.material);
  const { next } = toggleKeyInList(props.options.excludedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    excludedMaterialKeys: next,
  });
  showToast(t('pixelart.batch.toasts.excluded', { name: entry.material.name }));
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
      ? t('pixelart.batch.toasts.addedToCustom', { name: entry.material.name, count: next.length })
      : t('pixelart.batch.toasts.removedFromCustom', { name: entry.material.name })
  );
}

async function copyBomText() {
  if (props.result.bom.length === 0) return;
  const lines = [
    t('pixelart.batch.bomText.header', {
      cols: props.result.columns,
      rows: props.result.rows,
      cells: props.result.filledCells,
    }),
    ...props.result.bom.map((b) =>
      t('pixelart.batch.bomText.itemLine', {
        name: b.material.name,
        kind:
          b.material.kind === 'tile'
            ? t('pixelart.common.blockBadge')
            : t('pixelart.common.wallBadge'),
        itemId: t('pixelart.common.itemId', { id: b.material.itemId }),
        paint: displayPaintName(b.paintId, b.paintName),
        hex: b.hex,
        count: b.count,
      })
    ),
  ];
  if (paintSummaries.value.length > 0) {
    lines.push('', t('pixelart.batch.bomText.paintsHeader'));
    for (const p of paintSummaries.value) {
      lines.push(
        t('pixelart.batch.bomText.paintLine', {
          paint: p.paintName,
          itemId: t('pixelart.common.itemId', { id: p.paintItemId }),
          count: p.count,
        })
      );
    }
  }
  const ok = await copyText(lines.join('\n'), t('pixelart.batch.bomCopyLabel'));
  showToast(
    ok ? t('pixelart.batch.toasts.bomCopied') : t('pixelart.batch.toasts.bomCopyFailed')
  );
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
    if (!res.cancelled) showToast(formatExportToast(t('pixelart.batch.blueprintExportLabel'), res));
  } catch {
    showToast(t('pixelart.batch.toasts.blueprintFailed'));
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
    showToast(t('pixelart.batch.toasts.exportFailed'));
    return;
  }
  const res = await exportFile({
    fileName: `terraflora-pixels-${props.result.columns}x${props.result.rows}.png`,
    mimeType: 'image/png',
    category: 'image',
    data: blob,
  });
  if (!res.cancelled) showToast(formatExportToast(t('pixelart.batch.rawPixelExportLabel'), res));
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
    showToast(t('pixelart.batch.toasts.playerFull'));
  } else if (overflowSlots > 0) {
    showToast(
      t('pixelart.batch.toasts.playerPartial', {
        name: player.name,
        placed: placedSlots,
        overflow: overflowSlots,
      })
    );
  } else {
    showToast(
      t('pixelart.batch.toasts.playerSuccess', {
        name: player.name,
        placed: placedSlots,
      })
    );
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 区块 1：画面调节与材料范围 -->
    <Card class="border-border">
      <CardHeader class="p-3.5 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(1071, 14)"></span>
          <span>{{ t('pixelart.batch.adjustmentsTitle') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3.5 pt-0 flex flex-col gap-2.5">
        <!-- 限制配色数量 -->
        <div class="bg-background border border-border rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[11px] font-semibold text-muted-foreground">{{ t('pixelart.batch.maxColorsLabel') }}</span>
            <div class="flex items-center bg-card border border-border rounded-lg p-0.5 gap-0.5 flex-wrap">
              <button
                v-for="preset in colorLimitPresets"
                :key="preset === null ? 'unlimited' : preset"
                type="button"
                :class="[
                  'px-2 py-1 rounded-md text-[11px] transition-all cursor-pointer select-none border font-mono',
                  maxColors === preset && !customMaxColorsText
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                    : 'text-foreground font-semibold border-transparent hover:bg-muted'
                ]"
                @click="selectColorLimitPreset(preset)"
              >
                {{ preset === null ? t('pixelart.batch.unlimited') : preset }}
              </button>
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <input
              :value="customMaxColorsText"
              type="text"
              inputmode="numeric"
              :placeholder="t('pixelart.batch.customPlaceholder')"
              :title="t('pixelart.batch.customTitle')"
              class="w-16 h-7 text-center font-mono text-[11px] font-semibold rounded-lg border border-border bg-card text-foreground outline-none focus:border-primary placeholder:text-[#A89A96]"
              @input="onCustomColorInput"
              @keydown.enter="commitCustomColorLimit(true)"
              @blur="commitCustomColorLimit(true)"
            />
            <span class="text-[11px] text-muted-foreground">{{ t('pixelart.batch.colorsUnit') }}</span>
          </div>
        </div>

        <!-- 抖动、去杂点与透明开关 -->
        <div class="bg-background border border-border rounded-xl px-2.5 py-2 flex items-center gap-3.5 flex-wrap">
          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
            <Switch
              :checked="dithering"
              @update:checked="emit('update:dithering', $event)"
            />
            <span>{{ t('pixelart.batch.dithering') }}</span>
          </label>

          <label
            :class="[
              'flex items-center gap-2 text-xs font-semibold',
              dithering ? 'opacity-50 cursor-not-allowed text-muted-foreground' : 'cursor-pointer text-foreground'
            ]"
            :title="dithering ? t('pixelart.batch.despeckleDisabledTitle') : t('pixelart.batch.despeckleTitle')"
          >
            <Switch
              :checked="despeckle"
              :disabled="dithering"
              @update:checked="emit('update:despeckle', $event)"
            />
            <span>{{ t('pixelart.batch.despeckle') }}</span>
          </label>

          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
            <Switch
              :checked="skipTransparent"
              @update:checked="emit('update:skipTransparent', $event)"
            />
            <span>{{ t('pixelart.batch.skipTransparent') }}</span>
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
    <Card class="border-border">
      <CardHeader class="p-3.5 pb-2 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
            <span :style="getItemSpriteStyle(149, 14)"></span>
            <span>{{ t('pixelart.batch.exportSectionTitle') }}</span>
          </CardTitle>
          <div class="text-[11px] flex items-center gap-1.5 flex-wrap">
            <span class="px-2 py-0.5 rounded-md bg-background border border-border text-foreground font-semibold">
              {{ t('pixelart.batch.colorCountBadge', { count: result.bom.length }) }}
            </span>
            <span class="text-muted-foreground font-mono">{{ result.durationMs }}ms</span>
          </div>
        </div>
      </CardHeader>

      <CardContent class="p-3.5 pt-0 flex flex-col gap-3">
        <!-- 导出与写入操作按钮 -->
        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1.5"
            @click="copyBomText"
          >
            <Copy class="w-3.5 h-3.5 text-primary" />
            <span>{{ t('pixelart.batch.copyBom') }}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1.5"
            :disabled="exportingBlueprint"
            @click="downloadBlueprint"
          >
            <Download class="w-3.5 h-3.5 text-primary" />
            <span>{{ exportingBlueprint ? t('pixelart.batch.generating') : t('pixelart.batch.exportBlueprint') }}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1.5"
            @click="downloadRawPixelPng"
          >
            <Download class="w-3.5 h-3.5" />
            <span>{{ t('pixelart.batch.exportRawPixel') }}</span>
          </Button>

          <Button
            v-if="store.player"
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-primary hover:bg-primary-hover text-white px-3 gap-1.5"
            :title="t('pixelart.batch.grantToPlayerTitle', { slots: availableEmptySlotCount })"
            @click="grantMaterialsToPlayer"
          >
            <PackagePlus class="w-3.5 h-3.5" />
            <span>{{ t('pixelart.batch.grantToPlayerButton', { name: store.player.name, slots: availableEmptySlotCount }) }}</span>
          </Button>

          <Button
            :variant="store.worldData?.canEditProperties ? 'default' : 'outline'"
            size="sm"
            :class="[
              'h-8 text-xs font-bold px-3 gap-1.5',
              store.worldData?.canEditProperties
                ? 'bg-info-foreground hover:bg-[#255274] text-white'
                : 'border-info-border bg-info-soft text-info-foreground hover:bg-info-hover',
            ]"
            :title="t('pixelart.batch.stampWorldTitle')"
            @click="showStampModal = true"
          >
            <Stamp class="w-3.5 h-3.5" />
            <span>
              {{
                store.worldData?.canEditProperties
                  ? t('pixelart.batch.stampWorldLoaded', { world: store.worldData.worldName || store.worldData.fileName })
                  : t('pixelart.batch.stampWorldEmpty')
              }}
            </span>
          </Button>
        </div>

        <!-- 折叠材料与油漆明细（平时隐藏，需要屏蔽或核对再展开） -->
        <div
          v-if="result.bom.length === 0"
          class="bg-background border border-border rounded-xl py-6 px-4 text-center text-xs text-muted-foreground flex flex-col items-center gap-2"
        >
          <span>
            {{
              (options.filterMode ?? 'exclude') === 'include' && includedSet.size === 0
                ? t('pixelart.batch.emptyCustomBom')
                : t('pixelart.batch.emptyBom')
            }}
          </span>
          <button
            v-if="(options.filterMode ?? 'exclude') === 'include'"
            type="button"
            class="text-[11px] px-2.5 py-1 rounded-lg bg-card border border-border text-foreground font-semibold hover:bg-secondary/40 cursor-pointer"
            @click="emit('update:options', { ...options, filterMode: 'exclude' })"
          >
            {{ t('pixelart.common.switchBackToAll') }}
          </button>
        </div>

        <template v-else>
          <button
            type="button"
            class="w-full flex items-center justify-between gap-2 bg-background border border-border hover:border-info-border rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer select-none"
            @click="showDetails = !showDetails"
          >
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="text-[11px] font-semibold text-muted-foreground">{{ t('pixelart.batch.detailsLabel') }}</span>
              <span class="text-xs font-bold text-foreground">
                {{ t('pixelart.batch.colorCountBadge', { count: result.bom.length }) }}
                <template v-if="paintSummaries.length > 0">{{ t('pixelart.batch.detailsPaintCount', { count: paintSummaries.length }) }}</template>
              </span>
            </div>
            <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-info-foreground shrink-0">
              <span>{{ showDetails ? t('pixelart.common.collapse') : t('pixelart.batch.expandDetails') }}</span>
              <ChevronUp v-if="showDetails" class="w-3.5 h-3.5" />
              <ChevronDown v-else class="w-3.5 h-3.5" />
            </span>
          </button>

          <div v-if="showDetails" class="flex flex-col gap-2.5">
            <!-- 油漆汇总条 -->
            <div v-if="paintSummaries.length > 0" class="bg-background border border-border rounded-xl p-2.5 flex flex-col gap-1.5">
              <div class="text-[11px] font-bold text-foreground">{{ t('pixelart.batch.paintSummaryTitle') }}</div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <div
                  v-for="p in paintSummaries"
                  :key="p.paintId"
                  class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-border text-xs"
                >
                  <span :style="getItemSpriteStyle(p.paintItemId, 16)"></span>
                  <span class="font-semibold text-foreground">{{ p.paintName }}</span>
                  <span class="font-mono text-info-foreground font-bold">×{{ p.count.toLocaleString() }}</span>
                </div>
              </div>
            </div>

            <!-- 方块/墙壁材料清单 -->
            <div class="bg-card border border-border rounded-xl divide-y divide-border/70 max-h-[360px] overflow-y-auto">
              <div
                v-for="b in result.bom"
                :key="b.key"
                class="px-3 py-2 flex items-center gap-2.5 hover:bg-background transition-colors"
              >
                <div
                  class="w-6 h-6 rounded-lg border border-border shrink-0"
                  :style="{ backgroundColor: `#${b.hex}` }"
                ></div>

                <div class="relative w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                  <span :style="getItemSpriteStyle(b.material.itemId, 24)"></span>
                  <span
                    v-if="b.paintItemId"
                    class="absolute -bottom-1 -right-1 w-4 h-4 rounded-md bg-card border border-border flex items-center justify-center shadow-2xs"
                    :title="displayPaintName(b.paintId, b.paintName)"
                  >
                    <span :style="getItemSpriteStyle(b.paintItemId, 12)"></span>
                  </span>
                </div>

                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-foreground truncate">{{ b.material.name }}</span>
                    <span
                      :class="[
                        'text-[10px] px-1.5 py-0 rounded font-semibold border',
                        b.material.kind === 'tile'
                          ? 'bg-info-soft text-info-foreground border-info-border'
                          : 'bg-secondary/60 text-foreground border-highlight/50'
                      ]"
                    >
                      {{ b.material.kind === 'tile' ? t('pixelart.common.blockBadge') : t('pixelart.common.wallBadge') }}
                    </span>
                  </div>
                  <div class="text-[11px] font-mono text-foreground-soft mt-0.5 truncate">
                    {{ t('pixelart.common.itemId', { id: b.material.itemId }) }}-{{ displayPaintName(b.paintId, b.paintName) }}-#{{ b.hex }}
                  </div>
                </div>

                <div class="text-right shrink-0">
                  <div class="text-xs font-bold font-mono text-foreground tabular-nums">
                    {{ t('pixelart.batch.itemCount', { count: b.count.toLocaleString() }) }}
                  </div>
                </div>

                <button
                  v-if="(options.filterMode ?? 'exclude') === 'include'"
                  type="button"
                  class="p-1.5 rounded-lg text-muted-foreground hover:text-danger-foreground hover:bg-danger-soft transition-colors cursor-pointer shrink-0"
                  :title="t('pixelart.batch.removeCustomRecalcTitle')"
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
                        ? 'bg-info-soft text-info-foreground hover:bg-danger-soft hover:text-danger-foreground'
                        : 'text-muted-foreground hover:text-info-foreground hover:bg-info-soft'
                    ]"
                    :title="includedSet.has(materialKey(b.material)) ? t('pixelart.result.inCustomTitle') : t('pixelart.result.addToCustomTitle')"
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
                    class="p-1.5 rounded-lg text-muted-foreground hover:text-danger-foreground hover:bg-danger-soft transition-colors cursor-pointer shrink-0"
                    :title="t('pixelart.batch.excludeRecalcTitle')"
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
