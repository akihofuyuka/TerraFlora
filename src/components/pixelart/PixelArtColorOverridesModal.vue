<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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

const paintChoices = computed<Array<{ paintId: number; hex: string; name: string; itemId: number | null }>>(() => {
  const mat = selectedMaterial.value;
  if (!mat) return [];
  const list: Array<{ paintId: number; hex: string; name: string; itemId: number | null }> = [
    {
      paintId: 0,
      hex: mat.baseHex,
      name: props.repository.paintNameOf(0),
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
    showToast('请输入有效的 6 位十六进制色号');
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
    `已锁定 #${hex} → ${mat.name}（${props.repository.paintNameOf(validPaintId)}）`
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
  showToast(`已移除 #${hex} 的固定映射`);
}

function clearAllMappings() {
  emitOverrides({});
  showToast('已清空所有自定义色号映射');
}

function buildPresetJson(): string {
  const preset = exportColorOverridesPreset(props.repository, currentOverrides.value);
  return JSON.stringify(preset, null, 2);
}

function exportJsonFile() {
  if (overrideRows.value.length === 0) {
    showToast('当前色号映射表为空');
    return;
  }
  const json = buildPresetJson();
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `terraflora-color-overrides-${overrideRows.value.length}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${overrideRows.value.length} 条色号映射`);
}

async function copyPresetText() {
  if (overrideRows.value.length === 0) {
    showToast('当前色号映射表为空');
    return;
  }
  try {
    await navigator.clipboard.writeText(buildPresetJson());
    showToast(`已复制 ${overrideRows.value.length} 条色号映射`);
  } catch {
    showToast('复制失败，可使用「导出」下载文件');
  }
}

function applyImportedText(text: string) {
  try {
    const parsed = parseColorOverridesPreset(text, props.repository);
    const importedCount = Object.keys(parsed.overrides).length;
    if (importedCount === 0) {
      showToast(
        parsed.invalidCount > 0
          ? `未找到有效色号映射（跳过 ${parsed.invalidCount} 项无效条目）`
          : '导入内容中没有映射条目'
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
    const extra = parsed.invalidCount > 0 ? `（跳过 ${parsed.invalidCount} 项无效）` : '';
    showToast(
      `已${importMerge.value ? '合并' : '覆盖'}导入 ${importedCount} 条色号映射${extra}`
    );
  } catch (err: any) {
    showToast(`导入失败：${err?.message || '格式无效'}`);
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
  file.text().then(applyImportedText).catch(() => showToast('读取文件失败'));
}
</script>

<template>
  <AppModal
    :open="open"
    title="自定义色号映射表"
    max-width-class="max-w-2xl"
    body-class="p-0 overflow-hidden flex flex-col flex-1 min-h-0"
    z-index-class="z-[85]"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-7 h-7 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-center shrink-0">
        <Pin class="w-4 h-4 text-[#739CBF]" />
      </div>
    </template>

    <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
      <!-- 区块 1：新增 / 编辑固定映射 -->
      <div class="p-3 sm:px-4 border-b border-[#EADFD9] bg-[#FFF7F2] flex flex-col gap-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-bold text-[#4A3F3D]">目标色号</span>
            <label
              class="relative w-7 h-7 rounded-lg border border-[#EADFD9] shadow-2xs cursor-pointer overflow-hidden shrink-0"
              :style="{ backgroundColor: nativePickerHex }"
              title="从取色器选择颜色"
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
              class="w-28 h-7 text-xs font-mono uppercase bg-white border-[#EADFD9]"
            />
            <span
              v-if="normalizedTargetHex && currentOverrides[normalizedTargetHex]"
              class="text-[10px] px-1.5 py-0.5 rounded bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5] font-semibold"
            >
              已有映射（保存覆盖）
            </span>
          </div>

          <span class="text-[11px] text-[#8E807C]">
            命中色号固定输出指定物品与漆（跳过抖动）
          </span>
        </div>

        <!-- 物品选择 -->
        <div class="flex flex-col gap-1.5 bg-white border border-[#EADFD9] rounded-xl p-2">
          <div class="flex items-center gap-1.5 flex-wrap">
            <div class="relative flex-1 min-w-[150px]">
              <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                v-model="searchText"
                placeholder="搜物品名称 / 物品ID / 图格ID..."
                class="pl-7 h-7 text-xs bg-[#FFF7F2] border-[#EADFD9]"
              />
            </div>

            <div class="flex items-center bg-[#FFF7F2] border border-[#EADFD9] rounded-lg p-0.5 gap-0.5 text-[11px]">
              <button
                v-for="tab in [
                  { id: 'all', label: '全部' },
                  { id: 'tile', label: '方块' },
                  { id: 'wall', label: '墙壁' },
                ] as Array<{ id: KindFilter; label: string }>"
                :key="tab.id"
                type="button"
                :class="[
                  'px-2 py-0.5 rounded-md transition-all cursor-pointer border',
                  kindFilter === tab.id
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                    : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
                ]"
                @click="kindFilter = tab.id"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <div class="max-h-[148px] overflow-y-auto overscroll-contain divide-y divide-[#EADFD9]/60 border border-[#EADFD9]/70 rounded-lg">
            <div
              v-if="filteredMaterials.length === 0"
              class="py-5 text-center text-xs text-[#8E807C]"
            >
              没有匹配的方块或墙壁。
            </div>
            <button
              v-for="m in filteredMaterials"
              :key="materialKey(m)"
              type="button"
              :class="[
                'w-full px-2 py-1.5 flex items-center gap-2 text-left transition-colors cursor-pointer',
                selectedMaterial && materialKey(selectedMaterial) === materialKey(m)
                  ? 'bg-[#EEF4F9]'
                  : 'hover:bg-[#FFF7F2]'
              ]"
              @click="selectMaterial(m)"
            >
              <span
                class="w-4 h-4 rounded border border-[#EADFD9] shrink-0"
                :style="{ backgroundColor: `#${m.baseHex}` }"
              ></span>
              <span class="w-6 h-6 rounded bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
                <span :style="{ ...getItemSpriteStyle(m.itemId, 18), imageRendering: 'pixelated' }"></span>
              </span>
              <span class="text-xs font-bold text-[#4A3F3D] truncate flex-1">{{ m.name }}</span>
              <span
                :class="[
                  'text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 border',
                  m.kind === 'tile'
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                    : 'bg-[#F9D6DB]/60 text-[#4A3F3D] border-[#E598A3]/50'
                ]"
              >
                {{ m.kind === 'tile' ? '方块' : '墙壁' }}
              </span>
              <span class="text-[10px] font-mono text-[#8E807C] shrink-0">#{{ m.itemId }}</span>
              <Check
                v-if="selectedMaterial && materialKey(selectedMaterial) === materialKey(m)"
                class="w-3.5 h-3.5 text-[#2F658D] shrink-0"
              />
            </button>
          </div>
        </div>

        <!-- 固定漆选择 -->
        <div v-if="selectedMaterial" class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between text-[11px] text-[#5E504D]">
            <span class="font-semibold">
              固定油漆（当前：{{ selectedMaterial.name }} · {{ repository.paintNameOf(selectedPaintId) }}）
            </span>
            <span class="text-[#8E807C]">共 {{ paintChoices.length }} 种可选</span>
          </div>
          <div class="max-h-[112px] overflow-y-auto overscroll-contain flex flex-wrap gap-1 bg-white border border-[#EADFD9] rounded-xl p-2">
            <button
              v-for="pc in paintChoices"
              :key="pc.paintId"
              type="button"
              :class="[
                'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer',
                selectedPaintId === pc.paintId
                  ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                  : 'bg-[#FFF7F2] text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2] font-medium'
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
                :style="{ ...getItemSpriteStyle(pc.itemId, 13), imageRendering: 'pixelated' }"
              ></span>
              <span>{{ pc.name }}</span>
            </button>
          </div>
        </div>

        <!-- 实时预览 + 保存按钮 -->
        <div
          v-if="previewCandidate"
          class="flex items-center justify-between gap-2 flex-wrap bg-white border border-[#EADFD9] rounded-xl px-2.5 py-2"
        >
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            <div class="flex items-center gap-1.5">
              <span
                class="w-5 h-5 rounded border border-[#EADFD9] shrink-0"
                :style="{ backgroundColor: nativePickerHex }"
              ></span>
              <span class="font-mono text-xs font-bold text-[#4A3F3D]">
                {{ normalizedTargetHex ? `#${normalizedTargetHex}` : '无效色号' }}
              </span>
            </div>

            <ArrowRight class="w-3.5 h-3.5 text-[#8E807C] shrink-0" />

            <div class="flex items-center gap-1.5 min-w-0">
              <span
                class="w-5 h-5 rounded border border-[#EADFD9] shrink-0"
                :style="{ backgroundColor: `#${previewCandidate.hex}` }"
              ></span>
              <span class="relative w-6 h-6 rounded bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
                <span :style="{ ...getItemSpriteStyle(previewCandidate.material.itemId, 18), imageRendering: 'pixelated' }"></span>
                <span
                  v-if="previewCandidate.paintItemId"
                  class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-white border border-[#EADFD9] flex items-center justify-center"
                >
                  <span :style="{ ...getItemSpriteStyle(previewCandidate.paintItemId, 10), imageRendering: 'pixelated' }"></span>
                </span>
              </span>
              <span class="text-xs font-bold text-[#4A3F3D] truncate">
                {{ previewCandidate.material.name }} · {{ previewCandidate.paintName }}
              </span>
              <span
                v-if="normalizedTargetHex"
                class="text-[11px] font-mono text-[#739CBF] font-bold shrink-0"
              >
                {{ (previewCandidate.similarity * 100).toFixed(1) }}%
              </span>
            </div>
          </div>

          <Button
            variant="default"
            size="sm"
            class="h-7 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3 shrink-0"
            :disabled="!normalizedTargetHex"
            @click="saveMapping"
          >
            <Pin class="w-3 h-3 mr-1" />
            保存映射
          </Button>
        </div>
      </div>

      <!-- 区块 2：已锁定映射列表 -->
      <div class="p-3 sm:px-4 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-[#4A3F3D]">
            已锁定色号映射 ({{ overrideRows.length }})
          </span>
          <button
            v-if="overrideRows.length > 0"
            type="button"
            class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg btn-danger-soft font-semibold cursor-pointer"
            @click="clearAllMappings"
          >
            <Trash2 class="w-3 h-3" />
            <span>清空全部</span>
          </button>
        </div>

        <div
          v-if="overrideRows.length === 0"
          class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl py-7 px-4 text-center text-xs text-[#8E807C]"
        >
          暂无映射。可在上方添加，或在匹配结果中一键锁定。
        </div>

        <div
          v-else
          class="bg-white border border-[#EADFD9] rounded-xl divide-y divide-[#EADFD9]/70"
        >
          <div
            v-for="row in overrideRows"
            :key="row.hex"
            class="px-2.5 py-2 flex items-center gap-2 hover:bg-[#FFF7F2] transition-colors"
          >
            <div class="flex items-center gap-1.5 shrink-0">
              <span
                class="w-5 h-5 rounded border border-[#EADFD9]"
                :style="{ backgroundColor: `#${row.hex}` }"
              ></span>
              <span class="font-mono text-xs font-bold text-[#4A3F3D]">#{{ row.hex }}</span>
            </div>

            <ArrowRight class="w-3 h-3 text-[#8E807C] shrink-0" />

            <span
              class="w-5 h-5 rounded border border-[#EADFD9] shrink-0"
              :style="{ backgroundColor: `#${row.candidate.hex}` }"
            ></span>

            <div class="relative w-7 h-7 rounded bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
              <span :style="{ ...getItemSpriteStyle(row.candidate.material.itemId, 20), imageRendering: 'pixelated' }"></span>
              <span
                v-if="row.candidate.paintItemId"
                class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-white border border-[#EADFD9] flex items-center justify-center"
              >
                <span :style="{ ...getItemSpriteStyle(row.candidate.paintItemId, 10), imageRendering: 'pixelated' }"></span>
              </span>
            </div>

            <div class="flex-1 min-w-0">
              <div class="text-xs font-bold text-[#4A3F3D] truncate">
                {{ row.candidate.material.name }}
                <span class="font-normal text-[#2F658D]">· {{ row.candidate.paintName }}</span>
              </div>
              <div class="text-[10px] font-mono text-[#8E807C] truncate">
                {{ row.entry.materialKey }} · #{{ row.candidate.hex }}
              </div>
            </div>

            <button
              type="button"
              class="p-1.5 rounded-lg text-[#8E807C] hover:text-[#2F658D] hover:bg-[#EEF4F9] transition-colors cursor-pointer shrink-0"
              title="编辑此映射"
              @click="loadRowToEditor(row.hex, row.entry)"
            >
              <Pencil class="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              class="p-1.5 rounded-lg text-[#8E807C] hover:text-[#B84A5A] hover:bg-[#FDECEF] transition-colors cursor-pointer shrink-0"
              title="删除此映射"
              @click="removeMapping(row.hex)"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 粘贴导入展开区 -->
    <div v-if="pasteOpen" class="px-3 sm:px-4 py-2 border-t border-[#EADFD9] bg-[#FFF7F2] flex flex-col gap-1.5 shrink-0">
      <div class="flex items-center justify-between gap-2 flex-wrap text-[11px]">
        <span class="font-semibold text-[#4A3F3D]">粘贴导出的 JSON 或文本行（每行 `#色号 tile:ID 油漆ID`）</span>
        <label class="inline-flex items-center gap-1 cursor-pointer text-[#5E504D]">
          <input v-model="importMerge" type="checkbox" class="accent-[#739CBF]" />
          <span>合并（不勾则覆盖）</span>
        </label>
      </div>
      <textarea
        v-model="pasteText"
        rows="2"
        placeholder='{"overrides":{"FF3366":{"materialKey":"tile:1","paintId":5}}} 或 #FF3366 tile:1 5'
        class="w-full rounded-lg border border-[#EADFD9] bg-white p-2 text-[11px] font-mono focus:outline-none focus:border-[#739CBF]"
      />
      <div class="flex items-center justify-end gap-1.5">
        <Button variant="outline" size="sm" class="h-7 text-xs px-2.5" @click="pasteOpen = false">
          收起
        </Button>
        <Button
          variant="default"
          size="sm"
          class="h-7 text-xs px-3 bg-[#739CBF] hover:bg-[#5f87a8] text-white"
          @click="applyImportedText(pasteText)"
        >
          确认导入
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
          class="h-7 text-[11px] font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1"
          title="导出色号映射表为 JSON 文件"
          @click="exportJsonFile"
        >
          <Download class="w-3 h-3 text-[#739CBF]" />
          <span>导出</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1"
          title="复制映射 JSON 到剪贴板"
          @click="copyPresetText"
        >
          <Copy class="w-3 h-3 text-[#739CBF]" />
          <span>复制</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1"
          title="从 JSON 或文本文件导入"
          @click="triggerImportFile"
        >
          <FileUp class="w-3 h-3 text-[#739CBF]" />
          <span>导入</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5"
          title="直接粘贴配置文本导入"
          @click="pasteOpen = !pasteOpen"
        >
          粘贴
        </Button>
      </div>
    </template>
  </AppModal>
</template>
