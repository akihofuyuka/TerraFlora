import type { SaveStorageAdapter } from './types';

function unsupported(feature: string): never {
  throw new Error(`当前网页版环境不支持${feature}`);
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
    unsupported('直接读取本地路径');
  },

  async readSaveHead() {
    unsupported('直接读取本地路径');
  },

  async writeSaveBytes() {
    unsupported('原位写回本地存档');
  },

  async saveBytesAs() {
    return null;
  },

  async renameSave() {
    unsupported('重命名本地存档');
  },

  async copySave() {
    unsupported('复制本地存档');
  },

  async backupSave() {
    unsupported('备份本地存档');
  },

  async restoreBackup() {
    unsupported('恢复本地备份');
  },

  async deleteSave() {
    unsupported('删除本地存档');
  },

  async deletePath() {
    unsupported('删除本地文件');
  },
};
