<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MapPin } from 'lucide-vue-next';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { detectDeviceHint } from '@/components/guide/guideData';

const { t } = useI18n();

const props = defineProps<{
  kind: 'Players' | 'Worlds';
}>();

const emit = defineEmits<{
  (e: 'open-guide'): void;
}>();

const device = detectDeviceHint();

const isAndroid = computed(() => device.mobileOs === 'android');

const platformInfo = computed(() => {
  if (device.mobileOs === 'android') {
    return {
      label: 'Android',
      path: `Android/data/com.and.games505.TerrariaPaid/${props.kind}`,
    };
  }
  if (device.mobileOs === 'ios') {
    return {
      label: 'iPhone / iPad',
      path: t('common.webHint.iosPath', { kind: props.kind }),
    };
  }
  if (device.desktopOs === 'macos') {
    return {
      label: 'macOS',
      path: `~/Library/Application Support/Terraria/${props.kind}`,
    };
  }
  if (device.desktopOs === 'linux') {
    return {
      label: 'Linux',
      path: `~/.local/share/Terraria/${props.kind}`,
    };
  }
  return {
    label: 'Windows',
    path: t('common.webHint.windowsPath', { kind: props.kind }),
  };
});
</script>

<template>
  <div class="flex flex-col gap-2 text-left text-xs">
    <div
      v-if="isAndroid"
      class="bg-secondary/35 border border-highlight/60 rounded-xl px-3 py-2.5 text-foreground leading-relaxed"
    >
      {{ t('common.webHint.androidNoticePrefix') }}
      <code class="px-1 py-0.5 bg-card rounded border border-border font-mono text-[11px]">Download</code>
      {{ t('common.webHint.androidNoticeSuffix') }}
    </div>

    <div class="bg-background border border-border rounded-xl px-3 py-2.5 text-muted-foreground flex flex-col gap-1">
      <div class="flex items-center justify-between gap-2">
        <div class="font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="149" :size="14">
            <MapPin class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('common.webHint.defaultSavePath', { platform: platformInfo.label }) }}</span>
        </div>
        <button
          type="button"
          class="font-bold text-primary hover:underline cursor-pointer shrink-0"
          @click="emit('open-guide')"
        >
          {{ t('common.webHint.openGuide') }}
        </button>
      </div>
      <p class="font-mono text-[11px] text-foreground-soft break-all">{{ platformInfo.path }}</p>
    </div>
  </div>
</template>
