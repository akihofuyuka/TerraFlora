/**
 * i18n-backed display label resolver for Terraria PC & Mobile `config.json` keys.
 * All human-readable strings live in `src/i18n/messages/<locale>/common.json` under
 * `common.gameConfig.raw*` so every locale is translated via vue-i18n / Crowdin.
 */

export type TranslateFn = (key: string, params?: Record<string, unknown>) => string;

export type ConfigFieldCategoryId =
  | 'gameplay'
  | 'display'
  | 'controls'
  | 'itemBehavior'
  | 'gamepadMap'
  | 'other';

export const CONFIG_FIELD_CATEGORY_ORDER: readonly ConfigFieldCategoryId[] = [
  'gameplay',
  'display',
  'controls',
  'itemBehavior',
  'gamepadMap',
  'other',
] as const;

const GAMEPLAY_KEYS = new Set([
  'AutoSave',
  'AutoSaveFrequency',
  'AutoPause',
  'AutoPauseMode',
  'Language',
  'ClientUUID',
  'LastLaunchedVersion',
  'WorldRollbacksToKeep',
  'TeamNameplateDistance',
  'MultiplayerNPCSmoothingRange',
  'UnlockMusicSwap',
  'CraftFromNearbyChests',
  'StackToChestsPreferredMode',
  'PlacementPreview',
  'GoreVisualsAllowed',
  'HighlightNewItems',
  'HidePasswords',
  'ReverseUpDownForArmorSetBonuses',
  'ShowItemText',
  'ShowBossBarHealthText',
  'ShowLoadoutShareHint',
  'InvasionBarMode',
  'DoorAutoOpeningMode',
  'LockOnPriority',
  'AllowLANPlay',
  'AllowOnlinePlay',
  'UPNP',
  'NetSafetyDisabled',
  'NetSafetySharing',
  'FilterNetworkText',
  'BlockAllCommunication',
  'PlayWhenUnfocused',
  'QuickLaunch',
  'UseExperimentalFeatures',
  'AssetFileWatcherEnabled',
  'UnpinFromCore0',
  'SettingsUnlock_WorldEvil',
  'SettingsEnabled_AutoReuseAllItems',
  'SettingDontScaleMainMenuUp',
  'SettingBlockGamepadsEntirely',
]);

const DISPLAY_KEYS = new Set([
  'VolumeSound',
  'VolumeMusic',
  'VolumeAmbient',
  'VolumeVoice',
  'TitleMusic',
  'Fullscreen',
  'WindowMaximized',
  'WindowBorderless',
  'DisplayWidth',
  'DisplayHeight',
  'GraphicsQuality',
  'LightingMode',
  'FrameSkipMode',
  'FrameSkip',
  'WaveQuality',
  'BackgroundEnabled',
  'BackgroundParallax',
  'Parallax',
  'WaterfallDrawLimit',
  'Zoom',
  'UIScale',
  'MapScale',
  'ResetDefaultUIScale',
  'DefaultWorldZoomScale',
  'PlayerResourcesSet',
  'MinimapFrame',
  'MinimapSizeLarge',
  'MapEnabled',
  'Support4K',
  'ForegroundSunlightEffects',
  'UseStormEffect',
  'UseStormEffects',
  'UseHeatDistortion',
  'UseScreenShake',
  'DisableCameraShake',
  'FlashyEffectsWorld',
  'FlashyEffectsInterface',
  'ScreenEffectsEnabled',
  'DisableIntenseVisualEffects',
  'HorizonShaders',
  'FilterLimit',
  'FilterPriorityThreshold',
  'PortraitPreference',
  'PortraitMode',
  'ManaTextMode',
  'HeartTextMode',
  'TooltipTime',
  'InventoryTooltipTime',
  'HoverTextBoxes',
  'ChatOrder',
  'PageCollapseMode',
  'FlashIconForEvents',
  'BatterySavingEnabled',
  'FrameRateEnabled',
  'EnableMagnify',
  'Use4PageInventory',
  'UseHorizontalHotbar',
  'UseHorizontalPages',
  'SplitscreenHorizontal',
  'ThickMouseEdges',
  'SettingsEnabled_MinersWobble',
  'MinersWobble',
  'SettingsEnabled_TilesSwayInWind',
  'TilesSwayInWind',
  'SettingsEnabled_OpaqueBoxBehindTooltips',
  'SafeXMinRatio',
  'SafeXMaxRatio',
  'SafeYMinRatio',
  'SafeYMaxRatio',
]);

