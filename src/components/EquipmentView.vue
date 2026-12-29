<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  store,
  getLoadoutArmor,
  getLoadoutDye,
  setActiveLoadout,
  setEquipmentSubTab,
  isDragHoverNav,
  isSlotHidden,
  toggleSlotVisibility,
  isMiscHidden,
  toggleMiscVisibility,
  showToast,
} from '@/store';
import ItemSlot from './ItemSlot.vue';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { getItemSpriteStyle } from '@/utils/sprite';
import CharacterAvatar from '@/components/CharacterAvatar.vue';
import { Eye, EyeOff } from 'lucide-vue-next';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

const { t } = useI18n();

type EquipmentTabKey = 0 | 1 | 2 | 'misc';

// 顶部选项：配置 1~3 与 特殊装备
const equipmentTabs = computed<{ id: EquipmentTabKey; label: string; itemId: number }[]>(() => [
  { id: 0, label: t('player.equipment.loadoutN', { n: 1 }), itemId: 2764 }, // 耀斑胸甲
  { id: 1, label: t('player.equipment.loadoutN', { n: 2 }), itemId: 2758 }, // 星旋胸甲
  { id: 2, label: t('player.equipment.loadoutN', { n: 3 }), itemId: 2761 }, // 星云胸甲
  { id: 'misc', label: t('player.equipment.miscGear'), itemId: 84 },        // 抓钩
]);

// 当前正在查看的标签（由 store 管理，支持拖拽悬停跨配置切换）
const currentTab = computed(() => store.equipmentSubTab);

const {
  barRef: equipTabBarRef,
  indicator: equipTabIndicator,
  animClass: equipTabAnimClass,
  tabAttr: equipTabAttr,
} = useSlidingTabs({
  order: [0, 1, 2, 'misc'] as EquipmentTabKey[],
  current: () => currentTab.value,
  deps: [() => equipmentTabs.value],
  mode: 'underline',
});

const armorLabels = computed(() => [
  t('player.equipment.armorHelmet'),
  t('player.equipment.armorChest'),
  t('player.equipment.armorLegs'),
  t('player.equipment.armorAcc1'),
  t('player.equipment.armorAcc2'),
  t('player.equipment.armorAcc3'),
  t('player.equipment.armorAcc4'),
  t('player.equipment.armorAcc5'),
  t('player.equipment.armorExpert'),
  t('player.equipment.armorMaster'),
]);

const miscLabels = computed(() => [
  t('player.equipment.miscPet'),
  t('player.equipment.miscLightPet'),
  t('player.equipment.miscMinecart'),
  t('player.equipment.miscMount'),
  t('player.equipment.miscHook'),
]);

// 当前配置 1~3 的有效索引 (0, 1, 2)
const activeLoadoutNum = computed(() => {
  return typeof currentTab.value === 'number' ? currentTab.value : (store.loadoutTab ?? 0);
});

// 槽位数据绑定
const currentArmorArray = computed(() => getLoadoutArmor(activeLoadoutNum.value));
const currentDyeArray = computed(() => getLoadoutDye(activeLoadoutNum.value));

const armorSlots = computed(() => currentArmorArray.value.slice(0, 10));
const vanitySlots = computed(() => currentArmorArray.value.slice(10, 20));
const dyeSlots = computed(() => currentDyeArray.value.slice(0, 10));

const miscSlots = computed(() => (store.player ? store.player.miscEquips : []));
const miscDyeSlots = computed(() => (store.player ? store.player.miscDyes : []));

