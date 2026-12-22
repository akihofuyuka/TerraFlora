<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Copy, Download, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-vue-next';
import { showToast } from '@/store';
import { copyText } from '@/platform/clipboard';
import { hasNativeLibrary } from '@/platform/saveStorage';
import {
  checkAppUpdate,
  resumeAndroidInstall,
  startInAppUpdate,
  supportsInAppUpdate,
  updateState,
} from '@/platform/updateChecker';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  ANDROID_SIGNING_SHA256,
  CLIENT_DOWNLOADS,
  HAS_DOWNLOAD_MIRROR,
  REPO_URL,
  RELEASES_LATEST_URL,
} from '@/config/downloads';

const props = withDefaults(
  defineProps<{
    showBrand?: boolean;
    showDownloads?: boolean;
    showCredits?: boolean;
  }>(),
  {
    showBrand: false,
    showDownloads: true,
    showCredits: true,
  }
);

const { t } = useI18n();
const appVersion = __APP_VERSION__;
const isNativeApp = hasNativeLibrary();
const canSelfUpdate = supportsInAppUpdate();
const hasMirror = HAS_DOWNLOAD_MIRROR;
const signingFingerprint = ANDROID_SIGNING_SHA256.trim();

// 客户端内默认折叠“其他平台下载”和“使用须知”，网页端默认展开下载
const downloadsOpen = ref(!isNativeApp);
const noticeOpen = ref(!props.showBrand);

