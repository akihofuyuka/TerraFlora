<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Capacitor } from '@capacitor/core';
import {
  store,
  initData,
  loadPlrFile,
  createNewPlayer,
  deselectSlot,
  savePlrToDisk,
  saveWldToDisk,
  getActiveGameFileAction,
  isAnyGameFileModified,
  setActiveTool,
  requestClosePlrFile,
  requestCloseWldFile,
  confirmUnsavedLeave,
  cancelUnsavedLeave,
  leaveAboutTool,
  openLookupTool,
  leaveLookupTool,
  showToast,
} from '@/store';
import { exitAndroidApp } from '@/platform/androidAdapter';
import { autoCheckAppUpdate } from '@/platform/updateChecker';
import TopBar from '@/components/TopBar.vue';
import TabNav from '@/components/TabNav.vue';
import InventoryView from '@/components/InventoryView.vue';
import EquipmentView from '@/components/EquipmentView.vue';
import CharacterView from '@/components/CharacterView.vue';
import BuffView from '@/components/BuffView.vue';
import ResearchView from '@/components/ResearchView.vue';
import SlotEditorPanel from '@/components/SlotEditorPanel.vue';
import BackupNoticeModal from '@/components/BackupNoticeModal.vue';
import ErrorModal from '@/components/ErrorModal.vue';
import IncomingSaveModal from '@/components/IncomingSaveModal.vue';
import AndroidFolderPickerModal from '@/components/AndroidFolderPickerModal.vue';
import WebSavePathHint from '@/components/WebSavePathHint.vue';
import { androidBrowserState, resolveAndroidShizukuBrowser } from '@/platform/androidBrowser';
import {
  consumePendingIncoming,
  discardIncoming,
  hasNativeLibrary,
  hasNativeWriteBack,
  type IncomingSaveInfo,
} from '@/platform/saveStorage';

const AboutView = defineAsyncComponent(() => import('@/components/AboutView.vue'));
const SettingsView = defineAsyncComponent(() => import('@/components/SettingsView.vue'));
const WorldView = defineAsyncComponent(() => import('@/components/world/WorldView.vue'));
const PixelArtView = defineAsyncComponent(() => import('@/components/pixelart/PixelArtView.vue'));
const GameView = defineAsyncComponent(() => import('@/components/game/GameView.vue'));
const LookupView = defineAsyncComponent(() => import('@/components/lookup/LookupView.vue'));
const GuideView = defineAsyncComponent(() => import('@/components/guide/GuideView.vue'));
const PlayerSelectScreen = defineAsyncComponent(() => import('@/components/player/PlayerSelectScreen.vue'));
import AppModal, { closeTopModal, hasOpenModal } from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { getItemSpriteStyle } from '@/utils/sprite';
import { useTabTransitionClass } from '@/utils/motion';

const { t } = useI18n();
const playerTabAnimClass = useTabTransitionClass(
  ['character', 'inventory', 'equipment', 'buff', 'research', 'about'] as const,
  () => store.activeTab
);
const fileInputRef = ref<HTMLInputElement | null>(null);
const isMobile = ref(false);
const desktop = hasNativeLibrary();
const nativeWriteBack = hasNativeWriteBack();
const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
const incomingSave = ref<IncomingSaveInfo | null>(null);

async function checkPendingIncomingSave() {
  if (!isAndroidNative) return;
  try {
    const res = await consumePendingIncoming();
    if (res.error) {
      showToast(res.error, 4000);
      return;
    }
    if (res.hasPending && res.info) {
      if (incomingSave.value && incomingSave.value.id !== res.info.id) {
        void discardIncoming(incomingSave.value.id);
      }
      incomingSave.value = res.info;
    }
  } catch {
  }
}

function checkMobile() {
  isMobile.value = window.innerWidth < 768;
}

function onKeyDown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
    if (e.repeat || hasOpenModal()) return;
    e.preventDefault();
    openLookupTool();
    return;
  }
  if (!nativeWriteBack || store.isLoading) return;
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  if (e.key.toLowerCase() !== 's') return;
  if (store.activeTool === 'plr' && store.player) {
    e.preventDefault();
    savePlrToDisk();
  } else if (store.activeTool === 'wld' && store.worldFile && store.worldData) {
    e.preventDefault();
    saveWldToDisk();
  } else if (store.activeTool === 'game') {
    const action = getActiveGameFileAction();
    if (action?.canWriteBack) {
      e.preventDefault();
      action.save();
    }
  }
}

