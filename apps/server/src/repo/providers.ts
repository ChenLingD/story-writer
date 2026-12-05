import type { DatabaseSync } from 'node:sqlite';
import type { ProviderDTO, TaskKind, TaskRouteDTO } from '@sw/shared';
import { providerInputSchema, taskRouteInputSchema } from '@sw/shared';
import { HttpError, newId, notFound, now, parseJson } from '../db/util.ts';
import type { LLMProvider } from '../llm/types.ts';
import { OpenAICompatibleProvider } from '../llm/openai-compatible.ts';
import { MockProvider } from '../llm/mock.ts';

interface ProviderRow {
  id: string;
  name: string;
  kind: string;
  base_url: string;
  api_key: string;
  default_model: string;
  params: string;
  model_capabilities: string;
}

export function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 3)}****${key.slice(-4)}`;
}

function toDTO(r: ProviderRow): ProviderDTO {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    base_url: r.base_url,
    api_key_masked: maskKey(r.api_key),
    has_key: r.api_key.length > 0,
    default_model: r.default_model,
    params: parseJson(r.params, {}),
    model_capabilities: parseJson(r.model_capabilities, {}),
  };
}

export class ProviderRepo {
  constructor(private db: DatabaseSync) {}

  private row(id: string): ProviderRow {
    const r = this.db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(id) as
      ProviderRow | undefined;
    return r ?? notFound('模型服务');
  }

  list(): ProviderDTO[] {
    return (
      this.db
        .prepare('SELECT * FROM provider_profiles ORDER BY created_at')
        .all() as unknown as ProviderRow[]
    ).map(toDTO);
  }

  get(id: string): ProviderDTO {
    return toDTO(this.row(id));
  }

  create(input: unknown): ProviderDTO {
    const p = providerInputSchema.parse(input);
    const id = newId();
    const t = now();
    this.db
      .prepare(
        `INSERT INTO provider_profiles (id, name, base_url, api_key, default_model, params, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        p.name,
        p.base_url.replace(/\/+$/, ''),
        p.api_key ?? '',
        p.default_model,
        JSON.stringify(p.params),
        t,
        t,
      );
    return this.get(id);
  }

  update(id: string, input: unknown): ProviderDTO {
    const cur = this.row(id);
    const p = providerInputSchema.parse(input);
    this.db
      .prepare(
        `UPDATE provider_profiles SET name=?, base_url=?, api_key=?, default_model=?, params=?, updated_at=? WHERE id=?`,
      )
      .run(
        p.name,
        p.base_url.replace(/\/+$/, ''),
        p.api_key ? p.api_key : cur.api_key,
        p.default_model,
        JSON.stringify(p.params),
        now(),
        id,
      );
    return this.get(id);
  }

  delete(id: string) {
    this.db.prepare('DELETE FROM provider_profiles WHERE id = ?').run(id);
  }

  setCapability(id: string, model: string, cap: { vision?: boolean; json_mode?: boolean }) {
    const caps = parseJson<Record<string, object>>(this.row(id).model_capabilities, {});
    caps[model] = { ...(caps[model] ?? {}), ...cap };
    this.db
      .prepare('UPDATE provider_profiles SET model_capabilities=? WHERE id=?')
      .run(JSON.stringify(caps), id);
  }

  /** 只在后端内部使用：构造真正的客户端 */
  client(id: string): LLMProvider {
    const r = this.row(id);
    if (r.base_url.startsWith('mock://')) return new MockProvider();
    return new OpenAICompatibleProvider(r.base_url, r.api_key);
  }

  // ---------- 任务路由 ----------
  routes(): TaskRouteDTO[] {
    return this.db
      .prepare('SELECT task_kind, provider_id, model FROM task_routes')
      .all() as unknown as TaskRouteDTO[];
  }

  setRoute(task: TaskKind, input: unknown) {
    const r = taskRouteInputSchema.parse(input);
    this.row(r.provider_id);
    this.db
      .prepare(
        `INSERT INTO task_routes (task_kind, provider_id, model) VALUES (?, ?, ?)
         ON CONFLICT(task_kind) DO UPDATE SET provider_id=excluded.provider_id, model=excluded.model`,
      )
      .run(task, r.provider_id, r.model);
  }

  clearRoute(task: TaskKind) {
    this.db.prepare('DELETE FROM task_routes WHERE task_kind = ?').run(task);
  }

  /** 解析某类任务应使用的模型：任务路由 → chat 路由 → 第一个 Provider 的默认模型 */
  resolve(task: TaskKind): {
    providerId: string;
    model: string;
    params: Record<string, number>;
    client: LLMProvider;
  } {
    const routes = this.routes();
    const route =
      routes.find((r) => r.task_kind === task) ?? routes.find((r) => r.task_kind === 'chat');
    let providerId: string;
    let model: string;
    if (route) {
      providerId = route.provider_id;
      model = route.model;
    } else {
      const first = this.list()[0];
      if (!first) throw new HttpError(422, '还没有配置模型服务，请先在设置中添加');
      providerId = first.id;
      model = first.default_model;
    }
    if (!model) throw new HttpError(422, '没有选择模型，请在设置中为该服务选择默认模型');
    const row = this.row(providerId);
    return {
      providerId,
      model,
      params: parseJson(row.params, {}),
      client: this.client(providerId),
    };
  }
}
