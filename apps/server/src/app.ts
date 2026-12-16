import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ZodError } from 'zod';
import type { FinalizeResultDTO, HealthResponse, TaskKind } from '@sw/shared';
import {
  agendaInputSchema,
  agendaUpdateSchema,
  splitSwBlocks,
  taskKindSchema,
  toStWorldbook,
} from '@sw/shared';
import type { AgendaDTO } from '@sw/shared';
import { applyAgendaBlocks } from './harness/agenda.ts';
import { registerPortraitRoutes } from './portrait-routes.ts';
import { registerStoryMapRoutes } from './storymap-routes.ts';
import { registerCharacterRoutes } from './characters-routes.ts';
import { registerEditingRoutes } from './editing-routes.ts';
import { registerIoRoutes } from './io-routes.ts';
import { polishTemplate } from './harness/template-polish.ts';
import { registerImpactRoutes } from './impact-routes.ts';
import { checkImpact } from './harness/impact.ts';
import { trackChapter } from './harness/characters.ts';
import { extractChapterEvents } from './harness/storymap.ts';
import { ensureSummary } from './harness/summarize.ts';
import { contentHash } from './repo/summaries.ts';
import type { Db } from './db/index.ts';
import { HttpError } from './db/util.ts';
import { config } from './config.ts';
import { createRepos } from './repo/index.ts';
import { runTurn } from './harness/turn.ts';
import { LiveTurns } from './live-turns.ts';
import { describeLLMError } from './llm/errors.ts';
import { DEFAULT_PROMPTS, type PromptKey } from './harness/prompts.ts';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function errorMessage(e: unknown): string {
  if (e instanceof ZodError)
    return e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('；');
  return describeLLMError(e);
}

