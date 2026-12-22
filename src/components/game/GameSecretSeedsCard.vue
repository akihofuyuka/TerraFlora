<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Search, X } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { showToast, store, touchGameConfig } from '@/store';
import { getItemSpriteStyle } from '@/utils/sprite';
import { SECRET_SEED_CATALOG } from '@/data/worldSeeds';
import { getSecretSeeds, hasSecretSeed, setSecretSeeds, toggleSecretSeed } from '@/core/gameConfig';

const { t } = useI18n();
const seedSearch = ref('');
const customSeedInput = ref('');

const config = computed(() => store.gameConfig);

const allCatalogSeedCodes = SECRET_SEED_CATALOG.flatMap((cat) => cat.items.map((item) => item.code));
const knownSeedCodeSet = new Set(allCatalogSeedCodes.map((c) => c.toLowerCase()));

const unlockedSeeds = computed(() => {
  void store.gameConfigVersion;
  return config.value ? getSecretSeeds(config.value) : [];
});

const unlockedCatalogCount = computed(() => {
  void store.gameConfigVersion;
  if (!config.value) return 0;
  return allCatalogSeedCodes.filter((code) => hasSecretSeed(config.value!, code)).length;
});

const extraCustomSeeds = computed(() =>
  unlockedSeeds.value.filter((s) => !knownSeedCodeSet.has(s.toLowerCase()))
);

const filteredSeedCategories = computed(() => {
  const q = seedSearch.value.trim().toLowerCase();
  if (!q) return SECRET_SEED_CATALOG;
  return SECRET_SEED_CATALOG.map((cat) => ({
    ...cat,
    items: cat.items.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        t(item.labelKey).toLowerCase().includes(q) ||
        t(item.descKey).toLowerCase().includes(q)
    ),
  })).filter((cat) => cat.items.length > 0);
});

function isSeedUnlocked(code: string): boolean {
  void store.gameConfigVersion;
  return config.value ? hasSecretSeed(config.value, code) : false;
}

function onToggleSeed(code: string) {
  if (!config.value) return;
  toggleSecretSeed(config.value, code);
  touchGameConfig();
}

function unlockAllCatalogSeeds() {
  if (!config.value) return;
  setSecretSeeds(config.value, [...unlockedSeeds.value, ...allCatalogSeedCodes]);
  touchGameConfig();
  showToast(t('common.gameConfig.unlockedAllSeedsToast', { count: allCatalogSeedCodes.length }));
}

function clearAllSeeds() {
  if (!config.value) return;
  setSecretSeeds(config.value, []);
  touchGameConfig();
}

function addCustomSeed() {
  if (!config.value) return;
  const code = customSeedInput.value.trim();
  if (!code) return;
  toggleSecretSeed(config.value, code, true);
  customSeedInput.value = '';
  touchGameConfig();
}
</script>

<template>
  <Card v-if="config" class="bg-card border-border shadow-sm">
    <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between gap-2">
      <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5 min-w-0">
        <span :style="getItemSpriteStyle(224, 14)"></span>
        <span>{{ t('common.gameConfig.secretSeedsTitle') }}</span>
        <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
          {{ unlockedCatalogCount }} / {{ allCatalogSeedCodes.length }}
        </span>
      </CardTitle>

      <div class="flex items-center gap-1 shrink-0">
        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-info-border bg-info-soft text-info-foreground hover:bg-info-hover"
          @click="unlockAllCatalogSeeds"
        >
          {{ t('common.gameConfig.unlockAllSeeds') }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-border bg-card text-foreground-soft hover:bg-muted"
          :disabled="unlockedSeeds.length === 0"
          @click="clearAllSeeds"
        >
          {{ t('common.gameConfig.clearAllSeeds') }}
        </Button>
      </div>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
      <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
        <div class="flex flex-col sm:flex-row gap-2">
          <div class="relative flex-1">
            <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              v-model="seedSearch"
              type="text"
              :placeholder="t('common.gameConfig.searchSeedsPlaceholder')"
              class="h-8 pl-8 pr-3 text-xs bg-card border-border text-foreground"
            />
          </div>
          <div class="flex gap-1.5">
            <Input
              v-model="customSeedInput"
              type="text"
              :placeholder="t('common.gameConfig.customSeedPlaceholder')"
              class="h-8 px-2.5 text-xs bg-card border-border text-foreground flex-1 sm:w-44"
              @keyup.enter="addCustomSeed"
            />
            <Button
              variant="outline"
              size="sm"
              class="h-8 text-xs border-border bg-card text-foreground hover:bg-muted"
              @click="addCustomSeed"
            >
              {{ t('common.gameConfig.addSeed') }}
            </Button>
          </div>
        </div>

        <div v-if="extraCustomSeeds.length > 0" class="flex items-center gap-1.5 flex-wrap">
          <span
            v-for="seed in extraCustomSeeds"
            :key="seed"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs bg-card border border-border text-foreground"
          >
            <code class="font-mono text-[11px]">{{ seed }}</code>
            <button
              type="button"
              class="text-muted-foreground hover:text-[#D96B7B] cursor-pointer"
              @click="onToggleSeed(seed)"
            >
              <X class="w-3 h-3" />
            </button>
          </span>
        </div>

        <div class="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
          <div v-for="cat in filteredSeedCategories" :key="cat.id" class="flex flex-col gap-1.5">
            <div class="text-[11px] font-bold text-muted-foreground">
              {{ t(cat.titleKey) }}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              <button
                v-for="item in cat.items"
                :key="item.id"
                type="button"
                :class="[
                  'flex items-center gap-2 p-2 rounded-lg border text-left transition-all cursor-pointer',
                  isSeedUnlocked(item.code)
                    ? 'bg-info-soft border-info-border shadow-2xs'
                    : 'bg-card border-border hover:bg-muted/40'
                ]"
                @click="onToggleSeed(item.code)"
              >
                <span class="shrink-0" :style="getItemSpriteStyle(item.itemId, 18)"></span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-1">
                    <span
                      class="text-xs truncate"
                      :class="isSeedUnlocked(item.code) ? 'font-bold text-info-foreground' : 'font-semibold text-foreground'"
                    >
                      {{ t(item.labelKey) }}
                    </span>
                    <Check v-if="isSeedUnlocked(item.code)" class="w-3.5 h-3.5 text-info-foreground shrink-0" />
                  </div>
                  <code class="block text-[10px] font-mono text-muted-foreground truncate">
                    {{ item.code }}
                  </code>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
