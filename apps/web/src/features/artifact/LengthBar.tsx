import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ProjectDTO } from '@sw/shared';
import { LENGTH_PRESETS } from '@sw/shared';
import { put } from '../../api.ts';
import { HelpTip } from '../../components/Tooltip.tsx';
import { LengthSelect } from '../../components/LengthSelect.tsx';
import { Button, Input, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useChapters, useProject } from '../../queries.ts';

import { tr } from '../../i18n';

export const PRESET_LABEL: Record<(typeof LENGTH_PRESETS)[number]['key'], string> = {
  short: tr('短篇'),
  medium: tr('中篇'),
  long: tr('长篇'),
};

export function useSetLength(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { target_words?: number | null; chapter_words?: number | null }) =>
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
  const { target_words: total, chapter_words: per } = project;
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
        {LENGTH_PRESETS.map((p) => (
          <Button
            key={p.key}
            size="sm"
            aria-pressed={total === p.total && per === p.chapter}
            className={cx(
              total === p.total && per === p.chapter && '!border-stone-800 dark:!border-stone-200',
            )}
            onClick={() => set.mutate({ target_words: p.total, chapter_words: p.chapter })}
            tip={tr(
              '全书约 {0} 字，每章约 {1} 字，共 {2} 章左右。选了之后还可以再调。',
              p.total.toLocaleString(),
              p.chapter.toLocaleString(),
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
          {tr('字')}
        </label>
        <label className="flex items-center gap-1.5">
          {tr('每章')}
          <LengthSelect
            label={tr('每章字数')}
            value={per}
            onChange={(v) => set.mutate({ chapter_words: v })}
          />
        </label>
        {total && per && <span>{tr('大约 {0} 章', Math.max(1, Math.round(total / per)))}</span>}
        <span>
          {total
            ? tr('已写 {0} 字（{1}%）', written.toLocaleString(), pct)
            : tr('已写 {0} 字', written.toLocaleString())}
        </span>
      </div>
      {set.error && <p className="text-xs text-red-600">{set.error.message}</p>}
    </section>
  );
}
