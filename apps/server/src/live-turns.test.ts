import type { ConversationDTO, ProjectDTO, TurnEvent } from '@sw/shared';
import { expect, test } from 'vitest';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

const app = createApp(openDb(':memory:'));
const send = (path: string, body?: unknown, signal?: AbortSignal) =>
  app.request(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal,
  });
const events = async (res: Response) =>
  [...(await res.text()).matchAll(/data: (.*)/g)].map((m) => JSON.parse(m[1]!) as TurnEvent);

async function setup() {
  await send('/providers', {
    name: 'Mock',
    base_url: 'mock://local',
    default_model: 'mock-writer',
  });
  const p = (await (await send('/projects', { title: 't' })).json()) as ProjectDTO;
  const conversation = async () =>
    (await (await app.request(`/api/projects/${p.id}/conversation`)).json()) as ConversationDTO;
  const conv = await conversation();
  const start = (input: string) =>
    send(`/projects/${p.id}/turns`, { conversation_id: conv.id, mode: 'brainstorm', input });
  return { p, conversation, start };
}

test('关掉网页后继续生成：重新打开能接上，写完照样存下来', async () => {
  const { p, conversation, start } = await setup();
  const first = await start('模拟思考一下');
  const reader = first.body!.getReader();
  await reader.read();
  await reader.cancel(); // 关网页

  const live = await app.request(`/api/projects/${p.id}/turns/live`);
  expect(live.status).toBe(200);
  const got = await events(live);
  expect(got[0]).toMatchObject({ type: 'resume', mode: 'brainstorm', append: false });
  const text = got.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('');
  const done = got.find((e) => e.type === 'done');
  expect(done?.type === 'done' && done.message.content).toBe(text);

  const last = (await conversation()).path.at(-1)!;
  expect(last).toMatchObject({ role: 'assistant', status: 'done', content: text });
  expect((await app.request(`/api/projects/${p.id}/turns/live`)).status).toBe(204);
});

test('点停止才会停：没有网页在看也能停下', async () => {
  const { p, conversation, start } = await setup();
  const first = await start('模拟思考一下');
  const reader = first.body!.getReader();
  await reader.read();
  await reader.cancel();
  expect(await (await send(`/projects/${p.id}/turns/stop`)).json()).toEqual({ stopped: 1 });
  await expect.poll(async () => (await conversation()).path.at(-1)!.status).toBe('stopped');
  expect((await app.request(`/api/projects/${p.id}/turns/live`)).status).toBe(204);
});
