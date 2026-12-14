import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BibleType, TemplateSection } from '@sw/shared';
import { get, post, put } from '../../api.ts';
import { Button, Dialog, Input, Select } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { BIBLE_TYPES } from '../../labels.ts';
import { qk } from '../../queries.ts';

import { tr } from '../../i18n';
type Suggestion = TemplateSection & { reason: string };

const INJECT = {
  always: tr('总是注入'),
  on_keyword: tr('提到关键词时'),
  never: tr('不注入'),
} as const;

/** 分段模板编辑：所有同类型条目共用（FR-18） */
export function TemplateDialog({
  projectId,
  open,
  onClose,
  autoSuggest,
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  /** 打开时自动让 AI 建议（导入世界书之后） */
  autoSuggest?: boolean;
}) {
  const qc = useQueryClient();
  const [type, setType] = useState<BibleType>('character');
  const { data: saved } = useQuery({
    queryKey: qk.template(projectId, type),
    queryFn: () => get<TemplateSection[]>(`/projects/${projectId}/templates/${type}`),
    enabled: open,
  });
  const [draft, setDraft] = useState<TemplateSection[] | null>(null);
  const list = draft ?? saved ?? [];
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const [newLabel, setNewLabel] = useState('');

  const save = useMutation({
    mutationFn: () => put<TemplateSection[]>(`/projects/${projectId}/templates/${type}`, list),
    onSuccess: async (r) => {
      qc.setQueryData(qk.template(projectId, type), r);
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['portrait', projectId] });
    },
  });
  const suggest = useMutation({
    mutationFn: () => post<Suggestion[]>(`/projects/${projectId}/templates/${type}/suggest`),
  });
  const { mutate: runSuggest } = suggest;
  useEffect(() => {
    if (open && autoSuggest) runSuggest();
  }, [open, autoSuggest, runSuggest]);

  const edit = (i: number, p: Partial<TemplateSection>) =>
    setDraft(list.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x!);
    setDraft(next);
  };
  const add = (s: TemplateSection) => setDraft([...list, s]);
  const close = () => {
    setDraft(null);
    suggest.reset();
    onClose();
  };
  const taken = new Set(list.map((s) => s.key));

  return (
    <Dialog open={open} onClose={close} title={tr('分段模板')} wide>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={tr('条目类型')}
            className="!w-auto"
            value={type}
            onChange={(e) => {
              setType(e.target.value as BibleType);
              setDraft(null);
              suggest.reset();
            }}
          >
            {Object.entries(BIBLE_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.icon} {v.label}
              </option>
            ))}
          </Select>
          <span className="text-xs text-stone-500">
            {tr('这类条目共用的分段。单个条目还可以自己加分段或隐藏某段。')}
          </span>
          <HelpTip content={HELP.portrait_template} />
        </div>

        {list.length === 0 && (
          <p className="text-xs text-stone-500">
            {tr('这一类条目还没有分段，写作时用整段内容。需要的话可以在下面添加。')}
          </p>
        )}
        <ol className="space-y-2" aria-label={tr('模板分段')}>
          {list.map((s, i) => (
            <li
              key={s.key}
              className="grid grid-cols-[auto_8rem_1fr_auto] items-start gap-2 rounded-md border border-stone-200 p-2 dark:border-stone-800"
            >
              <div className="flex flex-col">
                <button
                  className="text-xs text-stone-500 disabled:opacity-30"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label={tr('上移 {0}', s.label)}
                >
                  ▲
                </button>
                <button
                  className="text-xs text-stone-500 disabled:opacity-30"
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={tr('下移 {0}', s.label)}
                >
                  ▼
                </button>
              </div>
              <Input
                aria-label={tr('分段名称')}
                className="!py-1 text-xs"
                value={s.label}
                onChange={(e) => edit(i, { label: e.target.value })}
              />
              <div className="space-y-1">
                <Input
                  aria-label={tr('{0} 写什么', s.label)}
                  className="!py-1 text-xs"
                  placeholder={tr('提示：这一段写什么')}
                  value={s.hint}
                  onChange={(e) => edit(i, { hint: e.target.value })}
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Select
                    aria-label={tr('{0} 写作时注入', s.label)}
                    className="!w-auto !py-0.5 text-xs"
                    value={s.inject}
                    onChange={(e) =>
                      edit(i, { inject: e.target.value as TemplateSection['inject'] })
                    }
                  >
                    {Object.entries(INJECT).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                  {s.inject === 'on_keyword' && (
                    <Input
                      className="!w-48 !py-0.5 text-xs"
                      placeholder={tr('关键词，逗号分隔，例如：手，手指')}
                      defaultValue={s.keywords.join(tr('，'))}
                      onBlur={(e) =>
                        edit(i, {
                          keywords: e.target.value
                            .split(/[,，、]/)
                            .map((x) => x.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  )}
                  {s.origin === 'world' && <span className="text-sky-600">{tr('AI 建议')}</span>}
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDraft(list.filter((_, j) => j !== i))}
                tip={tr('从模板里删除。已经写的内容会保留，加回同名分段后还能看到。')}
              >
                ✕
              </Button>
            </li>
          ))}
        </ol>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const label = newLabel.trim();
            if (!label) return;
            let key = `s_${Date.now().toString(36)}`;
            while (taken.has(key)) key += '_';
            add({ key, label, hint: '', inject: 'always', keywords: [], origin: 'user' });
            setNewLabel('');
          }}
        >
          <Input
            className="!w-56"
            placeholder={tr('新分段名称，例如：种族')}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
          />
          <Button type="submit" disabled={!newLabel.trim()}>
            {tr('+ 添加')}
          </Button>
          <Button
            type="button"
            className="ml-auto"
            disabled={suggest.isPending}
            onClick={() => suggest.mutate()}
            tip={HELP.portrait_suggest}
          >
            {suggest.isPending ? tr('AI 思考中…') : tr('✨ AI 建议本世界的分段')}
          </Button>
        </form>

        {suggest.error && <p className="text-xs text-red-600">{suggest.error.message}</p>}
        {suggest.data && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/30">
            {suggest.data.length === 0 ? (
              <p className="text-xs text-stone-600">{tr('AI 觉得现在的分段已经够用了。')}</p>
            ) : (
              <ul className="space-y-2" aria-label={tr('AI 建议的分段')}>
                {suggest.data.map((s) => (
                  <li key={s.key} className="flex items-start gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">{s.label}</span>
                      {s.hint && <span className="text-stone-600"> —— {s.hint}</span>}
                      {s.reason && (
                        <div className="text-stone-500">
                          {tr('理由：')}
                          {s.reason}
                        </div>
                      )}
                    </div>
                    {taken.has(s.key) ? (
                      <span className="text-emerald-600">{tr('已加入')}</span>
                    ) : (
                      <Button size="sm" onClick={() => add({ ...s, origin: 'world' })}>
                        {tr('加入')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
          <Button
            variant="primary"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? tr('保存中…') : tr('保存模板')}
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {tr('放弃修改')}
            </Button>
          )}
          {save.error && <span className="text-xs text-red-600">{save.error.message}</span>}
        </div>
      </div>
    </Dialog>
  );
}
