import { beforeEach, describe, expect, it } from 'vitest';
import type { ChapterDTO, ConversationDTO, ProjectDTO, ProviderDTO, TurnEvent } from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

type App = ReturnType<typeof createApp>;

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
  const text = await res.text();
  return text
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
}

describe('M1 写作闭环（mock 模型）', () => {
  let app: App;
  let project: ProjectDTO;
  let conv: ConversationDTO;

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call<ProviderDTO>(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      api_key: 'sk-test-1234567890',
      default_model: 'mock-writer',
    });
    project = await call<ProjectDTO>(app, 'POST', '/api/projects', {
      title: '雨夜旧宅',
      default_pace: 'planned',
    });
    conv = await call<ConversationDTO>(app, 'GET', `/api/projects/${project.id}/conversation`);
  });

  it('新项目默认直接写，不用先确认节拍', async () => {
    const p = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '默认' });
    expect(p.default_pace).toBe('quick');
  });

  it('新建项目时写的构思（简介）每次都发给模型', async () => {
    const p = await call<ProjectDTO>(app, 'POST', '/api/projects', {
      title: '时间当铺',
      description: '一家可以典当时间的旧铺子。',
    });
    const c = await call<ConversationDTO>(app, 'GET', `/api/projects/${p.id}/conversation`);
    const ev = await turn(app, p.id, {
      conversation_id: c.id,
      mode: 'brainstorm',
      input: '你看到我的构思了吗',
    });
    const start = ev.find((e) => e.type === 'start') as Extract<TurnEvent, { type: 'start' }>;
    const snap = await call<{ segments: { kind: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    expect(snap.segments.find((s) => s.kind === 'premise')?.content).toContain('典当时间');
  });

  it('API key 不会明文返回', async () => {
    const list = await call<ProviderDTO[]>(app, 'GET', '/api/providers');
    expect(JSON.stringify(list)).not.toContain('sk-test-1234567890');
    expect(list[0]!.api_key_masked).toBe('sk-****7890');
  });

  it('构思 → 大纲 → 章节 → 节拍 → 写作', async () => {
    // 构思
    let ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '我想写一个雨夜回到旧宅的故事',
    });
    expect(ev.map((e) => e.type)).toContain('delta');
    expect(ev.at(-1)).toMatchObject({ type: 'done' });

    // 大纲：结构化块被解析
    ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'outline',
      input: '整理大纲',
    });
    const done = ev.at(-1) as Extract<TurnEvent, { type: 'done' }>;
    const block = done.message.parsed!.blocks[0]!;
    expect(block.kind).toBe('outline');
    await call(app, 'PUT', `/api/projects/${project.id}/outline`, block.value);

    // 从大纲建章节
    const chapters = await call<ChapterDTO[]>(
      app,
      'POST',
      `/api/projects/${project.id}/chapters/from-outline`,
    );
    expect(chapters.map((c) => c.title)).toEqual(['归来', '阁楼', '照片']);
    const ch1 = chapters[0]!;

    // 未确认节拍时不能写
    ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch1.id,
    });
    expect(ev.at(-1)).toMatchObject({ type: 'error' });

    // 节拍
    ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'beats',
      chapter_id: ch1.id,
    });
    const beats = (ev.at(-1) as Extract<TurnEvent, { type: 'done' }>).message.parsed!.blocks[0]!
      .value;
    await call(app, 'PUT', `/api/projects/${project.id}/chapters/${ch1.id}/beats`, {
      beats,
      confirmed: true,
    });

    // 写作：正文流式进入章节并保存为 AI 版本
    ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch1.id,
    });
    expect(ev.some((e) => e.type === 'chapter_delta')).toBe(true);
    const content = await call<{ content: string; source: string }>(
      app,
      'GET',
      `/api/projects/${project.id}/chapters/${ch1.id}/content`,
    );
    expect(content.content).toContain('雨还没有停');
    expect(content.source).toBe('ai');

    const list = await call<ChapterDTO[]>(app, 'GET', `/api/projects/${project.id}/chapters`);
    expect(list[0]).toMatchObject({ status: 'draft', beats_confirmed: true });
    expect(list[0]!.word_count).toBeGreaterThan(20);

    // 写作消息的上下文里有节拍和大纲
    const ctx = ev.find((e) => e.type === 'context') as Extract<TurnEvent, { type: 'context' }>;
    expect(ctx.segments.map((s) => s.kind)).toEqual(
      expect.arrayContaining(['beats', 'outline', 'history']),
    );
  });

  it('快速节奏可以不确认节拍直接写', async () => {
    const ch = await call<ChapterDTO>(app, 'POST', `/api/projects/${project.id}/chapters`, {
      title: '试写',
    });
    await call(app, 'PUT', `/api/projects/${project.id}/chapters/${ch.id}`, { pace: 'quick' });
    const ev = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'write',
      chapter_id: ch.id,
    });
    expect(ev.at(-1)).toMatchObject({ type: 'done' });
  });

  it('连续手动编辑合并为一个版本，AI 写入后新开版本，恢复不丢历史', async () => {
    const ch = await call<ChapterDTO>(app, 'POST', `/api/projects/${project.id}/chapters`, {
      title: 'x',
    });
    const base = `/api/projects/${project.id}/chapters/${ch.id}`;
    const v1 = await call<{ id: string }>(app, 'PUT', `${base}/content`, { content: '第一稿' });
    const v2 = await call<{ id: string }>(app, 'PUT', `${base}/content`, { content: '第一稿改' });
    expect(v2.id).toBe(v1.id);
    await call(app, 'PUT', base, { pace: 'quick' });
    await turn(app, project.id, { conversation_id: conv.id, mode: 'write', chapter_id: ch.id });
    const v3 = await call<{ id: string }>(app, 'PUT', `${base}/content`, { content: '手改 AI 稿' });
    expect(v3.id).not.toBe(v1.id);
    const restored = await call<{ content: string; source: string }>(
      app,
      'POST',
      `${base}/versions/${v1.id}/restore`,
    );
    expect(restored).toMatchObject({ content: '第一稿改', source: 'restore' });
    const versions = await call<unknown[]>(app, 'GET', `${base}/versions`);
    expect(versions).toHaveLength(4);
  });

  it('重新生成产生兄弟分支，可以切换', async () => {
    const ev1 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      input: '你好',
    });
    const start = ev1[0] as Extract<TurnEvent, { type: 'start' }>;
    const ev2 = await turn(app, project.id, {
      conversation_id: conv.id,
      mode: 'brainstorm',
      parent_id: start.user_message_id,
      regenerate: true,
    });
    const msg2 = (ev2.at(-1) as Extract<TurnEvent, { type: 'done' }>).message;
    expect(msg2.sibling_ids).toHaveLength(2);
    const switched = await call<ConversationDTO>(
      app,
      'POST',
      `/api/conversations/${conv.id}/switch`,
      {
        message_id: start.assistant_message_id,
      },
    );
    expect(switched.active_leaf_id).toBe(start.assistant_message_id);
    expect(switched.path).toHaveLength(2);
  });

  it('提示词模板可修改与重置', async () => {
    type P = { key: string; is_custom: boolean; content: string }[];
    await call(app, 'PUT', '/api/prompts/mode.brainstorm', { content: '自定义' });
    let list = await call<P>(app, 'GET', '/api/prompts');
    expect(list.find((p) => p.key === 'mode.brainstorm')).toMatchObject({
      is_custom: true,
      content: '自定义',
    });
    list = await call<P>(app, 'DELETE', '/api/prompts/mode.brainstorm');
    expect(list.find((p) => p.key === 'mode.brainstorm')?.is_custom).toBe(false);
  });

  it('内置提示词不含说教或警告类措辞（ADR-0004）', async () => {
    const list = await call<{ content: string }[]>(app, 'GET', '/api/prompts');
    const all = list.map((p) => p.content).join('\n');
    for (const w of ['警告', '免责', '道德', '不当', '敏感', '请注意', '违规'])
      expect(all).not.toContain(w);
  });
});
