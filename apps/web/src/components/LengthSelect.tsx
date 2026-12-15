import { useState } from 'react';
import { Input, Select, cx } from './ui.tsx';

import type { LengthUnit } from '@sw/shared';
import { unitLabel, withUnit } from '../wordUnit.ts';
import { tr } from '../i18n';

const OPTIONS = [500, 800, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000];

/** 选目标字数：常用档位 + 自定义；null = 不单独设 */
export function LengthSelect({
  value,
  inherited,
  onChange,
  label,
  unit,
  className,
}: {
  value: number | null;
  /** 不单独设时实际用的字数（项目的每章字数） */
  inherited?: number | null;
  onChange: (v: number | null) => void;
  label: string;
  unit: LengthUnit;
  className?: string;
}) {
  const [custom, setCustom] = useState<string | null>(null);
  const commit = () => {
    const n = Math.round(Number(custom));
    if (n >= 100) onChange(n);
    setCustom(null);
  };
  if (custom !== null)
    return (
      <span className={cx('inline-flex items-center gap-1', className)}>
        <Input
          autoFocus
          type="number"
          min={100}
          step={100}
          aria-label={label}
          className="!w-24 !py-0.5 text-xs"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') setCustom(null);
          }}
        />
        {unitLabel(unit)}
      </span>
    );
  const list =
    value && !OPTIONS.includes(value) ? [...OPTIONS, value].sort((a, b) => a - b) : OPTIONS;
  return (
    <Select
      aria-label={label}
      className={cx('!w-auto !py-0.5 text-xs', className)}
      value={value ?? ''}
      onChange={(e) => {
        if (e.target.value === 'custom') setCustom(String(value ?? inherited ?? 3000));
        else onChange(e.target.value ? Number(e.target.value) : null);
      }}
    >
      <option value="">
        {inherited ? tr('每章默认（约 {0}）', withUnit(inherited, unit)) : tr('不限字数')}
      </option>
      {list.map((n) => (
        <option key={n} value={n}>
          {tr('约 {0}', withUnit(n, unit))}
        </option>
      ))}
      <option value="custom">{tr('自定义…')}</option>
    </Select>
  );
}
