import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChapterCommentDTO, CommentRevisionDTO } from '@sw/shared';
import { del, get, post, put } from '../../../api.ts';
import { TextDiff } from '../../../components/TextDiff.tsx';
import { Button, cx } from '../../../components/ui.tsx';
import { HelpTip } from '../../../components/Tooltip.tsx';
import { HELP } from '../../../help.ts';
import { useUI } from '../../../store.ts';
import type { EditorHandle } from '../ChapterEditor.tsx';

import { tr } from '../../../i18n';
const NONE: ChapterCommentDTO[] = [];

export const commentsKey = (pid: string, cid: string) => ['comments', pid, cid] as const;

export function useComments(projectId: string, chapterId: string) {
  return useQuery({
    queryKey: commentsKey(projectId, chapterId),
    queryFn: () =>
      get<ChapterCommentDTO[]>(`/projects/${projectId}/chapters/${chapterId}/comments`),
    enabled: !!chapterId,
  });
}

type Item = CommentRevisionDTO['items'][number] & { state?: 'done' | 'skipped' | 'failed' };

/** 正文批注列表 + 按批注修订（FR-13） */
export function CommentsPanel({
  projectId,
  chapterId,
  handle,
  activeId,
  onActivate,
}: {
  projectId: string;
  chapterId: string;
  handle: EditorHandle | null;
  activeId: string | null;
  onActivate: (id: string | null) => void;
}) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const { data: comments = NONE } = useComments(projectId, chapterId);
  const [showResolved, setShowResolved] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: commentsKey(projectId, chapterId) });
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: object }) =>
      put(`/projects/${projectId}/comments/${id}`, patch),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/projects/${projectId}/comments/${id}`),
    onSuccess: refresh,
    onError,
  });
  const revise = useMutation({
    mutationFn: () =>
      post<CommentRevisionDTO>(`/projects/${projectId}/chapters/${chapterId}/comments/revise`, {
        text: handle?.text(),
      }),
    onSuccess: (r) => setItems(r.items),
    onError,
  });

  const open = comments.filter((c) => !c.resolved);
  const resolved = comments.filter((c) => c.resolved);
  const byId = new Map(comments.map((c) => [c.id, c]));

  const setItem = (i: number, state: Item['state']) =>
    setItems((xs) => xs && xs.map((x, j) => (j === i ? { ...x, state } : x)));

  /** 接受一条：有修改就替换正文；然后把批注标为已解决 */
  const acceptItem = async (i: number) => {
    const it = items![i]!;
    const c = byId.get(it.comment_id);
    if (it.quote && handle) {
      const ok = await handle.replace(
        it.quote,
        it.replacement,
        `按批注修订：${c?.text.slice(0, 40) ?? ''}`,
      );
      if (!ok) return setItem(i, 'failed');
    }
    await update.mutateAsync({
      id: it.comment_id,
      patch: {
        resolved: true,
        resolution: it.quote ? tr('已按批注修改：{0}', it.understanding) : it.understanding,
      },
    });
    setItem(i, 'done');
  };
  const acceptAll = async () => {
    for (let i = 0; i < items!.length; i++) if (!items![i]!.state) await acceptItem(i);
  };

  const renderComment = (c: ChapterCommentDTO) => (
    <li
      key={c.id}
      className={cx(
        'group cursor-pointer rounded border p-2 text-xs',
        c.id === activeId
          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950'
          : 'border-stone-200 dark:border-stone-800',
        c.resolved && 'opacity-60',
      )}
      onClick={() => {
        onActivate(c.id);
        handle?.select(c.quote);
      }}
      data-testid="comment-item"
    >
      <div className="truncate text-stone-500">
        {tr('「')}
        {c.quote}
        {tr('」')}
      </div>
      <div className="mt-0.5 whitespace-pre-wrap">{c.text}</div>
      {c.resolved && c.resolution && (
        <div className="mt-0.5 text-emerald-700 dark:text-emerald-400">✓ {c.resolution}</div>
      )}
      <div className="mt-1 flex gap-2 text-stone-500">
        <button
          className="hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            update.mutate({
              id: c.id,
              patch: { resolved: !c.resolved, resolution: c.resolved ? '' : tr('手动标为已解决') },
            });
          }}
        >
          {c.resolved ? tr('重新打开') : tr('✓ 已解决')}
        </button>
        <button
          className="hover:text-red-600 hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            remove.mutate(c.id);
          }}
        >
          {tr('删除')}
        </button>
      </div>
    </li>
  );

  return (
    <div className="space-y-2" data-testid="comments-panel">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">
          {tr('批注')}
          <HelpTip content={HELP.comments_open} />
        </h3>
        <span className="ml-auto" />
        {open.length > 0 && !items && (
          <Button
            size="sm"
            variant="primary"
            disabled={revise.isPending || !handle}
            onClick={() => revise.mutate()}
            tip={HELP.comments_revise}
          >
            {revise.isPending ? tr('AI 正在逐条处理…') : tr('✨ 按批注修订（{0}）', open.length)}
          </Button>
        )}
      </div>

      {items && (
        <div className="space-y-2 rounded-lg border border-sky-300 bg-sky-50/50 p-2 dark:border-sky-800 dark:bg-sky-950/30">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium">{tr('按批注修订的结果')}</span>
            <span className="ml-auto" />
            {items.some((x) => !x.state) && (
              <Button size="sm" variant="primary" onClick={() => void acceptAll()}>
                {tr('全部接受')}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setItems(null)}>
              {items.every((x) => x.state) ? tr('完成') : tr('收起')}
            </Button>
          </div>
          {items.map((it, i) => {
            const c = byId.get(it.comment_id);
            return (
              <div
                key={i}
                className="space-y-1 rounded border border-stone-200 bg-white p-2 text-xs dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="text-stone-500">💬 {c?.text ?? tr('（批注已删除）')}</div>
                {it.understanding && (
                  <div className="text-sky-900 dark:text-sky-200">🤔 {it.understanding}</div>
                )}
                {it.quote ? (
                  <div className="font-serif">
                    <TextDiff before={it.quote} after={it.replacement} />
                  </div>
                ) : (
                  <div className="text-stone-500">{tr('（不需要改正文）')}</div>
                )}
                <div className="flex gap-2">
                  {it.state === 'done' ? (
                    <span className="text-emerald-600">
                      ✓ {it.quote ? tr('已改，批注已解决') : tr('批注已解决')}
                    </span>
                  ) : it.state === 'skipped' ? (
                    <span className="text-stone-400">{tr('已跳过')}</span>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" onClick={() => void acceptItem(i)}>
                        {it.quote ? tr('接受修改') : tr('标为已解决')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setItem(i, 'skipped')}>
                        {tr('不要')}
                      </Button>
                      {it.state === 'failed' && (
                        <span className="text-red-600">
                          {tr('正文里找不到这段原文了（可能已经改过）')}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open.length === 0 && !items && (
        <p className="text-xs text-stone-500">
          {tr('还没有未解决的批注。在正文里选中文字，点浮出菜单里的"💬 批注"添加。')}
        </p>
      )}
      <ul className="space-y-1.5">{open.map(renderComment)}</ul>
      {resolved.length > 0 && (
        <>
          <button
            className="text-xs text-stone-500 hover:underline"
            onClick={() => setShowResolved(!showResolved)}
          >
            {showResolved ? '▾' : '▸'} {tr('已解决（')}
            {resolved.length}
            {tr('）')}
          </button>
          {showResolved && <ul className="space-y-1.5">{resolved.map(renderComment)}</ul>}
        </>
      )}
    </div>
  );
}
