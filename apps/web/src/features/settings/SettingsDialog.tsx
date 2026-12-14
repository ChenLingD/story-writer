import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectDTO, ProviderDTO, TaskKind, TaskRouteDTO, WritingPace } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { Button, Dialog, Field, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { PACES } from '../../labels.ts';
import { qk, useProject, useProviders, useRoutes } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
type Section = 'providers' | 'routes' | 'prompts' | 'project';

export function SettingsDialog() {
  const open = useUI((s) => s.settingsOpen);
  const setOpen = useUI((s) => s.setSettingsOpen);
  const projectId = useUI((s) => s.projectId);
  const [section, setSection] = useState<Section>('providers');

  const sections: { key: Section; label: string }[] = [
    { key: 'providers', label: tr('模型服务') },
    { key: 'routes', label: tr('任务路由') },
    { key: 'prompts', label: tr('提示词模板') },
    ...(projectId ? [{ key: 'project' as const, label: tr('当前项目') }] : []),
  ];

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title={tr('设置')} wide>
      <div className="flex min-h-[60vh] gap-6">
        <nav className="w-36 shrink-0 space-y-1 text-sm">
          {sections.map((s) => (
            <button
              key={s.key}
              className={cx(
                'block w-full rounded px-3 py-1.5 text-left',
                section === s.key
                  ? 'bg-stone-200 font-medium dark:bg-stone-800'
                  : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800',
              )}
              onClick={() => setSection(s.key)}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          {section === 'providers' && <ProvidersSection />}
          {section === 'routes' && <RoutesSection />}
          {section === 'prompts' && <PromptsSection />}
          {section === 'project' && projectId && <ProjectSection projectId={projectId} />}
        </div>
      </div>
    </Dialog>
  );
}

// ---------------- 模型服务 ----------------

const PRESETS = [
  { name: 'DeepSeek', base_url: 'https://api.deepseek.com', default_model: 'deepseek-flash' },
  { name: 'OpenRouter', base_url: 'https://openrouter.ai/api/v1', default_model: '' },
  { name: tr('Ollama（本地）'), base_url: 'http://127.0.0.1:11434/v1', default_model: '' },
  { name: tr('LM Studio（本地）'), base_url: 'http://127.0.0.1:1234/v1', default_model: '' },
  { name: tr('离线测试（Mock）'), base_url: 'mock://local', default_model: 'mock-writer' },
];

function ProvidersSection() {
  const { data: providers = [] } = useProviders();
  const [editing, setEditing] = useState<ProviderDTO | 'new' | null>(
    providers.length ? null : 'new',
  );

  if (editing)
    return (
      <ProviderForm provider={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center">
        <p className="text-sm text-stone-500">
          {tr('支持所有 OpenAI 兼容接口。API key 只保存在本机，界面上只显示掩码。')}
        </p>
        <Button className="ml-auto shrink-0" variant="primary" onClick={() => setEditing('new')}>
          {tr('+ 添加')}
        </Button>
      </div>
      {providers.map((p) => (
        <div
          key={p.id}
          className="flex items-center gap-3 rounded-lg border border-stone-200 p-3 text-sm dark:border-stone-800"
        >
          <div className="min-w-0 flex-1">
            <div className="font-medium">{p.name}</div>
            <div className="truncate text-xs text-stone-500">
              {p.base_url} · {p.default_model || tr('未选模型')} · key{' '}
              {p.has_key ? p.api_key_masked : tr('未填写')}
            </div>
            <Capabilities caps={p.model_capabilities} />
          </div>
          <Button size="sm" onClick={() => setEditing(p)}>
            {tr('编辑')}
          </Button>
        </div>
      ))}
      {providers.length === 0 && <p className="text-sm text-stone-500">{tr('还没有模型服务。')}</p>}
    </div>
  );
}

function Capabilities({ caps }: { caps: ProviderDTO['model_capabilities'] }) {
  const entries = Object.entries(caps).filter(([, c]) => c.vision !== undefined);
  if (!entries.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {entries.map(([m, c]) => (
        <span
          key={m}
          className="rounded bg-stone-100 px-1.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300"
        >
          {m}
          {tr('：')}
          {c.vision ? tr('支持图片') : tr('不支持图片')}
        </span>
      ))}
    </div>
  );
}

function ProviderForm({ provider, onDone }: { provider: ProviderDTO | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(provider?.name ?? 'DeepSeek');
  const [baseUrl, setBaseUrl] = useState(provider?.base_url ?? 'https://api.deepseek.com');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(provider?.default_model ?? 'deepseek-flash');
  const [temperature, setTemperature] = useState(String(provider?.params.temperature ?? ''));
  const [maxTokens, setMaxTokens] = useState(String(provider?.params.max_tokens ?? ''));
  const [savedId, setSavedId] = useState(provider?.id ?? null);
  const [models, setModels] = useState<string[]>([]);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [checkVision, setCheckVision] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const body = () => ({
    name,
    base_url: baseUrl,
    api_key: apiKey || undefined,
    default_model: model,
    params: {
      ...(temperature ? { temperature: Number(temperature) } : {}),
      ...(maxTokens ? { max_tokens: Number(maxTokens) } : {}),
    },
  });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async (): Promise<string> => {
    const p = savedId
      ? await put<ProviderDTO>(`/providers/${savedId}`, body())
      : await post<ProviderDTO>('/providers', body());
    setSavedId(p.id);
    setApiKey('');
    await qc.invalidateQueries({ queryKey: qk.providers });
    await qc.invalidateQueries({ queryKey: qk.vision });
    return p.id;
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await save();
          onDone();
        });
      }}
    >
      {!provider && (
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <Button
              key={p.name}
              type="button"
              size="sm"
              onClick={() => {
                setName(p.name);
                setBaseUrl(p.base_url);
                setModel(p.default_model);
              }}
            >
              {p.name}
            </Button>
          ))}
        </div>
      )}
      <Field label={tr('名称')}>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="Base URL" hint={tr('OpenAI 兼容接口地址，例如 https://api.deepseek.com')}>
        <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required />
      </Field>
      <Field
        label="API Key"
        hint={
          provider?.has_key ? tr('已保存（{0}），留空则不修改', provider.api_key_masked) : undefined
        }
      >
        <Input
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="sk-…"
        />
      </Field>
      <Field
        label={tr('默认模型')}
        hint={tr('DeepSeek：deepseek-flash（支持图片输入）或 deepseek-v4-pro')}
      >
        <div className="flex gap-2">
          <Input list="model-list" value={model} onChange={(e) => setModel(e.target.value)} />
          <datalist id="model-list">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const id = await save();
                setModels(await get<string[]>(`/providers/${id}/models`));
              })
            }
          >
            {tr('获取模型列表')}
          </Button>
        </div>
        {models.length > 0 && (
          <span className="text-xs text-emerald-600">
            {tr('获取到')} {models.length} {tr('个模型，可在输入框中选择')}
          </span>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr('温度 temperature（可选）')}>
          <Input
            type="number"
            step="0.1"
            min="0"
            max="2"
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
          />
        </Field>
        <Field label={tr('单次最大输出 max_tokens（可选）')} hint={tr('默认 8192')}>
          <Input
            type="number"
            min="1"
            value={maxTokens}
            onChange={(e) => setMaxTokens(e.target.value)}
          />
        </Field>
      </div>

      <div className="flex items-center gap-3 rounded-lg bg-stone-100 p-3 text-sm dark:bg-stone-800">
        <Button
          type="button"
          disabled={busy || !model}
          onClick={() =>
            run(async () => {
              const id = await save();
              setTestResult(tr('测试中…'));
              const r = await post<{
                ok: boolean;
                error?: string;
                latency_ms?: number;
                vision?: boolean;
                vision_error?: string;
              }>(`/providers/${id}/test`, { model, vision: checkVision });
              setTestResult(
                r.ok
                  ? tr(
                      '✓ 连接成功（{0} ms）{1}',
                      r.latency_ms,
                      r.vision === undefined
                        ? ''
                        : r.vision
                          ? tr(' · 支持图片输入')
                          : tr(' · 不支持图片输入'),
                    )
                  : `✕ ${r.error}`,
              );
              await qc.invalidateQueries({ queryKey: qk.providers });
              await qc.invalidateQueries({ queryKey: qk.vision });
            })
          }
        >
          {tr('测试连接')}
        </Button>
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={checkVision}
            onChange={(e) => setCheckVision(e.target.checked)}
          />
          {tr('同时检测图片输入')}
        </label>
        {testResult && (
          <span
            className={cx(
              'text-xs',
              testResult.startsWith('✕') ? 'text-red-600' : 'text-emerald-700',
            )}
          >
            {testResult}
          </span>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        {provider && (
          <Button
            type="button"
            variant="danger"
            onClick={() =>
              run(async () => {
                if (!confirm(tr('删除「{0}」？', provider.name))) return;
                await del(`/providers/${provider.id}`);
                await qc.invalidateQueries({ queryKey: qk.providers });
                await qc.invalidateQueries({ queryKey: qk.vision });
                await qc.invalidateQueries({ queryKey: qk.routes });
                onDone();
              })
            }
          >
            {tr('删除')}
          </Button>
        )}
        <span className="flex-1" />
        <Button type="button" onClick={onDone}>
          {tr('返回')}
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {tr('保存')}
        </Button>
      </div>
    </form>
  );
}

// ---------------- 任务路由 ----------------

const TASKS: { kind: TaskKind; label: string; desc: string }[] = [
  { kind: 'chat', label: tr('对话 / 构思'), desc: tr('也是其他任务未单独设置时的默认') },
  { kind: 'outline', label: tr('大纲'), desc: '' },
  { kind: 'beats', label: tr('节拍'), desc: '' },
  { kind: 'write', label: tr('正文写作'), desc: tr('建议用最强的模型') },
  { kind: 'revise', label: tr('改写与修订'), desc: tr('选中文字让 AI 改、按批注修订') },
  { kind: 'summarize', label: tr('章节摘要'), desc: tr('定稿时生成，建议用便宜的模型') },
  {
    kind: 'extract',
    label: tr('整理与提取'),
    desc: tr('定稿后提取故事图事件、跟踪人物，导入草稿时整理人物设定'),
  },
  { kind: 'consistency', label: tr('一致性检查'), desc: tr('一致性检查、修改影响分析') },
  {
    kind: 'vision_describe',
    label: tr('人物画像描述'),
    desc: tr('需要支持图片的模型，如 deepseek-flash'),
  },
];

function RoutesSection() {
  const { data: providers = [] } = useProviders();
  const { data: routes = [] } = useRoutes();
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: ({
      kind,
      provider_id,
      model,
    }: {
      kind: TaskKind;
      provider_id: string;
      model: string;
    }) =>
      provider_id
        ? put<TaskRouteDTO[]>(`/task-routes/${kind}`, { provider_id, model })
        : del<TaskRouteDTO[]>(`/task-routes/${kind}`),
    onSuccess: (d) => {
      qc.setQueryData(qk.routes, d);
      void qc.invalidateQueries({ queryKey: qk.vision });
    },
  });

  if (!providers.length)
    return <p className="text-sm text-stone-500">{tr('请先添加模型服务。')}</p>;

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-500">
        {tr(
          '为不同任务指定不同的模型。不设置时使用"对话"的模型；"对话"也没设置时使用第一个服务的默认模型。',
        )}
      </p>
      <table className="w-full text-sm">
        <tbody>
          {TASKS.map((t) => {
            const r = routes.find((x) => x.task_kind === t.kind);
            return (
              <RouteRow
                key={`${t.kind}:${r?.provider_id ?? ''}:${r?.model ?? ''}`}
                task={t}
                route={r}
                providers={providers}
                onChange={(provider_id, model) => set.mutate({ kind: t.kind, provider_id, model })}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RouteRow({
  task,
  route,
  providers,
  onChange,
}: {
  task: (typeof TASKS)[number];
  route: TaskRouteDTO | undefined;
  providers: ProviderDTO[];
  onChange: (providerId: string, model: string) => void;
}) {
  const [model, setModel] = useState(route?.model ?? '');
  return (
    <tr className="border-b border-stone-200 dark:border-stone-800">
      <td className="py-2 pr-3">
        <div className="font-medium">{task.label}</div>
        {task.desc && <div className="text-xs text-stone-500">{task.desc}</div>}
      </td>
      <td className="w-44 py-2 pr-2">
        <Select
          value={route?.provider_id ?? ''}
          onChange={(e) => {
            const p = providers.find((x) => x.id === e.target.value);
            onChange(e.target.value, model || p?.default_model || '');
          }}
        >
          <option value="">{task.kind === 'chat' ? tr('默认') : tr('跟随对话')}</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </td>
      <td className="w-56 py-2">
        <Input
          value={model}
          disabled={!route}
          placeholder={tr('模型名')}
          onChange={(e) => setModel(e.target.value)}
          onBlur={() =>
            route && model && model !== route.model && onChange(route.provider_id, model)
          }
        />
      </td>
    </tr>
  );
}

// ---------------- 提示词 ----------------

interface PromptItem {
  key: string;
  content: string;
  default: string;
  is_custom: boolean;
}

const PROMPT_LABELS: Record<string, string> = {
  'system.base': tr('基础系统提示（所有任务共用）'),
  'mode.brainstorm': tr('构思'),
  'mode.outline': tr('大纲'),
  'mode.beats': tr('节拍'),
  'mode.write': tr('写作（规划写作）'),
  'mode.write_quick': tr('写作（快速）'),
  'mode.write_freeform': tr('写作（自由续写）'),
  'mode.summarize': tr('章节摘要'),
  'portrait.describe': tr('人物画像 · 按照片描述'),
  'portrait.polish': tr('人物画像 · 润色'),
  'portrait.split': tr('人物画像 · 拆分到分段'),
  'portrait.template': tr('人物画像 · 建议分段'),
  'map.extract': tr('故事图 · 从章节提取事件'),
  'map.revise': tr('故事图 · 按批注修订'),
  'characters.track': tr('人物 · 定稿后跟踪经历和状态'),
  'characters.classify': tr('人物 · 分类建议'),
  'import.extract': tr('导入草稿 · 整理人物和设定'),
  'impact.analyze': tr('修改影响 · 找出改了什么、哪些章可能受影响'),
  'impact.locate': tr('修改影响 · 在受影响的章节里定位冲突'),
  'check.consistency': tr('一致性检查'),
};

function PromptsSection() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: qk.prompts,
    queryFn: () => get<PromptItem[]>('/prompts'),
  });
  const [selected, setSelected] = useState('system.base');
  const item = data.find((p) => p.key === selected);

  return (
    <div className="flex h-full gap-4">
      <ul className="w-44 shrink-0 space-y-1 text-sm">
        {data.map((p) => (
          <li key={p.key}>
            <button
              className={cx(
                'w-full rounded px-2 py-1 text-left',
                selected === p.key
                  ? 'bg-stone-200 dark:bg-stone-800'
                  : 'hover:bg-stone-100 dark:hover:bg-stone-800',
              )}
              onClick={() => setSelected(p.key)}
            >
              {PROMPT_LABELS[p.key] ?? p.key}
              {p.is_custom && <span className="ml-1 text-xs text-amber-600">{tr('已修改')}</span>}
            </button>
          </li>
        ))}
      </ul>
      {item && (
        <PromptEditor
          key={`${item.key}:${item.content}`}
          item={item}
          onSaved={(d) => qc.setQueryData(qk.prompts, d)}
        />
      )}
    </div>
  );
}

function PromptEditor({ item, onSaved }: { item: PromptItem; onSaved: (d: PromptItem[]) => void }) {
  const [draft, setDraft] = useState(item.content);
  const save = useMutation({
    mutationFn: () => put<PromptItem[]>(`/prompts/${item.key}`, { content: draft }),
    onSuccess: onSaved,
  });
  const reset = useMutation({
    mutationFn: () => del<PromptItem[]>(`/prompts/${item.key}`),
    onSuccess: onSaved,
  });
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <p className="text-xs text-stone-500">
        {tr('可用变量：')}
        {'{{title}}'} {tr('书名、')}
        {'{{chapter_no}}'} {tr('章节序号、')}
        {'{{chapter_title}}'} {tr('章节标题。所有提示词完全由你决定。')}
      </p>
      <Textarea
        rows={16}
        className="font-mono text-xs"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={draft === item.content || save.isPending}
          onClick={() => save.mutate()}
        >
          {tr('保存')}
        </Button>
        <Button disabled={!item.is_custom || reset.isPending} onClick={() => reset.mutate()}>
          {tr('恢复默认')}
        </Button>
      </div>
    </div>
  );
}

