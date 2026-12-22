<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Copy, Download, FileUp, Search, Sparkles, Trash2 } from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { showToast } from '@/store';
import { copyText } from '@/platform/clipboard';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import { formatNativeError } from '@/i18n/nativeErrors';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  BUILTIN_FILTER_PRESETS,
  collectBuiltinPresetKeys,
  exportMaterialFilterPreset,
  materialKey,
  normalizeKeyList,
  parseMaterialFilterPreset,
  type BuiltinFilterPreset,
  type FilterMode,
  type KindFilter,
  type MatchOptions,
  type MaterialDef,
  type MaterialTag,
  type MaterialsRepository,
} from '@/core/pixelArt';

const props = defineProps<{
  open: boolean;
  repository: MaterialsRepository;
  options: MatchOptions;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update:options', value: MatchOptions): void;
}>();

const { t } = useI18n();

type ScopeTab = 'include' | 'exclude';
type ViewKindFilter = KindFilter | 'checked';

const activeTab = ref<ScopeTab>('exclude');
const searchText = ref('');
const kindFilter = ref<ViewKindFilter>('all');
const pasteOpen = ref(false);
const pasteText = ref('');
const importMerge = ref(true);
const importFileRef = ref<HTMLInputElement | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    activeTab.value = props.options.filterMode ?? 'exclude';
    pasteOpen.value = false;
    pasteText.value = '';
  },
  { immediate: true }
);

const includedSet = computed(() => new Set(normalizeKeyList(props.options.includedMaterialKeys)));
const excludedSet = computed(() => new Set(normalizeKeyList(props.options.excludedMaterialKeys)));
const currentSet = computed(() => (activeTab.value === 'include' ? includedSet.value : excludedSet.value));

const tagLabels = computed<Record<MaterialTag, string>>(() => ({
  falling: t('pixelart.common.tags.falling'),
  solid_top: t('pixelart.common.tags.solid_top'),
  unsafe_wall: t('pixelart.common.tags.unsafe_wall'),
  special: t('pixelart.common.tags.special'),
}));

const viewKindTabs = computed<Array<{ v: ViewKindFilter; label: string }>>(() => [
  { v: 'all', label: t('pixelart.common.all') },
  { v: 'tile', label: t('pixelart.common.blocks') },
  { v: 'wall', label: t('pixelart.common.walls') },
  { v: 'checked', label: t('pixelart.filterModal.tabSelected', { count: currentSet.value.size }) },
]);

function getPresetLabel(preset: BuiltinFilterPreset): string {
  return t(`pixelart.presets.${preset.id}.label`);
}

function getPresetDesc(preset: BuiltinFilterPreset): string {
  return t(`pixelart.presets.${preset.id}.desc`);
}

const filteredMaterials = computed<MaterialDef[]>(() => {
  const q = searchText.value.trim().toLowerCase();
  const cur = currentSet.value;
  return props.repository.materials.filter((m) => {
    const key = materialKey(m);
    if (kindFilter.value === 'checked' && !cur.has(key)) return false;
    if (kindFilter.value === 'tile' && m.kind !== 'tile') return false;
    if (kindFilter.value === 'wall' && m.kind !== 'wall') return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      String(m.itemId).includes(q) ||
      String(m.id).includes(q) ||
      key.includes(q)
    );
  });
});

function updateKeysForTab(tab: ScopeTab, nextKeys: string[]) {
  if (tab === 'include') {
    emit('update:options', { ...props.options, includedMaterialKeys: nextKeys });
  } else {
    emit('update:options', { ...props.options, excludedMaterialKeys: nextKeys });
  }
}

function toggleMaterial(m: MaterialDef) {
  const key = materialKey(m);
  const next = new Set(currentSet.value);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  updateKeysForTab(activeTab.value, Array.from(next));
}

function setActiveFilterMode(mode: FilterMode) {
  emit('update:options', { ...props.options, filterMode: mode });
  showToast(
    mode === 'include'
      ? t('pixelart.filterModal.toasts.switchedToInclude')
      : t('pixelart.filterModal.toasts.switchedToExclude')
  );
}

