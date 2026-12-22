<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Copy, Search, Sparkles, X } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { markWorldModified, showToast, store } from '@/store';
import { SECRET_SEED_CATALOG, type SecretSeedSaveBinding } from '@/data/worldSeeds';
import { copyText as copyClipboardText } from '@/platform/clipboard';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const secretSeedSearch = ref('');
const secretSeedFilter = ref<'all' | 'editable'>('editable');

type SpecialSeedKey =
  | 'drunkWorld'
  | 'getGoodWorld'
  | 'tenthAnniversaryWorld'
  | 'dontStarveWorld'
  | 'notTheBeesWorld'
  | 'remixWorld'
  | 'noTrapsWorld'
  | 'zenithWorld'
  | 'skyblockWorld';

const ZENITH_IMPLIED_SEEDS: readonly SpecialSeedKey[] = [
  'drunkWorld',
  'notTheBeesWorld',
  'getGoodWorld',
  'tenthAnniversaryWorld',
  'dontStarveWorld',
  'remixWorld',
  'noTrapsWorld',
];

const specialWorldSeeds = computed<ReadonlyArray<{
  key: SpecialSeedKey;
  label: string;
  code: string;
  minVersion: number;
  minGameVersion: string;
  itemId: number;
}>>(() => [
  { key: 'drunkWorld', label: t('world.basic.special.drunkWorld'), code: '05162020', minVersion: 222, minGameVersion: '1.4.0+', itemId: 678 },
  { key: 'getGoodWorld', label: t('world.basic.special.getGoodWorld'), code: 'for the worthy', minVersion: 227, minGameVersion: '1.4.0.3+', itemId: 43 },
  { key: 'tenthAnniversaryWorld', label: t('world.basic.special.tenthAnniversaryWorld'), code: 'celebrationmk10', minVersion: 238, minGameVersion: '1.4.2.3+', itemId: 3732 },
  { key: 'dontStarveWorld', label: t('world.basic.special.dontStarveWorld'), code: 'the constant', minVersion: 239, minGameVersion: '1.4.3+', itemId: 5120 },
  { key: 'notTheBeesWorld', label: t('world.basic.special.notTheBeesWorld'), code: 'not the bees', minVersion: 241, minGameVersion: '1.4.3+', itemId: 1128 },
  { key: 'remixWorld', label: t('world.basic.special.remixWorld'), code: "don't dig up", minVersion: 249, minGameVersion: '1.4.4+', itemId: 1131 },
  { key: 'noTrapsWorld', label: t('world.basic.special.noTrapsWorld'), code: 'no traps', minVersion: 266, minGameVersion: '1.4.4+', itemId: 5776 },
  { key: 'zenithWorld', label: t('world.basic.special.zenithWorld'), code: 'get fixed boi', minVersion: 267, minGameVersion: '1.4.4+', itemId: 4956 },
  { key: 'skyblockWorld', label: t('world.basic.special.skyblockWorld'), code: 'skyblock', minVersion: 302, minGameVersion: '1.4.5+', itemId: 751 },
]);

const totalCatalogSeedCount = SECRET_SEED_CATALOG.reduce((sum, c) => sum + c.items.length, 0);
const editableCatalogSeedCount = SECRET_SEED_CATALOG.reduce(
  (sum, c) => sum + c.items.filter((item) => Boolean(item.saveBinding)).length,
  0
);

const isRainsForAYear = computed(() =>
  Boolean(p.value && p.value.raining && p.value.rainTime >= 2_000_000_000)
);

function toggleRainsForAYear(val: boolean) {
  if (!p.value) return;
  if (val) {
    p.value.raining = true;
    p.value.rainTime = 2147483647;
    if (p.value.maxRain <= 0) p.value.maxRain = 0.6;
  } else {
    p.value.raining = false;
    p.value.rainTime = 0;
  }
  markWorldModified();
}

