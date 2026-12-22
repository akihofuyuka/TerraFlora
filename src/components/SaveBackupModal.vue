<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArchiveRestore, Eye, FolderOpen, Trash2 } from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { showToast } from '@/store';
import {
  backupSourceLabel,
  type BackupSource,
} from '@/platform/backups';
import type { SaveBackupEntry, SaveLibraryItem, WriteSaveResult } from '@/platform/saveStorage';
import { deletePath, restoreBackup } from '@/platform/saveOps';
import { formatByteSize, formatDateTime } from '@/utils/format';

const props = defineProps<{
  open: boolean;
  item: SaveLibraryItem | null;
  title?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'open-backup', backup: SaveBackupEntry): void;
  (e: 'restored', result: WriteSaveResult): void;
  (e: 'deleted'): void;
}>();

const { t } = useI18n();
const busyPath = ref<string | null>(null);
const confirmRestorePath = ref<string | null>(null);
const confirmDeletePath = ref<string | null>(null);

watch(
  () => [props.open, props.item?.key],
  () => {
    confirmRestorePath.value = null;
    confirmDeletePath.value = null;
  }
);

function sourceBadgeClass(source: BackupSource): string {
  switch (source) {
    case 'terraflora-auto':
      return 'bg-info-soft text-info-foreground border-info-border';
    case 'terraflora-manual':
      return 'bg-secondary/55 text-danger-foreground border-highlight/70';
    case 'game-bak':
      return 'bg-background text-foreground-soft border-border';
    case 'game-bak2':
      return 'bg-muted/80 text-foreground-soft border-border';
  }
}

function formatSize(bytes: number): string {
  return bytes > 0 ? formatByteSize(bytes) : '-';
}

function formatDate(ms: number): string {
  return formatDateTime(ms, { seconds: true }) || t('common.status.unknownTime');
}

async function handleRestore(backup: SaveBackupEntry) {
  if (props.item?.primary && confirmRestorePath.value !== backup.path) {
    confirmRestorePath.value = backup.path;
    confirmDeletePath.value = null;
    return;
  }
  busyPath.value = backup.path;
  try {
    const res = await restoreBackup(backup);
    const baseTip = res.backupPath ? t('common.backup.restoredBackupNote') : '';
    showToast(
      t('common.backup.restoredToast', {
        name: props.item?.ownerBase ?? backup.ownerBase,
        note: baseTip,
      }),
      3200
    );
    emit('restored', res);
    emit('close');
  } catch (err: any) {
    showToast(t('common.backup.restoreFailedToast', { detail: err?.message || t('errors.runtime.unknownError') }));
  } finally {
    busyPath.value = null;
    confirmRestorePath.value = null;
  }
}

async function handleDelete(backup: SaveBackupEntry) {
  if (confirmDeletePath.value !== backup.path) {
    confirmDeletePath.value = backup.path;
    confirmRestorePath.value = null;
    return;
  }
  busyPath.value = backup.path;
  try {
    await deletePath(backup.path);
    showToast(t('common.backup.deletedToast', { name: backup.name }));
    emit('deleted');
    if ((props.item?.backups.length ?? 0) <= 1) {
      emit('close');
    }
  } catch (err: any) {
    showToast(t('common.backup.deleteFailedToast', { detail: err?.message || t('errors.runtime.unknownError') }));
  } finally {
    busyPath.value = null;
    confirmDeletePath.value = null;
  }
}
</script>

<template>
  <AppModal
    :open="open"
    variant="sheet"
    :title="title || t('common.backup.modalTitle', { name: item?.ownerBase || t('common.backup.defaultSaveName') })"
    :subtitle="item?.isOrphan ? t('common.backup.orphanSubtitle') : t('common.backup.countSubtitle', { count: item?.backups.length || 0 })"
    max-width-class="max-w-lg"
    body-class="p-3.5 overflow-y-auto overscroll-contain flex-1 flex flex-col gap-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]"
    z-index-class="z-[90]"
    @close="emit('close')"
  >
    <div
      v-if="item?.isOrphan"
      class="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 leading-relaxed"
    >
      {{ t('common.backup.orphanNotice') }}
    </div>

    <div
      v-if="!item || item.backups.length === 0"
      class="py-10 flex flex-col items-center gap-2 text-xs text-muted-foreground"
    >
      <FolderOpen class="w-6 h-6 text-ink-subtle" />
      <span>{{ t('common.backup.empty') }}</span>
    </div>

    <div v-else class="flex flex-col gap-2">
      <div
        v-for="b in item.backups"
        :key="b.path"
        class="rounded-xl border border-border bg-background/60 p-3 flex flex-col gap-2"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                :class="[
                  'inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border shrink-0',
                  sourceBadgeClass(b.source)
                ]"
              >
                {{ backupSourceLabel(b.source) }}
              </span>
              <span class="text-xs font-semibold text-foreground truncate" :title="b.name">{{ b.name }}</span>
            </div>
            <div class="text-[11px] text-muted-foreground mt-1 font-mono">
              {{ formatDate(b.modifiedMs) }} · {{ formatSize(b.size) }}
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-1.5 flex-wrap">
          <Button
            variant="outline"
            size="xs"
            class="h-8 md:h-7 text-xs border-border bg-card text-foreground hover:bg-muted gap-1"
            :disabled="busyPath === b.path"
            @click="emit('open-backup', b); emit('close')"
          >
            <Eye class="w-3.5 h-3.5" />
            <span>{{ t('common.backup.openPreview') }}</span>
          </Button>
          <Button
            size="xs"
            :class="[
              'h-8 md:h-7 text-xs text-white gap-1',
              confirmRestorePath === b.path
                ? 'bg-[#C0392B] hover:bg-[#a5321f]'
                : 'bg-primary hover:bg-primary-hover'
            ]"
            :disabled="busyPath === b.path"
            @click="handleRestore(b)"
          >
            <ArchiveRestore class="w-3.5 h-3.5" />
            <span>{{ confirmRestorePath === b.path ? t('common.backup.confirmOverwritePrimary') : t('common.backup.restoreAsPrimary') }}</span>
          </Button>
          <Button
            variant="outline"
            size="xs"
            :class="[
              'h-8 md:h-7 text-xs gap-1',
              confirmDeletePath === b.path
                ? 'border-[#C0392B] bg-danger-soft text-[#C0392B]'
                : 'border-border bg-card text-muted-foreground hover:text-[#C0392B] hover:bg-danger-soft'
            ]"
            :disabled="busyPath === b.path"
            @click="handleDelete(b)"
          >
            <Trash2 class="w-3.5 h-3.5" />
            <span>{{ confirmDeletePath === b.path ? t('common.actions.confirmDelete') : t('common.actions.delete') }}</span>
          </Button>
        </div>
      </div>
    </div>
  </AppModal>
</template>
