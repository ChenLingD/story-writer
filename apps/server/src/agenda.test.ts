import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AgendaDTO,
  AgendaEventDTO,
  AgendaItemDTO,
  ConversationDTO,
  ProjectDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';
import { AgendaRepo } from './repo/agenda.ts';

type App = ReturnType<typeof createApp>;
type Done = Extract<TurnEvent, { type: 'done' }>;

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

describe('待办：未定问题与阶段必备项（mock 模型）', () => {
  let db: ReturnType<typeof openDb>;
  let app: App;
  let project: ProjectDTO;
  let conv: ConversationDTO;
  let base: string;

  beforeEach(async () => {
    db = openDb(':memory:');
    app = createApp(db);
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    conv = await call<ConversationDTO>(app, 'GET', `/api/projects/${project.id}/conversation`);
    base = `/api/projects/${project.id}`;
  });

  it('新项目自带 5 个构思必备项，进度 0/5', async () => {
    const a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    expect(a.items.map((i) => i.title)).toEqual([
      '核心设定',
      '主角',
      '核心冲突',
      '类型与基调',
      '结局方向',
    ]);
    expect(a.items.map((i) => i.ref_no)).toEqual([1, 2, 3, 4, 5]);
    expect(a.readiness.brainstorm).toEqual({ done: 0, total: 5, ready: false });
    // 再取一次不会重复补
    expect((await call<AgendaDTO>(app, 'GET', `${base}/agenda`)).items).toHaveLength(5);
  });

  it('未决问题和必备进度每次都发给模型', async () => {
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '随便聊聊',
    });
    const start = ev.find((e) => e.type === 'start') as Extract<TurnEvent, { type: 'start' }>;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    const seg = snap.segments.find((s) => s.kind === 'agenda')!;
    expect(seg.content).toContain('构思必备项进度：0/5');
    expect(seg.content).toContain('[Q2] 主角（必备）');
  });

  const context = async (ev: TurnEvent[]) => {
    const start = ev.find((e) => e.type === 'start') as Extract<TurnEvent, { type: 'start' }>;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    return (kind: string) => snap.segments.find((s) => s.kind === kind)?.content ?? '';
  };
  const say = (input: string, mode = 'brainstorm') =>
    turn(app, project.id, { conversation_id: conv.id, mode, input });
  const list = () => call<AgendaDTO>(app, 'GET', `${base}/agenda`);

  it('AI 登记新问题；作者在对话里答过的直接关闭，可以撤销，结论注入后续上下文', async () => {
    const done = (await say('主角就是林夏吧')).at(-1) as Done;
    expect(done.message.agenda_added).toEqual([
      expect.objectContaining({ ref_no: 6, title: '林夏为什么十年没回旧宅？' }),
    ]);
    expect(done.message.agenda_closed).toEqual([
      expect.objectContaining({ ref_no: 2, title: '主角', status: 'decided' }),
    ]);
    let a = await list();
    const q2 = a.items.find((i) => i.ref_no === 2)!;
    expect(q2).toMatchObject({ status: 'decided', resolved_message_id: done.message.id });
    expect(a.readiness.brainstorm).toMatchObject({ done: 1, total: 5 });
    expect(a.pending_proposals).toHaveLength(0);

    // 撤销：回到待定，消息上不再显示
    await call(app, 'PUT', `${base}/agenda/${q2.id}`, { status: 'open' });
    a = await list();
    expect(a.items.find((i) => i.ref_no === 2)!.status).toBe('open');
    const c = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    expect(c.path.at(-1)!.agenda_closed).toBeUndefined();

    // 作者自己写了结论后，模型再提也不会覆盖；同名的新问题不重复登记
    await call(app, 'PUT', `${base}/agenda/${q2.id}`, {
      status: 'decided',
      resolution: '主角林夏，30 岁，回旧宅找哥哥。',
    });
    const ev2 = await say('再聊聊主角');
    const done2 = ev2.at(-1) as Done;
    expect(done2.message.agenda_added).toBeUndefined();
    expect(done2.message.agenda_closed).toBeUndefined();
    expect((await context(ev2))('decisions')).toContain('[Q2] 主角：主角林夏，30 岁');
    expect((await list()).items.find((i) => i.ref_no === 2)!.resolution).toContain('30 岁');
    const events = await call<AgendaEventDTO[]>(app, 'GET', `${base}/agenda/${q2.id}/events`);
    expect(events.map((e) => e.action)).toEqual(['created', 'decided', 'reopened', 'decided']);
  });

  it('在待办页回答后，下一条消息会明确告诉模型（大纲模式也一样），只提醒一次', async () => {
    await say('随便聊聊');
    const { items } = await list();
    await call(app, 'PUT', `${base}/agenda/${items[2]!.id}`, {
      status: 'decided',
      resolution: '兄妹之间的秘密。',
    });
    await call(app, 'PUT', `${base}/agenda/${items[4]!.id}`, { status: 'dropped' });
    const ctx = await context(await say('问题我都回了，看看还有什么问题', 'outline'));
    expect(ctx('agenda_answers')).toBe(
      '[Q3] 核心冲突：兄妹之间的秘密。\n[Q5] 结局方向：先不定，不用再问',
    );
    expect(ctx('task')).toContain('先到【已定结论】里找答案');
    const next = await context(await say('继续', 'outline'));
    expect(next('agenda_answers')).toBe('');
    expect(next('decisions')).toContain('兄妹之间的秘密');
  });

  it('模型写得不规范也能处理：漏编号按标题对上，坏的一项不连累其他项，答过的不再登记', async () => {
    const done = (await say('随便聊聊')).at(-1) as Done;
    const agenda = new AgendaRepo(db.sqlite);
    const apply = (v: unknown) => agenda.applyBlock(project.id, done.message.id, v);
    const status = () =>
      Object.fromEntries(agenda.list(project.id).map((i) => [i.ref_no, i.status]));
    apply({
      add: [
        { title: '第一盏灯' },
        { title: '' },
        { title: '海上结局（Q1/Q2 合并）' },
        { title: '灯塔的作息' },
      ],
    });
    expect(status()).toMatchObject({ 6: 'open', 7: 'open', 8: 'open' });
    apply({
      resolve: [
        { title: '第一盏灯', detail: '漏写 resolution' },
        { title: '海上结局', resolution: '选 A' },
        { ref: 'Q1/Q2', resolution: '一起定下' },
        { ref: 'Q99', resolution: '不存在的编号' },
      ],
      drop: ['Q8', { title: '核心冲突', reason: '和 Q1 重复' }],
      add: [{ title: '海上结局' }, { title: '灯塔的作息？' }],
    });
    expect(status()).toEqual({
      1: 'decided',
      2: 'decided',
      3: 'dropped',
      4: 'open',
      5: 'open',
      6: 'open',
      7: 'decided',
      8: 'dropped',
    });
  });

  it('手动添加、决定、跳过、重新打开；必备项全部关闭后 ready', async () => {
    const q = await call<AgendaItemDTO>(app, 'POST', `${base}/agenda`, {
      title: '要不要写第二条时间线？',
    });
    expect(q).toMatchObject({ ref_no: 6, source: 'manual', status: 'open' });
    await call(app, 'PUT', `${base}/agenda/${q.id}`, { status: 'dropped' });
    await call(app, 'PUT', `${base}/agenda/${q.id}`, { status: 'open' });
    const events = await call<AgendaEventDTO[]>(app, 'GET', `${base}/agenda/${q.id}/events`);
    expect(events.map((e) => e.action)).toEqual(['created', 'dropped', 'reopened']);
    // 普通问题可以删除
    await call(app, 'DELETE', `${base}/agenda/${q.id}`);

    let a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    for (const i of a.items.filter((x) => x.required)) {
      // 必备项删除 = 跳过
      if (i.ref_no === 5) await call(app, 'DELETE', `${base}/agenda/${i.id}`);
      else
        await call(app, 'PUT', `${base}/agenda/${i.id}`, {
          status: 'decided',
          resolution: `${i.title}已定`,
        });
    }
    a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    expect(a.items).toHaveLength(5);
    expect(a.items.find((i) => i.ref_no === 5)!.status).toBe('dropped');
    expect(a.readiness.brainstorm).toEqual({ done: 5, total: 5, ready: true });

    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '还有什么要定的吗',
    });
    const start = ev.find((e) => e.type === 'start') as Extract<TurnEvent, { type: 'start' }>;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    expect(snap.segments.find((s) => s.kind === 'agenda')?.content).toContain(
      '构思必备项已全部确定（5/5）',
    );
  });

  it('旧版本留下的待确认结论仍然可以确认或忽略', async () => {
    const done = (await say('随便聊聊')).at(-1) as Done;
    const { items } = await list();
    const add = (id: string, target: string) =>
      db.sqlite
        .prepare(
          `INSERT INTO proposals (id, project_id, message_id, op, kind, target_id, payload, created_at)
           VALUES (?, ?, ?, 'update', 'agenda', ?, '{"resolution":"旧结论"}', '2026-01-01')`,
        )
        .run(id, project.id, done.message.id, target);
    add('old-1', items[0]!.id);
    add('old-2', items[1]!.id);
    await call(app, 'POST', `${base}/proposals/old-1/accept`);
    await call(app, 'POST', `${base}/proposals/old-2/reject`);
    const a = await list();
    expect(a.items[0]).toMatchObject({ status: 'decided', resolution: '旧结论' });
    expect(a.items[1]!.status).toBe('open');
    // 已有卡片显示，不重复列出
    const c = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    expect(c.path.at(-1)!.agenda_closed).toBeUndefined();
  });
});
