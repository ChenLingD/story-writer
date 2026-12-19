/** 篇幅（字数）相关的纯函数：从作者的话里读出字数、写作意图，以及把长章节拆成几次写 */

const CN_DIGIT: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

/** 中文或阿拉伯数字 → 数值（支持到"九千九百""一万二""十二"）；读不懂返回 null */
export function parseCnNumber(s: string): number | null {
  const t = s.trim();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = /^(.*)万(.*)$/.exec(t);
  if (m) {
    const hi = parseCnNumber(m[1]!);
    if (hi === null) return null;
    if (!m[2]) return hi * 10000;
    // "一万二" = 12000；"一万两千" = 12000
    const lo = m[2].length === 1 && m[2] in CN_DIGIT ? CN_DIGIT[m[2]]! * 1000 : parseCnNumber(m[2]);
    return lo === null ? null : hi * 10000 + lo;
  }
  let total = 0;
  let digit: number | null = null;
  let lastUnit = 0;
  for (const c of t) {
    if (c in CN_DIGIT) digit = CN_DIGIT[c]!;
    else if (c === '千' || c === '百' || c === '十') {
      const u = c === '千' ? 1000 : c === '百' ? 100 : 10;
      total += (digit ?? 1) * u;
      digit = null;
      lastUnit = u;
    } else return null;
  }
  if (digit !== null) total += lastUnit >= 100 ? digit * (lastUnit / 10) : digit;
  return t ? total : null;
}

/** 从一句话里读出目标字数："3000字""三千字""1.5万字""3k words"；没有提到返回 null */
export function parseWordTarget(text: string): number | null {
  const cn =
    /([\d.]+|[零〇一二两三四五六七八九十百千万]+)\s*([千万kK])?\s*(?:多|来)?\s*(?:个)?字/.exec(
      text,
    );
  const en = /([\d][\d,.]*)\s*(k)?\s*-?\s*words?\b/i.exec(text);
  const m = cn ?? en;
  if (!m) return null;
  const n = parseCnNumber(m[1]!.replace(/,/g, ''));
  if (!n) return null;
  const mul = m[2] === '万' ? 10000 : m[2] ? 1000 : 1;
  const words = Math.round(n * mul);
  return words >= 100 ? words : null;
}

const NUM = '[\\d零〇一二两三四五六七八九十百]+';
const CHAPTER_NO_RE = new RegExp(
  `第\\s*(${NUM})\\s*[章集回]|\\b(?:chapter|episode)\\s*(\\d+)`,
  'i',
);
const NEXT_CHAPTER_RE = /下一?[章集]|\bnext chapter\b/i;
const REF = `(?:第\\s*${NUM}\\s*[章集回]|[这本下]一?[章集])`;
/** 明确要求写某一章："写第3章""第一章可以写了吗""下一章，开始吧"；"第一章写他回家"是在聊内容，不算 */
const WRITE_CHAPTER_RE = new RegExp(
  `(?:写|动笔|生成|开始)(?:一下|出|正文)?\\s*${REF}|` +
    `${REF}[^。！？\\n]{0,12}?(?:写(?:了|吧|出来|正文|一下|[\\s。！？!?]*$)|动笔|开工|开始(?:写|吧|了|[\\s。！？!?]*$))|` +
    '\\b(?:write|draft|start)\\b[^.!?\\n]{0,12}\\b(?:chapter|episode)\\b',
  'i',
);
/** 整句就是"开始写正文"的说法（没提哪一章） */
const START_WRITING_RE =
  /开始写(?!得|的)|(?:可以|直接|帮我|请|来)写(?:正文|了|吧)|写正文|动笔(?:写|吧|了)|\b(?:start|begin) writing\b/i;
/** 在聊怎么写、聊大纲 / 设定，或者说的是已经写过的东西：不是要现在写正文 */
const NOT_WRITE_RE =
  /怎么写|如何写|写得|写的|写过|写到|写完|写好|写成|写进|写作(?!吧|了|$)|[不别]要?写|先不|大纲|节拍|梗概|摘要|人设|设定|为什么|建议|想法|聊聊|讨论|的时候|\bhow (?:to|should|do)\b|\boutline\b|\bwrote\b|\bwritten\b|\bdon'?t\b/i;

export interface WriteIntent {
  /** 第几章；next = 下一章；null = 没说，按当前章 */
  chapter: number | 'next' | null;
  /** 顺带提到的字数 */
  words: number | null;
}

/**
 * 作者在对话里是不是想现在就写某一章的正文（"那第一章可以写了吗""写第3章，三千字"）。
 * 宁可漏掉也不要误判：误判会把作者正常聊天的话拦在确认条里，AI 收不到。
 * 长的话多半是在聊构思，不算。
 */