function getSecretCatalogChecked(binding?: SecretSeedSaveBinding): boolean {
  if (!binding || !p.value) return false;
  if (binding.kind === 'rain') return isRainsForAYear.value;
  return binding.prop ? Boolean(p.value[binding.prop]) : false;
}

function setSecretCatalogChecked(binding: SecretSeedSaveBinding | undefined, val: boolean) {
  if (!binding || !p.value) return;
  if (binding.kind === 'rain') {
    toggleRainsForAYear(val);
    return;
  }
  if (binding.prop) {
    p.value[binding.prop] = val;
    markWorldModified();
  }
}

function toggleSpecialSeed(key: SpecialSeedKey, val: boolean) {
  if (!p.value) return;
  p.value[key] = val;
  if (key === 'zenithWorld' && val) {
    for (const implied of ZENITH_IMPLIED_SEEDS) {
      p.value[implied] = true;
    }
  }
  markWorldModified();
}

const localizedCatalog = computed(() =>
  SECRET_SEED_CATALOG.map((cat) => ({
    id: cat.id,
    title: t(cat.titleKey),
    items: cat.items.map((item) => ({
      ...item,
      label: t(item.labelKey),
      desc: t(item.descKey),
      binding: item.saveBinding ?? null,
    })),
  }))
);

const filteredSecretCatalog = computed(() => {
  const q = secretSeedSearch.value.trim().toLowerCase();
  const onlyEditable = secretSeedFilter.value === 'editable';
  return localizedCatalog.value
    .map((cat) => ({
      ...cat,
      items: cat.items.filter((item) => {
        if (onlyEditable && !item.binding) return false;
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      }),
    }))
    .filter((cat) => cat.items.length > 0);
});

const filterTabs = computed(() => [
  { id: 'editable' as const, label: `${t('world.basic.editableBadge')} (${editableCatalogSeedCount})` },
  { id: 'all' as const, label: `${t('common.status.all')} (${totalCatalogSeedCount})` },
]);

async function copyText(text: string, label: string) {
  if (!text || text === '-') return;
  const ok = await copyClipboardText(text, 'TerraFlora');
  showToast(ok ? t('world.basic.toastCopied', { label, text }) : t('world.basic.toastCopyFailed'));
}
</script>