function applyBuiltinPreset(preset: BuiltinFilterPreset) {
  const keys = collectBuiltinPresetKeys(props.repository, preset.id);
  const next = new Set(includedSet.value);
  for (const k of keys) next.add(k);
  emit('update:options', {
    ...props.options,
    filterMode: 'include',
    includedMaterialKeys: Array.from(next),
  });
  activeTab.value = 'include';
  showToast(
    t('pixelart.filterModal.toasts.presetApplied', {
      label: getPresetLabel(preset),
      count: keys.length,
    })
  );
}

function addAllFiltered() {
  const next = new Set(currentSet.value);
  for (const m of filteredMaterials.value) {
    next.add(materialKey(m));
  }
  updateKeysForTab(activeTab.value, Array.from(next));
  showToast(
    activeTab.value === 'include'
      ? t('pixelart.filterModal.toasts.addedFilteredInclude', { count: filteredMaterials.value.length })
      : t('pixelart.filterModal.toasts.addedFilteredExclude', { count: filteredMaterials.value.length })
  );
}

function clearCurrentList() {
  updateKeysForTab(activeTab.value, []);
  showToast(
    activeTab.value === 'include'
      ? t('pixelart.filterModal.toasts.clearedInclude')
      : t('pixelart.filterModal.toasts.clearedExclude')
  );
}

function buildPresetJson(): string {
  const preset = exportMaterialFilterPreset(
    props.repository,
    activeTab.value === 'include'
      ? t('pixelart.filterModal.presetNameInclude')
      : t('pixelart.filterModal.presetNameExclude'),
    activeTab.value,
    Array.from(currentSet.value)
  );
  return JSON.stringify(preset, null, 2);
}

async function exportJsonFile() {
  const keys = currentSet.value;
  if (keys.size === 0) {
    showToast(t('pixelart.filterModal.toasts.exportEmpty'));
    return;
  }
  const res = await exportFile({
    fileName: `terraflora-materials-${activeTab.value}.json`,
    mimeType: 'application/json;charset=utf-8',
    category: 'json',
    data: buildPresetJson(),
  });
  if (!res.cancelled) {
    showToast(formatExportToast(t('pixelart.filterModal.exportLabel', { count: keys.size }), res));
  }
}

async function copyPresetText() {
  if (currentSet.value.size === 0) {
    showToast(t('pixelart.filterModal.toasts.copyEmpty'));
    return;
  }
  const ok = await copyText(buildPresetJson(), t('pixelart.filterModal.copyLabel'));
  showToast(
    ok
      ? t('pixelart.filterModal.toasts.copySuccess')
      : t('pixelart.filterModal.toasts.copyFailed')
  );
}

function applyImportedText(raw: string) {
  try {
    const res = parseMaterialFilterPreset(raw, props.repository);
    if (res.keys.length === 0) {
      showToast(t('pixelart.filterModal.toasts.importNoValid'));
      return;
    }
    const targetTab: ScopeTab = res.filterMode ?? activeTab.value;
    const base = targetTab === 'include' ? includedSet.value : excludedSet.value;
    const nextSet = importMerge.value ? new Set([...base, ...res.keys]) : new Set(res.keys);

    if (targetTab === 'include') {
      emit('update:options', {
        ...props.options,
        filterMode: 'include',
        includedMaterialKeys: Array.from(nextSet),
      });
    } else {
      emit('update:options', {
        ...props.options,
        filterMode: 'exclude',
        excludedMaterialKeys: Array.from(nextSet),
      });
    }
    activeTab.value = targetTab;
    pasteOpen.value = false;
    pasteText.value = '';
    showToast(
      res.invalidCount > 0
        ? t('pixelart.filterModal.toasts.importSuccessWithSkip', {
            count: res.keys.length,
            invalid: res.invalidCount,
          })
        : t('pixelart.filterModal.toasts.importSuccess', { count: res.keys.length })
    );
  } catch (err: any) {
    showToast(
      t('pixelart.filterModal.toasts.importFailed', {
        reason: formatNativeError(err, 'pixelart.common.invalidFormat'),
      })
    );
  }
}