export function detectWriteIntent(input: string): WriteIntent | null {
  const s = input.trim();
  if (!s || s.length > 80 || NOT_WRITE_RE.test(s)) return null;
  const no = CHAPTER_NO_RE.exec(s);
  if (!WRITE_CHAPTER_RE.test(s) && !START_WRITING_RE.test(s)) return null;
  const n = no ? parseCnNumber((no[1] ?? no[2])!) : null;
  return {
    chapter: n && n > 0 ? n : NEXT_CHAPTER_RE.test(s) ? 'next' : null,
    words: parseWordTarget(s),
  };
}

const PART =
  '第.{1,3}段|这一?段|那一?段|开头|结尾|这一?句|那一?句|句子|段落|对话|描写|大纲|节拍|设定|人设';
const AGAIN = '重新?写|再写|另写|改写';
/** 要重写的是其中一段、一句，或者是大纲之类：不是整章重写 */
const PART_REWRITE_RE = new RegExp(
  `(?:${AGAIN})[^，。！？,.!?\\n]{0,4}(?:${PART})|(?:${PART})[^，。！？,.!?\\n]{0,6}(?:${AGAIN})`,
);
const REWRITE_RE = new RegExp(
  `(?:${AGAIN})[^，。！？\\n]{0,4}(?:${REF}|[全整]章|[一1]?个?(?:版|稿|遍))|` +
    `(?:${REF}|[全整]章)[^，。！？\\n]{0,8}(?:重新?写|另写|再写)|` +
    '换[^，。！？\\n]{0,3}(?:[一1]版|版本|写法)|^(?:请|帮我)?重新?写(?:一下|吧)?[，。！!,.]?$|' +
    '(?:按|照|就)[^，。！？\\n]{0,10}(?:聊的|说的|定的|讨论的|这个|这样|这么)[^，。！？\\n]{0,6}(?:重新?写|改写|写一[版稿]|改一[版稿]|改吧|改$)|' +
    '\\b(?:rewrite|redo)\\b[^.!?\\n]{0,16}\\bchapter\\b|\\banother (?:version|draft)\\b',
  'i',
);
/**
 * 作者是不是要把整章重写一稿（"重写这一章，换成第一人称""再写一版"）。
 * 只在这一章已有正文时用；改其中一段走"修改正文"。
 */
export function detectRewrite(input: string): WriteIntent | null {
  const s = input.trim();
  if (!s || s.length > 400 || !REWRITE_RE.test(s) || PART_REWRITE_RE.test(s)) return null;
  if (/[不别](?:要|用)?重新?写|重写(?:了|过|的)|为什么|怎么重写/.test(s)) return null;
  const no = CHAPTER_NO_RE.exec(s);
  const n = no ? parseCnNumber((no[1] ?? no[2])!) : null;
  return { chapter: n && n > 0 ? n : null, words: parseWordTarget(s) };
}

/**
 * 聊过怎么改之后，作者拍板动手（"好，就这么改""行，按这个来"）。
 * 只在这一章写过、又聊过之后用；还带着别的内容时当作继续聊。
 */
export function agreesToRewrite(input: string): boolean {
  const s = input.trim().replace(/[。！!.~～]+$/, '');
  return (
    /^(?:(?:好的?|行|可以|嗯+|对|没问题|ok|okay|yes)[吧啊呀]?[，,、\s]*)?(?:那|你)?(?:就|按|照|开始)(?:按|照)?(?:这么|这样|这个|你说的|刚才(?:聊|说)的|我们(?:刚才)?(?:聊|说)的)?(?:来)?(?:重?写|改|来|办|做)(?:吧|了|一下)?$/i.test(
      s,
    ) || /^(?:ok(?:ay)?|yes)?[, ]*(?:let's )?(?:do it|go ahead|rewrite it)$/i.test(s)
  );
}

/**
 * 一次最多写多少。整章一口气写完，情节才连贯；只有很长的章节才分次写。
 */
const PART_WORDS = 3000;

/** 目标字数要分几次写 */
export function writingParts(target: number | null): number {
  if (!target) return 1;
  return Math.min(20, Math.max(1, Math.ceil(target / PART_WORDS)));
}

export type LengthUnit = 'zh' | 'en';

/**
 * 常见篇幅：全书字数 + 每章字数（章数由两者相除得出）。
 * 中文按中文字、英文按单词，两边的习惯不同，不能直接用同一组数。
 */
export const LENGTH_PRESETS = {
  zh: [
    { key: 'short', total: 12_000, chapter: 2000 },
    { key: 'medium', total: 60_000, chapter: 3000 },
    { key: 'long', total: 240_000, chapter: 4000 },
  ],
  en: [
    { key: 'short', total: 7500, chapter: 1500 },
    { key: 'medium', total: 30_000, chapter: 2500 },
    { key: 'long', total: 90_000, chapter: 3000 },
  ],
} as const satisfies Record<
  LengthUnit,
  readonly { key: 'short' | 'medium' | 'long'; total: number; chapter: number }[]
>;
