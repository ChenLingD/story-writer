import type { Hono } from 'hono';
import type { TrackResultDTO } from '@sw/shared';
import { HttpError } from './db/util.ts';
import { classifyCharacters, trackChapter } from './harness/characters.ts';
import type { Repos } from './repo/index.ts';

/** 人物管理（FR-19）接口；关系、事件、状态作用于当前故事线 */
export function registerCharacterRoutes(app: Hono, repos: Repos) {
  const { projects, characters } = repos;
  const base = '/api/projects/:id/characters';
  type C = { req: { param: (k: string) => string; json: () => Promise<unknown> } };
  const pid = (c: C) => {
    const id = c.req.param('id');
    projects.get(id);
    return id;
  };
  const body = async (c: C) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ok = (c: { body: (b: null, s: 204) => Response }) => c.body(null, 204);

  app.get(base, (c) => c.json(characters.overview(pid(c))));
  app.get(`${base}/:eid/detail`, (c) => c.json(characters.detail(pid(c), c.req.param('eid'))));
  app.put(`${base}/settings`, async (c) => c.json(characters.setSettings(pid(c), await body(c))));

  // ---------- 别名 ----------
  app.post(`${base}/:eid/aliases`, async (c) => {
    const b = await body(c);
    const id = pid(c);
    if (
      !characters.addAlias(id, c.req.param('eid'), String(b.alias ?? ''), String(b.kind ?? 'other'))
    )
      throw new HttpError(422, '别名为空，或者已经有了');
    return c.json(characters.detail(id, c.req.param('eid')).summary, 201);
  });
  app.delete(`${base}/aliases/:aid`, (c) => {
    characters.removeAlias(pid(c), c.req.param('aid'));
    return ok(c);
  });

  // ---------- 分类维度与标签 ----------
  app.post(`${base}/dimensions`, async (c) =>
    c.json(characters.createDimension(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/dimensions/:did`, async (c) =>
    c.json(characters.updateDimension(pid(c), c.req.param('did'), await c.req.json())),
  );
  app.delete(`${base}/dimensions/:did`, (c) => {
    characters.deleteDimension(pid(c), c.req.param('did'));
    return ok(c);
  });
  app.post(`${base}/dimensions/:did/accept`, (c) =>
    c.json(characters.acceptDimension(pid(c), c.req.param('did'))),
  );
  app.post(`${base}/tags`, async (c) => {
    const b = await body(c);
    const t = characters.setTag(
      pid(c),
      String(b.entry_id ?? ''),
      typeof b.dimension_id === 'string' && b.dimension_id ? b.dimension_id : null,
      String(b.value ?? ''),
    );
    if (!t) throw new HttpError(422, '请填写标签');
    return c.json(t, 201);
  });
  app.delete(`${base}/tags/:tid`, (c) => {
    characters.removeTag(pid(c), c.req.param('tid'));
    return ok(c);
  });
  app.post(`${base}/tags/:tid/accept`, (c) => {
    characters.acceptTag(pid(c), c.req.param('tid'));
    return ok(c);
  });
  /** 接受全部分类建议（维度、标签、状态字段） */
  app.post(`${base}/classify/accept-all`, (c) => {
    const id = pid(c);
    characters.acceptAllClassify(id);
    return c.json(characters.overview(id));
  });
  /** 不要全部分类建议 */
  app.post(`${base}/classify/reject-all`, (c) => {
    const id = pid(c);
    for (const t of characters.tags(id))
      if (t.status === 'proposed') characters.removeTag(id, t.id);
    for (const d of characters.dimensions(id))
      if (d.status === 'proposed') characters.deleteDimension(id, d.id);
    for (const f of characters.stateFields(id))
      if (f.status === 'proposed') characters.removeStateField(id, f.id);
    return c.json(characters.overview(id));
  });

  // ---------- 状态字段 ----------
  app.post(`${base}/state-fields`, async (c) => {
    const b = await body(c);
    return c.json(
      characters.addStateField(pid(c), {
        label: String(b.label ?? ''),
        hint: String(b.hint ?? ''),
      }),
      201,
    );
  });
  app.put(`${base}/state-fields/:fid`, async (c) => {
    characters.updateStateField(pid(c), c.req.param('fid'), (await body(c)) as never);
    return ok(c);
  });
  app.delete(`${base}/state-fields/:fid`, (c) => {
    characters.removeStateField(pid(c), c.req.param('fid'));
    return ok(c);
  });

  // ---------- 关系 ----------
  app.post(`${base}/relations`, async (c) =>
    c.json(characters.createRelation(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/relations/:rid`, async (c) =>
    c.json(characters.updateRelation(pid(c), c.req.param('rid'), await c.req.json())),
  );
  app.delete(`${base}/relations/:rid`, (c) => {
    characters.deleteRelation(pid(c), c.req.param('rid'));
    return ok(c);
  });
  app.post(`${base}/relations/:rid/accept`, (c) => {
    characters.acceptRelation(pid(c), c.req.param('rid'));
    return ok(c);
  });
  app.post(`${base}/relations/:rid/reject`, (c) => {
    characters.rejectRelation(pid(c), c.req.param('rid'));
    return ok(c);
  });

  // ---------- 事件日志 ----------
  app.post(`${base}/events`, async (c) =>
    c.json(characters.createEvent(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/events/:xid`, async (c) =>
    c.json(characters.updateEvent(pid(c), c.req.param('xid'), (await body(c)) as never)),
  );
  app.delete(`${base}/events/:xid`, (c) => {
    characters.deleteEvent(pid(c), c.req.param('xid'));
    return ok(c);
  });
  app.post(`${base}/events/:xid/accept`, (c) => {
    characters.acceptEvent(pid(c), c.req.param('xid'));
    return ok(c);
  });

  // ---------- 状态 ----------
  app.post(`${base}/states`, async (c) =>
    c.json(characters.createState(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/states/:sid`, async (c) =>
    c.json(characters.updateState(pid(c), c.req.param('sid'), (await body(c)) as never)),
  );
  app.delete(`${base}/states/:sid`, (c) => {
    characters.deleteState(pid(c), c.req.param('sid'));
    return ok(c);
  });
  app.post(`${base}/states/:sid/accept`, (c) => {
    characters.acceptState(pid(c), c.req.param('sid'));
    return ok(c);
  });

  app.post(`${base}/pending/accept-all`, (c) => {
    const id = pid(c);
    characters.acceptAllPending(id);
    return c.json(characters.overview(id));
  });

  // ---------- 新人物 / 合并 ----------
  app.post(`${base}/suggestions/:sid/accept`, async (c) => {
    const b = await body(c);
    return c.json(characters.acceptSuggestion(pid(c), c.req.param('sid'), b as never));
  });
  app.post(`${base}/suggestions/:sid/reject`, (c) => {
    characters.rejectSuggestion(pid(c), c.req.param('sid'));
    return ok(c);
  });
  app.post(`${base}/merge`, async (c) => {
    const b = await body(c);
    const id = pid(c);
    characters.merge(id, String(b.keep_id ?? ''), String(b.drop_id ?? ''));
    return c.json(characters.overview(id));
  });

  // ---------- 更新批次 ----------
  app.post(`${base}/batches/:bid/undo`, (c) => {
    const id = pid(c);
    characters.undoBatch(id, c.req.param('bid'));
    return c.json(characters.overview(id));
  });

  // ---------- AI ----------
  app.post(`${base}/classify`, async (c) =>
    c.json(await classifyCharacters(repos, pid(c), c.req.raw.signal)),
  );
  /** 跟踪定稿章节（默认只处理还没跟踪过的；force 时重做） */
  app.post(`${base}/track`, async (c) => {
    const id = pid(c);
    const b = await body(c);
    const ids = Array.isArray(b.chapter_ids)
      ? (b.chapter_ids as string[])
      : characters.overview(id).untracked_chapter_ids;
    if (!ids.length) throw new HttpError(422, '没有需要跟踪的定稿章节');
    const total: TrackResultDTO = {
      batch_id: null,
      characters: 0,
      events: 0,
      states: 0,
      proposals: 0,
      conflicts: [],
    };
    // 按章节顺序跟踪：后一章要用前一章的状态
    const order = characters.chapterOrder(id);
    for (const cid of [...ids].sort((a, b2) => order(a) - order(b2))) {
      const r = await trackChapter(repos, id, cid, { force: !!b.force, signal: c.req.raw.signal });
      total.characters += r.characters;
      total.events += r.events;
      total.states += r.states;
      total.proposals += r.proposals;
      total.conflicts.push(...r.conflicts);
      total.batch_id = r.batch_id ?? total.batch_id;
    }
    return c.json(total);
  });
}
