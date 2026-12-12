<script setup lang="ts">
import { ExternalLink, Copy, Download, RefreshCw } from 'lucide-vue-next';
import { showToast } from '@/store';
import { copyText } from '@/platform/clipboard';
import { hasNativeLibrary } from '@/platform/saveStorage';
import { checkAppUpdate, resumeAndroidInstall, startInAppUpdate, updateState } from '@/platform/updateChecker';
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

const appVersion = __APP_VERSION__;
const isNativeApp = hasNativeLibrary();
const hasMirror = HAS_DOWNLOAD_MIRROR;
const signingFingerprint = ANDROID_SIGNING_SHA256.trim();

function formatUpdateBytes(bytes: number): string {
  return `${(Math.max(0, bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

async function handleCopy(text: string, message: string) {
  const ok = await copyText(text, 'TerraFlora');
  showToast(ok ? message : '复制失败，请手动复制');
}

async function handleCheckUpdate() {
  if (updateState.checking) {
    showToast('正在检查更新，请稍候');
    return;
  }
  const res = await checkAppUpdate();
  if (res.error) {
    showToast(res.error);
  } else if (res.hasUpdate) {
    showToast(`发现新版本 v${res.latestVersion}`);
  } else if (res.latestVersion) {
    showToast(`当前已是最新版本 v${appVersion}`);
  } else {
    showToast('未能获取最新版本信息');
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
            <span>作者</span>
            <span
              class="px-1.5 py-0 rounded font-semibold"
              style="background-color: color-mix(in srgb, var(--akihofuyuka-badge-tone) 18%, transparent); color: #4A3F3D; border: 1px solid color-mix(in srgb, var(--akihofuyuka-badge-tone) 45%, transparent);"
            >
              akihofuyuka
            </span>
            <span>· AGPL-3.0 开源</span>
          </p>
        </div>
      </div>

      <a
        :href="REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EADFD9] bg-[#FFF7F2] text-xs font-semibold text-[#739CBF] hover:bg-[#F9D6DB]/40 transition-colors shrink-0 ml-auto sm:ml-0"
      >
        <span>GitHub 仓库</span>
        <ExternalLink class="w-3.5 h-3.5" />
      </a>
    </div>

    <section v-if="showDownloads" class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h3 class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3123, 15)"></span>
          <span>客户端下载</span>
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
                  ? '检查中...'
                  : updateState.hasUpdate
                    ? `新版本 v${updateState.latestVersion}`
                    : updateState.checkedAt > 0 && !updateState.error
                      ? '已是最新'
                      : '检查更新'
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
        v-if="isNativeApp && updateState.hasUpdate && updateState.latestVersion"
        class="px-3 py-2.5 rounded-xl bg-[#F9D6DB]/55 border border-[#E598A3] text-xs text-[#4A3F3D] flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span>
            检测到新版本 <strong class="font-mono text-[#B84A5A]">v{{ updateState.latestVersion }}</strong>（当前 v{{ appVersion }}）
          </span>
          <div v-if="!updateState.downloading && updateState.phase !== 'need_permission'" class="flex items-center gap-1.5 flex-wrap">
            <button
              v-if="hasMirror"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#739CBF] hover:bg-[#5f87a8] text-white text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
              @click="startInAppUpdate(true)"
            >
              <Download class="w-3 h-3" />
              <span>应用内更新 (加速)</span>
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
              <span>{{ hasMirror ? 'GitHub 直连' : '应用内更新' }}</span>
            </button>
          </div>
        </div>

        <div v-if="updateState.downloading" class="flex flex-col gap-1">
          <div class="flex items-center justify-between text-[11px] text-[#5E504D]">
            <span>
              <template v-if="updateState.phase === 'checksum'">正在获取并核对版本校验摘要…</template>
              <template v-else-if="updateState.phase === 'verifying'">正在校验文件完整性…</template>
              <template v-else-if="updateState.phase === 'installing'">正在启动安装与重启…</template>
              <template v-else>
                正在下载更新 {{ updateState.totalBytes > 0 ? `${updateState.progressPercent}%` : '' }}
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
            新版本安装包已就绪，请在系统设置中允许「安装未知应用」后点击安装。
          </span>
          <button
            type="button"
            class="px-2.5 py-1 rounded-md bg-[#739CBF] hover:bg-[#5f87a8] text-white text-[11px] font-semibold cursor-pointer shrink-0"
            @click="resumeAndroidInstall"
          >
            立即安装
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
              title="复制下载直链"
              @click="handleCopy(item.mirrorUrl || item.officialUrl, `已复制 ${item.label} 下载直链`)"
            >
              <Copy class="w-3 h-3" />
              <span>复制直链</span>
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
              <span>加速下载</span>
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
              <span>GitHub 下载</span>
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
          Android 签名 SHA-256：<code class="font-mono text-[#4A3F3D]">{{ signingFingerprint }}</code>
        </span>
        <button
          type="button"
          class="shrink-0 text-[#739CBF] hover:underline font-medium cursor-pointer"
          @click="handleCopy(signingFingerprint, '已复制 Android 签名指纹')"
        >
          复制
        </button>
      </div>
    </section>

    <section class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-3.5 flex flex-col gap-2 text-xs leading-relaxed">
      <h3 v-if="showBrand" class="font-bold text-[#4A3F3D] mb-0.5">使用须知</h3>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(3099, 15)"></span>
        <p class="min-w-0 text-[#5E504D]">
          <strong class="text-[#B84A5A]">先备份、退主界面再覆盖：</strong>修改或转换
          <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.plr</code> /
          <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.wld</code>
          前请备份原文件（含 <code class="px-1 py-0.2 bg-white rounded border border-[#EADFD9] font-mono text-[11px]">.bak</code>），游戏退回主界面后再替换。
        </p>
      </div>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(544, 15)"></span>
        <p class="min-w-0 text-[#8E807C]">
          <strong class="text-[#4A3F3D]">跨版本与修改风险：</strong>降级、国服/国际服互转或非常规数值可能导致物品被清理或存档异常，作者不对数据丢失担责。
        </p>
      </div>

      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5" :style="getItemSpriteStyle(156, 15)"></span>
        <p class="min-w-0 text-[#8E807C]">
          <strong class="text-[#2F658D]">纯本地处理：</strong>所有加解密、读写与计算均在本地完成，不会上传任何文件。
        </p>
      </div>
    </section>

    <footer class="pt-3 border-t border-[#EADFD9]/70 text-[11px] text-[#8E807C] leading-relaxed flex flex-col gap-1">
      <p v-if="showCredits">
        致谢：参考 Terrasavr、TEdit、微信小程序：书呆子史莱姆的存档助手 及 Terraria Wiki 社区文档。
      </p>
      <p>
        声明：非官方玩家自制工具，与 Re-Logic 及心动网络（XD）无关；游戏贴图与数据版权归原作者所有，不适用 AGPL-3.0，仅供个人非商业使用。
      </p>
    </footer>
  </div>
</template>
