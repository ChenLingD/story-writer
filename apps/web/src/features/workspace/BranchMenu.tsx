import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BranchDTO, ChapterDTO } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { Button, Input, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

/** 顶栏的故事线菜单：切换、分出新线、改名、删除（M3） */
export function BranchMenu({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const chapterId = useUI((s) => s.chapterId);
  const setChapter = useUI((s) => s.setChapter);
  const { data: branches = [] } = useQuery({
    queryKey: qk.branches(projectId),
    queryFn: () => get<BranchDTO[]>(`/projects/${projectId}/branches`),
  });
  const current = branches.find((b) => b.current);
  const [open, setOpen] = useState(false);
  const [forking, setForking] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  /** 换线后所有内容都要重新取；当前章节在新线里不存在时取消选中 */
  const afterSwitch = async (list: BranchDTO[]) => {
    qc.setQueryData(qk.branches(projectId), list);
    await qc.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== 'branches' && q.queryKey[0] !== 'providers',
    });
    const chapters = await qc.fetchQuery({
      queryKey: qk.chapters(projectId),
      queryFn: () => get<ChapterDTO[]>(`/projects/${projectId}/chapters`),
    });
    if (chapterId && !chapters.some((c) => c.id === chapterId)) setChapter(null);
  };

  const run = useMutation({
    mutationFn: (fn: () => Promise<BranchDTO[]>) => fn(),
    onSuccess: async (list, _fn) => {
      setError('');
      await afterSwitch(list);
    },
    onError: (e) => setError(e.message),
  });

  const fork = () =>
    run.mutate(
      () =>
        post<BranchDTO[]>(`/projects/${projectId}/branches`, {
          name: name.trim() || `${current?.name ?? '主线'} 的分支`,
          chapter_id: chapterId,
        }),
      { onSuccess: () => setOpen(false) },
    );

  return (
    <div className="relative" ref={box}>
      <Tip content={HELP.branch_menu}>
        <button
          className="flex max-w-40 items-center gap-1 rounded px-2 py-1 text-xs text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800"
          onClick={() => {
            // 打开时刷新字数等统计
            if (!open) void qc.invalidateQueries({ queryKey: qk.branches(projectId) });
            setOpen(!open);
          }}
          aria-haspopup="menu"
          aria-expanded={open}
        >
          🌿 <span className="truncate">{current?.name ?? '主线'}</span>
          {branches.length > 1 && <span className="text-stone-400">({branches.length})</span>}
          <span>▾</span>
        </button>
      </Tip>
      {open && (
        <div
          role="menu"
          aria-label="故事线"
          className="absolute top-full left-0 z-40 mt-1 w-80 rounded-lg border border-stone-200 bg-white p-2 text-sm shadow-xl dark:border-stone-700 dark:bg-stone-900"
        >
          <p className="px-2 pb-1 text-[11px] leading-relaxed text-stone-500">
            每条故事线有自己的正文、大纲、节拍和对话；设定集、风格卡、待办所有线共用。
          </p>
          <ul className="max-h-72 overflow-y-auto">
            {branches.map((b) => (
              <li
                key={b.id}
                className={cx(
                  'group rounded-md px-2 py-1.5',
                  b.current
                    ? 'bg-stone-100 dark:bg-stone-800'
                    : 'hover:bg-stone-50 dark:hover:bg-stone-800/60',
                )}
              >
                {renaming === b.id ? (
                  <form
                    className="flex gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = new FormData(e.currentTarget).get('name') as string;
                      setRenaming(null);
                      run.mutate(() =>
                        put<BranchDTO[]>(`/projects/${projectId}/branches/${b.id}`, { name: v }),
                      );
                    }}
                  >
                    <Input
                      name="name"
                      defaultValue={b.name}
                      autoFocus
                      className="!py-0.5 text-xs"
                    />
                    <Button size="sm" type="submit">
                      好
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-start gap-2">
                    <button
                      role="menuitemradio"
                      aria-checked={b.current}
                      className="min-w-0 flex-1 text-left"
                      disabled={b.current || run.isPending}
                      onClick={() =>
                        run.mutate(
                          () => post<BranchDTO[]>(`/projects/${projectId}/branches/${b.id}/switch`),
                          { onSuccess: () => setOpen(false) },
                        )
                      }
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 text-emerald-600">{b.current ? '✓' : ''}</span>
                        <span className="truncate font-medium">{b.name}</span>
                      </div>
                      <div className="pl-[18px] text-[11px] text-stone-500">
                        {b.chapter_count} 章 · {b.word_count.toLocaleString()} 字
                        {b.parent_name &&
                          ` · 从「${b.parent_name}」${b.fork_point?.chapter_title ? `《${b.fork_point.chapter_title}》处` : ''}分出`}
                      </div>
                    </button>
                    <span className="flex shrink-0 gap-1 opacity-60 group-hover:opacity-100">
                      <button
                        className="text-xs hover:underline"
                        onClick={() => setRenaming(b.id)}
                        aria-label={`改名 ${b.name}`}
                      >
                        改名
                      </button>
                      {!b.current && (
                        <button
                          className="text-xs text-red-600 hover:underline"
                          aria-label={`删除 ${b.name}`}
                          onClick={() => {
                            if (
                              confirm(
                                `删除故事线「${b.name}」？只属于这条线的章节和对话会一起删除，其他线不受影响。`,
                              )
                            )
                              run.mutate(() =>
                                del<BranchDTO[]>(`/projects/${projectId}/branches/${b.id}`),
                              );
                          }}
                        >
                          删除
                        </button>
                      )}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-1 border-t border-stone-200 pt-2 dark:border-stone-700">
            {forking ? (
              <form
                className="space-y-1.5 px-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  setForking(false);
                  fork();
                  setName('');
                }}
              >
                <Input
                  autoFocus
                  aria-label="新故事线名称"
                  placeholder={`例如：${current?.name ?? '主线'}——林夏没回来`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <p className="text-[11px] text-stone-500">
                  会复制当前线的全部章节、大纲、节拍和对话，然后切换到新线。在新线上怎么改都不影响「
                  {current?.name}」。
                </p>
                <div className="flex gap-1">
                  <Button size="sm" variant="primary" type="submit" disabled={run.isPending}>
                    分出并切换
                  </Button>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setForking(false)}>
                    取消
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="w-full"
                onClick={() => setForking(true)}
                tip={HELP.branch_fork}
              >
                ＋ 从这里分出新故事线
              </Button>
            )}
          </div>
          {error && <p className="px-2 pt-1 text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
