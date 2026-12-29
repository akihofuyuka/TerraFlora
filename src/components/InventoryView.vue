<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { store, isDragHoverNav, maxStackAllInventory, maxStackCurrentBank } from '@/store';
import ItemSlot from './ItemSlot.vue';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getItemSpriteStyle } from '@/utils/sprite';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

const { t } = useI18n();

const subTabs = computed(() => [
  { id: 'main' as const, label: t('player.inventory.tabMain'), itemId: 48 },   // 宝箱
  { id: 'piggy' as const, label: t('player.inventory.tabPiggy'), itemId: 87 },  // 猪猪存钱罐
  { id: 'safe' as const, label: t('player.inventory.tabSafe'), itemId: 346 },   // 保险箱
  { id: 'forge' as const, label: t('player.inventory.tabForge'), itemId: 3813 }, // 护卫熔炉
  { id: 'void' as const, label: t('player.inventory.tabVoid'), itemId: 4076 },  // 虚空保险库
]);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['main', 'piggy', 'safe', 'forge', 'void'] as const,
  current: () => store.inventorySubTab,
  deps: [() => subTabs.value],
  mode: 'underline',
});

const coinLabels = computed(() => [
  t('player.inventory.coinCopper'),
  t('player.inventory.coinSilver'),
  t('player.inventory.coinGold'),
  t('player.inventory.coinPlatinum'),
]);

const activeBankTab = computed(() => subTabs.value.find((s) => s.id === store.inventorySubTab));