let lastBackAt = 0;

function onBeforeUnload(e: BeforeUnloadEvent) {
  const dirty = Boolean(
    (store.player && store.isModified) ||
    (store.worldFile && store.worldModified) ||
    isAnyGameFileModified()
  );
  if (!dirty) return;
  e.preventDefault();
  e.returnValue = '';
}

function onAndroidBack() {
  if (closeTopModal()) return;
  if (store.activeTool === 'about') {
    leaveAboutTool();
    return;
  }
  if (store.activeTool === 'lookup' && store.lookupReturnTool) {
    leaveLookupTool();
    return;
  }
  if (store.activeTool === 'plr' && store.player) {
    requestClosePlrFile();
    return;
  }
  if (store.activeTool === 'wld' && store.worldFile) {
    requestCloseWldFile();
    return;
  }
  const now = Date.now();
  if (now - lastBackAt < 2000) {
    exitAndroidApp();
    return;
  }
  lastBackAt = now;
  showToast(t('common.app.pressBackAgainToExit'), 2000);
}

const isDesktopNative = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function onDesktopExternalLinkClick(e: MouseEvent) {
  const anchor = (e.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null;
  if (!anchor) return;
  const href = anchor.getAttribute('href') || '';
  if (!/^https?:\/\//i.test(href)) return;
  e.preventDefault();
  void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('open_external_url', { url: href }))
    .catch((err: any) => showToast(err?.message || t('common.app.openExternalFailed')));
}

onMounted(() => {
  initData().then(() => {
    void autoCheckAppUpdate();
  });
  checkMobile();
  window.addEventListener('resize', checkMobile);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('terraflora-back', onAndroidBack);
  if (isDesktopNative) {
    document.addEventListener('click', onDesktopExternalLinkClick);
  }
  if (isAndroidNative) {
    window.addEventListener('terraflora-incoming-save', checkPendingIncomingSave);
    void checkPendingIncomingSave();
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('beforeunload', onBeforeUnload);
  window.removeEventListener('terraflora-back', onAndroidBack);
  if (isDesktopNative) {
    document.removeEventListener('click', onDesktopExternalLinkClick);
  }
  if (isAndroidNative) {
    window.removeEventListener('terraflora-incoming-save', checkPendingIncomingSave);
  }
});

const isMobileDrawerOpen = computed({
  get: () => store.activeTool === 'plr' && isMobile.value && store.selectedSlot !== null,
  set: (val: boolean) => {
    if (!val && isMobile.value) {
      deselectSlot();
    }
  },
});

function triggerUpload() {
  fileInputRef.value?.click();
}

function onFileSelected(e: Event) {
  const target = e.target as HTMLInputElement;
  if (target.files && target.files.length > 0) {
    loadPlrFile(target.files[0]);
    target.value = '';
  }
}
</script>

<template>
  <div class="min-h-screen text-foreground flex flex-col font-sans select-none" style="background-color: var(--radix-sakura-canvas);">
    <!-- 顶部全局导航栏 -->
    <TopBar />

    <!-- 地图存档工具 -->
    <main v-if="store.activeTool === 'wld'" class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
      <WorldView />
    </main>

    <!-- 像素画选色工具（KeepAlive 保留图片与画布状态） -->
    <main
      v-show="store.activeTool === 'pixelart'"
      :class="['max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col', store.activeTool === 'pixelart' && 'tf-view-enter']"
    >
      <KeepAlive>
        <PixelArtView v-if="store.activeTool === 'pixelart'" />
      </KeepAlive>
    </main>

    <!-- 游戏配置（config.json / 秘密种子 / 根目录管理） -->
    <main v-if="store.activeTool === 'game'" class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
      <GameView />
    </main>

    <!-- 离线全局速查（TShock 指令/权限 + 泰拉瑞亚 ID，KeepAlive 保留查询状态） -->
    <main
      v-show="store.activeTool === 'lookup'"
      :class="['max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col', store.activeTool === 'lookup' && 'tf-view-enter']"
    >
      <KeepAlive>
        <LookupView v-if="store.activeTool === 'lookup'" />
      </KeepAlive>
    </main>

    <!-- 存档寻找向导 -->
    <main v-if="store.activeTool === 'guide'" class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
      <GuideView />
    </main>

    <!-- 设置页（常规、备份与恢复、关于） -->
    <main v-if="store.activeTool === 'about'" class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
      <SettingsView />
    </main>

    <!-- 角色存档编辑：已载入角色时的功能界面 -->
    <template v-if="store.activeTool === 'plr' && store.player">
      <!-- 页面主体容器 (桌面端居中 max-w-6xl) -->
      <div class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
        <!-- 桌面端与移动端双栏响应式网格 -->
        <div class="flex flex-col md:flex-row md:items-start gap-4 lg:gap-6 flex-1">
          <!-- 左侧主要展示区 (~65% 宽) -->
          <div class="flex-1 min-w-0 flex flex-col gap-3">
            <!-- 视图 Tab 切换 -->
            <TabNav />

            <!-- 选中的视图内容 -->
            <main :key="store.activeTab" :class="['flex-1', playerTabAnimClass]">
              <InventoryView v-if="store.activeTab === 'inventory'" />
              <EquipmentView v-else-if="store.activeTab === 'equipment'" />
              <CharacterView v-else-if="store.activeTab === 'character'" />
              <BuffView v-else-if="store.activeTab === 'buff'" />
              <ResearchView v-else-if="store.activeTab === 'research'" />
              <AboutView v-else-if="store.activeTab === 'about'" />
            </main>
          </div>

          <!-- 桌面端右侧常驻粘性面板 (~35% 宽，sticky top-20，仅在 md: 及以上显示) -->
          <!-- 定高而非 max-h：让内部物品库列表能按剩余空间收缩，避免内容超高被裁切 -->
          <aside class="hidden md:block w-80 lg:w-96 shrink-0 sticky top-20 self-start h-[calc(100vh-6rem)]">
            <SlotEditorPanel />
          </aside>
        </div>
      </div>

      <!-- 移动端物品编辑面板 -->
      <AppModal
        :open="isMobileDrawerOpen"
        variant="sheet"
        :show-close="false"
        max-width-class="max-w-lg"
        panel-class="h-[90dvh] max-h-[92dvh]"
        body-class="p-2.5 flex-1 min-h-0 flex flex-col overflow-hidden pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
        z-index-class="z-[60]"
        @close="deselectSlot"
      >
        <SlotEditorPanel :is-drawer="true" @close="deselectSlot" />
      </AppModal>
    </template>

    <!-- 角色存档编辑：未载入时的迎宾引导界面 -->
    <main v-else-if="store.activeTool === 'plr'" class="tf-view-enter max-w-6xl w-full mx-auto p-3 md:p-6 flex-1 flex flex-col">
      <PlayerSelectScreen v-if="desktop" />
      <div v-else class="max-w-xl w-full mx-auto flex flex-col gap-3.5">
        <div class="bg-card rounded-2xl border border-border shadow-sm p-5 md:p-6 text-center flex flex-col gap-4">
          <input
            ref="fileInputRef"
            type="file"
            accept=".plr, application/octet-stream, application/*"
            class="hidden"
            @change="onFileSelected"
          />

          <div
            class="border-2 border-dashed border-primary/60 bg-background hover:bg-secondary/40 rounded-xl p-6 flex flex-col items-center gap-2 cursor-pointer transition-colors"
            @click="triggerUpload"
          >
            <div :style="getItemSpriteStyle(48, 32)"></div>
            <span class="text-xs font-bold text-primary">{{ t('common.app.dropOrClickPlr') }}</span>
          </div>

          <div class="flex items-center gap-2 my-0.5">
            <div class="h-px bg-border flex-1"></div>
            <span class="text-[11px] text-muted-foreground">{{ t('common.app.or') }}</span>
            <div class="h-px bg-border flex-1"></div>
          </div>

          <Button
            variant="outline"
            class="w-full h-9 text-xs font-semibold bg-card text-primary border border-dashed border-info-border hover:bg-info-soft flex items-center justify-center gap-2"
            @click="createNewPlayer('Player', 'relogic')"
          >
            <span :style="getItemSpriteStyle(3507, 16)"></span>
            <span>{{ t('common.app.createNewPlayer') }}</span>
          </Button>

          <WebSavePathHint kind="Players" @open-guide="setActiveTool('guide')" />
        </div>
      </div>
    </main>

    <!-- 拖拽幽灵预览 -->
    <div
      v-if="store.dragState.isDragging && store.dragState.item"
      :class="[
        'fixed pointer-events-none z-50 flex items-center justify-center rounded-xl bg-card/95 border-2 border-primary shadow-2xl transition-transform duration-75',
        store.dragState.isTouch
          ? '-translate-x-1/2 -translate-y-[135%] w-14 h-14 scale-110'
          : '-translate-x-1/2 -translate-y-1/2 w-12 h-12 scale-105'
      ]"
      :style="{ left: `${store.dragState.x}px`, top: `${store.dragState.y}px` }"
    >
      <div
        :style="{
          ...getItemSpriteStyle(store.dragState.item.id, store.dragState.isTouch ? 40 : 36),
        }"
        class="drop-shadow-sm"
      ></div>
      <span
        v-if="store.dragState.item.stack > 1"
        class="absolute bottom-1 right-1 text-[11px] font-black text-foreground leading-none drop-shadow-[0_1px_1px_rgba(255,255,255,0.95)]"
      >
        {{ store.dragState.item.stack }}
      </span>
    </div>

    <!-- 全局 Toast 提示（置于所有弹窗与菜单之上） -->
    <Teleport to="body">
      <transition name="toast-fade">
        <div
          v-if="store.toastMessage"
          class="fixed bottom-6 left-1/2 -translate-x-1/2 bg-foreground/95 text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-lg z-[200] backdrop-blur-xs pointer-events-none"
        >
          {{ store.toastMessage }}
        </div>
      </transition>
    </Teleport>

    <!-- 加载遮罩 -->
    <transition name="fade">
      <div
        v-if="store.isLoading"
        class="fixed inset-0 bg-background/75 backdrop-blur-xs z-50 flex flex-col items-center justify-center gap-3 text-xs font-semibold text-foreground"
      >
        <div class="w-8 h-8 border-3 border-border border-t-primary rounded-full animate-spin"></div>
        <span>{{ t('common.app.processingSave') }}</span>
      </div>
    </transition>

    <!-- 首次访问/手动调起的备份与安全须知弹窗 -->
    <BackupNoticeModal />
    <ErrorModal />
    <IncomingSaveModal :incoming="incomingSave" @close="incomingSave = null" />
    <AndroidFolderPickerModal
      :open="androidBrowserState.open"
      :kind="androidBrowserState.kind"
      :mode="androidBrowserState.mode"
      :initial-path="androidBrowserState.initialPath"
      :extensions="androidBrowserState.extensions"
      :title="androidBrowserState.title"
      @close="resolveAndroidShizukuBrowser({ type: 'cancelled' })"
      @select="(path) => resolveAndroidShizukuBrowser({ type: 'folder', path })"
      @select-files="(files) => resolveAndroidShizukuBrowser({ type: 'files', files })"
      @fallback-saf="resolveAndroidShizukuBrowser({ type: 'fallbackSaf' })"
    />

    <AppModal
      :open="Boolean(store.unsavedConfirm)"
      :title="t('common.app.unsavedTitle')"
      max-width-class="max-w-sm"
      z-index-class="z-[85]"
      @close="cancelUnsavedLeave"
    >
      <div class="p-4 flex flex-col gap-3 text-xs">
        <p class="text-foreground leading-relaxed">{{ store.unsavedConfirm?.message }}</p>
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            size="xs"
            class="h-8 md:h-7 border-border bg-card text-foreground"
            @click="cancelUnsavedLeave"
          >
            {{ t('common.app.continueEditing') }}
          </Button>
          <Button
            size="xs"
            class="h-8 md:h-7 bg-danger-foreground hover:bg-[#9f3b4a] text-white font-semibold"
            @click="confirmUnsavedLeave"
          >
            {{ t('common.app.discardAndBack') }}
          </Button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
