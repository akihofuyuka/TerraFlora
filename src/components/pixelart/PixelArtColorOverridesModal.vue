<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileUp,
  Pencil,
  Pin,
  Search,
  Trash2,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { showToast } from '@/store';
import { copyText } from '@/platform/clipboard';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import { formatNativeError } from '@/i18n/nativeErrors';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  PAINT_ITEM_IDS,
  exportColorOverridesPreset,
  materialKey,
  normalizeColorOverrides,
  parseColorOverridesPreset,
  parseHexColor,
  type ColorOverrideEntry,
  type ColorOverrideMap,
  type KindFilter,
  type MatchCandidate,
  type MatchOptions,
  type MaterialDef,
  type MaterialsRepository,
} from '@/core/pixelArt';

const props = defineProps<{
  open: boolean;
  repository: MaterialsRepository;
  options: MatchOptions;
  initialHex?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update:options', value: MatchOptions): void;
}>();

const { t } = useI18n();

const targetHexInput = ref('#4A90E2');
const searchText = ref('');
const kindFilter = ref<KindFilter>('all');
const selectedMaterialKey = ref<string>('');
const selectedPaintId = ref<number>(0);

const pasteOpen = ref(false);
const pasteText = ref('');
const importMerge = ref(true);
const importFileRef = ref<HTMLInputElement | null>(null);

const currentOverrides = computed<ColorOverrideMap>(() => props.options.colorOverrides ?? {});

const normalizedTargetHex = computed(() => parseHexColor(targetHexInput.value));

const nativePickerHex = computed(() => `#${normalizedTargetHex.value ?? '4A90E2'}`);

const selectedMaterial = computed<MaterialDef | null>(() => {
  const byKey = selectedMaterialKey.value
    ? props.repository.findByKey(selectedMaterialKey.value)
    : undefined;
  return byKey ?? props.repository.materials[0] ?? null;
});

function displayPaintName(paintId: number, rawName?: string): string {
  if (paintId === 0) return t('pixelart.common.noPaint');
  return rawName ?? props.repository.paintNameOf(paintId);
}

const kindTabs = computed<Array<{ id: KindFilter; label: string }>>(() => [
  { id: 'all', label: t('pixelart.common.all') },
  { id: 'tile', label: t('pixelart.common.blocks') },
  { id: 'wall', label: t('pixelart.common.walls') },
]);

const paintChoices = computed<Array<{ paintId: number; hex: string; name: string; itemId: number | null }>>(() => {
  const mat = selectedMaterial.value;
  if (!mat) return [];
  const list: Array<{ paintId: number; hex: string; name: string; itemId: number | null }> = [
    {
      paintId: 0,
      hex: mat.baseHex,
      name: t('pixelart.common.noPaint'),
      itemId: null,
    },
  ];
  for (const [pid, hex] of mat.paintHexes) {
    list.push({
      paintId: pid,
      hex,
      name: props.repository.paintNameOf(pid),
      itemId: PAINT_ITEM_IDS[pid] ?? null,
    });
  }
  return list;
});

const filteredMaterials = computed<MaterialDef[]>(() => {
  const q = searchText.value.trim().toLowerCase();
  const res: MaterialDef[] = [];
  for (const m of props.repository.materials) {
    if (kindFilter.value !== 'all' && m.kind !== kindFilter.value) continue;
    if (q) {
      const mKey = materialKey(m);
      const hit =
        m.name.toLowerCase().includes(q) ||
        String(m.itemId).includes(q) ||
        String(m.id).includes(q) ||
        mKey.includes(q);
      if (!hit) continue;
    }
    res.push(m);
  }
  return res;
});

const previewCandidate = computed<MatchCandidate | null>(() => {
  const mat = selectedMaterial.value;
  if (!mat) return null;
  const target = normalizedTargetHex.value ?? props.repository.hexOfPaint(mat, selectedPaintId.value);
  return props.repository.resolveOverrideCandidate(
    target,
    { materialKey: materialKey(mat), paintId: selectedPaintId.value },
    props.options.algorithm
  );
});

