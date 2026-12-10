import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BranchDTO,
  ChapterDTO,
  ChapterVersionDTO,
  ConversationDTO,
  OutlineDTO,
  ProjectDTO,
} from '@sw/shared';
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

describe('M3 故事线', () => {
  let app: App;
  let project: ProjectDTO;
  let base: string;
  let ch1: ChapterDTO;

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    base = `/api/projects/${project.id}`;
    await call(app, 'PUT', `${base}/outline`, { logline: '原来的梗概', chapters: [] });
    ch1 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, { content: '原线正文。' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/beats`, {
      beats: [{ text: '林夏回家' }],
      confirmed: true,
    });
  });

  const content = (cid: string) =>
    call<ChapterVersionDTO>(app, 'GET', `${base}/chapters/${cid}/content`);
  const chapters = () => call<ChapterDTO[]>(app, 'GET', `${base}/chapters`);

  it('分出新线后改写不影响原线，可以来回切换', async () => {
    const list = await call<BranchDTO[]>(app, 'POST', `${base}/branches`, {
      name: '林夏没回来',
      chapter_id: ch1.id,
    });
    expect(list.map((b) => [b.name, b.current])).toEqual([
      ['主线', false],
      ['林夏没回来', true],
    ]);
    const alt = list[1]!;
    expect(alt.parent_name).toBe('主线');
    expect(alt.fork_point).toEqual({ chapter_id: ch1.id, chapter_title: '归来' });

    // 新线继承正文、节拍、大纲
    expect((await content(ch1.id)).content).toBe('原线正文。');
    expect(
      (await call<{ confirmed: boolean }>(app, 'GET', `${base}/chapters/${ch1.id}/beats`))
        .confirmed,
    ).toBe(true);

    // 新线上改写、改大纲、加章节、定状态
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, { content: '新线正文。' });
    await call(app, 'PUT', `${base}/outline`, { logline: '新线梗概', chapters: [] });
    const ch2 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '新线第二章' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}`, { status: 'final' });
    expect((await chapters()).map((c) => [c.title, c.status])).toEqual([
      ['归来', 'final'],
      ['新线第二章', 'empty'],
    ]);

    // 切回主线：都是原样
    const main = list[0]!;
    await call(app, 'POST', `${base}/branches/${main.id}/switch`);
    expect((await content(ch1.id)).content).toBe('原线正文。');
    expect((await call<OutlineDTO>(app, 'GET', `${base}/outline`)).data.logline).toBe('原来的梗概');
    expect((await chapters()).map((c) => [c.title, c.status])).toEqual([['归来', 'draft']]);

    // 版本历史标出每个版本属于哪条线
    const versions = await call<ChapterVersionDTO[]>(
      app,
      'GET',
      `${base}/chapters/${ch1.id}/versions`,
    );
    expect(versions.map((v) => v.branches)).toEqual([['林夏没回来'], ['主线']]);

    // 再切回新线
    await call(app, 'POST', `${base}/branches/${alt.id}/switch`);
    expect((await content(ch1.id)).content).toBe('新线正文。');
    expect((await chapters()).map((c) => c.id)).toContain(ch2.id);
  });

  it('新线带着当前对话路径，之后各聊各的', async () => {
    const conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    const res = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conv.id, mode: 'brainstorm', input: '你好' }),
    });
    expect((await res.text()).includes('"type":"done"')).toBe(true);

    await call(app, 'POST', `${base}/branches`, { name: '支线' });
    const conv2 = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    expect(conv2.id).not.toBe(conv.id);
    expect(conv2.path).toHaveLength(2);
    expect(conv2.path[0]!.content).toBe('你好');

    // 在新线继续聊，不影响原线
    const ev = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conv2.id, mode: 'brainstorm', input: '新线的话' }),
    });
    await ev.text();
    const branches = await call<BranchDTO[]>(app, 'GET', `${base}/branches`);
    await call(app, 'POST', `${base}/branches/${branches[0]!.id}/switch`);
    const back = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    expect(back.id).toBe(conv.id);
    expect(back.path).toHaveLength(2);
  });

  it('改名、删除：不能删当前线；删除后只属于它的章节一起删掉', async () => {
    let list = await call<BranchDTO[]>(app, 'POST', `${base}/branches`, { name: '支线' });
    const alt = list[1]!;
    const only = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '支线独有' });
    await expect(call(app, 'DELETE', `${base}/branches/${alt.id}`)).rejects.toThrow(/409/);
    list = await call<BranchDTO[]>(app, 'PUT', `${base}/branches/${alt.id}`, { name: '支线 B' });
    expect(list[1]!.name).toBe('支线 B');
    expect(list[1]!.chapter_count).toBe(2);

    await call(app, 'POST', `${base}/branches/${list[0]!.id}/switch`);
    list = await call<BranchDTO[]>(app, 'DELETE', `${base}/branches/${alt.id}`);
    expect(list.map((b) => b.name)).toEqual(['主线']);
    expect((await chapters()).map((c) => c.id)).toEqual([ch1.id]);
    await expect(call(app, 'GET', `${base}/chapters/${only.id}/content`)).rejects.toThrow(/404/);
  });
});