function triggerImportFile() {
  importFileRef.value?.click();
}

async function onImportFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const text = await file.text();
  applyImportedText(text);
}
</script>

<template>
  <AppModal
    :open="open"
    :title="t('pixelart.filterModal.title')"
    max-width-class="max-w-xl"
    panel-class="max-h-[84dvh]"
    body-class="flex-1 min-h-0 flex flex-col overflow-hidden"
    z-index-class="z-[80]"
    @close="emit('close')"
  >
    <!-- 控制区 -->
    <div class="px-3 py-2 border-b border-border/70 flex flex-col gap-1.5 shrink-0 bg-background/60">
      <!-- 行 1：清单切换 + 模式状态 -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center bg-card border border-border rounded-lg p-0.5 gap-0.5 shrink-0">
          <button
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-all cursor-pointer border',
              activeTab === 'exclude'
                ? 'bg-danger-soft text-danger-foreground border-danger-border shadow-2xs'
                : 'text-foreground border-transparent hover:bg-muted'
            ]"
            @click="activeTab = 'exclude'"
          >
            {{ t('pixelart.filterModal.excludedTab', { count: excludedSet.size }) }}
          </button>
          <button
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-all cursor-pointer border',
              activeTab === 'include'
                ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                : 'text-foreground border-transparent hover:bg-muted'
            ]"
            @click="activeTab = 'include'"
          >
            {{ t('pixelart.filterModal.includedTab', { count: includedSet.size }) }}
          </button>
        </div>

        <button
          type="button"
          :class="[
            'px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-all cursor-pointer shrink-0',
            (options.filterMode ?? 'exclude') === activeTab
              ? 'border-info-border bg-info-soft text-info-foreground'
              : 'border-border bg-card text-foreground hover:bg-secondary/40'
          ]"
          @click="setActiveFilterMode(activeTab)"
        >
          {{
            (options.filterMode ?? 'exclude') === activeTab
              ? t('pixelart.filterModal.activeMode')
              : activeTab === 'include'
                ? t('pixelart.filterModal.enableCustom')
                : t('pixelart.filterModal.enableAll')
          }}
        </button>
      </div>

      <!-- 行 2：列表搜索 + 轻量分类底线筛选（仅过滤弹窗列表） -->
      <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
        <div class="relative flex-1 min-w-[140px]">
          <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="searchText"
            :placeholder="t('pixelart.filterModal.searchPlaceholder')"
            class="pl-8 h-8 text-xs bg-card border-border"
          />
        </div>

        <div class="flex items-center gap-0.5 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] text-[11px] shrink-0">
          <button
            v-for="item in viewKindTabs"
            :key="item.v"
            type="button"
            :class="[
              'px-2 py-1.5 whitespace-nowrap transition-colors cursor-pointer border-b-2 rounded-t-md',
              kindFilter === item.v
                ? 'border-primary text-info-foreground font-bold'
                : 'border-transparent text-muted-foreground font-semibold hover:text-foreground'
            ]"
            @click="kindFilter = item.v"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <!-- 行 3：预设 + 快捷操作 -->
      <div class="flex items-center justify-between gap-1.5 flex-wrap text-[11px]">
        <div class="flex items-center gap-1.5 flex-wrap">
          <template v-if="activeTab === 'include'">
            <button
              v-for="preset in BUILTIN_FILTER_PRESETS"
              :key="preset.id"
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-card border border-info-border text-info-foreground font-semibold hover:bg-info-soft cursor-pointer whitespace-nowrap"
              :title="getPresetDesc(preset)"
              @click="applyBuiltinPreset(preset)"
            >
              <Sparkles class="w-3 h-3" />
              <span>{{ getPresetLabel(preset) }} ({{ preset.keys.length }})</span>
            </button>
          </template>
          <button
            v-if="searchText.trim() !== '' || kindFilter !== 'all' || activeTab === 'exclude'"
            type="button"
            class="px-2 py-1 rounded-lg bg-card border border-border text-foreground font-semibold hover:bg-secondary/35 cursor-pointer whitespace-nowrap"
            @click="addAllFiltered"
          >
            {{
              activeTab === 'include'
                ? t('pixelart.filterModal.addAllFilteredInclude', { count: filteredMaterials.length })
                : t('pixelart.filterModal.addAllFilteredExclude', { count: filteredMaterials.length })
            }}
          </button>
        </div>

        <button
          v-if="currentSet.size > 0"
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 rounded-lg btn-danger-soft font-semibold cursor-pointer whitespace-nowrap"
          @click="clearCurrentList"
        >
          <Trash2 class="w-3 h-3" />
          <span>{{ t('pixelart.common.clear') }}</span>
        </button>
      </div>
    </div>

    <!-- 材料浏览列表 -->
    <div class="flex-1 min-h-[180px] overflow-y-auto overscroll-contain divide-y divide-border/60 px-2">
      <div
        v-if="filteredMaterials.length === 0"
        class="py-10 text-center text-xs text-muted-foreground"
      >
        {{ t('pixelart.filterModal.emptyMaterials') }}
      </div>
      <button
        v-for="m in filteredMaterials"
        :key="materialKey(m)"
        type="button"
        class="w-full px-2 py-1.5 flex items-center gap-2 text-left hover:bg-background transition-colors cursor-pointer"
        @click="toggleMaterial(m)"
      >
        <span
          :class="[
            'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
            currentSet.has(materialKey(m))
              ? activeTab === 'include'
                ? 'bg-primary border-primary text-white'
                : 'bg-[#D96B7C] border-[#D96B7C] text-white'
              : 'bg-card border-[#D6C7C0]'
          ]"
        >
          <Check v-if="currentSet.has(materialKey(m))" class="w-3 h-3" />
        </span>

        <span
          class="w-4 h-4 rounded-md border border-border shrink-0"
          :style="{ backgroundColor: `#${m.baseHex}` }"
        ></span>

        <span class="w-6 h-6 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
          <span class="inline-block shrink-0" :style="getItemSpriteStyle(m.itemId, 18)"></span>
        </span>

        <span class="text-xs font-bold text-foreground truncate flex-1">{{ m.name }}</span>

        <span
          v-for="tag in m.tags"
          :key="tag"
          class="text-[10px] px-1 py-0 rounded bg-muted text-foreground-soft font-medium shrink-0"
        >
          {{ tagLabels[tag] }}
        </span>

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

        <span class="text-[10px] font-mono text-muted-foreground shrink-0">
          #{{ m.itemId }}
        </span>
      </button>
    </div>

    <!-- 粘贴导入展开区 -->
    <div v-if="pasteOpen" class="px-3 sm:px-4 py-2 border-t border-border bg-background flex flex-col gap-1.5 shrink-0">
      <div class="flex items-center justify-between gap-2 flex-wrap text-[11px]">
        <span class="font-semibold text-foreground">{{ t('pixelart.filterModal.pasteHeading') }}</span>
        <label class="inline-flex items-center gap-1 cursor-pointer text-foreground-soft">
          <input v-model="importMerge" type="checkbox" class="accent-primary" />
          <span>{{ t('pixelart.common.mergeImport') }}</span>
        </label>
      </div>
      <textarea
        v-model="pasteText"
        rows="2"
        placeholder='{"filterMode":"include","keys":["wall:153","wall:154",...]}'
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

    <!-- 底部导入导出栏 -->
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
          :title="t('pixelart.filterModal.exportTitle')"
          @click="exportJsonFile"
        >
          <Download class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.export') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1"
          :title="t('pixelart.filterModal.copyTitle')"
          @click="copyPresetText"
        >
          <Copy class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.copy') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5 gap-1"
          :title="t('pixelart.filterModal.importTitle')"
          @click="triggerImportFile"
        >
          <FileUp class="w-3 h-3 text-primary" />
          <span>{{ t('pixelart.common.import') }}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-[11px] font-semibold border-border bg-card text-foreground hover:bg-secondary/40 px-2.5"
          :title="t('pixelart.filterModal.pasteTitle')"
          @click="pasteOpen = !pasteOpen"
        >
          {{ t('pixelart.common.paste') }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>
