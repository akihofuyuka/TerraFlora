<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  Copy,
  FolderOpen,
  Loader2,
  Map as MapIcon,
  Pencil,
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
} from '@/core/plr';
import {
  buildConvertedWldBlob,
  isWldConvertibleVersion,
  parseWldFile,
  parseWldHeader,
} from '@/core/wld';
import {
  formatSaveSourceLabel,
  getStorageAdapter,
  listPlayerMapFiles,
  listSavesIn,
  parentDirFromSavePath,
  playerMapFolderBase,
  readSaveBytes,
  readSaveHead,
  writePlayerMapFile,
  type PlayerMapFileEntry,
  type SaveEntry,
  type SaveKind,
  type SaveSource,
} from '@/platform/saveStorage';
import { copySaveToDir } from '@/platform/saveOps';
import { showToast } from '@/store';

const props = defineProps<{
  open: boolean;
  kind: SaveKind;
  entry: SaveEntry | null;
  displayName: string;
  sourceId?: string;
  sourceDir?: string;
  sources: SaveSource[];
  sourceEdition?: EditionType | 'unknown';
  sourceVersion?: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'copied'): void;
}>();

const { t } = useI18n();
const selectedSourceId = ref('');
const targetFileName = ref('');
const editingName = ref(false);
const userEditedName = ref(false);
const conflictMode = ref<'auto-rename' | 'overwrite'>('auto-rename');
const existingNames = ref<Set<string>>(new Set());
const autoConvertEdition = ref(true);
const includeMapFolder = ref(true);
const mapFiles = ref<PlayerMapFileEntry[]>([]);
const copying = ref(false);
const actionError = ref<string | null>(null);
const canCopyToDir = computed(() => Boolean(getStorageAdapter().copySaveToDir));

let checkSeq = 0;
let mapLoadSeq = 0;

function normalizeDir(p: string | undefined): string {
  return (p || '').trim().replace(/[\\/]+$/, '').toLowerCase();
}

function splitName(raw: string): { base: string; ext: string } {
  const dot = raw.lastIndexOf('.');
  if (dot > 0) {
    return { base: raw.slice(0, dot), ext: raw.slice(dot) };
  }
  return { base: raw, ext: '' };
}

