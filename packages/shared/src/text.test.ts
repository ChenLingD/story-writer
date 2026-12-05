import { describe, expect, it } from 'vitest';
import { countWords, estimateTokens, tailText } from './text.ts';

describe('text utils', () => {
  it('counts CJK characters and latin words', () => {
    expect(countWords('雨还没停。')).toBe(4);
    expect(countWords('Hello world 你好')).toBe(4);
  });

  it('estimates tokens', () => {
    expect(estimateTokens('你好')).toBe(2);
    expect(estimateTokens('abcdefgh')).toBe(2);
  });

  it('takes tail from a paragraph boundary', () => {
    const text = 'a'.repeat(100) + '\n第二段内容';
    expect(tailText(text, 10)).toBe('第二段内容');
    expect(tailText('短文本', 10)).toBe('短文本');
  });
});
