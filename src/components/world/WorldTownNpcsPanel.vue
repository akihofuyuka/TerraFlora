<script setup lang="ts">
import { computed } from 'vue';
import { Home, Sparkles, Trash2, Users } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { TOWN_NPC_META } from '@/data/worldStyles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const npcs = computed(() => store.worldData?.npcs ?? null);

function getNpcRoleName(spriteId: number, rawName: string | null): string {
  return (
    TOWN_NPC_META[spriteId]?.name ??
    store.worldMeta?.npcs[String(spriteId)] ??
    rawName ??
    `NPC #${spriteId}`
  );
}

function getNpcIconId(spriteId: number): number {
  return TOWN_NPC_META[spriteId]?.itemId ?? 267;
}

function isShimmered(spriteId: number): boolean {
  return npcs.value?.shimmeredTownNpcs.includes(spriteId) ?? false;
}

function toggleShimmer(spriteId: number, val: boolean) {
  if (!npcs.value) return;
  const list = npcs.value.shimmeredTownNpcs;
  const idx = list.indexOf(spriteId);
  if (val && idx === -1) {
    list.push(spriteId);
  } else if (!val && idx !== -1) {
    list.splice(idx, 1);
  }
  markWorldModified();
}

function clearMobs() {
  if (!npcs.value) return;
  npcs.value.mobs = [];
  markWorldModified();
  showToast('已清除当前世界中已保存的野生敌怪列表');
}
</script>

<template>
  <div v-if="worldData && npcs" class="flex flex-col gap-3">
    <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="267" :size="14" :standalone="standalone">
            <Users class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>当前入住城镇 NPC</span>
        </span>
        <span class="px-2 py-0.5 rounded-md bg-white border border-[#EADFD9] font-mono text-[11px] text-[#2F658D]">
          共 {{ npcs.townNpcs.length }} 位
        </span>
        <span
          v-if="worldData.version >= 140"
          class="px-2 py-0.5 rounded-md bg-white border border-[#EADFD9] font-mono text-[11px] text-[#8E807C]"
        >
          已加载敌怪 {{ npcs.mobs.length }}
        </span>
      </div>

      <Button
        v-if="worldData.version >= 140 && npcs.mobs.length > 0"
        variant="outline"
        size="xs"
        class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
        @click="clearMobs"
      >
        <Trash2 class="w-3 h-3" />
        <span>清除已加载敌怪</span>
      </Button>
    </div>

    <div
      v-if="npcs.townNpcs.length === 0"
      class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] text-center text-xs text-[#8E807C]"
    >
      该地图当前未保存任何活跃城镇 NPC
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
      <div
        v-for="(npc, idx) in npcs.townNpcs"
        :key="`${npc.spriteId}-${idx}`"
        class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2 text-xs"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-7 h-7 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-center shrink-0">
              <GuideIcon :item-id="getNpcIconId(npc.spriteId)" :size="16" :standalone="standalone">
                <Users class="w-3.5 h-3.5 text-[#739CBF]" />
              </GuideIcon>
            </div>
            <div class="flex flex-col min-w-0">
              <span class="font-bold text-[#4A3F3D] truncate">
                {{ getNpcRoleName(npc.spriteId, npc.rawTypeName) }}
              </span>
              <span class="text-[10px] font-mono text-[#8E807C]">
                位置 ({{ Math.round(npc.posX / 16) }}, {{ Math.round(npc.posY / 16) }})
              </span>
            </div>
          </div>

          <div
            v-if="worldData.version >= 268 && TOWN_NPC_META[npc.spriteId]?.canShimmer"
            class="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#EADFD9] shrink-0"
          >
            <Sparkles class="w-3 h-3 text-[#E598A3]" />
            <span class="text-[11px] text-[#4A3F3D]">微光形态</span>
            <Switch
              :checked="isShimmered(npc.spriteId)"
              @update:checked="(val: boolean) => toggleShimmer(npc.spriteId, val)"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="flex flex-col gap-1">
            <span class="text-[11px] text-[#8E807C]">NPC 名字</span>
            <Input
              :model-value="npc.displayName"
              type="text"
              class="h-7 text-xs bg-white border-[#EADFD9] text-[#4A3F3D]"
              @update:model-value="(val: string | number) => { npc.displayName = String(val); markWorldModified(); }"
            />
          </div>

          <div class="flex flex-col gap-1">
            <span class="text-[11px] text-[#8E807C] flex items-center gap-1">
              <GuideIcon :item-id="4080" :size="14" :standalone="standalone">
                <Home class="w-3 h-3 text-[#739CBF]" />
              </GuideIcon>
              <span>房屋坐标 (X / Y)</span>
            </span>
            <div class="flex items-center gap-1">
              <input
                v-model.number="npc.homeX"
                type="number"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <span class="text-[#8E807C]">,</span>
              <input
                v-model.number="npc.homeY"
                type="number"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EADFD9]/60">
          <label class="flex items-center gap-1.5 text-[11px] text-[#4A3F3D]">
            <span>无家可归</span>
            <Switch
              :checked="npc.isHomeless"
              @update:checked="(val: boolean) => { npc.isHomeless = val; markWorldModified(); }"
            />
          </label>

          <label
            v-if="worldData.version >= 213"
            class="flex items-center gap-1 text-[11px] text-[#8E807C]"
          >
            <span>外观变体</span>
            <input
              :value="npc.variationIndex"
              type="number"
              min="0"
              max="99"
              class="w-12 h-6 text-center font-mono font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
              @input="npc.variationIndex = Number(($event.target as HTMLInputElement).value) || 0; npc.variationBits |= 1; markWorldModified()"
            />
          </label>

          <label
            v-if="worldData.version >= 315"
            class="flex items-center gap-1.5 text-[11px] text-[#8E807C]"
          >
            <span>无家消失</span>
            <Switch
              :checked="npc.homelessDespawn"
              @update:checked="(val: boolean) => { npc.homelessDespawn = val; markWorldModified(); }"
            />
          </label>
        </div>
      </div>
    </div>
  </div>
</template>