const overrideRows = computed(() => {
  const rows: Array<{
    hex: string;
    entry: ColorOverrideEntry;
    candidate: MatchCandidate;
  }> = [];
  for (const [rawHex, entry] of Object.entries(currentOverrides.value)) {
    const hex = parseHexColor(rawHex);
    if (!hex) continue;
    const candidate = props.repository.resolveOverrideCandidate(
      hex,
      entry,
      props.options.algorithm
    );
    if (!candidate) continue;
    rows.push({ hex, entry, candidate });
  }
  return rows;
});

watch(
  () => [props.open, props.initialHex] as const,
  ([isOpen, initHex]) => {
    if (!isOpen) return;
    const validInit = initHex ? parseHexColor(initHex) : null;
    const hex = validInit ?? normalizedTargetHex.value ?? '4A90E2';
    targetHexInput.value = `#${hex}`;

    const existing = currentOverrides.value[hex];
    if (existing) {
      const mat = props.repository.findByKey(existing.materialKey);
      if (mat) {
        selectedMaterialKey.value = materialKey(mat);
        selectedPaintId.value = existing.paintId;
      }
    } else if (!selectedMaterialKey.value && props.repository.materials.length > 0) {
      selectedMaterialKey.value = materialKey(props.repository.materials[0]);
      selectedPaintId.value = 0;
    }

    pasteOpen.value = false;
    pasteText.value = '';
  },
  { immediate: true }
);

function onNativeColorPick(e: Event) {
  const val = (e.target as HTMLInputElement).value.toUpperCase();
  targetHexInput.value = val;
}

function selectMaterial(m: MaterialDef) {
  selectedMaterialKey.value = materialKey(m);
  if (
    selectedPaintId.value > 0 &&
    !m.paintHexes.some(([pid]) => pid === selectedPaintId.value)
  ) {
    selectedPaintId.value = 0;
  }
}

function emitOverrides(next: ColorOverrideMap) {
  emit('update:options', {
    ...props.options,
    colorOverrides: next,
  });
}

function saveMapping() {
  const hex = normalizedTargetHex.value;
  const mat = selectedMaterial.value;
  if (!hex) {
    showToast(t('pixelart.common.invalidHexError'));
    return;
  }
  if (!mat) return;
  const validPaintId =
    selectedPaintId.value > 0 && mat.paintHexes.some(([pid]) => pid === selectedPaintId.value)
      ? selectedPaintId.value
      : 0;
  const next: ColorOverrideMap = {
    ...currentOverrides.value,
    [hex]: { materialKey: materialKey(mat), paintId: validPaintId },
  };
  emitOverrides(next);
  showToast(
    t('pixelart.overridesModal.toasts.pinned', {
      hex,
      name: mat.name,
      paint: displayPaintName(validPaintId),
    })
  );
}

function loadRowToEditor(hex: string, entry: ColorOverrideEntry) {
  targetHexInput.value = `#${hex}`;
  selectedMaterialKey.value = entry.materialKey;
  selectedPaintId.value = entry.paintId;
}

function removeMapping(hex: string) {
  const next = { ...currentOverrides.value };
  delete next[hex];
  emitOverrides(next);
  showToast(t('pixelart.overridesModal.toasts.removed', { hex }));
}

function clearAllMappings() {
  emitOverrides({});
  showToast(t('pixelart.overridesModal.toasts.clearedAll'));
}

function buildPresetJson(): string {
  const preset = exportColorOverridesPreset(
    props.repository,
    currentOverrides.value,
    t('pixelart.overridesModal.title')
  );
  return JSON.stringify(preset, null, 2);
}

async function exportJsonFile() {
  if (overrideRows.value.length === 0) {
    showToast(t('pixelart.overridesModal.toasts.listEmpty'));
    return;
  }
  const res = await exportFile({
    fileName: `terraflora-color-overrides-${overrideRows.value.length}.json`,
    mimeType: 'application/json;charset=utf-8',
    category: 'json',
    data: buildPresetJson(),
  });
  if (!res.cancelled) {
    showToast(
      formatExportToast(
        t('pixelart.overridesModal.exportLabel', { count: overrideRows.value.length }),
        res
      )
    );
  }
}

