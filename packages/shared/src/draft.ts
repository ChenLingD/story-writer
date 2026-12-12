/**
 * 草稿导入（FR-11）：把一整份 TXT / MD 切成章节。
 * 纯函数，前端预览和后端测试共用。
 */

export type SplitRule = 'auto' | 'chapter' | 'markdown' | 'regex' | 'none';

export interface DraftChapter {
  title: string;
  content: string;
}

export interface DraftSplit {
  /** 实际使用的规则（auto 会落到其中一种） */
  rule: Exclude<SplitRule, 'auto'>;
  chapters: DraftChapter[];
  /** 第一个章节标题之前的文字（序、简介等），作为单独一章还是丢弃由调用方决定 */
  preface: string;
  error?: string;
}

const NUM = '[0-9０-９零〇一二两三四五六七八九十百千万]+';
/** 第X章 / 第X回 / 第X节 / 第X集 / 第X卷…，也认 "Chapter 3"、"序章"、"楔子"、"尾声"、"番外" */
export const CHAPTER_LINE = new RegExp(
  `^\\s*(?:#{1,6}\\s*)?(?:(?:第\\s*${NUM}\\s*[章回节集幕话卷部篇])|(?:chapter\\s+\\d+)|序章|序言|楔子|引子|尾声|后记|番外\\S*)(?:[\\s:：.、·—\\-]+(.*))?\\s*$`,
  'i',
);
const MD_HEADING = /^\s{0,3}(#{1,2})\s+(.+?)\s*#*\s*$/;

/** 统一换行、去掉 BOM */
function normalize(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00A0/g, ' ');
}

/**
 * 整理一章的正文为存储格式（段落之间空一行）：
 * 网文 TXT 常见"每行一段 + 全角空格缩进"，也有空行分段，两种都按行切段。
 */
export function tidyParagraphs(text: string): string {
  return normalize(text)
    .split('\n')
    .map((l) => l.replace(/^[\s\u3000]+|[\s\u3000]+$/g, ''))
    .filter((l) => l !== '')
    .join('\n\n');
}

/** "第三章 归来" → "归来"；只有编号时返回空（界面会自己显示"第N章"） */
function chapterTitle(line: string): string {
  const m = CHAPTER_LINE.exec(line);
  if (m) {
    const rest = (m[1] ?? '').trim();
    if (rest) return rest;
    const bare = line.replace(/^\s*#{1,6}\s*/, '').trim();
    return /^第/.test(bare) || /^chapter/i.test(bare) ? '' : bare;
  }
  return line.replace(/^\s*#{1,6}\s*/, '').trim();
}

function splitBy(
  text: string,
  isHeading: (line: string) => string | null,
): { chapters: DraftChapter[]; preface: string } {
  const out: DraftChapter[] = [];
  let cur: { title: string; lines: string[] } | null = null;
  const pre: string[] = [];
  for (const line of text.split('\n')) {
    const t = isHeading(line);
    if (t !== null) {
      if (cur) out.push({ title: cur.title, content: tidyParagraphs(cur.lines.join('\n')) });
      cur = { title: t, lines: [] };
    } else if (cur) cur.lines.push(line);
    else pre.push(line);
  }
  if (cur) out.push({ title: cur.title, content: tidyParagraphs(cur.lines.join('\n')) });
  return { chapters: out, preface: tidyParagraphs(pre.join('\n')) };
}

export function splitDraft(raw: string, rule: SplitRule = 'auto', pattern = ''): DraftSplit {
  const text = normalize(raw);
  const lines = text.split('\n');
  const countChapter = lines.filter((l) => CHAPTER_LINE.test(l) && l.trim().length <= 60).length;
  const countMd = lines.filter((l) => MD_HEADING.test(l)).length;

  let used: DraftSplit['rule'] =
    rule !== 'auto' ? rule : countChapter >= 2 ? 'chapter' : countMd >= 2 ? 'markdown' : 'none';

  let re: RegExp | null = null;
  if (used === 'regex') {
    try {
      re = new RegExp(pattern);
    } catch {
      return {
        rule: used,
        chapters: [],
        preface: '',
        error: '规则写得不对（不是有效的正则表达式）',
      };
    }
    if (!pattern.trim()) return { rule: used, chapters: [], preface: '', error: '请填写切分规则' };
  }

  if (used === 'none') {
    return { rule: used, chapters: [{ title: '', content: tidyParagraphs(text) }], preface: '' };
  }

  const res = splitBy(text, (line) => {
    if (used === 'chapter')
      return CHAPTER_LINE.test(line) && line.trim().length <= 60 ? chapterTitle(line) : null;
    if (used === 'markdown') {
      const m = MD_HEADING.exec(line);
      return m ? chapterTitle(m[2]!) : null;
    }
    if (re && re.test(line) && line.trim().length <= 80) {
      // 自定义规则：有捕获组时用第一组作标题
      const m = re.exec(line);
      return (m?.[1] ?? chapterTitle(line)).trim();
    }
    return null;
  });
  if (!res.chapters.length) {
    used = 'none';
    return {
      rule: used,
      chapters: [{ title: '', content: tidyParagraphs(text) }],
      preface: '',
      error: rule === 'auto' ? undefined : '按这个规则没有找到任何章节标题，整份草稿会作为一章',
    };
  }
  return { rule: used, chapters: res.chapters, preface: res.preface };
}

/** 文件名去掉扩展名，作为书名 */
export function titleFromFileName(name: string): string {
  return name.replace(/\.(txt|md|markdown)$/i, '').trim();
}
