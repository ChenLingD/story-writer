import type { ConflictLevels } from '@sw/shared';
import { cx } from '../../components/ui.tsx';
import { SEVERITIES, SEVERITY } from './severity.ts';

/** 未处理的冲突数，按级别分开写、分开上色：⚠1 ⓘ3。没有的级别不显示 */
export function ConflictBadge({
  levels,
  className,
}: {
  levels: ConflictLevels;
  className?: string;
}) {
  return (
    <span className={cx('inline-flex gap-1', className)}>
      {SEVERITIES.filter((s) => levels[s] > 0).map((s) => (
        <span key={s} className={SEVERITY[s].text} data-severity={s}>
          {SEVERITY[s].icon}
          {levels[s]}
        </span>
      ))}
    </span>
  );
}
