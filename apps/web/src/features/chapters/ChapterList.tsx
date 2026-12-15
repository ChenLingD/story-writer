import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO } from '@sw/shared';
import { del, post, put } from '../../api.ts';
import { Button, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { STATUS } from '../../labels.ts';
import { qk, useChapters } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { ConflictBadge } from '../impact/ConflictBadge.tsx';
import { levelsText, worst } from '../impact/severity.ts';
import { useChapterMarks } from '../impact/useImpact.ts';
import { tr } from '../../i18n';
export function ChapterList({ projectId }: { projectId: string }) {
  const { data: chapters = [] } = useChapters(projectId);
  const marks = useChapterMarks(projectId);
  const chapterId = useUI((s) => s.chapterId);
  const setChapter = useUI((s) => s.setChapter);
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const streaming = useUI((s) => s.streaming);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
  const create = useMutation({
    mutationFn: () => post<ChapterDTO>(`/projects/${projectId}/chapters`, { title: '' }),
    onSuccess: async (c) => {
      await refresh();
      setChapter(c.id);
      setTab('text');
      setEditing(c.id);
    },
  });
  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      put(`/projects/${projectId}/chapters/${id}`, { title }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/projects/${projectId}/chapters/${id}`),
    onSuccess: refresh,
  });

  return (
    <aside className="flex min-h-0 flex-col border-r border-stone-200 text-sm dark:border-stone-800">
      <div className="px-3 pt-3 pb-1 text-xs font-medium tracking-wide text-stone-500">
        {tr('章节目录')}
      </div>
      {chapters.length === 0 && (
        <p className="px-3 py-2 text-xs leading-relaxed text-stone-400">
          {tr('还没有章节。整理出大纲后，可以按大纲一键创建。')}
        </p>
      )}
      <ol className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {chapters.map((c, i) => {
          const mark = marks.get(c.id);
          return (
            <li key={c.id}>
              <div
                className={cx(
                  'group flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-stone-200 dark:hover:bg-stone-800',
                  c.id === chapterId &&
                    tab === 'text' &&
                    'bg-stone-200 font-medium dark:bg-stone-800',
                )}
                onClick={() => {
                  setChapter(c.id);
                  setTab('text');
                }}
                onDoubleClick={() => setEditing(c.id)}
              >
                <span className="w-5 shrink-0 text-right text-xs text-stone-400">{i + 1}</span>
                {editing === c.id ? (
                  <input
                    autoFocus
                    defaultValue={c.title}
                    className="min-w-0 flex-1 rounded border border-stone-400 bg-white px-1 dark:bg-stone-900"
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      setEditing(null);
                      if (e.target.value !== c.title)
                        rename.mutate({ id: c.id, title: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setEditing(null);
                    }}
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate">
                    {c.title || <span className="text-stone-400">{tr('未命名')}</span>}
                  </span>
                )}
                {mark?.state && (
                  <Tip
                    content={
                      mark.state === 'checking'
                        ? tr('正在检查这次修改对后文的影响')
                        : HELP.chapter_unchecked
                    }
                  >
                    <span
                      className={cx(
                        'text-xs text-amber-600',
                        mark.state === 'checking' && 'animate-pulse',
                      )}
                      aria-label={tr('有修改未检查')}
                    >
                      ◷
                    </span>
                  </Tip>
                )}
                {mark && worst(mark.levels) && (
                  <Tip
                    content={tr(
                      '这一章和前文的修改对不上：{0}。点这里去"时间线"处理。',
                      levelsText(mark.levels),
                    )}
                  >
                    <button
                      className="shrink-0 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        setChapter(c.id);
                        setTab('timeline');
                      }}
                    >
                      <ConflictBadge levels={mark.levels} />
                    </button>
                  </Tip>
                )}
                {c.summary_state === 'stale' && (
                  <Tip content={HELP.summaryStale}>
                    <span className="text-[10px] text-amber-600">{tr('摘要过期')}</span>
                  </Tip>
                )}
                {streaming?.chapterId === c.id && streaming.mode === 'write' ? (
                  <span className="animate-pulse text-xs text-amber-600">{tr('写作中')}</span>
                ) : (
                  <Tip content={STATUS[c.status].label}>
                    <span className="text-xs text-stone-400">{STATUS[c.status].icon}</span>
                  </Tip>
                )}
                <button
                  className="hidden text-xs text-stone-400 group-hover:inline hover:text-red-600"
                  title={tr('删除章节')}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(tr('删除第 {0} 章《{1}》？', i + 1, c.title || tr('未命名'))))
                      remove.mutate(c.id);
                  }}
                >
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="space-y-1 border-t border-stone-200 p-2 dark:border-stone-800">
        <Button
          className="w-full border-dashed"
          onClick={() => create.mutate()}
          tip={HELP.newChapter}
        >
          {tr('+ 新章节')}
        </Button>
        <p className="px-1 text-[11px] text-stone-400">{HELP.chapterRename}</p>
      </div>
    </aside>
  );
}
