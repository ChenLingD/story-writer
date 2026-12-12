import type { Hono } from 'hono';
import { applyEdits } from '@sw/shared';
import { HttpError } from './db/util.ts';
import { checkConsistency, checkImpact } from './harness/impact.ts';
import type { Repos } from './repo/index.ts';

/** 修改影响分析（FR-9a）与一致性检查（FR-9） */
export function registerImpactRoutes(app: Hono, repos: Repos) {
  const { projects, impact } = repos;
  const base = '/api/projects/:id';
  const pid = (c: { req: { param(k: string): string } }) => c.req.param('id');

  app.get(`${base}/impact`, (c) => c.json(impact.overview(pid(c))));

  /** 手动"检查影响" */
  app.post(`${base}/chapters/:cid/impact/check`, async (c) =>
    c.json(await checkImpact(repos, pid(c), c.req.param('cid'), c.req.raw.signal)),
  );
  /** 不用检查这次修改 */
  app.post(`${base}/changes/:chid/dismiss`, (c) => {
    const rec = impact.change(pid(c), c.req.param('chid'));
    if (rec.status !== 'unchecked') throw new HttpError(409, '这条修改已经检查过了');
    impact.finishCheck(
      pid(c),
      rec.id,
      projects.headVersion(pid(c), rec.chapter_id)?.id ?? null,
      [],
      [],
    );
    return c.json(impact.change(pid(c), rec.id));
  });
  /** D 撤回这次修改：恢复到修改前的版本 */
  app.post(`${base}/changes/:chid/revert`, (c) =>
    c.json({ version: impact.revert(pid(c), c.req.param('chid')) }),
  );

  /** A 修改后文：把冲突原文换成建议的写法（可以先改再应用） */
  app.post(`${base}/conflicts/:cid/rewrite`, async (c) => {
    const p = pid(c);
    const conflict = impact.conflict(p, c.req.param('cid'));
    const body = (await c.req.json().catch(() => ({}))) as { replacement?: string };
    const replacement = body.replacement ?? conflict.rewrite;
    if (!conflict.quote || !replacement.trim())
      throw new HttpError(422, '这条冲突没有可以直接替换的原文，可以选"圆回来"或手动修改');
    const text = projects.headVersion(p, conflict.chapter_id)?.content ?? '';
    const r = applyEdits(text, [{ quote: conflict.quote, replacement }]);
    if (!r.applied[0])
      throw new HttpError(409, '正文里找不到这段原文了（可能已经改过），没有应用。');
    const no = projects.chapters(p).findIndex((x) => x.id === conflict.source_chapter_id) + 1;
    const version = impact.quietly(() =>
      projects.saveContent(
        p,
        conflict.chapter_id,
        r.text,
        'revise',
        `按第${no}章的修改调整：${conflict.problem}`.slice(0, 120),
      ),
    );
    return c.json({
      conflict: impact.resolveConflict(p, conflict.id, 'rewritten', '改了后文'),
      version,
    });
  });
  /** B 在后续圆回来：变成待圆事项 */
  app.post(`${base}/conflicts/:cid/bridge`, async (c) => {
    const p = pid(c);
    const conflict = impact.conflict(p, c.req.param('cid'));
    const body = (await c.req.json().catch(() => ({}))) as { text?: string };
    const bridge = impact.addBridge(p, {
      conflict_id: conflict.id,
      after_chapter_id: conflict.chapter_id,
      text: body.text?.trim() || conflict.bridge || conflict.problem,
    });
    return c.json({
      conflict: impact.resolveConflict(p, conflict.id, 'bridged', bridge.text),
      bridge,
    });
  });
  /** C 保留不处理 / 重新打开 */
  app.post(`${base}/conflicts/:cid/keep`, (c) =>
    c.json(impact.resolveConflict(pid(c), c.req.param('cid'), 'kept', '保留，不处理')),
  );
  app.post(`${base}/conflicts/:cid/reopen`, (c) =>
    c.json(impact.resolveConflict(pid(c), c.req.param('cid'), 'open', '')),
  );

  // 待圆事项
  app.post(`${base}/bridges`, async (c) => {
    const body = (await c.req.json()) as { text?: string; after_chapter_id?: string | null };
    return c.json(
      impact.addBridge(pid(c), {
        text: body.text ?? '',
        after_chapter_id: body.after_chapter_id ?? null,
      }),
    );
  });
  app.put(`${base}/bridges/:bid`, async (c) =>
    c.json(impact.updateBridge(pid(c), c.req.param('bid'), await c.req.json())),
  );
  app.delete(`${base}/bridges/:bid`, (c) => {
    impact.deleteBridge(pid(c), c.req.param('bid'));
    return c.body(null, 204);
  });

  /** 一致性检查：问题作为批注标在正文里 */
  app.post(`${base}/chapters/:cid/consistency`, async (c) =>
    c.json(await checkConsistency(repos, pid(c), c.req.param('cid'), c.req.raw.signal)),
  );
}
