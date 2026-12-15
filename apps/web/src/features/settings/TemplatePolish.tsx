import { useDraft } from '../../drafts.ts';
import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { CustomTemplateInput, TemplatePolishDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { TextDiff } from '../../components/TextDiff.tsx';
import { Button, Input } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import type { useTextHistory } from '../../useTextHistory.ts';

import { tr } from '../../i18n';

type Result = TemplatePolishDTO & { source: string };

/** 模板内容下方的工具条：AI 润色、重新生成、撤销 / 重做；失败时写明原因，原文不动 */
export function TemplatePolish({
  name,
  mode,
  usage,
  history: h,
  draftKey,
  onBusy,
}: {
  name: string;
  mode: CustomTemplateInput['mode'];
  usage: CustomTemplateInput['usage'];
  history: ReturnType<typeof useTextHistory>;
  draftKey: string;
  onBusy: (busy: boolean) => void;
}) {
  const [instruction, setInstruction] = useDraft(draftKey, '');
  const [result, setResult] = useState<Result | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = useMutation({
    mutationFn: async (a: { source: string; previous: string }) => {
      const ctrl = new AbortController();
      abort.current = ctrl;
      onBusy(true);
      try {
        const r = await post<TemplatePolishDTO>(
          '/templates/polish',
          { name, mode, usage, content: a.source, instruction, previous: a.previous },
          ctrl.signal,
        );
        return { ...r, source: a.source };
      } catch (e) {
        if (ctrl.signal.aborted) return null;
        // 后端没开或断网时，浏览器只给一句 Failed to fetch
        if (e instanceof TypeError)
          throw new Error(tr('连不上 Story Writer 的后端，确认程序还在运行后再试。'), { cause: e });
        throw e;
      } finally {
        onBusy(false);
      }
    },
    onSuccess: (r) => {
      if (!r) return;
      h.replace(r.content);
      setResult(r);
    },
  });

  // 只有输入框里正是这次润色的结果时，才谈得上"重新生成"；撤销或改过以后就当成新的原文
  const showing = !!result && h.value === result.content;
  const start = () => run.mutate({ source: h.value, previous: '' });
  const again = () => result && run.mutate({ source: result.source, previous: result.content });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {run.isPending ? (
          <>
            <span className="animate-pulse text-xs text-stone-500" role="status">
              {tr('AI 正在润色…可能要等一会儿')}
            </span>
            <Button type="button" size="sm" onClick={() => abort.current?.abort()}>
              {tr('停止')}
            </Button>
          </>
        ) : (
          <>
            {showing ? (
              <Button type="button" size="sm" onClick={again} tip={HELP.template_polish_again}>
                {tr('🔄 重新生成')}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={!h.value.trim()}
                onClick={start}
                tip={HELP.template_polish}
              >
                {tr('✨ AI 润色')}
              </Button>
            )}
            <Input
              className="!w-auto min-w-40 flex-1 !py-1 text-xs"
              aria-label={tr('想怎么改（可选）')}
              placeholder={tr('想怎么改（可选），例如：再短一点')}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                // 回车是润色，不是提交整个表单
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (showing) again();
                else if (h.value.trim()) start();
              }}
            />
          </>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!h.canUndo || run.isPending}
          onClick={h.undo}
          tip={tr('回到上一步（Ctrl+Z）。AI 的每次润色算一步。')}
        >
          {tr('↶ 撤销')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!h.canRedo || run.isPending}
          onClick={h.redo}
          tip={tr('重做刚撤销的一步（Ctrl+Y）')}
        >
          {tr('↷ 重做')}
        </Button>
      </div>
      {run.error && !run.isPending && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {tr('润色没成功，内容没有变。原因：')}
          {run.error.message}
        </div>
      )}
      {showing && !run.isPending && (
        <div
          data-testid="polish-result"
          className="space-y-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm dark:border-sky-900 dark:bg-sky-950/40"
        >
          {result.understanding && (
            <p>
              <b>{tr('AI 的理解：')}</b>
              {result.understanding}
            </p>
          )}
          {result.changes.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-stone-600 dark:text-stone-400">
              {result.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-stone-500">
            {tr('已经放进上面的输入框，还没保存。不满意可以重新生成，或者撤销。')}{' '}
            <button type="button" className="underline" onClick={() => setShowDiff(!showDiff)}>
              {showDiff ? tr('收起改动') : tr('看改动')}
            </button>
          </p>
          {showDiff && (
            <div className="rounded border border-stone-200 bg-white p-2 dark:border-stone-800 dark:bg-stone-900">
              <TextDiff before={result.source} after={result.content} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
