import { describe, expect, it } from 'vitest';
import { extractProse, looksLikeChapterDraft } from './chat-prose.ts';
import {
  agreesToRewrite,
  detectRewrite,
  detectWriteIntent,
  parseCnNumber,
  parseWordTarget,
  writingParts,
} from './length.ts';
import { countWords } from './text.ts';

describe('字数', () => {
  it('读懂中文和阿拉伯数字', () => {
    expect(parseCnNumber('三千')).toBe(3000);
    expect(parseCnNumber('一万二')).toBe(12000);
    expect(parseCnNumber('十二')).toBe(12);
    expect(parseCnNumber('两千五')).toBe(2500);
    expect(parseCnNumber('很多')).toBeNull();
  });

  it('从一句话里读出目标字数', () => {
    expect(parseWordTarget('每章三千字左右')).toBe(3000);
    expect(parseWordTarget('写1.5万字')).toBe(15000);
    expect(parseWordTarget('about 2,500 words')).toBe(2500);
    expect(parseWordTarget('3k words')).toBe(3000);
    expect(parseWordTarget('写得长一点')).toBeNull();
    expect(parseWordTarget('改掉这两个字')).toBeNull();
  });

  it('长章节分几次写', () => {
    expect(writingParts(null)).toBe(1);
    expect(writingParts(800)).toBe(1);
    expect(writingParts(3000)).toBe(1);
    expect(writingParts(6000)).toBe(2);
  });
});

describe('写作意图', () => {
  it.each([
    ['那第一章可以写了吗', 1, null],
    ['写第3章，三千字', 3, 3000],
    ['开始写正文吧', null, null],
    ['写下一章', 'next', null],
    ['第二章写吧，三千字', 2, 3000],
    ['下一章可以开始了', 'next', null],
    ['帮我把第一章写出来', 1, null],
    ['write chapter 2, about 2000 words', 2, 2000],
  ])('%s', (input, chapter, words) => {
    expect(detectWriteIntent(input)).toEqual({ chapter, words });
  });

  it.each([
    '第一章怎么写比较好？',
    '第二章写得太平了',
    '先不写第一章，聊聊人物',
    '这章的大纲写一下',
    '主角是个医生',
    '第一章写他坐船回到小岛，第二章写他找到旧信',
    '第一章从他收到信开始讲起',
    '我觉得这章可以埋一个伏笔，写他把钥匙交给了邻居',
    `可以写了，不过我还有些想法。${'灯塔的故事要慢慢展开。'.repeat(8)}`,
  ])('不是要现在写：%s', (input) => {
    expect(detectWriteIntent(input)).toBeNull();
  });
});

describe('整章重写', () => {
  it.each([
    ['重写这一章，换成第一人称，对话保留', null],
    ['把第二章重写一遍', 2],
    ['再写一版，节奏快一点', null],
    ['换个版本，结局改成他没等到船', null],
    ['整章重新写，2000字', null],
    ['rewrite chapter 3 in first person', 3],
  ])('%s', (input, chapter) => {
    expect(detectRewrite(input)?.chapter).toBe(chapter);
    expect(detectRewrite(input)).not.toBeNull();
  });

  it.each([
    '重写第二段',
    '把结尾重写一下',
    '这段对话改写得更紧张',
    '大纲重写一版',
    '不用重写这一章',
    '换这一章的标题',
    '我觉得开头太慢了，想改成从争吵开始',
    '就按这个走向继续聊',
    '第一章重写了三次还是不满意',
    '把第二段改成第一人称',
  ])('不是整章重写：%s', (input) => {
    expect(detectRewrite(input)).toBeNull();
  });
});

describe('聊定之后拍板', () => {
  it.each(['好，就这么改', '行，按这个来', '可以，就按你说的写吧', '就这样改吧。', '开始改吧'])(
    '动手：%s',
    (s) => expect(agreesToRewrite(s)).toBe(true),
  );
  it.each(['好', '好，那女儿呢', '就这么改会不会太突兀', '可以，但是结尾要留悬念', '不要这么改'])(
    '继续聊：%s',
    (s) => expect(agreesToRewrite(s)).toBe(false),
  );
});

describe('对话里写出的整章', () => {
  const scene = '他把伞收好，靠在门边，水顺着伞尖流成一条细线。屋里没有人应声。'.repeat(6);
  const reply = [
    '好，第1集我这样写：',
    '',
    '# 第1集 空屋',
    '',
    '时长 2分30秒｜三场｜无旁白',
    '',
    '---',
    '',
    '## 场1 · 门口 · 夜',
    '',
    scene,
    '',
    '## 场2 · 堂屋 · 夜',
    '',
    scene,
    '',
    '## 场3 · 阁楼 · 夜',
    '',
    scene,
    '',
    '---',
    '',
    '要不要把第三场再拉长一点？',
  ].join('\n');

  it('每一场都留下，只去掉开场白、标题、时长行和结尾的话', () => {
    const { text } = extractProse(reply);
    expect(text).not.toMatch(/时长|我这样写|再拉长/);
    expect(text.match(/场\d/g)).toHaveLength(3);
    expect(countWords(text)).toBeGreaterThan(countWords(reply) * 0.85);
  });

  it('认得出是一整章；提纲不算', () => {
    expect(looksLikeChapterDraft(reply)).toBe(true);
    expect(
      looksLikeChapterDraft(
        Array.from(
          { length: 12 },
          (_, i) => `- 第${i + 1}场：${'两人在路口争执。'.repeat(5)}`,
        ).join('\n'),
      ),
    ).toBe(false);
  });
});
