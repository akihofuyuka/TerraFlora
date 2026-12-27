import {
  type ItemData,
  type EditionType,
  findVersionInfo,
  resolveEditionTargetVersion,
  parsePlr,
  serializePlr,
  sanitizePlayerForVersion,
  createDefaultPlayer,
  unpackTempSlots,
  packTempSlots,
  isArmorSlotHidden,
  setArmorSlotHidden,
  unpackHiddenAccessories,
  packHiddenAccessories,
} from "../core/plr";
import {
  applyPartialImport,
  type ParsedPartialSource,
  type PartialImportSelection,
  type PartialImportSummary,
} from "../core/plrPartial";
import { AppError } from "../core/errors";
import { decryptPlr, encryptPlr } from "../core/crypto";
import { listSavesIn, saveBytesAs, writeNewSaveInDir, writeSaveBytes } from "../platform/saveStorage";
import { t } from "../i18n";
import {
  store,
  reportError,
  showToast,
  basenameOf,
  type SelectedSlotInfo,
  type DragNavTarget,
  type InventorySubTab,
} from "./state";
import { applyXdOverlay, removeXdOverlay } from "./dataLoader";

/**
 * 读取并解析用户上传的 .plr 存档 (自动识别 Relogic 及心动版)
 */
export async function loadPlrFile(file: File, options?: { sourcePath?: string | null }) {
  try {
    store.isLoading = true;
    const buffer = new Uint8Array(await file.arrayBuffer());
    if (buffer.length >= 12) {
      const rawMagic = new TextDecoder().decode(buffer.subarray(4, 11));
      if ((rawMagic === 'relogic' || rawMagic === 'xindong') && buffer[11] === 2) {
        throw new AppError('FILE_FORMAT', t('common.store.wrongWldInPlrTitle'), {
          suggestion: t('common.store.wrongWldInPlrSuggestion'),
          context: { fileName: file.name, fileSize: file.size, rawMagic, fileType: buffer[11] },
        });
      }
    }
    const decrypted = await decryptPlr(buffer);
    const player = parsePlr(decrypted);

    store.player = player;
    store.fileName = file.name;
    store.plrSourcePath = options?.sourcePath ?? null;
    store.plrTargetDir = null;
    store.isModified = false;
    store.selectedSlot = null;
    const initLoadout = (player.currentLoadoutIndex || 0) as 0 | 1 | 2;
    store.loadoutTab = initLoadout;
    store.equipmentSubTab = initLoadout;

    // 根据识别到的魔数与版本号自动对齐当前服类型与版本
    const magicStr = new TextDecoder().decode(player.magic);
    const edition: EditionType = magicStr === "xindong" ? "xindong" : "relogic";
    store.targetEdition = edition;
    store.targetVersion = resolveEditionTargetVersion(edition, player.version, edition);
    if (store.targetEdition === 'xindong') {
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }

    showToast(
      t('common.store.loadedPlayerToast', {
        name: player.name,
        edition: t(store.targetEdition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic'),
      })
    );
  } catch (err: any) {
    reportError(err, {
      code: 'FILE_FORMAT',
      title: t('common.store.parsePlrFailedTitle'),
      context: { fileName: file.name, fileSize: file.size },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 从零创建一个全新的空白角色 (默认经典模式、1.4.6 协议、标准初始工具)
 */
export async function createNewPlayer(
  name = "Player",
  edition: EditionType = "relogic",
  targetDir: string | null = null
) {
  try {
    const initVersion = resolveEditionTargetVersion(edition);
    const player = createDefaultPlayer(name, initVersion, edition);
    store.player = player;
    store.fileName = `${name}.plr`;
    store.plrSourcePath = null;
    store.plrTargetDir = targetDir;
    store.isModified = true;
    store.selectedSlot = null;
    store.loadoutTab = 0;
    store.equipmentSubTab = 0;
    store.targetEdition = edition;
    store.targetVersion = initVersion;
    store.activeTab = "character";
    if (edition === 'xindong') {
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }
    showToast(
      t('common.store.createdPlayerToast', {
        name,
        edition: t(edition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic'),
      })
    );
  } catch (err) {
    reportError(err, { code: 'ASSET_LOAD', title: t('common.store.initPlayerFailedTitle') });
  }
}

/**
 * 切换目标服务器类型 (国际服 relogic vs 国服 xindong)
 */
export async function setTargetEdition(edition: EditionType) {
  if (!store.player) return;
  try {
    const prevMagic = new TextDecoder().decode(store.player.magic);
    const prevEdition: EditionType | "unknown" =
      prevMagic === "xindong" ? "xindong" : prevMagic === "relogic" ? "relogic" : "unknown";
    store.targetEdition = edition;
    store.player.magic = new TextEncoder().encode(edition);
    store.isModified = true;
    if (edition === 'xindong') {
      const nextVer = resolveEditionTargetVersion('xindong', store.targetVersion, prevEdition);
      store.targetVersion = nextVer;
      store.player.version = nextVer;
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }
    const vInfo = findVersionInfo(store.targetVersion);
    const name =
      edition === "xindong"
        ? t('common.store.editionXdFull', { gameVersion: vInfo.gameVersion })
        : t('common.store.editionRelogicFull');
    showToast(t('common.store.switchedEditionToast', { name }));
  } catch (err) {
    reportError(err, { code: 'ASSET_LOAD', title: t('common.store.switchEditionFailedTitle') });
  }
}

/**
 * 切换目标游戏版本号 (v329, v279, v248, v230, v194 等)
 */
export function setTargetVersion(version: number) {
  if (!store.player) return;
  const num = Math.max(1, version || 1);
  store.targetVersion = num;
  store.player.version = num;
  store.isModified = true;
  const vInfo = findVersionInfo(num);
  showToast(t('common.store.switchedVersionToast', { label: vInfo.label }));
}

async function buildEncryptedPlr(): Promise<{
  bytes: Uint8Array;
  defaultName: string;
  removedItems: number;
}> {
  const player = store.player!;
  const { player: exportPlayer, removedItems } = sanitizePlayerForVersion(
    player,
    store.targetVersion,
    store.targetEdition
  );
  const serialized = serializePlr(exportPlayer, store.targetVersion, store.targetEdition);
  try {
    const verified = parsePlr(serialized);
    if (!verified.name && player.name) {
      throw new Error(t('common.store.verifyNameError'));
    }
  } catch (verifyErr) {
    throw new AppError('EXPORT_VERIFY', t('common.store.exportVerifyTitle'), {
      suggestion: t('common.store.exportVerifySuggestion'),
      context: { fileName: store.fileName, targetVersion: store.targetVersion, targetEdition: store.targetEdition },
      cause: verifyErr,
    });
  }
  const bytes = await encryptPlr(serialized);
  const defaultName = store.fileName || `${player.name || 'character'}.plr`;
  return { bytes, defaultName, removedItems };
}

/**
 * 序列化、加密并触发浏览器下载 .plr 存档
 */
export async function exportPlrFile() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();

    const blob = new Blob([bytes as any], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    store.isModified = false;
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.exportedPlrToast', { name: a.download, cleanTip }),
      removedItems > 0 ? 4000 : 2500
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.exportPlrFailedTitle'),
      context: { fileName: store.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

async function resolveNewPlayerFileName(
  targetDir: string,
  playerName: string,
  fallbackName: string
): Promise<string> {
  const cleanedName = playerName.trim().replace(/[\\/:*?"<>|]+/g, '_');
  const rawBase = cleanedName || fallbackName.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'Player';
  const stem = rawBase.replace(/\.plr$/i, '') || 'Player';

  const existingNames = new Set<string>();
  try {
    const entries = await listSavesIn(targetDir, 'player');
    for (const entry of entries) {
      existingNames.add(entry.name.toLowerCase());
    }
  } catch {
  }

  const primary = `${stem}.plr`;
  if (!existingNames.has(primary.toLowerCase())) {
    return primary;
  }
  for (let i = 1; i <= 999; i++) {
    const candidate = `${stem} (${i}).plr`;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return primary;
}

/**
 * 桌面端原位写回 .plr 存档（写前自动生成独立 .terraflora.bak 备份；无来源路径时走另存为）
 */
export async function savePlrToDisk() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  if (!store.plrSourcePath) {
    if (!store.plrTargetDir) {
      return savePlrAs();
    }
    try {
      store.isLoading = true;
      const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
      const targetName = await resolveNewPlayerFileName(
        store.plrTargetDir,
        store.player.name,
        store.fileName || defaultName
      );
      const res = await writeNewSaveInDir(store.plrTargetDir, targetName, bytes, 'player');
      store.plrSourcePath = res.path;
      store.fileName = basenameOf(res.path) || targetName;
      store.plrTargetDir = null;
      store.isModified = false;
      window.dispatchEvent(new CustomEvent('terraflora-refresh-library'));
      const cleanTip =
        removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
      showToast(
        t('common.store.savedPlrToDirToast', { name: store.fileName, cleanTip }),
        removedItems > 0 ? 4000 : 3000
      );
    } catch (err: any) {
      reportError(err, {
        code: 'EXPORT_VERIFY',
        title: t('common.store.saveNewPlrFailedTitle'),
        context: { fileName: store.fileName, targetDir: store.plrTargetDir },
      });
    } finally {
      store.isLoading = false;
    }
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
    const res = await writeSaveBytes(store.plrSourcePath, bytes, { backup: true });
    store.isModified = false;

    const name = basenameOf(res.path) || defaultName;
    const backupTip = res.backupPath
      ? t('common.store.autoBackupNote', { name: basenameOf(res.backupPath) })
      : '';
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.savedWriteBackToast', { name, backupTip, cleanTip }),
      removedItems > 0 ? 4000 : 3000
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.writeBackPlrFailedTitle'),
      context: { fileName: store.fileName, sourcePath: store.plrSourcePath },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端另存为 .plr 存档并绑定新的来源路径
 */
export async function savePlrAs() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
    const res = await saveBytesAs(defaultName, bytes, 'player');
    if (!res) return;

    store.plrSourcePath = res.path;
    store.fileName = basenameOf(res.path);
    store.isModified = false;

    const backupTip = res.backupPath
      ? t('common.store.originalBackupNote', { name: basenameOf(res.backupPath) })
      : '';
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.savedAsToast', { name: store.fileName, backupTip, cleanTip }),
      removedItems > 0 ? 4000 : 3000
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.saveAsPlrFailedTitle'),
      context: { fileName: store.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 关闭当前已载入的角色存档，回到迎宾导入页
 */
export function closePlrFile() {
  store.player = null;
  store.fileName = 'character.plr';
  store.plrSourcePath = null;
  store.plrTargetDir = null;
  store.isModified = false;
  store.selectedSlot = null;
  store.itemPickerOpen = false;
  store.loadoutTab = 0;
  store.equipmentSubTab = 0;
  store.activeTab = 'character';
  store.inventorySubTab = 'main';
  store.characterSubTab = 'base';
  removeXdOverlay();
}

export function requestClosePlrFile() {
  if (!store.isModified) {
    closePlrFile();
    return;
  }
  store.unsavedConfirm = {
    message: t('common.store.unsavedPlrConfirm'),
    onConfirm: closePlrFile,
  };
}

/**
 * 获取指定装备配置 (0, 1, 2) 的防具/饰品数组 (20 格)
 */
export function getLoadoutArmor(loadoutIdx: number): ItemData[] {
  if (!store.player) return [];
  if (loadoutIdx === store.player.currentLoadoutIndex) {
    return store.player.armor;
  }
  const ld = store.player.loadouts[loadoutIdx];
  return ld ? ld.armor : [];
}

/**
 * 获取指定装备配置 (0, 1, 2) 的染料数组 (10 格)
 */
export function getLoadoutDye(loadoutIdx: number): ItemData[] {
  if (!store.player) return [];
  if (loadoutIdx === store.player.currentLoadoutIndex) {
    return store.player.dye;
  }
  const ld = store.player.loadouts[loadoutIdx];
  return ld ? ld.dye : [];
}

/**
 * 将指定配置设为当前游戏内生效配置 (与游戏内 Swap 完全对齐)
 */
export function setActiveLoadout(targetIdx: number) {
  if (!store.player || targetIdx === store.player.currentLoadoutIndex || targetIdx < 0 || targetIdx > 2) return;
  const currentIdx = store.player.currentLoadoutIndex;

  // 1. 将当前生效的 armor/dye 存入当前 loadouts[currentIdx]
  const curLoadout = store.player.loadouts[currentIdx];
  if (curLoadout) {
    for (let i = 0; i < 20; i++) {
      const temp = curLoadout.armor[i];
      curLoadout.armor[i] = store.player.armor[i];
      store.player.armor[i] = temp;
    }
    for (let i = 0; i < 10; i++) {
      const temp = curLoadout.dye[i];
      curLoadout.dye[i] = store.player.dye[i];
      store.player.dye[i] = temp;
    }
  }

  // 2. 将目标 loadouts[targetIdx] 换入 store.player.armor / dye
  const tgtLoadout = store.player.loadouts[targetIdx];
  if (tgtLoadout) {
    for (let i = 0; i < 20; i++) {
      const temp = tgtLoadout.armor[i];
      tgtLoadout.armor[i] = store.player.armor[i];
      store.player.armor[i] = temp;
    }
    for (let i = 0; i < 10; i++) {
      const temp = tgtLoadout.dye[i];
      tgtLoadout.dye[i] = store.player.dye[i];
      store.player.dye[i] = temp;
    }
  }

  store.player.currentLoadoutIndex = targetIdx;
  setEquipmentSubTab(targetIdx as 0 | 1 | 2);

  // 同步 hideVisibleAccessory 位掩码：与游戏 TrySwitchingLoadout 中两次 EquipmentLoadout.Swap 一致
  const activeHide = unpackHiddenAccessories(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0);
  if (curLoadout?.hide) {
    for (let i = 0; i < 10; i++) {
      const temp = curLoadout.hide[i] ?? false;
      curLoadout.hide[i] = activeHide[i];
      activeHide[i] = temp;
    }
  }
  if (tgtLoadout?.hide) {
    for (let i = 0; i < 10; i++) {
      const temp = tgtLoadout.hide[i] ?? false;
      tgtLoadout.hide[i] = activeHide[i];
      activeHide[i] = temp;
    }
  }
  const packedHide = packHiddenAccessories(activeHide);
  store.player.hideVisual1 = packedHide.hideVisual1;
  store.player.hideVisual2 = packedHide.hideVisual2;

  store.isModified = true;
  store.selectedSlot = null;
  showToast(t('common.store.switchedLoadoutToast', { index: targetIdx + 1 }));
}

/**
 * 检查指定配装下的槽位外观是否隐藏
 * - 当前生效配装：hideVisibleAccessory 已随存档写入 hideVisual1 / hideVisual2，是唯一权威来源
 *   （loadouts[current].hide 在游戏内切换配装后可能是旧值）
 * - 未生效配装：使用各自 loadout.hide 中保存的状态
 */
export function isSlotHidden(loadoutIdx: number, slotIdx: number): boolean {
  if (!store.player) return false;
  if (loadoutIdx === (store.player.currentLoadoutIndex ?? 0)) {
    return isArmorSlotHidden(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0, slotIdx);
  }
  return Boolean(store.player.loadouts?.[loadoutIdx]?.hide?.[slotIdx]);
}

/**
 * 切换指定配装下的槽位外观隐藏状态
 * 当前生效配装仅改动 player.hideVisibleAccessory（与游戏内点击眼睛按钮一致）
 */
export function toggleSlotVisibility(loadoutIdx: number, slotIdx: number) {
  if (!store.player) return;

  if (loadoutIdx === (store.player.currentLoadoutIndex ?? 0)) {
    const nextVal = !isArmorSlotHidden(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0, slotIdx);
    setArmorSlotHidden(store.player, slotIdx, nextVal);
    store.isModified = true;
    return;
  }

  if (!store.player.loadouts) store.player.loadouts = [];
  while (store.player.loadouts.length <= loadoutIdx) {
    store.player.loadouts.push({
      armor: Array.from({ length: 20 }, () => ({ id: 0, stack: 0, prefix: 0 })),
      dye: Array.from({ length: 10 }, () => ({ id: 0, stack: 0, prefix: 0 })),
      hide: Array(10).fill(false),
    });
  }

  const ld = store.player.loadouts[loadoutIdx];
  if (!ld.hide) ld.hide = Array(10).fill(false);
  ld.hide[slotIdx] = !ld.hide[slotIdx];

  store.isModified = true;
}

/**
 * 检查特殊装备 (宠物/坐骑/矿车等) 是否隐藏
 */
export function isMiscHidden(miscIdx: number): boolean {
  if (!store.player || store.player.hideMisc === undefined) return false;
  return ((store.player.hideMisc >> miscIdx) & 1) === 1;
}

/**
 * 切换特殊装备隐藏状态
 */
export function toggleMiscVisibility(miscIdx: number) {
  if (!store.player) return;
  if (store.player.hideMisc === undefined) store.player.hideMisc = 0;
  store.player.hideMisc ^= (1 << miscIdx);
  store.isModified = true;
}

/**
 * 获取对应类型的物品槽数组引用
 */
export function getSlotArray(slotType: SelectedSlotInfo["slotType"], loadoutIdx = store.loadoutTab): ItemData[] {
  if (!store.player) return [];
  switch (slotType) {
    case "inventory": return store.player.inventory;
    case "armor": return getLoadoutArmor(loadoutIdx).slice(0, 10);
    case "armorVanity": return getLoadoutArmor(loadoutIdx).slice(10, 20);
    case "armorDye": return getLoadoutDye(loadoutIdx);
    case "miscEquips": return store.player.miscEquips;
    case "miscDyes": return store.player.miscDyes;
    case "bank": return store.player.bank;
    case "bank2": return store.player.bank2;
    case "bank3": return store.player.bank3;
    case "bank4": return store.player.bank4;
    case "tempSlot": return unpackTempSlots(store.player.tempBitmask, store.player.tempItems);
    case "refundSlot": return store.player.refunds;
    default: return [];
  }
}

/**
 * 获取对应槽位的真实底层数组引用及其真实下标 (支持 armorVanity 偏移及稀疏 tempSlot 同步)
 */
export function getTargetItemRef(slotType: SelectedSlotInfo["slotType"], index: number, loadoutIdx = store.loadoutTab): { arr: ItemData[]; realIdx: number; commit?: () => void } | null {
  if (!store.player) return null;
  if (slotType === "armor") {
    const arr = getLoadoutArmor(loadoutIdx);
    return { arr, realIdx: index };
  }
  if (slotType === "armorVanity") {
    const arr = getLoadoutArmor(loadoutIdx);
    return { arr, realIdx: index + 10 };
  }
  if (slotType === "armorDye") {
    const arr = getLoadoutDye(loadoutIdx);
    return { arr, realIdx: index };
  }
  if (slotType === "tempSlot") {
    const player = store.player;
    const slots = unpackTempSlots(player.tempBitmask, player.tempItems);
    return {
      arr: slots,
      realIdx: index,
      commit: () => {
        const packed = packTempSlots(slots);
        player.tempBitmask = packed.tempBitmask;
        player.tempItems = packed.tempItems;
      },
    };
  }
  const arr = getSlotArray(slotType, loadoutIdx);
  return { arr, realIdx: index };
}

function supportsFavorited(slotType: SelectedSlotInfo["slotType"]): boolean {
  if (slotType === "inventory" || slotType === "bank4") return true;
  // 1.4.6 (协议 >= 322) 起防具/时装/染料槽也支持序列化 favorited
  if (
    store.targetVersion >= 322 &&
    (slotType === "armor" || slotType === "armorVanity" || slotType === "armorDye")
  ) {
    return true;
  }
  return false;
}

function normalizeItemForSlot(item: ItemData, slotType: SelectedSlotInfo["slotType"]): ItemData {
  const copy: ItemData = { ...item };
  if (!supportsFavorited(slotType)) {
    delete copy.favorited;
  }
  return copy;
}

/**
 * 复制单个 Buff 槽位到全局剪贴板（跨角色保留）
 */
export function copyBuffSlot(buff: { type: number; time: number }) {
  store.copiedBuff = { type: buff.type, time: buff.time };
}

/**
 * 清空全局 Buff 剪贴板
 */
export function clearCopiedBuff() {
  store.copiedBuff = null;
}

/**
 * 切换装备页面当前查看的子标签（配置 1/2/3 或 特殊装备）
 */
export function setEquipmentSubTab(tab: 0 | 1 | 2 | "misc") {
  store.equipmentSubTab = tab;
  if (typeof tab === "number") {
    store.loadoutTab = tab;
  }
}

/**
 * 执行两个槽位间的数据互换/移动
 */
export function swapSlots(
  srcType: SelectedSlotInfo["slotType"],
  srcIndex: number,
  srcLoadoutIdx: number,
  tgtType: SelectedSlotInfo["slotType"],
  tgtIndex: number,
  tgtLoadoutIdx: number
) {
  const srcRef = getTargetItemRef(srcType, srcIndex, srcLoadoutIdx);
  const tgtRef =
    srcType === "tempSlot" && tgtType === "tempSlot" && srcRef
      ? { arr: srcRef.arr, realIdx: tgtIndex, commit: srcRef.commit }
      : getTargetItemRef(tgtType, tgtIndex, tgtLoadoutIdx);

  if (!srcRef || !tgtRef || !srcRef.arr[srcRef.realIdx] || !tgtRef.arr[tgtRef.realIdx]) return false;

  const srcItem = srcRef.arr[srcRef.realIdx];
  const tgtItem = tgtRef.arr[tgtRef.realIdx];
  srcRef.arr[srcRef.realIdx] = normalizeItemForSlot(tgtItem, srcType);
  tgtRef.arr[tgtRef.realIdx] = normalizeItemForSlot(srcItem, tgtType);

  srcRef.commit?.();
  if (tgtRef !== srcRef && tgtRef.commit !== srcRef.commit) {
    tgtRef.commit?.();
  }

  store.isModified = true;
  return true;
}

const INVENTORY_BAG_SLOT_MAP: Record<InventorySubTab, { slotType: SelectedSlotInfo["slotType"]; labelKey: string }> = {
  main: { slotType: "inventory", labelKey: "player.inventory.tabMain" },
  piggy: { slotType: "bank", labelKey: "player.inventory.tabPiggy" },
  safe: { slotType: "bank2", labelKey: "player.inventory.tabSafe" },
  forge: { slotType: "bank3", labelKey: "player.inventory.tabForge" },
  void: { slotType: "bank4", labelKey: "player.inventory.tabVoid" },
};

/**
 * 将正在拖拽（或指定的）物品移动到目标背包/仓库的第一个空格子
 */
export function moveSlotToInventoryBag(
  srcType: SelectedSlotInfo["slotType"],
  srcIndex: number,
  srcLoadoutIdx: number,
  targetBag: InventorySubTab
): boolean {
  if (!store.player) return false;
  const targetMeta = INVENTORY_BAG_SLOT_MAP[targetBag];
  const targetSlotType = targetMeta.slotType;
  if (srcType === targetSlotType) return false;

  const targetArr = getSlotArray(targetSlotType, srcLoadoutIdx);
  // 随身背包仅搜寻快捷栏与主背包 (0~49)，避免自动塞进钱币或弹药专槽
  const searchLimit = targetSlotType === "inventory" ? Math.min(50, targetArr.length) : targetArr.length;
  let emptyIdx = -1;
  for (let i = 0; i < searchLimit; i++) {
    if (!targetArr[i] || targetArr[i].id <= 0) {
      emptyIdx = i;
      break;
    }
  }

  const bagName = t(targetMeta.labelKey);
  if (emptyIdx === -1) {
    showToast(t('common.store.targetBagFullToast', { name: bagName }));
    return false;
  }

  const ok = swapSlots(srcType, srcIndex, srcLoadoutIdx, targetSlotType, emptyIdx, store.loadoutTab);
  if (ok) {
    vibrate(25);
    showToast(t('common.store.movedToBagToast', { name: bagName, slot: emptyIdx + 1 }));
  }
  return ok;
}

// ----------------- 拖拽（Drag & Drop）逻辑 -----------------
let hoverSwitchTimer: ReturnType<typeof setTimeout> | null = null;
let hoverSwitchKey: string | null = null;
let globalDragListenersAttached = false;

function vibrate(ms: number) {
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(ms);
  }
}

export function isDragHoverNav(kind: DragNavTarget["kind"], tab: string): boolean {
  return (
    store.dragState.isDragging &&
    store.dragState.hoverNavTarget?.kind === kind &&
    store.dragState.hoverNavTarget?.tab === tab
  );
}

type DragHitResult =
  | { kind: "slot"; slotType: SelectedSlotInfo["slotType"]; index: number; loadoutIdx: number }
  | { kind: "nav"; nav: DragNavTarget }
  | null;

function hitTestDragTarget(x: number, y: number): DragHitResult {
  if (typeof document === "undefined") return null;
  const targetElement = document.elementFromPoint(x, y);
  const slotEl = targetElement?.closest('[data-slot-type]');
  if (slotEl) {
    const slotType = slotEl.getAttribute('data-slot-type') as SelectedSlotInfo['slotType'];
    const index = parseInt(slotEl.getAttribute('data-slot-index') || '0', 10);
    const loadoutStr = slotEl.getAttribute('data-loadout-idx');
    const loadoutIdx = loadoutStr !== null && loadoutStr !== undefined ? parseInt(loadoutStr, 10) : store.loadoutTab;
    return { kind: "slot", slotType, index, loadoutIdx };
  }
  const navEl = targetElement?.closest('[data-drag-nav]');
  if (navEl) {
    const kind = navEl.getAttribute('data-drag-nav') as DragNavTarget['kind'] | null;
    const tab = navEl.getAttribute('data-drag-tab');
    if (kind && tab !== null) {
      return { kind: "nav", nav: { kind, tab } };
    }
  }
  return null;
}

function clearHoverSwitchTimer() {
  if (hoverSwitchTimer) {
    clearTimeout(hoverSwitchTimer);
    hoverSwitchTimer = null;
  }
  hoverSwitchKey = null;
}

function isNavTargetAlreadyActive(nav: DragNavTarget): boolean {
  if (nav.kind === "main-tab") return store.activeTab === nav.tab;
  if (nav.kind === "inventory-sub") return store.activeTab === "inventory" && store.inventorySubTab === nav.tab;
  if (nav.kind === "equipment-sub") return store.activeTab === "equipment" && String(store.equipmentSubTab) === nav.tab;
  return false;
}

function applyNavSwitch(nav: DragNavTarget) {
  if (nav.kind === "main-tab") {
    if (nav.tab === "inventory" || nav.tab === "equipment") {
      store.activeTab = nav.tab;
    }
  } else if (nav.kind === "inventory-sub") {
    store.activeTab = "inventory";
    store.inventorySubTab = nav.tab as InventorySubTab;
  } else if (nav.kind === "equipment-sub") {
    store.activeTab = "equipment";
    setEquipmentSubTab(nav.tab === "misc" ? "misc" : (Number(nav.tab) as 0 | 1 | 2));
  }
}

function updateHoverNavTarget(nav: DragNavTarget | null) {
  if (!nav || isNavTargetAlreadyActive(nav)) {
    clearHoverSwitchTimer();
    store.dragState.hoverNavTarget = null;
    return;
  }

  store.dragState.hoverNavTarget = nav;
  const key = `${nav.kind}:${nav.tab}`;
  if (hoverSwitchKey === key) return;

  clearHoverSwitchTimer();
  hoverSwitchKey = key;
  hoverSwitchTimer = setTimeout(() => {
    hoverSwitchTimer = null;
    hoverSwitchKey = null;
    if (!store.dragState.isDragging) return;
    applyNavSwitch(nav);
    store.dragState.hoverNavTarget = null;
    vibrate(15);
  }, 350);
}

function onGlobalMouseMove(e: MouseEvent) {
  updateDragPosition(e.clientX, e.clientY);
}

function onGlobalMouseUp(e: MouseEvent) {
  endDrag(e.clientX, e.clientY);
}

function onGlobalTouchMove(e: TouchEvent) {
  if (!store.dragState.isDragging || e.touches.length < 1) return;
  if (e.cancelable) e.preventDefault();
  const touch = e.touches[0];
  updateDragPosition(touch.clientX, touch.clientY);
}

function onGlobalTouchEnd(e: TouchEvent) {
  if (!store.dragState.isDragging) return;
  if (e.cancelable) e.preventDefault();
  const touch = e.changedTouches[0];
  endDrag(touch ? touch.clientX : store.dragState.x, touch ? touch.clientY : store.dragState.y);
}

function onGlobalTouchCancel() {
  cancelDrag();
}

function attachGlobalDragListeners() {
  if (typeof window === "undefined" || globalDragListenersAttached) return;
  globalDragListenersAttached = true;
  window.addEventListener("mousemove", onGlobalMouseMove);
  window.addEventListener("mouseup", onGlobalMouseUp);
  window.addEventListener("touchmove", onGlobalTouchMove, { passive: false });
  window.addEventListener("touchend", onGlobalTouchEnd, { passive: false });
  window.addEventListener("touchcancel", onGlobalTouchCancel);
}

function detachGlobalDragListeners() {
  if (typeof window === "undefined" || !globalDragListenersAttached) return;
  globalDragListenersAttached = false;
  window.removeEventListener("mousemove", onGlobalMouseMove);
  window.removeEventListener("mouseup", onGlobalMouseUp);
  window.removeEventListener("touchmove", onGlobalTouchMove);
  window.removeEventListener("touchend", onGlobalTouchEnd);
  window.removeEventListener("touchcancel", onGlobalTouchCancel);
}

export function startDrag(
  slotType: SelectedSlotInfo["slotType"],
  index: number,
  item: ItemData,
  loadoutIdx = store.loadoutTab,
  x: number,
  y: number,
  isTouch = false
) {
  // 拖拽启动时收起可能打开的抽屉，保证屏幕视野无遮挡
  store.selectedSlot = null;
  store.dragState.isDragging = true;
  store.dragState.sourceSlotType = slotType;
  store.dragState.sourceIndex = index;
  store.dragState.sourceLoadoutIdx = loadoutIdx;
  store.dragState.item = { ...item };
  store.dragState.x = x;
  store.dragState.y = y;
  store.dragState.isTouch = isTouch;
  store.dragState.hoverTarget = null;
  store.dragState.hoverNavTarget = null;
  clearHoverSwitchTimer();
  attachGlobalDragListeners();
}

export function updateDragPosition(x: number, y: number) {
  if (!store.dragState.isDragging) return;
  store.dragState.x = x;
  store.dragState.y = y;

  const hit = hitTestDragTarget(x, y);
  if (hit?.kind === "slot") {
    store.dragState.hoverTarget = {
      slotType: hit.slotType,
      index: hit.index,
      loadoutIdx: hit.loadoutIdx,
    };
    updateHoverNavTarget(null);
    return;
  }

  store.dragState.hoverTarget = null;
  updateHoverNavTarget(hit?.kind === "nav" ? hit.nav : null);
}

export function cancelDrag() {
  clearHoverSwitchTimer();
  detachGlobalDragListeners();
  store.dragState.isDragging = false;
  store.dragState.sourceSlotType = null;
  store.dragState.sourceIndex = -1;
  store.dragState.item = null;
  store.dragState.hoverTarget = null;
  store.dragState.hoverNavTarget = null;
}

export function endDrag(x: number, y: number) {
  if (!store.dragState.isDragging || !store.dragState.sourceSlotType) {
    cancelDrag();
    return;
  }

  const srcType = store.dragState.sourceSlotType;
  const srcIdx = store.dragState.sourceIndex;
  const srcLoadoutIdx = store.dragState.sourceLoadoutIdx ?? store.loadoutTab;

  const hit = hitTestDragTarget(x, y);
  if (hit?.kind === "slot") {
    if (srcType !== hit.slotType || srcIdx !== hit.index || srcLoadoutIdx !== hit.loadoutIdx) {
      const ok = swapSlots(srcType, srcIdx, srcLoadoutIdx, hit.slotType, hit.index, hit.loadoutIdx);
      if (ok) {
        vibrate(25);
        showToast(t('common.store.swappedSlotsToast'));
      }
    }
  } else if (hit?.kind === "nav") {
    const { kind, tab } = hit.nav;
    if (kind === "inventory-sub") {
      moveSlotToInventoryBag(srcType, srcIdx, srcLoadoutIdx, tab as InventorySubTab);
    } else if (kind === "main-tab" && tab === "inventory") {
      moveSlotToInventoryBag(srcType, srcIdx, srcLoadoutIdx, "main");
    }
  }

  cancelDrag();
}

/**
 * 格子点击交互：选中并查看槽位属性
 */
export function handleSlotClick(slotType: SelectedSlotInfo["slotType"], index: number, loadoutIdx = store.loadoutTab) {
  const targetRef = getTargetItemRef(slotType, index, loadoutIdx);
  if (!targetRef || !targetRef.arr[targetRef.realIdx]) return;

  store.selectedSlot = {
    slotType,
    index,
    item: targetRef.arr[targetRef.realIdx],
    loadoutIdx
  };
}

export function togglePlayerFavorite() {
  if (!store.player) return;
  store.player.isFavorite = store.player.isFavorite !== 0n ? 0n : 1n;
  store.isModified = true;
}

/**
 * 取消当前选中的格子
 */
export function deselectSlot() {
  store.selectedSlot = null;
}

/**
 * 修改当前选中的格子属性
 */
export function updateSelectedSlot(patch: Partial<ItemData>) {
  if (!store.selectedSlot) return;
  const targetRef = getTargetItemRef(store.selectedSlot.slotType, store.selectedSlot.index, store.selectedSlot.loadoutIdx ?? store.loadoutTab);
  if (!targetRef || !targetRef.arr[targetRef.realIdx]) return;

  const current = targetRef.arr[targetRef.realIdx];
  Object.assign(current, patch);
  targetRef.commit?.();
  store.selectedSlot.item = { ...current };
  store.isModified = true;
}

/**
 * 清空当前选中格子
 */
export function clearSelectedSlot() {
  updateSelectedSlot({ id: 0, stack: 0, prefix: 0, favorited: false });
  showToast(t('common.store.clearedSlotToast'));
}

/**
 * 一键满堆叠当前选中格子
 */
export function maxStackSelectedSlot() {
  if (!store.selectedSlot || store.selectedSlot.item.id <= 0) return;
  const it = store.itemsMap.get(store.selectedSlot.item.id);
  const max = it ? it.stack : 9999;
  updateSelectedSlot({ stack: max });
  showToast(t('common.store.maxStackSlotToast', { max }));
}

/** 按物品分类与官方伤害职业推断最合适的毕业词缀 */
export function resolveSmartGodPrefix(itemId: number): { prefixId: number; prefixName: string } {
  const it = store.itemsMap.get(itemId);
  const cat = it ? it.cat : "";
  const pick = (prefixId: number) => ({
    prefixId,
    prefixName: store.prefixesMap.get(prefixId)?.name ?? String(prefixId),
  });

  if (cat === "accessory") {
    return pick(72);
  }
  if (cat === "weapon") {
    if (it?.dmg === "ranged") return pick(82);
    if (it?.dmg === "magic") return pick(83);
    if (it?.dmg === "summon") return pick(57);
  }
  return pick(81);
}

export function applySmartGodPrefix() {
  if (!store.selectedSlot || store.selectedSlot.item.id <= 0) return;
  const { prefixId, prefixName } = resolveSmartGodPrefix(store.selectedSlot.item.id);
  updateSelectedSlot({ prefix: prefixId });
  showToast(t('common.store.appliedSmartPrefixToast', { name: prefixName }));
}

/**
 * 赋予特定词缀
 */
export function applyGodPrefixToSelected(prefixId: number) {
  const pfx = store.prefixesMap.get(prefixId);
  updateSelectedSlot({ prefix: prefixId });
  showToast(t('common.store.appliedPrefixToast', { name: pfx ? pfx.name : String(prefixId) }));
}

/**
 * 全背包一键满堆叠 (主背包 50 格)
 */
export function maxStackAllInventory() {
  if (!store.player) return;
  let count = 0;
  for (let i = 0; i < 50; i++) {
    const item = store.player.inventory[i];
    if (item && item.id > 0) {
      const it = store.itemsMap.get(item.id);
      item.stack = it ? it.stack : 9999;
      count++;
    }
  }
  store.isModified = true;
  showToast(t('common.store.maxStackInvToast', { count }));
}

/**
 * 当前仓库一键满堆叠
 */
export function maxStackCurrentBank() {
  if (!store.player) return;
  const arr = getSlotArray(store.inventorySubTab === "piggy" ? "bank" :
                           store.inventorySubTab === "safe" ? "bank2" :
                           store.inventorySubTab === "forge" ? "bank3" : "bank4");
  let count = 0;
  for (const item of arr) {
    if (item && item.id > 0) {
      const it = store.itemsMap.get(item.id);
      item.stack = it ? it.stack : 9999;
      count++;
    }
  }
  store.isModified = true;
  showToast(t('common.store.maxStackBankToast', { count }));
}

/**
 * 替换选中格子的物品
 */
export function replaceSelectedWithItem(itemId: number) {
  if (!store.selectedSlot) return;
  const it = store.itemsMap.get(itemId);
  const defaultStack = it ? (it.cat === "armor" || it.cat === "accessory" ? 1 : Math.min(it.stack, 9999)) : 1;
  updateSelectedSlot({
    id: itemId,
    stack: defaultStack,
    prefix: 0
  });
  store.itemPickerOpen = false;
  showToast(t('common.store.replacedItemToast', { name: it ? it.name : String(itemId) }));
}

/**
 * 将物品添加到主背包的第一个空格子
 */
export function addItemToFirstEmpty(itemId: number) {
  if (!store.player) return false;
  const inv = store.player.inventory;
  const emptyIdx = inv.findIndex(x => x.id === 0);
  if (emptyIdx === -1) {
    showToast(t('common.store.inventoryFullToast'));
    return false;
  }
  const it = store.itemsMap.get(itemId);
  const defaultStack = it ? (it.cat === "armor" || it.cat === "accessory" ? 1 : Math.min(it.stack, 9999)) : 1;
  inv[emptyIdx] = {
    id: itemId,
    stack: defaultStack,
    prefix: 0,
    favorited: false
  };
  store.isModified = true;
  showToast(t('common.store.addedItemToast', { slot: emptyIdx + 1, name: it ? it.name : String(itemId) }));
  return true;
}

/**
 * 将部分角色数据（来自另一个 .plr 或局部预设 JSON）应用到当前角色
 */
export function applyPlayerPartialImport(
  source: ParsedPartialSource,
  selection: PartialImportSelection
): PartialImportSummary | null {
  if (!store.player) return null;
  const { player: nextPlayer, summary } = applyPartialImport(
    store.player,
    source,
    selection,
    store.targetVersion,
    store.targetEdition
  );
  if (summary.appliedModules === 0) return summary;
  store.player = nextPlayer;
  store.selectedSlot = null;
  store.isModified = true;
  return summary;
}