function formatUpdateBytes(bytes: number): string {
  return `${(Math.max(0, bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

async function handleCopy(text: string, message: string) {
  const ok = await copyText(text, 'TerraFlora');
  showToast(ok ? message : t('common.about.copyFailed'));
}

async function handleCheckUpdate() {
  if (updateState.checking) {
    showToast(t('common.about.checkingUpdateToast'));
    return;
  }
  const res = await checkAppUpdate();
  if (res.error) {
    showToast(res.error);
  } else if (res.hasUpdate) {
    showToast(t('common.about.newVersionToast', { version: res.latestVersion }));
  } else if (res.latestVersion) {
    showToast(t('common.about.upToDateToast', { version: appVersion }));
  } else {
    showToast(t('errors.update.fetchLatestFailed'));
  }
}
</script>

<template>
  <div class="flex flex-col gap-4 select-none">
    <!-- 顶部品牌与快捷操作 -->
    <div v-if="showBrand" class="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-border">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-11 h-11 rounded-xl bg-background border border-border flex items-center justify-center shrink-0">
          <img src="/logo.png" alt="TerraFlora Logo" class="w-8 h-8 object-contain" />
        </div>
        <div class="min-w-0 flex flex-col gap-0.5">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-bold text-foreground tracking-tight">TerraFlora</h2>
            <span class="text-[11px] font-mono text-muted-foreground px-1.5 rounded bg-background border border-border">
              v{{ appVersion }}
            </span>
          </div>
          <p class="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <span>{{ t('common.about.author') }}</span>
            <span
              class="px-1.5 rounded font-semibold"
              style="background-color: color-mix(in srgb, var(--akihofuyuka-badge-tone) 18%, transparent); color: rgb(var(--tf-ink)); border: 1px solid color-mix(in srgb, var(--akihofuyuka-badge-tone) 45%, transparent);"
            >
              akihofuyuka
            </span>
            <span>{{ t('common.about.openSource') }}</span>
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <button
          v-if="isNativeApp"
          type="button"
          class="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-info-border bg-info-soft hover:bg-info-hover text-xs font-semibold text-info-foreground transition-colors cursor-pointer disabled:opacity-60"
          :disabled="updateState.checking"
          @click="handleCheckUpdate"
        >
          <RefreshCw :class="['w-3.5 h-3.5', updateState.checking && 'animate-spin']" />
          <span>
            {{
              updateState.checking
                ? t('common.about.checking')
                : updateState.hasUpdate
                  ? t('common.about.newVersionShort', { version: updateState.latestVersion })
                  : updateState.checkedAt > 0 && !updateState.error
                    ? t('common.about.upToDate')
                    : t('common.about.checkUpdate')
            }}
          </span>
        </button>
        <a
          :href="REPO_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-background text-xs font-medium text-foreground transition-colors"
        >
          <span>GitHub</span>
          <ExternalLink class="w-3 h-3 text-muted-foreground" />
        </a>
        <a
          :href="RELEASES_LATEST_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-background text-xs font-medium text-foreground transition-colors"
        >
          <span>Releases</span>
          <ExternalLink class="w-3 h-3 text-muted-foreground" />
        </a>
      </div>
    </div>

    <!-- 应用内更新提示条 -->
    <div
      v-if="showDownloads && isNativeApp && canSelfUpdate && updateState.hasUpdate && updateState.latestVersion"
      class="px-3.5 py-2.5 rounded-xl bg-secondary/55 border border-highlight text-xs text-foreground flex flex-col gap-2"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span>
          {{ t('common.about.detectedNewVersion') }}
          <strong class="font-mono text-danger-foreground">v{{ updateState.latestVersion }}</strong>
        </span>
        <div v-if="!updateState.downloading && updateState.phase !== 'need_permission'" class="flex items-center gap-1.5 flex-wrap">
          <button
            v-if="hasMirror"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold transition-colors cursor-pointer"
            @click="startInAppUpdate(true)"
          >
            <Download class="w-3 h-3" />
            <span>{{ t('common.about.inAppUpdateMirror') }}</span>
          </button>
          <button
            type="button"
            :class="[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
              hasMirror
                ? 'bg-card border border-border text-foreground hover:bg-background'
                : 'bg-primary hover:bg-primary-hover text-white'
            ]"
            @click="startInAppUpdate(false)"
          >
            <Download class="w-3 h-3" />
            <span>{{ hasMirror ? t('common.about.githubDirect') : t('common.about.inAppUpdate') }}</span>
          </button>
        </div>
      </div>

      <div v-if="updateState.downloading" class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[11px] text-foreground-soft">
          <span>
            <template v-if="updateState.phase === 'checksum'">{{ t('common.about.phaseChecksum') }}</template>
            <template v-else-if="updateState.phase === 'verifying'">{{ t('common.about.phaseVerifying') }}</template>
            <template v-else-if="updateState.phase === 'installing'">{{ t('common.about.phaseInstalling') }}</template>
            <template v-else>
              {{ t('common.about.phaseDownloading', { percent: updateState.totalBytes > 0 ? `${updateState.progressPercent}%` : '' }).trim() }}
            </template>
          </span>
          <span v-if="updateState.downloadedBytes > 0" class="font-mono">
            {{ formatUpdateBytes(updateState.downloadedBytes) }}<template v-if="updateState.totalBytes > 0"> / {{ formatUpdateBytes(updateState.totalBytes) }}</template>
          </span>
        </div>
        <div class="w-full h-1.5 rounded-full bg-card/80 overflow-hidden border border-highlight/50">
          <div
            class="h-full bg-primary transition-all duration-150"
            :style="{
              width: updateState.phase === 'checksum'
                ? '12%'
                : updateState.phase === 'verifying' || updateState.phase === 'installing'
                  ? '100%'
                  : `${updateState.totalBytes > 0 ? updateState.progressPercent : 35}%`
            }"
          ></div>
        </div>
      </div>

      <div
        v-else-if="updateState.phase === 'need_permission'"
        class="flex items-center justify-between gap-2 flex-wrap bg-card/75 border border-border rounded-lg px-2.5 py-1.5"
      >
        <span class="text-[11px] text-foreground-soft">{{ t('common.about.androidInstallPermissionHint') }}</span>
        <button
          type="button"
          class="px-2.5 py-1 rounded-md bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold cursor-pointer shrink-0"
          @click="resumeAndroidInstall"
        >
          {{ t('common.about.installNow') }}
        </button>
      </div>

      <p v-if="updateState.installError" class="text-[11px] text-danger-foreground font-medium">
        {{ updateState.installError }}
      </p>
    </div>

    <!-- 折叠列表区（客户端下载 + 使用须知） -->
    <div v-if="showBrand" class="flex flex-col divide-y divide-border rounded-xl border border-border bg-background/40 overflow-hidden">
      <!-- 客户端下载 -->
      <section v-if="showDownloads">
        <button
          type="button"
          class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-background transition-colors cursor-pointer"
          @click="downloadsOpen = !downloadsOpen"
        >
          <span class="flex items-center gap-2">
            <Download class="w-3.5 h-3.5 text-primary" />
            <span>{{ t('common.about.clientDownloads') }}</span>
          </span>
          <ChevronRight :class="['w-3.5 h-3.5 text-muted-foreground transition-transform duration-150', downloadsOpen && 'rotate-90']" />
        </button>

        <div v-if="downloadsOpen" class="px-3.5 pb-3.5 pt-1 flex flex-col gap-2.5 bg-card border-t border-border/60">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
            <div
              v-for="item in CLIENT_DOWNLOADS"
              :key="item.id"
              class="bg-background/60 border border-border rounded-lg px-3 py-2 flex items-center justify-between gap-2"
            >
              <span class="text-xs font-semibold text-foreground truncate">{{ item.label }}</span>
              <div class="flex items-center gap-1.5 shrink-0">
                <a
                  v-if="item.mirrorUrl"
                  :href="item.mirrorUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-2 py-1 rounded-md bg-primary hover:bg-primary-hover text-white text-[11px] font-semibold transition-colors"
                >
                  {{ t('common.about.mirrorDownload') }}
                </a>
                <a
                  :href="item.officialUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-2 py-1 rounded-md border border-border bg-card hover:bg-background text-foreground text-[11px] font-medium transition-colors"
                >
                  GitHub
                </a>
                <button
                  type="button"
                  class="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  :title="t('common.about.copyDirectLinkTitle')"
                  @click="handleCopy(item.mirrorUrl || item.officialUrl, t('common.about.copiedDirectLink', { label: item.label }))"
                >
                  <Copy class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="signingFingerprint"
            class="bg-surface border border-border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
          >
            <span class="text-muted-foreground truncate">
              {{ t('common.about.androidSigningLabel') }}<code class="font-mono text-foreground">{{ signingFingerprint }}</code>
            </span>
            <button
              type="button"
              class="shrink-0 text-primary hover:underline font-medium cursor-pointer"
              @click="handleCopy(signingFingerprint, t('common.about.copiedSigning'))"
            >
              {{ t('common.actions.copy') }}
            </button>
          </div>
        </div>
      </section>

      <!-- 使用须知 -->
      <section>
        <button
          type="button"
          class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-background transition-colors cursor-pointer"
          @click="noticeOpen = !noticeOpen"
        >
          <span class="flex items-center gap-2">
            <ShieldAlert class="w-3.5 h-3.5 text-primary" />
            <span>{{ t('common.about.noticeHeading') }}</span>
          </span>
          <ChevronRight :class="['w-3.5 h-3.5 text-muted-foreground transition-transform duration-150', noticeOpen && 'rotate-90']" />
        </button>

        <div v-if="noticeOpen" class="px-3.5 pb-3.5 pt-2.5 flex flex-col gap-2 text-xs leading-relaxed bg-card border-t border-border/60">
          <div class="flex items-start gap-2">
            <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(3099, 15)"></span>
            <p class="min-w-0 text-foreground-soft">
              <strong class="text-danger-foreground">{{ t('common.about.noticeBackupTitle') }}</strong> {{ t('common.about.noticeBackupMid') }}
              <code class="px-1 bg-surface rounded border border-border font-mono text-[11px]">.plr</code> /
              <code class="px-1 bg-surface rounded border border-border font-mono text-[11px]">.wld</code>
              {{ t('common.about.noticeBackupSuffix') }} <code class="px-1 bg-surface rounded border border-border font-mono text-[11px]">.bak</code>{{ t('common.about.noticeBackupEnd') }}
            </p>
          </div>
          <div class="flex items-start gap-2">
            <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(544, 15)"></span>
            <p class="min-w-0 text-muted-foreground">
              <strong class="text-foreground">{{ t('common.about.noticeRiskTitle') }}</strong> {{ t('common.about.noticeRiskBody') }}
            </p>
          </div>
          <div class="flex items-start gap-2">
            <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(156, 15)"></span>
            <p class="min-w-0 text-muted-foreground">
              <strong class="text-info-foreground">{{ t('common.about.noticeLocalTitle') }}</strong> {{ t('common.about.noticeLocalBody') }}
            </p>
          </div>
        </div>
      </section>
    </div>

    <!-- 首次启动弹窗模式（showBrand=false）：直接展示须知 -->
    <section v-else class="bg-background border border-border rounded-xl p-3.5 flex flex-col gap-2 text-xs leading-relaxed">
      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(3099, 15)"></span>
        <p class="min-w-0 text-foreground-soft">
          <strong class="text-danger-foreground">{{ t('common.about.noticeBackupTitle') }}</strong> {{ t('common.about.noticeBackupMid') }}
          <code class="px-1 bg-card rounded border border-border font-mono text-[11px]">.plr</code> /
          <code class="px-1 bg-card rounded border border-border font-mono text-[11px]">.wld</code>
          {{ t('common.about.noticeBackupSuffix') }} <code class="px-1 bg-card rounded border border-border font-mono text-[11px]">.bak</code>{{ t('common.about.noticeBackupEnd') }}
        </p>
      </div>
      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(544, 15)"></span>
        <p class="min-w-0 text-muted-foreground">
          <strong class="text-foreground">{{ t('common.about.noticeRiskTitle') }}</strong> {{ t('common.about.noticeRiskBody') }}
        </p>
      </div>
      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(156, 15)"></span>
        <p class="min-w-0 text-muted-foreground">
          <strong class="text-info-foreground">{{ t('common.about.noticeLocalTitle') }}</strong> {{ t('common.about.noticeLocalBody') }}
        </p>
      </div>
    </section>

    <footer class="text-[11px] text-muted-foreground leading-relaxed flex flex-col gap-1">
      <p v-if="showCredits">{{ t('common.about.credits') }}</p>
      <p>{{ t('common.about.disclaimer') }}</p>
    </footer>
  </div>
</template>
