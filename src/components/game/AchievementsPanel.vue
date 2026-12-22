<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Search, Upload } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { setAchievementsState, showToast, store, touchAchievements } from '@/store';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  listAchievements,
  parseAchievementsBytes,
  setAchievementCompleted,
  setAchievementNumericValue,
  setAllAchievementsCompleted,
} from '@/core/achievements';
import {
  getAchievementCategoryStyle,
  getAchievementIconStyle,
  loadAchievementsLocale,
  loadAchievementsMeta,
  type AchievementCategory,
  type AchievementMetaItem,
} from '@/data/achievementsMeta';

const { t, locale } = useI18n();

const search = ref('');
const filterMode = ref<'all' | 'incomplete' | 'completed'>('all');
const categoryFilter = ref<'all' | AchievementCategory>('all');
const fileInputRef = ref<HTMLInputElement | null>(null);

const metaMap = ref<Map<string, AchievementMetaItem>>(new Map());
const localeOverlay = ref<Record<string, [string, string]>>({});

const file = computed(() => store.achievements);
const categories: AchievementCategory[] = ['Slayer', 'Collector', 'Explorer', 'Challenger'];

const allItems = computed(() => {
  void store.achievementsVersion;
  if (!file.value) return [];
  const raw = listAchievements(file.value);
  const meta = metaMap.value;
  const overlay = localeOverlay.value;

  return raw.map((item) => {
    const m = meta.get(item.id);
    const locPair = overlay[item.id];
    const title = locPair?.[0] || m?.name || item.displayName;
    const desc = locPair?.[1] || m?.desc || '';
    const cat: AchievementCategory = m?.cat ?? 'Challenger';
    const icon = m?.icon ?? -1;
    return { ...item, title, desc, cat, icon };
  });
});

const completedCount = computed(() => allItems.value.filter((a) => a.completed).length);
const completionPct = computed(() =>
  allItems.value.length > 0 ? Math.round((completedCount.value / allItems.value.length) * 100) : 0
);

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  return allItems.value.filter((item) => {
    if (filterMode.value === 'completed' && !item.completed) return false;
    if (filterMode.value === 'incomplete' && item.completed) return false;
    if (categoryFilter.value !== 'all' && item.cat !== categoryFilter.value) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });
});

function categoryLabel(cat: AchievementCategory): string {
  return t(`common.gameConfig.achievements.cat.${cat}`);
}

function numericPercent(val: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((val / max) * 100)));
}

function onToggle(id: string, next: boolean) {
  if (!file.value) return;
  setAchievementCompleted(file.value, id, next);
  touchAchievements();
}

function onNumericInput(id: string, raw: string) {
  if (!file.value) return;
  setAchievementNumericValue(file.value, id, Number(raw));
  touchAchievements();
}

function unlockAll() {
  if (!file.value) return;
  setAllAchievementsCompleted(file.value, true);
  touchAchievements();
  showToast(t('common.gameConfig.achievements.unlockedAllToast', { count: allItems.value.length }));
}

function resetAll() {
  if (!file.value) return;
  setAllAchievementsCompleted(file.value, false);
  touchAchievements();
  showToast(t('common.gameConfig.achievements.resetAllToast'));
}

function triggerPickFile() {
  fileInputRef.value?.click();
}

