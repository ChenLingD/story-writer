import type { Hono } from 'hono';
import type { ChapterEditPayload, ProposalDTO } from '@sw/shared';
import { applyEdits } from '@sw/shared';
import { HttpError } from './db/util.ts';
import { reviseByComments, rewriteSelection } from './harness/editing.ts';
import type { Repos } from './repo/index.ts';

/** M4 编辑交互：选区改写、正文批注、对话里提议的正文修改、撤回上一段 */
export function registerEditingRoutes(app: Hono, repos: Repos) {
  const { projects, comments, proposals } = repos;
  const ch = '/api/projects/:id/chapters/:cid';

  // ---------- 选区改写 ----------
  app.post(`${ch}/rewrite-selection`, async (c) =>
    c.json(
      await rewriteSelection(
        repos,
        c.req.param('id'),
        c.req.param('cid'),
        await c.req.json(),
        c.req.raw.signal,
      ),
    ),
  );

  // ---------- 批注 ----------
  app.get(`${ch}/comments`, (c) => c.json(comments.list(c.req.param('id'), c.req.param('cid'))));
  app.post(`${ch}/comments`, async (c) =>
    c.json(comments.create(c.req.param('id'), c.req.param('cid'), await c.req.json()), 201),
  );
  app.put('/api/projects/:id/comments/:mid', async (c) =>
    c.json(comments.update(c.req.param('id'), c.req.param('mid'), await c.req.json())),
  );
  app.delete('/api/projects/:id/comments/:mid', (c) => {
    comments.delete(c.req.param('id'), c.req.param('mid'));
    return c.body(null, 204);
  });
  /** 按批注修订：返回每条批注的修改建议，不直接改正文 */
  app.post(`${ch}/comments/revise`, async (c) =>
    c.json(
      await reviseByComments(
        repos,
        c.req.param('id'),
        c.req.param('cid'),
        (await c.req.json().catch(() => ({}))) as Record<string, unknown>,
        c.req.raw.signal,
      ),
    ),
  );

  // ---------- 对话里提议的正文修改 ----------
  /** 把一批 chapter_edit 提议应用到当前线的正文，存成一个"修订"版本 */
  const applyChapterEdits = (projectId: string, list: ProposalDTO[]) => {
    if (!list.length) throw new HttpError(409, '没有待应用的修改');
    const chapterId = (list[0]!.payload as unknown as ChapterEditPayload).chapter_id;
    const head = projects.headVersion(projectId, chapterId)?.content ?? '';
    const rewrite = list.find((p) => (p.payload as unknown as ChapterEditPayload).rewrite);
    let text: string;
    let applied: boolean[];
    if (rewrite) {
      text = (rewrite.payload as unknown as ChapterEditPayload).rewrite!;
      applied = list.map((p) => p === rewrite);
    } else {
      const r = applyEdits(
        head,
        list.map((p) => {
          const e = p.payload as unknown as ChapterEditPayload;
          return { quote: e.quote ?? '', replacement: e.replacement ?? '' };
        }),
      );
      text = r.text;
      applied = r.applied;
    }
    if (!applied.some(Boolean))
      throw new HttpError(409, '正文里找不到要改的原文了（可能已经改过），没有应用。');
    const notes = list
      .filter((_, i) => applied[i])
      .map((p) => (p.payload as unknown as ChapterEditPayload).note)
      .filter(Boolean);
    const version = projects.saveContent(
      projectId,
      chapterId,
      text,
      'revise',
      `对话修改${notes.length ? `：${notes.join('；').slice(0, 80)}` : ''}`,
      { whole: !!rewrite },
    );
    list.forEach((p, i) => applied[i] && proposals.setStatus(p.id, 'accepted'));
    return {
      version,
      applied: list.filter((_, i) => applied[i]).map((p) => p.id),
      failed: list.filter((_, i) => !applied[i]).map((p) => p.id),
      proposals: list.map((p) => proposals.get(projectId, p.id)),
    };
  };
  app.post('/api/projects/:id/proposals/:pid/apply-edit', (c) => {
    const p = proposals.get(c.req.param('id'), c.req.param('pid'));
    if (p.kind !== 'chapter_edit') throw new HttpError(422, '这不是正文修改');
    if (p.status !== 'pending') throw new HttpError(409, '这条修改已经处理过了');
    return c.json(applyChapterEdits(c.req.param('id'), [p]));
  });
  /** 一次应用某条消息里所有待处理的正文修改（合成一个版本） */
  app.post('/api/projects/:id/messages/:mid/apply-edits', (c) =>
    c.json(
      applyChapterEdits(
        c.req.param('id'),
        proposals.pendingEdits(c.req.param('id'), c.req.param('mid')),
      ),
    ),
  );

  // ---------- 撤回上一段（逐节拍 / 共写接龙 / 续写） ----------
  /** 当前版本是 AI 接写的一段时，回到接写之前的版本；逐节拍写作的进度退回一格 */
  /** 逐节拍写的一段被撤销 / 重做时，同步节拍进度 */
  const syncBeat = (
    pid: string,
    cid: string,
    step: { source: string; note: string },
    d: 1 | -1,
  ) => {
    if (step.source !== 'ai' || !/第\d+个节拍/.test(step.note)) return;
    if (projects.effectivePace(pid, cid) !== 'beat_by_beat') return;
    const plan = projects.beats(pid, cid);
    projects.setBeatProgress(pid, cid, Math.max(0, plan.progress + d));
  };

  // 撤销 / 重做（像 Word 的 Ctrl+Z / Ctrl+Y）：移动当前版本指针，不新建版本
  app.get(`${ch}/steps`, (c) => c.json(projects.steps(c.req.param('id'), c.req.param('cid'))));
  app.post(`${ch}/undo`, (c) => {
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    const r = projects.undoStep(pid, cid);
    syncBeat(pid, cid, r.step, -1);
    return c.json({ ...r, steps: projects.steps(pid, cid) });
  });
  app.post(`${ch}/redo`, (c) => {
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    const r = projects.redoStep(pid, cid);
    syncBeat(pid, cid, r.step, 1);
    return c.json({ ...r, steps: projects.steps(pid, cid) });
  });

  app.post(`${ch}/undo-segment`, (c) => {
    const [pid, cid] = [c.req.param('id'), c.req.param('cid')];
    const head = projects.headVersion(pid, cid);
    if (!head || head.source !== 'ai' || !head.parent_version_id)
      throw new HttpError(409, '当前正文不是 AI 刚接写的一段，没有可撤回的');
    const r = projects.undoStep(pid, cid);
    syncBeat(pid, cid, r.step, -1);
    return c.json({ version: r.head, beats: projects.beats(pid, cid) });
  });

  return { applyChapterEdits };
}
