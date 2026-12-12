import type { BibleType, ChapterStatus, SelectiveLogic, WorkMode, WritingPace } from '@sw/shared';

export const PACES: { value: WritingPace; label: string; desc: string; available: boolean }[] = [
  {
    value: 'planned',
    label: '规划写作',
    desc: '确认大纲 → 确认本章节拍 → 整章写作（推荐）',
    available: true,
  },
  {
    value: 'beat_by_beat',
    label: '逐节拍',
    desc: '确认节拍后，一次只写一个节拍，满意了再写下一个',
    available: true,
  },
  {
    value: 'cowrite',
    label: '共写接龙',
    desc: '你在正文里写一段，点"AI 接一段"让 AI 接着写一段，轮流来',
    available: true,
  },
  {
    value: 'freeform',
    label: '自由续写',
    desc: '不需要节拍，根据前文和一句话指令接着写',
    available: true,
  },
  { value: 'quick', label: '快速', desc: 'AI 自行规划节拍并直接写完整章', available: true },
];

export const paceLabel = (p: WritingPace) => PACES.find((x) => x.value === p)?.label ?? p;

export const MODES: { value: WorkMode; label: string; needsChapter: boolean }[] = [
  { value: 'brainstorm', label: '聊天', needsChapter: false },
  { value: 'outline', label: '大纲', needsChapter: false },
  { value: 'beats', label: '节拍', needsChapter: true },
  { value: 'write', label: '写作', needsChapter: true },
];

export const modeLabel = (m: WorkMode) => MODES.find((x) => x.value === m)?.label ?? '修订';

export const STATUS: Record<ChapterStatus, { icon: string; label: string }> = {
  empty: { icon: '○', label: '未开始' },
  planning: { icon: '◔', label: '规划中' },
  draft: { icon: '✎', label: '草稿' },
  final: { icon: '✔', label: '定稿' },
};

export const SOURCE_LABEL: Record<string, string> = {
  ai: 'AI 写作',
  manual: '手动编辑',
  import: '导入',
  restore: '恢复',
  revise: 'AI 修订',
};

export const BIBLE_TYPES: Record<BibleType, { icon: string; label: string }> = {
  character: { icon: '👤', label: '人物' },
  location: { icon: '📍', label: '地点' },
  faction: { icon: '⚑', label: '势力' },
  item: { icon: '🗝', label: '物品' },
  lore: { icon: '📜', label: '设定' },
  other: { icon: '📄', label: '其他' },
};

export const LOGIC_LABEL: Record<SelectiveLogic, string> = {
  and_any: '且含任一',
  and_all: '且含全部',
  not_any: '且都不含',
  not_all: '且不全含',
};

export const BIBLE_SOURCE: Record<string, string> = {
  manual: '手动创建',
  ai: 'AI 提议',
  st_worldbook: 'ST 世界书',
  st_card: 'ST 角色卡',
  draft: '草稿抽取',
};