function ensureSaveExt(rawName: string, kind: SaveKind): string {
  const fallback = kind === 'world' ? 'world.wld' : 'player.plr';
  const trimmed = rawName.trim().replace(/[\\/:*?"<>|]+/g, '_') || fallback;
  const ext = kind === 'world' ? '.wld' : '.plr';
  if (trimmed.toLowerCase().endsWith(ext)) return trimmed;
  const dot = trimmed.lastIndexOf('.');
  const stem = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  return `${stem}${ext}`;
}

function formatSourceCaption(src: SaveSource): string {
  if (src.id.startsWith('cn:')) {
    const accountId = src.id.slice(3);
    const label = formatSaveSourceLabel(src, targetSources.value);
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

function resolveTargetEdition(dest: SaveSource): EditionType | null {
  if (!dest.isCustom) return dest.edition;
  if (dest.path.includes('com.xd.terraria')) return 'xindong';
  if (dest.path.includes('com.and.games505.TerrariaPaid')) return 'relogic';
  return null;
}

const originDir = computed(() => {
  if (props.sourceDir) return props.sourceDir;
  if (props.sourceId) {
    const matched = props.sources.find((s) => s.id === props.sourceId);
    if (matched) return matched.path;
  }
  return parentDirFromSavePath(props.entry?.path);
});

const targetSources = computed<SaveSource[]>(() => {
  const list = [...props.sources];
  const origin = originDir.value;
  if (origin && !list.some((s) => normalizeDir(s.path) === normalizeDir(origin))) {
    list.unshift({
      id: '__current__',
      label: t('common.copyModal.currentDir'),
      path: origin,
      edition: props.sourceEdition === 'xindong' ? 'xindong' : 'relogic',
      isCustom: true,
    });
  }
  return list;
});

function isOriginSource(src: SaveSource): boolean {
  if (props.sourceId && src.id === props.sourceId) return true;
  const origin = normalizeDir(originDir.value);
  return Boolean(origin && normalizeDir(src.path) === origin);
}

const selectedSource = computed(() => {
  return targetSources.value.find((s) => s.id === selectedSourceId.value) ?? targetSources.value[0] ?? null;
});

const isSameDirTarget = computed(() => {
  return selectedSource.value ? isOriginSource(selectedSource.value) : false;
});

const normalizedTargetName = computed(() => {
  return ensureSaveExt(targetFileName.value || props.entry?.name || '', props.kind);
});

const isSelfOverwrite = computed(() => {
  if (!props.entry || !isSameDirTarget.value) return false;
  return normalizedTargetName.value.toLowerCase() === props.entry.name.toLowerCase();
});

const hasNameConflict = computed(() => {
  return existingNames.value.has(normalizedTargetName.value.toLowerCase());
});

const conversionInfo = computed<{
  needed: boolean;
  targetEdition: EditionType | null;
  note: string;
}>(() => {
  const dest = selectedSource.value;
  if (!dest || isOriginSource(dest)) {
    return { needed: false, targetEdition: null, note: '' };
  }
  const targetEdition = resolveTargetEdition(dest);
  const srcEd = props.sourceEdition;
  if (!targetEdition || !srcEd || srcEd === 'unknown') {
    return { needed: false, targetEdition: null, note: '' };
  }
  const srcVer = props.sourceVersion ?? 0;
  const expectedVer = srcVer > 0 ? resolveEditionTargetVersion(targetEdition, srcVer, srcEd) : 0;
  const versionDiffers =
    srcVer > 0 &&
    expectedVer > 0 &&
    srcVer !== expectedVer &&
    (props.kind === 'player' || isWldConvertibleVersion(srcVer));
  const editionDiffers = srcEd !== targetEdition;

  if (!editionDiffers && !versionDiffers) {
    return { needed: false, targetEdition, note: '' };
  }
  if (targetEdition === 'xindong' && versionDiffers) {
    const label = findVersionInfo(expectedVer).gameVersion;
    return {
      needed: true,
      targetEdition,
      note: t('common.copyModal.convertXdVersion', { version: label }),
    };
  }
  if (targetEdition === 'xindong') {
    return {
      needed: true,
      targetEdition,
      note: t('common.copyModal.convertToXd'),
    };
  }
  return {
    needed: true,
    targetEdition,
    note: t('common.copyModal.convertToGlobal'),
  };
});

function suggestDefaultFileName(dest: SaveSource | null, existing: Set<string>): string {
  if (!props.entry) return '';
  if (!dest || !isOriginSource(dest)) {
    return props.entry.name;
  }
  const { base, ext } = splitName(props.entry.name);
  for (let n = 1; n <= 999; n++) {
    const suffix = n === 1 ? t('common.copyModal.copySuffix') : t('common.copyModal.copySuffixNum', { n });
    const candidate = `${base}${suffix}${ext}`;
    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${base}${t('common.copyModal.copySuffix')}${ext}`;
}

async function refreshTargetDirState(dest: SaveSource | null) {
  const seq = ++checkSeq;
  if (!dest) {
    existingNames.value = new Set();
    return;
  }
  try {
    const entries = await listSavesIn(dest.path, props.kind);
    if (seq !== checkSeq) return;
    const set = new Set(entries.map((item) => item.name.toLowerCase()));
    existingNames.value = set;
    if (!userEditedName.value) {
      targetFileName.value = suggestDefaultFileName(dest, set);
    }
  } catch {
    if (seq !== checkSeq) return;
    existingNames.value = new Set();
    if (!userEditedName.value) {
      targetFileName.value = suggestDefaultFileName(dest, new Set());
    }
  }
}

async function loadPlayerMaps() {
  const seq = ++mapLoadSeq;
  const entryPath = props.entry?.path;
  if (props.kind !== 'player' || !props.entry || !originDir.value) {
    mapFiles.value = [];
    return;
  }
  try {
    const files = await listPlayerMapFiles(originDir.value, playerMapFolderBase(props.entry.name));
    if (seq !== mapLoadSeq || props.entry?.path !== entryPath) return;
    mapFiles.value = files;
  } catch {
    if (seq !== mapLoadSeq) return;
    mapFiles.value = [];
  }
}

watch(
  () => [props.open, props.entry?.path],
  ([isOpen]) => {
    if (!isOpen || !props.entry) return;
    actionError.value = null;
    editingName.value = false;
    userEditedName.value = false;
    conflictMode.value = 'auto-rename';
    autoConvertEdition.value = true;
    includeMapFolder.value = true;
    mapFiles.value = [];

    const others = targetSources.value.filter((s) => !isOriginSource(s));
    const initial = others[0] ?? targetSources.value[0] ?? null;
    selectedSourceId.value = initial?.id ?? '';
    targetFileName.value = suggestDefaultFileName(initial, new Set());
    void refreshTargetDirState(initial);
    void loadPlayerMaps();
  },
  { immediate: true }
);

watch(selectedSource, (dest) => {
  if (!props.open || !props.entry) return;
  conflictMode.value = 'auto-rename';
  if (!userEditedName.value) {
    targetFileName.value = suggestDefaultFileName(dest, new Set());
  }
  void refreshTargetDirState(dest);
});

watch(isSelfOverwrite, (self) => {
  if (self && conflictMode.value === 'overwrite') {
    conflictMode.value = 'auto-rename';
  }
});

function onNameInput() {
  userEditedName.value = true;
}

function onClose() {
  if (copying.value) return;
  emit('close');
}

async function onConfirmCopy() {
  const entry = props.entry;
  const dest = selectedSource.value;
  if (!entry || !dest || copying.value) return;
  if (!canCopyToDir.value) {
    actionError.value = t('common.copyModal.unsupportedEnv');
    return;
  }

  copying.value = true;
  actionError.value = null;

  try {
    const outName = normalizedTargetName.value;
    const effectiveConflictMode = isSelfOverwrite.value ? 'auto-rename' : conflictMode.value;

    let patchMagic: EditionType | undefined;
    let magicOffset: number | undefined;
    let bytesOverride: Uint8Array | undefined;

    if (autoConvertEdition.value && conversionInfo.value.needed && conversionInfo.value.targetEdition) {
      const targetEdition = conversionInfo.value.targetEdition;
      if (props.kind === 'world') {
        const head = await readSaveHead(entry.path, 65536);
        const header = parseWldHeader(head, entry.name, entry.size || head.length);
        if (header.edition !== 'unknown') {
          const expectedVersion = resolveEditionTargetVersion(
            targetEdition,
            header.version,
            header.edition
          );
          const needsFullConvert =
            isWldConvertibleVersion(header.version) &&
            ((header.edition === 'xindong' && targetEdition === 'relogic') ||
              (targetEdition === 'xindong' && header.version !== expectedVersion));
          if (needsFullConvert) {
            const rawBytes = await readSaveBytes(entry.path);
            const file = new File([rawBytes as unknown as BlobPart], outName, {
              type: 'application/octet-stream',
            });
            const parsed = await parseWldFile(file);
            if (!parsed.canEditProperties || !isWldConvertibleVersion(parsed.version)) {
              throw new Error(t('common.copyModal.compatModeConvertError'));
            }
            const { blob } = await buildConvertedWldBlob(
              file,
              parsed,
              targetEdition,
              expectedVersion
            );
            bytesOverride = new Uint8Array(await blob.arrayBuffer());
          }
          if (
            !bytesOverride &&
            header.edition !== targetEdition &&
            header.magicOffset >= 0
          ) {
            patchMagic = targetEdition;
            magicOffset = header.magicOffset;
          }
        }
      } else {
        const rawBytes = await readSaveBytes(entry.path);
        const decrypted = await decryptPlr(rawBytes);
        const parsed = parsePlr(decrypted);
        const rawMagic =
          parsed.magic && parsed.magic.length >= 7
            ? String.fromCharCode(...parsed.magic.slice(0, 7))
            : '';
        const srcEd: EditionType | 'unknown' =
          rawMagic === 'xindong' ? 'xindong' : rawMagic === 'relogic' ? 'relogic' : 'unknown';
        if (srcEd !== 'unknown') {
          const expectedVersion = resolveEditionTargetVersion(
            targetEdition,
            parsed.version,
            srcEd
          );
          if (srcEd !== targetEdition || parsed.version !== expectedVersion) {
            const basePlayer =
              targetEdition === 'xindong' && parsed.version !== expectedVersion
                ? sanitizePlayerForVersion(parsed, expectedVersion, targetEdition).player
                : parsed;
            const plain = serializePlr(basePlayer, expectedVersion, targetEdition);
            bytesOverride = await encryptPlr(plain);
          }
        }
      }
    }

    const res = await copySaveToDir(entry, {
      targetDir: dest.path,
      fileName: outName,
      conflictMode: effectiveConflictMode,
      backup: true,
      patchMagic,
      magicOffset,
      bytesOverride,
    });

    let copiedMaps = 0;
    let skippedMaps = 0;
    let failedMaps = 0;
    if (
      props.kind === 'player' &&
      includeMapFolder.value &&
      mapFiles.value.length > 0
    ) {
      const destBase = playerMapFolderBase(res.name);
      const existingDestMaps = await listPlayerMapFiles(dest.path, destBase).catch(() => []);
      const existingMapNames = new Set(existingDestMaps.map((m) => m.name.toLowerCase()));

      for (const mf of mapFiles.value) {
        if (effectiveConflictMode !== 'overwrite' && existingMapNames.has(mf.name.toLowerCase())) {
          skippedMaps++;
          continue;
        }
        try {
          const mapBytes = await readSaveBytes(mf.path);
          await writePlayerMapFile(dest.path, destBase, mf.name, mapBytes);
          copiedMaps++;
        } catch {
          failedMaps++;
        }
      }
    }

    emit('copied');
    emit('close');

    const mapParts: string[] = [];
    if (copiedMaps > 0) mapParts.push(t('common.copyModal.copiedMapsNote', { count: copiedMaps }));
    if (skippedMaps > 0) mapParts.push(t('common.copyModal.skippedMapsNote', { count: skippedMaps }));
    if (failedMaps > 0) mapParts.push(t('common.copyModal.failedMapsNote', { count: failedMaps }));
    const mapNote = mapParts.length > 0 ? ` (${mapParts.join(', ')})` : '';
    const backupNote = res.backupPath ? t('common.incoming.oldBackupNote') : '';
    showToast(
      t('common.copyModal.copiedToast', {
        name: res.name,
        target: formatSaveSourceLabel(dest, targetSources.value),
        mapNote,
        backupNote,
      }),
      failedMaps > 0 ? 4500 : 3600
    );
  } catch (err: unknown) {
    actionError.value = err instanceof Error && err.message ? err.message : t('common.copyModal.copyFailed');
  } finally {
    copying.value = false;
  }
}
</script>

<template>
  <AppModal
    :open="open"
    variant="dialog"
    :title="kind === 'world' ? t('common.copyModal.titleWorld') : t('common.copyModal.titlePlayer')"
    max-width-class="max-w-md"
    body-class="p-4 flex flex-col gap-3.5 text-xs overflow-y-auto"
    z-index-class="z-[130]"
    @close="onClose"
  >
    <div v-if="entry" class="flex flex-col gap-3.5">
      <!-- 源存档信息卡片 -->
      <div class="rounded-xl border border-border bg-background px-3 py-2.5 flex flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0 flex flex-col">
            <span class="font-bold text-sm text-foreground truncate">{{ displayName }}</span>
            <span class="text-[11px] text-muted-foreground font-mono truncate">{{ normalizedTargetName }}</span>
          </div>
          <button
            type="button"
            class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-card text-[11px] text-[#5F504C] hover:bg-[#FAF1EC] cursor-pointer"
            @click="editingName = !editingName"
          >
            <Pencil class="w-3 h-3" />
            <span>{{ editingName ? t('common.actions.collapse') : t('common.actions.rename') }}</span>
          </button>
        </div>

        <Input
          v-if="editingName"
          v-model="targetFileName"
          class="h-8 text-xs bg-card border-border mt-0.5"
          :placeholder="kind === 'world' ? 'world.wld' : 'player.plr'"
          @input="onNameInput"
        />
      </div>

      <!-- 目标目录选择 -->
      <div class="flex flex-col gap-1.5">
        <span class="font-semibold text-foreground">{{ t('common.copyModal.selectTargetDir') }}</span>

        <div
          v-if="targetSources.length === 0"
          class="rounded-xl border border-border bg-surface px-3 py-2.5 text-[11px] text-foreground-soft"
        >
          {{ t('common.copyModal.noTargetDir') }}
        </div>

        <div v-else class="flex flex-col gap-1.5 max-h-52 overflow-y-auto pr-0.5">
          <button
            v-for="src in targetSources"
            :key="src.id"
            type="button"
            :class="[
              'w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2',
              selectedSource?.id === src.id
                ? 'border-primary bg-info-soft'
                : 'border-border bg-card hover:bg-background',
            ]"
            @click="selectedSourceId = src.id"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <FolderOpen
                :class="[
                  'w-4 h-4 shrink-0',
                  selectedSource?.id === src.id ? 'text-info-foreground' : 'text-ink-subtle',
                ]"
              />
              <div class="min-w-0 flex flex-col">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-semibold truncate text-foreground">{{ formatSaveSourceLabel(src, targetSources) }}</span>
                  <span
                    v-if="isOriginSource(src)"
                    class="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-muted text-foreground-soft"
                  >
                    {{ t('common.copyModal.currentDir') }}
                  </span>
                </div>
                <span v-if="formatSourceCaption(src)" class="text-[10px] text-muted-foreground truncate">
                  {{ formatSourceCaption(src) }}
                </span>
              </div>
            </div>
            <Check
              v-if="selectedSource?.id === src.id"
              class="w-4 h-4 shrink-0 text-info-foreground"
            />
          </button>
        </div>
      </div>

      <!-- 同名冲突处理 -->
      <div
        v-if="hasNameConflict"
        class="rounded-xl border border-border bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
      >
        <span class="text-[11px] text-warning-foreground font-medium">
          {{ isSelfOverwrite ? t('common.copyModal.selfOverwriteHint') : t('common.copyModal.conflictHint') }}
        </span>
        <div
          v-if="!isSelfOverwrite"
          class="inline-flex rounded-lg border border-border bg-card p-0.5"
        >
          <button
            type="button"
            :class="[
              'px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
              conflictMode === 'auto-rename'
                ? 'bg-info-soft text-info-foreground'
                : 'text-foreground-soft hover:text-foreground',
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
                ? 'bg-info-soft text-info-foreground'
                : 'text-foreground-soft hover:text-foreground',
            ]"
            @click="conflictMode = 'overwrite'"
          >
            {{ t('common.incoming.overwriteWithBackup') }}
          </button>
        </div>
      </div>

      <!-- 跨服自动转换选项 -->
      <label
        v-if="conversionInfo.needed"
        class="rounded-xl border border-info-border bg-info-soft px-3 py-2 flex items-start gap-2 text-[11px] text-info-foreground cursor-pointer select-none"
      >
        <input
          v-model="autoConvertEdition"
          type="checkbox"
          class="mt-0.5 accent-info-foreground cursor-pointer"
        />
        <span>{{ conversionInfo.note }}</span>
      </label>

      <!-- 角色小地图随行复制 -->
      <label
        v-if="kind === 'player' && mapFiles.length > 0"
        class="rounded-xl border border-border bg-background/80 px-3 py-2 flex items-center gap-2 text-[11px] text-foreground cursor-pointer select-none"
      >
        <input
          v-model="includeMapFolder"
          type="checkbox"
          class="accent-info-foreground cursor-pointer"
        />
        <MapIcon class="w-3.5 h-3.5 text-primary shrink-0" />
        <span>{{ t('common.copyModal.includeMapFolder', { count: mapFiles.length }) }}</span>
      </label>

      <!-- 错误提示 -->
      <div
        v-if="actionError"
        class="rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-[11px] text-danger-foreground"
      >
        {{ actionError }}
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2 w-full">
        <Button
          variant="ghost"
          size="sm"
          :disabled="copying"
          class="text-xs text-foreground-soft"
          @click="onClose"
        >
          {{ t('common.actions.cancel') }}
        </Button>
        <Button
          size="sm"
          :disabled="copying || !selectedSource || !entry || !canCopyToDir"
          class="text-xs bg-primary hover:bg-primary-hover text-white"
          @click="onConfirmCopy"
        >
          <Loader2 v-if="copying" class="w-3.5 h-3.5 animate-spin mr-1" />
          <Copy v-else class="w-3.5 h-3.5 mr-1" />
          {{ copying ? t('common.copyModal.copying') : t('common.copyModal.confirmCopy') }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>
