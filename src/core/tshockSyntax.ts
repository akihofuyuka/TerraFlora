export interface ParamOption {
  value: string;
  labelZh?: string;
}

export interface ParsedSyntaxParam {
  raw: string;
  name: string;
  required: boolean;
  kind: 'text' | 'choice' | 'flag' | 'hybrid';
  options?: ParamOption[];
  labelZh: string;
  hintZh: string;
  /** 若为 true，即使含空格也不自动加双引号（如多权限列表、自由消息文本） */
  noQuote?: boolean;
}

export interface ParsedCommandSyntax {
  basePrefix: string;
  params: ParsedSyntaxParam[];
  canFill: boolean;
}

interface ParamMeta {
  labelZh: string;
  hintZh: string;
  noQuote?: boolean;
  quickOptions?: ParamOption[];
}

const OPTION_ZH: Record<string, string> = {
  true: '开启',
  false: '关闭',
  u: '上',
  d: '下',
  l: '左',
  r: '右',
  normal: '普通',
  expert: '专家',
  master: '大师',
  journey: '旅途',
  day: '白天',
  noon: '正午',
  night: '入夜',
  midnight: '午夜',
  item: '掉落物',
  npc: '敌怪',
  proj: '弹幕',
  slime: '史莱姆雨',
  coin: '钱币雨',
  goblins: '哥布林',
  snowmen: '雪人军团',
  pirates: '海盗',
  pumpkinmoon: '南瓜月',
  frostmoon: '霜月',
  martians: '火星人',
  '-e': '精确标识符',
  '-a': '账号',
  '-u': 'UUID',
  '-n': '角色名',
  '-ip': 'IP',
  '-1': '永久(415天)',
  '*': '全部',
  '1': '点 1',
  '2': '点 2',
  listusers: '列用户',
  destroytokens: '毁令牌',
};

