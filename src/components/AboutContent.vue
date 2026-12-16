<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ExternalLink, Copy, Download, RefreshCw } from 'lucide-vue-next';
import { showToast } from '@/store';
import { copyText } from '@/platform/clipboard';
import { hasNativeLibrary } from '@/platform/saveStorage';
import { checkAppUpdate, resumeAndroidInstall, startInAppUpdate, supportsInAppUpdate, updateState } from '@/platform/updateChecker';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  ANDROID_SIGNING_SHA256,
  CLIENT_DOWNLOADS,
  HAS_DOWNLOAD_MIRROR,
  REPO_URL,
  RELEASES_LATEST_URL,
} from '@/config/downloads';

withDefaults(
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
    <div v-if="showBrand" class="flex items-center justify-between gap-3 flex-wrap pb-3.5 border-b border-[#EADFD9]">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-11 h-11 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex items-center justify-center shrink-0 shadow-2xs">
          <img src="/logo.png" alt="TerraFlora Logo" class="w-8 h-8 object-contain" />
        </div>
        <div class="min-w-0 flex flex-col gap-0.5">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-bold text-[#4A3F3D] tracking-tight">TerraFlora</h2>
            <span class="text-[11px] font-mono text-[#8E807C] px-1.5 py-0.2 rounded bg-[#FFF7F2] border border-[#EADFD9]">
              v{{ appVersion }}
            </span>
          </div>
          <p class="text-[11px] text-[#8E807C] flex items-center gap-1.5 flex-wrap">
            <span>{{ t('common.about.author') }}</span>
            <span
              class="px-1.5 py-0 rounded font-semibold"
              style="background-color: color-mix(in srgb, var(--akihofuyuka-badge-tone) 18%, transparent); color: #4A3F3D; border: 1px solid color-mix(in srgb, var(--akihofuyuka-badge-tone) 45%, transparent);"
            >
              akihofuyuka
            </span>
            <span>{{ t('common.about.openSource') }}</span>
          </p>
        </div>
      </div>

      <a
        :href="REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EADFD9] bg-[#FFF7F2] text-xs font-semibold text-[#739CBF] hover:bg-[#F9D6DB]/40 transition-colors shrink-0 ml-auto sm:ml-0"
      >
        <span>{{ t('common.about.githubRepo') }}</span>
        <ExternalLink class="w-3.5 h-3.5" />
      </a>
    </div>

    <section v-if="showDownloads" class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3123, 15)"></span>
          <span>{{ t('common.about.clientDownloads') }}</span>
        </h3>
        <div class="flex items-center gap-2.5">
          <button
            v-if="isNativeApp"
            type="button"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#EADFD9] bg-[#FFF7F2] hover:bg-[#EFE7E2] text-[11px] font-medium text-[#4A3F3D] transition-colors cursor-pointer disabled:opacity-60"
            :disabled="updateState.checking"
            @click="handleCheckUpdate"
          >
            <RefreshCw :class="['w-3 h-3 text-[#739CBF]', updateState.checking && 'animate-spin']" />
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
            :href="RELEASES_LATEST_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 text-[11px] font-medium text-[#739CBF] hover:underline"
          >
            <span>Releases / SHA256</span>
            <ExternalLink class="w-3 h-3" />
          </a>
        </div>
      </div>

      <div
        v-if="isNativeApp && canSelfUpdate && updateState.hasUpdate && updateState.latestVersion"
        class="px-3 py-2.5 rounded-xl bg-[#F9D6DB]/55 border border-[#E598A3] text-xs text-[#4A3F3D] flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span>
            {{ t('common.about.detectedNewVersion') }} <strong class="font-mono text-[#B84A5A]">v{{ updateState.latestVersion }}</strong> {{ t('common.about.currentVersionSuffix', { version: appVersion }) }}
          </span>
          <div v-if="!updateState.downloading && updateState.phase !== 'need_permission'" class="flex items-center gap-1.5 flex-wrap">
            <button
              v-if="hasMirror"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#739CBF] hover:bg-[#5f87a8] text-white text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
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
                  ? 'bg-white border border-[#EADFD9] text-[#4A3F3D] hover:bg-[#FFF7F2]'
                  : 'bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-2xs'
              ]"
              @click="startInAppUpdate(false)"
            >
              <Download class="w-3 h-3" />
              <span>{{ hasMirror ? t('common.about.githubDirect') : t('common.about.inAppUpdate') }}</span>
            </button>
          </div>
        </div>

        <div v-if="updateState.downloading" class="flex flex-col gap-1">
          <div class="flex items-center justify-between text-[11px] text-[#5E504D]">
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
          <div class="w-full h-1.5 rounded-full bg-white/80 overflow-hidden border border-[#E598A3]/50">
            <div
              class="h-full bg-[#739CBF] transition-all duration-150"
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
          class="flex items-center justify-between gap-2 flex-wrap bg-white/75 border border-[#EADFD9] rounded-lg px-2.5 py-1.5"
        >
          <span class="text-[11px] text-[#5E504D]">
            {{ t('common.about.androidInstallPermissionHint') }}
          </span>
          <button
            type="button"
            class="px-2.5 py-1 rounded-md bg-[#739CBF] hover:bg-[#5f87a8] text-white text-[11px] font-semibold cursor-pointer shrink-0"
            @click="resumeAndroidInstall"
          >
            {{ t('common.about.installNow') }}
          </button>
        </div>

        <p v-if="updateState.installError" class="text-[11px] text-[#B84A5A] font-medium">
          {{ updateState.installError }}
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div
          v-for="item in CLIENT_DOWNLOADS"
          :key="item.id"
          class="bg-[#FFF7F2]/75 border border-[#EADFD9] rounded-xl p-3 flex flex-col gap-2.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-[#4A3F3D]">{{ item.label }}</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-[11px] text-[#8E807C] hover:text-[#4A3F3D] transition-colors cursor-pointer"
              :title="t('common.about.copyDirectLinkTitle')"
              @click="handleCopy(item.mirrorUrl || item.officialUrl, t('common.about.copiedDirectLink', { label: item.label }))"
            >
              <Copy class="w-3 h-3" />
              <span>{{ t('common.about.copyDirectLink') }}</span>
            </button>
          </div>

          <div :class="['grid gap-2', item.mirrorUrl ? 'grid-cols-2' : 'grid-cols-1']">
            <a
              v-if="item.mirrorUrl"
              :href="item.mirrorUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#739CBF] hover:bg-[#5f87a8] text-white text-xs font-semibold transition-colors shadow-2xs"
            >
              <Download class="w-3.5 h-3.5" />
              <span>{{ t('common.about.mirrorDownload') }}</span>
            </a>

            <a
              :href="item.officialUrl"
              target="_blank"
              rel="noopener noreferrer"
              :class="[
                'inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors',
                item.mirrorUrl
                  ? 'border border-[#EADFD9] bg-white hover:bg-[#F9D6DB]/40 text-[#4A3F3D] font-medium'
                  : 'bg-[#739CBF] hover:bg-[#5f87a8] text-white font-semibold shadow-2xs'
              ]"
            >
              <Download v-if="!item.mirrorUrl" class="w-3.5 h-3.5" />
              <span>{{ t('common.about.githubDownload') }}</span>
              <ExternalLink v-if="item.mirrorUrl" class="w-3 h-3 text-[#8E807C]" />
            </a>
          </div>
        </div>
      </div>

      <div
        v-if="signingFingerprint"
        class="bg-[#FFF7F2]/75 border border-[#EADFD9] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
      >
        <span class="text-[#8E807C] truncate">
          {{ t('common.about.androidSigningLabel') }}<code class="font-mono text-[#4A3F3D]">{{ signingFingerprint }}</code>
        </span>
        <button
          type="button"
          class="shrink-0 text-[#739CBF] hover:underline font-medium cursor-pointer"
          @click="handleCopy(signingFingerprint, t('common.about.copiedSigning'))"
        >
          {{ t('common.actions.copy') }}
        </button>
      </div>
    </section>

    <section class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-3.5 flex flex-col gap-2 text-xs leading-relaxed">
      <h3 v-if="showBrand" class="font-bold text-[#4A3F3D] mb-0.5">{{ t('common.about.noticeHeading') }}</h3>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(3099, 15)"></span>
        <p class="min-w-0 text-[#5E504D]">
          <strong class="text-[#B84A5A]">{{ t('common.about.noticeBackupTitle') }}</strong> {{ t('common.about.noticeBackupMid') }}
          <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.plr</code> /
          <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.wld</code>
          {{ t('common.about.noticeBackupSuffix') }} <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.bak</code>{{ t('common.about.noticeBackupEnd') }}
        </p>
      </div>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(544, 15)"></span>
        <p class="min-w-0 text-[#8E807C]">
          <strong class="text-[#4A3F3D]">{{ t('common.about.noticeRiskTitle') }}</strong> {{ t('common.about.noticeRiskBody') }}
        </p>
      </div>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(156, 15)"></span>
        <p class="min-w-0 text-[#8E807C]">
          <strong class="text-[#2F658D]">{{ t('common.about.noticeLocalTitle') }}</strong> {{ t('common.about.noticeLocalBody') }}
        </p>
      </div>
    </section>

    <footer class="pt-3 border-t border-[#EADFD9]/70 text-[11px] text-[#8E807C] leading-relaxed flex flex-col gap-1">
      <p v-if="showCredits">
        {{ t('common.about.credits') }}
      </p>
      <p>
        {{ t('common.about.disclaimer') }}
      </p>
    </footer>
  </div>
</template>
