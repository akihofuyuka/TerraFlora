<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppModal from '@/components/ui/AppModal.vue';
import { getTransitionDuration } from '@/utils/motion';

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    open: boolean;
    x: number;
    y: number;
    showInFolder?: boolean;
    shareFile?: boolean;
    backupCount?: number;
    isOrphan?: boolean;
    mapFolder?: boolean;
    title?: string;
  }>(),
  { showInFolder: false, shareFile: false, backupCount: 0, isOrphan: false, mapFolder: false }
);

const emit = defineEmits<{
  (e: 'rename'): void;
  (e: 'copy'): void;
  (e: 'share'): void;
  (e: 'backup'): void;
  (e: 'backups'): void;
  (e: 'restore'): void;
  (e: 'map-folder'): void;
  (e: 'reveal'): void;
  (e: 'delete'): void;
  (e: 'close'): void;
}>();

const isMobile = ref(false);
function checkMobile() {
  isMobile.value = typeof window !== 'undefined' && window.innerWidth < 768;
}

onMounted(() => {
  checkMobile();
  window.addEventListener('resize', checkMobile);
});

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile);
});

const MENU_WIDTH = 228;
const MENU_HEIGHT = 304;

const pos = computed(() => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;
  return {
    x: Math.max(8, Math.min(props.x, vw - MENU_WIDTH - 8)),
    y: Math.max(8, Math.min(props.y, vh - MENU_HEIGHT - 8)),
  };
});

type MenuAction = 'rename' | 'copy' | 'share' | 'backup' | 'backups' | 'restore' | 'map-folder' | 'reveal' | 'delete';

let closing = false;
watch(
  () => props.open,
  (val) => {
    if (val) closing = false;
  }
);

function act(action: MenuAction) {
  if (!props.open || closing) return;
  closing = true;
  if (action === 'rename') emit('rename');
  else if (action === 'copy') emit('copy');
  else if (action === 'share') emit('share');
  else if (action === 'backup') emit('backup');
  else if (action === 'backups') emit('backups');
  else if (action === 'restore') emit('restore');
  else if (action === 'map-folder') emit('map-folder');
  else if (action === 'reveal') emit('reveal');
  else emit('delete');
  emit('close');
}
</script>

