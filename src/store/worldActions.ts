import { markRaw } from "vue";
import {
  type EditionType,
  findVersionInfo,
  resolveEditionTargetVersion,
} from "../core/plr";
import {
  parseWldFile,
  buildConvertedWldBlob,
  isWldConvertibleVersion,
} from "../core/wld";
import { saveBytesAs, writeSaveBytes } from "../platform/saveStorage";
import { t } from "../i18n";
import {
  store,
  reportError,
  showToast,
  basenameOf,
  type WorldTileUndoSnapshot,
} from "./state";
import { ensureWorldMeta } from "./dataLoader";

let worldLoadSeq = 0;

export async function loadWldFile(file: File, options?: { sourcePath?: string | null }) {
  const seq = ++worldLoadSeq;
  try {
    store.isLoading = true;
    const [data] = await Promise.all([parseWldFile(file), ensureWorldMeta()]);
    if (seq !== worldLoadSeq) return;

    store.worldFile = markRaw(file);
    store.worldSourcePath = options?.sourcePath ?? null;
    store.worldData = data;
    const wEdition: EditionType = data.edition === 'xindong' ? 'xindong' : 'relogic';
    store.worldTargetEdition = wEdition;
    store.worldTargetVersion = resolveEditionTargetVersion(
      wEdition,
      data.version > 0 ? data.version : undefined,
      data.edition
    );
    store.worldActiveTab = 'basic';
    store.worldModified = false;
    store.worldEditSeq = 0;
    store.worldModifiedTiles = null;
    store.worldTilesRevision = 0;
    store.worldTileUndo = null;

    const editionLabel =
      data.edition === 'xindong'
        ? t('common.edition.xindong')
        : data.edition === 'relogic'
          ? t('common.edition.relogic')
          : t('common.status.unknown');
    if (!data.canEditProperties) {
      showToast(
        t('common.store.loadedWldCompatToast', {
          name: data.worldName || file.name,
          edition: editionLabel,
        }),
        3500
      );
    } else {
      showToast(
        t('common.store.loadedWldToast', {
          name: data.worldName || file.name,
          edition: editionLabel,
        })
      );
    }
  } catch (err: any) {
    if (seq === worldLoadSeq) {
      reportError(err, {
        code: 'FILE_FORMAT',
        title: t('common.store.parseWldFailedTitle'),
        context: { fileName: file.name, fileSize: file.size },
      });
    }
  } finally {
    if (seq === worldLoadSeq) {
      store.isLoading = false;
    }
  }
}

/**
 * 切换 .wld 目标发行版签名 (relogic <-> xindong)
 */
