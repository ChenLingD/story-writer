import { useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterSummaryDTO } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Button, Textarea } from '../../components/ui.tsx';
import { qk, useSummary } from '../../queries.ts';

import { tr } from '../../i18n';
/**
 * 本章摘要（FR-7）。摘要只在定稿、确认定稿建议、开始写后续章节时生成；
 * 这里手动修改后会锁定，自动流程不再覆盖。
 */
export function SummaryPanel({ projectId, chapterId }: { projectId: string; chapterId: string }) {
  const { data: summary } = useSummary(projectId, chapterId);
  const qc = useQueryClient();
  const [draft, setDraft] = useDraft<string | null>(`${projectId}.summary.${chapterId}`, null);
  const [open, setOpen] = useState(draft !== null);

  const onSaved = (s: ChapterSummaryDTO | null) => {
    qc.setQueryData(qk.summary(projectId, chapterId), s);
    setDraft(null);
  };
  const save = useMutation({
    mutationFn: (text: string) =>
      put<ChapterSummaryDTO>(`/projects/${projectId}/chapters/${chapterId}/summary`, {
        summary: text,
      }),
    onSuccess: onSaved,
  });
  const regen = useMutation({
    mutationFn: () =>
      post<ChapterSummaryDTO>(`/projects/${projectId}/chapters/${chapterId}/summary/regenerate`),
    onSuccess: onSaved,
  });

  if (!summary) return null;

  const badge = summary.locked ? tr('手动') : summary.stale ? tr('正文已修改，摘要未更新') : '';
  return (
    <div className="border-b border-stone-200 px-6 py-2 text-sm dark:border-stone-800">
      <button
        className="flex w-full items-center gap-2 text-left text-xs text-stone-500"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>
          {open ? '▾' : '▸'} {tr('本章摘要')}
        </span>
        {badge && (
          <span className={summary.stale && !summary.locked ? 'text-amber-600' : 'text-stone-400'}>
            · {badge}
          </span>
        )}
        {!open && <span className="min-w-0 flex-1 truncate text-stone-400">{summary.summary}</span>}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {draft !== null ? (
            <>
              <Textarea
                rows={5}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label={tr('编辑摘要')}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={save.isPending || !draft.trim()}
                  onClick={() => save.mutate(draft)}
                >
                  {tr('保存（之后不会被自动覆盖）')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  {tr('取消')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="leading-relaxed whitespace-pre-wrap text-stone-700 dark:text-stone-300">
                {summary.summary}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setDraft(summary.summary)}>
                  {tr('✎ 修改')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={regen.isPending}
                  onClick={() => {
                    if (!summary.locked || confirm(tr('重新生成会覆盖你手动修改的摘要，继续吗？')))
                      regen.mutate();
                  }}
                >
                  {regen.isPending ? tr('生成中…') : tr('↻ 重新生成')}
                </Button>
                {regen.error && <span className="text-xs text-red-600">{regen.error.message}</span>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