async function copyPresetText() {
  if (overrideRows.value.length === 0) {
    showToast(t('pixelart.overridesModal.toasts.listEmpty'));
    return;
  }
  const ok = await copyText(buildPresetJson(), t('pixelart.overridesModal.copyLabel'));
  showToast(
    ok
      ? t('pixelart.overridesModal.toasts.copied', { count: overrideRows.value.length })
      : t('pixelart.overridesModal.toasts.copyFailed')
  );
}

function applyImportedText(text: string) {
  try {
    const parsed = parseColorOverridesPreset(text, props.repository);
    const importedCount = Object.keys(parsed.overrides).length;
    if (importedCount === 0) {
      showToast(
        parsed.invalidCount > 0
          ? t('pixelart.overridesModal.toasts.importNoValidSkip', { invalid: parsed.invalidCount })
          : t('pixelart.overridesModal.toasts.importEmpty')
      );
      return;
    }

    const normalizedExisting = normalizeColorOverrides(currentOverrides.value, props.repository);
    const next: ColorOverrideMap = importMerge.value
      ? { ...normalizedExisting, ...parsed.overrides }
      : { ...parsed.overrides };

    emitOverrides(next);
    pasteOpen.value = false;
    pasteText.value = '';
    if (importMerge.value) {
      showToast(
        parsed.invalidCount > 0
          ? t('pixelart.overridesModal.toasts.importedMergeSkip', {
              count: importedCount,
              invalid: parsed.invalidCount,
            })
          : t('pixelart.overridesModal.toasts.importedMerge', { count: importedCount })
      );
    } else {
      showToast(
        parsed.invalidCount > 0
          ? t('pixelart.overridesModal.toasts.importedReplaceSkip', {
              count: importedCount,
              invalid: parsed.invalidCount,
            })
          : t('pixelart.overridesModal.toasts.importedReplace', { count: importedCount })
      );
    }
  } catch (err: any) {
    showToast(
      t('pixelart.overridesModal.toasts.importFailed', {
        reason: formatNativeError(err, 'pixelart.common.invalidFormat'),
      })
    );
  }
}

function triggerImportFile() {
  importFileRef.value?.click();
}

function onImportFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  file.text().then(applyImportedText).catch(() => showToast(t('pixelart.overridesModal.toasts.fileReadFailed')));
}
</script>

