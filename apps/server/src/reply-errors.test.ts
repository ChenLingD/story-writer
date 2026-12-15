import { beforeEach, describe, expect, it } from 'vitest';
import type { ConversationDTO, ProjectDTO, TurnEvent } from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';
import { createRepos } from './repo/index.ts';

describe('回复失败时说明原因（mock 模型）', () => {
  let db: ReturnType<typeof openDb>;
  let app: ReturnType<typeof createApp>;
  let pid: string;
  let cid: string;
  const call = async <T>(method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return (await res.json()) as T;
  };
  const conversation = () => call<ConversationDTO>('GET', `/api/projects/${pid}/conversation`);
  const say = async (input: string) => {
    const res = await app.request(`/api/projects/${pid}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: cid, mode: 'brainstorm', input }),
    });
    return (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
  };

  beforeEach(async () => {
    db = openDb(':memory:');
    app = createApp(db);
    await call('POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    pid = (await call<ProjectDTO>('POST', '/api/projects', { title: '雨夜旧宅' })).id;
    cid = (await conversation()).id;
  });

  it('思考时持续报进度和心跳', async () => {
    const ev = await say('模拟思考');
    const tokens = ev.flatMap((e) => (e.type === 'thinking' ? [e.tokens] : []));
    expect(tokens.length).toBeGreaterThan(2);
    expect(tokens).toEqual([...tokens].sort((a, b) => a - b));
    expect(ev.some((e) => e.type === 'ping')).toBe(true);
    expect(ev.at(-1)!.type).toBe('done');
  });

  it.each([
    ['模拟断线', '连接中途断了'],
    ['模拟空回复', '没有返回任何内容'],
  ])('%s：报错，原因跟消息存在一起，失败的空回复不再发给模型', async (input, reason) => {
    const ev = await say(input);
    expect(ev.find((e) => e.type === 'error')).toMatchObject({
      error: expect.stringContaining(reason),
    });
    const last = (await conversation()).path.at(-1)!;
    expect(last).toMatchObject({ role: 'assistant', status: 'error', content: '' });
    expect(last.parsed?.error).toContain(reason);

    const start = (await say('再来')).find((e) => e.type === 'start') as {
      assistant_message_id: string;
    };
    const snap = await call<{ segments: { kind: string; label: string }[] }>(
      'GET',
      `/api/messages/${start.assistant_message_id}/context`,
    );
    expect(snap.segments.find((s) => s.kind === 'history')!.label).toContain('1 条');
  });

  it('服务重启后，没写完的回复标成失败', async () => {
    await say('随便聊聊');
    const { conversations } = createRepos(db);
    db.sqlite
      .prepare(`UPDATE messages SET status='streaming', content='' WHERE role='assistant'`)
      .run();
    expect(conversations.recoverInterrupted()).toBe(1);
    expect(conversations.recoverInterrupted()).toBe(0);
    const last = (await conversation()).path.at(-1)!;
    expect(last.status).toBe('error');
    expect(last.parsed?.error).toContain('服务重启或关闭');
  });
});
