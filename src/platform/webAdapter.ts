import { t } from '@/i18n';
import type { SaveStorageAdapter } from './types';

function unsupported(key: string): never {
  throw new Error(t(key));
}

export const webAdapter: SaveStorageAdapter = {
  kind: 'web',
  capabilities: {
    nativeLibrary: false,
    writeBack: false,
    pickFolder: false,
    pickFile: false,
    saveAsDialog: false,
    showInFolder: false,
    shareFile: false,
  },

  async resolveDefaultDirs() {
    return { players: '', worlds: '' };
  },

  async resolveSaveDir() {
    return '';
  },

  async pickSaveFolder() {
    return null;
  },

  async pickSaveFile() {
    return null;
  },

  async listSavesIn() {
    return [];
  },

  async listSaveLibrary() {
    return [];
  },

  async readSaveBytes() {
    unsupported('errors.save.webUnsupportedRead');
  },

  async readSaveHead() {
    unsupported('errors.save.webUnsupportedRead');
  },

  async writeSaveBytes() {
    unsupported('errors.save.webUnsupportedWrite');
  },

  async saveBytesAs() {
    return null;
  },

  async renameSave() {
    unsupported('errors.save.webUnsupportedRename');
  },

  async copySave() {
    unsupported('errors.save.webUnsupportedCopy');
  },

  async backupSave() {
    unsupported('errors.save.webUnsupportedBackup');
  },

  async restoreBackup() {
    unsupported('errors.save.webUnsupportedRestore');
  },

  async deleteSave() {
    unsupported('errors.save.webUnsupportedDelete');
  },

  async deletePath() {
    unsupported('errors.save.webUnsupportedDeleteFile');
  },
};
