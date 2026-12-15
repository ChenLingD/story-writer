import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TurnEvent, TurnRequest } from '@sw/shared';
import { streamTurn } from './api.ts';

const req = { mode: 'brainstorm', input: 'x' } as unknown as TurnRequest;
const encode = (e: object) => new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`);

/** 假的服务端：send 推事件，close 断开；被取消时像浏览器一样抛 AbortError */
function fakeServer() {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
    init.signal!.addEventListener('abort', () =>
      ctrl.error(new DOMException('aborted', 'AbortError')),
    );
    return Promise.resolve(new Response(body));
  });
  return { send: (e: object) => ctrl.enqueue(encode(e)), close: () => ctrl.close() };
}

describe('等待 AI 回复时断线', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const start = (signal = new AbortController().signal) => {
    const events: TurnEvent[] = [];
    const result = streamTurn('p', req, (e) => events.push(e), signal).then(
      () => 'ok',
      (e: Error) => e.message,
    );
    return { events, result };
  };

  it('什么都收不到：20 秒左右报错，不会一直等', async () => {
    fakeServer();
    const { result } = start();
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await result).toContain('连接断了');
  });

  it('有心跳就一直等，正常结束不报错', async () => {
    const s = fakeServer();
    const { result, events } = start();
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(2000);
      s.send({ type: 'ping' });
    }
    s.send({ type: 'done', message: {} });
    s.close();
    await vi.advanceTimersByTimeAsync(10);
    expect(await result).toBe('ok');
    expect(events.at(-1)!.type).toBe('done');
  });

  it('没写完连接就关了（服务重启）：报错', async () => {
    const s = fakeServer();
    const { result } = start();
    await vi.advanceTimersByTimeAsync(10);
    s.send({ type: 'delta', text: '写到一' });
    s.close();
    await vi.advanceTimersByTimeAsync(10);
    expect(await result).toContain('连接断了');
  });
});
