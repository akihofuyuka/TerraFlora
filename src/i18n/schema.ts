import common from './messages/zh-CN/common.json';
import player from './messages/zh-CN/player.json';
import world from './messages/zh-CN/world.json';
import pixelart from './messages/zh-CN/pixelart.json';
import guide from './messages/zh-CN/guide.json';
import errors from './messages/zh-CN/errors.json';

export const MESSAGE_NAMESPACES = [
  'common',
  'player',
  'world',
  'pixelart',
  'guide',
  'errors',
] as const;

export type MessageNamespace = (typeof MESSAGE_NAMESPACES)[number];

export const zhCNMessages = {
  common,
  player,
  world,
  pixelart,
  guide,
  errors,
};

/** 以 zh-CN 源语言 JSON 推导的强类型文案结构 */
export type MessageSchema = typeof zhCNMessages;
