<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Home, Sparkles, Trash2, Users } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { TOWN_NPC_META, getTownNpcMetaName } from '@/data/worldStyles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const npcs = computed(() => store.worldData?.npcs ?? null);

function getNpcRoleName(spriteId: number, rawName: string | null): string {
  return (
    getTownNpcMetaName(spriteId) ??
    store.worldMeta?.npcs[String(spriteId)] ??
    rawName ??
    t('world.npcs.town.fallbackName', { id: spriteId })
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
  showToast(t('world.npcs.toast.mobsCleared'));
}
</script>

<template>
  <div v-if="worldData && npcs" class="flex flex-col gap-3">
    <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="267" :size="14">
            <Users class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.npcs.town.activeTitle') }}</span>
        </span>
        <span class="px-2 py-0.5 rounded-md bg-card border border-border font-mono text-[11px] text-info-foreground">
          {{ t('world.npcs.town.totalCount', { count: npcs.townNpcs.length }) }}
        </span>
        <span
          v-if="worldData.version >= 140"
          class="px-2 py-0.5 rounded-md bg-card border border-border font-mono text-[11px] text-muted-foreground"
        >
          {{ t('world.npcs.town.loadedMobs', { count: npcs.mobs.length }) }}
        </span>
      </div>

      <Button
        v-if="worldData.version >= 140 && npcs.mobs.length > 0"
        variant="outline"
        size="xs"
        class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
        @click="clearMobs"
      >
        <Trash2 class="w-3 h-3" />
        <span>{{ t('world.npcs.actions.clearMobs') }}</span>
      </Button>
    </div>

    <div
      v-if="npcs.townNpcs.length === 0"
      class="p-6 rounded-xl bg-background border border-border text-center text-xs text-muted-foreground"
    >
      {{ t('world.npcs.town.empty') }}
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
      <div
        v-for="(npc, idx) in npcs.townNpcs"
        :key="`${npc.spriteId}-${idx}`"
        class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2 text-xs"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center shrink-0">
              <GuideIcon :item-id="getNpcIconId(npc.spriteId)" :size="16">
                <Users class="w-3.5 h-3.5 text-primary" />
              </GuideIcon>
            </div>
            <div class="flex flex-col min-w-0">
              <span class="font-bold text-foreground truncate">
                {{ getNpcRoleName(npc.spriteId, npc.rawTypeName) }}
              </span>
              <span class="text-[10px] font-mono text-muted-foreground">
                {{ t('world.npcs.town.position', { x: Math.round(npc.posX / 16), y: Math.round(npc.posY / 16) }) }}
              </span>
            </div>
          </div>

          <div
            v-if="worldData.version >= 268 && TOWN_NPC_META[npc.spriteId]?.canShimmer"
            class="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-border shrink-0"
          >
            <Sparkles class="w-3 h-3 text-highlight" />
            <span class="text-[11px] text-foreground">{{ t('world.npcs.town.shimmered') }}</span>
            <Switch
              :checked="isShimmered(npc.spriteId)"
              @update:checked="(val: boolean) => toggleShimmer(npc.spriteId, val)"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="flex flex-col gap-1">
            <span class="text-[11px] text-muted-foreground">{{ t('world.npcs.town.nameLabel') }}</span>
            <Input
              :model-value="npc.displayName"
              type="text"
              class="h-7 text-xs bg-card border-border text-foreground"
              @update:model-value="(val: string | number) => { npc.displayName = String(val); markWorldModified(); }"
            />
          </div>

          <div class="flex flex-col gap-1">
            <span class="text-[11px] text-muted-foreground flex items-center gap-1">
              <GuideIcon :item-id="4080" :size="14">
                <Home class="w-3 h-3 text-primary" />
              </GuideIcon>
              <span>{{ t('world.npcs.town.homeCoords') }}</span>
            </span>
            <div class="flex items-center gap-1">
              <input
                v-model.number="npc.homeX"
                type="number"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <span class="text-muted-foreground">,</span>
              <input
                v-model.number="npc.homeY"
                type="number"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
          <label class="flex items-center gap-1.5 text-[11px] text-foreground">
            <span>{{ t('world.npcs.town.homeless') }}</span>
            <Switch
              :checked="npc.isHomeless"
              @update:checked="(val: boolean) => { npc.isHomeless = val; markWorldModified(); }"
            />
          </label>

          <label
            v-if="worldData.version >= 213"
            class="flex items-center gap-1 text-[11px] text-muted-foreground"
          >
            <span>{{ t('world.npcs.town.variation') }}</span>
            <input
              :value="npc.variationIndex"
              type="number"
              min="0"
              max="99"
              class="w-12 h-6 text-center font-mono font-bold rounded border border-border bg-card text-foreground outline-none"
              @input="npc.variationIndex = Number(($event.target as HTMLInputElement).value) || 0; npc.variationBits |= 1; markWorldModified()"
            />
          </label>

          <label
            v-if="worldData.version >= 315"
            class="flex items-center gap-1.5 text-[11px] text-muted-foreground"
          >
            <span>{{ t('world.npcs.town.homelessDespawn') }}</span>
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
