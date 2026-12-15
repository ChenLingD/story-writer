import { useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ProjectDTO, ProviderDTO, TaskKind, TaskRouteDTO, WritingPace } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { Button, Dialog, Field, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { ModelPicker } from '../../components/ModelPicker.tsx';
import { PACES } from '../../labels.ts';
import { qk, useModels, useProject, useProviders, useRoutes } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { PromptsSection } from './PromptsSection.tsx';
import { tr, trMsg } from '../../i18n';
type Section = 'providers' | 'routes' | 'prompts' | 'project';

export function SettingsDialog() {
  const open = useUI((s) => s.settingsOpen);
  const setOpen = useUI((s) => s.setSettingsOpen);
  const projectId = useUI((s) => s.projectId);
  const wanted = useUI((s) => s.settingsSection) as Section | null;
  const [picked, setSection] = useState<Section | null>(null);
  // 从别处指定打开某一页时先显示那一页；之后用户点了哪页就显示哪页
  const [lastOpen, setLastOpen] = useState(open);
  if (lastOpen !== open) {
    setLastOpen(open);
    if (open && wanted) setSection(wanted);
  }
  const section = picked ?? 'providers';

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
  const { data: models = [], isFetching: loadingModels } = useModels(savedId);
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
      <div className="space-y-1">
        <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
          {tr('默认模型')}
        </span>
        <div className="flex gap-2">
          <ModelPicker
            label={tr('默认模型')}
            models={models}
            caps={provider?.model_capabilities}
            value={model}
            onChange={setModel}
            live
          />
          <Button
            type="button"
            className="shrink-0"
            disabled={busy || loadingModels}
            onClick={() =>
              run(async () => {
                const id = await save();
                const list = await get<string[]>(`/providers/${id}/models`);
                qc.setQueryData(qk.models(id), list);
                // 还没填模型时直接选上第一个
                if (!model && list[0]) setModel(list[0]);
              })
            }
          >
            {loadingModels ? tr('获取中…') : models.length ? tr('刷新列表') : tr('获取模型列表')}
          </Button>
        </div>
        <span className="block text-xs text-stone-500">
          {models.length
            ? tr('共 {0} 个可用模型，点开下拉框选一个。', models.length)
            : tr('填好 API Key 后点"获取模型列表"，就能从下拉框里选。')}
        </span>
      </div>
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
        <Field
          label={tr('单次最大输出 max_tokens（可选）')}
          hint={tr(
            '默认 32768。DeepSeek 这类会先思考的模型，思考也算在里面，设得太小会写不出结果。',
          )}
        >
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
                  : `✕ ${trMsg(r.error ?? '')}`,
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
  const { data: models = [] } = useModels(route?.provider_id ?? null);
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
            onChange(e.target.value, p?.default_model || '');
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
        <ModelPicker
          label={tr('{0}用的模型', task.label)}
          models={models}
          caps={providers.find((p) => p.id === route?.provider_id)?.model_capabilities}
          value={route?.model ?? ''}
          disabled={!route}
          onChange={(m) => route && m && onChange(route.provider_id, m)}
        />
      </td>
    </tr>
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
  const [title, setTitle] = useDraft(`${projectId}.project.title`, project.title);
  const [description, setDescription] = useDraft(
    `${projectId}.project.description`,
    project.description,
  );
  const [pace, setPace] = useState<WritingPace>(project.default_pace);
  const [systemPrompt, setSystemPrompt] = useDraft(
    `${projectId}.project.prompt`,
    project.custom_system_prompt,
  );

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
