<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  AlertTriangle,
  Check,
  FileDown,
  FolderOpen,
  Loader2,
  Pencil,
  ShieldCheck,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { decryptPlr, encryptPlr } from '@/core/crypto';
import {
  findVersionInfo,
  parsePlr,
  resolveEditionTargetVersion,
  sanitizePlayerForVersion,
  serializePlr,
  type EditionType,
  type PlayerData,
} from '@/core/plr';
import {
  buildConvertedWldBlob,
  isWldConvertibleVersion,
  parseWldFile,
  parseWldHeader,
  type WldHeaderInfo,
} from '@/core/wld';
import {
  authorizeAndroidShizuku,
  discardIncoming,
  discoverAndroidSources,
  formatSaveSourceLabel,
  importIncomingToDir,
  listSavesIn,
  readIncomingBytes,
  type AndroidSaveSource,
  type IncomingSaveInfo,
  type SaveKind,
} from '@/platform/saveStorage';
import { loadPlrFile, loadWldFile, setActiveTool, showToast, store } from '@/store';

const props = defineProps<{
  incoming: IncomingSaveInfo | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();
const loadingInfo = ref(false);
const parseError = ref<string | null>(null);
const detectedKind = ref<SaveKind>('world');
const wldHeader = ref<WldHeaderInfo | null>(null);
const plrData = ref<PlayerData | null>(null);
const targetFileName = ref('');
const editingName = ref(false);

const sources = ref<AndroidSaveSource[]>([]);
const selectedSourceId = ref('');
const loadingSources = ref(false);
const shizukuInstalled = ref(false);
const shizukuRunning = ref(false);
const shizukuGranted = ref(false);
const authorizingShizuku = ref(false);

const conflictMode = ref<'auto-rename' | 'overwrite'>('auto-rename');
const existingNames = ref<Set<string>>(new Set());

const importing = ref(false);
const openingEditor = ref(false);
const actionError = ref<string | null>(null);

let cachedFullBytes: Uint8Array | null = null;
let loadSeq = 0;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ensureSaveExt(rawName: string, kind: SaveKind): string {
  const trimmed = rawName.trim().replace(/[\\/:*?"<>|]+/g, '_') || (kind === 'world' ? 'world.wld' : 'player.plr');
  const ext = kind === 'world' ? '.wld' : '.plr';
  if (trimmed.toLowerCase().endsWith(ext)) return trimmed;
  const dot = trimmed.lastIndexOf('.');
  const stem = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  return `${stem}${ext}`;
}

function plrDifficultyLabel(diff: number): string {
  if (diff === 1) return t('player.difficulty.mediumcore');
  if (diff === 2) return t('player.difficulty.hardcore');
  if (diff === 3) return t('player.difficulty.journey');
  return t('player.difficulty.classic');
}

function formatSourceCaption(src: AndroidSaveSource): string {
  if (src.id.startsWith('cn:')) {
    const accountId = src.id.slice(3);
    const label = formatSaveSourceLabel(src, sources.value);
    if (!label.includes(accountId) && accountId !== 'saf') {
      return t('common.edition.accountCaption', { accountId });
    }
    return '';
  }
  if (src.isCustom) {
    return src.path.replace(/^\/storage\/emulated\/0\/?/, '');
  }
  return '';
}

function resolveTargetEdition(dest: AndroidSaveSource): EditionType | null {
  if (!dest.isCustom) return dest.edition;
  if (dest.path.includes('com.xd.terraria')) return 'xindong';
  if (dest.path.includes('com.and.games505.TerrariaPaid')) return 'relogic';
  return null;
}

const sourceEdition = computed<EditionType | 'unknown'>(() => {
  if (detectedKind.value === 'world') {
    return wldHeader.value?.edition ?? 'unknown';
  }
  if (plrData.value?.magic && plrData.value.magic.length >= 7) {
    const magic = String.fromCharCode(...plrData.value.magic.slice(0, 7));
    if (magic === 'xindong') return 'xindong';
    if (magic === 'relogic') return 'relogic';
  }
  return 'unknown';
});

const selectedSource = computed(() => {
  return sources.value.find((s) => s.id === selectedSourceId.value) ?? sources.value[0] ?? null;
});

const normalizedTargetName = computed(() => ensureSaveExt(targetFileName.value, detectedKind.value));

const summarySubline = computed(() => {
  const parts: string[] = [];
  if (detectedKind.value === 'world' && wldHeader.value) {
    if (wldHeader.value.sizeKind) parts.push(t(`world.size.${wldHeader.value.sizeKind}`));
    if (wldHeader.value.gameMode !== null && wldHeader.value.gameMode !== undefined) {
      const modeKeys = ['classicShort', 'expertShort', 'masterShort', 'journeyShort'] as const;
      const mk = modeKeys[wldHeader.value.gameMode];
      if (mk) parts.push(t(`world.mode.${mk}`));
    }
  } else if (plrData.value) {
    parts.push(plrDifficultyLabel(plrData.value.difficulty));
  }
  parts.push(normalizedTargetName.value);
  return parts.join(' · ');
});

const hasNameConflict = computed(() => {
  const lower = normalizedTargetName.value.toLowerCase();
  return existingNames.value.has(lower);
});

const importCompatNote = computed(() => {
  const dest = selectedSource.value;
  if (!dest) return '';
  const targetEdition = resolveTargetEdition(dest);
  if (!targetEdition || sourceEdition.value === 'unknown') return '';

  if (targetEdition === 'xindong') {
    const srcVer =
      detectedKind.value === 'world'
        ? wldHeader.value?.version ?? 0
        : plrData.value?.version ?? 0;
    const expectedVer = resolveEditionTargetVersion('xindong', srcVer, sourceEdition.value);
    if (
      srcVer > 0 &&
      srcVer !== expectedVer &&
      (detectedKind.value === 'player' || isWldConvertibleVersion(srcVer))
    ) {
      const label = findVersionInfo(expectedVer).gameVersion;
      return t('common.incoming.xdConvertNote', { version: label });
    }
  }
  return '';
});

watch(
  () => props.incoming,
  (val) => {
    if (val) {
      void initIncoming(val);
    } else {
      cachedFullBytes = null;
    }
  },
  { immediate: true }
);

watch(selectedSource, (src) => {
  if (!src) {
    existingNames.value = new Set();
    return;
  }
  void checkExistingInDir(src.path);
});

async function checkExistingInDir(dirPath: string) {
  try {
    const entries = await listSavesIn(dirPath, detectedKind.value);
    existingNames.value = new Set(entries.map((item) => item.name.toLowerCase()));
  } catch {
    existingNames.value = new Set();
  }
}

async function initIncoming(item: IncomingSaveInfo) {
  const seq = ++loadSeq;
  loadingInfo.value = true;
  parseError.value = null;
  actionError.value = null;
  wldHeader.value = null;
  plrData.value = null;
  cachedFullBytes = null;
  editingName.value = false;
  conflictMode.value = 'auto-rename';

  try {
    const lowerName = item.fileName.toLowerCase();
    let kind: SaveKind | null = null;
    if (item.kind === 'world' || lowerName.endsWith('.wld')) {
      kind = 'world';
    } else if (item.kind === 'player' || lowerName.endsWith('.plr')) {
      kind = 'player';
    }

    if (kind === 'world') {
      detectedKind.value = 'world';
      targetFileName.value = ensureSaveExt(item.fileName, 'world');
      wldHeader.value = parseWldHeader(item.headBytes, targetFileName.value, item.size);
    } else if (kind === 'player') {
      detectedKind.value = 'player';
      targetFileName.value = ensureSaveExt(item.fileName, 'player');
      const bytes = await readIncomingBytes(item.id);
      if (seq !== loadSeq) return;
      cachedFullBytes = bytes;
      const plain = await decryptPlr(bytes);
      plrData.value = parsePlr(plain);
    } else if (item.size > 0 && item.size <= 1024 * 1024) {
      const bytes = await readIncomingBytes(item.id);
      if (seq !== loadSeq) return;
      const plain = await decryptPlr(bytes);
      plrData.value = parsePlr(plain);
      cachedFullBytes = bytes;
      detectedKind.value = 'player';
      targetFileName.value = ensureSaveExt(item.fileName, 'player');
    } else {
      throw new Error(t('common.incoming.unsupportedExt'));
    }
  } catch (err: any) {
    if (seq !== loadSeq) return;
    parseError.value = err?.message || t('common.incoming.parseFailed');
  } finally {
    if (seq === loadSeq) {
      loadingInfo.value = false;
    }
  }

  if (seq === loadSeq && !parseError.value) {
    await refreshSources();
  }
}

async function refreshSources(preferSourceId?: string) {
  loadingSources.value = true;
  try {
    const res = await discoverAndroidSources(detectedKind.value);
    sources.value = res.sources;
    shizukuInstalled.value = res.installed;
    shizukuRunning.value = res.running;
    shizukuGranted.value = res.granted;

    if (preferSourceId && res.sources.some((s) => s.id === preferSourceId)) {
      selectedSourceId.value = preferSourceId;
      return;
    }
    if (res.sources.some((s) => s.id === selectedSourceId.value)) {
      return;
    }
    const ed = sourceEdition.value;
    const matched = ed !== 'unknown' ? res.sources.find((s) => s.edition === ed) : undefined;
    selectedSourceId.value = matched?.id ?? res.sources[0]?.id ?? '';
  } finally {
    loadingSources.value = false;
  }
}

async function onAuthorizeShizuku() {
  authorizingShizuku.value = true;
  actionError.value = null;
  try {
    const granted = await authorizeAndroidShizuku();
    if (!granted) {
      showToast(t('common.incoming.shizukuNotGrantedToast'), 3500);
      return;
    }
    await refreshSources();
    showToast(t('common.incoming.shizukuConnectedToast'));
  } catch (err: any) {
    actionError.value = err?.message || t('common.incoming.shizukuAuthFailed');
  } finally {
    authorizingShizuku.value = false;
  }
}

async function getFullIncomingBytes(): Promise<Uint8Array> {
  if (cachedFullBytes) return cachedFullBytes;
  if (!props.incoming) throw new Error(t('common.incoming.noPendingFile'));
  const bytes = await readIncomingBytes(props.incoming.id);
  cachedFullBytes = bytes;
  return bytes;
}

async function onClose() {
  if (importing.value || openingEditor.value) return;
  const id = props.incoming?.id;
  emit('close');
  if (id) {
    await discardIncoming(id);
  }
}

async function onOpenInEditor() {
  if (!props.incoming || parseError.value || importing.value || openingEditor.value) return;
  openingEditor.value = true;
  actionError.value = null;
  try {
    const bytes = await getFullIncomingBytes();
    const outName = normalizedTargetName.value;
    const file = new File([bytes.slice()], outName, {
      type: 'application/octet-stream',
      lastModified: Date.now(),
    });
    const kind = detectedKind.value;
    const id = props.incoming.id;
    emit('close');
    await discardIncoming(id);
    setActiveTool(kind === 'world' ? 'wld' : 'plr');
    if (kind === 'world') {
      await loadWldFile(file, { sourcePath: null });
    } else {
      await loadPlrFile(file, { sourcePath: null });
    }
  } catch (err: any) {
    actionError.value = err?.message || t('common.incoming.loadEditorFailed');
  } finally {
    openingEditor.value = false;
  }
}

async function onConfirmImport() {
  if (!props.incoming || !selectedSource.value || parseError.value || importing.value || openingEditor.value) {
    return;
  }
  const dest = selectedSource.value;
  const outName = normalizedTargetName.value;
  importing.value = true;
  actionError.value = null;

  try {
    let patchMagic: EditionType | undefined;
    let magicOffset: number | undefined;
    let bytesOverride: Uint8Array | undefined;

    const targetEdition = resolveTargetEdition(dest);
    if (targetEdition && sourceEdition.value !== 'unknown') {
      if (detectedKind.value === 'world' && wldHeader.value) {
        const expectedVersion = resolveEditionTargetVersion(
          targetEdition,
          wldHeader.value.version,
          sourceEdition.value
        );
        const needsFullConvert =
          isWldConvertibleVersion(wldHeader.value.version) &&
          ((wldHeader.value.edition === 'xindong' && targetEdition === 'relogic') ||
            (targetEdition === 'xindong' && wldHeader.value.version !== expectedVersion));
        if (needsFullConvert) {
          try {
            const bytes = await getFullIncomingBytes();
            const file = new File([bytes.slice()], outName, { type: 'application/octet-stream' });
            const parsed = await parseWldFile(file);
            if (parsed.canEditProperties && isWldConvertibleVersion(parsed.version)) {
              const { blob } = await buildConvertedWldBlob(
                file,
                parsed,
                targetEdition,
                expectedVersion
              );
              bytesOverride = new Uint8Array(await blob.arrayBuffer());
            }
          } catch {
            // 回退到零拷贝流式兼容处理
          }
        }
        if (
          !bytesOverride &&
          sourceEdition.value !== targetEdition &&
          wldHeader.value.magicOffset >= 0
        ) {
          patchMagic = targetEdition;
          magicOffset = wldHeader.value.magicOffset;
        }
      } else if (detectedKind.value === 'player' && plrData.value) {
        const expectedVersion = resolveEditionTargetVersion(
          targetEdition,
          plrData.value.version,
          sourceEdition.value
        );
        if (sourceEdition.value !== targetEdition || plrData.value.version !== expectedVersion) {
          const basePlayer =
            targetEdition === 'xindong' && plrData.value.version !== expectedVersion
              ? sanitizePlayerForVersion(plrData.value, expectedVersion, targetEdition).player
              : plrData.value;
          const plain = serializePlr(basePlayer, expectedVersion, targetEdition);
          bytesOverride = await encryptPlr(plain);
        }
      }
    }

    const res = await importIncomingToDir({
      id: props.incoming.id,
      treeUri: dest.path,
      fileName: outName,
      conflictMode: conflictMode.value,
      backup: true,
      patchMagic,
      magicOffset,
      bytesOverride,
    });

    const incomingId = props.incoming.id;
    const targetKind = detectedKind.value;
    emit('close');
    await discardIncoming(incomingId);

    window.dispatchEvent(new CustomEvent('terraflora-refresh-library'));
    if (!store.player && !store.worldData) {
      setActiveTool(targetKind === 'world' ? 'wld' : 'plr');
    }

    const backupNote = res.backupPath ? t('common.incoming.oldBackupNote') : '';
    showToast(
      t('common.incoming.importedToast', {
        name: res.name,
        target: formatSaveSourceLabel(dest, sources.value),
        note: backupNote,
      }),
      3800
    );
  } catch (err: any) {
    actionError.value = err?.message || t('common.incoming.importFailed');
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <AppModal
    :open="Boolean(incoming)"
    variant="dialog"
    :title="detectedKind === 'world' ? t('common.incoming.titleWorld') : t('common.incoming.titlePlayer')"
    max-width-class="max-w-md"
    z-index-class="z-[85]"
    :close-on-overlay="!importing && !openingEditor"
    :show-close="!importing && !openingEditor"
    @close="onClose"
  >
    <div v-if="incoming" class="flex flex-col gap-3 text-xs text-[#4A3F3D]">
      <!-- 解析中 -->
      <div
        v-if="loadingInfo"
        class="flex items-center justify-center gap-2 py-8 text-[#7C6D69]"
      >
        <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
        <span>{{ t('common.incoming.readingSave') }}</span>
      </div>

      <!-- 解析失败 -->
      <div
        v-else-if="parseError"
        class="rounded-xl border border-[#E5B8B4] bg-[#FFF2F1] p-3.5 flex items-start gap-2.5 text-[#8A3B36]"
      >
        <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
        <div class="flex flex-col gap-1">
          <span class="font-bold">{{ t('common.incoming.unrecognized') }}</span>
          <span class="text-[11px] leading-relaxed">{{ parseError }}</span>
        </div>
      </div>

      <template v-else>
        <!-- 存档概要卡片 -->
        <div class="rounded-xl border border-[#EADFD9] bg-[#FFF7F2] px-3 py-2.5 flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="font-bold text-sm truncate">
                {{ detectedKind === 'world' ? (wldHeader?.worldName || targetFileName) : (plrData?.name || targetFileName) }}
              </span>
              <span
                v-if="sourceEdition === 'xindong'"
                class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#FCEEE7] text-[#B8542C] shrink-0"
              >
                {{ t('common.edition.xindong') }}
              </span>
              <span
                v-else-if="sourceEdition === 'relogic'"
                class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#EBF4FA] text-[#2F658D] shrink-0"
              >
                {{ t('common.edition.relogic') }}
              </span>
            </div>
            <span class="text-[11px] text-[#7C6D69] shrink-0">{{ formatBytes(incoming.size) }}</span>
          </div>

          <div class="flex items-center justify-between gap-2 text-[11px] text-[#7C6D69]">
            <span class="truncate">{{ summarySubline }}</span>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 text-[#4C789E] font-medium hover:underline shrink-0 cursor-pointer"
              @click="editingName = !editingName"
            >
              <Pencil class="w-3 h-3" />
              <span>{{ editingName ? t('common.actions.collapse') : t('common.actions.rename') }}</span>
            </button>
          </div>

          <Input
            v-if="editingName"
            v-model="targetFileName"
            class="h-8 text-xs bg-white border-[#EADFD9] mt-0.5"
            :placeholder="detectedKind === 'world' ? 'world.wld' : 'player.plr'"
          />
        </div>

        <!-- 目标目录列表 -->
        <div class="flex flex-col gap-1.5">
          <span class="font-semibold text-[#4A3F3D]">{{ t('common.incoming.importTo') }}</span>

          <!-- Shizuku 未授权引导 -->
          <div
            v-if="!shizukuGranted && sources.length === 0"
            class="rounded-xl border border-[#E6D4B8] bg-[#FFF8EB] p-3 flex flex-col gap-2 text-[#6B4E23]"
          >
            <div class="flex items-start gap-2">
              <ShieldCheck class="w-4 h-4 shrink-0 mt-0.5 text-[#B97B23]" />
              <div class="text-[11px] leading-relaxed">
                {{ t('common.incoming.noDirDetected') }}
                <template v-if="shizukuInstalled && shizukuRunning">
                  {{ t('common.incoming.shizukuAutoListHint') }}
                </template>
                <template v-else>
                  {{ t('common.incoming.shizukuStartHint') }}
                </template>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <Button
                v-if="shizukuInstalled && shizukuRunning"
                size="sm"
                :disabled="authorizingShizuku"
                class="h-7 text-xs bg-[#739CBF] hover:bg-[#5E88AC] text-white"
                @click="onAuthorizeShizuku"
              >
                <Loader2 v-if="authorizingShizuku" class="w-3.5 h-3.5 animate-spin mr-1" />
                {{ t('common.shizukuPicker.authorizeShizuku') }}
              </Button>
              <Button
                size="sm"
                variant="outline"
                class="h-7 text-xs border-[#E0CEB3] bg-white"
                @click="refreshSources()"
              >
                {{ t('common.actions.retry') }}
              </Button>
            </div>
          </div>

          <div v-else-if="loadingSources" class="py-3 flex items-center gap-2 text-[#7C6D69]">
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>{{ t('common.incoming.scanningDirs') }}</span>
          </div>

          <div
            v-else-if="sources.length === 0"
            class="rounded-xl border border-[#EADFD9] bg-[#FAF4F0] px-3 py-2.5 text-[11px] text-[#7C6D69]"
          >
            {{ t('common.incoming.noDirAvailable') }}
          </div>

          <div v-else class="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-0.5">
            <button
              v-for="src in sources"
              :key="src.id"
              type="button"
              :class="[
                'w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2',
                selectedSource?.id === src.id
                  ? 'border-[#739CBF] bg-[#EEF5FB]'
                  : 'border-[#EADFD9] bg-white hover:bg-[#FFF7F2]',
              ]"
              @click="selectedSourceId = src.id"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <FolderOpen
                  :class="[
                    'w-4 h-4 shrink-0',
                    selectedSource?.id === src.id ? 'text-[#4C789E]' : 'text-[#9A8A85]',
                  ]"
                />
                <div class="min-w-0 flex flex-col">
                  <span class="font-semibold truncate text-[#4A3F3D]">{{ formatSaveSourceLabel(src, sources) }}</span>
                  <span v-if="formatSourceCaption(src)" class="text-[10px] text-[#8E807C] truncate">
                    {{ formatSourceCaption(src) }}
                  </span>
                </div>
              </div>
              <Check
                v-if="selectedSource?.id === src.id"
                class="w-4 h-4 shrink-0 text-[#4C789E]"
              />
            </button>
          </div>

          <div
            v-if="!shizukuGranted && sources.length > 0 && shizukuInstalled && shizukuRunning"
            class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FFF8EB] border border-[#E6D4B8] text-[11px] text-[#6B4E23]"
          >
            <span>{{ t('common.incoming.shizukuShowBothHint') }}</span>
            <button
              type="button"
              class="font-bold text-[#4C789E] hover:underline cursor-pointer shrink-0"
              :disabled="authorizingShizuku"
              @click="onAuthorizeShizuku"
            >
              {{ t('common.incoming.authorize') }}
            </button>
          </div>
        </div>

        <!-- 仅在存在同名文件时展示冲突处理选项 -->
        <div
          v-if="hasNameConflict"
          class="rounded-xl border border-[#EADFD9] bg-[#FAF4F0] px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
        >
          <span class="text-[11px] text-[#B97B23] font-medium">{{ t('common.incoming.nameConflict') }}</span>
          <div class="inline-flex rounded-lg border border-[#EADFD9] bg-white p-0.5">
            <button
              type="button"
              :class="[
                'px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                conflictMode === 'auto-rename'
                  ? 'bg-[#EEF5FB] text-[#2F658D]'
                  : 'text-[#7C6D69] hover:text-[#4A3F3D]',
              ]"
              @click="conflictMode = 'auto-rename'"
            >
              {{ t('common.incoming.autoRename') }}
            </button>
            <button
              type="button"
              :class="[
                'px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                conflictMode === 'overwrite'
                  ? 'bg-[#EEF5FB] text-[#2F658D]'
                  : 'text-[#7C6D69] hover:text-[#4A3F3D]',
              ]"
              @click="conflictMode = 'overwrite'"
            >
              {{ t('common.incoming.overwriteWithBackup') }}
            </button>
          </div>
        </div>

        <!-- 跨服/版本自动对齐提示 -->
        <div
          v-if="importCompatNote"
          class="rounded-xl border border-[#C4D6E5] bg-[#EEF5FB] px-3 py-2 text-[11px] text-[#2F658D]"
        >
          {{ importCompatNote }}
        </div>

        <!-- 错误提示 -->
        <div
          v-if="actionError"
          class="rounded-xl border border-[#E5B8B4] bg-[#FFF2F1] px-3 py-2 text-[11px] text-[#8A3B36]"
        >
          {{ actionError }}
        </div>
      </template>
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-2 w-full">
        <Button
          variant="ghost"
          size="sm"
          :disabled="importing || openingEditor"
          class="text-xs text-[#7C6D69]"
          @click="onClose"
        >
          {{ t('common.actions.cancel') }}
        </Button>

        <div class="flex items-center gap-2">
          <Button
            v-if="!parseError"
            variant="outline"
            size="sm"
            :disabled="loadingInfo || importing || openingEditor"
            class="text-xs border-[#EADFD9]"
            @click="onOpenInEditor"
          >
            <Loader2 v-if="openingEditor" class="w-3.5 h-3.5 animate-spin mr-1" />
            {{ t('common.incoming.openInEditor') }}
          </Button>
          <Button
            v-if="!parseError"
            size="sm"
            :disabled="loadingInfo || importing || openingEditor || !selectedSource"
            class="text-xs bg-[#739CBF] hover:bg-[#5f87a8] text-white"
            @click="onConfirmImport"
          >
            <Loader2 v-if="importing" class="w-3.5 h-3.5 animate-spin mr-1" />
            <FileDown v-else class="w-3.5 h-3.5 mr-1" />
            {{ importing ? t('common.incoming.importing') : t('common.incoming.importBtn') }}
          </Button>
        </div>
      </div>
    </template>
  </AppModal>
</template>
