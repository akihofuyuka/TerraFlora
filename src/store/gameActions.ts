import { markRaw } from "vue";
import { serializeGameConfig, type ParsedGameConfig } from "../core/gameConfig";
import {
  serializeAchievementsBytes,
  type ParsedAchievementsFile,
} from "../core/achievements";
import { serializeServersDat, type ParsedServersFile } from "../core/serversDat";
import { serializeFavoritesJson, type ParsedFavoritesFile } from "../core/favoritesJson";
import { serializeInputProfiles, type ParsedInputProfiles } from "../core/inputProfiles";
import {
  writeAchievementsRawBytes,
  writeFavoritesText,
  writeGameConfigText,
  writeInputProfilesText,
  writeMobileLayoutText,
  writeServersRawBytes,
  type GameRootSource,
} from "../platform/gameRoot";
import { exportFile, formatExportToast } from "../platform/exportFile";
import { t } from "../i18n";
import { store, showToast } from "./state";

export function setGameConfigState(
  cfg: ParsedGameConfig | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.gameConfig = cfg ? markRaw(cfg) : null;
  store.gameConfigVersion++;
  store.gameConfigFileName = options?.fileName || "config.json";
  store.gameConfigSource = options?.source ?? null;
  store.gameConfigModified = false;
}

export function touchGameConfig() {
  store.gameConfigVersion++;
  store.gameConfigModified = true;
}