<template>
  <AppModal
    :open="open"
    :title="t('pixelart.overridesModal.title')"
    max-width-class="max-w-2xl"
    body-class="p-0 overflow-hidden flex flex-col flex-1 min-h-0"
    z-index-class="z-[85]"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center shrink-0">
        <Pin class="w-4 h-4 text-primary" />
      </div>
    </template>

    <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
      <!-- 区块 1：新增 / 编辑固定映射 -->
      <div class="p-3 sm:px-4 border-b border-border bg-background flex flex-col gap-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-bold text-foreground">{{ t('pixelart.overridesModal.targetHex') }}</span>
            <label
              class="relative w-7 h-7 rounded-lg border border-border shadow-2xs cursor-pointer overflow-hidden shrink-0"
              :style="{ backgroundColor: nativePickerHex }"
              :title="t('pixelart.overridesModal.pickColorTitle')"
            >
              <input
                type="color"
                :value="nativePickerHex"
                class="opacity-0 w-full h-full cursor-pointer"
                @input="onNativeColorPick"
              />
            </label>
            <Input
              v-model="targetHexInput"
              placeholder="#FF3366"
              class="w-28 h-7 text-xs font-mono uppercase bg-card border-border"
            />
            <span
              v-if="normalizedTargetHex && currentOverrides[normalizedTargetHex]"
              class="text-[10px] px-1.5 py-0.5 rounded bg-info-soft text-info-foreground border border-info-border font-semibold"
            >
              {{ t('pixelart.overridesModal.alreadyMappedBadge') }}
            </span>
          </div>

          <span class="text-[11px] text-muted-foreground">
            {{ t('pixelart.overridesModal.ruleHint') }}
          </span>
        </div>

        <!-- 物品选择 -->
        <div class="flex flex-col gap-1.5 bg-card border border-border rounded-xl p-2">
          <div class="flex items-center gap-1.5 flex-wrap">
            <div class="relative flex-1 min-w-[150px]">
              <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                v-model="searchText"
                :placeholder="t('pixelart.overridesModal.searchPlaceholder')"
                class="pl-7 h-7 text-xs bg-background border-border"
              />
            </div>

            <div class="flex items-center bg-background border border-border rounded-lg p-0.5 gap-0.5 text-[11px]">
              <button
                v-for="tab in kindTabs"
                :key="tab.id"
                type="button"
                :class="[
                  'px-2 py-0.5 rounded-md transition-all cursor-pointer border',
                  kindFilter === tab.id
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                    : 'text-foreground font-semibold border-transparent hover:bg-muted'
                ]"
                @click="kindFilter = tab.id"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <div class="max-h-[148px] overflow-y-auto overscroll-contain divide-y divide-border/60 border border-border/70 rounded-lg">
            <div
              v-if="filteredMaterials.length === 0"
              class="py-5 text-center text-xs text-muted-foreground"
            >
              {{ t('pixelart.overridesModal.emptyMaterials') }}
            </div>
            <button
              v-for="m in filteredMaterials"
              :key="materialKey(m)"
              type="button"
              :class="[
                'w-full px-2 py-1.5 flex items-center gap-2 text-left transition-colors cursor-pointer',
                selectedMaterial && materialKey(selectedMaterial) === materialKey(m)
                  ? 'bg-info-soft'
                  : 'hover:bg-background'
              ]"
              @click="selectMaterial(m)"
            >
              <span
                class="w-4 h-4 rounded border border-border shrink-0"
                :style="{ backgroundColor: `#${m.baseHex}` }"
              ></span>
              <span class="w-6 h-6 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                <span :style="getItemSpriteStyle(m.itemId, 18)"></span>
              </span>
              <span class="text-xs font-bold text-foreground truncate flex-1">{{ m.name }}</span>
              <span
                :class="[
                  'text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 border',
                  m.kind === 'tile'
                    ? 'bg-info-soft text-info-foreground border-info-border'
                    : 'bg-secondary/60 text-foreground border-highlight/50'
                ]"
              >
                {{ m.kind === 'tile' ? t('pixelart.common.blockBadge') : t('pixelart.common.wallBadge') }}
              </span>
              <span class="text-[10px] font-mono text-muted-foreground shrink-0">#{{ m.itemId }}</span>
              <Check
                v-if="selectedMaterial && materialKey(selectedMaterial) === materialKey(m)"
                class="w-3.5 h-3.5 text-info-foreground shrink-0"
              />
            </button>
          </div>
        </div>

        <!-- 固定漆选择 -->
        <div v-if="selectedMaterial" class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between text-[11px] text-foreground-soft">
            <span class="font-semibold">
              {{
                t('pixelart.overridesModal.fixedPaintHeading', {
                  material: selectedMaterial.name,
                  paint: displayPaintName(selectedPaintId),
                })
              }}
            </span>
            <span class="text-muted-foreground">{{ t('pixelart.overridesModal.paintOptionCount', { count: paintChoices.length }) }}</span>
          </div>
          <div class="max-h-[112px] overflow-y-auto overscroll-contain flex flex-wrap gap-1 bg-card border border-border rounded-xl p-2">
            <button
              v-for="pc in paintChoices"
              :key="pc.paintId"
              type="button"
              :class="[
                'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer',
                selectedPaintId === pc.paintId
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-background text-foreground border-border hover:bg-muted font-medium'
              ]"
              :title="`${pc.name} (#${pc.hex})`"
              @click="selectedPaintId = pc.paintId"
            >
              <span
                class="w-3.5 h-3.5 rounded border border-black/15 shrink-0"
                :style="{ backgroundColor: `#${pc.hex}` }"
              ></span>
              <span
                v-if="pc.itemId"
                class="inline-block shrink-0"
                :style="getItemSpriteStyle(pc.itemId, 13)"
              ></span>
              <span>{{ pc.name }}</span>
            </button>
          </div>
        </div>

        <!-- 实时预览 + 保存按钮 -->
        <div
          v-if="previewCandidate"
          class="flex items-center justify-between gap-2 flex-wrap bg-card border border-border rounded-xl px-2.5 py-2"
        >
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            <div class="flex items-center gap-1.5">
              <span
                class="w-5 h-5 rounded border border-border shrink-0"
                :style="{ backgroundColor: nativePickerHex }"
              ></span>
              <span class="font-mono text-xs font-bold text-foreground">
                {{ normalizedTargetHex ? `#${normalizedTargetHex}` : t('pixelart.overridesModal.invalidHex') }}
              </span>
            </div>

            <ArrowRight class="w-3.5 h-3.5 text-muted-foreground shrink-0" />

            <div class="flex items-center gap-1.5 min-w-0">
              <span
                class="w-5 h-5 rounded border border-border shrink-0"
                :style="{ backgroundColor: `#${previewCandidate.hex}` }"
              ></span>
              <span class="relative w-6 h-6 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                <span :style="getItemSpriteStyle(previewCandidate.material.itemId, 18)"></span>
                <span
                  v-if="previewCandidate.paintItemId"
                  class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-card border border-border flex items-center justify-center"
                >
                  <span :style="getItemSpriteStyle(previewCandidate.paintItemId, 10)"></span>
                </span>
              </span>
              <span class="text-xs font-bold text-foreground truncate">
                {{ previewCandidate.material.name }} · {{ displayPaintName(previewCandidate.paintId, previewCandidate.paintName) }}
              </span>
              <span
                v-if="normalizedTargetHex"
                class="text-[11px] font-mono text-primary font-bold shrink-0"
              >
                {{ (previewCandidate.similarity * 100).toFixed(1) }}%
              </span>
            </div>
          </div>

          <Button
            variant="default"
            size="sm"
            class="h-7 text-xs font-semibold bg-primary hover:bg-primary-hover text-white px-3 shrink-0"
            :disabled="!normalizedTargetHex"
            @click="saveMapping"
          >
            <Pin class="w-3 h-3 mr-1" />
            {{ t('pixelart.overridesModal.saveMapping') }}
          </Button>
        </div>
      </div>

      <!-- 区块 2：已锁定映射列表 -->
      <div class="p-3 sm:px-4 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-foreground">
            {{ t('pixelart.overridesModal.listHeading', { count: overrideRows.length }) }}
          </span>
          <button
            v-if="overrideRows.length > 0"
            type="button"
            class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg btn-danger-soft font-semibold cursor-pointer"
            @click="clearAllMappings"
          >
            <Trash2 class="w-3 h-3" />
            <span>{{ t('pixelart.overridesModal.clearAll') }}</span>
          </button>
        </div>

        <div
          v-if="overrideRows.length === 0"
          class="bg-background border border-border rounded-xl py-7 px-4 text-center text-xs text-muted-foreground"
        >
          {{ t('pixelart.overridesModal.emptyList') }}
        </div>

        <div
          v-else
          class="bg-card border border-border rounded-xl divide-y divide-border/70"
        >
          <div
            v-for="row in overrideRows"
            :key="row.hex"
            class="px-2.5 py-2 flex items-center gap-2 hover:bg-background transition-colors"
          >
            <div class="flex items-center gap-1.5 shrink-0">
              <span
                class="w-5 h-5 rounded border border-border"
                :style="{ backgroundColor: `#${row.hex}` }"
              ></span>
              <span class="font-mono text-xs font-bold text-foreground">#{{ row.hex }}</span>
            </div>

            <ArrowRight class="w-3 h-3 text-muted-foreground shrink-0" />

            <span
              class="w-5 h-5 rounded border border-border shrink-0"
              :style="{ backgroundColor: `#${row.candidate.hex}` }"
            ></span>

            <div class="relative w-7 h-7 rounded bg-muted border border-border flex items-center justify-center shrink-0">
              <span :style="getItemSpriteStyle(row.candidate.material.itemId, 20)"></span>
              <span
                v-if="row.candidate.paintItemId"
                class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-card border border-border flex items-center justify-center"
              >
                <span :style="getItemSpriteStyle(row.candidate.paintItemId, 10)"></span>
              </span>
            </div>

            <div class="flex-1 min-w-0">
              <div class="text-xs font-bold text-foreground truncate">
                {{ row.candidate.material.name }}
                <span class="font-normal text-info-foreground">· {{ displayPaintName(row.candidate.paintId, row.candidate.paintName) }}</span>
              </div>
              <div class="text-[10px] font-mono text-muted-foreground truncate">
                {{ row.entry.materialKey }} · #{{ row.candidate.hex }}
              </div>
            </div>

            <button
              type="button"
              class="p-1.5 rounded-lg text-muted-foreground hover:text-info-foreground hover:bg-info-soft transition-colors cursor-pointer shrink-0"
              :title="t('pixelart.overridesModal.editMappingTitle')"
              @click="loadRowToEditor(row.hex, row.entry)"
            >
              <Pencil class="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              class="p-1.5 rounded-lg text-muted-foreground hover:text-danger-foreground hover:bg-danger-soft transition-colors cursor-pointer shrink-0"
              :title="t('pixelart.overridesModal.removeMappingTitle')"
              @click="removeMapping(row.hex)"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 粘贴导入展开区 -->
    <div v-if="pasteOpen" class="px-3 sm:px-4 py-2 border-t border-border bg-background flex flex-col gap-1.5 shrink-0">
      <div class="flex items-center justify-between gap-2 flex-wrap text-[11px]">
        <span class="font-semibold text-foreground">{{ t('pixelart.overridesModal.pasteHeading') }}</span>
        <label class="inline-flex items-center gap-1 cursor-pointer text-foreground-soft">
          <input v-model="importMerge" type="checkbox" class="accent-primary" />
          <span>{{ t('pixelart.common.mergeImport') }}</span>
        </label>
      </div>
      <textarea
        v-model="pasteText"
        rows="2"
        :placeholder="t('pixelart.overridesModal.pastePlaceholder')"
        class="w-full rounded-lg border border-border bg-card p-2 text-[11px] font-mono focus:outline-none focus:border-primary"
      />
      <div class="flex items-center justify-end gap-1.5">
        <Button variant="outline" size="sm" class="h-7 text-xs px-2.5" @click="pasteOpen = false">
          {{ t('pixelart.common.collapse') }}
        </Button>
        <Button
          variant="default"
          size="sm"
          class="h-7 text-xs px-3 bg-primary hover:bg-primary-hover text-white"
          @click="applyImportedText(pasteText)"
        >
          {{ t('pixelart.common.confirmImport') }}
        </Button>
      </div>
    </div>

    <template #footer>
      <input
        ref="importFileRef"
        type="file"
        accept=".json,.txt,application/json"
        class="hidden"
        @change="onImportFileChange"
      />
      <div class="flex items-center gap-1.5 flex-wrap">
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1"
          :title="t('pixelart.overridesModal.exportTitle')"
          @click="exportJsonFile"
        >
          <Download class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.export') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1"
          :title="t('pixelart.overridesModal.copyTitle')"
          @click="copyPresetText"
        >
          <Copy class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.copy') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1"
          :title="t('pixelart.overridesModal.importTitle')"
          @click="triggerImportFile"
        >
          <FileUp class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.import') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5"
          :title="t('pixelart.overridesModal.pasteTitle')"
          @click="pasteOpen = !pasteOpen"
        >
          {{ t('pixelart.common.paste') }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>
