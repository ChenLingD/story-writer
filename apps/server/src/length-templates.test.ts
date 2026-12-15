import { beforeEach, describe, expect, it } from 'vitest';
import type {
  ChapterDTO,
  ConversationDTO,
  CustomTemplateDTO,
  ProjectDTO,
  TemplatePolishDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

// 模拟模型按字数逐块输出，写几千字要几秒
describe('篇幅与自己的模板', { timeout: 30_000 }, () => {
  let app: ReturnType<typeof createApp>;
  let p: ProjectDTO;
  let conv: ConversationDTO;
  let ch: ChapterDTO;

  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const call = async <T>(method: string, path: string, body?: unknown) => {
    const res = await send(method, path, body);
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text}`);
    return (text ? JSON.parse(text) : null) as T;
  };
  const turn = async (body: object) => {
    const res = await send('POST', `/api/projects/${p.id}/turns`, {
      conversation_id: conv.id,
      parent_id: null,
      ...body,
    });
    return (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
  };
  const chapter = async () =>
    (await call<ChapterDTO[]>('GET', `/api/projects/${p.id}/chapters`)).find(
      (c) => c.id === ch.id,
    )!;
  /** 这次请求实际发给 AI 的内容 */
  const sent = async (ev: TurnEvent[]) => {
    const start = ev.find((e) => e.type === 'start')!;
    return JSON.stringify(await call('GET', `/api/messages/${start.assistant_message_id}/context`));
  };

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call('POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    p = await call('POST', '/api/projects', { title: '雨夜', chapter_words: 3000 });
    conv = await call('GET', `/api/projects/${p.id}/conversation`);
    ch = await call('POST', `/api/projects/${p.id}/chapters`, { title: '归来' });
  });

  it('直接写：不需要确认节拍，长章节分几次写到目标字数', async () => {
    const ev = await turn({
      mode: 'write',
      write_action: 'direct',
      input: '写第1章',
      chapter_id: ch.id,
    });
    expect(ev.find((e) => e.type === 'error')).toBeUndefined();
    const n = (await chapter()).word_count;
    expect(n).toBeGreaterThan(2400);
    expect(n).toBeLessThan(3900);
  });

  it('本章字数和全书合计分开写，规划节拍时不会混淆', async () => {
    await call('PUT', `/api/projects/${p.id}`, { target_words: 12000 });
    const other = await call<ChapterDTO>('POST', `/api/projects/${p.id}/chapters`, { title: '二' });
    const put = (id: string, n: number) =>
      call('PUT', `/api/projects/${p.id}/chapters/${id}/content`, { content: '雨'.repeat(n) });
    await put(ch.id, 394);
    await put(other.id, 785);
    const s = await sent(await turn({ mode: 'beats', input: '', chapter_id: ch.id }));
    expect(s).toContain('全书各章合计已写 1179 个中文字');
    expect(s).toContain('当前是第1章：目标约 3000 个中文字，现有正文 394 个中文字');
  });

  it('长度单位随项目：中文字或英文单词，写清楚后发给模型', async () => {
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}`, { target_words: 300 });
    const go = async () =>
      sent(await turn({ mode: 'write', write_action: 'direct', input: '写', chapter_id: ch.id }));
    expect(p.length_unit).toBe('zh');
    expect(await go()).toContain('约 300 个中文字');
    await call('PUT', `/api/projects/${p.id}`, { length_unit: 'en' });
    const s = await go();
    expect(s).toContain('约 300 个英文单词');
    expect(s).toContain('正文用英文写');
    expect(s).not.toContain('个中文字');
  });

  it('单章目标优先于项目的每章字数', async () => {
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}`, { target_words: 1000 });
    await turn({ mode: 'write', write_action: 'direct', input: '写', chapter_id: ch.id });
    expect((await chapter()).word_count).toBeLessThan(1500);
  });

  it('定稿后重写：回到草稿，不会顶着旧的定稿标记', async () => {
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}/content`, { content: '旧正文。' });
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}`, { status: 'final' });
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}/content`, {
      content: '从对话放进来的新正文。',
      source: 'chat',
    });
    expect((await chapter()).status).toBe('draft');
  });

  it('AI 润色模板：返回理解和新内容，不保存；重新生成换写法；失败说明原因', async () => {
    const polish = (body: object) =>
      call<TemplatePolishDTO>('POST', '/api/templates/polish', { mode: 'write', ...body });
    const a = await polish({ content: '悬疑一点' });
    expect(a.understanding).toBeTruthy();
    expect(a.content).toContain('悬疑一点');
    expect(a.changes).toHaveLength(1);
    const b = await polish({ content: '悬疑一点', previous: a.content });
    expect(b.content).not.toBe(a.content);
    expect(await call('GET', '/api/templates')).toEqual([]);
    await expect(polish({ content: '  ' })).rejects.toThrow('先写几句');
    await expect(polish({ content: '模拟失败' })).rejects.toThrow('没有按格式返回润色后的模板');
    // 原文里的 {{chapter_no}} 保留；AI 编出来的变量不接受
    expect((await polish({ content: '读第{{chapter_no}}章' })).content).toContain('{{chapter_no}}');
  });

  it('自动附加的模板每次都带上；按钮模板只在点的时候带上；停用的不带', async () => {
    await call('PUT', `/api/projects/${p.id}/chapters/${ch.id}`, { target_words: 300 });
    const add = (o: object) =>
      call<CustomTemplateDTO>('POST', '/api/templates', { mode: 'write', ...o });
    await add({ name: '短句', usage: 'always', content: '《{{title}}》全部用短句。' });
    const btn = await add({ name: '加雨', usage: 'button', content: '多写雨声。' });
    const off = await add({ name: '停', usage: 'always', content: '不该出现', enabled: false });

    const go = (extra: object = {}) =>
      turn({
        mode: 'write',
        write_action: 'direct',
        input: '写',
        chapter_id: ch.id,
        ...extra,
      });
    let s = await sent(await go());
    expect(s).toContain('《雨夜》全部用短句');
    expect(s).not.toContain('多写雨声');
    expect(s).not.toContain('不该出现');

    s = await sent(await go({ template_id: btn.id }));
    expect(s).toContain('多写雨声');

    await call('PUT', `/api/templates/${off.id}`, { ...off, enabled: true, content: '现在出现' });
    await call('DELETE', `/api/templates/${btn.id}`);
    expect(await call<CustomTemplateDTO[]>('GET', '/api/templates')).toHaveLength(2);
  });
});
