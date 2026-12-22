<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Copy,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  RefreshCw,
  ShieldCheck,
} from 'lucide-vue-next';
import { showToast } from '@/store';
import { formatNativeError } from '@/i18n/nativeErrors';
import {
  browseAndroidGuideFolder,
  detectAndroidGuidePaths,
  detectDesktopGuidePaths,
  isAndroidNativeApp,
  isDesktopApp,
  openAndroidGuideFolderExternal,
  openDesktopFolder,
  requestAndroidGuideShizuku,
  type DetectedGuidePath,
  type GuidePathCategory,
} from '@/platform/guidePaths';
import { copyToClipboard } from './guideData';

const props = defineProps<{
  categories?: GuidePathCategory[];
  editionFilter?: 'relogic' | 'xindong' | null;
}>();

const { t } = useI18n();
const desktopMode = isDesktopApp();
const androidMode = isAndroidNativeApp();

const loading = ref(false);
const detected = ref<DetectedGuidePath[]>([]);
const shizukuGranted = ref(false);
const shizukuAvailable = ref(false);

const visiblePaths = computed(() => {
  const filtered = detected.value.filter((item) => {
    if (props.categories && props.categories.length > 0 && !props.categories.includes(item.category)) {
      return false;
    }
    if (props.editionFilter === 'xindong' && item.source === 'android-global') return false;
    if (props.editionFilter === 'relogic' && item.source === 'android-xd') return false;
    return true;
  });
  const existing = filtered.filter((item) => item.exists);
  return existing.length > 0 ? existing : filtered;
});

const shouldRender = computed(() => {
  if (desktopMode) return loading.value || visiblePaths.value.length > 0;
  if (androidMode) return true;
  return false;
});

const steamAccountCount = computed(() => {
  const ids = new Set<string>();
  for (const item of visiblePaths.value) {
    if (item.source === 'steam' && item.accountId) ids.add(item.accountId);
  }
  return ids.size;
});

function labelFor(item: DetectedGuidePath): string {
  if (item.source === 'android-global' || item.source === 'android-xd') {
    const editionLabel =
      item.source === 'android-global'
        ? t('guide.detected.sourceGlobal')
        : item.accountId
          ? t('guide.detected.sourceXdAccount', { accountId: item.accountId })
          : t('guide.detected.sourceXd');
    const kindLabel =
      item.category === 'patch'
        ? t('guide.detected.labels.android_patch')
        : t('guide.detected.labels.android_saves');
    return `${editionLabel} · ${kindLabel}`;
  }
  if (item.id.startsWith('steam_cloud_')) {
    const colonIdx = item.id.indexOf(':');
    const baseId = colonIdx >= 0 ? item.id.slice(0, colonIdx) : item.id;
    const baseLabel = t(`guide.detected.labels.${baseId}`);
    if (item.accountId && steamAccountCount.value > 1) {
      return `${baseLabel} (${item.accountId})`;
    }
    return baseLabel;
  }
  return t(`guide.detected.labels.${item.id}`);
}

async function scan() {
  if (!desktopMode && !androidMode) return;
  loading.value = true;
  try {
    if (desktopMode) {
      detected.value = await detectDesktopGuidePaths();
    } else if (androidMode) {
      const res = await detectAndroidGuidePaths();
      shizukuGranted.value = res.granted;
      shizukuAvailable.value = res.installed || res.running;
      detected.value = res.paths;
    }
  } finally {
    loading.value = false;
  }
}

async function handleAuthorizeShizuku() {
  try {
    const ok = await requestAndroidGuideShizuku();
    if (ok) {
      showToast(t('guide.detected.shizukuGranted'));
      await scan();
    } else {
      showToast(t('guide.detected.shizukuFailed'));
    }
  } catch (err) {
    showToast(formatNativeError(err, 'guide.detected.shizukuFailed'));
  }
}

async function handleOpenDesktop(item: DetectedGuidePath) {
  try {
    await openDesktopFolder(item.path);
  } catch (err) {
    showToast(t('guide.detected.openFailed', { detail: formatNativeError(err) }));
  }
}

async function handleBrowseAndroid(item: DetectedGuidePath) {
  try {
    await browseAndroidGuideFolder(item.path);
  } catch (err) {
    showToast(t('guide.detected.openFailed', { detail: formatNativeError(err) }));
  }
}

