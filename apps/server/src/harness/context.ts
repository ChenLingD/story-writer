import type {
  AgendaItemDTO,
  Beat,
  BibleEntryDTO,
  ChapterDTO,
  ContextSegment,
  MatchResult,
  MessageDTO,
  Outline,
  StyleGuide,
  WorkMode,
  WritingPace,
} from '@sw/shared';
import { countWords, estimateTokens, numberParagraphs, tailText } from '@sw/shared';
import type { ChatMessage } from '../llm/types.ts';

export interface ContextInput {
  systemBase: string;
  customSystemPrompt: string;
  taskInstruction: string;
  /** 作品简介（新建项目时填写的构思），每次都注入 */
  premise?: string;
  mode: WorkMode;
  pace: WritingPace;
  /** 写作结果接在已有正文后（自由续写 / 逐节拍 / 共写接龙 / 续写） */
  append?: boolean;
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
  /** 已匹配的设定条目（常驻 + 关键词命中） */
  bible?: {
    entry: BibleEntryDTO;
    match: NonNullable<MatchResult>;
    /** 分段式条目：注入了哪些分段、哪些设为不注入 */
    sections?: { used: string[]; skipped: string[] };
    /** 人物：附带了截至上一章的状态 / 关系 / 经历 */
    tracking?: boolean;
  }[];
  /** 风格卡（写作、节拍时注入） */
  style?: StyleGuide | null;
  /** 待办：未决问题与已定结论（不靠对话记忆，每次注入） */
  agenda?: {
    items: AgendaItemDTO[];
    /** AI 上次回复之后，作者在待办页处理掉的问题 */
    justAnswered?: AgendaItemDTO[];
    brainstormReady: { done: number; total: number };
  };
  /** 故事图：本章事件与未回收的伏笔（规划节拍、写正文、改正文时注入） */
  storyMap?: string;
  /** 待圆事项（FR-9a）：前文改过后，作者决定在后续章节交代的事 */
  bridges?: string[];
  /** 前文章节摘要（按章节顺序） */
  summaries?: { no: number; title: string; summary: string }[];
  /** 篇幅：全书 / 每章 / 本章的目标字数 */
  length?: string;
  /** 作者自己的模板：作为附加要求接在任务指令后面 */
  templates?: { name: string; content: string }[];
  budgetTokens?: number;
  bibleBudgetTokens?: number;
  summaryBudgetTokens?: number;
}

export interface AssembledContext {
  messages: ChatMessage[];
  segments: ContextSegment[];
  totalTokens: number;
}

const PREV_TAIL_CHARS = 1500;
const CURRENT_TAIL_CHARS = 4000;
const REVISE_MAX_CHARS = 30_000;
const HISTORY_MSG_MAX_CHARS = 2000;
const STYLE_SAMPLE_MAX_CHARS = 1500;

export const BIBLE_TYPE_LABEL: Record<BibleEntryDTO['type'], string> = {
  character: '人物',
  location: '地点',
  faction: '势力',
  item: '物品',
  lore: '设定',
  other: '其他',
};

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
    o.chapters.forEach((c, i) =>
      lines.push(`${i + 1}. ${c.title}${c.gist ? ` —— ${c.gist}` : ''}`),
    );
  }
  return lines.join('\n');
}

export function formatStyle(s: StyleGuide): string {
  const lines: string[] = [];
  if (s.voice) lines.push(`文风：${s.voice}`);
  if (s.pov) lines.push(`人称视角：${s.pov}`);
  if (s.tense) lines.push(`时态：${s.tense}`);
  if (s.pacing) lines.push(`节奏：${s.pacing}`);
  if (s.banned.length) lines.push(`不要使用这些词句：${s.banned.join('、')}`);
  if (s.notes) lines.push(`其他要求：${s.notes}`);
  s.samples
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((t, i) => {
      const body =
        t.length > STYLE_SAMPLE_MAX_CHARS ? t.slice(0, STYLE_SAMPLE_MAX_CHARS) + '……' : t;
      lines.push(`参考范文${i + 1}（模仿语感，不照搬内容）：\n${body}`);
    });
  return lines.join('\n');
}

