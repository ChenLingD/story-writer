import { describe, expect, it } from 'vitest';
import { splitSwBlocks } from './sw-blocks.ts';
import { parseLenientJson } from './lenient-json.ts';

describe('parseLenientJson', () => {
  it('parses valid JSON without repair', () => {
    expect(parseLenientJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 }, repaired: false });
  });

  it('removes trailing commas', () => {
    const r = parseLenientJson('[{"text":"a",},]');
    expect(r).toMatchObject({ ok: true, value: [{ text: 'a' }], repaired: true });
  });

  it('replaces smart quotes', () => {
    const r = parseLenientJson('{“name”: “林夏”}');
    expect(r).toMatchObject({ ok: true, value: { name: '林夏' } });
  });

  it('keeps Chinese curly quotes inside strings when dropping a stray closing brace', () => {
    // DeepSeek 实际输出：正文里有“”，结尾多了一个 }
    const raw =
      '[{"op": "add", "data": {"name": "时间典当铺", "content": "门口木牌写着“今日已打烊”。"}, "reason": "气质"}]}';
    const r = parseLenientJson<{ data: { content: string } }[]>(raw);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value[0]!.data.content).toBe('门口木牌写着“今日已打烊”。');
  });

  it('ignores prose around the JSON', () => {
    const r = parseLenientJson('好的，结果如下：\n[1,2,3]\n希望有帮助');
    expect(r).toMatchObject({ ok: true, value: [1, 2, 3] });
  });

  it('completes truncated output', () => {
    const r = parseLenientJson('[{"text":"林夏回到旧宅"},{"text":"发现铁');
    expect(r).toMatchObject({ ok: true, value: [{ text: '林夏回到旧宅' }, { text: '发现铁' }] });
  });

  it('escapes raw newlines inside strings', () => {
    const r = parseLenientJson('{"a":"第一行\n第二行"}');
    expect(r).toMatchObject({ ok: true, value: { a: '第一行\n第二行' } });
  });

  it('adds a missing inner closing brace before the closing bracket', () => {
    const r = parseLenientJson('[{"op": "add", "data": {"name": "第1集", "reason": "锚点"}]');
    expect(r).toEqual({
      ok: true,
      value: [{ op: 'add', data: { name: '第1集', reason: '锚点' } }],
      repaired: true,
    });
  });

  it('drops a stray closing bracket in the middle', () => {
    const r = parseLenientJson('{"a": [1, 2]], "b": 3}');
    expect(r).toMatchObject({ ok: true, value: { a: [1, 2], b: 3 } });
  });

  it('fails cleanly when there is no JSON', () => {
    expect(parseLenientJson('没有内容').ok).toBe(false);
  });
});

describe('splitSwBlocks', () => {
  it('separates prose and blocks', () => {
    const out = [
      '这是第三章的节拍：',
      '',
      '```sw:beats',
      '[{"text":"上阁楼"},{"text":"发现铁盒"}]',
      '```',
      '',
      '需要调整吗？',
    ].join('\n');
    const { text, blocks } = splitSwBlocks(out);
    expect(text).toBe('这是第三章的节拍：\n\n需要调整吗？');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      kind: 'beats',
      value: [{ text: '上阁楼' }, { text: '发现铁盒' }],
    });
  });

  it('handles multiple blocks', () => {
    const out = '```sw:outline\n{"logline":"x"}\n```\n文字\n```sw:proposals\n[]\n```';
    const { blocks } = splitSwBlocks(out);
    expect(blocks.map((b) => b.kind)).toEqual(['outline', 'proposals']);
  });

  it('marks a truncated final block', () => {
    const { blocks } = splitSwBlocks('```sw:beats\n[{"text":"a"},{"text":"b');
    expect(blocks[0]).toMatchObject({
      kind: 'beats',
      truncated: true,
      value: [{ text: 'a' }, { text: 'b' }],
    });
  });

  it('keeps the error when the block cannot be parsed', () => {
    const { blocks } = splitSwBlocks('```sw:beats\n完全不是JSON\n```');
    expect(blocks[0]?.error).toBeTruthy();
    expect(blocks[0]?.raw).toBe('完全不是JSON');
  });
});
