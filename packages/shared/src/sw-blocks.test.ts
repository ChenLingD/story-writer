import { describe, expect, it } from 'vitest';
import { extractProse, mentionedChapterNo } from './chat-prose.ts';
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
      '[{"op": "add", "data": {"name": "潮汐观测站", "content": "门口木牌写着“今日大潮”。"}, "reason": "气质"}]}';
    const r = parseLenientJson<{ data: { content: string } }[]>(raw);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value[0]!.data.content).toBe('门口木牌写着“今日大潮”。');
  });

  it('escapes plain quotes the model left unescaped inside strings', () => {
    const r = parseLenientJson(
      '{"title": "回来", "chapters": [{"gist": "信上那句"明天会死"落了空，他说："走"。"}, {"gist": ""别走"", "n": 2}]}',
    );
    expect(r).toMatchObject({
      ok: true,
      value: {
        title: '回来',
        chapters: [{ gist: '信上那句"明天会死"落了空，他说："走"。' }, { gist: '"别走"', n: 2 }],
      },
    });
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

  it('closes an object that was left open before the next array item', () => {
    // data 没闭合就写了 reason：下一个元素开头的 ", {" 处才暴露出来
    const text = `[
  {"op": "add", "data": {"name": "甲", "content": "说“好”"}, "reason": "一"},
  {"op": "add", "data": {"name": "乙", "content": "二",
    "reason": "二"
  },
  {"op": "add", "data": {"name": "丙"}, "reason": "三"}
]`;
    const r =
      parseLenientJson<{ data: { name: string; reason?: string }; reason?: string }[]>(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map((x) => x.data.name)).toEqual(['甲', '乙', '丙']);
    expect(r.value[1]!.data.reason).toBe('二');
    expect(r.value[0]!.data).toEqual({ name: '甲', content: '说“好”' });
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

describe('extractProse', () => {
  const reply = [
    '可以。我按这一版把第1集定死了。',
    '',
    '---',
    '',
    '# 第1集《守塔人》定稿',
    '',
    '**时长**：2分30秒。',
    '',
    '**第一场｜码头 · 白天**',
    '',
    '船长："今晚有雾。"',
    '',
    '**【这一场的关键】**她在等那盏灯亮。',
    '',
    '---',
    '',
    '**第二场｜灯塔 · 夜**',
    '',
    '她往上走。',
    '',
    '**【本集结束】**画面停住。',
    '',
    '## 两个留白',
    '',
    '1. 塔顶的灯是谁点的。',
  ].join('\n');

  it('keeps the scenes, drops the preface, inline notes and trailing remarks', () => {
    expect(extractProse(reply)).toEqual({
      text: '第一场｜码头 · 白天\n\n船长："今晚有雾。"\n\n第二场｜灯塔 · 夜\n\n她往上走。\n\n【本集结束】画面停住。',
      trimmed: true,
    });
  });

  it('falls back to everything after the title, stopping at a notes heading', () => {
    const r = extractProse('好的。\n\n# 第3章\n\n他推开门。\n\n## 说明\n\n这里留白。');
    expect(r.text).toBe('他推开门。');
  });

  it('finds which chapter the reply is about', () => {
    expect(mentionedChapterNo(reply)).toBe(1);
    expect(mentionedChapterNo('第十二集的结尾')).toBe(12);
    expect(mentionedChapterNo('第二十三章')).toBe(23);
    expect(mentionedChapterNo('随便聊聊')).toBeNull();
  });
});
