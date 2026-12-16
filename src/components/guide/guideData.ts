import { t } from '@/i18n';

export type GuideStepId =
  | 'start'
  | 'select_os'
  | 'select_goal'
  | 'pc_goal'
  | 'pc_final'
  | 'android_prep'
  | 'android_check_perm'
  | 'shizuku_guide'
  | 'android_final'
  | 'ios_final';

export type PlatformType = 'mobile' | 'pc' | null;
export type OsType = 'android' | 'ios' | null;
export type EditionChoice = 'xd' | 'normal' | null;
export type GoalType = 'save' | 'patch' | 'editor' | 'mod' | 'resourcepack' | null;
export type DesktopOs = 'windows' | 'macos' | 'linux';

export interface DeviceHint {
  platform: 'mobile' | 'pc';
  mobileOs: 'android' | 'ios' | null;
  desktopOs: DesktopOs;
}

export interface WizardState {
  history: GuideStepId[];
  platform: PlatformType;
  os: OsType;
  edition: EditionChoice;
  goal: GoalType;
  hasDataPerm: boolean | null;
}

export interface EditionMeta {
  isXD: boolean;
  name: string;
  androidPkg: string;
  worldDir: string;
  playerDir: string;
}

export interface PcPathInfo {
  os: DesktopOs;
  label: string;
  path: string;
  displayKey?: string;
  shortcutKey: string;
}

export interface QuickPathEntry {
  id: string;
  group: 'pc' | 'extras' | 'android' | 'ios';
  titleKey: string;
  savePath?: string;
  savePathKey?: string;
  primaryLabelKey?: string;
  patchPath?: string;
  patchPathKey?: string;
  secondaryLabelKey?: string;
  copyText?: string;
  copyLabelKey?: string;
  tipKey: string;
}

export interface FaqItem {
  id: string;
  titleKey: string;
  bodyKey: string;
}

export const STEP_PROGRESS: Record<GuideStepId, number> = {
  start: 15,
  select_os: 30,
  select_goal: 45,
  pc_goal: 45,
  android_prep: 56,
  android_check_perm: 66,
  shizuku_guide: 82,
  pc_final: 100,
  android_final: 100,
  ios_final: 100,
};

export function detectDeviceHint(): DeviceHint {
  if (typeof navigator === 'undefined') {
    return { platform: 'pc', mobileOs: null, desktopOs: 'windows' };
  }
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) {
    return { platform: 'mobile', mobileOs: 'android', desktopOs: 'windows' };
  }
  // iPadOS 13+ Safari 默认把 UA 汇报为 Macintosh，结合触控点数识别为 iOS/iPadOS
  const isIpadDesktopUa = /Mac OS X|Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isIpadDesktopUa) {
    return { platform: 'mobile', mobileOs: 'ios', desktopOs: 'macos' };
  }
  if (/Mac OS X|Macintosh/i.test(ua)) {
    return { platform: 'pc', mobileOs: null, desktopOs: 'macos' };
  }
  if (/Linux/i.test(ua)) {
    return { platform: 'pc', mobileOs: null, desktopOs: 'linux' };
  }
  return { platform: 'pc', mobileOs: null, desktopOs: 'windows' };
}

export const PC_PATHS: PcPathInfo[] = [
  {
    os: 'windows',
    label: 'Windows',
    path: 'shell:Personal',
    displayKey: 'guide.quick.pcPaths.windows.display',
    shortcutKey: 'guide.quick.pcPaths.windows.shortcut',
  },
  {
    os: 'macos',
    label: 'macOS',
    path: '~/Library/Application Support/Terraria',
    shortcutKey: 'guide.quick.pcPaths.macos.shortcut',
  },
  {
    os: 'linux',
    label: 'Linux',
    path: '~/.local/share/Terraria',
    shortcutKey: 'guide.quick.pcPaths.linux.shortcut',
  },
];

