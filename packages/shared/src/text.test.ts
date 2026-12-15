import { describe, expect, it } from 'vitest';
import { countWords, detectLengthUnit, estimateTokens, tailText } from './text.ts';

describe('text utils', () => {
  it('counts CJK characters and latin words', () => {
    expect(countWords('雨还没停。')).toBe(4);
    expect(countWords('Hello world 你好')).toBe(4);
  });

  it('中文只数汉字，不数标点；英文数单词', () => {
    expect(countWords('"风云顶的灯，"他说，"不能亮。"')).toBe(10);
    expect(countWords("It wasn't raining—not yet. 3002 was cold.")).toBe(8);
    expect(detectLengthUnit('他在 Bree 停了一夜。')).toBe('zh');
    expect(detectLengthUnit('She met 林夏 at the old house by the river.')).toBe('en');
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
