import { beforeEach, describe, expect, it } from 'vitest';
import type {
  ChapterCommentDTO,
  ChapterDTO,
  ChapterVersionDTO,
  ConflictDTO,
  ConflictFixDTO,
  ConsistencyResultDTO,
  ConversationDTO,
  FinalizeResultDTO,
  ImpactDTO,
  ProjectDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';
import { diffParagraphs } from './harness/impact.ts';

type App = ReturnType<typeof createApp>;
type Done = Extract<TurnEvent, { type: 'done' }>;

async function call<T>(app: App, method: string, url: string, body?: unknown): Promise<T> {
  const res = await app.request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

describe('段落 diff', () => {
  it('只返回有变化的片段', () => {
    expect(diffParagraphs('甲\n\n乙\n\n丙', '甲\n\n乙改\n\n丙\n\n丁')).toEqual([
      { before: ['乙'], after: ['乙改'] },
      { before: [], after: ['丁'] },
    ]);
    expect(diffParagraphs('甲\n\n乙', '甲\n乙')).toEqual([]);
  });
});

describe('修改影响分析与一致性检查（mock 模型）', () => {
  let app: App;
  let base: string;
  let conv: ConversationDTO;
  let ch: ChapterDTO[];

  const put = (i: number, content: string) =>
    call<ChapterVersionDTO>(app, 'PUT', `${base}/chapters/${ch[i]!.id}/content`, { content });
  const content = (i: number) =>
    call<ChapterVersionDTO>(app, 'GET', `${base}/chapters/${ch[i]!.id}/content`).then(
      (v) => v.content,
    );
  const overview = () => call<ImpactDTO>(app, 'GET', `${base}/impact`);
  /** 这一章有没有未检查的修改、几处未处理的冲突 */
  const marks = async (i: number) => {
    const ov = await overview();
    const id = ch[i]!.id;
    return {
      state:
        ov.changes.find(
          (c) => c.chapter_id === id && (c.status === 'unchecked' || c.status === 'checking'),
        )?.status ?? null,
      open: ov.conflicts.filter((c) => c.chapter_id === id && c.status === 'open').length,
    };
  };
  const check = (i: number) =>
    call<{ changes: { what: string }[]; conflicts: ConflictDTO[] }>(
      app,
      'POST',
      `${base}/chapters/${ch[i]!.id}/impact/check`,
    );
  const turn = async (body: object) => {
    const res = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conv.id, ...body }),
    });
    const ev = (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
    const err = ev.find((e) => e.type === 'error');
    if (!res.ok || err) throw new Error(JSON.stringify(err ?? ev));
    return ev.at(-1) as Done;
  };

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    base = `/api/projects/${project.id}`;
    conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    ch = [];
    for (const t of ['归来', '来客', '雨停'])
      ch.push(await call(app, 'POST', `${base}/chapters`, { title: t }));
    await put(0, '林夏的哥哥还活着，在外地打工。');
    await put(1, '哥哥推门进来，说了一句话。\n\n雨停了。');
    await put(2, '第三章的正文。');
  });

  it('思考用完输出额度：说清原因、可以重试，修改仍是未检查', async () => {
    const before = await content(0);
    await put(0, `${before}\n\n模拟额度用完。`);
    await expect(check(0)).rejects.toThrow('输出额度用完');
    const rec = (await overview()).changes[0]!;
    expect(rec.status).toBe('unchecked');
    expect(rec.error).toContain('输出额度用完');
    await put(0, `${before}\n\n只改措辞。`);
    expect((await check(0)).changes).toEqual([]);
  });

  it('改前面的章节才记录；多次修改合并成一条；检查后定位到后文冲突；改后文', async () => {
    await put(2, '第三章的正文，改了一点。');
    expect((await overview()).changes).toHaveLength(0);

    await put(0, '林夏的哥哥三年前就死了。');
    await put(0, '林夏的哥哥三年前就死了，死在矿上。');
    expect((await marks(0)).state).toBe('unchecked');
    const ov = await overview();
    expect(ov.changes).toHaveLength(1);
    // 修改前的内容保留着（第一次修改没有合并进旧版本）
    const before = await call<ChapterVersionDTO>(
      app,
      'GET',
      `${base}/chapters/${ch[0]!.id}/versions/${ov.changes[0]!.base_version_id}`,
    );
    expect(before.content).toBe('林夏的哥哥还活着，在外地打工。');

    const r = await check(0);
    expect(r.changes).toEqual([{ what: '林夏的哥哥从活着改成了已经死了' }]);
    expect(r.conflicts).toHaveLength(1);
    const c = r.conflicts[0]!;
    expect(c.chapter_id).toBe(ch[1]!.id);
    expect(c.quote).toBe('哥哥推门进来，说了一句话。');
    expect(c.severity).toBe('hard');
    expect((await marks(0)).state).toBeNull();
    expect((await marks(1)).open).toBe(1);

    const applied = await call<{ conflict: ConflictDTO; version: ChapterVersionDTO }>(
      app,
      'POST',
      `${base}/conflicts/${c.id}/apply`,
      { edits: [{ quote: c.quote, replacement: c.rewrite }] },
    );
    expect(applied.conflict.status).toBe('rewritten');
    expect(applied.conflict.resolution).toBe('改了第2章');
    expect(applied.version.source).toBe('revise');
    expect(await content(1)).toBe('哥哥的遗像推门进来，说了一句话。\n\n雨停了。');
    expect((await marks(1)).open).toBe(0);
    // 改后文本身不算新的修改（第二章后面还有第三章）
    expect((await marks(1)).state).toBeNull();
    await expect(check(0)).rejects.toThrow(/没有还没检查的修改/);
  });

  it('按作者的说明给改法：可以改后文，也可以改前文；对不上就整个不应用', async () => {
    await put(0, '林夏的哥哥三年前就死了。\n\n她没有告诉任何人。');
    const c = (await check(0)).conflicts[0]!;
    const suggest = (body: object) =>
      call<ConflictFixDTO>(app, 'POST', `${base}/conflicts/${c.id}/suggest`, body);
    const apply = (body: object) =>
      call<{ conflict: ConflictDTO }>(app, 'POST', `${base}/conflicts/${c.id}/apply`, body);

    // 改后文，带说明；只是建议，正文没有变
    const a = await suggest({ instruction: '改成失踪' });
    expect(a.understanding).toContain('改成失踪');
    expect(a.edits[0]).toEqual({
      quote: '哥哥推门进来，说了一句话。',
      replacement: '失踪多年的哥哥推门进来，说了一句话。',
    });
    expect(await content(1)).toMatch(/^哥哥推门进来/);
    await expect(suggest({ instruction: '模拟失败' })).rejects.toThrow('没有给出能用的改法');
    await expect(suggest({ chapter_id: ch[2]!.id })).rejects.toThrow('或者它前面的章节');

    // 改前文：后文不动。有一处对不上就整个不应用
    const first = ch[0]!.id;
    const b = await suggest({ chapter_id: first, instruction: '改成失踪' });
    expect(b.edits[0]!.quote).toBe('林夏的哥哥三年前就死了。');
    const bad = { quote: '这句话正文里根本没有出现过', replacement: 'x' };
    await expect(apply({ chapter_id: first, edits: [...b.edits, bad] })).rejects.toThrow(
      '找不到这段原文',
    );
    expect(await content(0)).toMatch(/^林夏的哥哥三年前/);
    const r = await apply({ chapter_id: first, edits: b.edits });
    expect(r.conflict).toMatchObject({ status: 'rewritten', resolution: '改了第1章' });
    expect(await content(0)).toBe('林夏的失踪多年的哥哥三年前就死了。\n\n她没有告诉任何人。');
    expect(await content(1)).toMatch(/^哥哥推门进来/);
    // 前文又变了：提示可以再检查一次
    expect((await marks(0)).state).toBe('unchecked');
  });

  it('圆回来变成待圆事项并进入后续章节的上下文；保留；撤回修改', async () => {
    await put(0, '林夏的哥哥三年前就死了。');
    let c = (await check(0)).conflicts[0]!;
    const b = await call<{ conflict: ConflictDTO; bridge: { id: string; text: string } }>(
      app,
      'POST',
      `${base}/conflicts/${c.id}/bridge`,
      { text: '第三章交代：来的是双胞胎弟弟' },
    );
    expect(b.conflict.status).toBe('bridged');
    const done = await turn({ mode: 'beats', input: '', chapter_id: ch[2]!.id });
    const snap = await call<{ segments: { kind: string }[] }>(
      app,
      'GET',
      `/api/messages/${done.message.id}/context`,
    );
    expect(snap.segments.map((s) => s.kind)).toContain('bridges');
    await call(app, 'PUT', `${base}/bridges/${b.bridge.id}`, { status: 'done' });
    expect((await overview()).bridges[0]!.status).toBe('done');

    // 保留
    await put(0, '林夏的哥哥五年前就死了。');
    c = (await check(0)).conflicts[0]!;
    expect((await call<ConflictDTO>(app, 'POST', `${base}/conflicts/${c.id}/keep`)).status).toBe(
      'kept',
    );

    // 撤回：恢复修改前的版本，不再产生新的修改记录
    await put(0, '林夏的哥哥昨天死了。');
    const r = await check(0);
    await call(app, 'POST', `${base}/changes/${r.conflicts[0]!.change_id}/revert`);
    expect(await content(0)).toBe('林夏的哥哥五年前就死了。');
    const ov = await overview();
    expect(ov.conflicts.find((x) => x.id === r.conflicts[0]!.id)!.status).toBe('reverted');
    expect((await marks(0)).state).toBeNull();
  });

  it('只改措辞时没有冲突；重新定稿时自动检查；对话里说"改好了"出现检查卡片', async () => {
    await put(0, '林夏的哥哥还活着，在外地打工。只改措辞。');
    const r = await check(0);
    expect(r.changes).toEqual([]);

    await put(0, '林夏的哥哥三年前就死了。');
    const fin = await call<FinalizeResultDTO>(
      app,
      'POST',
      `${base}/chapters/${ch[0]!.id}/finalize`,
    );
    expect(fin.impact).toEqual({ changes: 1, conflicts: 1 });

    await put(0, '林夏的哥哥十年前就死了。');
    const done = await turn({ mode: 'brainstorm', input: '第一章改好了', chapter_id: ch[0]!.id });
    const card = done.message.proposals!.find((p) => p.kind === 'impact_check')!;
    expect(card.payload.chapter_label).toBe('第1章《归来》');
    const acc = await call<{ impact: { conflicts: ConflictDTO[] } }>(
      app,
      'POST',
      `${base}/proposals/${card.id}/accept`,
    );
    expect(acc.impact.conflicts).toHaveLength(1);
  });

  it('分出故事线时复制未处理的冲突和待圆事项', async () => {
    await put(0, '林夏的哥哥三年前就死了。');
    const [c1] = (await check(0)).conflicts;
    await call(app, 'POST', `${base}/bridges`, {
      text: '手动加的待圆事项',
      after_chapter_id: ch[0]!.id,
    });
    await call(app, 'POST', `${base}/branches`, { name: '另一条线' });
    const ov = await overview();
    expect(ov.conflicts.map((c) => c.problem)).toEqual([c1!.problem]);
    expect(ov.conflicts[0]!.id).not.toBe(c1!.id);
    expect(ov.bridges.map((b) => b.text)).toEqual(['手动加的待圆事项']);
  });

  it('一致性检查：发现的问题作为批注标在正文里', async () => {
    await put(2, '雨停了。她有一双蓝眼睛。');
    const r = await call<ConsistencyResultDTO>(
      app,
      'POST',
      `${base}/chapters/${ch[2]!.id}/consistency`,
    );
    expect(r.comments).toBe(1);
    const comments = await call<ChapterCommentDTO[]>(
      app,
      'GET',
      `${base}/chapters/${ch[2]!.id}/comments`,
    );
    expect(comments[0]!.quote).toBe('她有一双蓝眼睛。');
    expect(comments[0]!.text).toMatch(/^⚠ 一致性：设定里林夏是琥珀色/);
    await put(1, '没有问题的一章。');
    const ok = await call<ConsistencyResultDTO>(
      app,
      'POST',
      `${base}/chapters/${ch[1]!.id}/consistency`,
    );
    expect(ok).toMatchObject({ issues: [], comments: 0 });
  });
});
