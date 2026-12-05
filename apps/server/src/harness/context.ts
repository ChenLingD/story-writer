import type { Beat, ChapterDTO, ContextSegment, MessageDTO, Outline, WorkMode, WritingPace } from '@sw/shared';
import { estimateTokens, tailText } from '@sw/shared';
import type { ChatMessage } from '../llm/types.ts';

export interface ContextInput {
  systemBase: string;
  customSystemPrompt: string;
  taskInstruction: string;
  mode: WorkMode;
  pace: WritingPace;
  outline: Outline;
  chapters: ChapterDTO[];
  /** 当前章节（可空） */
  chapter: ChapterDTO | null;
  chapterText: string;
  prevChapterText: string;
  beats: Beat[];
  /** 当前用户消息之前的对话路径 */
  history: Pick<MessageDTO, 'role' | 'mode' | 'content' | 'target'>[];
  userInput: string;
  budgetTokens?: number;
}

export interface AssembledContext {
  messages: ChatMessage[];
  segments: ContextSegment[];
  totalTokens: number;
}

const PREV_TAIL_CHARS = 1500;
const CURRENT_TAIL_CHARS = 4000;
const HISTORY_MSG_MAX_CHARS = 2000;

function seg(kind: string, label: string, content: string, truncated = false): ContextSegment {
  return { kind, label, content, tokens: estimateTokens(content), truncated };
}

function formatOutline(o: Outline): string {
  const lines: string[] = [];
  if (o.logline) lines.push(`一句话梗概：${o.logline}`);
  if (o.synopsis) lines.push(`梗概：${o.synopsis}`);
  if (o.arcs.length) lines.push(`主线/副线：${o.arcs.join('；')}`);
  if (o.chapters.length) {
    lines.push('章节：');
    o.chapters.forEach((c, i) => lines.push(`${i + 1}. ${c.title}${c.gist ? ` —— ${c.gist}` : ''}`));
  }
  return lines.join('\n');
}

function historyText(m: ContextInput['history'][number]): string {
  if (m.role === 'assistant' && m.mode === 'write') {
    return `（已按要求写出章节正文，约 ${m.content.length} 字，正文见章节内容）`;
  }
  return m.content.length > HISTORY_MSG_MAX_CHARS ? m.content.slice(0, HISTORY_MSG_MAX_CHARS) + '……' : m.content;
}

/** 组装一次请求的上下文（architecture §3.4） */
export function assembleContext(input: ContextInput): AssembledContext {
  const budget = input.budgetTokens ?? 24000;
  const segments: ContextSegment[] = [];

  const system = [input.systemBase, input.customSystemPrompt].filter(Boolean).join('\n\n');
  segments.push(seg('system', '系统提示', system));
  segments.push(seg('task', '任务指令', input.taskInstruction));

  const ch = input.chapter;
  const chNo = ch ? input.chapters.findIndex((c) => c.id === ch.id) + 1 : 0;

  if (ch && input.beats.length && (input.mode === 'write' || input.mode === 'beats')) {
    const text = input.beats.map((b, i) => `${i + 1}. ${b.text}${b.notes ? `（${b.notes}）` : ''}`).join('\n');
    segments.push(seg('beats', `第${chNo}章节拍${input.mode === 'beats' ? '（现有）' : ''}`, text));
  }

  const outlineText = formatOutline(input.outline);
  if (outlineText) segments.push(seg('outline', '全书大纲', outlineText));

  if (ch) {
    const list = input.chapters
      .map((c, i) => `${i + 1}. ${c.title || '（未命名）'}${c.id === ch.id ? '  ← 当前章节' : ''}`)
      .join('\n');
    segments.push(seg('chapters', '章节列表', list));
  }

  if (ch && input.prevChapterText) {
    const tail = tailText(input.prevChapterText, PREV_TAIL_CHARS);
    segments.push(seg('prev_tail', `第${chNo - 1}章结尾`, tail, tail.length < input.prevChapterText.length));
  }

  if (ch && input.chapterText && input.mode !== 'write') {
    const tail = tailText(input.chapterText, CURRENT_TAIL_CHARS);
    segments.push(seg('chapter_text', `第${chNo}章现有正文`, tail, tail.length < input.chapterText.length));
  }
  if (ch && input.chapterText && input.mode === 'write' && input.pace === 'freeform') {
    const tail = tailText(input.chapterText, CURRENT_TAIL_CHARS);
    segments.push(seg('chapter_text', `第${chNo}章已有正文（从这里续写）`, tail, tail.length < input.chapterText.length));
  }

  // 对话历史：按预算从最新往前保留
  const fixed = segments.reduce((s, x) => s + x.tokens, 0) + estimateTokens(input.userInput);
  let remaining = budget - fixed;
  const kept: ChatMessage[] = [];
  let dropped = 0;
  for (let i = input.history.length - 1; i >= 0; i--) {
    const m = input.history[i]!;
    if (m.role === 'system') continue;
    const text = historyText(m);
    const t = estimateTokens(text);
    if (t > remaining) {
      dropped = i + 1;
      break;
    }
    remaining -= t;
    kept.unshift({ role: m.role, content: text });
  }
  const historyTokens = kept.reduce((s, m) => s + estimateTokens(String(m.content)), 0);
  segments.push({
    kind: 'history',
    label: `对话历史（${kept.length} 条${dropped ? `，省略较早的 ${dropped} 条` : ''}）`,
    content: kept.map((m) => `${m.role === 'user' ? '作者' : 'AI'}：${String(m.content)}`).join('\n\n'),
    tokens: historyTokens,
    truncated: dropped > 0,
  });

  const contextBlocks = segments
    .filter((s) => !['system', 'task', 'history'].includes(s.kind))
    .map((s) => `【${s.label}】\n${s.content}`);
  const systemContent = [system, ...contextBlocks, input.taskInstruction].join('\n\n');

  const userContent = input.userInput || defaultUserInput(input.mode, chNo, ch?.title ?? '');
  segments.push(seg('input', '本次输入', userContent));

  const messages: ChatMessage[] = [{ role: 'system', content: systemContent }, ...kept, { role: 'user', content: userContent }];
  const totalTokens = segments.reduce((s, x) => s + x.tokens, 0);
  return { messages, segments, totalTokens };
}

function defaultUserInput(mode: WorkMode, chNo: number, title: string): string {
  switch (mode) {
    case 'outline':
      return '请根据目前的讨论整理全书大纲。';
    case 'beats':
      return `请为第${chNo}章《${title}》规划节拍。`;
    case 'write':
      return `请写第${chNo}章《${title}》。`;
    default:
      return '请继续。';
  }
}
