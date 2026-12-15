import { clearDrafts, useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CustomTemplateDTO, CustomTemplateInput } from '@sw/shared';
import { del, post, put } from '../../api.ts';
import { Button, Field, Input, Select } from '../../components/ui.tsx';
import { qk, useChapters, useProject } from '../../queries.ts';
import { useTextHistory } from '../../useTextHistory.ts';
import { useUI } from '../../store.ts';
import { CUSTOM_VARS, TEMPLATE_EXAMPLES, type TemplateExample } from './promptInfo.ts';
import { TemplatePolish } from './TemplatePolish.tsx';
import { PromptReader, TemplateTextarea } from './PromptReader.tsx';

import { tr } from '../../i18n';

const MODE_OPTIONS: { value: CustomTemplateInput['mode']; label: string }[] = [
  { value: 'brainstorm', label: tr('聊天（AI 在对话里回答）') },
  { value: 'outline', label: tr('整理大纲') },
  { value: 'beats', label: tr('规划节拍') },
  { value: 'write', label: tr('写正文') },
  { value: 'revise', label: tr('改正文（给出修改卡片，你确认才改）') },
];

/** 怎么写自己的模板：是什么、三步、格式、例子 */
export function TemplateGuide({ onUse }: { onUse: (x: TemplateExample) => void }) {
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <section className="space-y-1">
        <h3 className="font-medium">{tr('模板就是你反复要对 AI 说的话')}</h3>
        <p className="text-stone-600 dark:text-stone-400">
          {tr(
            '存成模板之后不用每次重打。大纲、设定、前文这些资料程序会自动带上，模板里只写"你想要什么"。',
          )}
        </p>
      </section>
      <section className="space-y-2">
        <h3 className="font-medium">{tr('三步加一个模板')}</h3>
        <ol className="list-decimal space-y-1 pl-5 text-stone-600 dark:text-stone-400">
          <li>{tr('选它用在哪一步：聊天、大纲、节拍、写正文，还是改正文。')}</li>
          <li>
            {tr('选怎么触发：')}
            <ul className="list-disc pl-5">
              <li>{tr('"点了才用"：出现在对话框旁的"更多操作"里，像一个按钮。')}</li>
              <li>{tr('"每次自动带上"：以后每次做这一步都生效。')}</li>
            </ul>
          </li>
          <li>{tr('按下面的格式写内容，保存。')}</li>
        </ol>
      </section>
      <section className="space-y-2">
        <h3 className="font-medium">{tr('推荐的格式')}</h3>
        <pre className="rounded-md bg-stone-100 p-3 text-xs whitespace-pre-wrap dark:bg-stone-800">
          {tr(
            '## 目标\n一句话说清想要什么效果。\n\n## 要求\n- 一条写一件事，越具体越好。\n- 写"每段不超过三句"，比写"简洁一点"管用。\n\n## 不要\n- 写出你不想看到的。',
          )}
        </pre>
        <p className="text-stone-600 dark:text-stone-400">
          {tr('不一定要全写，只有两三条要求也可以。不需要写 JSON 或输出格式，程序会处理。')}
        </p>
      </section>
      <section className="space-y-2">
        <h3 className="font-medium">{tr('从例子开始')}</h3>
        <ul className="space-y-2">
          {TEMPLATE_EXAMPLES.map((x) => (
            <li
              key={x.name}
              className="flex items-center gap-3 rounded-lg border border-stone-200 p-3 dark:border-stone-800"
            >
              <span className="min-w-0 flex-1">
                <span className="font-medium">{x.name}</span>
                <span className="block text-xs text-stone-500">
                  {MODE_OPTIONS.find((m) => m.value === x.mode)?.label} ·{' '}
                  {x.usage === 'always' ? tr('每次自动带上') : tr('点了才用')}
                </span>
              </span>
              <Button size="sm" onClick={() => onUse(x)}>
                {tr('用这个例子')}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function CustomTemplateForm({
  template,
  example,
  onSaved,
  onDeleted,
}: {
  template: CustomTemplateDTO | null;
  example: TemplateExample | null;
  onSaved: (t: CustomTemplateDTO) => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const projectId = useUI((s) => s.projectId);
  const from = template ?? example;
  const draftKey = `template.${template?.id ?? `new.${example?.name ?? ''}`}`;
  const [name, setName] = useDraft(`${draftKey}.name`, from?.name ?? '');
  const [mode, setMode] = useState<CustomTemplateInput['mode']>(from?.mode ?? 'write');
  const [usage, setUsage] = useState<CustomTemplateInput['usage']>(from?.usage ?? 'button');
  const history = useTextHistory(from?.content ?? '', `${draftKey}.content`);
  const content = history.value;
  const [polishing, setPolishing] = useState(false);
  const [enabled, setEnabled] = useState(template?.enabled ?? true);
  const [scope, setScope] = useState<string | null>(template?.project_id ?? null);
  const [preview, setPreview] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: qk.templates });
  const save = useMutation({
    mutationFn: () => {
      const body = { name, mode, usage, content, enabled, project_id: scope };
      return template
        ? put<CustomTemplateDTO>(`/templates/${template.id}`, body)
        : post<CustomTemplateDTO>('/templates', body);
    },
    onSuccess: async (t) => {
      clearDrafts(`${draftKey}.`);
      await refresh();
      onSaved(t);
    },
  });
  const remove = useMutation({
    mutationFn: () => del(`/templates/${template!.id}`),
    onSuccess: async () => {
      onDeleted();
      await refresh();
    },
  });
  const dirty =
    !template ||
    name.trim() !== template.name ||
    mode !== template.mode ||
    usage !== template.usage ||
    content.trim() !== template.content ||
    enabled !== template.enabled ||
    scope !== template.project_id;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3 className="font-medium">{template ? template.name : tr('新建模板')}</h3>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr('模板名称')}>
          <Input
            value={name}
            maxLength={40}
            placeholder={tr('例如：悬疑写法')}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={tr('用在哪一步')}>
          <Select
            value={mode}
            onChange={(e) => setMode(e.target.value as CustomTemplateInput['mode'])}
          >
            {MODE_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr('怎么触发')}>
          <Select
            value={usage}
            onChange={(e) => setUsage(e.target.value as CustomTemplateInput['usage'])}
          >
            <option value="button">{tr('点了才用（出现在"更多操作"里）')}</option>
            <option value="always">{tr('每次自动带上')}</option>
          </Select>
        </Field>
        <Field label={tr('哪些项目能用')}>
          <Select value={scope ?? ''} onChange={(e) => setScope(e.target.value || null)}>
            <option value="">{tr('所有项目')}</option>
            {projectId && <option value={projectId}>{tr('只有当前项目')}</option>}
            {scope && scope !== projectId && <option value={scope}>{tr('另一个项目')}</option>}
          </Select>
        </Field>
      </div>
      <div className="space-y-1">
        <div className="flex items-center text-xs font-medium text-stone-600 dark:text-stone-400">
          {tr('内容')}
          <button
            type="button"
            className="ml-auto underline disabled:opacity-40"
            onClick={() => setPreview(!preview)}
            disabled={!content.trim()}
          >
            {preview ? tr('继续编辑') : tr('预览')}
          </button>
        </div>
        {preview ? (
          <div className="min-h-40 rounded-lg border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
            {projectId ? (
              <ProjectPreview content={content} projectId={projectId} />
            ) : (
              <PromptReader text={content} />
            )}
          </div>
        ) : (
          <TemplateTextarea
            label={tr('模板内容')}
            rows={14}
            vars={CUSTOM_VARS}
            value={content}
            onChange={history.type}
            onKeyDown={polishing ? undefined : history.onKeyDown}
            readOnly={polishing}
            placeholder={tr('## 目标\n…\n\n## 要求\n- …\n\n## 不要\n- …')}
          />
        )}
        <TemplatePolish
          name={name}
          mode={mode}
          usage={usage}
          history={history}
          draftKey={`${draftKey}.polish`}
          onBusy={setPolishing}
        />
      </div>
      {template && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          {tr('启用')}
        </label>
      )}
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={!name.trim() || !content.trim() || !dirty || save.isPending || polishing}
        >
          {tr('保存模板')}
        </Button>
        {template && !dirty && (
          <span className="text-xs text-emerald-700 dark:text-emerald-400">
            {!template.enabled
              ? tr('已停用，不会发给 AI。')
              : template.usage === 'button'
                ? tr('✓ 已保存。在对话框旁的"更多操作"里可以找到它。')
                : tr('✓ 已保存。以后每次做这一步都会带上。')}
          </span>
        )}
        {template && (
          <Button
            type="button"
            variant="danger"
            className="ml-auto"
            onClick={() => {
              if (confirm(tr('删除「{0}」？', template.name))) remove.mutate();
            }}
          >
            {tr('删除')}
          </Button>
        )}
      </div>
    </form>
  );
}

/** 用当前项目的真实书名、章节名替换变量，看 AI 实际会收到什么 */
function ProjectPreview({ content, projectId }: { content: string; projectId: string }) {
  const chapterId = useUI((s) => s.chapterId);
  const { data: project } = useProject(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const idx = chapters.findIndex((c) => c.id === chapterId);
  const vars: Record<string, string> = {
    title: project?.title ?? '',
    ...(idx >= 0
      ? { chapter_no: String(idx + 1), chapter_title: chapters[idx]!.title || tr('未命名') }
      : {}),
  };
  return <PromptReader text={content.replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars[k] ?? m)} />;
}
