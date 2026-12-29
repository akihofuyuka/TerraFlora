<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Copy, HelpCircle } from 'lucide-vue-next';
import { Card, CardContent } from '@/components/ui/card';
import { showToast } from '@/store';
import DetectedPathsCard from './DetectedPathsCard.vue';
import {
  QUICK_PATH_ENTRIES,
  copyToClipboard,
  type DeviceHint,
  type QuickPathEntry,
} from './guideData';

const props = defineProps<{
  deviceHint: DeviceHint;
}>();

const emit = defineEmits<{
  (e: 'open-faq'): void;
}>();

const { t } = useI18n();

type PlatformFilter = 'pc' | 'extras' | 'android' | 'ios' | 'all';
const initialFilter: PlatformFilter =
  props.deviceHint.platform === 'pc' ? 'pc' : (props.deviceHint.mobileOs ?? 'android');
const activeFilter = ref<PlatformFilter>(initialFilter);

const filterTabs = computed<Array<{ id: PlatformFilter; label: string }>>(() => [
  { id: 'pc', label: t('guide.quick.tabs.pc') },
  { id: 'extras', label: t('guide.quick.tabs.extras') },
  { id: 'android', label: t('guide.quick.tabs.android') },
  { id: 'ios', label: t('guide.quick.tabs.ios') },
  { id: 'all', label: t('guide.quick.tabs.all') },
]);

const filteredEntries = computed<QuickPathEntry[]>(() => {
  if (activeFilter.value === 'all') return QUICK_PATH_ENTRIES;
  return QUICK_PATH_ENTRIES.filter((entry) => entry.group === activeFilter.value);
});

async function copyValue(text: string) {
  const ok = await copyToClipboard(text);
  if (ok) {
    showToast(t('guide.copy.copied', { text }));
  } else {
    showToast(t('guide.copy.failedShort'));
  }
}
</script>

<template>
  <Card class="bg-card border-border shadow-sm">
    <CardContent class="p-3.5 flex flex-col gap-3">
      <!-- 本机自动识别与一键打开目录（桌面端 / 安卓 Shizuku 自动显示，网页端回退到下方文字路径） -->
      <DetectedPathsCard />

      <!-- 平台筛选与操作 -->
      <div class="flex items-center justify-between gap-2 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))]">
        <div class="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          <button
            v-for="tab in filterTabs"
            :key="tab.id"
            type="button"
            :class="[
              'px-2.5 py-2 text-xs whitespace-nowrap transition-colors cursor-pointer border-b-2 rounded-t-md',
              activeFilter === tab.id
                ? 'border-primary text-info-foreground font-bold'
                : 'border-transparent text-muted-foreground font-semibold hover:text-foreground',
            ]"
            @click="activeFilter = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex items-center gap-1 pb-1 shrink-0">
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft hover:bg-secondary/40 transition-colors cursor-pointer"
            @click="emit('open-faq')"
          >
            <HelpCircle class="w-3 h-3" />
            <span>{{ t('guide.quick.faq') }}</span>
          </button>
        </div>
      </div>

      <!-- 路径列表 -->
      <div class="rounded-xl bg-surface border border-border/80 divide-y divide-border/70 overflow-hidden">
        <div
          v-for="entry in filteredEntries"
          :key="entry.id"
          class="p-3 flex flex-col gap-1.5"
        >
          <div class="flex items-baseline justify-between gap-2 flex-wrap">
            <span class="text-xs font-bold text-foreground">
              {{ t(entry.titleKey) }}
            </span>
            <span class="text-[11px] text-muted-foreground">
              {{ t(entry.tipKey) }}
            </span>
          </div>

          <div class="flex items-center gap-1.5">
            <div class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-card border border-border text-[11.5px] text-foreground flex items-center gap-1.5">
              <span
                v-if="entry.patchPath || entry.patchPathKey || entry.primaryLabelKey"
                class="text-[10px] font-semibold text-muted-foreground shrink-0"
              >
                {{ entry.primaryLabelKey ? t(entry.primaryLabelKey) : t('guide.quick.saveLabel') }}
              </span>
              <code class="font-mono break-all select-text">{{ entry.savePathKey ? t(entry.savePathKey) : entry.savePath }}</code>
            </div>

            <button
              v-if="entry.copyText"
              type="button"
              class="h-8 px-2.5 rounded-lg bg-card border border-info-border text-info-foreground hover:bg-info-soft text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
              @click="copyValue(entry.copyText)"
            >
              <Copy class="w-3 h-3" />
              <span>{{ entry.copyLabelKey ? t(entry.copyLabelKey) : t('guide.quick.copy') }}</span>
            </button>
          </div>

          <div
            v-if="entry.patchPath || entry.patchPathKey"
            class="px-2.5 py-1.5 rounded-lg bg-card border border-border text-[11.5px] text-foreground flex items-center gap-1.5"
          >
            <span class="text-[10px] font-semibold text-muted-foreground shrink-0">
              {{ entry.secondaryLabelKey ? t(entry.secondaryLabelKey) : t('guide.quick.patchLabel') }}
            </span>
            <code class="font-mono break-all select-text">{{ entry.patchPathKey ? t(entry.patchPathKey) : entry.patchPath }}</code>
          </div>

          <div
            v-if="entry.tertiaryPath || entry.tertiaryPathKey"
            class="px-2.5 py-1.5 rounded-lg bg-card border border-border text-[11.5px] text-foreground flex items-center gap-1.5"
          >
            <span v-if="entry.tertiaryLabelKey" class="text-[10px] font-semibold text-muted-foreground shrink-0">
              {{ t(entry.tertiaryLabelKey) }}
            </span>
            <code class="font-mono break-all select-text">{{ entry.tertiaryPathKey ? t(entry.tertiaryPathKey) : entry.tertiaryPath }}</code>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
