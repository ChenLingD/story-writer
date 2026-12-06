import type { ChapterDTO, StageReadiness, WorkMode } from '@sw/shared';
import { HELP } from '../../help.ts';
import { useAgenda, useBeats, useChapters, useOutline, useProject } from '../../queries.ts';
import { useUI } from '../../store.ts';

export type FlowStep = 1 | 2 | 3;

/** 下一步建议：要么发起一次 AI 任务（mode），要么是一个界面动作（kind） */
export type NextAction =
  | { kind: 'turn'; mode: WorkMode; label: string; tip: string; emphasis?: boolean }
  | { kind: 'create_chapters' | 'finalize' | 'open_beats'; label: string; tip: string }
  | { kind: 'goto_chapter'; chapterId: string; label: string; tip: string };

export interface StoryFlow {
  step: FlowStep;
  chapter: ChapterDTO | null;
  chapterNo: number;
  next: NextAction | null;
  /** 当前章节在"规划写作"下是否还不能写 */
  writeBlocked: boolean;
  /** 构思必备项进度（来自待办） */
  brainstorm: StageReadiness;
}

/**
 * 根据项目现状推断作者处在哪一步、最自然的下一步是什么。
 * 只是建议：所有操作在"更多操作"里都随时可用。
 */
export function useStoryFlow(projectId: string): StoryFlow {
  const { data: project } = useProject(projectId);
  const { data: outline } = useOutline(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const chapterId = useUI((s) => s.chapterId);
  const { data: plan } = useBeats(projectId, chapterId);
  const { data: agenda } = useAgenda(projectId);
  const brainstorm = agenda?.readiness.brainstorm ?? { done: 0, total: 0, ready: false };

  const idx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = idx >= 0 ? chapters[idx]! : null;
  const no = idx + 1;
  const pace = chapter?.pace ?? project?.default_pace ?? 'planned';
  const writeBlocked = !!chapter && pace === 'planned' && !chapter.beats_confirmed;

  const o = outline?.data;
  const hasOutline = !!o && (!!o.logline || !!o.synopsis || o.chapters.length > 0);

  if (!chapters.length) {
    if (!hasOutline) {
      return {
        step: 1,
        chapter,
        chapterNo: no,
        writeBlocked,
        brainstorm,
        next: {
          kind: 'turn',
          mode: 'outline',
          label: '整理成大纲',
          tip: brainstorm.ready
            ? `构思必备项都定下来了，可以整理成大纲了。\n${HELP.act_outline}`
            : HELP.act_outline,
          emphasis: brainstorm.ready,
        },
      };
    }
    return {
      step: 2,
      chapter,
      chapterNo: no,
      writeBlocked,
      brainstorm,
      next: o!.chapters.length
        ? { kind: 'create_chapters', label: '按大纲创建章节', tip: HELP.act_create_chapters }
        : { kind: 'turn', mode: 'outline', label: '更新大纲', tip: HELP.act_outline },
    };
  }

  const base = { step: 3 as const, chapter, chapterNo: no, writeBlocked, brainstorm };
  if (!chapter) return { ...base, next: null };

  if (chapter.status === 'final') {
    const after = chapters[idx + 1];
    return {
      ...base,
      next: after
        ? {
            kind: 'goto_chapter',
            chapterId: after.id,
            label: `开始第${no + 1}章`,
            tip: `第${no}章已定稿。切换到第${no + 1}章《${after.title || '未命名'}》。`,
          }
        : null,
    };
  }

  if (chapter.word_count > 0) {
    return { ...base, next: { kind: 'finalize', label: `第${no}章定稿`, tip: HELP.act_finalize } };
  }

  if (pace === 'planned' && !chapter.beats_confirmed) {
    if (plan?.beats.length) {
      return {
        ...base,
        next: {
          kind: 'open_beats',
          label: `确认第${no}章节拍`,
          tip: '节拍已经有了，在右侧正文上方检查、修改后点"确认节拍"。',
        },
      };
    }
    return {
      ...base,
      next: { kind: 'turn', mode: 'beats', label: `规划第${no}章节拍`, tip: HELP.act_beats },
    };
  }

  return {
    ...base,
    next: { kind: 'turn', mode: 'write', label: `写第${no}章`, tip: HELP.act_write },
  };
}