async function handleOpenAndroidExternal(item: DetectedGuidePath) {
  await copyToClipboard(item.path);
  try {
    const res = await openAndroidGuideFolderExternal(item.path, t('guide.detected.openExternalTitle'));
    if (res.opened) {
      showToast(t('guide.detected.openedExternalSystem'));
    } else {
      showToast(t('guide.detected.openExternalFallback'));
    }
  } catch {
    showToast(t('guide.detected.openExternalFallback'));
  }
}

async function handleCopyPath(path: string) {
  const ok = await copyToClipboard(path);
  showToast(ok ? t('guide.copy.copied', { text: path }) : t('guide.copy.failedShort'));
}

onMounted(() => {
  void scan();
});
</script>

<template>
  <div
    v-if="shouldRender"
    class="rounded-xl bg-info-soft/60 border border-info-border p-3 flex flex-col gap-2"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="text-xs font-bold text-info-foreground flex items-center gap-1.5 min-w-0">
        <FolderOpen class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">
          {{
            desktopMode
              ? t('guide.detected.desktopTitle')
              : shizukuGranted
                ? t('guide.detected.androidTitle')
                : t('guide.detected.androidNeedShizukuTitle')
          }}
        </span>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-card border border-info-border text-info-foreground hover:bg-info-soft text-[11px] font-semibold shrink-0 cursor-pointer transition-colors disabled:opacity-50"
        :disabled="loading"
        :title="t('guide.detected.refresh')"
        @click="scan"
      >
        <RefreshCw class="w-3 h-3" :class="loading ? 'animate-spin' : ''" />
        <span class="hidden sm:inline">{{ t('guide.detected.refresh') }}</span>
      </button>
    </div>

    <!-- Android 未授权 Shizuku 快捷授权 -->
    <div v-if="androidMode && !shizukuGranted" class="flex items-center justify-between gap-2 flex-wrap">
      <span class="text-[11px] text-foreground-soft">
        {{ t('guide.detected.androidNeedShizukuDesc') }}
      </span>
      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold cursor-pointer transition-colors"
          @click="handleAuthorizeShizuku"
        >
          <ShieldCheck class="w-3.5 h-3.5" />
          <span>{{ t('guide.detected.authorizeShizuku') }}</span>
        </button>
        <span v-if="!shizukuAvailable" class="text-[11px] text-muted-foreground">
          shizuku.rikka.app
        </span>
      </div>
    </div>

    <!-- 已识别的目录清单 -->
    <div
      v-if="visiblePaths.length > 0"
      class="rounded-lg bg-card border border-info-border divide-y divide-info-border/60 overflow-hidden"
    >
      <div
        v-for="item in visiblePaths"
        :key="item.id"
        class="px-2.5 py-2 flex flex-col gap-1"
      >
        <div class="flex items-center justify-between gap-1.5 min-w-0">
          <span class="text-xs font-bold text-foreground truncate min-w-0 flex-1" :title="labelFor(item)">{{ labelFor(item) }}</span>

          <div class="flex items-center gap-1 shrink-0">
            <button
              v-if="desktopMode && item.exists"
              type="button"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold cursor-pointer transition-colors"
              @click="handleOpenDesktop(item)"
            >
              <FolderOpen class="w-3 h-3" />
              <span>{{ t('guide.detected.openFolder') }}</span>
            </button>

            <template v-if="androidMode && shizukuGranted">
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold cursor-pointer transition-colors"
                @click="handleBrowseAndroid(item)"
              >
                <FolderSearch class="w-3 h-3" />
                <span>{{ t('guide.detected.browseHere') }}</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-info-border text-info-foreground hover:bg-info-soft text-[11px] font-semibold cursor-pointer transition-colors"
                @click="handleOpenAndroidExternal(item)"
              >
                <ExternalLink class="w-3 h-3" />
                <span>{{ t('guide.detected.openExternal') }}</span>
              </button>
            </template>

            <button
              type="button"
              class="inline-flex items-center justify-center w-6 h-6 rounded-md bg-surface border border-border text-foreground-soft hover:bg-muted cursor-pointer transition-colors"
              :title="t('guide.copy.title')"
              @click="handleCopyPath(item.path)"
            >
              <Copy class="w-3 h-3" />
            </button>
          </div>
        </div>

        <code class="text-[11px] font-mono text-foreground-soft break-all select-text">
          {{ item.path }}
        </code>
      </div>
    </div>
  </div>
</template>
