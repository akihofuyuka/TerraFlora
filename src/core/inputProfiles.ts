/**
 * Terraria PC `input profiles.json` lossless parser, keybind editor & XNA key mapper.
 */

export interface KeybindEntry {
  action: string;
  keys: string[];
}

export interface ParsedInputProfiles {
  raw: Record<string, unknown>;
}

export function parseInputProfiles(text: string): ParsedInputProfiles {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  const parsed: unknown = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid input profiles.json: root must be a JSON object');
  }
  return { raw: parsed as Record<string, unknown> };
}

export function serializeInputProfiles(file: ParsedInputProfiles): string {
  return JSON.stringify(file.raw, null, 2);
}

export function getSelectedInputProfile(file: ParsedInputProfiles): string {
  const v = file.raw['Selected Profile'];
  return typeof v === 'string' ? v : '';
}

export function setSelectedInputProfile(file: ParsedInputProfiles, name: string): void {
  file.raw['Selected Profile'] = name;
}

export function listInputProfileNames(file: ParsedInputProfiles): string[] {
  return Object.entries(file.raw)
    .filter(([k, v]) => k !== 'Selected Profile' && v && typeof v === 'object' && !Array.isArray(v))
    .map(([k]) => k);
}

export function getProfileKeybinds(
  file: ParsedInputProfiles,
  profileName: string
): KeybindEntry[] {
  const prof = file.raw[profileName];
  if (!prof || typeof prof !== 'object' || Array.isArray(prof)) return [];
  const mk = (prof as Record<string, unknown>)['Mouse And Keyboard'];
  if (!mk || typeof mk !== 'object' || Array.isArray(mk)) return [];
  return Object.entries(mk as Record<string, unknown>)
    .filter(([, v]) => Array.isArray(v))
    .map(([action, v]) => ({
      action,
      keys: (v as unknown[]).filter((x): x is string => typeof x === 'string'),
    }));
}

export function setProfileKeybind(
  file: ParsedInputProfiles,
  profileName: string,
  action: string,
  keys: string[]
): void {
  const prof = file.raw[profileName];
  if (!prof || typeof prof !== 'object' || Array.isArray(prof)) return;
  const profObj = prof as Record<string, unknown>;
  if (!profObj['Mouse And Keyboard'] || typeof profObj['Mouse And Keyboard'] !== 'object') {
    profObj['Mouse And Keyboard'] = {};
  }
  const mk = profObj['Mouse And Keyboard'] as Record<string, unknown>;
  mk[action] = keys.filter((k) => k.trim().length > 0);
}

/** Map browser KeyboardEvent.code to Terraria XNA Keys enum string. */
export function keyboardCodeToXnaKey(code: string): string | null {
  if (/^Key([A-Z])$/.test(code)) return code.slice(3);
  if (/^Digit([0-9])$/.test(code)) return `D${code.slice(5)}`;
  if (/^Numpad([0-9])$/.test(code)) return `NumPad${code.slice(6)}`;
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;

  const map: Record<string, string> = {
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    NumpadEnter: 'Enter',
    Backspace: 'Back',
    ShiftLeft: 'LeftShift',
    ShiftRight: 'RightShift',
    ControlLeft: 'LeftControl',
    ControlRight: 'RightControl',
    AltLeft: 'LeftAlt',
    AltRight: 'RightAlt',
    CapsLock: 'CapsLock',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Home: 'Home',
    End: 'End',
    Insert: 'Insert',
    Delete: 'Delete',
    Equal: 'OemPlus',
    Minus: 'OemMinus',
    NumpadAdd: 'Add',
    NumpadSubtract: 'Subtract',
    NumpadMultiply: 'Multiply',
    NumpadDivide: 'Divide',
    BracketLeft: 'OemOpenBrackets',
    BracketRight: 'OemCloseBrackets',
    Backslash: 'OemPipe',
    Semicolon: 'OemSemicolon',
    Quote: 'OemQuotes',
    Comma: 'OemComma',
    Period: 'OemPeriod',
    Slash: 'OemQuestion',
    Backquote: 'OemTilde',
  };
  return map[code] ?? null;
}

export function mouseButtonToXnaKey(button: number): string | null {
  if (button === 0) return 'Mouse1';
  if (button === 2) return 'Mouse2';
  if (button === 1) return 'Mouse3';
  if (button === 3) return 'Mouse4';
  if (button === 4) return 'Mouse5';
  return null;
}

const XNA_SYMBOL_LABELS: Record<string, string> = {
  Escape: 'Esc',
  Tab: 'Tab',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  OemPlus: '+',
  OemMinus: '-',
  OemOpenBrackets: '[',
  OemCloseBrackets: ']',
  OemPipe: '\\',
  OemSemicolon: ';',
  OemQuotes: "'",
  OemComma: ',',
  OemPeriod: '.',
  OemQuestion: '/',
  OemTilde: '`',
};

const XNA_KEY_LABELS_ZH: Record<string, string> = {
  Mouse1: '鼠标左键',
  Mouse2: '鼠标右键',
  Mouse3: '鼠标中键',
  Mouse4: '鼠标侧键4',
  Mouse5: '鼠标侧键5',
  Space: '空格',
  Enter: '回车',
  Back: '退格',
  LeftShift: '左 Shift',
  RightShift: '右 Shift',
  LeftControl: '左 Ctrl',
  RightControl: '右 Ctrl',
  LeftAlt: '左 Alt',
  RightAlt: '右 Alt',
  CapsLock: '大写锁定',
  Add: '小键盘 +',
  Subtract: '小键盘 -',
};

const XNA_KEY_LABELS_EN: Record<string, string> = {
  Mouse1: 'LMB',
  Mouse2: 'RMB',
  Mouse3: 'MMB',
  Mouse4: 'Mouse 4',
  Mouse5: 'Mouse 5',
  Space: 'Space',
  Back: 'Backspace',
  LeftShift: 'L-Shift',
  RightShift: 'R-Shift',
  LeftControl: 'L-Ctrl',
  RightControl: 'R-Ctrl',
  LeftAlt: 'L-Alt',
  RightAlt: 'R-Alt',
  Add: 'Num +',
  Subtract: 'Num -',
};

export function formatXnaKeyLabel(key: string, locale: string): string {
  if (/^D[0-9]$/.test(key)) return key.slice(1);
  if (/^NumPad[0-9]$/.test(key)) {
    return locale.startsWith('zh') ? `小键盘 ${key.slice(6)}` : `Num ${key.slice(6)}`;
  }
  const localized = locale.startsWith('zh') ? XNA_KEY_LABELS_ZH : XNA_KEY_LABELS_EN;
  return localized[key] ?? XNA_SYMBOL_LABELS[key] ?? key;
}
