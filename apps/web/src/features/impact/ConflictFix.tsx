import { useDraft } from '../../drafts.ts';
import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ConflictDTO, ConflictFixDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { TextDiff } from '../../components/TextDiff.tsx';
import { Button, Select, Textarea } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useChapters } from '../../queries.ts';
import { useImpactActions } from './useImpact.ts';

import { tr } from '../../i18n';

/**
 * 处理一条冲突：改后文（有冲突的这一章）或改前文（它前面的章节）。
 * 作者可以写明想怎么改，AI 给出改法；看过对比、确认后才写进正文。
 */
export function ConflictFix({
  projectId,
  conflict: c,
  side,
  label,
}: {
  projectId: string;
  conflict: ConflictDTO;
  side: 'later' | 'earlier';
  label: (id: string | null) => string;
}) {
  const { data: chapters = [] } = useChapters(projectId);
  const a = useImpactActions(projectId);
  const [picked, setPicked] = useState(c.source_chapter_id);
  const target = side === 'later' ? c.chapter_id : picked;
  const [note, setNote] = useDraft(`${projectId}.fix.${c.id}.${side}`, '');
  const [understanding, setUnderstanding] = useState('');
  // 改后文时，检查影响已经给过一个建议，直接拿来用；和原文一样的不算
  const [edits, setEdits] = useState<ConflictFixDTO['edits']>(
    side === 'later' && c.quote && c.rewrite && c.rewrite.trim() !== c.quote.trim()
      ? [{ quote: c.quote, replacement: c.rewrite }]
      : [],
  );
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const suggest = useMutation({
    mutationFn: async () => {
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        return await post<ConflictFixDTO>(
          `/projects/${projectId}/conflicts/${c.id}/suggest`,
          { chapter_id: target, instruction: note, previous: edits },
          ctrl.signal,
        );
      } catch (e) {
        if (ctrl.signal.aborted) return null;
        if (e instanceof TypeError)
          throw new Error(tr('连不上 Story Writer 的后端，确认程序还在运行后再试。'), { cause: e });
        throw e;
      }
    },
    onSuccess: (r) => {
      if (!r) return;
      setUnderstanding(r.understanding);
      setEdits(r.edits);
    },
  });
  const error = (suggest.error ?? a.apply.error) as Error | null;
  const busy = suggest.isPending || a.apply.isPending;
  const at = chapters.findIndex((x) => x.id === c.chapter_id);
  const earlier = chapters.slice(0, Math.max(0, at)).filter((x) => x.word_count > 0);

  return (
    <div
      className="space-y-2 rounded border border-stone-200 p-2 dark:border-stone-800"
      data-testid="conflict-fix"
    >
      {side === 'earlier' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {tr('改哪一章')}
          <Select
            aria-label={tr('改哪一章')}
            className="!w-auto !py-0.5 text-xs"
            value={picked}
            disabled={busy}
            onChange={(e) => {
              setPicked(e.target.value);
              setEdits([]);
              setUnderstanding('');
              suggest.reset();
            }}
          >
            {earlier.map((x) => (
              <option key={x.id} value={x.id}>
                {label(x.id)}
              </option>
            ))}
          </Select>
          <span className="text-stone-500">{tr('后面这段原文保持不动。')}</span>
        </div>
      )}
      {understanding && (
        <p className="text-xs">
          <b>{tr('AI 的理解：')}</b>
          {understanding}
        </p>
      )}
      {edits.map((e, i) => (
        <div key={i} className="space-y-1.5">
          <div className="rounded border border-stone-200 p-2 font-serif dark:border-stone-800">
            <TextDiff before={e.quote} after={e.replacement} />
          </div>
          <Textarea
            rows={3}
            value={e.replacement}
            disabled={busy}
            onChange={(ev) =>
              setEdits(edits.map((x, j) => (j === i ? { ...x, replacement: ev.target.value } : x)))
            }
            aria-label={edits.length > 1 ? tr('改成（第 {0} 处）', i + 1) : tr('改成')}
          />
          {edits.length > 1 && (
            <button
              type="button"
              className="text-xs text-stone-500 hover:underline"
              disabled={busy}
              onClick={() => setEdits(edits.filter((_, j) => j !== i))}
            >
              {tr('这一处不改')}
            </button>
          )}
        </div>
      ))}
      <label className="block space-y-1 text-xs">
        <span className="text-stone-600 dark:text-stone-400">
          {edits.length ? tr('不满意？告诉 AI 想怎么改') : tr('想怎么改（可以不写，让 AI 判断）')}
        </span>
        <Textarea
          rows={2}
          value={note}
          disabled={busy}
          placeholder={
            side === 'earlier'
              ? tr('例如：把这一章里提前说破的那句删掉')
              : tr('例如：语气再犹豫一点；只改称呼，其他别动')
          }
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {error && !busy && (
        <div
          role="alert"
          className="rounded border border-red-300 bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {tr('没有成功，正文没有变。原因：')}
          {error.message}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {suggest.isPending ? (
          <>
            <span className="animate-pulse text-xs text-amber-700" role="status">
              {tr('AI 正在想怎么改…')}
            </span>
            <Button size="sm" onClick={() => abort.current?.abort()}>
              {tr('停止')}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant={edits.length ? undefined : 'primary'}
            disabled={busy}
            onClick={() => {
              a.apply.reset();
              suggest.mutate();
            }}
            tip={HELP.conflict_suggest}
          >
            {edits.length ? tr('🔄 让 AI 重新改') : tr('✨ 让 AI 给出改法')}
          </Button>
        )}
        {edits.length > 0 && (
          <Button
            size="sm"
            variant="primary"
            disabled={busy || edits.every((e) => e.replacement === e.quote)}
            onClick={() => {
              suggest.reset();
              a.apply.mutate({ id: c.id, chapter_id: target, edits });
            }}
          >
            {tr('应用到')}
            {label(target)}
          </Button>
        )}
      </div>
      {side === 'earlier' && edits.length > 0 && (
        <p className="text-xs text-stone-500">
          {tr('应用后，这一章会提示"改过，还没检查"。把要改的都改完，再检查一次就行。')}
        </p>
      )}
    </div>
  );
}
