import { useDraft } from '../../drafts.ts';
import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { LengthUnit, ProjectDTO, WritingPace } from '@sw/shared';
import { LENGTH_PRESETS } from '@sw/shared';
import { PRESET_LABEL } from '../artifact/LengthBar.tsx';
import { del, post } from '../../api.ts';
import { Button, Dialog, Field, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { PACES } from '../../labels.ts';
import { qk, useProjects, useProviders } from '../../queries.ts';
import { forgetProject, useUI } from '../../store.ts';
import { HELP } from '../../help.ts';
import { DraftImportDialog } from '../io/DraftImportDialog.tsx';
import { restoreFromFile } from '../io/IoMenu.tsx';

import { HelpButton } from '../help/HelpGuide.tsx';
import { LangToggle } from '../../components/LangToggle.tsx';
import { defaultUnit, unitLabel, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';
export function ProjectHome() {
  const { data: projects = [], isLoading } = useProjects();
  const { data: providers = [] } = useProviders();
  const setProject = useUI((s) => s.setProject);
  const setSettingsOpen = useUI((s) => s.setSettingsOpen);
  const [creating, setCreating] = useState(false);
  const [fromDraft, setFromDraft] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const zipInput = useRef<HTMLInputElement>(null);
  const restore = async (file: File | undefined) => {
    if (!file) return;
    setRestoreError('');
    setRestoring(true);
    try {
      const r = await restoreFromFile(file);
      await qc.invalidateQueries({ queryKey: qk.projects });
      setProject(r.project_id);
      useUI.getState().setNotice({ text: tr('已从备份恢复《{0}》。', r.title) });
    } catch (e) {
      setRestoreError(e instanceof Error ? e.message : String(e));
    } finally {
      setRestoring(false);
      if (zipInput.current) zipInput.current.value = '';
    }
  };
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => del(`/projects/${id}`),
    onSuccess: (_r, id) => {
      forgetProject(id);
      return qc.invalidateQueries({ queryKey: qk.projects });
    },
  });

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <header className="mb-8 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">Story Writer</h1>
        <span className="ml-auto" />
        <HelpButton />
        <LangToggle />
        <Button variant="ghost" onClick={() => setSettingsOpen(true)}>
          {tr('⚙ 设置')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => zipInput.current?.click()}
          disabled={restoring}
          tip={HELP.restore}
        >
          {restoring ? tr('恢复中…') : tr('🗄 从备份恢复')}
        </Button>
        <input
          ref={zipInput}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          aria-label={tr('选择备份文件')}
          onChange={(e) => void restore(e.target.files?.[0])}
        />
        <Button onClick={() => setFromDraft(true)} tip={HELP.draft_new}>
          {tr('📄 从草稿新建')}
        </Button>
        <Button variant="primary" onClick={() => setCreating(true)}>
          {tr('+ 新建项目')}
        </Button>
      </header>
      {restoreError && (
        <p className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          {restoreError}
        </p>
      )}
      <DraftImportDialog open={fromDraft} onClose={() => setFromDraft(false)} projectId={null} />

      {providers.length === 0 && (
        <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
          {tr('还没有配置模型服务。')}
          <button className="ml-1 underline" onClick={() => setSettingsOpen(true)}>
            {tr('去设置里添加 DeepSeek 等模型')}
          </button>
        </div>
      )}

      {isLoading ? (
        <p className="text-stone-500">{tr('加载中…')}</p>
      ) : projects.length === 0 ? (
        <p className="text-stone-500">{tr('还没有项目。点击右上角"新建项目"开始。')}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <li
              key={p.id}
              className="group cursor-pointer rounded-xl border border-stone-200 bg-white p-4 hover:border-stone-400 dark:border-stone-800 dark:bg-stone-900"
              onClick={() => setProject(p.id)}
            >
              <div className="flex items-start">
                <h2 className="font-medium">{p.title}</h2>
                <button
                  className="ml-auto text-xs text-stone-400 opacity-0 group-hover:opacity-100 hover:text-red-600"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(tr('删除项目《{0}》？此操作不可撤销。', p.title)))
                      remove.mutate(p.id);
                  }}
                >
                  {tr('删除')}
                </button>
              </div>
              {p.description && (
                <p className="mt-1 line-clamp-2 text-sm text-stone-500">{p.description}</p>
              )}
              <p className="mt-3 text-xs text-stone-400">
                {tr('更新于')} {new Date(p.updated_at).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}

      <NewProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(p) => {
          setCreating(false);
          setProject(p.id);
        }}
      />
    </div>
  );
}

function NewProjectDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (p: ProjectDTO) => void;
}) {
  const [title, setTitle] = useDraft('new-project.title', '');
  const [description, setDescription] = useDraft('new-project.description', '');
  const [pace, setPace] = useState<WritingPace>('planned');
  const [size, setSize] = useState('');
  const [unit, setUnit] = useState<LengthUnit>(defaultUnit);
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: () => {
      const p = LENGTH_PRESETS[unit].find((x) => x.key === size);
      return post<ProjectDTO>('/projects', {
        title,
        description,
        default_pace: pace,
        length_unit: unit,
        ...(p ? { target_words: p.total, chapter_words: p.chapter } : {}),
      });
    },
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: qk.projects });
      setTitle('');
      setDescription('');
      setPace('planned');
      setSize('');
      onCreated(p);
    },
  });

  return (
    <Dialog open={open} onClose={onClose} title={tr('新建项目')}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) create.mutate();
        }}
      >
        <Field label={tr('书名')}>
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr('例如：雨夜旧宅')}
          />
        </Field>
        <Field label={tr('简介（可选）')}>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field
          label={tr('正文用什么语言写')}
          hint={tr('决定长度怎么算：中文数汉字，英文数单词。和界面语言无关，之后可以改。')}
        >
          <Select value={unit} onChange={(e) => setUnit(e.target.value as LengthUnit)}>
            <option value="zh">{tr('中文（按{0}计）', unitLabel('zh'))}</option>
            <option value="en">{tr('英文（按{0}计）', unitLabel('en'))}</option>
          </Select>
        </Field>
        <Field
          label={tr('打算写多长')}
          hint={tr('AI 写正文时按每章字数来。之后在大纲页随时能改，也可以和 AI 商量着定。')}
        >
          <Select value={size} onChange={(e) => setSize(e.target.value)}>
            <option value="">{tr('还没想好')}</option>
            {LENGTH_PRESETS[unit].map((p) => (
              <option key={p.key} value={p.key}>
                {tr(
                  '{0}：全书约 {1}，每章约 {2}',
                  PRESET_LABEL[p.key],
                  withUnit(p.total, unit),
                  withUnit(p.chapter, unit),
                )}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-stone-600 dark:text-stone-400">
            {tr('默认写作节奏（每章也可单独切换）')}
          </legend>
          {PACES.map((p) => (
            <label
              key={p.value}
              className={cx(
                'flex cursor-pointer gap-2 rounded-md border p-2 text-sm',
                pace === p.value
                  ? 'border-stone-800 dark:border-stone-200'
                  : 'border-stone-200 dark:border-stone-800',
                !p.available && 'cursor-not-allowed opacity-50',
              )}
            >
              <input
                type="radio"
                name="pace"
                disabled={!p.available}
                checked={pace === p.value}
                onChange={() => setPace(p.value)}
              />
              <span>
                <span className="font-medium">{p.label}</span>
                <span className="block text-xs text-stone-500">{p.desc}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {create.error && <p className="text-sm text-red-600">{create.error.message}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            {tr('取消')}
          </Button>
          <Button type="submit" variant="primary" disabled={!title.trim() || create.isPending}>
            {tr('创建')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
