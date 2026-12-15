import { useDraft } from '../../../drafts.ts';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SelectionAction, SelectionEditDTO } from '@sw/shared';
import { post } from '../../../api.ts';
import { TextDiff } from '../../../components/TextDiff.tsx';
import { Button, Input, Textarea } from '../../../components/ui.tsx';
import { HELP } from '../../../help.ts';
import { useUI } from '../../../store.ts';

import { tr } from '../../../i18n';
export type CardKind = SelectionAction | 'comment';
export interface SelectionInfo {
  from: number;
  to: number;
  quote: string;
  before: string;
  after: string;
}

const TITLE: Record<CardKind, string> = {
  rewrite: tr('✨ 改写'),
  expand: tr('➕ 扩写'),
  condense: tr('➖ 精简'),
  restyle: tr('🎨 换风格'),
  custom: tr('✏️ 自定义修改'),
  comment: tr('💬 添加批注'),
};
const PLACEHOLDER: Partial<Record<CardKind, string>> = {
  restyle: tr('换成什么风格？比如：更冷峻克制 / 像老派武侠 / 口语化一点'),
  custom: tr('想怎么改？比如：让她的语气更犹豫，加一个看向窗外的动作'),
  comment: tr('写下你对这段的想法，比如：这里转折太突然 / 她此时应该还不知道钥匙的事'),
};
/** 这几种需要先写要求再发给 AI */
const NEEDS_INPUT = new Set<CardKind>(['restyle', 'custom', 'comment']);

/**
 * 选区操作卡片（FR-13）：改写类操作显示 AI 的理解和前后对比，可以接受、再调整、重来；
 * 批注直接保存。卡片固定在正文区域底部，不挡住选中的文字。
 */
export function SelectionCard({
  projectId,
  chapterId,
  kind,
  sel,
  onClose,
  onAccept,
  onCommentAdded,
}: {
  projectId: string;
  chapterId: string;
  kind: CardKind;
  sel: SelectionInfo;
  onClose: () => void;
  onAccept: (replacement: string, note: string) => Promise<boolean>;
  onCommentAdded?: () => void;
}) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const [instruction, setInstruction] = useDraft(
    // 同一段文字再选中时，没写完的批注 / 要求还在
    `${projectId}.sel.${chapterId}.${kind}.${sel.quote.slice(0, 60)}`,
    '',
  );
  const [again, setAgain] = useState('');
  const [result, setResult] = useState<SelectionEditDTO | null>(null);
  const [failed, setFailed] = useState(false);

  const run = useMutation({
    mutationFn: (opts: { previous?: string; instruction?: string }) =>
      post<SelectionEditDTO>(`/projects/${projectId}/chapters/${chapterId}/rewrite-selection`, {
        quote: sel.quote,
        before: sel.before,
        after: sel.after,
        action: kind,
        instruction: opts.instruction ?? instruction,
        previous: opts.previous ?? '',
      }),
    onSuccess: (r) => {
      setResult(r);
      setAgain('');
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const addComment = useMutation({
    mutationFn: () =>
      post(`/projects/${projectId}/chapters/${chapterId}/comments`, {
        quote: sel.quote,
        text: instruction,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['comments', projectId, chapterId] });
      setInstruction('');
      onCommentAdded?.();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const accept = useMutation({
    mutationFn: async () => {
      const note = `${TITLE[kind].slice(2).trim()}${instruction ? tr('：{0}', instruction) : ''}`;
      return onAccept(result!.replacement, note.slice(0, 80));
    },
    onSuccess: (ok) => {
      if (!ok) return setFailed(true);
      setInstruction('');
      onClose();
    },
  });

  // 不需要写要求的操作，打开卡片就直接请求（ref 防止开发模式下执行两次）
  const started = useRef(false);
  useEffect(() => {
    if (started.current || NEEDS_INPUT.has(kind)) return;
    started.current = true;
    run.mutate({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const short = sel.quote.length > 80 ? `${sel.quote.slice(0, 80)}…` : sel.quote;

  return (
    <div
      className="sticky bottom-3 z-20 mt-4 space-y-2 rounded-xl border border-stone-300 bg-white p-3 text-sm shadow-xl dark:border-stone-700 dark:bg-stone-900"
      role="dialog"
      aria-label={TITLE[kind]}
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold">{TITLE[kind]}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-stone-500">
          {tr('「')}
          {short}
          {tr('」')}
        </span>
        <button
          className="text-stone-500 hover:text-stone-900"
          onClick={onClose}
          aria-label={tr('关闭')}
        >
          ✕
        </button>
      </div>

      {NEEDS_INPUT.has(kind) && !result && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!instruction.trim()) return;
            if (kind === 'comment') addComment.mutate();
            else run.mutate({});
          }}
        >
          {kind === 'comment' ? (
            <Textarea
              autoFocus
              rows={2}
              placeholder={PLACEHOLDER[kind]}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              aria-label={tr('批注内容')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey))
                  e.currentTarget.form?.requestSubmit();
              }}
            />
          ) : (
            <Input
              autoFocus
              placeholder={PLACEHOLDER[kind]}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              aria-label={tr('修改要求')}
            />
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={!instruction.trim() || run.isPending || addComment.isPending}
          >
            {kind === 'comment' ? tr('添加') : run.isPending ? tr('AI 修改中…') : tr('让 AI 改')}
          </Button>
        </form>
      )}

      {run.isPending && (
        <p className="text-xs text-stone-500">{tr('AI 正在理解你的意思并修改…')}</p>
      )}

      {result && (
        <>
          {result.understanding && (
            <p className="rounded bg-sky-50 px-2 py-1 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-200">
              🤔 {result.understanding}
            </p>
          )}
          <div className="max-h-64 overflow-y-auto rounded border border-stone-200 p-2 font-serif dark:border-stone-800">
            <TextDiff before={sel.quote} after={result.replacement} />
          </div>
          {failed && (
            <p className="text-xs text-red-600">
              {tr('正文里这段已经改过，找不到原来的文字了。可以复制新文字手动替换。')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={accept.isPending || run.isPending}
              onClick={() => accept.mutate()}
              tip={HELP.edit_apply}
            >
              {tr('接受')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={run.isPending}
              onClick={() => run.mutate({})}
              tip={tr('不参考这一版，重新改一次')}
            >
              {tr('重来')}
            </Button>
            <form
              className="flex min-w-64 flex-1 items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!again.trim()) return;
                run.mutate({ previous: result.replacement, instruction: again });
              }}
            >
              <Input
                className="py-1 text-xs"
                placeholder={tr('还不满意？说说哪里要再改')}
                value={again}
                onChange={(e) => setAgain(e.target.value)}
                aria-label={tr('再调整')}
              />
              <Button
                size="sm"
                type="submit"
                className="shrink-0 whitespace-nowrap"
                disabled={!again.trim() || run.isPending}
                tip={HELP.sel_again}
              >
                {tr('再改')}
              </Button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