const AGENDA_OPEN_BUDGET = 1000;
const AGENDA_DECIDED_BUDGET = 2000;

/**
 * 已定结论：所有模式都注入（最近的优先，超预算省略较早的）；
 * 未决问题：只在构思和大纲时注入，附带构思必备项进度，让模型知道还差什么。
 */
function pushAgenda(
  segments: ContextSegment[],
  mode: WorkMode,
  agenda: NonNullable<ContextInput['agenda']>,
) {
  const decided = agenda.items
    .filter((i) => i.status === 'decided' && i.resolution.trim())
    .sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''));
  let left = AGENDA_DECIDED_BUDGET;
  const kept: string[] = [];
  for (const i of decided) {
    const line = `[Q${i.ref_no}] ${i.title}：${i.resolution.trim()}`;
    const t = estimateTokens(line);
    if (t > left) break;
    left -= t;
    kept.push(line);
  }
  if (kept.length) {
    const dropped = decided.length - kept.length;
    segments.push(
      seg(
        'decisions',
        `已定结论（${kept.length} 条${dropped ? `，省略较早的 ${dropped} 条` : ''}）`,
        kept.join('\n'),
        dropped > 0,
      ),
    );
  }

  // 留到写的时候再定的细节
  const later = agenda.items.filter((i) => i.status === 'open' && i.stage === 'writing');
  const laterTitles = later
    .slice(-15)
    .map((i) => i.title)
    .join('；');
  if (mode !== 'brainstorm' && mode !== 'outline') {
    if (later.length && mode !== 'revise')
      segments.push(
        seg('agenda', '还没定的细节（写到相关的地方由你发挥，用不上就不用管）', laterTitles),
      );
    return;
  }
  const open = agenda.items.filter((i) => i.status === 'open' && i.stage !== 'writing');
  const { done, total } = agenda.brainstormReady;
  const lines: string[] = [];
  let budget = AGENDA_OPEN_BUDGET;
  for (const i of [...open.filter((x) => x.required), ...open.filter((x) => !x.required)]) {
    const line = `[Q${i.ref_no}] ${i.title}${i.required ? '（必备）' : ''}${i.detail ? ` —— ${i.detail}` : ''}`;
    const t = estimateTokens(line);
    if (t > budget) break;
    budget -= t;
    lines.push(line);
  }
  const listed = lines.length;
  // 跳过不等于定下：要让模型知道作者没给结论，又不能回头去追问
  const skipped = agenda.items.filter((i) => i.required && i.status === 'dropped');
  const status = [
    total > 0 && done === total
      ? `构思必备项已处理完（${done}/${total}）。`
      : `构思必备项进度：${done}/${total}。`,
    skipped.length
      ? `其中作者跳过了：${skipped.map((i) => i.title).join('、')}。不用再问，但故事里不能缺：从作者讲过的内容里归纳，没有的由你先拟一个走向。`
      : '',
  ].join('');
  // 作者搁置的普通问题：只列最近几个标题，免得模型换个说法再问一遍
  const shelved = agenda.items
    .filter((i) => i.status === 'dropped' && !i.required)
    .slice(-10)
    .map((i) => `[Q${i.ref_no}] ${i.title}`);
  if (shelved.length) lines.push(`作者已搁置、不用再问的：${shelved.join('；')}`);
  if (laterTitles) lines.push(`留到写的时候再定、现在不要问的：${laterTitles}`);
  segments.push(
    seg(
      'agenda',
      `待定问题（${open.length} 个）`,
      [status, ...(open.length ? [] : ['（目前没有待定问题）']), ...lines].join('\n'),
      listed < open.length,
    ),
  );
}

/**
 * 系统提示离得远，模型聊着聊着就会去抠细节，或者只在正文里说"登记了"却漏写代码块。
 * 紧跟着输入再提醒一次；提醒什么，由故事现在走到哪一步决定。
 */
