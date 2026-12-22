<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  store,
  updateSelectedSlot,
  clearSelectedSlot,
  maxStackSelectedSlot,
  applySmartGodPrefix,
  applyGodPrefixToSelected,
  deselectSlot,
  replaceSelectedWithItem,
  addItemToFirstEmpty,
} from '@/store';
import { Star, X } from 'lucide-vue-next';
import { GOD_PREFIX_SHORTCUTS, formatGodPrefixShortcut } from '@/data/prefixes';
import { getItemSpriteStyle } from '@/utils/sprite';
import { getItemCategoryLabel, getItemRarityColor } from '@/utils/itemUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ItemSearchList from '@/components/ItemSearchList.vue';
import PrefixPickerModal from '@/components/PrefixPickerModal.vue';

const props = defineProps<{
  isDrawer?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();

const slot = computed(() => store.selectedSlot);
const item = computed(() => slot.value?.item);

const itemMeta = computed(() => {
  if (!item.value || item.value.id <= 0) return null;
  return store.itemsMap.get(item.value.id) || null;
});

const prefixMeta = computed(() => {
  if (!item.value || item.value.prefix <= 0) return null;
  return store.prefixesMap.get(item.value.prefix) || null;
});

function toggleFav() {
  if (!item.value) return;
  updateSelectedSlot({ favorited: !item.value.favorited });
}

function changeStack(delta: number) {
  if (!item.value) return;
  const next = Math.max(1, Math.min(9999, (item.value.stack || 1) + delta));
  updateSelectedSlot({ stack: next });
}

const prefixModalOpen = ref(false);
const itemSearchRef = ref<InstanceType<typeof ItemSearchList> | null>(null);

function selectPrefix(id: number) {
  updateSelectedSlot({ prefix: id });
}

let drawerOpenedAt = Date.now();

watch(
  () => store.selectedSlot,
  () => {
    drawerOpenedAt = Date.now();
    nextTick(() => itemSearchRef.value?.syncHeight());
  }
);

function handlePickItem(itemId: number) {
  if (props.isDrawer && Date.now() - drawerOpenedAt < 250) {
    return;
  }
  if (store.selectedSlot) {
    replaceSelectedWithItem(itemId);
  } else {
    addItemToFirstEmpty(itemId);
  }
  if (props.isDrawer) {
    emit('close');
  }
}

onMounted(() => {
  drawerOpenedAt = Date.now();
});
</script>

<template>
  <div :class="['flex flex-col h-full min-h-0', isDrawer ? 'gap-2' : 'gap-3']">
    <!-- 顶部选中状态与属性编辑卡片 -->
    <div
      v-if="slot && item"
      :class="[
        'rounded-xl border border-border bg-card shadow-xs flex flex-col',
        isDrawer ? 'p-2.5 gap-2' : 'p-3.5 gap-3'
      ]"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3 min-w-0">
          <div
            v-if="item.id > 0"
            class="flex items-center justify-center w-12 h-12 rounded-lg bg-muted border border-border shrink-0"
          >
            <div
              :style="{
                ...getItemSpriteStyle(item.id, 40),
              }"
            ></div>
          </div>
          <div
            v-else
            class="w-12 h-12 rounded-lg bg-muted border border-dashed border-border flex items-center justify-center text-xs text-muted-foreground shrink-0 font-medium"
          >
            {{ t('player.slot.empty') }}
          </div>

          <div class="flex flex-col min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                class="font-bold text-base leading-tight truncate"
                :style="{ color: itemMeta ? getItemRarityColor(itemMeta.rarity) : 'rgb(var(--tf-ink))' }"
              >
                <span v-if="prefixMeta" class="text-primary font-bold">{{ prefixMeta.name }} </span>
                {{ itemMeta ? itemMeta.name : (item.id > 0 ? t('player.slotEditor.unknownItem', { id: item.id }) : t('player.slotEditor.emptySlot')) }}
              </span>
              <Badge v-if="itemMeta" variant="secondary" class="text-xs px-1.5 py-0 h-4 bg-secondary/50 text-foreground border-border">
                {{ getItemCategoryLabel(itemMeta.cat) }}
              </Badge>
            </div>
            <span v-if="itemMeta" class="text-xs text-muted-foreground truncate mt-0.5">
              ID: #{{ item.id }}
            </span>
          </div>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <Button
            v-if="item.id > 0 && (slot.slotType === 'inventory' || slot.slotType === 'bank4')"
            variant="ghost"
            size="xs"
            class="h-7 w-7 p-0"
            :class="item.favorited ? 'text-amber-500 bg-amber-50 hover:bg-amber-100' : 'text-muted-foreground hover:text-amber-500 hover:bg-muted'"
            :title="item.favorited ? t('player.slotEditor.unfavorite') : t('player.slotEditor.favorite')"
            @click="toggleFav"
          >
            <Star class="w-3.5 h-3.5" :class="item.favorited ? 'fill-current' : ''" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            class="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            @click="deselectSlot(); emit('close');"
            :title="t('player.common.close')"
          >
            <X class="w-4 h-4" />
          </Button>
        </div>
      </div>

      <!-- 快捷操作区 (一键最强词缀、一键满堆叠、清空格子) -->
      <div class="grid grid-cols-3 gap-1.5 pt-1 border-t border-border">
        <!-- 一键最强词缀 -->
        <Button
          v-if="item.id > 0"
          variant="outline"
          size="xs"
          class="min-h-7 h-auto py-1 text-xs font-semibold gap-1 border-border text-foreground hover:bg-secondary/60 px-1.5 leading-tight min-w-0"
          @click="applySmartGodPrefix"
          :title="t('player.slotEditor.bestPrefixTitle')"
        >
          <span class="shrink-0" :style="getItemSpriteStyle(989, 14)"></span>
          <span class="truncate">{{ t('player.slotEditor.bestPrefix') }}</span>
        </Button>

        <!-- 一键满堆叠 -->
        <Button
          v-if="item.id > 0"
          variant="outline"
          size="xs"
          class="min-h-7 h-auto py-1 text-xs font-semibold gap-1 border-border text-foreground hover:bg-secondary/60 px-1.5 leading-tight min-w-0"
          @click="maxStackSelectedSlot"
          :title="t('player.slotEditor.maxStackTitle')"
        >
          <span class="shrink-0" :style="getItemSpriteStyle(74, 14)"></span>
          <span class="truncate">{{ t('player.slotEditor.maxStack') }}</span>
        </Button>

        <!-- 清空格子 -->
        <Button
          variant="outline"
          size="xs"
          class="min-h-7 h-auto py-1 text-xs font-semibold gap-1 btn-danger-soft px-1.5 leading-tight min-w-0"
          @click="clearSelectedSlot"
          :title="t('player.slotEditor.clearSlotTitle')"
        >
          <span class="shrink-0" :style="getItemSpriteStyle(344, 14)"></span>
          <span class="truncate">{{ t('player.slotEditor.clearSlot') }}</span>
        </Button>
      </div>

      <!-- 属性细调区 (仅在有物品时展示) -->
      <div v-if="item.id > 0" class="flex flex-col gap-2 pt-1.5 border-t border-border">
        <!-- 堆叠数量 & 附魔词缀 并排 -->
        <div class="grid grid-cols-2 gap-2 items-end text-xs">
          <div class="flex flex-col gap-1">
            <span class="text-[11px] font-semibold text-muted-foreground">{{ t('player.slotEditor.stack') }}</span>
            <div class="flex items-center gap-1">
              <Button variant="outline" size="xs" class="w-7 h-7 p-0 border-border text-foreground shrink-0" @click="changeStack(-1)">-</Button>
              <input
                type="number"
                :value="item.stack"
                class="flex-1 min-w-0 h-7 text-center font-bold text-xs rounded-lg border border-border bg-background text-foreground outline-none"
                @input="updateSelectedSlot({ stack: Math.max(1, parseInt(($event.target as HTMLInputElement).value) || 1) })"
              />
              <Button variant="outline" size="xs" class="w-7 h-7 p-0 border-border text-foreground shrink-0" @click="changeStack(1)">+</Button>
            </div>
          </div>

          <div class="flex flex-col gap-1 min-w-0">
            <span class="text-[11px] font-semibold text-muted-foreground">{{ t('player.slotEditor.modifier') }}</span>
            <button
              class="flex items-center justify-between h-7 px-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer text-xs font-semibold text-foreground w-full shadow-2xs truncate"
              @click="prefixModalOpen = true"
            >
              <span class="truncate">
                {{ item.prefix > 0 ? (prefixMeta?.name || t('player.prefix.unknown', { id: item.prefix })) : t('player.prefix.none') }}
              </span>
              <span class="text-[10px] font-mono text-muted-foreground ml-1 shrink-0">
                {{ item.prefix > 0 ? `#${item.prefix}` : t('player.slotEditor.pick') }}
              </span>
            </button>
          </div>
        </div>

        <!-- 常用毕业词缀速点 -->
        <div class="flex flex-col gap-1 text-xs">
          <span class="text-[11px] font-semibold text-muted-foreground">{{ t('player.prefix.quickTitle') }}</span>
          <div :class="['flex gap-1', isDrawer ? 'items-center overflow-x-auto no-scrollbar' : 'flex-wrap']">
            <button
              v-for="gp in GOD_PREFIX_SHORTCUTS"
              :key="gp.id"
              :class="[
                'text-[10px] px-1.5 py-0.5 rounded-md font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0',
                item.prefix === gp.id
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                  : 'bg-background text-foreground border-border hover:bg-secondary/60'
              ]"
              @click="applyGodPrefixToSelected(gp.id)"
            >
              {{ formatGodPrefixShortcut(gp, store.prefixesMap.get(gp.id)) }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 未选中格子时的轻提示 -->
    <div
      v-else
      class="rounded-xl border border-dashed border-border bg-card/70 p-3 text-center text-xs text-muted-foreground"
    >
      {{ t('player.slotEditor.noSlotSelected') }}
    </div>

    <!-- 物品搜索大厅 -->
    <!-- 桌面端：列表区最多显示 10 行（10 × 48px = 480px），窗口过矮时按 min-h 收缩；
         抽屉端：跟随抽屉高度自适应 -->
    <ItemSearchList
      ref="itemSearchRef"
      :compact="isDrawer"
      class="flex-1 min-h-0"
      :list-class="isDrawer ? 'flex-1' : 'flex-1 min-h-[140px] max-h-[480px]'"
      @pick="handlePickItem"
    />

    <!-- 附魔词缀选择弹窗 -->
    <PrefixPickerModal
      :open="Boolean(prefixModalOpen && item)"
      :current-prefix="item?.prefix ?? 0"
      @close="prefixModalOpen = false"
      @select="selectPrefix"
    />
  </div>
</template>
