<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import type { SaveLibraryItem } from '@/platform/saveStorage';

const props = defineProps<{
  open: boolean;
  item: SaveLibraryItem | null;
  title: string;
  confirmText: string;
  includeBackupsLabel: string;
  filesListTitle: (count: number) => string;
  cancelLabel: string;
  deleteLabel: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm', includeBackups: boolean): void;
}>();

const includeBackups = ref(false);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) includeBackups.value = false;
  }
);

const fileList = computed<string[]>(() => {
  const item = props.item;
  if (!item) return [];
  if (item.primary) {
    return includeBackups.value
      ? [item.primary.name, ...item.backups.map((b) => b.name)]
      : [item.primary.name];
  }
  return item.backups.map((b) => b.name);
});
</script>

<template>
  <AppModal :open="open" :title="title" max-width-class="max-w-md" @close="emit('close')">
    <div class="p-4 flex flex-col gap-3 text-xs">
      <p class="text-foreground">{{ confirmText }}</p>

      <label
        v-if="item && !item.isOrphan && item.backups.length > 0"
        class="flex items-center gap-2 select-none cursor-pointer rounded-lg border border-border bg-card px-2.5 py-2 text-foreground hover:bg-surface transition-colors"
      >
        <input
          v-model="includeBackups"
          type="checkbox"
          class="rounded border-border text-[#C0392B] focus:ring-[#C0392B]"
        />
        <span>{{ includeBackupsLabel }}</span>
      </label>

      <div
        v-if="fileList.length > 0"
        class="rounded-lg border border-border bg-surface px-2.5 py-2 flex flex-col gap-1.5"
      >
        <div class="text-[11px] font-medium text-muted-foreground">
          {{ filesListTitle(fileList.length) }}
        </div>
        <ul class="max-h-40 overflow-y-auto flex flex-col gap-1 pr-1">
          <li
            v-for="fileName in fileList"
            :key="fileName"
            class="flex items-start gap-1.5 font-mono text-[11px] text-foreground break-all"
          >
            <span class="text-[#C0392B] leading-4 select-none">•</span>
            <span>{{ fileName }}</span>
          </li>
        </ul>
      </div>

      <div class="flex justify-end gap-2">
        <Button
          variant="outline"
          size="xs"
          class="h-8 md:h-7 border-border bg-card text-foreground"
          @click="emit('close')"
        >
          {{ cancelLabel }}
        </Button>
        <Button
          size="xs"
          class="h-8 md:h-7 bg-[#C0392B] hover:bg-[#a5321f] text-white"
          @click="emit('confirm', includeBackups)"
        >
          {{ deleteLabel }}
        </Button>
      </div>
    </div>
  </AppModal>
</template>
