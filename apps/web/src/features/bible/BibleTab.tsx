import { useDraft } from '../../drafts.ts';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BibleEntryDTO, BibleType, SelectiveLogic, TemplateSection } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { Button, Field, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { BIBLE_SOURCE, BIBLE_TYPES, LOGIC_LABEL } from '../../labels.ts';
import { qk, useBible } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { ImportDialog } from './ImportDialog.tsx';
import { StExportDialog } from './StExportDialog.tsx';
import { PortraitPanel } from './PortraitPanel.tsx';
import { TemplateDialog } from './TemplateDialog.tsx';

import { tr } from '../../i18n';
const splitKeys = (s: string) =>
  s
    .split(/[,，、]/)
    .map((x) => x.trim())
    .filter(Boolean);

export function BibleTab({ projectId }: { projectId: string }) {
  const { data: entries = [], isLoading } = useBible(projectId);
  const selectedId = useUI((s) => s.bibleEntryId);
  const select = useUI((s) => s.openBibleEntry);
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [type, setType] = useState<BibleType | ''>('');
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState<false | 'open' | 'suggest'>(false);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (!type || e.type === type) &&
        (!s ||
          e.name.toLowerCase().includes(s) ||
          e.keys.some((k) => k.toLowerCase().includes(s)) ||
          e.content.toLowerCase().includes(s)),
    );
  }, [entries, q, type]);
  const selected = entries.find((e) => e.id === selectedId) ?? null;

  const create = useMutation({
    mutationFn: () =>
      post<BibleEntryDTO>(`/projects/${projectId}/bible`, {
        name: tr('新条目'),
        type: type || 'character',
      }),
    onSuccess: async (e) => {
      await qc.invalidateQueries({ queryKey: qk.bible(projectId) });
      select(e.id);
    },
  });

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-60 shrink-0 flex-col border-r border-stone-200 dark:border-stone-800">
        <div className="space-y-2 border-b border-stone-200 p-2 dark:border-stone-800">
          <Input
            placeholder={tr('🔍 搜索名称、关键词、内容')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="flex gap-1">
            <Select
              aria-label={tr('按类型筛选')}
              className="min-w-0 flex-1 !py-1 text-xs"
              value={type}
              onChange={(e) => setType(e.target.value as BibleType | '')}
            >
              <option value="">{tr('全部类型')}</option>
              {Object.entries(BIBLE_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.icon} {v.label}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="primary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => create.mutate()}
              disabled={create.isPending}
            >
              {tr('+ 新建')}
            </Button>
          </div>
          <div className="flex gap-1">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => setImportOpen(true)}
              tip={HELP.bible_import}
            >
              {tr('⇪ 导入世界书/角色卡')}
            </Button>
            <Button
              size="sm"
              disabled={entries.length === 0}
              onClick={() => setExportOpen(true)}
              tip={HELP.bible_export}
            >
              {tr('⇩ 导出')}
            </Button>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="w-full"
            onClick={() => setTplOpen('open')}
            tip={HELP.portrait_template}
          >
            {tr('☰ 分段模板')}
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto py-1 text-sm" aria-label={tr('设定条目')}>
          {filtered.map((e) => (
            <li key={e.id}>
              <button
                className={cx(
                  'flex w-full items-center gap-1.5 px-3 py-1.5 text-left hover:bg-stone-100 dark:hover:bg-stone-900',
                  e.id === selectedId && 'bg-stone-200 dark:bg-stone-800',
                  !e.enabled && 'opacity-50',
                )}
                onClick={() => select(e.id)}
              >
                <span>{BIBLE_TYPES[e.type].icon}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                {e.constant && <span className="text-[10px] text-amber-600">{tr('常驻')}</span>}
              </button>
            </li>
          ))}
          {!isLoading && entries.length === 0 && (
            <li className="px-3 py-4 text-xs leading-relaxed text-stone-500">
              {tr(
                '还没有设定。可以新建、导入 SillyTavern 世界书或角色卡，或者在构思时让 AI 提议。',
              )}
            </li>
          )}
          {entries.length > 0 && filtered.length === 0 && (
            <li className="px-3 py-4 text-xs text-stone-500">{tr('没有匹配的条目')}</li>
          )}
        </ul>
        <div className="border-t border-stone-200 px-3 py-1.5 text-xs text-stone-500 dark:border-stone-800">
          {tr('共')} {entries.length} {tr('条')}
          {filtered.length !== entries.length && tr('，显示 {0} 条', filtered.length)}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" data-scroll-main>
        {selected ? (
          <EntryEditor
            key={`${selected.id}:${selected.updated_at}`}
            projectId={projectId}
            entry={selected}
          />
        ) : (
          <p className="p-8 text-sm text-stone-500">
            {tr('在左侧选择一个条目查看和编辑。写作时，常驻条目和关键词命中的条目会自动发给模型。')}
          </p>
        )}
      </div>
      <ImportDialog
        projectId={projectId}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existing={entries}
        onSuggestSections={() => setTplOpen('suggest')}
      />
      <StExportDialog
        projectId={projectId}
        open={exportOpen}
        onClose={() => setExportOpen(false)}
      />
      <TemplateDialog
        projectId={projectId}
        open={tplOpen !== false}
        autoSuggest={tplOpen === 'suggest'}
        onClose={() => setTplOpen(false)}
      />
    </div>
  );
}

