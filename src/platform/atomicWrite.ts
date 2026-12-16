import { t } from '@/i18n';
import { translateNativeErrorMessage } from '@/i18n/nativeErrors';
import { autoBackupPathFor } from './backups';
import type { WriteSaveOptions, WriteSaveResult } from './types';

export const TMP_SUFFIX = '.terraflora.tmp';

const WINDOWS_INVALID_NAME_RE = /[<>:"/\\|?*\x00-\x1f]/;

export interface AtomicFsOps {
  exists(path: string): Promise<boolean>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  copyFile(fromPath: string, toPath: string): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  remove(path: string): Promise<void>;
}

/** 校验用户输入的存档文件名（不含扩展名），阻断路径分隔符与 Windows 非法字符 */
export function validateSaveBaseName(baseName: string): string {
  const trimmed = baseName.trim();
  if (!trimmed) {
    throw new Error(t('errors.save.nameEmpty'));
  }
  if (trimmed === '.' || trimmed === '..') {
    throw new Error(t('errors.save.nameDots'));
  }
  if (trimmed.endsWith('.')) {
    throw new Error(t('errors.save.nameTrailingDot'));
  }
  if (WINDOWS_INVALID_NAME_RE.test(trimmed)) {
    throw new Error(t('errors.save.nameInvalidChars'));
  }
  return trimmed;
}

/** 生成用于独立备份文件名的本地时间戳 (YYYYMMDD-HHmmss) */
export function formatBackupStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

/**
 * 原子写入并可选自动备份原文件：
 * 1. 先写独立临时文件 `.terraflora.tmp`
 * 2. 若目标存在且开启 backup，复制到 `<base>.terraflora.<ext>.bak`（绝不覆盖游戏自带的 `.bak`）
 * 3. rename 临时文件覆盖目标文件；失败时清理残余 `.tmp`
 */
export async function atomicWriteWithBackup(
  fsOps: AtomicFsOps,
  targetPath: string,
  bytes: Uint8Array,
  options?: WriteSaveOptions
): Promise<WriteSaveResult> {
  const tmpPath = `${targetPath}${TMP_SUFFIX}`;
  const shouldBackup = options?.backup !== false;
  let backupPath: string | null = null;

  try {
    await fsOps.writeFile(tmpPath, bytes);

    const targetExists = await fsOps.exists(targetPath);
    if (shouldBackup && targetExists) {
      const candidateBackup = autoBackupPathFor(targetPath);
      if (await fsOps.exists(candidateBackup)) {
        await fsOps.remove(candidateBackup);
      }
      await fsOps.copyFile(targetPath, candidateBackup);
      backupPath = candidateBackup;
    }

    await fsOps.rename(tmpPath, targetPath);
    return { path: targetPath, backupPath };
  } catch (err) {
    try {
      if (await fsOps.exists(tmpPath)) {
        await fsOps.remove(tmpPath);
      }
    } catch {
      // 忽略清理临时文件失败，保留原始异常
    }
    const rawDetail = err instanceof Error ? err.message : String(err);
    const detail = translateNativeErrorMessage(rawDetail);
    throw new Error(t('errors.save.writeFailed', { detail }));
  }
}
