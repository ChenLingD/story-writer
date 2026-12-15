import { Button, cx } from '../../components/ui.tsx';
import { useUI } from '../../store.ts';

import { SEVERITY, levelsText, worst } from './severity.ts';
import { tr } from '../../i18n';
/**
 * 检查影响的结果，显示在点按钮的地方。
 * 存在全局状态里：检查要一两分钟，中途切到别的章节或标签页，回来仍能看到。
 */
export function ImpactResult({ projectId, label }: { projectId: string; label: string }) {
  const r = useUI((s) => s.impactResult);
  const setTab = useUI((s) => s.setTab);
  const tab = useUI((s) => s.tab);
  if (!r || r.projectId !== projectId) return null;
  const level = worst(r.conflicts);
  const n = r.conflicts.hard + r.conflicts.maybe + r.conflicts.note;
  const close = () => useUI.setState({ impactResult: null });
  return (
    <div
      role="status"
      data-testid="impact-result"
      className={cx(
        'space-y-1.5 rounded-lg border px-3 py-2 text-sm',
        level
          ? SEVERITY[level].box
          : 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40',
      )}
    >
      <div className="flex items-start gap-2">
        <span className="flex-1 font-medium">
          {!r.changes.length
            ? tr(
                '✓ {0}检查完了：这次修改没有改变故事事实（只是措辞、节奏上的调整），不影响后文。',
                label,
              )
            : n
              ? tr(
                  '⚠ {0}检查完了：这次修改改变了 {1} 处事实，后文有 {2} 处可能对不上（{3}）。',
                  label,
                  r.changes.length,
                  n,
                  levelsText(r.conflicts),
                )
              : tr(
                  '✓ {0}检查完了：这次修改改变了 {1} 处事实，后文没发现对不上的地方。',
                  label,
                  r.changes.length,
                )}
        </span>
        <button onClick={close} aria-label={tr('关闭检查结果')}>
          ✕
        </button>
      </div>
      {r.changes.length > 0 && (
        <details className="text-xs text-stone-600 dark:text-stone-400">
          <summary className="cursor-pointer">{tr('看看改变了什么')}</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {r.changes.map((c, i) => (
              <li key={i}>{c.what}</li>
            ))}
          </ul>
        </details>
      )}
      {n > 0 &&
        (tab === 'timeline' ? (
          <p className="text-xs">{tr('逐条列在下面，每条都可以选怎么处理。正文不会自动改。')}</p>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setTab('timeline')}>
            {tr('去看冲突')}
          </Button>
        ))}
    </div>
  );
}
