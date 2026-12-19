import type { BibleType, ChapterStatus, SelectiveLogic, WorkMode, WritingPace } from '@sw/shared';

import { tr } from './i18n';
export const PACES: { value: WritingPace; label: string; desc: string; available: boolean }[] = [
  {
    value: 'quick',
    label: tr('直接写'),
    desc: tr('不用先列节拍，AI 按大纲直接写出整章（推荐）'),
    available: true,
  },
  {
    value: 'planned',
    label: tr('规划写作'),
    desc: tr('确认大纲 → 确认本章节拍 → 整章写作'),
    available: true,
  },
  {
    value: 'beat_by_beat',
    label: tr('逐节拍'),
    desc: tr('确认节拍后，一次只写一个节拍，满意了再写下一个'),
    available: true,
  },
  {
    value: 'cowrite',
    label: tr('共写接龙'),
    desc: tr('你在正文里写一段，点"AI 接一段"让 AI 接着写一段，轮流来'),
    available: true,
  },
  {
    value: 'freeform',
    label: tr('自由续写'),
    desc: tr('不需要节拍，根据前文和一句话指令接着写'),
    available: true,
  },
];

export const paceLabel = (p: WritingPace) => PACES.find((x) => x.value === p)?.label ?? p;

export const MODES: { value: WorkMode; label: string; needsChapter: boolean }[] = [
  { value: 'brainstorm', label: tr('聊天'), needsChapter: false },
  { value: 'outline', label: tr('大纲'), needsChapter: false },
  { value: 'beats', label: tr('节拍'), needsChapter: true },
  { value: 'write', label: tr('写作'), needsChapter: true },
];

export const modeLabel = (m: WorkMode) => MODES.find((x) => x.value === m)?.label ?? tr('修订');

export const STATUS: Record<ChapterStatus, { icon: string; label: string }> = {
  empty: { icon: '○', label: tr('未开始') },
  planning: { icon: '◔', label: tr('规划中') },
  draft: { icon: '✎', label: tr('草稿') },
  final: { icon: '✔', label: tr('定稿') },
};

export const SOURCE_LABEL: Record<string, string> = {
  ai: tr('AI 写作'),
  manual: tr('手动编辑'),
  import: tr('导入'),
  restore: tr('恢复'),
  revise: tr('AI 修订'),
};

export const BIBLE_TYPES: Record<BibleType, { icon: string; label: string }> = {
  character: { icon: '👤', label: tr('人物') },
  location: { icon: '📍', label: tr('地点') },
  faction: { icon: '⚑', label: tr('势力') },
  item: { icon: '🗝', label: tr('物品') },
  lore: { icon: '📜', label: tr('设定') },
  other: { icon: '📄', label: tr('其他') },
};

export const LOGIC_LABEL: Record<SelectiveLogic, string> = {
  and_any: tr('且含任一'),
  and_all: tr('且含全部'),
  not_any: tr('且都不含'),
  not_all: tr('且不全含'),
};

export const BIBLE_SOURCE: Record<string, string> = {
  manual: tr('手动创建'),
  ai: tr('AI 提议'),
  st_worldbook: tr('ST 世界书'),
  st_card: tr('ST 角色卡'),
  draft: tr('草稿抽取'),
};