export const QUICK_PATH_ENTRIES: QuickPathEntry[] = [
  {
    id: 'pc-win',
    group: 'pc',
    titleKey: 'guide.quick.entries.pcWin.title',
    savePathKey: 'guide.quick.entries.pcWin.savePath',
    copyText: 'shell:Personal',
    copyLabelKey: 'guide.quick.entries.pcWin.copyLabel',
    tipKey: 'guide.quick.entries.pcWin.tip',
  },
  {
    id: 'pc-mac',
    group: 'pc',
    titleKey: 'guide.quick.entries.pcMac.title',
    savePath: '~/Library/Application Support/Terraria',
    copyText: '~/Library/Application Support/Terraria',
    tipKey: 'guide.quick.entries.pcMac.tip',
  },
  {
    id: 'pc-linux',
    group: 'pc',
    titleKey: 'guide.quick.entries.pcLinux.title',
    savePath: '~/.local/share/Terraria',
    copyText: '~/.local/share/Terraria',
    tipKey: 'guide.quick.entries.pcLinux.tip',
  },
  {
    id: 'extras-mods',
    group: 'extras',
    titleKey: 'guide.quick.entries.extrasMods.title',
    primaryLabelKey: 'guide.quick.entries.extrasMods.primaryLabel',
    savePathKey: 'guide.quick.entries.extrasMods.savePath',
    secondaryLabelKey: 'guide.quick.entries.extrasMods.secondaryLabel',
    patchPathKey: 'guide.quick.entries.extrasMods.patchPath',
    copyText: '1281930',
    copyLabelKey: 'guide.quick.entries.extrasMods.copyLabel',
    tipKey: 'guide.quick.entries.extrasMods.tip',
  },
  {
    id: 'extras-resourcepacks',
    group: 'extras',
    titleKey: 'guide.quick.entries.extrasResourcepacks.title',
    primaryLabelKey: 'guide.quick.entries.extrasResourcepacks.primaryLabel',
    savePathKey: 'guide.quick.entries.extrasResourcepacks.savePath',
    secondaryLabelKey: 'guide.quick.entries.extrasResourcepacks.secondaryLabel',
    patchPathKey: 'guide.quick.entries.extrasResourcepacks.patchPath',
    copyText: '105600',
    copyLabelKey: 'guide.quick.entries.extrasResourcepacks.copyLabel',
    tipKey: 'guide.quick.entries.extrasResourcepacks.tip',
  },
  {
    id: 'android-xd',
    group: 'android',
    titleKey: 'guide.quick.entries.androidXd.title',
    savePathKey: 'guide.quick.entries.androidXd.savePath',
    patchPath: 'Android/data/com.xd.terraria/files/il2cpp/Metadata',
    copyText: 'com.xd.terraria',
    copyLabelKey: 'guide.quick.entries.androidXd.copyLabel',
    tipKey: 'guide.quick.entries.androidXd.tip',
  },
  {
    id: 'android-global',
    group: 'android',
    titleKey: 'guide.quick.entries.androidGlobal.title',
    savePath: 'Android/data/com.and.games505.TerrariaPaid',
    patchPath: 'Android/data/com.and.games505.TerrariaPaid/files/il2cpp/Metadata',
    copyText: 'com.and.games505.TerrariaPaid',
    copyLabelKey: 'guide.quick.entries.androidGlobal.copyLabel',
    tipKey: 'guide.quick.entries.androidGlobal.tip',
  },
  {
    id: 'ios-xd',
    group: 'ios',
    titleKey: 'guide.quick.entries.iosXd.title',
    savePathKey: 'guide.quick.entries.iosXd.savePath',
    tipKey: 'guide.quick.entries.iosXd.tip',
  },
  {
    id: 'ios-global',
    group: 'ios',
    titleKey: 'guide.quick.entries.iosGlobal.title',
    savePathKey: 'guide.quick.entries.iosGlobal.savePath',
    copyText: 'Terraria',
    tipKey: 'guide.quick.entries.iosGlobal.tip',
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  { id: 'xd-id', titleKey: 'guide.quick.faqItems.xdId.title', bodyKey: 'guide.quick.faqItems.xdId.body' },
  { id: 'not-showing', titleKey: 'guide.quick.faqItems.notShowing.title', bodyKey: 'guide.quick.faqItems.notShowing.body' },
  { id: 'pc-usb-empty', titleKey: 'guide.quick.faqItems.pcUsbEmpty.title', bodyKey: 'guide.quick.faqItems.pcUsbEmpty.body' },
  { id: 'ios-cable', titleKey: 'guide.quick.faqItems.iosCable.title', bodyKey: 'guide.quick.faqItems.iosCable.body' },
  { id: 'patch-crash', titleKey: 'guide.quick.faqItems.patchCrash.title', bodyKey: 'guide.quick.faqItems.patchCrash.body' },
  { id: 'file-ext', titleKey: 'guide.quick.faqItems.fileExt.title', bodyKey: 'guide.quick.faqItems.fileExt.body' },
];

export function getEditionMeta(edition: EditionChoice): EditionMeta {
  const isXD = edition === 'xd';
  return {
    isXD,
    name: t(isXD ? 'guide.editions.xd' : 'guide.editions.global'),
    androidPkg: isXD ? 'com.xd.terraria' : 'com.and.games505.TerrariaPaid',
    worldDir: 'Worlds',
    playerDir: 'Players',
  };
}

export function getStepCrumbLabel(stepId: GuideStepId, state: WizardState): string {
  if (stepId === 'start' && state.platform) {
    if (state.platform === 'pc') return t('guide.crumbs.pcSteam');
    return t(state.edition === 'xd' ? 'guide.crumbs.mobileXd' : 'guide.crumbs.mobileGlobal');
  }
  if (stepId === 'select_os' && state.os) {
    return t(state.os === 'android' ? 'guide.crumbs.android' : 'guide.crumbs.ios');
  }
  if ((stepId === 'select_goal' || stepId === 'pc_goal') && state.goal) {
    const goalKeyMap: Record<Exclude<GoalType, null>, string> = {
      save: 'guide.crumbs.goalSave',
      patch: 'guide.crumbs.goalPatch',
      editor: 'guide.crumbs.goalEditor',
      mod: 'guide.crumbs.goalMod',
      resourcepack: 'guide.crumbs.goalResourcepack',
    };
    return t(goalKeyMap[state.goal]);
  }
  return t(`guide.steps.${stepId}`);
}

export function buildSummaryText(state: WizardState): { text: string; toast: string } {
  const meta = getEditionMeta(state.edition);
  const toast = t('guide.summary.copiedToast');

  if (state.platform === 'pc') {
    if (state.goal === 'mod') return { text: t('guide.summary.pcMod'), toast };
    if (state.goal === 'resourcepack') return { text: t('guide.summary.pcResourcepack'), toast };
    if (state.goal === 'editor') return { text: t('guide.summary.pcEditor'), toast };
    return { text: t('guide.summary.pcSave'), toast };
  }

  if (state.os === 'ios') {
    const dirText = t(meta.isXD ? 'guide.summary.iosDirXd' : 'guide.summary.iosDirGlobal');
    const playersPath = t(meta.isXD ? 'guide.summary.iosPlayersXd' : 'guide.summary.iosPlayersGlobal');

    if (state.goal === 'patch') {
      return { text: t('guide.summary.iosPatch', { edition: meta.name }), toast };
    }
    if (state.goal === 'editor') {
      return { text: t('guide.summary.iosEditor', { edition: meta.name, playersPath }), toast };
    }
    return { text: t('guide.summary.iosSave', { edition: meta.name, dirText }), toast };
  }

  if (state.goal === 'patch') {
    return {
      text: t('guide.summary.androidPatch', { edition: meta.name, pkg: meta.androidPkg }),
      toast,
    };
  }
  if (state.goal === 'editor') {
    const subPath = t(meta.isXD ? 'guide.summary.androidSubPathXd' : 'guide.summary.androidSubPathGlobal');
    return {
      text: t('guide.summary.androidEditor', { edition: meta.name, pkg: meta.androidPkg, subPath }),
      toast,
    };
  }

  const idLayer = meta.isXD ? t('guide.summary.androidIdLayerXd') : '';
  return {
    text: t('guide.summary.androidSave', {
      edition: meta.name,
      pkg: meta.androidPkg,
      idLayer,
      worldDir: meta.worldDir,
      playerDir: meta.playerDir,
    }),
    toast,
  };
}

export function buildAllPlatformGuideText(): { text: string; toast: string } {
  return {
    text: t('guide.allGuide.text'),
    toast: t('guide.allGuide.copiedToast'),
  };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  document.body.removeChild(textarea);
  return copied;
}