function reminderText(input: ContextInput): string {
  if (!input.agenda || (input.mode !== 'brainstorm' && input.mode !== 'outline')) return '';
  const format =
    '只要提出了要作者决定的新问题，或者说了登记、定下、关掉某个待定问题，末尾就要附上 sw:agenda 代码块；都没有就不用附。不要在回复里提到这条提醒。';
  if (input.mode === 'outline')
    return `格式提醒：这次必须输出完整的 sw:outline 代码块，从开头一直到结局；没定的走向由你先拟，不要用提问代替。每章只写局面怎么变，不写细节。${format}`;
  const writing = input.chapters.some((c) => c.word_count > 0);
  const focus = writing
    ? '故事已经写起来了：围绕作者这次说的事来聊，不要另外抛出细节问题。'
    : input.outline.chapters.length
      ? '现在在打磨框架：关注主线是否成立、转折够不够有力、章节之间有没有因果。细节留到写那一章时再定，不要问。'
      : '现在在搭框架：这次要把从开头到结局的主线往前推进一步，缺的环节由你先拟走向。细节留到写的时候再定，不要问。';
  return `格式提醒：${focus}最多问 1 个问题，而且换个答案故事走向就会不同的才问。${format}`;
}

/** 作者刚在待办页答完的问题：放在本次输入前面，模型才不会以为自己问的没人回答 */
function justAnsweredText(agenda: ContextInput['agenda'], mode: WorkMode): string {
  if (mode !== 'brainstorm' && mode !== 'outline') return '';
  return (agenda?.justAnswered ?? [])
    .map((i) =>
      i.status === 'decided'
        ? `[Q${i.ref_no}] ${i.title}：${i.resolution.trim()}`
        : `[Q${i.ref_no}] ${i.title}：先不定，不用再问`,
    )
    .join('\n');
}

function historyText(m: ContextInput['history'][number]): string {
  if (m.role === 'assistant' && m.mode === 'write') {
    return `（已按要求写出章节正文，约 ${countWords(m.content)} 字，正文见章节内容）`;
  }
  return m.content.length > HISTORY_MSG_MAX_CHARS
    ? m.content.slice(0, HISTORY_MSG_MAX_CHARS) + '……'
    : m.content;
}