<template>
  <div v-if="worldData && p" class="flex flex-col gap-3">
    <!-- 1. 特殊世界种子 (9) -->
    <Card class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="4766" :size="14">
            <Sparkles class="w-3.5 h-3.5 text-highlight" />
          </GuideIcon>
          <span>{{ t('world.basic.specialSeedsTitle') }}</span>
          <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
            {{ specialWorldSeeds.length }}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0">
        <div class="p-3 rounded-xl bg-background border border-border/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <div
            v-for="seed in specialWorldSeeds"
            :key="seed.key"
            :title="t('world.basic.seedTooltip', { label: seed.label, code: seed.code, minGameVersion: seed.minGameVersion, minVersion: seed.minVersion })"
            :class="[
              'flex items-center justify-between p-2 rounded-lg border text-xs gap-2 transition-colors',
              p[seed.key]
                ? 'bg-info-soft/80 border-info-border'
                : 'bg-card border-border',
              worldData.version < seed.minVersion ? 'opacity-60' : '',
            ]"
          >
            <button
              type="button"
              class="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
              @click="copyText(seed.code, seed.label)"
            >
              <GuideIcon :item-id="seed.itemId" :size="16" />
              <div class="flex flex-col min-w-0">
                <span
                  class="leading-tight truncate"
                  :class="p[seed.key] ? 'font-bold text-info-foreground' : 'font-semibold text-foreground'"
                >
                  {{ seed.label }}
                </span>
                <span class="text-[10px] font-mono text-muted-foreground truncate">{{ seed.code }}</span>
              </div>
            </button>
            <div class="flex items-center gap-1.5 shrink-0">
              <span v-if="worldData.version < seed.minVersion" class="text-[10px] font-mono text-muted-foreground">
                {{ t('world.basic.requiresVersion', { version: seed.minGameVersion }) }}
              </span>
              <Switch
                :checked="p[seed.key]"
                :disabled="worldData.version < seed.minVersion"
                @update:checked="(val: boolean) => toggleSpecialSeed(seed.key, val)"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 2. 全部 37 个秘密世界种子 -->
    <Card class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="4956" :size="14">
            <Sparkles class="w-3.5 h-3.5 text-highlight" />
          </GuideIcon>
          <span>{{ t('world.basic.secretSeedsTitle') }}</span>
          <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
            {{ totalCatalogSeedCount }}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div class="relative flex-1">
            <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              v-model="secretSeedSearch"
              type="text"
              :placeholder="t('world.basic.allSeedsSearchPlaceholder')"
              class="h-8 pl-8 pr-7 text-xs bg-card border-border text-foreground"
            />
            <button
              v-if="secretSeedSearch"
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-foreground cursor-pointer"
              @click="secretSeedSearch = ''"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>

          <div class="inline-flex items-center bg-card border border-border rounded-lg p-0.5 text-xs self-start sm:self-auto shrink-0">
            <button
              v-for="tab in filterTabs"
              :key="tab.id"
              type="button"
              :class="[
                'px-2.5 py-1 rounded-md transition-colors cursor-pointer',
                secretSeedFilter === tab.id
                  ? 'bg-info-soft text-info-foreground font-bold'
                  : 'text-muted-foreground font-medium hover:text-foreground'
              ]"
              @click="secretSeedFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div
          v-for="cat in filteredSecretCatalog"
          :key="cat.id"
          class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2"
        >
          <div class="text-[11px] font-bold text-muted-foreground">
            {{ cat.title }} ({{ cat.items.length }})
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <div
              v-for="item in cat.items"
              :key="item.id"
              :title="item.desc"
              :class="[
                'flex items-center justify-between gap-2 p-2 rounded-lg border text-xs transition-colors',
                item.binding && getSecretCatalogChecked(item.binding)
                  ? 'bg-info-soft/80 border-info-border'
                  : 'bg-card border-border hover:border-info-border/80',
                item.binding && worldData.version < item.binding.minVersion ? 'opacity-60' : '',
              ]"
            >
              <button
                type="button"
                class="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                @click="copyText(item.code, item.label)"
              >
                <span v-if="item.id === 'dualDungeons'" class="inline-flex items-center -space-x-1.5 shrink-0">
                  <GuideIcon :item-id="1307" :size="14" />
                  <GuideIcon :item-id="1307" :size="14" class="scale-x-[-1]" />
                </span>
                <GuideIcon v-else :item-id="item.itemId" :size="16" />
                <div class="flex flex-col min-w-0">
                  <span
                    class="leading-tight truncate"
                    :class="item.binding && getSecretCatalogChecked(item.binding) ? 'font-bold text-info-foreground' : 'font-semibold text-foreground'"
                  >
                    {{ item.label }}
                  </span>
                  <span class="text-[10px] font-mono text-muted-foreground truncate">{{ item.code }}</span>
                </div>
              </button>

              <div v-if="item.binding" class="flex items-center gap-1.5 shrink-0">
                <span
                  v-if="worldData.version < item.binding.minVersion"
                  class="text-[10px] font-mono text-muted-foreground"
                >
                  {{ t('world.basic.requiresVersion', { version: item.binding.minGameVersion }) }}
                </span>
                <Switch
                  :checked="getSecretCatalogChecked(item.binding)"
                  :disabled="worldData.version < item.binding.minVersion"
                  @update:checked="(val: boolean) => setSecretCatalogChecked(item.binding, val)"
                />
              </div>
              <button
                v-else
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-info-foreground hover:bg-info-soft cursor-pointer shrink-0"
                :title="t('world.basic.copy')"
                @click="copyText(item.code, item.label)"
              >
                <Copy class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
