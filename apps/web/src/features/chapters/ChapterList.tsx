import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO } from '@sw/shared';
import { del, post, put } from '../../api.ts';
import { Button, cx } from '../../components/ui.tsx';
import { STATUS } from '../../labels.ts';
import { qk, useChapters } from '../../queries.ts';
import { useUI } from '../../store.ts';

export function ChapterList({ projectId }: { projectId: string }) {
  const { data: chapters = [] } = useChapters(projectId);
  const chapterId = useUI((s) => s.chapterId);
  const setChapter = useUI((s) => s.setChapter);
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const streaming = useUI((s) => s.streaming);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);

  // 默认选中第一章；当前章被删除时回退
  useEffect(() => {
    if (chapters.length && !chapters.some((c) => c.id === chapterId)) setChapter(chapters[0]!.id);
    if (!chapters.length && chapterId) setChapter(null);
  }, [chapters, chapterId, setChapter]);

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
        章节目录
      </div>
      <button
        className={cx(
          'mx-2 rounded px-2 py-1.5 text-left hover:bg-stone-200 dark:hover:bg-stone-800',
          tab === 'outline' && 'bg-stone-200 dark:bg-stone-800',
        )}
        onClick={() => setTab('outline')}
      >
        ▸ 大纲
      </button>
      <ol className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {chapters.map((c, i) => (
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
                  {c.title || <span className="text-stone-400">未命名</span>}
                </span>
              )}
              {c.summary_state === 'stale' && (
                <span
                  className="text-[10px] text-amber-600"
                  title="定稿后正文又改过，摘要已过期；下次定稿或写后续章节时会更新"
                >
                  摘要过期
                </span>
              )}
              {streaming?.chapterId === c.id && streaming.mode === 'write' ? (
                <span className="animate-pulse text-xs text-amber-600">写作中</span>
              ) : (
                <span className="text-xs text-stone-400" title={STATUS[c.status].label}>
                  {STATUS[c.status].icon}
                </span>
              )}
              <button
                className="hidden text-xs text-stone-400 group-hover:inline hover:text-red-600"
                title="删除章节"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`删除第 ${i + 1} 章《${c.title || '未命名'}》？`))
                    remove.mutate(c.id);
                }}
              >
                ✕
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="space-y-1 border-t border-stone-200 p-2 dark:border-stone-800">
        <Button className="w-full border-dashed" onClick={() => create.mutate()}>
          + 新章节
        </Button>
        <div className="flex gap-1">
          <Button className="flex-1" disabled title="M5 推出">
            ⇪ 导入
          </Button>
          <Button className="flex-1" disabled title="M5 推出">
            ⇩ 导出
          </Button>
        </div>
        <p className="px-1 text-[11px] text-stone-400">双击章节名可重命名</p>
      </div>
    </aside>
  );
}
