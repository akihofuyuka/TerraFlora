<script setup lang="ts">
import { computed, ref } from 'vue';
import { X } from 'lucide-vue-next';
import { store } from '@/store';
import { PREFIX_STATS } from '@/data/prefixes';
import AppModal from '@/components/ui/AppModal.vue';
import { Input } from '@/components/ui/input';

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
    if (prefixCat.value === 'negative') {
      const stat = PREFIX_STATS[p.id] || '';
      if (!stat.includes('-')) return false;
    }
    if (!q) return true;
    const stat = (PREFIX_STATS[p.id] || '').toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.en.toLowerCase().includes(q) ||
      p.id.toString() === q ||
      stat.includes(q)
    );
  });
});

function pickPrefix(id: number) {
  emit('select', id);
  emit('close');
}
</script>

<template>
  <AppModal
    :open="open"
    title="选择附魔词缀"
    :subtitle="currentPrefix > 0 ? `当前: ${currentPrefixMeta?.name || `#${currentPrefix}`}` : undefined"
    max-width-class="max-w-lg"
    panel-class="max-h-[82dvh]"
    body-class="flex-1 min-h-0 flex flex-col overflow-hidden"
    :z-index-class="zIndexClass"
    @close="emit('close')"
  >
    <div class="p-2.5 border-b border-[#EADFD9] flex flex-col gap-1.5 bg-[#FFF7F2]/40 shrink-0">
      <div class="relative">
        <Input
          v-model="prefixSearch"
          type="text"
          placeholder="搜索词缀名称 / 属性加成 (如 传奇, 险恶, 暴击, 伤害)..."
          class="h-8 text-xs pr-7 bg-white border-[#EADFD9] text-[#4A3F3D]"
        />
        <button
          v-if="prefixSearch"
          type="button"
          class="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer"
          @click="prefixSearch = ''"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>

      <div class="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
        <button
          v-for="cat in [
            { id: 'all' as const, label: '全部' },
            { id: 'god' as const, label: '毕业神级' },
            { id: 'weapon' as const, label: '武器类' },
            { id: 'accessory' as const, label: '饰品类' },
            { id: 'negative' as const, label: '减益/负面' }
          ]"
          :key="cat.id"
          type="button"
          :class="[
            'text-[11px] px-2.5 py-0.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap',
            prefixCat === cat.id
              ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] shadow-2xs'
              : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]'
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
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] shadow-2xs'
            : 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9] hover:bg-[#EFE7E2]'
        ]"
        @click="pickPrefix(0)"
      >
        <span class="text-xs font-bold">无词缀 (清除附魔效果)</span>
        <span class="text-[10px] font-mono opacity-80">ID: 0</span>
      </button>

      <button
        v-for="p in filteredPrefixes"
        :key="p.id"
        type="button"
        :class="[
          'p-2 rounded-xl border text-left flex flex-col justify-between gap-1 transition-all cursor-pointer',
          currentPrefix === p.id
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] shadow-2xs'
            : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#FFF7F2]'
        ]"
        @click="pickPrefix(p.id)"
      >
        <div class="flex items-center justify-between w-full">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold">{{ p.name }}</span>
            <span v-if="p.isGod" class="text-[9px] px-1 py-0.2 rounded font-bold bg-amber-100 text-amber-800 border border-amber-300">
              毕业
            </span>
          </div>
          <span class="text-[10px] font-mono opacity-70">#{{ p.id }}</span>
        </div>
        <span
          class="text-[10px] leading-tight truncate max-w-full"
          :class="currentPrefix === p.id ? 'text-[#2F658D]/85' : 'text-[#8E807C]'"
          :title="PREFIX_STATS[p.id] || p.en"
        >
          {{ PREFIX_STATS[p.id] || p.en }}
        </span>
      </button>

      <div v-if="filteredPrefixes.length === 0" class="col-span-full py-8 text-center text-xs text-[#8E807C]">
        未检索到匹配的词缀
      </div>
    </div>
  </AppModal>
</template>
