import type { ConflictDTO, ConflictLevels } from '@sw/shared';

import { tr } from '../../i18n';

type Severity = ConflictDTO['severity'];

/** 从重到轻。目录、标签页、正文上方和时间线都用这一套级别和颜色 */
export const SEVERITIES: readonly Severity[] = ['hard', 'maybe', 'note'];

export const SEVERITY: Record<
  Severity,
  { label: string; icon: string; text: string; chip: string; box: string }
> = {
  hard: {
    label: tr('硬冲突'),
    icon: '⚠',
    text: 'text-red-600 dark:text-red-400',
    chip: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
    box: 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40',
  },
  maybe: {
    label: tr('可能不一致'),
    icon: '⚠',
    text: 'text-amber-600 dark:text-amber-400',
    chip: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    box: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  },
  note: {
    label: tr('留意'),
    icon: 'ⓘ',
    text: 'text-stone-500 dark:text-stone-400',
    chip: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
    box: 'border-stone-300 bg-stone-50 dark:border-stone-700 dark:bg-stone-900',
  },
};

export const countLevels = (list: { severity: Severity }[]): ConflictLevels => {
  const n: ConflictLevels = { hard: 0, maybe: 0, note: 0 };
  for (const c of list) n[c.severity]++;
  return n;
};

/** 最重的级别；没有冲突时是 null */
export const worst = (n: ConflictLevels): Severity | null =>
  SEVERITIES.find((s) => n[s] > 0) ?? null;

/** "硬冲突 1 · 留意 3"：只列有的级别 */
export const levelsText = (n: ConflictLevels) =>
  SEVERITIES.filter((s) => n[s] > 0)
    .map((s) => `${SEVERITY[s].label} ${n[s]}`)
    .join(' · ');