const PARAM_DICT: Record<string, ParamMeta> = {
  player: { labelZh: '玩家名', hintZh: '在线玩家名（含空格会自动加引号）' },
  'player 2': { labelZh: '目标玩家', hintZh: '传送目标玩家名' },
  playername: { labelZh: '玩家名', hintZh: '在线玩家名' },
  'player|*': {
    labelZh: '玩家名 / 全部',
    hintZh: '玩家名，或点 * 表示全体玩家',
    quickOptions: [{ value: '*', labelZh: '全体' }],
  },
  target: { labelZh: '目标玩家/标识符', hintZh: '玩家名或 acc:/ip:/uuid: 标识符' },
  username: { labelZh: '账号名', hintZh: 'TShock 注册账号名' },
  password: { labelZh: '密码', hintZh: '账号或服务器密码' },
  oldpassword: { labelZh: '旧密码', hintZh: '当前账号密码' },
  newpassword: { labelZh: '新密码', hintZh: '要设置的新密码' },
  group: { labelZh: '权限组', hintZh: '如 default / admin / vip' },
  'group name': { labelZh: '权限组名', hintZh: '如 default / admin / vip' },
  'group name|*': {
    labelZh: '权限组名 / 全部',
    hintZh: '权限组名，或点 * 应用到全部组',
    quickOptions: [{ value: '*', labelZh: '全部组' }],
  },
  'new group': { labelZh: '新权限组', hintZh: '目标权限组名称' },
  newgroup: { labelZh: '新权限组', hintZh: '目标权限组名称' },
  'parent group': { labelZh: '父权限组', hintZh: '留空则清除继承关系' },
  'permissions...': { labelZh: '权限节点', hintZh: '多个权限节点用空格分隔', noQuote: true },
  prefix: { labelZh: '聊天前缀', hintZh: '留空则清除前缀' },
  suffix: { labelZh: '聊天后缀', hintZh: '留空则清除后缀' },
  'R,G,B': { labelZh: 'RGB 颜色', hintZh: '逗号分隔，如 255,180,200' },
  'item name/id': { labelZh: '物品名或 ID', hintZh: '如 757 或 Terra Blade' },
  'item type/id': { labelZh: '物品名或 ID', hintZh: '如 757 或 Terra Blade' },
  'item amount': { labelZh: '数量', hintZh: '物品堆叠数量，如 1 / 999' },
  amount: { labelZh: '数量 / 格数', hintZh: '正整数' },
  'prefix id/name': { labelZh: '词缀 ID 或名称', hintZh: '如 81（传奇）' },
  'mob type': { labelZh: '怪物名或 ID', hintZh: '支持负数 NetID，如 -3 / 4' },
  'boss type': { labelZh: 'Boss 名称', hintZh: '如 eoc / wof / ml / destroyer / all' },
  'npc name/id': { labelZh: 'NPC 名或 ID', hintZh: '留空则清理全部敌怪' },
  npc: { labelZh: 'NPC 名称', hintZh: '如 Guide / Nurse' },
  'buff name/id': { labelZh: 'Buff 名或 ID', hintZh: '如 1 或 Ironskin' },
  'seconds|-1': {
    labelZh: '持续秒数',
    hintZh: '秒数，或填 -1 设为 415 天',
    quickOptions: [{ value: '-1', labelZh: '415天' }, { value: '600', labelZh: '10分钟' }],
  },
  seconds: { labelZh: '秒数', hintZh: '持续时间（秒）' },
  'tile id': { labelZh: '物块 ID', hintZh: '如 0（土块） / 56（黑曜石）' },
  'projectile id': { labelZh: '弹幕 ID', hintZh: '泰拉瑞亚弹幕数字 ID' },
  region: { labelZh: '保护区名', hintZh: '已创建的领地名称' },
  name: { labelZh: '名称', hintZh: '保护区或传送点名称' },
  old: { labelZh: '原名称', hintZh: '当前保护区名' },
  new: { labelZh: '新名称', hintZh: '修改后的名称' },
  'new name': { labelZh: '新名称', hintZh: '修改后的名称' },
  priority: { labelZh: 'Z 轴优先级', hintZh: '整数，数值越大优先级越高' },
  warpname: { labelZh: '传送点名', hintZh: '已创建的传送点名称' },
  'tile x': { labelZh: 'X 坐标', hintZh: '物块横向坐标' },
  'tile y': { labelZh: 'Y 坐标', hintZh: '物块纵向坐标' },
  reason: { labelZh: '原因', hintZh: '可选说明文字' },
  duration: { labelZh: '时长', hintZh: '如 1d / 2h30m / 10m（留空永久）' },
  time: { labelZh: '时长', hintZh: '如 1d2h30m（不填则持续到下线）' },
  'ticket number': { labelZh: '封禁工单号', hintZh: '通过 /ban list 查看的数字编号' },
  page: { labelZh: '页码', hintZh: '分页页码，默认第 1 页' },
  radius: { labelZh: '半径（格）', hintZh: '以自己为中心的物块半径' },
  ip: { labelZh: 'IP 地址', hintZh: '如 203.0.113.10' },
  message: { labelZh: '消息内容', hintZh: '要发送的文本内容', noQuote: true },
  text: { labelZh: '文本内容', hintZh: '要发送的动作描述', noQuote: true },
  'team chat text': { labelZh: '队伍消息', hintZh: '发送给同队玩家的内容', noQuote: true },
  command: { labelZh: '指令内容', hintZh: '要以超管身份执行的指令', noQuote: true },
  'command or alias': { labelZh: '指令或别名', hintZh: '如 bc / give' },
  'command/page': { labelZh: '指令名或页码', hintZh: '如 region 或 2' },
  'setup-code': { labelZh: '初始化验证码', hintZh: '首次开服控制台显示的 7 位数字' },
  max: { labelZh: '最大刷怪数', hintZh: '默认 5，设 0 停止刷怪' },
  rate: { labelZh: '刷怪间隔', hintZh: '数值越小刷怪越快，默认 600' },
  'speed in mph': { labelZh: '风速 (mph)', hintZh: '范围约 -50 ~ 50' },
  damage: { labelZh: '伤害值', hintZh: '扣血数值，默认 5' },
  wave: { labelZh: '波数', hintZh: '南瓜月/霜月等可选起始波数' },
  '-d': { labelZh: '显示详细成员', hintZh: '勾选后附加 -d 参数' },
  '-f': { labelZh: '强制清理', hintZh: '勾选后连同友好 NPC 一起清理' },
  '-i': { labelZh: '显示玩家编号', hintZh: '勾选后显示玩家数字 ID（需权限）' },
  default: { labelZh: '恢复默认', hintZh: '勾选后恢复服务器默认值' },
  'day|noon|night|midnight|hh:mm': {
    labelZh: '时间',
    hintZh: '选时段或输入 24 小时制如 14:30',
    quickOptions: [
      { value: 'day', labelZh: '白天' },
      { value: 'noon', labelZh: '正午' },
      { value: 'night', labelZh: '入夜' },
      { value: 'midnight', labelZh: '午夜' },
    ],
  },
  'u|d|l|r': { labelZh: '方向', hintZh: '选择扩展/收缩边界的方向' },
  'true|false': { labelZh: '开关', hintZh: '选择开启或关闭' },
  '1|2': { labelZh: '选点序号', hintZh: '先设点 1 再设点 2' },
  'normal|expert|master|journey': { labelZh: '世界难度', hintZh: '选择要切换的世界模式' },
  'item|npc|proj': { labelZh: '清理类型', hintZh: '选择要清理的对象类型' },
  'slime|coin': { labelZh: '特殊降雨', hintZh: '不选则为普通降雨' },
  'goblins|snowmen|pirates|pumpkinmoon|frostmoon|martians': { labelZh: '入侵类型', hintZh: '选择要触发的入侵/月亮事件' },
  '-e|-a|-u|-n|-ip': { labelZh: '封禁维度标志', hintZh: '默认按账号+UUID+IP 封禁' },
  'red|green|blue|yellow|...': {
    labelZh: '烟花样式',
    hintZh: '可点选颜色或输入样式名',
    quickOptions: [
      { value: 'red', labelZh: '红' },
      { value: 'green', labelZh: '绿' },
      { value: 'blue', labelZh: '蓝' },
      { value: 'yellow', labelZh: '黄' },
    ],
  },
};

