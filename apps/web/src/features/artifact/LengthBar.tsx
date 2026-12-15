import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { LengthUnit, ProjectDTO } from '@sw/shared';
import { LENGTH_PRESETS } from '@sw/shared';
import { put } from '../../api.ts';
import { HelpTip } from '../../components/Tooltip.tsx';
import { LengthSelect } from '../../components/LengthSelect.tsx';
import { Button, Input, Select, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useChapters, useProject } from '../../queries.ts';

import { unitLabel, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';

export const PRESET_LABEL: Record<(typeof LENGTH_PRESETS)[LengthUnit][number]['key'], string> = {
  short: tr('短篇'),
  medium: tr('中篇'),
  long: tr('长篇'),
};

export function useSetLength(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Partial<Pick<ProjectDTO, 'target_words' | 'chapter_words' | 'length_unit'>>) =>
      put<ProjectDTO>(`/projects/${projectId}`, p),
    onSuccess: (p) => qc.setQueryData(qk.project(projectId), p),
  });
}

/** 大纲页顶部的篇幅设置：短 / 中 / 长一键选，或自己填全书和每章字数 */
export function LengthBar({ projectId }: { projectId: string }) {
  const { data: project } = useProject(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const set = useSetLength(projectId);
  if (!project) return null;
  const { target_words: total, chapter_words: per, length_unit: unit } = project;
  const presets = LENGTH_PRESETS[unit];
  /** 换单位：正好是短 / 中 / 长篇时换成对应的一档；自己填的数字保持不变 */
  const setUnit = (next: LengthUnit) => {
    const i = presets.findIndex((p) => p.total === total && p.chapter === per);
    const p = LENGTH_PRESETS[next][i];
    set.mutate({
      length_unit: next,
      ...(p ? { target_words: p.total, chapter_words: p.chapter } : {}),
    });
  };
  const written = chapters.reduce((s, c) => s + c.word_count, 0);
  const pct = total ? Math.min(100, Math.round((written / total) * 100)) : 0;

  return (
    <section
      aria-label={tr('篇幅')}
      className="space-y-3 rounded-lg border border-stone-200 bg-white p-4 text-sm dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {tr('📏 篇幅')}
          <HelpTip content={HELP.length} />
        </span>
        {presets.map((p) => (
          <Button
            key={p.key}
            size="sm"
            aria-pressed={total === p.total && per === p.chapter}
            className={cx(
              total === p.total && per === p.chapter && '!border-stone-800 dark:!border-stone-200',
            )}
            onClick={() => set.mutate({ target_words: p.total, chapter_words: p.chapter })}
            tip={tr(
              '全书约 {0}，每章约 {1}，共 {2} 章左右。选了之后还可以再调。',
              withUnit(p.total, unit),
              withUnit(p.chapter, unit),
              p.total / p.chapter,
            )}
          >
            {PRESET_LABEL[p.key]}
          </Button>
        ))}
        {(total || per) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => set.mutate({ target_words: null, chapter_words: null })}
          >
            {tr('不限字数')}
          </Button>
        )}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400">
          {tr('长度按')}
          <Select
            aria-label={tr('长度单位')}
            className="!w-auto !py-0.5 text-xs"
            value={unit}
            onChange={(e) => setUnit(e.target.value as LengthUnit)}
          >
            <option value="zh">{unitLabel('zh')}</option>
            <option value="en">{unitLabel('en')}</option>
          </Select>
          <HelpTip content={HELP.word_count} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-600 dark:text-stone-400">
        <label className="flex items-center gap-1.5">
          {tr('全书约')}
          <Input
            key={total ?? 0}
            type="number"
            min={100}
            step={1000}
            className="!w-28 !py-0.5 text-xs"
            placeholder={tr('没定')}
            defaultValue={total ?? ''}
            onBlur={(e) => {
              const n = Math.round(Number(e.target.value));
              const v = n >= 100 ? n : null;
              if (v !== total) set.mutate({ target_words: v });
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {unitLabel(unit)}
        </label>
        <label className="flex items-center gap-1.5">
          {tr('每章')}
          <LengthSelect
            label={tr('每章字数')}
            unit={unit}
            value={per}
            onChange={(v) => set.mutate({ chapter_words: v })}
          />
        </label>
        {total && per && <span>{tr('大约 {0} 章', Math.max(1, Math.round(total / per)))}</span>}
        <span>
          {total
            ? tr('已写 {0}（{1}%）', withUnit(written, unit), pct)
            : tr('已写 {0}', withUnit(written, unit))}
        </span>
      </div>
      {set.error && <p className="text-xs text-red-600">{set.error.message}</p>}
    </section>
  );
}
