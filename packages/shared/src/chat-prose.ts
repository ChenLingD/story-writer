/**
 * 从一条 AI 对话回复里挑出"正文"部分（放进章节用）。
 * 回复通常是：开场白 → 正文（分场 / 分段） → 给作者的说明（## 标题的备注）。
 * 这里只做保守的判断，结果在对话框里由作者再确认、修改。
 */

const CN_NUM = '一二三四五六七八九十';

/** 正文开始的标志：第X场 / 第X幕 / 场景标题行 */
const START_RE = new RegExp(
  `^\\s*(?:\\*\\*)?\\s*(?:第[${CN_NUM}\\d]+[场幕节]|【第[${CN_NUM}\\d]+[场幕]】|场景[${CN_NUM}\\d]+)`,
);
/** 正文结束的标志行（包含在正文里） */
const END_LINE_RE = /【(?:本[集章]|全[集章])?(?:结束|完)】|（本[集章]完）|——\s*完\s*——/;
/** 夹在正文里给作者看的批注行，如 **【这一场的关键】**…、【注】… */
const NOTE_LINE_RE =
  /^\s*(?:\*\*)?【[^】]*(?:关键|注|说明|备注|提示|设计|用意|作用|要点|看点)[^】]*】/;

/** 备注段的开头：## 标题（正文后面给作者看的说明） */
const NOTE_HEADING_RE = /^\s*#{1,3}\s+\S/;

export interface ProseExtract {
  text: string;
  /** 是否截掉了前后的说明 */
  trimmed: boolean;
}

/** 把 Markdown 的加粗、标题符号和分隔线去掉，转成正文存储用的纯文本 */
export function markdownToProse(md: string): string {
  return md
    .split('\n')
    .filter((l) => !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l))
    .map((l) =>
      l
        .replace(/^\s*#{1,6}\s+/, '')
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
  let start = lines.findIndex((l) => START_RE.test(l));
  let end = lines.length;
  if (start === -1) {
    // 没有分场：从第一个大标题后开始（"# 第1集《…》" 这种），否则用全文
    const h = lines.findIndex((l) => /^\s*#\s+\S/.test(l));
    start = h === -1 ? 0 : h + 1;
  }
  for (let i = start; i < lines.length; i++) {
    if (END_LINE_RE.test(lines[i]!)) {
      end = i + 1;
      break;
    }
    if (i > start && NOTE_HEADING_RE.test(lines[i]!)) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start, end);
  const kept = body.filter((l) => !NOTE_LINE_RE.test(l));
  const text = markdownToProse(kept.join('\n'));
  return { text, trimmed: start > 0 || end < lines.length || kept.length < body.length };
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