function EntryEditor({ projectId, entry }: { projectId: string; entry: BibleEntryDTO }) {
  const qc = useQueryClient();
  const select = useUI((s) => s.openBibleEntry);
  const [d, setD] = useDraft(`${projectId}.bible.${entry.id}`, entry);
  const [keysText, setKeysText] = useDraft(
    `${projectId}.bible-keys.${entry.id}`,
    entry.keys.join(tr('，')),
  );
  const [secText, setSecText] = useDraft(
    `${projectId}.bible-sec.${entry.id}`,
    entry.secondary_keys.join(tr('，')),
  );
  const patch = (p: Partial<BibleEntryDTO>) => setD({ ...d, ...p });
  // 这一类条目有分段模板时显示人物画像 / 分段
  const { data: template = [] } = useQuery({
    queryKey: qk.template(projectId, entry.type),
    queryFn: () => get<TemplateSection[]>(`/projects/${projectId}/templates/${entry.type}`),
  });
  const sectioned = template.length > 0;

  const next = { ...d, keys: splitKeys(keysText), secondary_keys: splitKeys(secText) };
  const dirty =
    JSON.stringify([
      next.type,
      next.name,
      next.keys,
      next.secondary_keys,
      next.selective_logic,
      next.content,
      next.constant,
      next.priority,
      next.enabled,
      next.notes,
    ]) !==
    JSON.stringify([
      entry.type,
      entry.name,
      entry.keys,
      entry.secondary_keys,
      entry.selective_logic,
      entry.content,
      entry.constant,
      entry.priority,
      entry.enabled,
      entry.notes,
    ]);

  const save = useMutation({
    mutationFn: () =>
      put<BibleEntryDTO>(`/projects/${projectId}/bible/${entry.id}`, {
        type: next.type,
        name: next.name,
        keys: next.keys,
        secondary_keys: next.secondary_keys,
        selective_logic: next.selective_logic,
        content: next.content,
        constant: next.constant,
        priority: next.priority,
        enabled: next.enabled,
        notes: next.notes,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.bible(projectId) }),
  });
  const remove = useMutation({
    mutationFn: () => del(`/projects/${projectId}/bible/${entry.id}`),
    onSuccess: async () => {
      select(null);
      await qc.invalidateQueries({ queryKey: qk.bible(projectId) });
    },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="grid grid-cols-[1fr_9rem] gap-3">
        <Field label={tr('名称')}>
          <Input value={d.name} onChange={(e) => patch({ name: e.target.value })} />
        </Field>
        <Field label={tr('类型')}>
          <Select value={d.type} onChange={(e) => patch({ type: e.target.value as BibleType })}>
            {Object.entries(BIBLE_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.icon} {v.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={tr('关键词（逗号分隔）')} tip={HELP.bible_keys}>
        <Input
          value={keysText}
          onChange={(e) => setKeysText(e.target.value)}
          placeholder={d.name}
        />
      </Field>
      <div className="grid grid-cols-[1fr_9rem] gap-3">
        <Field label={tr('次关键词（可选）')} tip={HELP.bible_secondary}>
          <Input value={secText} onChange={(e) => setSecText(e.target.value)} />
        </Field>
        <Field label={tr('次关键词逻辑')} tip={HELP.bible_logic}>
          <Select
            value={d.selective_logic}
            onChange={(e) => patch({ selective_logic: e.target.value as SelectiveLogic })}
          >
            {Object.entries(LOGIC_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-5 text-sm">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={d.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          {tr('启用')}
          <HelpTip content={HELP.bible_enabled} />
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={d.constant}
            onChange={(e) => patch({ constant: e.target.checked })}
          />
          {tr('常驻')}
          <HelpTip content={HELP.bible_constant} />
        </label>
        <label className="flex items-center gap-1.5">
          {tr('优先级')}
          <HelpTip content={HELP.bible_priority} />
          <Input
            type="number"
            className="!w-20"
            value={d.priority}
            onChange={(e) => patch({ priority: Math.round(Number(e.target.value) || 0) })}
          />
        </label>
        <span className="text-xs text-stone-500">
          {tr('来源：')}
          {BIBLE_SOURCE[entry.source] ?? entry.source}
        </span>
      </div>
      {sectioned && <PortraitPanel projectId={projectId} entry={entry} />}
      <Field
        label={sectioned ? tr('其他内容（不属于任何分段，写作时一起发送）') : tr('内容')}
        tip={
          sectioned
            ? tr('分段之外的补充。导入的角色卡描述会先放在这里，可以让 AI 拆分到分段。')
            : undefined
        }
      >
        <Textarea
          rows={sectioned ? 4 : 12}
          value={d.content}
          onChange={(e) => patch({ content: e.target.value })}
          className="font-serif leading-relaxed"
        />
      </Field>
      <Field label={tr('备注（不发给模型）')}>
        <Textarea rows={2} value={d.notes} onChange={(e) => patch({ notes: e.target.value })} />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          disabled={!dirty || !next.name.trim() || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? tr('保存中…') : tr('保存')}
        </Button>
        {dirty && (
          <Button
            variant="ghost"
            onClick={() => {
              setD(entry);
              setKeysText(entry.keys.join(tr('，')));
              setSecText(entry.secondary_keys.join(tr('，')));
            }}
          >
            {tr('放弃修改')}
          </Button>
        )}
        <Button
          variant="danger"
          className="ml-auto"
          onClick={() => {
            if (confirm(tr('删除「{0}」？', entry.name))) remove.mutate();
          }}
        >
          {tr('删除')}
        </Button>
      </div>
    </div>
  );
}
