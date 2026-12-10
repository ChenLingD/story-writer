import type { Hono } from 'hono';
import type { MapSuggestResultDTO } from '@sw/shared';
import { mapViewSchema } from '@sw/shared';
import { HttpError } from './db/util.ts';
import { extractChapterEvents, reviseByComments } from './harness/storymap.ts';
import type { Repos } from './repo/index.ts';

/** 故事图（FR-17）接口，都作用于当前故事线 */
export function registerStoryMapRoutes(app: Hono, repos: Repos) {
  const { projects, storymap } = repos;
  const base = '/api/projects/:id/storymap';
  const pid = (c: { req: { param: (k: string) => string } }) => {
    const id = c.req.param('id');
    projects.get(id);
    return id;
  };
  const body = async (c: { req: { json: () => Promise<unknown> } }) =>
    (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  app.get(base, (c) => c.json(storymap.map(pid(c))));

  // ---------- 节点 ----------
  app.post(`${base}/nodes`, async (c) =>
    c.json(storymap.createNode(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/nodes/:nid`, async (c) =>
    c.json(storymap.updateNode(pid(c), c.req.param('nid'), await c.req.json())),
  );
  app.delete(`${base}/nodes/:nid`, (c) => {
    storymap.deleteNode(pid(c), c.req.param('nid'));
    return c.body(null, 204);
  });
  /** AI 建议的新节点：接受（可以先改）/ 不要 */
  app.post(`${base}/nodes/:nid/accept`, async (c) => {
    const b = await body(c);
    return c.json(storymap.acceptNode(pid(c), c.req.param('nid'), b.edited));
  });
  app.post(`${base}/nodes/:nid/reject`, (c) => {
    const id = pid(c);
    const n = storymap.node(id, c.req.param('nid'));
    if (n.status !== 'proposed') throw new HttpError(409, '这个节点已经在图上了，要删除请用删除');
    storymap.deleteNode(id, n.id);
    return c.body(null, 204);
  });
  /** 对已有节点的修改建议 */
  app.post(`${base}/nodes/:nid/pending/accept`, async (c) => {
    const b = await body(c);
    return c.json(
      storymap.acceptPending(
        pid(c),
        c.req.param('nid'),
        b.edited as Record<string, unknown> | undefined,
      ),
    );
  });
  app.post(`${base}/nodes/:nid/pending/reject`, (c) => {
    const id = pid(c);
    storymap.setPending(id, c.req.param('nid'), null);
    return c.json(storymap.node(id, c.req.param('nid')));
  });

  // ---------- 连线 ----------
  app.post(`${base}/edges`, async (c) =>
    c.json(storymap.createEdge(pid(c), await c.req.json()), 201),
  );
  app.put(`${base}/edges/:eid`, async (c) =>
    c.json(storymap.updateEdge(pid(c), c.req.param('eid'), await c.req.json())),
  );
  app.delete(`${base}/edges/:eid`, (c) => {
    storymap.deleteEdge(pid(c), c.req.param('eid'));
    return c.body(null, 204);
  });
  app.post(`${base}/edges/:eid/accept`, (c) => {
    storymap.acceptEdge(pid(c), c.req.param('eid'));
    return c.body(null, 204);
  });
  app.post(`${base}/edges/:eid/reject`, (c) => {
    storymap.rejectEdge(pid(c), c.req.param('eid'));
    return c.body(null, 204);
  });

  /** 一次接受所有 AI 建议（新节点、新连线；修改和删除建议仍需逐条确认） */
  app.post(`${base}/accept-all`, (c) => {
    const id = pid(c);
    for (const n of storymap.nodes(id)) if (n.status === 'proposed') storymap.acceptNode(id, n.id);
    for (const e of storymap.edges(id)) if (e.status === 'proposed') storymap.acceptEdge(id, e.id);
    return c.json(storymap.map(id));
  });

  // ---------- 布局 ----------
  app.put(`${base}/layout/:view`, async (c) => {
    const id = pid(c);
    const view = mapViewSchema.parse(c.req.param('view'));
    const { positions } = (await c.req.json()) as {
      positions: { node_id: string; x: number; y: number; pinned?: boolean }[];
    };
    storymap.saveLayout(id, view, Array.isArray(positions) ? positions : []);
    return c.body(null, 204);
  });
  app.delete(`${base}/layout/:view`, (c) => {
    storymap.resetLayout(pid(c), mapViewSchema.parse(c.req.param('view')));
    return c.body(null, 204);
  });

  // ---------- 批注 ----------
  app.get(`${base}/comments/:tid`, (c) => c.json(storymap.comments(pid(c), c.req.param('tid'))));
  app.post(`${base}/comments`, async (c) => {
    const b = await body(c);
    return c.json(
      storymap.addComment(
        pid(c),
        b.target_kind === 'edge' ? 'edge' : 'node',
        String(b.target_id ?? ''),
        String(b.text ?? ''),
      ),
      201,
    );
  });
  app.put(`${base}/comments/:cid`, async (c) => {
    const b = await body(c);
    return c.json(storymap.setCommentResolved(pid(c), c.req.param('cid'), !!b.resolved));
  });
  app.delete(`${base}/comments/:cid`, (c) => {
    storymap.deleteComment(pid(c), c.req.param('cid'));
    return c.body(null, 204);
  });

  // ---------- AI ----------
  /** 从已定稿章节提取事件（默认只处理还没提取过的） */
  app.post(`${base}/extract`, async (c) => {
    const id = pid(c);
    const b = await body(c);
    const ids = Array.isArray(b.chapter_ids)
      ? (b.chapter_ids as string[])
      : storymap.map(id).unextracted_chapter_ids;
    if (!ids.length) throw new HttpError(422, '没有需要提取的定稿章节');
    const total: MapSuggestResultDTO = { nodes: 0, edges: 0, updates: 0, model: '' };
    for (const cid of ids) {
      const r = await extractChapterEvents(repos, id, cid, {
        force: !!b.force,
        signal: c.req.raw.signal,
      });
      total.nodes += r.nodes;
      total.edges += r.edges;
      total.model = r.model || total.model;
    }
    return c.json(total);
  });
  app.post(`${base}/revise`, async (c) =>
    c.json(await reviseByComments(repos, pid(c), c.req.raw.signal)),
  );

  app.get(`${base}/compare`, (c) => {
    const other = c.req.query('with');
    if (!other) throw new HttpError(400, '请选择要对比的故事线');
    return c.json(storymap.compare(pid(c), other));
  });
}