// 随身背包细分
const hotbarSlots = computed(() => (store.player ? store.player.inventory.slice(0, 10) : []));
const mainSlots = computed(() => (store.player ? store.player.inventory.slice(10, 50) : []));
const coinSlots = computed(() => (store.player ? store.player.inventory.slice(50, 54) : []));
const ammoSlots = computed(() => (store.player ? store.player.inventory.slice(54, 58) : []));
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 仓库子分类切换（轻量化文字底线）与满堆叠操作 -->
    <div ref="subTabBarRef" class="relative flex items-center justify-between gap-2 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar">
      <SlidingIndicator :state="subTabIndicator" class="bg-primary" />
      <div class="flex items-center gap-1 shrink-0">
        <button
          v-for="st in subTabs"
          :key="st.id"
          :data-tab-active="subTabAttr(st.id)"
          data-drag-nav="inventory-sub"
          :data-drag-tab="st.id"
          :class="[
            'relative flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
            isDragHoverNav('inventory-sub', st.id)
              ? 'border-primary text-info-foreground bg-info-soft font-semibold ring-2 ring-inset ring-primary/65'
              : store.inventorySubTab === st.id
                ? ['text-info-foreground bg-card/80 font-semibold', subTabIndicator.fallback('border-primary', 'border-transparent')]
                : 'border-transparent text-muted-foreground font-semibold hover:text-foreground hover:bg-muted/40'
          ]"
          @click="store.inventorySubTab = st.id"
        >
          <span
            class="inline-block shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
            :style="getItemSpriteStyle(st.itemId, 16)"
          ></span>
          <span>{{ st.label }}</span>
        </button>
      </div>

      <Button
        variant="outline"
        size="xs"
        class="h-7 mb-1 text-xs gap-1.5 font-medium border-border bg-card text-foreground hover:bg-secondary/45 shrink-0 whitespace-nowrap"
        @click="store.inventorySubTab === 'main' ? maxStackAllInventory() : maxStackCurrentBank()"
      >
        <span :style="getItemSpriteStyle(74, 14)"></span>
        <span>{{ t('player.inventory.maxStackAll') }}</span>
      </Button>
    </div>

    <!-- 随身背包展示 (快捷栏 + 主背包 + 钱币与弹药) -->
    <div v-if="store.inventorySubTab === 'main'" :class="['flex flex-col gap-3', subTabAnimClass]">
      <!-- 快捷栏 (1-10 格) -->
      <Card class="bg-card border-border shadow-sm">
        <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between gap-2">
          <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5 min-w-0">
            <span class="shrink-0" :style="getItemSpriteStyle(3507, 14)"></span>
            <span class="truncate">{{ t('player.inventory.hotbar') }}</span>
          </CardTitle>
          <div v-if="store.player" class="flex items-center gap-2 text-xs shrink-0">
            <span class="text-muted-foreground font-medium whitespace-nowrap">{{ t('player.inventory.lockHotbar') }}</span>
            <Switch
              :checked="store.player.hbLocked"
              @update:checked="(val: boolean) => { if (store.player) { store.player.hbLocked = val; store.isModified = true; } }"
            />
          </div>
        </CardHeader>
        <CardContent class="p-3 pt-0">
          <div class="grid grid-cols-5 md:grid-cols-10 gap-1.5" data-slot="radix-petal-frame">
            <ItemSlot
              v-for="(item, idx) in hotbarSlots"
              :key="'hotbar-' + idx"
              :item="item"
              slot-type="inventory"
              :index="idx"
              :label="`${idx + 1}`"
            />
          </div>
        </CardContent>
      </Card>

      <!-- 主背包 (11-50 格) -->
      <Card class="bg-card border-border shadow-sm">
        <CardHeader class="p-3 pb-2">
          <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
            <span :style="getItemSpriteStyle(48, 14)"></span>
            <span>{{ t('player.inventory.mainBag') }}</span>
          </CardTitle>
        </CardHeader>
        <CardContent class="p-3 pt-0">
          <div class="grid grid-cols-5 md:grid-cols-10 gap-1.5" data-slot="radix-petal-frame">
            <ItemSlot
              v-for="(item, idx) in mainSlots"
              :key="'main-' + idx"
              :item="item"
              slot-type="inventory"
              :index="10 + idx"
            />
          </div>
        </CardContent>
      </Card>

      <!-- 钱币与弹药栏 -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <!-- 钱币 -->
        <Card class="bg-card border-border shadow-sm">
          <CardHeader class="p-3 pb-2">
            <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(74, 14)"></span>
              <span>{{ t('player.inventory.coins') }}</span>
            </CardTitle>
          </CardHeader>
          <CardContent class="p-3 pt-0">
            <div class="grid grid-cols-4 gap-1.5">
              <ItemSlot
                v-for="(item, idx) in coinSlots"
                :key="'coin-' + idx"
                :item="item"
                slot-type="inventory"
                :index="50 + idx"
                :label="coinLabels[idx]"
              />
            </div>
          </CardContent>
        </Card>

        <!-- 弹药 -->
        <Card class="bg-card border-border shadow-sm">
          <CardHeader class="p-3 pb-2">
            <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(97, 14)"></span>
              <span>{{ t('player.inventory.ammo') }}</span>
            </CardTitle>
          </CardHeader>
          <CardContent class="p-3 pt-0">
            <div class="grid grid-cols-4 gap-1.5">
              <ItemSlot
                v-for="(item, idx) in ammoSlots"
                :key="'ammo-' + idx"
                :item="item"
                slot-type="inventory"
                :index="54 + idx"
                :label="t('player.inventory.ammoSlot', { n: idx + 1 })"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <!-- 四大个人仓库 (40 格) -->
    <div v-else :key="store.inventorySubTab" :class="['flex flex-col gap-3', subTabAnimClass]">
      <Card class="bg-card border-border shadow-sm">
        <CardHeader class="p-3 pb-2">
          <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
            <span
              :style="getItemSpriteStyle(activeBankTab?.itemId || 87, 16)"
            ></span>
            <span>{{ t('player.inventory.bankTitle', { name: activeBankTab?.label ?? '', count: 40 }) }}</span>
          </CardTitle>
        </CardHeader>
        <CardContent class="p-3 pt-0">
          <div class="grid grid-cols-5 md:grid-cols-10 gap-1.5" data-slot="radix-petal-frame">
            <ItemSlot
              v-for="(item, idx) in (
                store.inventorySubTab === 'piggy' ? store.player?.bank :
                store.inventorySubTab === 'safe' ? store.player?.bank2 :
                store.inventorySubTab === 'forge' ? store.player?.bank3 :
                store.player?.bank4
              ) || []"
              :key="store.inventorySubTab + '-' + idx"
              :item="item"
              :slot-type="
                store.inventorySubTab === 'piggy' ? 'bank' :
                store.inventorySubTab === 'safe' ? 'bank2' :
                store.inventorySubTab === 'forge' ? 'bank3' : 'bank4'
              "
              :index="idx"
              :label="`${idx + 1}`"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