<template>
  <AppModal
    v-if="isMobile"
    :open="open"
    variant="sheet"
    :title="title || t('player.contextMenu.defaultTitle')"
    max-width-class="max-w-md"
    body-class="p-2 flex flex-col gap-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    z-index-class="z-[120]"
    @close="emit('close')"
  >
    <template v-if="isOrphan">
      <button type="button" class="sheet-row text-info-foreground" @click="act('restore')">{{ t('player.contextMenu.restorePrimary') }}</button>
      <button v-if="backupCount > 0" type="button" class="sheet-row" @click="act('backups')">
        {{ t('player.contextMenu.viewAllBackups', { count: backupCount }) }}
      </button>
      <button v-if="showInFolder" type="button" class="sheet-row" @click="act('reveal')">{{ t('player.contextMenu.revealInFolder') }}</button>
      <button v-if="shareFile" type="button" class="sheet-row" @click="act('share')">{{ t('player.contextMenu.share') }}</button>
      <div class="my-1 h-px bg-border" />
      <button type="button" class="sheet-row text-[#C0392B] hover:bg-danger-soft" @click="act('delete')">
        {{ t('player.contextMenu.deleteOrphan') }}
      </button>
    </template>
    <template v-else>
      <button type="button" class="sheet-row" @click="act('rename')">
        {{ mapFolder ? t('player.contextMenu.renameWithMap') : t('player.contextMenu.rename') }}
      </button>
      <button type="button" class="sheet-row" @click="act('copy')">{{ t('player.contextMenu.copyTo') }}</button>
      <button v-if="shareFile" type="button" class="sheet-row" @click="act('share')">{{ t('player.contextMenu.share') }}</button>
      <button type="button" class="sheet-row" @click="act('backup')">{{ t('player.contextMenu.createBackup') }}</button>
      <button v-if="backupCount > 0" type="button" class="sheet-row text-info-foreground" @click="act('backups')">
        {{ t('player.contextMenu.manageBackups', { count: backupCount }) }}
      </button>
      <button v-if="mapFolder" type="button" class="sheet-row text-info-foreground" @click="act('map-folder')">
        {{ t('player.contextMenu.mapFolder') }}
      </button>
      <button v-if="showInFolder" type="button" class="sheet-row" @click="act('reveal')">{{ t('player.contextMenu.revealInFolder') }}</button>
      <div class="my-1 h-px bg-border" />
      <button type="button" class="sheet-row text-[#C0392B] hover:bg-danger-soft" @click="act('delete')">{{ t('player.common.delete') }}</button>
    </template>
  </AppModal>

  <Teleport v-else to="body">
    <transition name="tf-context-menu" :duration="getTransitionDuration(150, 100)">
      <div
        v-if="open"
        class="fixed inset-0 z-[120]"
        @click="emit('close')"
        @contextmenu.prevent="emit('close')"
      >
        <div
          class="tf-context-menu-panel origin-top-left absolute w-56 rounded-xl border border-border bg-card shadow-lg py-1 text-xs"
          :style="{ left: `${pos.x}px`, top: `${pos.y}px` }"
          @click.stop
        >
          <template v-if="isOrphan">
            <button type="button" class="menu-row text-info-foreground" @click="act('restore')">{{ t('player.contextMenu.restorePrimary') }}</button>
            <button v-if="backupCount > 0" type="button" class="menu-row" @click="act('backups')">
              {{ t('player.contextMenu.viewAllBackups', { count: backupCount }) }}
            </button>
            <button v-if="showInFolder" type="button" class="menu-row" @click="act('reveal')">{{ t('player.contextMenu.revealInFolder') }}</button>
            <button v-if="shareFile" type="button" class="menu-row" @click="act('share')">{{ t('player.contextMenu.share') }}</button>
            <div class="my-1 h-px bg-border" />
            <button type="button" class="menu-row text-[#C0392B] hover:bg-danger-soft" @click="act('delete')">
              {{ t('player.contextMenu.deleteOrphan') }}
            </button>
          </template>
          <template v-else>
            <button type="button" class="menu-row" @click="act('rename')">
              {{ mapFolder ? t('player.contextMenu.renameWithMapShort') : t('player.contextMenu.rename') }}
            </button>
            <button type="button" class="menu-row" @click="act('copy')">{{ t('player.contextMenu.copyTo') }}</button>
            <button v-if="shareFile" type="button" class="menu-row" @click="act('share')">{{ t('player.contextMenu.share') }}</button>
            <button type="button" class="menu-row" @click="act('backup')">{{ t('player.contextMenu.createBackup') }}</button>
            <button v-if="backupCount > 0" type="button" class="menu-row text-info-foreground" @click="act('backups')">
              {{ t('player.contextMenu.manageBackups', { count: backupCount }) }}
            </button>
            <button v-if="mapFolder" type="button" class="menu-row text-info-foreground" @click="act('map-folder')">
              {{ t('player.contextMenu.mapFolder') }}
            </button>
            <button v-if="showInFolder" type="button" class="menu-row" @click="act('reveal')">{{ t('player.contextMenu.revealInFolder') }}</button>
            <div class="my-1 h-px bg-border" />
            <button type="button" class="menu-row text-[#C0392B] hover:bg-danger-soft" @click="act('delete')">{{ t('player.common.delete') }}</button>
          </template>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.menu-row {
  display: block;
  width: 100%;
  padding: 0.42rem 0.75rem;
  text-align: left;
  font-weight: 500;
  color: rgb(var(--tf-ink));
  cursor: pointer;
  transition: background-color 0.12s;
}
.menu-row:hover {
  background: rgb(var(--tf-canvas));
}
.sheet-row {
  display: flex;
  align-items: center;
  width: 100%;
  height: 2.75rem;
  padding: 0 0.875rem;
  border-radius: 0.75rem;
  text-align: left;
  font-size: 0.875rem;
  font-weight: 600;
  color: rgb(var(--tf-ink));
  cursor: pointer;
  transition: background-color 0.12s;
}
.sheet-row:hover {
  background: rgb(var(--tf-canvas));
}
</style>