// 顶部 Tab 点击事件处理（支持二次点击设为生效）
function handleTabClick(tabKey: EquipmentTabKey) {
  if (tabKey === 'misc') {
    setEquipmentSubTab('misc');
    return;
  }

  const gameActiveIdx = store.player?.currentLoadoutIndex ?? 0;

  if (currentTab.value === tabKey) {
    // 再次点击已选中的配置：设为游戏当前生效配置
    if (gameActiveIdx !== tabKey) {
      setActiveLoadout(tabKey);
    } else {
      showToast(t('player.equipment.toastAlreadyActive', { n: tabKey + 1 }));
    }
  } else {
    // 首次点击未选中的配置：仅切换查看与编辑
    setEquipmentSubTab(tabKey);
    if (gameActiveIdx !== tabKey) {
      showToast(t('player.equipment.toastViewingLoadout', { n: tabKey + 1 }), 2200);
    }
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 顶部横向切换栏（轻量化文字底线）：配置 1、配置 2、配置 3、特殊装备 -->
    <div ref="equipTabBarRef" class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar">
      <SlidingIndicator :state="equipTabIndicator" class="bg-primary" />
      <button
        v-for="tab in equipmentTabs"
        :key="tab.id"
        :data-tab-active="equipTabAttr(tab.id)"
        data-drag-nav="equipment-sub"
        :data-drag-tab="String(tab.id)"
        :class="[
          'relative flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
          isDragHoverNav('equipment-sub', String(tab.id))
            ? 'border-primary text-info-foreground bg-info-soft font-semibold ring-2 ring-inset ring-primary/65'
            : currentTab === tab.id
              ? ['text-info-foreground bg-card/80 font-semibold', equipTabIndicator.fallback('border-primary', 'border-transparent')]
              : 'border-transparent text-muted-foreground font-semibold hover:text-foreground hover:bg-muted/40'
        ]"
        @click="handleTabClick(tab.id)"
      >
        <span
          class="inline-block shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
          :style="getItemSpriteStyle(tab.itemId, 16)"
        ></span>
        <span>{{ tab.label }}</span>

        <!-- 徽章与微提示 -->
        <template v-if="typeof tab.id === 'number'">
          <!-- 生效中标识 -->
          <span
            v-if="(store.player?.currentLoadoutIndex ?? 0) === tab.id"
            class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0 rounded-md font-semibold bg-info-soft text-info-foreground border border-info-border"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-primary"></span>
            <span>{{ t('player.equipment.activeBadge') }}</span>
          </span>
          <!-- 首次点击选中后的二次点击提示 -->
          <span
            v-else-if="currentTab === tab.id"
            class="text-[10px] px-1.5 py-0 rounded-md font-semibold bg-secondary/70 text-foreground border border-highlight/60"
          >
            {{ t('player.equipment.tapToActivate') }}
          </span>
        </template>
      </button>
    </div>

    <!-- 装备主大卡片 (包含角色立绘内嵌预览与槽位列表) -->
    <Card :key="String(currentTab)" :class="['bg-card border-border shadow-sm overflow-hidden', equipTabAnimClass]">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span
              class="inline-block shrink-0"
              :style="getItemSpriteStyle(
                  currentTab === 'misc'
                    ? 84
                    : (equipmentTabs.find(tab => tab.id === currentTab)?.itemId || 559),
                  16
                )"
            ></span>
            <span>
              {{ currentTab === 'misc' ? t('player.equipment.miscGear') : t('player.equipment.loadoutTitle', { n: activeLoadoutNum + 1 }) }}
            </span>
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0">
        <!-- 响应式双栏排布：移动端上下结构，桌面端 (lg: 及以上) 左右双栏 -->
        <div class="flex flex-col lg:flex-row items-stretch lg:items-start gap-3.5">
          <!-- 左侧：内嵌精简版角色全身预览面板 -->
          <CharacterAvatar :embedded="true" />

          <!-- 右侧：槽位列表内容区 -->
          <div class="flex-1 min-w-0">
            <!-- 1. 常规装备与饰品槽位列表 (配置 1~3) -->
            <div v-if="currentTab !== 'misc'" class="flex flex-col">
              <!-- 表头 -->
              <div class="grid grid-cols-[minmax(76px,1.25fr)_minmax(44px,1fr)_minmax(44px,1fr)_minmax(34px,auto)_minmax(44px,1fr)] sm:grid-cols-[100px_54px_54px_38px_54px] gap-1.5 sm:gap-2 pb-1.5 border-b border-border text-[11px] font-semibold text-muted-foreground items-center">
                <div class="truncate whitespace-nowrap">{{ t('player.equipment.colSlot') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colEquip') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colVanity') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colShow') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colDye') }}</div>
              </div>

              <!-- 10 个主装备/饰品槽位行 -->
              <div class="flex flex-col gap-1.5 pt-2" data-slot="radix-petal-frame">
                <div
                  v-for="(label, i) in armorLabels"
                  :key="'equip-row-' + activeLoadoutNum + '-' + i"
                  class="grid grid-cols-[minmax(76px,1.25fr)_minmax(44px,1fr)_minmax(44px,1fr)_minmax(34px,auto)_minmax(44px,1fr)] sm:grid-cols-[100px_54px_54px_38px_54px] gap-1.5 sm:gap-2 items-center"
                >
                  <span class="text-xs font-medium text-foreground truncate" :title="label">
                    {{ label }}
                  </span>

                  <div class="flex justify-center">
                    <ItemSlot
                      v-if="armorSlots[i]"
                      :item="armorSlots[i]"
                      slot-type="armor"
                      :index="i"
                      :loadout-idx="activeLoadoutNum"
                    />
                  </div>

                  <div class="flex justify-center">
                    <ItemSlot
                      v-if="vanitySlots[i]"
                      :item="vanitySlots[i]"
                      slot-type="armorVanity"
                      :index="i"
                      :loadout-idx="activeLoadoutNum"
                    />
                  </div>

                  <!-- 可见性隐藏开关 (针对饰品 3..9 及护甲时装) -->
                  <div class="flex justify-center">
                    <button
                      v-if="i >= 3"
                      type="button"
                      :class="[
                        'w-6 h-6 flex items-center justify-center rounded transition-colors cursor-pointer',
                        isSlotHidden(activeLoadoutNum, i)
                          ? 'text-muted-foreground/40 hover:text-muted-foreground bg-transparent'
                          : 'text-primary hover:bg-primary/10'
                      ]"
                      @click="toggleSlotVisibility(activeLoadoutNum, i)"
                    >
                      <EyeOff v-if="isSlotHidden(activeLoadoutNum, i)" class="w-3.5 h-3.5" />
                      <Eye v-else class="w-3.5 h-3.5" />
                    </button>
                    <span v-else class="w-6 h-6"></span>
                  </div>

                  <div class="flex justify-center">
                    <ItemSlot
                      v-if="dyeSlots[i]"
                      :item="dyeSlots[i]"
                      slot-type="armorDye"
                      :index="i"
                      :loadout-idx="activeLoadoutNum"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- 2. 特殊装备槽位列表 (特殊装备选项) -->
            <div v-else class="flex flex-col">
              <!-- 表头 -->
              <div class="grid grid-cols-[minmax(84px,1.25fr)_minmax(48px,1fr)_minmax(36px,auto)_minmax(48px,1fr)] sm:grid-cols-[100px_54px_38px_54px] gap-1.5 sm:gap-2 pb-1.5 border-b border-border text-[11px] font-semibold text-muted-foreground items-center">
                <div class="truncate whitespace-nowrap">{{ t('player.equipment.colSlot') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colGear') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colShow') }}</div>
                <div class="text-center truncate whitespace-nowrap">{{ t('player.equipment.colDye') }}</div>
              </div>

              <!-- 5 个特殊装备槽位行 -->
              <div class="flex flex-col gap-1.5 pt-2">
                <div
                  v-for="(label, i) in miscLabels"
                  :key="'misc-row-' + i"
                  class="grid grid-cols-[minmax(84px,1.25fr)_minmax(48px,1fr)_minmax(36px,auto)_minmax(48px,1fr)] sm:grid-cols-[100px_54px_38px_54px] gap-1.5 sm:gap-2 items-center"
                >
                  <span class="text-xs font-medium text-foreground truncate" :title="label">
                    {{ label }}
                  </span>

                  <div class="flex justify-center">
                    <ItemSlot
                      v-if="miscSlots[i]"
                      :item="miscSlots[i]"
                      slot-type="miscEquips"
                      :index="i"
                    />
                  </div>

                  <!-- 可见性开关 -->
                  <div class="flex justify-center">
                    <button
                      type="button"
                      :class="[
                        'w-6 h-6 flex items-center justify-center rounded transition-colors cursor-pointer',
                        isMiscHidden(i)
                          ? 'text-muted-foreground/40 hover:text-muted-foreground bg-transparent'
                          : 'text-primary hover:bg-primary/10'
                      ]"
                      @click="toggleMiscVisibility(i)"
                    >
                      <EyeOff v-if="isMiscHidden(i)" class="w-3.5 h-3.5" />
                      <Eye v-else class="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div class="flex justify-center">
                    <ItemSlot
                      v-if="miscDyeSlots[i]"
                      :item="miscDyeSlots[i]"
                      slot-type="miscDyes"
                      :index="i"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
