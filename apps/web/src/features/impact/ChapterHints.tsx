import type { ChapterDTO } from '@sw/shared';
import { Tip } from '../../components/Tooltip.tsx';
import { Button, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useUI } from '../../store.ts';
import { ImpactResult } from './ImpactResult.tsx';
import { SEVERITY, countLevels, levelsText, worst } from './severity.ts';
import { useImpact, useImpactActions } from './useImpact.ts';

import { tr, trMsg } from '../../i18n';
/**
 * 正文上方的修改影响提示（FR-9a）：
 * - 这一章或前面的章节有修改还没检查 → 提示，可一键检查（不会自动分析）；
 * - 写这一章时要圆的事（待圆事项）。
 */
export function ChapterHints({
  projectId,
  chapter,
  chapters,
}: {
  projectId: string;
  chapter: ChapterDTO;
  chapters: ChapterDTO[];
}) {
  const { data } = useImpact(projectId);
  const a = useImpactActions(projectId);
  const at = chapters.findIndex((c) => c.id === chapter.id);
  const no = (id: string | null) => chapters.findIndex((c) => c.id === id);
  const unchecked = (data?.changes ?? []).filter(
    (c) => (c.status === 'unchecked' || c.status === 'checking') && no(c.chapter_id) <= at,
  );
  const result = useUI((s) => s.impactResult);
  const resultAt = result?.projectId === projectId ? no(result.chapterId) : -1;
  const showResult = resultAt >= 0 && resultAt <= at;
  const bridges = (data?.bridges ?? []).filter(
    (b) => b.status === 'open' && no(b.after_chapter_id) < at,
  );
  const conflicts = (data?.conflicts ?? []).filter(
    (c) => c.status === 'open' && c.chapter_id === chapter.id,
  );
  if (!unchecked.length && !bridges.length && !conflicts.length && !showResult) return null;
  const level = worst(countLevels(conflicts));
  const goTimeline = () => useUI.getState().setTab('timeline');

  return (
    <div className="mx-8 mt-3 space-y-2 text-sm" data-testid="chapter-hints">
      {unchecked.map((c) => {
        const n = no(c.chapter_id);
        const checking =
          c.status === 'checking' || (a.check.isPending && a.check.variables === c.chapter_id);
        return (
          <div
            key={c.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40"
          >
            <Tip content={HELP.impact_banner}>
              <span className="flex-1">
                ◷ {n === at ? tr('这一章') : tr('第{0}章', n + 1)}
                {tr('改过，还没检查对后面已写章节的影响。')}
                {c.error && !checking && (
                  <span className="block text-xs text-red-600" role="alert">
                    {tr('上次没检查成：')}
                    {trMsg(c.error)}
                  </span>
                )}
              </span>
            </Tip>
            {checking ? (
              <span className="animate-pulse text-xs text-amber-700">
                {tr('AI 正在检查…通常要 1–3 分钟，可以先做别的')}
              </span>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={a.check.isPending}
                onClick={() => a.check.mutate(c.chapter_id)}
                tip={HELP.impact_check}
              >
                {c.error ? tr('🔍 再试一次') : tr('🔍 检查影响')}
              </Button>
            )}
          </div>
        );
      })}
      {showResult && <ImpactResult projectId={projectId} label={tr('第{0}章', resultAt + 1)} />}
      {level && (
        <div
          className={cx('flex items-center gap-2 rounded-lg border px-3 py-2', SEVERITY[level].box)}
        >
          <span className="flex-1">
            {SEVERITY[level].icon}{' '}
            {tr('这一章和前文的修改对不上：{0}。', levelsText(countLevels(conflicts)))}
          </span>
          <Button size="sm" onClick={goTimeline}>
            {tr('去处理')}
          </Button>
        </div>
      )}
      {bridges.length > 0 && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 dark:border-sky-900 dark:bg-sky-950/40">
          <Tip content={HELP.bridges}>
            <div className="text-xs font-medium text-sky-900 dark:text-sky-200">
              {tr('待圆事项（规划节拍、写这一章时 AI 会看到）')}
            </div>
          </Tip>
          <ul className="mt-1 space-y-1">
            {bridges.map((b) => (
              <li key={b.id} className="flex items-start gap-2">
                <span className="flex-1">• {b.text}</span>
                <button
                  className="shrink-0 text-xs text-emerald-700 hover:underline"
                  onClick={() => a.updateBridge.mutate({ id: b.id, status: 'done' })}
                >
                  {tr('✓ 已圆回来')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
