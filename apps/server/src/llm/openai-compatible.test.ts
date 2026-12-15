import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { Repos } from '../repo/index.ts';
import { callModel } from '../harness/extract-util.ts';
import { describeLLMError } from './errors.ts';
import { OpenAICompatibleProvider } from './openai-compatible.ts';

describe('输出上限', () => {
  let close = () => {};
  afterEach(() => close());

  /** 只接受 max_tokens ≤ limit 的假服务，记下每次收到的值 */
  const serve = async (limit: number) => {
    const seen: number[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        const max = (JSON.parse(body) as { max_tokens: number }).max_tokens;
        seen.push(max);
        if (max > limit) {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: { message: `max_tokens must be <= ${limit}` } }));
          return;
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunk = { choices: [{ index: 0, delta: { content: '好' }, finish_reason: 'stop' }] };
        res.end(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => server.close();
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { seen, provider: new OpenAICompatibleProvider(url, 'k') };
  };
  const run = async (p: OpenAICompatibleProvider, max_tokens?: number) => {
    let out = '';
    for await (const t of p.stream([{ role: 'user', content: 'x' }], { model: 'm', max_tokens }))
      out += t;
    return out;
  };

  it('默认上限被拒绝时自动换小一点再发', async () => {
    const { seen, provider } = await serve(8192);
    expect(await run(provider)).toBe('好');
    expect(seen).toEqual([32768, 8192]);
  });

  it('用户自己设的上限不改，原样报错', async () => {
    const { seen, provider } = await serve(8192);
    await expect(run(provider, 20000)).rejects.toThrow('max_tokens');
    expect(seen).toEqual([20000]);
  });
});

describe('输出到一半断线', () => {
  let close = () => {};
  afterEach(() => close());

  /** 前 drops 次写到一半就断开 */
  const serve = async (drops: number) => {
    let hits = 0;
    const server = createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        const send = (content: string) =>
          res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        send('```sw:x\n{"a"');
        if (++hits <= drops) {
          setTimeout(() => res.destroy(), 30);
          return;
        }
        send(': 1}\n```');
        res.end('data: [DONE]\n\n');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => server.close();
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const client = new OpenAICompatibleProvider(url, 'k');
    const repos = { providers: { resolve: () => ({ client, model: 'm', params: {} }) } };
    return {
      run: () => callModel(repos as unknown as Repos, 's', undefined, 'x'),
      hits: () => hits,
    };
  };

  it('自动重来一次，不留下半截内容', async () => {
    const s = await serve(1);
    expect((await s.run()).value).toEqual({ a: 1 });
    expect(s.hits()).toBe(2);
  });

  it('还断就停下，说明原因', async () => {
    const s = await serve(9);
    const e: unknown = await s.run().catch((x: unknown) => x);
    expect(describeLLMError(e)).toContain('连接中途断了');
    expect(s.hits()).toBe(2);
  });
});

describe('等待回应', () => {
  let close = () => {};
  afterEach(() => close());

  /** 先发两段思考，再按 hang 决定卡住还是写完 */
  const serve = async (hang: boolean) => {
    const server = createServer((req, res) => {
      req.resume();
      const send = (delta: object) =>
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      send({ reasoning_content: '先想' });
      send({ reasoning: '一想' });
      if (hang) return;
      send({ content: '好' });
      res.end('data: [DONE]\n\n');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => {
      server.closeAllConnections();
      server.close();
    };
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const provider = new OpenAICompatibleProvider(url, 'k', 200);
    return async () => {
      let out = '';
      let thought = '';
      const onThinking = (t: string) => void (thought += t);
      for await (const t of provider.stream([{ role: 'user', content: 'x' }], {
        model: 'm',
        onThinking,
      }))
        out += t;
      return { out, thought };
    };
  };

  it('思考内容单独回调，不混进正文', async () => {
    expect(await (await serve(false))()).toEqual({ out: '好', thought: '先想一想' });
  });

  it('太久没有新内容就停下，说明原因', async () => {
    const run = await serve(true);
    await expect(run()).rejects.toThrow('AI 一直没有新内容');
  });
});