async function runGameFileSave(options: {
  write: () => Promise<{ backupPath: string | null }>;
  onSaved: () => void;
  savedKey: string;
  savedBackupKey: string;
  failedKey: string;
  name?: string;
}) {
  const params = options.name ? { name: options.name } : undefined;
  try {
    const res = await options.write();
    options.onSaved();
    showToast(
      res.backupPath
        ? t(options.savedBackupKey, params ?? {})
        : t(options.savedKey, params ?? {})
    );
  } catch (err: unknown) {
    showToast(
      t(options.failedKey, {
        ...(params ?? {}),
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

async function runGameFileExport(options: {
  fileName: string;
  data: string | Uint8Array;
  kind: 'json' | 'binary';
}) {
  const res = await exportFile({
    fileName: options.fileName,
    mimeType: options.kind === 'json' ? 'application/json;charset=utf-8' : 'application/octet-stream',
    category: options.kind === 'json' ? 'json' : 'file',
    data: options.data,
  });
  showToast(formatExportToast(options.fileName, res));
}

export async function saveGameConfigToDisk() {
  if (!store.gameConfig || !store.gameConfigSource) return;
  const cfg = store.gameConfig;
  const src = store.gameConfigSource;
  await runGameFileSave({
    write: () => writeGameConfigText(src, serializeGameConfig(cfg)),
    onSaved: () => { store.gameConfigModified = false; },
    savedKey: 'common.gameConfig.savedToast',
    savedBackupKey: 'common.gameConfig.savedWithBackupToast',
    failedKey: 'common.gameConfig.saveFailedToast',
  });
}

export async function exportGameConfigFile() {
  if (!store.gameConfig) return;
  await runGameFileExport({
    fileName: store.gameConfigFileName || 'config.json',
    data: serializeGameConfig(store.gameConfig),
    kind: 'json',
  });
}

export function setAchievementsState(
  file: ParsedAchievementsFile | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.achievements = file ? markRaw(file) : null;
  store.achievementsVersion++;
  store.achievementsFileName = options?.fileName || "achievements.dat";
  store.achievementsSource = options?.source ?? null;
  store.achievementsModified = false;
}

export function touchAchievements() {
  store.achievementsVersion++;
  store.achievementsModified = true;
}

export async function saveAchievementsToDisk() {
  if (!store.achievements || !store.achievementsSource?.accountDir) return;
  const file = store.achievements;
  const src = store.achievementsSource;
  const targetName = store.achievementsFileName || 'achievements.dat';
  await runGameFileSave({
    write: async () => writeAchievementsRawBytes(src, await serializeAchievementsBytes(file)),
    onSaved: () => { store.achievementsModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: targetName,
  });
}

export async function exportAchievementsFile() {
  if (!store.achievements) return;
  await runGameFileExport({
    fileName: store.achievementsFileName || 'achievements.dat',
    data: await serializeAchievementsBytes(store.achievements),
    kind: 'binary',
  });
}

export function setServersState(
  file: ParsedServersFile | null,
  options?: { fileName?: string; relPath?: string; source?: GameRootSource | null }
) {
  store.servers = file ? markRaw(file) : null;
  store.serversVersion++;
  const fileName = options?.fileName || "servers.dat";
  store.serversFileName = fileName;
  store.serversRelPath = options?.relPath || fileName;
  store.serversSource = options?.source ?? null;
  store.serversModified = false;
}

export function touchServers() {
  store.serversVersion++;
  store.serversModified = true;
}

export async function saveServersToDisk() {
  if (!store.servers || !store.serversSource?.configDir) return;
  const file = store.servers;
  const src = store.serversSource;
  const targetName = store.serversFileName || 'servers.dat';
  const targetRelPath = store.serversRelPath || targetName;
  await runGameFileSave({
    write: () => writeServersRawBytes(src, serializeServersDat(file), targetRelPath),
    onSaved: () => { store.serversModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: targetName,
  });
}

export async function exportServersFile() {
  if (!store.servers) return;
  await runGameFileExport({
    fileName: store.serversFileName || 'servers.dat',
    data: serializeServersDat(store.servers),
    kind: 'binary',
  });
}

export function setFavoritesState(
  file: ParsedFavoritesFile | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.favorites = file ? markRaw(file) : null;
  store.favoritesVersion++;
  store.favoritesFileName = options?.fileName || "favorites.json";
  store.favoritesSource = options?.source ?? null;
  store.favoritesModified = false;
}

export function touchFavorites() {
  store.favoritesVersion++;
  store.favoritesModified = true;
}

export async function saveFavoritesToDisk() {
  if (!store.favorites || !store.favoritesSource) return;
  const file = store.favorites;
  const src = store.favoritesSource;
  await runGameFileSave({
    write: () => writeFavoritesText(src, serializeFavoritesJson(file)),
    onSaved: () => { store.favoritesModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: 'favorites.json',
  });
}

export async function exportFavoritesFile() {
  if (!store.favorites) return;
  await runGameFileExport({
    fileName: store.favoritesFileName || 'favorites.json',
    data: serializeFavoritesJson(store.favorites),
    kind: 'json',
  });
}

export function setInputProfilesState(
  file: ParsedInputProfiles | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.inputProfiles = file ? markRaw(file) : null;
  store.inputProfilesVersion++;
  store.inputProfilesFileName = options?.fileName || "input profiles.json";
  store.inputProfilesSource = options?.source ?? null;
  store.inputProfilesModified = false;
}

export function touchInputProfiles() {
  store.inputProfilesVersion++;
  store.inputProfilesModified = true;
}

export async function saveInputProfilesToDisk() {
  if (!store.inputProfiles || !store.inputProfilesSource) return;
  const file = store.inputProfiles;
  const src = store.inputProfilesSource;
  await runGameFileSave({
    write: () => writeInputProfilesText(src, serializeInputProfiles(file)),
    onSaved: () => { store.inputProfilesModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: 'input profiles.json',
  });
}

export async function exportInputProfilesFile() {
  if (!store.inputProfiles) return;
  await runGameFileExport({
    fileName: store.inputProfilesFileName || 'input profiles.json',
    data: serializeInputProfiles(store.inputProfiles),
    kind: 'json',
  });
}

export function setMobileLayoutState(
  text: string | null,
  options: {
    kind: "virtualControls" | "interfaceProfiles";
    source?: GameRootSource | null;
    modified?: boolean;
  }
) {
  store.mobileLayoutKind = options.kind;
  store.mobileLayoutText = text;
  store.mobileLayoutFileName =
    options.kind === "virtualControls" ? "VirtualControls.json" : "InterfaceProfiles.json";
  store.mobileLayoutSource = options.source ?? null;
  store.mobileLayoutModified = Boolean(options.modified);
}

export async function saveMobileLayoutToDisk() {
  if (!store.mobileLayoutText || !store.mobileLayoutSource) return;
  const text = store.mobileLayoutText;
  const src = store.mobileLayoutSource;
  const kind = store.mobileLayoutKind;
  const name = store.mobileLayoutFileName;
  await runGameFileSave({
    write: () => writeMobileLayoutText(src, kind, text),
    onSaved: () => { store.mobileLayoutModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name,
  });
}

export async function exportMobileLayoutFile() {
  if (!store.mobileLayoutText) return;
  await runGameFileExport({
    fileName: store.mobileLayoutFileName,
    data: store.mobileLayoutText,
    kind: 'json',
  });
}

export interface ActiveGameFileAction {
  canWriteBack: boolean;
  modified: boolean;
  exportLabelKey: string;
  save: () => Promise<void>;
  exportFile: () => Promise<void>;
}

export function clearAllGameStates() {
  store.gameLoadedSourceId = null;
  setGameConfigState(null);
  setAchievementsState(null);
  setServersState(null);
  setFavoritesState(null);
  setInputProfilesState(null);
  setMobileLayoutState(null, { kind: 'virtualControls', source: null });
}

/** Resolve the single active file save/export action for TopBar & Ctrl+S when in Game Config tool. */
export function getActiveGameFileAction(): ActiveGameFileAction | null {
  switch (store.gameActiveSubTab) {
    case "settings":
    case "packs":
      if (!store.gameConfig) return null;
      return {
        canWriteBack: Boolean(store.gameConfigSource?.configDir),
        modified: store.gameConfigModified,
        exportLabelKey: "common.gameConfig.exportJson",
        save: saveGameConfigToDisk,
        exportFile: exportGameConfigFile,
      };
    case "achievements":
      if (!store.achievements) return null;
      return {
        canWriteBack: Boolean(store.achievementsSource?.accountDir),
        modified: store.achievementsModified,
        exportLabelKey: "common.gameConfig.achievements.exportDat",
        save: saveAchievementsToDisk,
        exportFile: exportAchievementsFile,
      };
    case "servers":
      if (!store.servers) return null;
      return {
        canWriteBack: Boolean(store.serversSource?.configDir),
        modified: store.serversModified,
        exportLabelKey: "common.gameConfig.achievements.exportDat",
        save: saveServersToDisk,
        exportFile: exportServersFile,
      };
    case "favorites":
      if (!store.favorites) return null;
      return {
        canWriteBack: Boolean(store.favoritesSource?.accountDir),
        modified: store.favoritesModified,
        exportLabelKey: "common.gameConfig.exportJson",
        save: saveFavoritesToDisk,
        exportFile: exportFavoritesFile,
      };
    case "controls":
      if (store.inputProfiles) {
        return {
          canWriteBack: Boolean(store.inputProfilesSource?.configDir),
          modified: store.inputProfilesModified,
          exportLabelKey: "common.gameConfig.exportJson",
          save: saveInputProfilesToDisk,
          exportFile: exportInputProfilesFile,
        };
      }
      if (store.mobileLayoutText) {
        return {
          canWriteBack: Boolean(store.mobileLayoutSource?.configDir),
          modified: store.mobileLayoutModified,
          exportLabelKey: "common.gameConfig.exportJson",
          save: saveMobileLayoutToDisk,
          exportFile: exportMobileLayoutFile,
        };
      }
      return null;
  }
}

export function isAnyGameFileModified(): boolean {
  return Boolean(
    (store.gameConfig && store.gameConfigModified) ||
    (store.achievements && store.achievementsModified) ||
    (store.servers && store.serversModified) ||
    (store.favorites && store.favoritesModified) ||
    (store.inputProfiles && store.inputProfilesModified) ||
    (store.mobileLayoutText && store.mobileLayoutModified)
  );
}
