import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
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
