import type { ChapterStatus, WorkMode, WritingPace } from '@sw/shared';

export const PACES: { value: WritingPace; label: string; desc: string; available: boolean }[] = [
  { value: 'planned', label: '规划写作', desc: '确认大纲 → 确认本章节拍 → 整章写作（推荐）', available: true },
  { value: 'beat_by_beat', label: '逐节拍', desc: '每个节拍单独生成一段，逐段确认（M4 推出）', available: false },
  { value: 'cowrite', label: '共写接龙', desc: '你写一段，AI 接一段（M4 推出）', available: false },
  { value: 'freeform', label: '自由续写', desc: '不需要节拍，根据前文和一句话指令接着写', available: true },
  { value: 'quick', label: '快速', desc: 'AI 自行规划节拍并直接写完整章', available: true },
];

export const paceLabel = (p: WritingPace) => PACES.find((x) => x.value === p)?.label ?? p;

export const MODES: { value: WorkMode; label: string; needsChapter: boolean }[] = [
  { value: 'brainstorm', label: '构思', needsChapter: false },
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
