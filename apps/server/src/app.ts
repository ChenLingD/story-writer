import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ZodError } from 'zod';
import type { HealthResponse, TaskKind, TurnEvent } from '@sw/shared';
import { taskKindSchema } from '@sw/shared';
import type { Db } from './db/index.ts';
import { HttpError } from './db/util.ts';
import { config } from './config.ts';
import { createRepos } from './repo/index.ts';
import { runTurn } from './harness/turn.ts';
import { DEFAULT_PROMPTS, type PromptKey } from './harness/prompts.ts';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function errorMessage(e: unknown): string {
  if (e instanceof ZodError) return e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('；');
  return e instanceof Error ? e.message : String(e);
}

export function createApp(db: Db) {
  const app = new Hono();
  const repos = createRepos(db);
  const { projects, conversations, providers, prompts } = repos;

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    if (err instanceof ZodError) return c.json({ error: errorMessage(err) }, 400);
    console.error(err);
    return c.json({ error: errorMessage(err) }, 500);
  });

  app.get('/api/health', (c) =>
    c.json<HealthResponse>({
      ok: true,
      name: 'story-writer',
      version: config.version,
      db: { path: db.path, schemaVersion: db.schemaVersion },
    }),
  );

  // ---------- 模型服务 ----------
  app.get('/api/providers', (c) => c.json(providers.list()));
  app.post('/api/providers', async (c) => c.json(providers.create(await c.req.json()), 201));
  app.put('/api/providers/:id', async (c) => c.json(providers.update(c.req.param('id'), await c.req.json())));
  app.delete('/api/providers/:id', (c) => {
    providers.delete(c.req.param('id'));
    return c.body(null, 204);
  });
  app.get('/api/providers/:id/models', async (c) => {
    try {
      return c.json(await providers.client(c.req.param('id')).listModels());
    } catch (e) {
      throw new HttpError(502, `获取模型列表失败：${errorMessage(e)}`);
    }
  });
  /** 连接测试：发一条极短请求；可选检测是否支持图片输入 */
  app.post('/api/providers/:id/test', async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as { model?: string; vision?: boolean };
    const p = providers.get(id);
    const model = body.model || p.default_model;
    if (!model) throw new HttpError(422, '请先选择模型');
    const client = providers.client(id);
    const started = Date.now();
    let reply = '';
    try {
      const gen = client.stream([{ role: 'user', content: '请只回复"好"。' }], { model, max_tokens: 8 });
      for (;;) {
        const r = await gen.next();
        if (r.done) break;
        reply += r.value;
      }
    } catch (e) {
      return c.json({ ok: false, error: errorMessage(e) });
    }
    const result: { ok: true; latency_ms: number; reply: string; vision?: boolean; vision_error?: string } = {
      ok: true,
      latency_ms: Date.now() - started,
      reply,
    };
    if (body.vision) {
      try {
        const gen = client.stream(
          [
            {
              role: 'user',
              content: [
                { type: 'text', text: '这张图片是什么颜色？只回答颜色。' },
                { type: 'image_url', image_url: { url: TINY_PNG } },
              ],
            },
          ],
          { model, max_tokens: 8 },
        );
        for (;;) if ((await gen.next()).done) break;
        result.vision = true;
      } catch (e) {
        result.vision = false;
        result.vision_error = errorMessage(e);
      }
      providers.setCapability(id, model, { vision: result.vision });
    }
    return c.json(result);
  });

  app.get('/api/task-routes', (c) => c.json(providers.routes()));
  app.put('/api/task-routes/:task', async (c) => {
    const task = taskKindSchema.parse(c.req.param('task')) as TaskKind;
    providers.setRoute(task, await c.req.json());
    return c.json(providers.routes());
  });
  app.delete('/api/task-routes/:task', (c) => {
    providers.clearRoute(taskKindSchema.parse(c.req.param('task')) as TaskKind);
    return c.json(providers.routes());
  });

  // ---------- 提示词模板 ----------
  app.get('/api/prompts', (c) => c.json(prompts.list()));
  app.put('/api/prompts/:key', async (c) => {
    const key = c.req.param('key') as PromptKey;
    if (!(key in DEFAULT_PROMPTS)) throw new HttpError(404, '模板不存在');
    const { content } = (await c.req.json()) as { content: string };
    prompts.set(key, String(content));
    return c.json(prompts.list());
  });
  app.delete('/api/prompts/:key', (c) => {
    prompts.reset(c.req.param('key') as PromptKey);
    return c.json(prompts.list());
  });

  // ---------- 项目 ----------
  app.get('/api/projects', (c) => c.json(projects.list()));
  app.post('/api/projects', async (c) => c.json(projects.create(await c.req.json()), 201));
  app.get('/api/projects/:id', (c) => c.json(projects.get(c.req.param('id'))));
  app.put('/api/projects/:id', async (c) => c.json(projects.update(c.req.param('id'), await c.req.json())));
  app.delete('/api/projects/:id', (c) => {
    projects.delete(c.req.param('id'));
    return c.body(null, 204);
  });

  // ---------- 章节 ----------
  app.get('/api/projects/:id/chapters', (c) => c.json(projects.chapters(c.req.param('id'))));
  app.post('/api/projects/:id/chapters', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { title?: string; after_id?: string };
    return c.json(projects.createChapter(c.req.param('id'), body), 201);
  });
  app.post('/api/projects/:id/chapters/from-outline', (c) => c.json(projects.chaptersFromOutline(c.req.param('id'))));
  app.put('/api/projects/:id/chapters/:cid', async (c) =>
    c.json(projects.updateChapter(c.req.param('id'), c.req.param('cid'), await c.req.json())),
  );
  app.delete('/api/projects/:id/chapters/:cid', (c) => {
    projects.deleteChapter(c.req.param('id'), c.req.param('cid'));
    return c.body(null, 204);
  });

  app.get('/api/projects/:id/chapters/:cid/content', (c) => {
    const v = projects.headVersion(c.req.param('id'), c.req.param('cid'));
    return c.json(v ?? { id: null, content: '' });
  });
  app.put('/api/projects/:id/chapters/:cid/content', async (c) => {
    const { content } = (await c.req.json()) as { content: string };
    return c.json(projects.saveContent(c.req.param('id'), c.req.param('cid'), String(content ?? ''), 'manual'));
  });
  app.get('/api/projects/:id/chapters/:cid/versions', (c) => {
    projects.chapter(c.req.param('id'), c.req.param('cid'));
    return c.json(projects.versions(c.req.param('cid')));
  });
  app.get('/api/projects/:id/chapters/:cid/versions/:vid', (c) => c.json(projects.version(c.req.param('vid'))));
  app.post('/api/projects/:id/chapters/:cid/versions/:vid/restore', (c) =>
    c.json(projects.restoreVersion(c.req.param('id'), c.req.param('cid'), c.req.param('vid'))),
  );

  // ---------- 大纲 / 节拍 ----------
  app.get('/api/projects/:id/outline', (c) => c.json(projects.outline(c.req.param('id'))));
  app.put('/api/projects/:id/outline', async (c) => c.json(projects.saveOutline(c.req.param('id'), await c.req.json())));
  app.get('/api/projects/:id/chapters/:cid/beats', (c) => c.json(projects.beats(c.req.param('id'), c.req.param('cid'))));
  app.put('/api/projects/:id/chapters/:cid/beats', async (c) =>
    c.json(projects.saveBeats(c.req.param('id'), c.req.param('cid'), await c.req.json())),
  );

  // ---------- 对话 ----------
  app.get('/api/projects/:id/conversation', (c) => {
    const id = c.req.param('id');
    const branch = projects.branch(id);
    return c.json(conversations.get(conversations.forProject(id, branch.id)));
  });
  app.post('/api/conversations/:cid/switch', async (c) => {
    const { message_id } = (await c.req.json()) as { message_id: string };
    return c.json(conversations.switchTo(c.req.param('cid'), message_id));
  });
  app.get('/api/messages/:mid/context', (c) => {
    const sid = conversations.snapshotIdOf(c.req.param('mid'));
    if (!sid) throw new HttpError(404, '没有上下文快照');
    return c.json(conversations.snapshot(sid));
  });

  /** 一次回合：SSE 流式返回 TurnEvent */
  app.post('/api/projects/:id/turns', async (c) => {
    const projectId = c.req.param('id');
    const body = await c.req.json();
    return streamSSE(c, async (stream) => {
      const ac = new AbortController();
      stream.onAbort(() => ac.abort());
      const emit = (e: TurnEvent) => stream.writeSSE({ data: JSON.stringify(e) });
      try {
        await runTurn(repos, projectId, body, emit, ac.signal);
      } catch (e) {
        await emit({ type: 'error', error: errorMessage(e) });
      }
    });
  });

  return app;
}