const CONTROLS_KEYS = new Set([
  'SmartCursorToggle',
  'SmartCursorModeToggle',
  'UseSmartCursorForCommonBlocks',
  'UseSmartAxeAfterSmartPickaxe',
  'SmartCursorHoldCanReleaseMidUse',
  'DisableLeftShiftTrashCan',
  'DisabledLeftShiftTrashCan',
  'DisableQuickTrash',
  'MouseShowBuildingGrid',
  'GridSnapEnabled',
  'KeyFavoriteModifier',
  'HoverControlMode',
  'DashControlMode',
  'DashControl',
  'ArmorAbilityControl',
  'CraftingControlMode',
  'AutoSwing',
  'EnableDoubleClick',
  'EscapeOpensInventory',
  'PinchZoomEnabled',
  'PinchZoomMapEnabled',
  'InteractAtFeet',
  'SmartInteractPicking',
  'TouchControlsProfile',
  'ActiveProfile',
  'ControlsType',
  'PrimaryInputTouch',
  'PerformedTouchInputConfig',
  'CameraMovementMode',
  'ScrollSensitivity',
  'TouchAimSensitivity',
  'TouchAimAndUseMode',
  'TouchSmartCursorMode',
  'TouchToggleFireInteractMode',
  'MouseSmartCursorMode',
  'AutoSelectTouchToggle',
  'AutoSelectControllerToggle',
  'AutoSelectKeyboardToggle',
  'ScopePanTouchMode',
  'ScopePanControllerMode',
  'ScopePanKeyboardMode',
  'LeftStickJump',
  'LeftStickAim',
  'StickDashMode',
  'StickArmorAbilityMode',
  'ControllerStashCrafted',
  'ControllerAimSensitivity',
  'ControllerAimAndUseMode',
  'ControllerSmartCursorMode',
  'ControllerSwapShoulderButtons',
  'ControllerInterfaceMovementDelay',
  'ControllerInterfaceMovementRepeatDelay',
  'ControllerMappingType',
  'ControllerGlyphs',
  'AllowUnfocusedInputOnGamepad',
  'InvisibleCursorForGamepad',
  'GamepadDisableInstructionsDisplay',
  'ShowControlsBanner',
  'SimpleControlsLeftX',
  'SimpleControlsLeftY',
  'SimpleControlsEightX',
  'SimpleControlsRightY',
  'AdvancedControlsLeftX',
  'AdvancedControlsLeftY',
  'AdvancedControlsEightX',
  'AdvancedControlsRightY',
  'OnScreenSetting',
  'OffScreenSetting',
]);

export function classifyConfigFieldCategory(key: string): ConfigFieldCategoryId {
  if (/^.+_(SmartCursor|AimAndUse|ToggleFireInteract)$/.test(key)) return 'itemBehavior';
  if (key.includes('Controls_')) return 'gamepadMap';
  if (key.startsWith('Keyboard')) return 'controls';
  if (/^(MK|Controller)(Border)?Color[RGBA]$/.test(key) || key.endsWith('TexturesHigh')) {
    return 'display';
  }
  if (GAMEPLAY_KEYS.has(key)) return 'gameplay';
  if (DISPLAY_KEYS.has(key)) return 'display';
  if (CONTROLS_KEYS.has(key)) return 'controls';
  return 'other';
}

function tryTranslate(t: TranslateFn, fullKey: string, params?: Record<string, unknown>): string | null {
  const res = params ? t(fullKey, params) : t(fullKey);
  return res !== fullKey ? res : null;
}

function prettifyKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function formatConfigFieldLabel(key: string, t: TranslateFn): string {
  const direct = tryTranslate(t, `common.gameConfig.rawKeys.${key}`);
  if (direct) return direct;

  // Cursor / Controller RGBA flat keys
  const colorMatch = /^(MK|Controller)(Border)?Color([RGBA])$/.exec(key);
  if (colorMatch) {
    const who =
      tryTranslate(t, `common.gameConfig.rawPatterns.${colorMatch[1] === 'MK' ? 'mkCursor' : 'ctrlCursor'}`) ??
      colorMatch[1];
    const part =
      tryTranslate(t, `common.gameConfig.rawPatterns.${colorMatch[2] ? 'border' : 'fill'}`) ??
      (colorMatch[2] ? 'Border' : 'Fill');
    const channel =
      tryTranslate(t, `common.gameConfig.rawPatterns.ch${colorMatch[3]}`) ?? colorMatch[3];
    return `${who} ${part} · ${channel}`;
  }

  // *TexturesHigh
  const texMatch = /^(.+)TexturesHigh$/.exec(key);
  if (texMatch) {
    const tex = tryTranslate(t, `common.gameConfig.rawTextures.${texMatch[1]}`);
    if (tex) {
      return tryTranslate(t, 'common.gameConfig.rawPatterns.texturesHigh', { name: tex }) ?? `${tex} High Textures`;
    }
  }

  // Mobile item-category behavior flags
  const itemModeMatch = /^(.+)_(SmartCursor|AimAndUse|ToggleFireInteract)$/.exec(key);
  if (itemModeMatch) {
    const grp =
      tryTranslate(t, `common.gameConfig.rawItemGroups.${itemModeMatch[1]}`) ??
      prettifyKey(itemModeMatch[1]);
    const mode =
      tryTranslate(t, `common.gameConfig.rawPatterns.${itemModeMatch[2]}`) ??
      prettifyKey(itemModeMatch[2]);
    return `${grp} · ${mode}`;
  }

  // Mobile Keyboard* keycodes
  if (key.startsWith('Keyboard')) {
    const rest = key.slice('Keyboard'.length);
    const prefix = tryTranslate(t, 'common.gameConfig.rawPatterns.keyboardPrefix') ?? 'Keyboard';
    const hotbarMatch = /^Hotbar(\d+)$/.exec(rest);
    if (hotbarMatch) {
      const slot =
        tryTranslate(t, 'common.gameConfig.rawPatterns.hotbarSlot', { n: hotbarMatch[1] }) ??
        `Hotbar ${hotbarMatch[1]}`;
      return `${prefix} · ${slot}`;
    }
    const action = tryTranslate(t, `common.gameConfig.rawKeyboard.${rest}`) ?? prettifyKey(rest);
    return `${prefix} · ${action}`;
  }

  // Mobile Controller mappings
  if (key.includes('Controls_')) {
    const [scope, ...rest] = key.split('_');
    const scopeName =
      tryTranslate(t, `common.gameConfig.rawScopes.${scope}`) ??
      tryTranslate(t, 'common.gameConfig.rawPatterns.controllerMapping') ??
      'Controller';
    const tail = rest.join(' ').replace(/^Button |^Axis |^AxisButton /, '');
    return `${scopeName} · ${tail}`;
  }

  return prettifyKey(key);
}
