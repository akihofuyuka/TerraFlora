<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from 'lucide-vue-next';
import { store } from '@/store';
import { formatPrefixStats, isNegativePrefix } from '@/data/prefixes';
import AppModal from '@/components/ui/AppModal.vue';
import { Input } from '@/components/ui/input';

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    open: boolean;
    currentPrefix: number;
    zIndexClass?: string;
  }>(),
  {
    zIndexClass: 'z-[75]',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', prefixId: number): void;
}>();

const prefixSearch = ref('');
const prefixCat = ref<'all' | 'god' | 'weapon' | 'accessory' | 'negative'>('all');

const currentPrefixMeta = computed(() => {
  if (props.currentPrefix <= 0) return null;
  return store.prefixesMap.get(props.currentPrefix) || null;
});

const filteredPrefixes = computed(() => {
  const q = prefixSearch.value.trim().toLowerCase();
  return store.prefixesList.filter((p) => {
    if (prefixCat.value === 'god' && !p.isGod) return false;
    if (prefixCat.value === 'accessory' && p.type !== 'accessory') return false;
    if (
      prefixCat.value === 'weapon' &&
      p.type !== 'weapon' &&
      p.type !== 'universal' &&
      p.type !== 'melee' &&
      p.type !== 'ranged' &&
      p.type !== 'magic'
    ) {
      return false;
    }
    if (prefixCat.value === 'negative' && !isNegativePrefix(p.id)) {
      return false;
    }
    if (!q) return true;
    const stat = formatPrefixStats(p.id).toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      Boolean(p.zh && p.zh.toLowerCase().includes(q)) ||
      p.en.toLowerCase().includes(q) ||
      p.id.toString() === q ||
      stat.includes(q)
    );
  });
});

const prefixCategories = computed(() => [
  { id: 'all' as const, label: t('player.prefix.cat.all') },
  { id: 'god' as const, label: t('player.prefix.cat.god') },
  { id: 'weapon' as const, label: t('player.prefix.cat.weapon') },
  { id: 'accessory' as const, label: t('player.prefix.cat.accessory') },
  { id: 'negative' as const, label: t('player.prefix.cat.negative') },
]);

function pickPrefix(id: number) {
  emit('select', id);
  emit('close');
}
</script>

<template>
  <AppModal
    :open="open"
    :title="t('player.prefix.modalTitle')"
    :subtitle="currentPrefix > 0 ? t('player.prefix.current', { name: currentPrefixMeta?.name || `#${currentPrefix}` }) : undefined"
    max-width-class="max-w-lg"
    panel-class="max-h-[82dvh]"
    body-class="flex-1 min-h-0 flex flex-col overflow-hidden"
    :z-index-class="zIndexClass"
    @close="emit('close')"
  >
    <div class="p-2.5 border-b border-border flex flex-col gap-1.5 bg-background/40 shrink-0">
      <div class="relative">
        <Input
          v-model="prefixSearch"
          type="text"
          :placeholder="t('player.prefix.searchPlaceholder')"
          class="h-8 text-xs pr-7 bg-card border-border text-foreground"
        />
        <button
          v-if="prefixSearch"
          type="button"
          class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
          @click="prefixSearch = ''"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>

      <div class="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
        <button
          v-for="cat in prefixCategories"
          :key="cat.id"
          type="button"
          :class="[
            'text-[11px] px-2.5 py-0.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap',
            prefixCat === cat.id
              ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
              : 'bg-card text-foreground border-border hover:bg-muted'
          ]"
          @click="prefixCat = cat.id"
        >
          {{ cat.label }}
        </button>
      </div>
    </div>

    <div class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-1 sm:grid-cols-2 gap-1.5 flex-1 min-h-0">
      <button
        type="button"
        :class="[
          'p-2 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer col-span-full',
          currentPrefix === 0
            ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
            : 'bg-background text-muted-foreground border-border hover:bg-muted'
        ]"
        @click="pickPrefix(0)"
      >
        <span class="text-xs font-bold">{{ t('player.prefix.noneClear') }}</span>
        <span class="text-[10px] font-mono opacity-80">ID: 0</span>
      </button>

      <button
        v-for="p in filteredPrefixes"
        :key="p.id"
        type="button"
        :class="[
          'p-2 rounded-xl border text-left flex flex-col justify-between gap-1 transition-all cursor-pointer',
          currentPrefix === p.id
            ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
            : 'bg-card text-foreground border-border hover:bg-background'
        ]"
        @click="pickPrefix(p.id)"
      >
        <div class="flex items-center justify-between w-full">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold">{{ p.name }}</span>
            <span v-if="p.isGod" class="text-[9px] px-1 py-0.2 rounded font-bold bg-amber-100 text-amber-800 border border-amber-300">
              {{ t('player.prefix.bisBadge') }}
            </span>
          </div>
          <span class="text-[10px] font-mono opacity-70">#{{ p.id }}</span>
        </div>
        <span
          class="text-[10px] leading-tight truncate max-w-full"
          :class="currentPrefix === p.id ? 'text-info-foreground/85' : 'text-muted-foreground'"
          :title="formatPrefixStats(p.id) || p.en"
        >
          {{ formatPrefixStats(p.id) || p.en }}
        </span>
      </button>

      <div v-if="filteredPrefixes.length === 0" class="col-span-full py-8 text-center text-xs text-muted-foreground">
        {{ t('player.prefix.empty') }}
      </div>
    </div>
  </AppModal>
</template>