export function setWorldTargetEdition(edition: EditionType) {
  if (!store.worldData) return;
  store.worldTargetEdition = edition;
  if (edition === 'xindong') {
    const nextVer = resolveEditionTargetVersion(
      'xindong',
      store.worldData.version,
      store.worldData.edition
    );
    if (
      store.worldTargetVersion !== nextVer &&
      store.worldData.canEditProperties &&
      isWldConvertibleVersion(store.worldData.version)
    ) {
      store.worldTargetVersion = nextVer;
    }
  }
  if (
    store.worldData.edition !== edition ||
    store.worldTargetVersion !== store.worldData.version
  ) {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  const info = findVersionInfo(store.worldTargetVersion);
  const name =
    edition === 'xindong'
      ? t('common.store.editionXdFull', { gameVersion: info.gameVersion })
      : t('common.store.editionRelogicFull');
  showToast(t('common.store.switchedWldEditionToast', { name }));
}

export function setWorldTargetVersion(version: number) {
  if (!store.worldData) return;
  store.worldTargetVersion = version;
  if (store.worldData.version !== version) {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  const info = findVersionInfo(version);
  const label = info ? `Terraria ${info.gameVersion} (v${version})` : `v${version}`;
  showToast(t('common.store.switchedWldVersionToast', { label }));
}

export function markWorldModified() {
  if (!store.worldData) return;
  store.worldModified = true;
  store.worldEditSeq++;
}

export function setWorldModifiedTiles(bytes: Uint8Array | null, markModified = true) {
  store.worldModifiedTiles = bytes ? markRaw(bytes) : null;
  store.worldTilesRevision++;
  if (markModified && store.worldData) {
    store.worldModified = true;
    store.worldEditSeq++;
    store.worldTileUndo = null;
  }
}

export function applyWorldTileEditWithUndo(
  bytes: Uint8Array,
  undo: Omit<WorldTileUndoSnapshot, "expectedEditSeq">
) {
  setWorldModifiedTiles(bytes, true);
  store.worldTileUndo = markRaw({
    ...undo,
    prevTiles: undo.prevTiles ? markRaw(undo.prevTiles) : null,
    expectedEditSeq: store.worldEditSeq,
  });
}

export function undoWorldTileEdit(): WorldTileUndoSnapshot | null {
  const snap = store.worldTileUndo;
  if (!snap || !store.worldData) return null;
  if (snap.kind === "tombstones") {
    if (store.worldEditSeq === snap.expectedEditSeq && snap.prevSigns) {
      store.worldData.signs = snap.prevSigns;
    } else if (snap.removedSigns && snap.removedSigns.length > 0) {
      store.worldData.signs = [...store.worldData.signs, ...snap.removedSigns];
    }
  } else if (snap.kind === "pixelart") {
    if (store.worldEditSeq === snap.expectedEditSeq) {
      if (snap.prevSigns) {
        store.worldData.signs = snap.prevSigns;
      }
      if (snap.prevChests && store.worldData.chests) {
        store.worldData.chests.chests = snap.prevChests;
      }
    } else {
      if (snap.removedSigns && snap.removedSigns.length > 0) {
        store.worldData.signs = [...store.worldData.signs, ...snap.removedSigns];
      }
      if (snap.removedChests && snap.removedChests.length > 0 && store.worldData.chests) {
        store.worldData.chests.chests = [...store.worldData.chests.chests, ...snap.removedChests];
      }
    }
  }
  setWorldModifiedTiles(snap.prevTiles, false);
  if (store.worldEditSeq === snap.expectedEditSeq) {
    store.worldModified = snap.prevModified;
  } else {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  store.worldTileUndo = null;
  return snap;
}

async function buildExportedWld() {
  const { blob, report } = await buildConvertedWldBlob(
    store.worldFile!,
    store.worldData!,
    store.worldTargetEdition,
    store.worldTargetVersion,
    store.worldModifiedTiles
  );
  const rawName = store.worldData!.fileName || 'world.wld';
  const outName = rawName.toLowerCase().endsWith('.wld') ? rawName : `${rawName}.wld`;
  return { blob, report, outName };
}

function showWldResultToast(actionText: string, outName: string, report: Awaited<ReturnType<typeof buildConvertedWldBlob>>['report'], backupPath?: string | null) {
  const editionLabel = t(store.worldTargetEdition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic');
  const targetInfo = findVersionInfo(store.worldTargetVersion);
  const verLabel = targetInfo ? targetInfo.gameVersion : `v${store.worldTargetVersion}`;
  const backupTip = backupPath
    ? t('common.store.autoBackupNote', { name: basenameOf(backupPath) })
    : '';

  if (report) {
    const cleaned: string[] = [];
    if (report.tilesCleared > 0) cleaned.push(t('common.store.wldCleanedTiles', { count: report.tilesCleared }));
    if (report.wallsCleared > 0) cleaned.push(t('common.store.wldCleanedWalls', { count: report.wallsCleared }));
    if (report.orphanChestsRemoved > 0) cleaned.push(t('common.store.wldCleanedChests', { count: report.orphanChestsRemoved }));
    if (report.chestItemsCleared > 0) cleaned.push(t('common.store.wldCleanedChestItems', { count: report.chestItemsCleared }));
    if (report.chestPrefixesReset > 0) cleaned.push(t('common.store.wldCleanedPrefixes', { count: report.chestPrefixesReset }));
    if (report.tileEntitiesRemoved > 0) cleaned.push(t('common.store.wldCleanedEntities', { count: report.tileEntitiesRemoved }));
    if (report.tileEntityItemsCleared > 0) cleaned.push(t('common.store.wldCleanedEntityItems', { count: report.tileEntityItemsCleared }));
    if (report.npcsRemoved + report.mobsRemoved > 0) {
      cleaned.push(t('common.store.wldCleanedNpcs', { count: report.npcsRemoved + report.mobsRemoved }));
    }
    const cleanTip =
      cleaned.length > 0
        ? t('common.store.wldCleanedNote', { summary: cleaned.join(t('common.store.wldCleanedJoiner')) })
        : '';
    showToast(
      t('common.store.wldResultToast', {
        action: actionText,
        name: outName,
        edition: editionLabel,
        version: verLabel,
        backupTip,
        cleanTip,
      }),
      cleaned.length > 0 ? 4500 : 3000
    );
  } else {
    showToast(
      t('common.store.wldResultToast', {
        action: actionText,
        name: outName,
        edition: editionLabel,
        version: verLabel,
        backupTip,
        cleanTip: '',
      }),
      3000
    );
  }
}

/**
 * 导出修改或跨版本转换后的 .wld 地图文件
 */
export async function exportWldFile() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(
      t(report ? 'common.store.wldActionExported' : 'common.store.wldActionGenerated'),
      outName,
      report
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.exportWldFailedTitle'),
      context: { fileName: store.worldData.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端原位写回 .wld 地图存档（写前自动生成独立 .terraflora.bak 备份；无来源路径时走另存为）
 */
export async function saveWldToDisk() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  if (!store.worldSourcePath) {
    return saveWldAs();
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = await writeSaveBytes(store.worldSourcePath, bytes, { backup: true });
    // 保持原 worldFile/worldData 偏移引用不变，避免二次编辑时 section 偏移错乱
    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(
      t('common.store.wldActionWritten'),
      basenameOf(res.path) || outName,
      report,
      res.backupPath
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.writeBackWldFailedTitle'),
      context: { fileName: store.worldData.fileName, sourcePath: store.worldSourcePath },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端另存为 .wld 地图存档并绑定新的来源路径
 */
export async function saveWldAs() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = await saveBytesAs(outName, bytes, 'world');
    if (!res) return;
    store.worldSourcePath = res.path;
    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(t('common.store.wldActionSaved'), basenameOf(res.path), report, res.backupPath);
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.saveAsWldFailedTitle'),
      context: { fileName: store.worldData.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 关闭当前已载入的地图存档，回到迎宾导入页
 */
export function closeWldFile() {
  store.worldFile = null;
  store.worldSourcePath = null;
  store.worldData = null;
  store.worldTargetVersion = 329;
  store.worldModified = false;
  store.worldEditSeq = 0;
  store.worldModifiedTiles = null;
  store.worldTilesRevision = 0;
  store.worldTileUndo = null;
  store.worldActiveTab = 'basic';
}

export function requestCloseWldFile() {
  if (!store.worldModified) {
    closeWldFile();
    return;
  }
  store.unsavedConfirm = {
    message: t('common.store.unsavedWldConfirm'),
    onConfirm: closeWldFile,
  };
}
