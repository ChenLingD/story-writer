/**
 * 正文修改：在正文里定位模型给出的原文片段并替换（M4，FR-13）。
 * 模型抄原文时常会改动空白、引号或标点，所以定位分几级放宽。
 */

export interface TextEdit {
  /** 要替换的原文（应当逐字来自正文） */
  quote: string;
  replacement: string;
}

const PUNCT = /[\s"“”'‘’「」『』]/g;

/** 去掉空白和引号，同时记下每个保留字符在原文中的位置 */
function squeeze(text: string) {
  const chars: string[] = [];
  const pos: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    PUNCT.lastIndex = 0;
    if (PUNCT.test(ch)) continue;
    chars.push(ch);
    pos.push(i);
  }
  return { s: chars.join(''), pos };
}

const OPEN = /["“‘「『']/;
const CLOSE = /["”’」』']/;
/** 引文以引号开头或结尾时，把原文里紧挨着的引号也算进范围，替换后不留半个引号 */
function widen(text: string, quote: string, start: number, end: number) {
  if (OPEN.test(quote[0] ?? '') && start > 0 && OPEN.test(text[start - 1]!)) start--;
  if (CLOSE.test(quote.at(-1) ?? '') && end < text.length && CLOSE.test(text[end]!)) end++;
  return { start, end };
}

/**
 * 定位一段原文，返回 [start, end)。
 * 1. 逐字匹配；2. 忽略空白和引号匹配；3. 用开头和结尾各一小截框出范围（中间被改了几个字也能找到）。
 * 找到多处时取 near 之后最近的一处（没给 near 取第一处）。
 */
export function locateQuote(
  text: string,
  quote: string,
  near = 0,
): { start: number; end: number } | null {
  const q = quote.trim();
  if (!q) return null;
  const pick = (hits: number[]) => hits.find((h) => h >= near) ?? hits[0];
  const all = (hay: string, needle: string) => {
    const out: number[] = [];
    for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) out.push(i);
    return out;
  };

  const exact = pick(all(text, q));
  if (exact !== undefined) return { start: exact, end: exact + q.length };

  const t = squeeze(text);
  const sq = squeeze(q).s;
  if (sq.length >= 2) {
    const nearSq = t.pos.findIndex((p) => p >= near);
    const hits = all(t.s, sq);
    const h = hits.find((x) => x >= nearSq) ?? hits[0];
    if (h !== undefined) return widen(text, q, t.pos[h]!, t.pos[h + sq.length - 1]! + 1);
  }

  // 头尾框定：在前半段找一小截对得上的作为起点、后半段找一小截作为终点，
  // 中间允许改动，但总长度不能差太多
  const w = 5;
  if (sq.length >= 12) {
    for (let i = 0; i + 2 * w <= sq.length; i++) {
      for (const h of all(t.s, sq.slice(i, i + w))) {
        const startS = h - i;
        if (startS < 0) continue;
        for (let j = 0; i + w + j + w <= sq.length; j++) {
          const e = t.s.indexOf(sq.slice(sq.length - j - w, sq.length - j), h + w);
          if (e === -1) continue;
          const endS = e + w + j;
          if (endS > t.s.length) continue;
          const len = endS - startS;
          if (len < sq.length * 0.7 || len > sq.length * 1.4) continue;
          return widen(text, q, t.pos[startS]!, t.pos[endS - 1]! + 1);
        }
      }
    }
  }
  return null;
}

/** 依次应用修改；每处在上一处之后找（多处相同原文时按顺序对应）。返回新正文和每处是否成功 */
export function applyEdits(text: string, edits: TextEdit[]): { text: string; applied: boolean[] } {
  let out = text;
  let cursor = 0;
  const applied = edits.map((e) => {
    const hit = locateQuote(out, e.quote, cursor) ?? locateQuote(out, e.quote);
    if (!hit) return false;
    out = out.slice(0, hit.start) + e.replacement + out.slice(hit.end);
    cursor = hit.start + e.replacement.length;
    return true;
  });
  return { text: out, applied };
}

/** 给正文段落编号，便于模型理解"第二段"之类的说法 */
export function numberParagraphs(text: string): string {
  return text
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p, i) => `[第${i + 1}段] ${p.trim()}`)
    .join('\n');
}

/**
 * 作者在对话里是不是在要求修改当前章正文（如"把第二段改成第一人称""这里写得太啰嗦，精简一下"）。
 * 只在当前章已有正文时使用；宁可保守，判断不了就当普通对话。
 */
export function looksLikeChapterEdit(input: string): boolean {
  const s = input.trim();
  if (!s || s.length > 400) return false;
  if (/[?？]\s*$/.test(s) && !/(能|可以|帮我|请).{0,6}(改|删|换|精简|润色|重写)/.test(s))
    return false;
  // 还在商量怎么改：先聊，聊定了再改
  if (
    /觉得|感觉|我想|想把|想让|要不要|如果|是不是|考虑|聊聊|讨论|怎么改|你看|你说/.test(s) &&
    !/帮我|请你?|直接改/.test(s)
  )
    return false;
  const verb =
    /(改成|改为|改得|改一下|改改|修改|删掉|删去|删除|去掉|换成|替换|精简|压缩|扩写|展开|润色|重写|改写|调整|加一段|补一段|加上|补上|插入|写得更|弄得更)/;
  const target =
    /(第.{1,3}段|这段|那段|开头|结尾|结局|这一章|本章|这章|正文|对话|描写|这句|那句|人称|视角|时态|语气|节奏|全章|整章|段落|句子)/;
  return verb.test(s) && target.test(s);
}