export function createApp(db: Db) {
  const app = new Hono();
  const live = new LiveTurns();
  const repos = createRepos(db);
  const { projects, conversations, providers, prompts, bible, summaries, proposals, agenda } =
    repos;

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    if (err instanceof ZodError) return c.json({ error: errorMessage(err) }, 400);
    console.error(err);
    return c.json({ error: errorMessage(err) }, 500);
  });

  // 8787 只提供 API；有人直接在浏览器打开时给出前端地址，而不是一个空白 404。
  app.get('/', (c) =>
    c.html(
      '<!doctype html><meta charset="utf-8"><title>Story Writer API</title>' +
        '<p>这是 Story Writer 的后端接口（只提供 /api）。</p>' +
        '<p>请打开前端界面：<a href="http://127.0.0.1:5173/">http://127.0.0.1:5173/</a></p>',
    ),
  );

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
  app.put('/api/providers/:id', async (c) =>
    c.json(providers.update(c.req.param('id'), await c.req.json())),
  );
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
      const gen = client.stream([{ role: 'user', content: '请只回复"好"。' }], {
        model,
        max_tokens: 8,
      });
      for (;;) {
        const r = await gen.next();
        if (r.done) break;
        reply += r.value;
      }
    } catch (e) {
      return c.json({ ok: false, error: errorMessage(e) });
    }
    const result: {
      ok: true;
      latency_ms: number;
      reply: string;
      vision?: boolean;
      vision_error?: string;
    } = {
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

  // ---------- 我的模板 ----------
  app.get('/api/templates', (c) => c.json(repos.templates.list()));
  app.post('/api/templates', async (c) => c.json(repos.templates.create(await c.req.json()), 201));
  /** AI 润色：只返回结果，不保存 */
  app.post('/api/templates/polish', async (c) =>
    c.json(await polishTemplate(repos, await c.req.json(), c.req.raw.signal)),
  );
  app.put('/api/templates/:id', async (c) =>
    c.json(repos.templates.update(c.req.param('id'), await c.req.json())),
  );
  app.delete('/api/templates/:id', (c) => {
    repos.templates.delete(c.req.param('id'));
    return c.body(null, 204);
  });

  // ---------- 项目 ----------
  app.get('/api/projects', (c) => c.json(projects.list()));
  app.post('/api/projects', async (c) => c.json(projects.create(await c.req.json()), 201));
  app.get('/api/projects/:id', (c) => c.json(projects.get(c.req.param('id'))));
  app.put('/api/projects/:id', async (c) =>
    c.json(projects.update(c.req.param('id'), await c.req.json())),
  );
  app.delete('/api/projects/:id', (c) => {
    live.stop(c.req.param('id'));
    projects.delete(c.req.param('id'));
    return c.body(null, 204);
  });

  // ---------- 章节 ----------
  app.get('/api/projects/:id/chapters', (c) => {
    const id = c.req.param('id');
    const branchId = projects.branch(id).id;
    return c.json(
      projects.chapters(id).map((ch) => {
        const row = summaries.row(ch.id, branchId);
        if (!row) return { ...ch, summary_state: 'none' as const };
        const content = projects.headVersion(id, ch.id)?.content ?? '';
        return {
          ...ch,
          summary_state:
            row.content_hash === contentHash(content) ? ('fresh' as const) : ('stale' as const),
        };
      }),
    );
  });
  app.post('/api/projects/:id/chapters', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { title?: string; after_id?: string };
    return c.json(projects.createChapter(c.req.param('id'), body), 201);
  });
  app.post('/api/projects/:id/chapters/from-outline', (c) =>
    c.json(projects.chaptersFromOutline(c.req.param('id'))),
  );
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
    const { content, source, note } = (await c.req.json()) as {
      content: string;
      source?: string;
      note?: string;
    };
    // 编辑器里接受的 AI 改写（选区改写、按批注修订）单独存成"修订"版本
    const revise = source === 'revise';
    // 从对话里放进来的一整章：单独成为一个版本，不和手动编辑合并，随时能撤销
    if (source === 'chat')
      return c.json(
        projects.saveContent(
          c.req.param('id'),
          c.req.param('cid'),
          String(content ?? ''),
          'ai',
          '来自对话',
        ),
      );
    return c.json(
      projects.saveContent(
        c.req.param('id'),
        c.req.param('cid'),
        String(content ?? ''),
        revise ? 'revise' : 'manual',
        revise ? String(note ?? '').slice(0, 120) : '',
      ),
    );
  });
  app.get('/api/projects/:id/chapters/:cid/versions', (c) => {
    projects.chapter(c.req.param('id'), c.req.param('cid'));
    const owners = projects.versionBranches(c.req.param('id'));
    return c.json(
      projects
        .versions(c.req.param('cid'))
        .map((v) => ({ ...v, branches: owners.get(v.id) ?? [] })),
    );
  });
  app.get('/api/projects/:id/chapters/:cid/versions/:vid', (c) =>
    c.json(projects.version(c.req.param('vid'))),
  );
  app.post('/api/projects/:id/chapters/:cid/versions/:vid/restore', (c) =>
    c.json(projects.restoreVersion(c.req.param('id'), c.req.param('cid'), c.req.param('vid'))),
  );

  // ---------- 多稿：同一章的不同写法 ----------
  const drafts = '/api/projects/:id/chapters/:cid/drafts';
  app.get(drafts, (c) => c.json(projects.draftList(c.req.param('id'), c.req.param('cid'))));
  app.post(drafts, (c) => c.json(projects.copyDraft(c.req.param('id'), c.req.param('cid')), 201));
  app.put(`${drafts}/:did`, async (c) => {
    const { name } = (await c.req.json()) as { name?: string };
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    projects.renameDraft(pid, cid, c.req.param('did'), String(name ?? ''));
    return c.json(projects.draftList(pid, cid));
  });
  app.post(`${drafts}/:did/use`, (c) =>
    c.json(projects.useDraft(c.req.param('id'), c.req.param('cid'), c.req.param('did'))),
  );

  // ---------- 故事线（M3） ----------
  app.get('/api/projects/:id/branches', (c) => c.json(projects.branches(c.req.param('id'))));
  /** 从当前线分出新线并切换过去；对话复制当前路径 */
  app.post('/api/projects/:id/branches', async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as {
      name?: string;
      chapter_id?: string | null;
    };
    const fromBranch = projects.branch(id).id;
    const fromConv = conversations.forProject(id, fromBranch);
    const branchId = projects.forkBranch(id, body);
    conversations.copyActivePath(fromConv, id, branchId);
    repos.storymap.copyBranch(fromBranch, branchId);
    repos.characters.copyBranch(fromBranch, branchId);
    repos.comments.copyBranch(fromBranch, branchId);
    repos.impact.copyBranch(fromBranch, branchId);
    return c.json(projects.branches(id), 201);
  });
  app.post('/api/projects/:id/branches/:bid/switch', (c) => {
    projects.switchBranch(c.req.param('id'), c.req.param('bid'));
    return c.json(projects.branches(c.req.param('id')));
  });
  app.put('/api/projects/:id/branches/:bid', async (c) => {
    const { name } = (await c.req.json()) as { name: string };
    projects.renameBranch(c.req.param('id'), c.req.param('bid'), String(name ?? ''));
    return c.json(projects.branches(c.req.param('id')));
  });
  app.delete('/api/projects/:id/branches/:bid', (c) => {
    projects.deleteBranch(c.req.param('id'), c.req.param('bid'));
    return c.json(projects.branches(c.req.param('id')));
  });

  // ---------- 大纲 / 节拍 ----------
  app.get('/api/projects/:id/outline', (c) => c.json(projects.outline(c.req.param('id'))));
  app.put('/api/projects/:id/outline', async (c) =>
    c.json(projects.saveOutline(c.req.param('id'), await c.req.json())),
  );
  app.get('/api/projects/:id/chapters/:cid/beats', (c) =>
    c.json(projects.beats(c.req.param('id'), c.req.param('cid'))),
  );
  app.put('/api/projects/:id/chapters/:cid/beats', async (c) =>
    c.json(projects.saveBeats(c.req.param('id'), c.req.param('cid'), await c.req.json())),
  );

  // ---------- 设定集 / 风格卡（M2） ----------
  app.get('/api/projects/:id/bible', (c) => {
    projects.get(c.req.param('id'));
    return c.json(bible.list(c.req.param('id')));
  });
  app.post('/api/projects/:id/bible', async (c) => {
    projects.get(c.req.param('id'));
    return c.json(bible.create(c.req.param('id'), await c.req.json()), 201);
  });
  /** 批量导入（ST 世界书 / 角色卡在前端解析预览后提交） */
  app.post('/api/projects/:id/bible/import', async (c) => {
    const id = c.req.param('id');
    projects.get(id);
    const { entries, avatar } = (await c.req.json()) as {
      entries: unknown[];
      /** 角色卡 PNG 本身，作为人物头像 */
      avatar?: { data_base64: string; mime: string };
    };
    if (!Array.isArray(entries) || entries.length === 0)
      throw new HttpError(400, '没有要导入的条目');
    const created = bible.createMany(id, entries);
    // 角色卡：性格 / 场景拆到分段，描述保留为整段内容（可以再让 AI 拆分），卡面作为头像
    const card = created.find((e) => e.type === 'character' && e.source === 'st_card');
    if (card) {
      const meta = card.source_meta as Record<string, unknown>;
      const sub = (v: unknown) =>
        (typeof v === 'string' ? v : '').replace(/\{\{char\}\}|<BOT>/gi, card.name).trim();
      repos.portrait.importSections(id, card.id, {
        personality: sub(meta.personality),
        background: sub(meta.scenario),
      });
      if (sub(meta.personality) || sub(meta.scenario))
        bible.update(id, card.id, { content: sub(meta.description) });
      if (avatar?.data_base64)
        repos.portrait.addImage(id, card.id, {
          bytes: new Uint8Array(Buffer.from(avatar.data_base64, 'base64')),
          mime: avatar.mime,
          label: 'face',
        });
    }
    projects.touch(id);
    return c.json({ created: created.length });
  });
  app.get('/api/projects/:id/bible/export/worldbook', (c) => {
    const id = c.req.param('id');
    const p = projects.get(id);
    const ids = c.req.query('ids')?.split(',').filter(Boolean);
    const list = bible.list(id).filter((e) => !ids || ids.includes(e.id));
    const fileName = encodeURIComponent(`${p.title}-世界书.json`);
    c.header('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    return c.json(toStWorldbook(list));
  });
  app.put('/api/projects/:id/bible/:eid', async (c) =>
    c.json(bible.update(c.req.param('id'), c.req.param('eid'), await c.req.json())),
  );
  app.delete('/api/projects/:id/bible/:eid', (c) => {
    bible.delete(c.req.param('id'), c.req.param('eid'));
    return c.body(null, 204);
  });
  registerPortraitRoutes(app, repos);
  registerStoryMapRoutes(app, repos);
  registerCharacterRoutes(app, repos);
  const editing = registerEditingRoutes(app, repos);
  registerIoRoutes(app, db, repos);
  registerImpactRoutes(app, repos);

  app.get('/api/projects/:id/style', (c) => {
    projects.get(c.req.param('id'));
    return c.json(bible.style(c.req.param('id')));
  });
  app.put('/api/projects/:id/style', async (c) => {
    projects.get(c.req.param('id'));
    return c.json(bible.setStyle(c.req.param('id'), await c.req.json()));
  });

  // ---------- 章节摘要与定稿（FR-7） ----------
  const summaryOf = (projectId: string, chapterId: string) => {
    const content = projects.headVersion(projectId, chapterId)?.content ?? '';
    return summaries.get(chapterId, projects.branch(projectId).id, content);
  };

  /** 标记定稿 → 生成摘要（正文没变或摘要被手动改过时不调用模型） */
  const finalize = async (projectId: string, chapterId: string): Promise<FinalizeResultDTO> => {
    const ch = projects.chapter(projectId, chapterId);
    if (!ch.word_count) throw new HttpError(422, '这一章还没有正文');
    projects.setChapterStatus(projectId, chapterId, 'final');
    proposals.resolveFinalizeFor(projectId, chapterId, 'accepted');
    try {
      const r = await ensureSummary(repos, projectId, chapterId);
      // 故事图：提取本章事件作为建议（失败不影响定稿）
      let map: FinalizeResultDTO['map'];
      try {
        const m = await extractChapterEvents(repos, projectId, chapterId);
        map = { nodes: m.nodes, edges: m.edges };
      } catch (e) {
        map = { nodes: 0, edges: 0, error: errorMessage(e) };
      }
      // 人物跟踪：经历、状态、出场直接记录，关系和新人物作为建议（失败不影响定稿）
      let tracked: FinalizeResultDTO['characters'];
      try {
        tracked = await trackChapter(repos, projectId, chapterId);
      } catch (e) {
        tracked = {
          batch_id: null,
          characters: 0,
          events: 0,
          states: 0,
          proposals: 0,
          conflicts: [],
          error: errorMessage(e),
        };
      }
      // 修改影响：这一章改过、后面还有已写的章节时，顺带检查对后文的影响（FR-9a）
      let impact: FinalizeResultDTO['impact'];
      if (repos.impact.openChange(projectId, chapterId)) {
        try {
          const ir = await checkImpact(repos, projectId, chapterId);
          impact = { changes: ir.changes.length, conflicts: ir.conflicts.length };
        } catch (e) {
          impact = { changes: 0, conflicts: 0, error: errorMessage(e) };
        }
      }
      return {
        chapter: projects.chapter(projectId, chapterId),
        summary: r.summary,
        summary_status: r.status,
        characters: tracked,
        map,
        impact,
      };
    } catch (e) {
      return {
        chapter: projects.chapter(projectId, chapterId),
        summary: summaryOf(projectId, chapterId),
        summary_status: 'error',
        error: errorMessage(e),
      };
    }
  };

  app.post('/api/projects/:id/chapters/:cid/finalize', async (c) =>
    c.json(await finalize(c.req.param('id'), c.req.param('cid'))),
  );
  app.get('/api/projects/:id/chapters/:cid/summary', (c) => {
    projects.chapter(c.req.param('id'), c.req.param('cid'));
    return c.json(summaryOf(c.req.param('id'), c.req.param('cid')));
  });
  /** 手动修改摘要：锁定，自动流程不再覆盖 */
  app.put('/api/projects/:id/chapters/:cid/summary', async (c) => {
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    projects.chapter(pid, cid);
    const { summary } = (await c.req.json()) as { summary: string };
    const head = projects.headVersion(pid, cid);
    summaries.save({
      chapterId: cid,
      branchId: projects.branch(pid).id,
      versionId: head?.id ?? null,
      hash: contentHash(head?.content ?? ''),
      summary: String(summary ?? '').trim(),
      model: null,
      locked: true,
    });
    return c.json(summaryOf(pid, cid));
  });
  /** 手动要求重新生成（会覆盖手动摘要） */
  app.post('/api/projects/:id/chapters/:cid/summary/regenerate', async (c) => {
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    try {
      const r = await ensureSummary(repos, pid, cid, { force: true });
      return c.json(r.summary);
    } catch (e) {
      throw new HttpError(502, `摘要生成失败：${errorMessage(e)}`);
    }
  });

  // ---------- 提议 ----------
  app.post('/api/projects/:id/proposals/:pid/accept', async (c) => {
    const [projectId, pid] = [c.req.param('id'), c.req.param('pid')];
    const p = proposals.get(projectId, pid);
    if (p.kind === 'chapter_final') {
      if (p.status !== 'pending') throw new HttpError(409, '这条提议已经处理过了');
      const result = await finalize(projectId, p.target_id ?? '');
      return c.json({ proposal: proposals.get(projectId, pid), finalize: result });
    }
    if (p.kind === 'impact_check') {
      if (p.status !== 'pending') throw new HttpError(409, '这条提议已经处理过了');
      proposals.setStatus(pid, 'accepted');
      const cid = p.target_id ?? '';
      const impact = repos.impact.openChange(projectId, cid)
        ? await checkImpact(repos, projectId, cid)
        : { changes: [], conflicts: [] };
      return c.json({ proposal: proposals.get(projectId, pid), impact });
    }
    if (p.kind === 'chapter_edit') {
      if (p.status !== 'pending') throw new HttpError(409, '这条修改已经处理过了');
      const r = editing.applyChapterEdits(projectId, [p]);
      return c.json({ proposal: r.proposals[0], version: r.version });
    }
    const body = (await c.req.json().catch(() => ({}))) as { payload?: Record<string, unknown> };
    if (p.kind === 'agenda') {
      if (p.status !== 'pending') throw new HttpError(409, '这条提议已经处理过了');
      const resolution = String(body.payload?.resolution ?? p.payload.resolution ?? '');
      agenda.update(projectId, p.target_id ?? '', { status: 'decided', resolution }, p.message_id);
      proposals.setPayload(pid, { ...p.payload, resolution });
      proposals.setStatus(pid, 'accepted');
      return c.json({ proposal: proposals.get(projectId, pid) });
    }
    return c.json({ proposal: proposals.acceptBible(projectId, pid, body.payload) });
  });
  app.post('/api/projects/:id/proposals/:pid/reject', (c) => {
    const [projectId, pid] = [c.req.param('id'), c.req.param('pid')];
    const p = proposals.get(projectId, pid);
    if (p.status !== 'pending') throw new HttpError(409, '这条提议已经处理过了');
    proposals.setStatus(pid, 'rejected');
    return c.json({ proposal: proposals.get(projectId, pid) });
  });

  // ---------- 待办 ----------
  app.get('/api/projects/:id/agenda', (c) => {
    const id = c.req.param('id');
    projects.get(id);
    const items = agenda.list(id);
    return c.json<AgendaDTO>({
      items,
      readiness: agenda.readiness(id, items),
      pending_proposals: proposals.listPending(id),
    });
  });
  app.post('/api/projects/:id/agenda', async (c) => {
    const id = c.req.param('id');
    projects.get(id);
    return c.json(agenda.create(id, agendaInputSchema.parse(await c.req.json()), 'manual'));
  });
  app.put('/api/projects/:id/agenda/:aid', async (c) => {
    const patch = agendaUpdateSchema.parse(await c.req.json());
    return c.json(agenda.update(c.req.param('id'), c.req.param('aid'), patch));
  });
  app.delete('/api/projects/:id/agenda/:aid', (c) => {
    agenda.delete(c.req.param('id'), c.req.param('aid'));
    return c.json({ ok: true });
  });
  app.get('/api/projects/:id/agenda/:aid/events', (c) =>
    c.json(agenda.events(c.req.param('id'), c.req.param('aid'))),
  );

  // ---------- 对话 ----------
  app.get('/api/projects/:id/conversation', (c) => {
    const id = c.req.param('id');
    const branch = projects.branch(id);
    const conv = conversations.get(conversations.forProject(id, branch.id));
    return c.json({ ...conv, path: agenda.attach(proposals.attach(conv.path)) });
  });
  app.post('/api/conversations/:cid/switch', async (c) => {
    const { message_id } = (await c.req.json()) as { message_id: string };
    return c.json(conversations.switchTo(c.req.param('cid'), message_id));
  });
  /**
   * 重新解析：用当前解析器处理已保存的 AI 回复（不调用模型）。
   * 解析器改进后，旧消息里失败的结构化块可以直接恢复；提议只在该消息还没有提议时创建，避免重复。
   */
  app.post('/api/messages/:mid/reparse', (c) => {
    const mid = c.req.param('mid');
    const m = conversations.message(mid);
    if (m.role !== 'assistant' || m.mode === 'write')
      throw new HttpError(400, '只有 AI 的非正文回复可以重新解析');
    const parsed = splitSwBlocks(m.content);
    conversations.setParsed(mid, parsed);
    const [prev] = agenda.attach(proposals.attach([m]));
    if (!prev?.proposals?.length && !prev?.agenda_added?.length && !prev?.agenda_closed?.length) {
      const projectId = conversations.projectOfMessage(mid);
      for (const b of parsed.blocks)
        if (b.kind === 'proposals' && b.value !== undefined)
          proposals.createFromBlock(projectId, mid, b.value);
      applyAgendaBlocks(repos, projectId, mid, parsed.blocks);
    }
    const [result] = agenda.attach(proposals.attach([conversations.message(mid)]));
    return c.json(result);
  });
  app.get('/api/messages/:mid/context', (c) => {
    const sid = conversations.snapshotIdOf(c.req.param('mid'));
    if (!sid) throw new HttpError(404, '没有上下文快照');
    return c.json(conversations.snapshot(sid));
  });

  /**
   * 一次回合：SSE 流式返回 TurnEvent。
   * 关掉网页不会中断生成：写完照样存进项目，重新打开时从 /turns/live 接着看。
   */
  app.post('/api/projects/:id/turns', async (c) => {
    const projectId = c.req.param('id');
    const body = await c.req.json();
    const turn = live.start(
      projectId,
      body,
      (emit, signal) => runTurn(repos, projectId, body, emit, signal),
      errorMessage,
    );
    return streamSSE(c, (stream) => turn.watch(stream, false));
  });
  app.get('/api/projects/:id/turns/live', (c) => {
    const turn = live.latest(c.req.param('id'));
    if (!turn) return c.body(null, 204);
    return streamSSE(c, (stream) => turn.watch(stream, true));
  });
  app.post('/api/projects/:id/turns/stop', (c) =>
    c.json({ stopped: live.stop(c.req.param('id')) }),
  );

  return app;
}
