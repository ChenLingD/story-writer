import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AgendaDTO,
  AgendaEventDTO,
  AgendaItemDTO,
  ConversationDTO,
  ProjectDTO,
  ProposalDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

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
  let app: App;
  let project: ProjectDTO;
  let conv: ConversationDTO;
  let base: string;

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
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

  it('AI 登记新问题 + 提议结论 → 作者确认后关闭，历史可查，结论注入后续上下文', async () => {
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '主角就是林夏吧',
    });
    const done = ev.at(-1) as Done;
    // 新问题直接登记，并挂在消息上
    expect(done.message.agenda_added).toEqual([
      expect.objectContaining({ ref_no: 6, title: '林夏为什么十年没回旧宅？' }),
    ]);
    // 结论是待确认提议，确认前必备项仍未关闭
    const p = done.message.proposals!.find((x) => x.kind === 'agenda')!;
    expect(p.payload).toMatchObject({ ref_no: 2, title: '主角' });
    let a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    expect(a.items.find((i) => i.ref_no === 2)!.status).toBe('open');
    expect(a.pending_proposals.map((x) => x.id)).toContain(p.id);

    // 作者改一下结论再确认
    await call(app, 'POST', `${base}/proposals/${p.id}/accept`, {
      payload: { resolution: '主角林夏，30 岁，回旧宅找哥哥。' },
    });
    a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    const q2 = a.items.find((i) => i.ref_no === 2)!;
    expect(q2).toMatchObject({ status: 'decided', resolution: '主角林夏，30 岁，回旧宅找哥哥。' });
    expect(q2.resolved_message_id).toBe(done.message.id);
    expect(a.readiness.brainstorm).toMatchObject({ done: 1, total: 5 });
    expect(a.pending_proposals).toHaveLength(0);

    const events = await call<AgendaEventDTO[]>(app, 'GET', `${base}/agenda/${q2.id}/events`);
    expect(events.map((e) => e.action)).toEqual(['created', 'decided']);

    // 同一个问题已关闭，模型再提议也不会生成卡片；新问题同名不重复
    const ev2 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '再聊聊主角',
    });
    const done2 = ev2.at(-1) as Done;
    expect(done2.message.proposals ?? []).toHaveLength(0);
    expect(done2.message.agenda_added ?? []).toHaveLength(0);

    // 写作时也带着已定结论
    const start = ev2.find((e) => e.type === 'start') as Extract<TurnEvent, { type: 'start' }>;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    expect(snap.segments.find((s) => s.kind === 'decisions')?.content).toContain(
      '[Q2] 主角：主角林夏，30 岁',
    );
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

  it('结论提议可以忽略，问题保持未决', async () => {
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '主角是谁好呢',
    });
    const p = (ev.at(-1) as Done).message.proposals!.find(
      (x: ProposalDTO) => x.kind === 'agenda',
    )!;
    await call(app, 'POST', `${base}/proposals/${p.id}/reject`);
    const a = await call<AgendaDTO>(app, 'GET', `${base}/agenda`);
    expect(a.items.find((i) => i.ref_no === 2)!.status).toBe('open');
  });
});