// ---------------- 当前项目 ----------------

function ProjectSection({ projectId }: { projectId: string }) {
  const { data: project } = useProject(projectId);
  if (!project) return null;
  return <ProjectForm key={project.updated_at} project={project} />;
}

function ProjectForm({ project }: { project: ProjectDTO }) {
  const projectId = project.id;
  const qc = useQueryClient();
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description);
  const [pace, setPace] = useState<WritingPace>(project.default_pace);
  const [systemPrompt, setSystemPrompt] = useState(project.custom_system_prompt);

  const save = useMutation({
    mutationFn: () =>
      put<ProjectDTO>(`/projects/${projectId}`, {
        title,
        description,
        default_pace: pace,
        custom_system_prompt: systemPrompt,
      }),
    onSuccess: (p) => {
      qc.setQueryData(qk.project(projectId), p);
      void qc.invalidateQueries({ queryKey: qk.projects });
    },
  });

  return (
    <div className="space-y-4">
      <Field label={tr('书名')}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={tr('简介')}>
        <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label={tr('默认写作节奏')}>
        <Select value={pace} onChange={(e) => setPace(e.target.value as WritingPace)}>
          {PACES.map((p) => (
            <option key={p.value} value={p.value} disabled={!p.available}>
              {p.label} —— {p.desc}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={tr('项目系统提示（可选）')}
        hint={tr('会追加在基础系统提示之后，例如题材、受众、尺度、文风等要求。')}
      >
        <Textarea rows={6} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} />
      </Field>
      <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isSuccess ? tr('已保存') : tr('保存')}
      </Button>
    </div>
  );
}