function makeOptions(parts: string[]): ParamOption[] {
  return parts.map((v) => ({
    value: v,
    labelZh: OPTION_ZH[v],
  }));
}

/**
 * 动态解析任意 TShock 指令语法（零侵入抽取脚本；遇到未知参数自动降级为可填输入框）
 */
export function parseCommandSyntax(syntax: string, hasSubcommands = false): ParsedCommandSyntax {
  const cleaned = (syntax || '').split(/\s+或\s+/)[0].trim();
  // 带有嵌套子指令的汇总语法（如 "/region <set|...> ..."）由各具体子指令分别填参
  if (hasSubcommands && cleaned.endsWith('...')) {
    return { basePrefix: cleaned.replace(/\s+\.\.\.$/, ''), params: [], canFill: false };
  }

  const tokenRe = /(<[^>]+>|\[[^\]]+\])/g;
  const firstMatch = tokenRe.exec(cleaned);
  if (!firstMatch) {
    return { basePrefix: cleaned, params: [], canFill: false };
  }

  const basePrefix = cleaned.slice(0, firstMatch.index).trim();
  tokenRe.lastIndex = 0;

  const params: ParsedSyntaxParam[] = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    const raw = m[1];
    const required = raw.startsWith('<');
    const inner = raw.slice(1, -1).trim();
    const keyLower = inner.toLowerCase();
    const meta = PARAM_DICT[inner] || PARAM_DICT[keyLower];

    let kind: ParsedSyntaxParam['kind'] = 'text';
    let options: ParamOption[] | undefined;

    if (!required && (inner.startsWith('-') || inner === 'default') && !inner.includes('|')) {
      kind = 'flag';
    } else if (meta?.quickOptions) {
      kind = 'hybrid';
      options = meta.quickOptions;
    } else if (inner.includes('|') && !inner.includes('...') && !inner.includes(' ')) {
      const parts = inner.split('|').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 20) {
        kind = 'choice';
        options = makeOptions(parts);
      }
    }

    params.push({
      raw,
      name: inner,
      required,
      kind,
      options,
      labelZh: meta?.labelZh ?? inner,
      hintZh: meta?.hintZh ?? (required ? `请输入 ${inner}` : `可选：${inner}`),
      noQuote: meta?.noQuote,
    });
  }

  return {
    basePrefix,
    params,
    canFill: params.length > 0,
  };
}

function formatParamValue(param: ParsedSyntaxParam, rawValue: string): string {
  const val = rawValue.trim();
  if (!val) return '';
  if (param.noQuote || param.kind === 'flag' || param.kind === 'choice') {
    return val;
  }
  // 用户已手动用成对双引号包裹时直接透传，避免把外层引号误转义导致 TShock 拆参
  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    return val;
  }
  // 匹配 TShock Commands.ParseParameters：反斜杠转义 \、" 和空格，含空格或双引号时用双引号包裹
  const escaped = val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return /[\s"]/.test(val) ? `"${escaped}"` : escaped;
}

/** 返回尚未填写的必填参数列表 */
export function getMissingRequiredParams(
  parsed: ParsedCommandSyntax,
  values: Record<number, string>
): ParsedSyntaxParam[] {
  return parsed.params.filter((p, idx) => p.required && !(values[idx] ?? '').trim());
}

const syntaxCache = new Map<string, ParsedCommandSyntax>();

/** 带模块级缓存的语法解析入口，避免模板反复解析同一条指令 */
export function getCachedParsedSyntax(syntax: string, hasSubcommands = false): ParsedCommandSyntax {
  const key = `${hasSubcommands ? '1' : '0'}:${syntax}`;
  let cached = syntaxCache.get(key);
  if (!cached) {
    cached = parseCommandSyntax(syntax, hasSubcommands);
    syntaxCache.set(key, cached);
  }
  return cached;
}

/**
 * 按用户已填参数实时拼接可执行 TShock 指令
 */
export function buildFilledCommand(
  parsed: ParsedCommandSyntax,
  values: Record<number, string>
): string {
  const parts: string[] = [parsed.basePrefix];
  for (let i = 0; i < parsed.params.length; i++) {
    const p = parsed.params[i];
    const v = formatParamValue(p, values[i] ?? '');
    if (v) {
      parts.push(v);
    } else if (p.required) {
      parts.push(p.raw);
    }
  }
  return parts.join(' ').trim();
}