async function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const picked = input.files?.[0];
  input.value = '';
  if (!picked) return;
  try {
    const bytes = new Uint8Array(await picked.arrayBuffer());
    const parsed = await parseAchievementsBytes(bytes);
    setAchievementsState(parsed, { fileName: picked.name || 'achievements.dat', source: null });
    showToast(t('common.gameConfig.loadedSingleFileToast', { name: picked.name || 'achievements.dat' }));
  } catch (err: unknown) {
    showToast(
      t('common.gameConfig.achievements.parseFailedToast', {
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

async function syncLocaleOverlay(loc: string) {
  localeOverlay.value = await loadAchievementsLocale(loc);
}

onMounted(async () => {
  metaMap.value = await loadAchievementsMeta();
  await syncLocaleOverlay(String(locale.value));
});

watch(locale, (next) => {
  void syncLocaleOverlay(String(next));
});
</script>

<template>
  <div>
    <input ref="fileInputRef" type="file" accept=".dat" class="hidden" @change="onFileSelected" />

    <Card v-if="!file" class="bg-card border-dashed border-border shadow-sm">
      <CardContent class="p-8 text-center flex flex-col items-center gap-3">
        <span :style="getItemSpriteStyle(1360, 32)"></span>
        <p class="text-xs font-bold text-foreground">
          {{ t('common.gameConfig.achievements.emptyTitle') }}
        </p>
        <Button
          variant="default"
          size="sm"
          class="h-8 text-xs bg-primary hover:bg-primary-hover text-white gap-1.5"
          @click="triggerPickFile"
        >
          <Upload class="w-3.5 h-3.5" />
          <span>{{ t('common.gameConfig.achievements.pickFile') }}</span>
        </Button>
      </CardContent>
    </Card>

    <Card v-else class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-2">
          <span :style="getItemSpriteStyle(1360, 14)"></span>
          <span>{{ t('common.gameConfig.achievements.title') }}</span>
          <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
            {{ completedCount }} / {{ allItems.length }} · {{ completionPct }}%
          </span>
        </CardTitle>

        <div class="flex items-center gap-1 flex-wrap">
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-info-border bg-info-soft text-info-foreground hover:bg-info-hover"
            @click="unlockAll"
          >
            {{ t('common.gameConfig.achievements.unlockAll') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground-soft hover:bg-muted"
            :disabled="completedCount === 0"
            @click="resetAll"
          >
            {{ t('common.gameConfig.achievements.resetAll') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="triggerPickFile"
          >
            <Upload class="w-3 h-3" />
            <span>{{ t('common.gameConfig.achievements.importDat') }}</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <!-- 筛选条（与全站统一的 #FFF7F2 分组 + 浅蓝选中态） -->
        <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div class="relative flex-1">
              <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                v-model="search"
                type="text"
                :placeholder="t('common.gameConfig.achievements.searchPlaceholder')"
                class="h-8 pl-8 pr-3 text-xs bg-card border-border text-foreground"
              />
            </div>

            <div class="inline-flex items-center bg-card border border-border rounded-lg p-0.5 text-xs self-start">
              <button
                v-for="m in [
                  { id: 'all' as const, label: t('common.status.all') },
                  { id: 'incomplete' as const, label: t('common.gameConfig.achievements.filterIncomplete') },
                  { id: 'completed' as const, label: t('common.gameConfig.achievements.filterCompleted') },
                ]"
                :key="m.id"
                type="button"
                :class="[
                  'px-2.5 py-1 rounded-md transition-colors cursor-pointer',
                  filterMode === m.id
                    ? 'bg-info-soft text-info-foreground font-bold'
                    : 'text-muted-foreground font-medium hover:text-foreground'
                ]"
                @click="filterMode = m.id"
              >
                {{ m.label }}
              </button>
            </div>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              :class="[
                'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                categoryFilter === 'all'
                  ? 'bg-info-soft border-info-border text-info-foreground font-bold shadow-2xs'
                  : 'bg-card border-border text-foreground font-semibold hover:bg-muted'
              ]"
              @click="categoryFilter = 'all'"
            >
              {{ t('common.status.all') }}
            </button>
            <button
              v-for="cat in categories"
              :key="cat"
              type="button"
              :class="[
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                categoryFilter === cat
                  ? 'bg-info-soft border-info-border text-info-foreground font-bold shadow-2xs'
                  : 'bg-card border-border text-foreground font-semibold hover:bg-muted'
              ]"
              @click="categoryFilter = cat"
            >
              <span
                class="shrink-0"
                :style="getAchievementCategoryStyle(cat, categoryFilter === cat, 15)"
              ></span>
              <span>{{ categoryLabel(cat) }}</span>
            </button>
          </div>
        </div>

        <!-- 成就卡片网格（柔和奶油+雾霾蓝配色，与全站完全一致） -->
        <div class="p-2.5 rounded-xl bg-background border border-border/80">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[540px] overflow-y-auto pr-1">
            <div
              v-for="item in filteredItems"
              :key="item.id"
              :title="item.id"
              :class="[
                'flex items-center gap-2.5 p-2 rounded-lg border transition-colors',
                item.completed
                  ? 'bg-info-soft/75 border-info-border'
                  : 'bg-card border-border'
              ]"
            >
              <div
                :class="[
                  'w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden',
                  item.completed
                    ? 'border-info-border bg-card'
                    : 'border-border bg-surface'
                ]"
              >
                <span
                  v-if="item.icon >= 0"
                  :style="getAchievementIconStyle(item.icon, item.completed, 40)"
                ></span>
                <span v-else :style="getItemSpriteStyle(1360, 22)"></span>
              </div>

              <div class="min-w-0 flex-1 flex flex-col gap-0.5">
                <div class="flex items-center gap-1.5">
                  <span
                    class="text-xs font-bold truncate"
                    :class="item.completed ? 'text-info-foreground' : 'text-foreground'"
                  >
                    {{ item.title }}
                  </span>
                  <span
                    class="shrink-0"
                    :title="categoryLabel(item.cat)"
                    :style="getAchievementCategoryStyle(item.cat, item.completed, 13)"
                  ></span>
                  <span
                    v-if="item.totalConditions > 1"
                    class="text-[10px] px-1.5 py-0.2 rounded bg-card border border-border text-foreground-soft font-mono shrink-0"
                  >
                    {{ item.completedConditions }}/{{ item.totalConditions }}
                  </span>
                </div>

                <p v-if="item.desc" class="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                  {{ item.desc }}
                </p>

                <div v-if="item.numericCondition" class="flex items-center gap-2 mt-0.5">
                  <div class="flex-1 h-1.5 rounded-full bg-border overflow-hidden max-w-[90px]">
                    <div
                      class="h-full rounded-full bg-primary transition-all"
                      :style="{ width: `${numericPercent(item.numericCondition.value, item.numericCondition.max)}%` }"
                    ></div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    :step="item.numericCondition.isDouble ? 100 : 1"
                    :value="Math.round(item.numericCondition.value)"
                    class="w-20 h-6 px-1.5 text-[11px] font-mono rounded-md border border-border bg-card text-foreground outline-none"
                    @change="onNumericInput(item.id, ($event.target as HTMLInputElement).value)"
                  />
                  <span class="text-[10px] font-mono text-muted-foreground shrink-0">
                    / {{ item.numericCondition.max }}
                  </span>
                </div>
              </div>

              <Switch
                class="shrink-0"
                :checked="item.completed"
                @update:checked="onToggle(item.id, $event)"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
