<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Copy } from 'lucide-vue-next';
import { showToast } from '@/store';
import { copyToClipboard } from './guideData';

const props = defineProps<{
  text: string;
  toastPrefix?: string;
}>();

const { t } = useI18n();

async function handleCopy() {
  const ok = await copyToClipboard(props.text);
  if (ok) {
    showToast(props.toastPrefix ? `${props.toastPrefix}: ${props.text}` : t('guide.copy.copied', { text: props.text }));
  } else {
    showToast(t('guide.copy.failed'));
  }
}
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1 px-1.5 py-0.5 my-0.5 rounded-md bg-card border border-info-border text-info-foreground hover:bg-info-soft font-mono text-[11.5px] font-semibold align-baseline transition-all active:scale-95 cursor-pointer select-text"
    :title="t('guide.copy.title')"
    @click="handleCopy"
  >
    <span>{{ text }}</span>
    <Copy class="w-2.5 h-2.5 shrink-0 opacity-80" />
  </button>
</template>