/** 组装一次请求的上下文（architecture §3.4） */
export function assembleContext(input: ContextInput): AssembledContext {
  const budget = input.budgetTokens ?? 24000;
  const segments: ContextSegment[] = [];

  const system = [input.systemBase, input.customSystemPrompt].filter(Boolean).join('\n\n');
  segments.push(seg('system', '系统提示', system));
  segments.push(seg('task', '任务指令', input.taskInstruction));

  if (input.premise?.trim()) segments.push(seg('premise', '作品简介', input.premise.trim()));

  if (input.length?.trim()) segments.push(seg('length', '篇幅', input.length.trim()));
  for (const t of input.templates ?? [])
    segments.push(seg('template', `我的模板 · ${t.name}`, t.content));

  const ch = input.chapter;
  const chNo = ch ? input.chapters.findIndex((c) => c.id === ch.id) + 1 : 0;

  if (
    ch &&
    input.beats.length &&
    (input.mode === 'write' || input.mode === 'beats' || input.mode === 'revise')
  ) {
    const text = input.beats
      .map((b, i) => `${i + 1}. ${b.text}${b.notes ? `（${b.notes}）` : ''}`)
      .join('\n');
    segments.push(seg('beats', `第${chNo}章节拍${input.mode === 'beats' ? '（现有）' : ''}`, text));
  }
  if (ch && input.storyMap)
    segments.push(seg('storymap', '故事图：本章事件与未回收伏笔', input.storyMap));
  if (
    ch &&
    input.bridges?.length &&
    (input.mode === 'write' || input.mode === 'beats' || input.mode === 'revise')
  )
    segments.push(
      seg(
        'bridges',
        '待圆事项（前文改过，作者决定在后面交代；找合适的地方自然地圆回来）',
        input.bridges.map((b, i) => `${i + 1}. ${b}`).join('\n'),
      ),
    );

  if (
    input.style &&
    (input.mode === 'write' || input.mode === 'beats' || input.mode === 'revise')
  ) {
    const styleText = formatStyle(input.style);
    if (styleText) segments.push(seg('style', '风格要求', styleText));
  }

  // 设定：常驻在前，其余按优先级；超出预算的标记为未注入
  if (input.bible?.length) {
    let left = input.bibleBudgetTokens ?? 8000;
    const sorted = [...input.bible].sort(
      (a, b) =>
        Number(b.match.by === 'constant') - Number(a.match.by === 'constant') ||
        b.entry.priority - a.entry.priority,
    );
    for (const { entry, match, sections, tracking } of sorted) {
      const typeLabel = BIBLE_TYPE_LABEL[entry.type] ?? '设定';
      const why = match.by === 'constant' ? '常驻' : `命中「${match.key}」`;
      const secNote = sections?.used.length
        ? ` · 分段：${sections.used.join('、')}${sections.skipped.length ? `（未注入：${sections.skipped.join('、')}）` : ''}`
        : '';
      const label = `设定 · ${entry.name}（${typeLabel}）· ${why}${secNote}${tracking ? ' · 含当前状态' : ''}`;
      const text = `${entry.name}（${typeLabel}）：${entry.content.trim()}`;
      const t = estimateTokens(text);
      if (t > left) {
        segments.push({
          kind: 'bible',
          label: `${label} · 超出预算未注入`,
          content: '',
          tokens: 0,
          truncated: true,
        });
        continue;
      }
      left -= t;
      segments.push(seg('bible', label, text));
    }
  }

  if (input.agenda) pushAgenda(segments, input.mode, input.agenda);

  const outlineText = formatOutline(input.outline);
  if (outlineText) segments.push(seg('outline', '全书大纲', outlineText));

  if (ch) {
    const list = input.chapters
      .map((c, i) => `${i + 1}. ${c.title || '（未命名）'}${c.id === ch.id ? '  ← 当前章节' : ''}`)
      .join('\n');
    segments.push(seg('chapters', '章节列表', list));
  }

  if (input.summaries?.length) {
    // 超预算时保留最近的章节
    let left = input.summaryBudgetTokens ?? 6000;
    const kept: string[] = [];
    for (let i = input.summaries.length - 1; i >= 0; i--) {
      const x = input.summaries[i]!;
      const line = `第${x.no}章 ${x.title || '（未命名）'}：${x.summary}`;
      const t = estimateTokens(line);
      if (t > left) break;
      left -= t;
      kept.unshift(line);
    }
    if (kept.length) {
      const dropped = input.summaries.length - kept.length;
      segments.push(
        seg(
          'summaries',
          `前情摘要${dropped ? `（省略较早的 ${dropped} 章）` : ''}`,
          kept.join('\n'),
          dropped > 0,
        ),
      );
    }
  }

  if (ch && input.prevChapterText) {
    const tail = tailText(input.prevChapterText, PREV_TAIL_CHARS);
    segments.push(
      seg('prev_tail', `第${chNo - 1}章结尾`, tail, tail.length < input.prevChapterText.length),
    );
  }

  if (ch && input.chapterText && input.mode === 'revise') {
    // 修改正文：给完整正文并编号段落，模型才能照抄原文、理解"第二段"
    const full = numberParagraphs(input.chapterText);
    const text = full.length > REVISE_MAX_CHARS ? full.slice(0, REVISE_MAX_CHARS) : full;
    segments.push(
      seg('chapter_text', `第${chNo}章正文（段落已编号）`, text, text.length < full.length),
    );
  } else if (ch && input.chapterText && input.mode !== 'write') {
    const tail = tailText(input.chapterText, CURRENT_TAIL_CHARS);
    segments.push(
      seg('chapter_text', `第${chNo}章现有正文`, tail, tail.length < input.chapterText.length),
    );
  }
  if (ch && input.chapterText && input.mode === 'write' && input.append) {
    const tail = tailText(input.chapterText, CURRENT_TAIL_CHARS);
    segments.push(
      seg(
        'chapter_text',
        `第${chNo}章已有正文（从这里续写）`,
        tail,
        tail.length < input.chapterText.length,
      ),
    );
  }

  if (ch && input.chapterText.trim() && input.mode === 'write' && !input.append) {
    const old = input.chapterText;
    if (wantsAnything(input.userInput)) {
      // 只说"换个写法"：给全文的话 AI 会照着走，几稿就都差不多。只给开头结尾，让它避开
      segments.push(
        seg(
          'chapter_text',
          `第${chNo}章上一稿的开头和结尾`,
          `作者要你另写一稿，拿来和上一稿比较，所以要明显不同：换一个切入的时间点和场面，换场面的顺序和详略，换一批细节、动作和对话，换一种收尾。发生的事仍以大纲、节拍和作者说过的为准。不要在正文外说明改了什么。\n\n上一稿这样开头，不要再这样写：\n${old.slice(0, 300)}\n\n上一稿这样结尾，不要再这样写：\n${old.slice(-200)}`,
          true,
        ),
      );
    } else {
      const text = old.slice(0, REVISE_MAX_CHARS);
      segments.push(
        seg(
          'chapter_text',
          `第${chNo}章上一稿`,
          `作者要你另写一稿，拿来和这一稿比较。作者要求保留或修改的地方照做；没提到的，发生的事以大纲、节拍为准，写法要有明显不同：换切入点、场面安排、细节和句子，不要沿用原句，也不要在正文外说明改了什么。\n\n${text}`,
          text.length < old.length,
        ),
      );
    }
  }

  const answered = justAnsweredText(input.agenda, input.mode);
  if (answered) segments.push(seg('agenda_answers', '作者刚在待办页回答的问题', answered));

  const reminder = reminderText(input);
  if (reminder) segments.push(seg('reminder', '格式提醒', reminder));

  // 对话历史：按预算从最新往前保留
  const fixed = segments.reduce((s, x) => s + x.tokens, 0) + estimateTokens(input.userInput);
  let remaining = budget - fixed;
  const kept: ChatMessage[] = [];
  let dropped = 0;
  for (let i = input.history.length - 1; i >= 0; i--) {
    const m = input.history[i]!;
    if (m.role === 'system') continue;
    // 失败的回复没有内容，不发
    if (m.role === 'assistant' && !m.content.trim()) continue;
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
    content: kept
      .map((m) => `${m.role === 'user' ? '作者' : 'AI'}：${String(m.content)}`)
      .join('\n\n'),
    tokens: historyTokens,
    truncated: dropped > 0,
  });

  const contextBlocks: string[] = [];
  let bibleAdded = false;
  for (const s of segments) {
    // agenda_answers 跟在本次输入里发
    if (['system', 'task', 'history', 'template', 'agenda_answers', 'reminder'].includes(s.kind))
      continue;
    if (s.kind === 'bible') {
      if (bibleAdded) continue;
      bibleAdded = true;
      const items = segments
        .filter((x) => x.kind === 'bible' && x.content)
        .map((x) => `- ${x.content}`);
      if (items.length) contextBlocks.push(`【设定】\n${items.join('\n')}`);
      continue;
    }
    contextBlocks.push(`【${s.label}】\n${s.content}`);
  }
  const extras = (input.templates ?? []).map((t) => `【作者的附加要求：${t.name}】\n${t.content}`);
  const systemContent = [system, ...contextBlocks, input.taskInstruction, ...extras].join('\n\n');

  const userContent = input.userInput || defaultUserInput(input.mode, chNo, ch?.title ?? '');
  segments.push(seg('input', '本次输入', userContent));

  const messages: ChatMessage[] = [
    { role: 'system', content: systemContent },
    ...kept,
    {
      role: 'user',
      content: [
        answered && `【你上次提问之后，我已经在待办页回答了这些问题】\n${answered}`,
        userContent,
        reminder && `（${reminder}）`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
  const totalTokens = segments.reduce((s, x) => s + x.tokens, 0);
  return { messages, segments, totalTokens };
}

/** 作者只说了"再写一版""换个写法"，没有具体要求 */
function wantsAnything(input: string): boolean {
  const rest = input
    .replace(
      /请|帮我|给我|麻烦|第.{1,3}章|[这本]一?章|[全整]章|重新?写|再写|另写|再来|换|[一1]?个?(?:版本|[版稿遍])|[一1]?种?写法|[一1]下|不一样的|不同的|试试|看看|把|吧|了/g,
      '',
    )
    .replace(/[\p{P}\s]/gu, '');
  return rest.length < 3;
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
