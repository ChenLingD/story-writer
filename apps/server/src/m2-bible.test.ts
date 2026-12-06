import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BibleEntryDTO,
  ChapterDTO,
  ChapterSummaryDTO,
  ConversationDTO,
  FinalizeResultDTO,
  MessageDTO,
  ProjectDTO,
  ProposalDTO,
  TurnEvent,
} from '@sw/shared';
import { parseStFile } from '@sw/shared';
import { createApp } from './app.ts';
import { openDb, type Db } from './db/index.ts';
import { looksReadyToMoveOn } from './harness/turn.ts';

type App = ReturnType<typeof createApp>;
type Done = Extract<TurnEvent, { type: 'done' }>;
type Ctx = Extract<TurnEvent, { type: 'context' }>;

async function call<T>(app: App, method: string, path: string, body?: unknown): Promise<T> {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

async function turn(app: App, projectId: string, body: object): Promise<TurnEvent[]> {
  const res = await app.request(`/api/projects/${projectId}/turns`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.text())
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
}

const worldbook = {
  entries: {
    '0': {
      uid: 0,
      key: ['旧宅'],
      comment: '旧宅',
      content: '林家祖宅，三层木楼。',
      order: 80,
      position: 0,
      disable: false,
    },
    '1': {
      uid: 1,
      key: ['守夜人'],
      comment: '守夜人规则',
      content: '守夜人不能在午夜前入睡。',
      constant: true,
      order: 100,
    },
    '2': {
      uid: 2,
      key: ['精灵'],
      keysecondary: ['森林'],
      selectiveLogic: 3,
      comment: '精灵',
      content: '精灵居于森林。',
      order: 10,
    },
  },
};

describe('M2 设定集与上下文（mock 模型）', () => {
  let app: App;
  let project: ProjectDTO;
  let conv: ConversationDTO;
  let base: string;
  let db: Db;

  beforeEach(async () => {
    db = openDb(':memory:');
    app = createApp(db);
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    project = await call<ProjectDTO>(app, 'POST', '/api/projects', {
      title: '雨夜旧宅',
      default_pace: 'quick',
    });
    conv = await call<ConversationDTO>(app, 'GET', `/api/projects/${project.id}/conversation`);
    base = `/api/projects/${project.id}`;
  });

  it('设定集增删改查', async () => {
    const e = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林夏',
      keys: ['林夏', '夏夏'],
      content: '主角',
    });
    expect(e).toMatchObject({ name: '林夏', enabled: true, constant: false, source: 'manual' });
    const u = await call<BibleEntryDTO>(app, 'PUT', `${base}/bible/${e.id}`, {
      content: '主角，二十八岁',
      constant: true,
    });
    expect(u).toMatchObject({ content: '主角，二十八岁', constant: true, keys: ['林夏', '夏夏'] });
    await call(app, 'DELETE', `${base}/bible/${e.id}`);
    expect(await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`)).toHaveLength(0);
  });

  it('导入 ST 世界书 → 导出 → 字段保留', async () => {
    const preview = parseStFile('wb.json', new TextEncoder().encode(JSON.stringify(worldbook)));
    const r = await call<{ created: number }>(app, 'POST', `${base}/bible/import`, {
      entries: preview.entries,
    });
    expect(r.created).toBe(3);
    const list = await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`);
    const house = list.find((e) => e.name === '旧宅')!;
    await call(app, 'PUT', `${base}/bible/${house.id}`, {
      content: '林家祖宅，三层木楼，阁楼上锁。',
    });
    const out = await call<{ entries: Record<string, Record<string, unknown>> }>(
      app,
      'GET',
      `${base}/bible/export/worldbook`,
    );
    const exported = Object.values(out.entries);
    expect(exported).toHaveLength(3);
    expect(exported.find((x) => x.comment === '旧宅')).toMatchObject({
      content: '林家祖宅，三层木楼，阁楼上锁。',
      position: 0,
      order: 80,
    });
    expect(exported.find((x) => x.comment === '精灵')).toMatchObject({
      selectiveLogic: 3,
      keysecondary: ['森林'],
    });
  });

  it('上下文：常驻 + 关键词命中的设定、风格卡；未命中的不注入', async () => {
    const preview = parseStFile('wb.json', new TextEncoder().encode(JSON.stringify(worldbook)));
    await call(app, 'POST', `${base}/bible/import`, { entries: preview.entries });
    await call(app, 'PUT', `${base}/style`, {
      voice: '冷峻克制',
      pov: '第三人称有限视角',
      banned: ['不禁'],
    });
    const ch = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });

    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch.id,
      input: '林夏回到旧宅',
    });
    const ctx = ev.find((e) => e.type === 'context') as Ctx;
    const labels = ctx.segments.filter((s) => s.kind === 'bible').map((s) => s.label);
    expect(labels).toEqual([
      '设定 · 守夜人规则（设定）· 常驻',
      '设定 · 旧宅（设定）· 命中「旧宅」',
    ]);
    expect(ctx.segments.find((s) => s.kind === 'style')!.tokens).toBeGreaterThan(0);

    // 快照里能看到内容
    const done = ev.at(-1) as Done;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${done.message.id}/context`,
    );
    expect(snap.segments.find((s) => s.kind === 'style')!.content).toContain(
      '不要使用这些词句：不禁',
    );

    // 构思模式不注入风格卡
    const ev2 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '聊聊精灵',
    });
    const ctx2 = ev2.find((e) => e.type === 'context') as Ctx;
    expect(ctx2.segments.some((s) => s.kind === 'style')).toBe(false);
    // 精灵要求次关键词全部命中（and_all: 森林），这里没有 → 不注入
    expect(ctx2.segments.some((s) => s.label.includes('精灵'))).toBe(false);
  });

  it('重新解析：正文含中文引号且结尾多一个括号的提议块可以恢复，且不重复创建提议', async () => {
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '随便聊聊',
    });
    const mid = (ev.at(-1) as Done).message.id;
    // 模拟旧解析器失败时存下的状态（DeepSeek 实际输出的形状）
    const content = [
      '好的。',
      '',
      '```sw:proposals',
      '[{"op": "add", "kind": "bible", "data": {"type": "faction", "name": "时间典当铺", "keys": ["铺子"], "content": "门口木牌写着“今日已打烊”。"}, "reason": "气质"}]}',
      '```',
    ].join('\n');
    db.sqlite
      .prepare('UPDATE messages SET content=?, parsed=? WHERE id=?')
      .run(
        content,
        JSON.stringify({ text: '好的。', blocks: [{ kind: 'proposals', raw: 'x', error: 'bad' }] }),
        mid,
      );
    const m = await call<MessageDTO>(app, 'POST', `/api/messages/${mid}/reparse`);
    expect(m.parsed?.blocks[0]).toMatchObject({ kind: 'proposals' });
    expect(m.parsed?.blocks[0]?.error).toBeUndefined();
    expect(m.proposals).toHaveLength(1);
    expect(m.proposals![0]!.payload).toMatchObject({ content: '门口木牌写着“今日已打烊”。' });
    // 再点一次不会重复创建
    const again = await call<MessageDTO>(app, 'POST', `/api/messages/${mid}/reparse`);
    expect(again.proposals).toHaveLength(1);
  });

  it('构思中的人物提议 → 接受后出现在设定集；再次提议同名变为修改', async () => {
    let ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '加一个人物：哥哥',
    });
    let done = ev.at(-1) as Done;
    const p = done.message.proposals![0]!;
    expect(p).toMatchObject({ op: 'add', kind: 'bible', status: 'pending' });
    expect(p.payload).toMatchObject({ type: 'character', name: '林舟' });
    // 接受前设定集为空
    expect(await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`)).toHaveLength(0);

    // 用户改了一下再接受
    await call(app, 'POST', `${base}/proposals/${p.id}/accept`, {
      payload: { ...p.payload, content: '林夏的哥哥，失踪多年。' },
    });
    const list = await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`);
    expect(list[0]).toMatchObject({
      name: '林舟',
      source: 'ai',
      content: '林夏的哥哥，失踪多年。',
    });

    // 刷新后提议状态保留
    const c = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    const msg = c.path.find((m) => m.id === done.message.id)!;
    expect(msg.proposals![0]!.status).toBe('accepted');

    // 同名再次提议 → update，带当前内容用于 diff
    ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '再聊聊这个人物',
    });
    done = ev.at(-1) as Done;
    const p2 = done.message.proposals![0]! as ProposalDTO;
    expect(p2.op).toBe('update');
    expect(p2.target!.content).toBe('林夏的哥哥，失踪多年。');
    await call(app, 'POST', `${base}/proposals/${p2.id}/reject`);
    await expect(call(app, 'POST', `${base}/proposals/${p2.id}/accept`)).rejects.toThrow(/409/);
  });

  it('摘要：定稿时生成；正文没变不重复生成；手动摘要不被覆盖', async () => {
    const ch = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    const cb = `${base}/chapters/${ch.id}`;
    await expect(call(app, 'POST', `${cb}/finalize`)).rejects.toThrow(/422/);

    await call(app, 'PUT', `${cb}/content`, { content: '雨还没有停。林夏站在旧宅门口。' });
    // 反复编辑不触发摘要
    await call(app, 'PUT', `${cb}/content`, {
      content: '雨还没有停。林夏站在旧宅门口，钥匙冰凉。',
    });
    expect(await call(app, 'GET', `${cb}/summary`)).toBeNull();

    let r = await call<FinalizeResultDTO>(app, 'POST', `${cb}/finalize`);
    expect(r.summary_status).toBe('generated');
    expect(r.chapter.status).toBe('final');
    expect(r.summary!.summary).toContain('模拟摘要');

    // 再次定稿，正文未变 → 不调用模型
    await call(app, 'PUT', cb, { status: 'draft' });
    r = await call<FinalizeResultDTO>(app, 'POST', `${cb}/finalize`);
    expect(r.summary_status).toBe('unchanged');

    // 改正文 → 摘要过期
    await call(app, 'PUT', `${cb}/content`, { content: '全新的开头。' });
    expect((await call<ChapterSummaryDTO>(app, 'GET', `${cb}/summary`)).stale).toBe(true);

    // 手动改摘要 → 锁定，定稿不覆盖
    const m = await call<ChapterSummaryDTO>(app, 'PUT', `${cb}/summary`, {
      summary: '我自己写的摘要',
    });
    expect(m).toMatchObject({ locked: true, stale: false });
    await call(app, 'PUT', `${cb}/content`, { content: '又改了一次。' });
    r = await call<FinalizeResultDTO>(app, 'POST', `${cb}/finalize`);
    expect(r.summary_status).toBe('locked');
    expect(r.summary!.summary).toBe('我自己写的摘要');

    // 手动重新生成会覆盖
    const g = await call<ChapterSummaryDTO>(app, 'POST', `${cb}/summary/regenerate`);
    expect(g).toMatchObject({ locked: false, stale: false });

    // 章节列表显示摘要状态
    const state = async () =>
      (await call<ChapterDTO[]>(app, 'GET', `${base}/chapters`))[0]!.summary_state;
    expect(await state()).toBe('fresh');
    await call(app, 'PUT', `${cb}/content`, { content: '再改一次。' });
    expect(await state()).toBe('stale');
  });

  it('同一章同时触发两次定稿，只生成一次摘要', async () => {
    const ch = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    const cb = `${base}/chapters/${ch.id}`;
    await call(app, 'PUT', `${cb}/content`, { content: '第一章正文。' });
    const [a, b] = await Promise.all([
      call<FinalizeResultDTO>(app, 'POST', `${cb}/finalize`),
      call<FinalizeResultDTO>(app, 'POST', `${cb}/finalize`),
    ]);
    expect([a.summary_status, b.summary_status].sort()).toEqual(['generated', 'unchanged']);
  });

  it('写下一章时自动补上缺失的摘要，并注入前情摘要', async () => {
    const ch1 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    const ch2 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '阁楼' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, { content: '第一章正文。' });

    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch2.id,
    });
    expect(ev.filter((e) => e.type === 'status').map((e) => (e as { text: string }).text)).toEqual([
      '正在为第1章《归来》生成摘要…',
    ]);
    const ctx = ev.find((e) => e.type === 'context') as Ctx;
    expect(ctx.segments.map((s) => s.kind)).toContain('summaries');

    // 再写一次：摘要已是最新，不再生成
    const ev2 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch2.id,
    });
    expect(ev2.some((e) => e.type === 'status')).toBe(false);
  });

  it('聊天中说"可以写下一章了" → 定稿建议卡片 → 确认后定稿并生成摘要', async () => {
    const ch1 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, { content: '第一章正文。' });
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '差不多可以写下一章了',
      chapter_id: ch1.id,
    });
    const p = (ev.at(-1) as Done).message.proposals!.find((x) => x.kind === 'chapter_final')!;
    expect(p.target_id).toBe(ch1.id);
    expect(p.payload.chapter_label).toBe('第1章《归来》');
    const r = await call<{ finalize: FinalizeResultDTO }>(
      app,
      'POST',
      `${base}/proposals/${p.id}/accept`,
    );
    expect(r.finalize).toMatchObject({ summary_status: 'generated', chapter: { status: 'final' } });

    // 已定稿后再说同样的话不会再出卡片
    const ev2 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '可以写下一章了',
      chapter_id: ch1.id,
    });
    expect((ev2.at(-1) as Done).message.proposals).toBeUndefined();
  });

  it('局部更新不会把没传的字段重置为默认值', async () => {
    const p = await call<ProjectDTO>(app, 'PUT', base, { title: '改名' });
    expect(p).toMatchObject({ title: '改名', default_pace: 'quick' });
    const e = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      name: 'A',
      priority: 7,
      keys: ['a'],
    });
    const u = await call<BibleEntryDTO>(app, 'PUT', `${base}/bible/${e.id}`, { name: 'B' });
    expect(u).toMatchObject({ name: 'B', priority: 7, keys: ['a'] });
  });

  it('定稿意图识别', () => {
    for (const s of [
      '差不多可以写了',
      '这章就这样吧',
      '可以写下一章了',
      '准备好了，开始写吧',
      '定稿',
    ])
      expect(looksReadyToMoveOn(s), s).toBe(true);
    for (const s of ['能写得更阴暗一点吗', '林夏的哥哥是什么样的人', '把第二段改一下'])
      expect(looksReadyToMoveOn(s), s).toBe(false);
  });
});
