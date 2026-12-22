<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Trash2 } from 'lucide-vue-next';
import { Switch } from '@/components/ui/switch';
import { getItemSpriteStyle } from '@/utils/sprite';
import type { MergedResourcePack } from '@/platform/resourcePacks';

defineProps<{
  pack: MergedResourcePack;
  expanded: boolean;
  scannedDisk: boolean;
  enabledRank?: number;
  totalEnabled?: number;
  showOriginBadge?: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggle-expand'): void;
  (e: 'toggle-enabled', next: boolean): void;
  (e: 'move', delta: -1 | 1): void;
  (e: 'remove'): void;
}>();

const { t } = useI18n();
</script>

<template>
  <div
    :class="[
      'p-2 rounded-lg bg-card border flex flex-col',
      pack.enabled ? 'border-info-border' : 'border-border',
    ]"
  >
    <div class="flex items-center gap-2.5">
      <button
        type="button"
        class="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        :title="t('common.gameConfig.packs.toggleDetails')"
        @click="emit('toggle-expand')"
      >
        <div class="w-9 h-9 rounded-lg border border-border bg-background flex items-center justify-center overflow-hidden shrink-0">
          <img v-if="pack.iconDataUrl" :src="pack.iconDataUrl" :alt="pack.name" class="w-full h-full object-cover" />
          <span v-else :style="getItemSpriteStyle(1071, 20)"></span>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              v-if="enabledRank !== undefined"
              class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-info-soft text-info-foreground border border-info-border"
            >
              #{{ enabledRank + 1 }}
            </span>
            <span class="text-xs font-semibold text-foreground truncate">{{ pack.name }}</span>
            <span
              v-if="showOriginBadge"
              class="text-[10px] px-1.5 py-0.2 rounded border font-medium"
              :class="
                pack.source === 'workshop'
                  ? 'bg-info-soft text-info-foreground border-info-border'
                  : 'bg-background text-foreground-soft border-border'
              "
            >
              {{
                pack.source === 'workshop'
                  ? t('common.gameConfig.packs.originWorkshop')
                  : t('common.gameConfig.packs.originLocal')
              }}
            </span>
            <span v-if="pack.version" class="text-[10px] text-muted-foreground font-mono">v{{ pack.version }}</span>
            <span v-if="pack.isZip" class="text-[10px] px-1.5 py-0.2 rounded bg-info-soft text-info-foreground font-mono">ZIP</span>
            <span
              v-if="scannedDisk && !pack.existsOnDisk"
              class="text-[10px] px-1.5 py-0.2 rounded bg-danger-soft text-danger-foreground font-semibold"
            >
              {{ t('common.gameConfig.packs.missing') }}
            </span>
          </div>
          <div class="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 truncate">
            <span v-if="pack.author" class="shrink-0">{{ pack.author }}</span>
            <span v-if="pack.description" class="truncate">{{ pack.description }}</span>
          </div>
        </div>

        <ChevronDown v-if="expanded" class="w-3.5 h-3.5 text-primary shrink-0" />
        <ChevronRight v-else class="w-3.5 h-3.5 text-ink-subtle shrink-0" />
      </button>

      <div class="flex items-center gap-1 shrink-0">
        <template v-if="enabledRank !== undefined && totalEnabled !== undefined">
          <button
            type="button"
            class="w-6 h-6 inline-flex items-center justify-center rounded-md text-foreground-soft hover:bg-muted disabled:opacity-30 cursor-pointer"
            :disabled="enabledRank === 0"
            :title="t('common.gameConfig.packs.moveUp')"
            @click="emit('move', -1)"
          >
            <ArrowUp class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            class="w-6 h-6 inline-flex items-center justify-center rounded-md text-foreground-soft hover:bg-muted disabled:opacity-30 cursor-pointer"
            :disabled="enabledRank >= totalEnabled - 1"
            :title="t('common.gameConfig.packs.moveDown')"
            @click="emit('move', 1)"
          >
            <ArrowDown class="w-3.5 h-3.5" />
          </button>
        </template>
        <button
          v-if="scannedDisk && !pack.existsOnDisk"
          type="button"
          class="w-6 h-6 inline-flex items-center justify-center rounded-md text-danger-foreground hover:bg-danger-soft cursor-pointer"
          :title="t('common.actions.delete')"
          @click="emit('remove')"
        >
          <Trash2 class="w-3.5 h-3.5" />
        </button>
        <Switch
          :class="enabledRank !== undefined ? 'ml-1' : ''"
          :checked="pack.enabled"
          @update:checked="emit('toggle-enabled', $event)"
        />
      </div>
    </div>

    <div
      v-if="expanded"
      class="mt-2 pt-2 border-t border-border/80 flex flex-col sm:flex-row gap-3 text-xs"
    >
      <div
        v-if="pack.iconDataUrl"
        class="w-16 h-16 rounded-lg border border-border bg-background overflow-hidden shrink-0"
      >
        <img :src="pack.iconDataUrl" :alt="pack.name" class="w-full h-full object-cover" />
      </div>
      <div class="min-w-0 flex-1 flex flex-col gap-1.5">
        <p class="text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
          {{ pack.description || t('common.gameConfig.packs.noDescription') }}
        </p>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span v-if="pack.author">
            {{ t('common.gameConfig.packs.authorLabel') }}:
            <strong class="text-foreground font-semibold">{{ pack.author }}</strong>
          </span>
          <span v-if="pack.version">
            {{ t('common.gameConfig.packs.versionLabel') }}:
            <code class="font-mono text-foreground">v{{ pack.version }}</code>
          </span>
          <span v-if="pack.source === 'local'">
            {{ t('common.gameConfig.packs.formatLabel') }}:
            <span class="text-foreground">
              {{ pack.isZip ? t('common.gameConfig.packs.formatZip') : t('common.gameConfig.packs.formatFolder') }}
            </span>
          </span>
          <span>
            {{ pack.source === 'workshop' ? t('common.gameConfig.packs.workshopIdLabel') : t('common.gameConfig.packs.fileNameLabel') }}:
            <code class="font-mono text-info-foreground">{{ pack.fileName }}</code>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
