<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { store, touchGameConfig } from '@/store';
import {
  CONFIG_FIELD_CATEGORY_ORDER,
  classifyConfigFieldCategory,
  formatConfigFieldLabel,
  type ConfigFieldCategoryId,
} from '@/data/configFieldLabels';
import { listEditableRawFields, setRawBool, setRawString } from '@/core/gameConfig';

const { t } = useI18n();

const open = ref(false);
const search = ref('');
const activeCategory = ref<'all' | ConfigFieldCategoryId>('all');

const config = computed(() => store.gameConfig);

const allFields = computed(() => {
  void store.gameConfigVersion;
  if (!config.value) return [];
  return listEditableRawFields(config.value).map((f) => ({
    ...f,
    label: formatConfigFieldLabel(f.key, t),
    category: classifyConfigFieldCategory(f.key),
  }));
});

const categoryCounts = computed(() => {
  const counts = new Map<ConfigFieldCategoryId, number>();
  for (const f of allFields.value) {
    counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  }
  return counts;
});

const categoryTabs = computed(() => [
  { id: 'all' as const, label: t('common.status.all'), count: allFields.value.length },
  ...CONFIG_FIELD_CATEGORY_ORDER.filter((id) => (categoryCounts.value.get(id) ?? 0) > 0).map((id) => ({
    id,
    label: t(`common.gameConfig.rawCategories.${id}`),
    count: categoryCounts.value.get(id) ?? 0,
  })),
]);

const groupedFields = computed(() => {
  const q = search.value.trim().toLowerCase();
  const bucket = new Map<ConfigFieldCategoryId, typeof allFields.value>();
  for (const f of allFields.value) {
    if (activeCategory.value !== 'all' && f.category !== activeCategory.value) continue;
    if (
      q &&
      !f.label.toLowerCase().includes(q) &&
      !f.key.toLowerCase().includes(q) &&
      !String(f.value).toLowerCase().includes(q)
    ) {
      continue;
    }
    const list = bucket.get(f.category);
    if (list) list.push(f);
    else bucket.set(f.category, [f]);
  }

  return CONFIG_FIELD_CATEGORY_ORDER.filter((id) => bucket.has(id)).map((id) => ({
    id,
    label: t(`common.gameConfig.rawCategories.${id}`),
    items: bucket.get(id)!,
  }));
});

function setBool(key: string, val: boolean) {
  if (!config.value) return;
  setRawBool(config.value, key, val);
  touchGameConfig();
}

function setStr(key: string, val: string) {
  if (!config.value) return;
  setRawString(config.value, key, val);
  touchGameConfig();
}

function setNum(key: string, e: Event) {
  if (!config.value) return;
  const input = e.target as HTMLInputElement;
  const raw = input.value.trim();
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) {
    input.value = String(config.value.raw[key] ?? '');
    return;
  }
  config.value.raw[key] = n;
  input.value = String(n);
  touchGameConfig();
}
</script>

<template>
  <Card v-if="config" class="bg-card border-border shadow-sm">
    <CardHeader
      class="p-3 cursor-pointer select-none flex flex-row items-center justify-between gap-2"
      :class="open ? 'pb-2' : ''"
      @click="open = !open"
    >
      <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
        <ChevronDown v-if="open" class="w-3.5 h-3.5 text-primary" />
        <ChevronRight v-else class="w-3.5 h-3.5 text-muted-foreground" />
        <span>{{ t('common.gameConfig.rawFieldsTitle') }}</span>
        <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
          {{ allFields.length }}
        </span>
      </CardTitle>
    </CardHeader>

    <CardContent v-if="open" class="p-3 pt-0 flex flex-col gap-2.5">
      <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="search"
            type="text"
            :placeholder="t('common.gameConfig.rawFieldsSearchPlaceholder')"
            class="h-8 pl-8 pr-7 text-xs bg-card border-border text-foreground"
          />
          <button
            v-if="search"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-foreground cursor-pointer"
            @click="search = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="tab in categoryTabs"
            :key="tab.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
              activeCategory === tab.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'bg-card text-foreground border-border font-semibold hover:bg-muted'
            ]"
            @click="activeCategory = tab.id"
          >
            {{ tab.label }} ({{ tab.count }})
          </button>
        </div>

        <div class="flex flex-col gap-3 max-h-[28rem] overflow-y-auto pr-0.5">
          <div v-for="group in groupedFields" :key="group.id" class="flex flex-col gap-1.5">
            <div class="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
              <span>{{ group.label }}</span>
              <span class="font-mono text-[10px] opacity-80">({{ group.items.length }})</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              <div
                v-for="field in group.items"
                :key="field.key"
                class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border text-xs"
                :title="field.key"
              >
                <span class="text-xs font-medium text-foreground truncate">
                  {{ field.label }}
                </span>

                <Switch
                  v-if="field.type === 'boolean'"
                  class="shrink-0"
                  :checked="Boolean(field.value)"
                  @update:checked="setBool(field.key, $event)"
                />
                <input
                  v-else-if="field.type === 'number'"
                  type="number"
                  step="any"
                  :value="field.value"
                  class="h-7 w-24 px-2 text-xs font-mono rounded-md border border-border bg-background/60 text-foreground outline-none focus:border-primary shrink-0"
                  @change="setNum(field.key, $event)"
                />
                <input
                  v-else
                  type="text"
                  :value="field.value"
                  class="h-7 w-28 px-2 text-xs font-mono rounded-md border border-border bg-background/60 text-foreground outline-none focus:border-primary shrink-0"
                  @change="setStr(field.key, ($event.target as HTMLInputElement).value)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
