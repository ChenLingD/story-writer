import type { ChapterDTO, StageReadiness, WorkMode } from '@sw/shared';
import { HELP } from '../../help.ts';
import { useAgenda, useBeats, useChapters, useOutline, useProject } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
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
  const needsBeats = pace === 'planned' || pace === 'beat_by_beat';
  const writeBlocked = !!chapter && needsBeats && !chapter.beats_confirmed;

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
          label: tr('整理成大纲'),
          tip: brainstorm.ready
            ? tr('构思必备项都定下来了，可以整理成大纲了。\n{0}', HELP.act_outline)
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
        ? { kind: 'create_chapters', label: tr('按大纲创建章节'), tip: HELP.act_create_chapters }
        : { kind: 'turn', mode: 'outline', label: tr('更新大纲'), tip: HELP.act_outline },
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
            label: tr('开始第{0}章', no + 1),
            tip: tr(
              '第{0}章已定稿。切换到第{1}章《{2}》。',
              no,
              no + 1,
              after.title || tr('未命名'),
            ),
          }
        : null,
    };
  }

  // 逐节拍：还有没写的节拍就写下一个
  if (
    pace === 'beat_by_beat' &&
    chapter.beats_confirmed &&
    plan &&
    plan.progress < plan.beats.length
  ) {
    const k = plan.progress + 1;
    return {
      ...base,
      next: {
        kind: 'turn',
        mode: 'write',
        label: tr('写第{0}个节拍', k),
        tip: tr(
          '第{0}/{1}个节拍：{2}\n{3}',
          k,
          plan.beats.length,
          plan.beats[k - 1]!.text,
          HELP.act_write_beat,
        ),
      },
    };
  }
  // 共写接龙：作者写了一段之后，AI 接一段
  if (pace === 'cowrite' && chapter.word_count > 0) {
    return {
      ...base,
      next: { kind: 'turn', mode: 'write', label: tr('AI 接一段'), tip: HELP.act_cowrite },
    };
  }

  if (chapter.word_count > 0) {
    return {
      ...base,
      next: { kind: 'finalize', label: tr('第{0}章定稿', no), tip: HELP.act_finalize },
    };
  }

  if (pace === 'cowrite') return { ...base, next: null };

  if (needsBeats && !chapter.beats_confirmed) {
    if (plan?.beats.length) {
      return {
        ...base,
        next: {
          kind: 'open_beats',
          label: tr('确认第{0}章节拍', no),
          tip: tr('节拍已经有了，在右侧正文上方检查、修改后点"确认节拍"。'),
        },
      };
    }
    return {
      ...base,
      next: { kind: 'turn', mode: 'beats', label: tr('规划第{0}章节拍', no), tip: HELP.act_beats },
    };
  }

  return {
    ...base,
    next: { kind: 'turn', mode: 'write', label: tr('写第{0}章', no), tip: HELP.act_write },
  };
}
