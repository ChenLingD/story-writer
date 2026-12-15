import OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import { describeLLMError, isDropped } from './errors.ts';

describe('describeLLMError', () => {
  it('网络超时给出中文提示和下一步', () => {
    const msg = describeLLMError(new OpenAI.APIConnectionTimeoutError());
    expect(msg).toContain('超时');
    expect(msg).toContain('重新生成');
  });

  it('401 / 402 提示检查 key 或余额', () => {
    const e401 = OpenAI.APIError.generate(401, { message: 'bad key' }, 'bad key', new Headers());
    const e402 = OpenAI.APIError.generate(402, { message: 'no money' }, 'no money', new Headers());
    expect(describeLLMError(e401)).toContain('API key');
    expect(describeLLMError(e402)).toContain('余额');
  });

  it('中途断线：不把 terminated 直接丢给用户', () => {
    const e = new TypeError('terminated', {
      cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }),
    });
    expect(isDropped(e)).toBe(true);
    expect(describeLLMError(e)).toContain('连接中途断了');
    expect(isDropped(new DOMException('aborted', 'AbortError'))).toBe(false);
    expect(isDropped(new Error('boom'))).toBe(false);
  });

  it('其他错误保持原文', () => {
    expect(describeLLMError(new Error('boom'))).toBe('boom');
  });
});
