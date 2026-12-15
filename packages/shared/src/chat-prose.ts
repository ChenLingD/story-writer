import { countWords } from './text.ts';

/**
 * 从一条 AI 对话回复里挑出"正文"部分（放进章节用）。
 * 回复通常是：开场白 → 正文（分场 / 分段） → 给作者的说明（## 标题的备注）。
 * 这里只做保守的判断，结果在对话框里由作者再确认、修改。
 */

const CN_NUM = '一二三四五六七八九十';

/** 分场的标志：第X场 / 第X幕 / 场1 / 场景1 / Scene 1 / INT.（前面可以带 # 或加粗） */
const SCENE_RE = new RegExp(
  `^\\s*(?:#{1,6}\\s+)?(?:\\*\\*)?\\s*(?:【?第[${CN_NUM}\\d]+[场幕节]|【?场景?\\s*[${CN_NUM}\\d]+|(?:scene|act)\\s+\\w+|(?:INT|EXT)\\.)`,
  'i',
);
/** 正文结束的标志行（包含在正文里） */
const END_LINE_RE = /【(?:本[集章]|全[集章])?(?:结束|完)】|（本[集章]完）|——\s*完\s*——/;
/** 夹在正文里给作者看的批注行，如 **【这一场的关键】**…、【注】… */
const NOTE_LINE_RE =
  /^\s*(?:\*\*)?【[^】]*(?:关键|注|说明|备注|提示|设计|用意|作用|要点|看点)[^】]*】/;

const HEADING_RE = /^\s*#{1,6}\s+\S/;
/** 给作者看的备注段标题（正文后面的说明） */
const NOTE_HEADING_RE =
  /^\s*#{1,6}\s+.*(?:说明|备注|留白|思路|问题|建议|设计|想法|要点|改动|下一步|接下来|解析|为什么|notes?\b|questions?\b|next steps?\b|why\b)/i;
/** 章标题行：# 第1章…、**第一章…**、# Chapter 1 */
const TITLE_RE = new RegExp(
  `^\\s*(?:#{1,6}\\s+|\\*\\*)(?:第[${CN_NUM}\\d]+[章集回]|(?:chapter|episode)\\s+\\w+)`,
  'i',
);
const RULE_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
/** 章标题下面的片头信息行：时长、字数之类 */
const META_RE = /^\s*(?:\*\*)?\s*(?:时长|字数|篇幅|片长|word count|length)/i;

export interface ProseExtract {
  text: string;
  /** 是否截掉了前后的说明 */
  trimmed: boolean;
}

/** 把 Markdown 的加粗、标题符号和分隔线去掉，转成正文存储用的纯文本 */
export function markdownToProse(md: string): string {
  return md
    .split('\n')
    .filter((l) => !RULE_RE.test(l))
    .map((l) =>
      l
        .replace(/^\s*#{1,6}\s+/, '')
        .replace(/^\s*>\s?/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
        .trimEnd(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractProse(reply: string): ProseExtract {
  const lines = reply.split('\n');
  const firstScene = lines.findIndex((l) => SCENE_RE.test(l));
  const title = lines.findIndex((l) => TITLE_RE.test(l));
  let start = firstScene;
  if (start === -1) {
    // 没有分场：从章标题（或第一个大标题）后面开始，都没有就用全文
    const h = title !== -1 ? title : lines.findIndex((l) => /^\s*#\s+\S/.test(l));
    start = h === -1 ? 0 : h + 1;
    while (h !== -1 && start < lines.length) {
      const l = lines[start]!;
      if (l.trim() && !RULE_RE.test(l) && !META_RE.test(l)) break;
      start++;
    }
  }
  const lastScene = lines.findLastIndex((l) => SCENE_RE.test(l));

  let end = lines.length;
  for (let i = start; i < lines.length; i++) {
    const l = lines[i]!;
    if (END_LINE_RE.test(l)) {
      end = i + 1;
      break;
    }
    // 分场的稿子：最后一场之后再出现的标题就是备注；没有分场时只认明显的备注标题
    if (i > start && !SCENE_RE.test(l)) {
      if (NOTE_HEADING_RE.test(l) || (firstScene !== -1 && i > lastScene && HEADING_RE.test(l))) {
        end = i;
        break;
      }
    }
  }
  // 正文前面或各场之间用了分隔线，最后一条分隔线后面又没有新的一场 → 是写给作者的收尾话
  if (end === lines.length && firstScene !== -1) {
    const rules = lines.flatMap((l, i) => (i > start && RULE_RE.test(l) ? [i] : []));
    const last = rules.at(-1);
    if (
      last !== undefined &&
      last > lastScene &&
      lines.slice(0, lastScene).some((l) => RULE_RE.test(l))
    )
      end = last;
  }

  const body = lines.slice(start, end);
  const kept = body.filter((l) => !NOTE_LINE_RE.test(l));
  const text = markdownToProse(kept.join('\n'));
  // 截出来的只剩一小部分，多半是判断错了：宁可给整条回复让作者自己删，也不能悄悄丢正文
  const all = markdownToProse(reply);
  const total = countWords(all);
  if (total >= 300 && countWords(text) < total * 0.4) return { text: all, trimmed: false };
  return { text, trimmed: start > 0 || end < lines.length || kept.length < body.length };
}

/** 这条回复是不是把一整章正文写在了对话里（用来显眼地提示"放进正文"） */
export function looksLikeChapterDraft(reply: string): boolean {
  if (countWords(reply) < 300) return false;
  const lines = reply.split('\n');
  // 要点列表占比高的是提纲、分幕规划，不是正文
  const isList = (ls: string[]) =>
    ls.filter((l) => /^\s*(?:[-*+]|\d+[.、])\s/.test(l)).length >= ls.length * 0.2;
  const scenes = lines.filter((l) => SCENE_RE.test(l)).length;
  if (scenes >= 2) return !isList(lines.filter((l) => l.trim()));
  const title = lines.findIndex((l) => TITLE_RE.test(l));
  if (title === -1 || title > 12) return false;
  // 有章标题、后面基本是连续的段落（不是要点列表）
  const body = lines.slice(title + 1).filter((l) => l.trim());
  return body.length >= 4 && !isList(body);
}

/** 回复开头提到的是第几章 / 第几集（用于默认选中章节），没有则返回 null */
export function mentionedChapterNo(reply: string): number | null {
  const head = reply.slice(0, 400);
  const m = new RegExp(`第\\s*([\\d${CN_NUM}]+)\\s*[集章]`).exec(head);
  if (!m) return null;
  const s = m[1]!;
  if (/^\d+$/.test(s)) return Number(s);
  // 中文数字（到九十九）
  const d = (c: string) => CN_NUM.indexOf(c) + 1;
  if (s === '十') return 10;
  if (s.startsWith('十')) return 10 + d(s[1]!);
  if (s.includes('十')) return d(s[0]!) * 10 + (s.length > 2 ? d(s[2]!) : 0);
  return d(s) || null;
}
