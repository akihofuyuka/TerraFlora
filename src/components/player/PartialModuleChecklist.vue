<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type {
  PartialImportSelection,
  PartialMergeMode,
  PartialModuleDef,
  PartialModuleGroupId,
  PartialModuleId,
} from '@/core/plrPartial';
import { getItemSpriteStyle } from '@/utils/sprite';

export interface PartialModuleGroupView {
  id: PartialModuleGroupId;
  defs: PartialModuleDef[];
}

const props = defineProps<{
  groups: PartialModuleGroupView[];
  mode: 'import' | 'export';
  selectedImport?: PartialImportSelection;
  selectedExport?: ReadonlySet<PartialModuleId>;
  getMeta: (def: PartialModuleDef) => string;
}>();

const emit = defineEmits<{
  (e: 'toggle', id: PartialModuleId): void;
  (e: 'toggle-group', ids: PartialModuleId[], selectAll: boolean): void;
  (e: 'set-mode', id: PartialModuleId, mode: PartialMergeMode): void;
}>();

const { t } = useI18n();

function isSelected(id: PartialModuleId): boolean {
  return props.mode === 'import'
    ? Boolean(props.selectedImport?.[id])
    : Boolean(props.selectedExport?.has(id));
}

function groupSelectedCount(grp: PartialModuleGroupView): number {
  let n = 0;
  for (const d of grp.defs) {
    if (isSelected(d.id)) n++;
  }
  return n;
}

function onToggleGroup(grp: PartialModuleGroupView) {
  const allSelected = groupSelectedCount(grp) === grp.defs.length;
  emit('toggle-group', grp.defs.map((d) => d.id), !allSelected);
}

function modeLabel(id: PartialModuleId, mode: PartialMergeMode): string {
  if (mode === 'overwrite') return t('player.partial.modeOverwrite');
  if (mode === 'merge-keep') {
    return id === 'permanent' ? t('player.partial.modeKeepUnlocks') : t('player.partial.modeMergeKeep');
  }
  return t('player.partial.modeMergePrefer');
}
</script>

<template>
  <div class="p-3.5 overflow-y-auto flex-1 flex flex-col gap-3">
    <div v-for="grp in groups" :key="grp.id" class="flex flex-col gap-1">
      <div class="flex items-center justify-between px-0.5">
        <span class="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
          <span>{{ t(`player.partial.groups.${grp.id}`) }}</span>
          <span
            v-if="groupSelectedCount(grp) > 0"
            class="text-[10px] font-semibold text-info-foreground"
          >
            {{ groupSelectedCount(grp) }}/{{ grp.defs.length }}
          </span>
        </span>
        <button
          type="button"
          class="text-[10px] font-medium text-muted-foreground hover:text-foreground cursor-pointer px-1.5 py-0.5 rounded hover:bg-muted/70 transition-colors"
          @click="onToggleGroup(grp)"
        >
          {{
            groupSelectedCount(grp) === grp.defs.length
              ? t('player.partial.groupClear')
              : t('player.partial.groupSelectAll')
          }}
        </button>
      </div>

      <div class="rounded-xl border border-border bg-card divide-y divide-border/60 overflow-hidden">
        <div
          v-for="def in grp.defs"
          :key="def.id"
          :class="[
            'px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 transition-colors min-h-[36px]',
            isSelected(def.id) ? 'bg-info-soft/40' : 'hover:bg-background/60',
          ]"
        >
          <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
            <input
              type="checkbox"
              class="accent-primary shrink-0 cursor-pointer"
              :checked="isSelected(def.id)"
              @change="emit('toggle', def.id)"
            />
            <span class="shrink-0" :style="getItemSpriteStyle(def.itemId, 16)"></span>
            <span class="font-semibold text-foreground truncate">{{ t(`player.partial.modules.${def.id}`) }}</span>
            <span
              v-if="getMeta(def)"
              class="text-[11px] text-muted-foreground whitespace-nowrap shrink-0"
            >
              {{ getMeta(def) }}
            </span>
          </label>

          <template v-if="mode === 'import'">
            <div
              v-if="isSelected(def.id) && def.modes.length > 1"
              class="inline-flex rounded-lg border border-border bg-card p-0.5 shrink-0"
            >
              <button
                v-for="m in def.modes"
                :key="m"
                type="button"
                :class="[
                  'px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  selectedImport?.[def.id] === m
                    ? 'bg-info-soft text-info-foreground'
                    : 'text-foreground-soft hover:text-foreground',
                ]"
                @click="emit('set-mode', def.id, m)"
              >
                {{ modeLabel(def.id, m) }}
              </button>
            </div>
            <span
              v-else-if="def.modes.length === 1"
              :class="[
                'px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 whitespace-nowrap',
                isSelected(def.id)
                  ? 'bg-secondary/60 text-danger-foreground border-highlight/60'
                  : 'bg-muted/50 text-muted-foreground border-border',
              ]"
            >
              {{ t('player.partial.modeOverwriteOnly') }}
            </span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
