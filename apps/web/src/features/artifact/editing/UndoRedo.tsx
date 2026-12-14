import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChapterStepsDTO, ChapterVersionDTO, StepInfoDTO, StepResultDTO } from '@sw/shared';
import { get, post } from '../../../api.ts';
import { ChapterDiff } from '../../../components/ChapterDiff.tsx';
import { Button } from '../../../components/ui.tsx';
import { HELP } from '../../../help.ts';
import { SOURCE_LABEL } from '../../../labels.ts';
import { qk } from '../../../queries.ts';
import { useUI } from '../../../store.ts';

import { tr } from '../../../i18n';
/** 放在 content 键下面：所有让正文失效的地方都会顺带刷新撤销 / 重做状态 */
export const stepsKey = (pid: string, cid: string) => [...qk.content(pid, cid), 'steps'] as const;

export function useSteps(projectId: string, chapterId: string) {
  return useQuery({
    queryKey: stepsKey(projectId, chapterId),
    queryFn: () => get<ChapterStepsDTO>(`/projects/${projectId}/chapters/${chapterId}/steps`),
    enabled: !!chapterId,
  });
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return tr('刚才');
  if (s < 3600) return tr('{0} 分钟前', Math.floor(s / 60));
  if (s < 86400) return tr('{0} 小时前', Math.floor(s / 3600));
  return tr('{0} 天前', Math.floor(s / 86400));
}

/** "精简：……（AI 修订 · 3 分钟前）" */
export function describeStep(step: StepInfoDTO): string {
  const src = SOURCE_LABEL[step.source] ?? step.source;
  const when = ago(step.updated_at || step.created_at);
  return step.note ? tr('{0}（{1} · {2}）', step.note, src, when) : tr('{0}（{1}）', src, when);
}

export interface LastStep {
  kind: 'undo' | 'redo';
  step: StepInfoDTO;
  before: string;
  after: string;
}

/**
 * 撤销 / 重做一步。执行前先把编辑器里没保存的修改存下来（flush），
 * 否则自动保存会把撤销覆盖掉。
 */
export function useStepAction(
  projectId: string,
  chapterId: string,
  flush: () => Promise<void>,
  onDone: (last: LastStep) => void,
) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  return useMutation({
    mutationFn: async (kind: 'undo' | 'redo') => {
      await flush();
      const before =
        qc.getQueryData<ChapterVersionDTO | { content: string }>(qk.content(projectId, chapterId))
          ?.content ?? '';
      const r = await post<StepResultDTO>(`/projects/${projectId}/chapters/${chapterId}/${kind}`);
      return { kind, r, before };
    },
    onSuccess: ({ kind, r, before }) => {
      qc.setQueryData(qk.content(projectId, chapterId), r.head);
      qc.setQueryData(stepsKey(projectId, chapterId), r.steps);
      void qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) });
      void qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
      void qc.invalidateQueries({ queryKey: qk.summary(projectId, chapterId) });
      void qc.invalidateQueries({ queryKey: ['beats', projectId] });
      onDone({ kind, step: r.step, before, after: r.head.content });
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}

/** 撤销 / 重做之后的提示条：说明撤掉了哪一步，可以展开看改动 */
export function StepBanner({
  last,
  canUndo,
  canRedo,
  busy,
  onStep,
  onClose,
}: {
  last: LastStep;
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
  onStep: (kind: 'undo' | 'redo') => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="mx-8 mt-3 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm dark:border-sky-800 dark:bg-sky-950/40"
      role="status"
      data-testid="step-banner"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          {last.kind === 'undo' ? tr('↶ 已撤销：') : tr('↷ 已重做：')}
          {describeStep(last.step)}
        </span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} tip={HELP.step_diff}>
          {open ? tr('收起改动') : tr('看改动')}
        </Button>
        {canUndo && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onStep('undo')}
            tip={HELP.undo_step}
          >
            {tr('↶ 再撤销一步')}
          </Button>
        )}
        {canRedo && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onStep('redo')}
            tip={HELP.redo_step}
          >
            {tr('↷ 重做')}
          </Button>
        )}
        <button
          className="text-stone-500 hover:text-stone-900"
          onClick={onClose}
          aria-label={tr('关闭提示')}
        >
          ✕
        </button>
      </div>
      {open && (
        <div className="mt-2 max-h-72 overflow-y-auto rounded border border-stone-200 bg-white p-2 dark:border-stone-800 dark:bg-stone-900">
          <ChapterDiff before={last.before} after={last.after} />
        </div>
      )}
    </div>
  );
}
