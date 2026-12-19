import type { ChapterDTO, TurnEvent, WritingPace } from '@sw/shared';
import {
  countWords,
  estimateTokens,
  matchEntry,
  splitSwBlocks,
  tailText,
  turnRequestSchema,
  writingParts,
} from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { cleanProse } from './clean.ts';
import { agendaInput, applyAgendaBlocks } from './agenda.ts';
import { assembleContext } from './context.ts';
import { lengthSegment, partInstruction } from './length.ts';
import { recordTurn, withoutRecords } from './record.ts';
import { mapContextFor } from './storymap.ts';
import { render, type PromptKey } from './prompts.ts';
import { describeLLMError } from '../llm/errors.ts';
import { DEFAULT_MAX_TOKENS, type ChatMessage, type StreamResult } from '../llm/types.ts';
import { chaptersNeedingSummary, ensureSummary } from './summarize.ts';

export { cleanProse };

const TASK_BY_MODE = {
  brainstorm: 'chat',
  outline: 'outline',
  beats: 'beats',
  write: 'write',
  revise: 'revise',
} as const;

/** 关键词扫描范围：最近几条对话 */
const SCAN_HISTORY_MESSAGES = 4;

function writePromptKey(pace: WritingPace, cont: boolean): PromptKey {
  if (cont || pace === 'freeform') return 'mode.write_freeform';
  if (pace === 'quick') return 'mode.write_quick';
  if (pace === 'beat_by_beat') return 'mode.write_beat';
  if (pace === 'cowrite') return 'mode.write_cowrite';
  return 'mode.write';
}

/** 写作结果接在已有正文后面（而不是整章替换）的情况 */
const appends = (pace: WritingPace, cont: boolean) =>
  cont || pace === 'freeform' || pace === 'beat_by_beat' || pace === 'cowrite';

/**
 * 作者在对话里表示"这章可以了 / 可以写下一章了"（FR-7 触发之一）。
 * 只用于弹出定稿建议卡片，作者确认后才会生成摘要，因此宁可宽松。
 */
const READY_PATTERNS = [
  /下一章|下章|下一节/,
  /定稿/,
  /(差不多|可以|准备好?).{0,4}(开始)?(写|动笔)(?!得)/,
  /(这|本)章.{0,4}(就这样|可以了|没问题|完成|写完|OK|ok)/,
];
export const looksReadyToMoveOn = (text: string) => READY_PATTERNS.some((r) => r.test(text));
/** "改好了"：修改告一段落（FR-9a 触发之二） */
export const looksDoneEditing = (text: string) =>
  /(改|修改|修订|调整)(好|完)了|改得差不多/.test(text) || looksReadyToMoveOn(text);

/** 定稿建议的目标：当前章（含）之前最后一个有正文但未定稿的章节 */
function finalizeCandidate(chapters: ChapterDTO[], current: ChapterDTO | null) {
  const upto = current ? chapters.findIndex((c) => c.id === current.id) : chapters.length - 1;
  for (let i = upto; i >= 0; i--) {
    const c = chapters[i]!;
    if (c.word_count > 0) return c.status === 'final' ? null : { chapter: c, no: i + 1 };
  }
  return null;
}

/**
 * 处理一次回合（architecture §3.1）。所有事件通过 emit 推给前端（SSE）。
 * 只在用户操作时调用；不会自行发起后续调用。
 */
export async function runTurn(
  repos: Repos,
  projectId: string,
  rawInput: unknown,
  emit: (e: TurnEvent) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const req = turnRequestSchema.parse(rawInput);
  const { projects, conversations, providers, prompts, bible, summaries, proposals, agenda } =
    repos;
  const project = projects.get(projectId);
  if (conversations.projectOf(req.conversation_id) !== projectId)
    throw new HttpError(404, '对话不存在');

  const chapter = req.chapter_id ? projects.chapter(projectId, req.chapter_id) : null;
  const pace = projects.effectivePace(projectId, chapter?.id);

  if ((req.mode === 'beats' || req.mode === 'write' || req.mode === 'revise') && !chapter) {
    throw new HttpError(422, '请先选择一个章节');
  }
  const cont = req.mode === 'write' && req.write_action === 'continue';
  /** 直接写出整章：不受写作节奏限制，没确认节拍也可以 */
  // 重新生成时沿用原来那次的方式和模板
  const prior =
    req.regenerate && req.parent_id ? conversations.message(req.parent_id).target : null;
  const direct =
    req.mode === 'write' && !cont && (req.write_action ?? prior?.write_action) === 'direct';
  let beatPlan = chapter ? projects.beats(projectId, chapter.id) : null;
  // 重写一章：写上一稿时用的节拍已经过时，带着它只会写回原来的情节
  if (direct && !req.regenerate && chapter && beatPlan) {
    const head = projects.headVersion(projectId, chapter.id);
    if (head?.content.trim() && (beatPlan.updated_at ?? '') < head.created_at)
      beatPlan = { ...beatPlan, beats: [], confirmed: false };
  }
  if (
    req.mode === 'write' &&
    !cont &&
    !direct &&
    (pace === 'planned' || pace === 'beat_by_beat') &&
    !beatPlan?.confirmed
  ) {
    throw new HttpError(
      409,
      '当前写作节奏需要先确认本章节拍。可以先规划节拍，或把本章节奏切换为"直接写"/"自由续写"。',
    );
  }
  const beatNo =
    req.mode === 'write' && !cont && !direct && pace === 'beat_by_beat'
      ? (beatPlan?.progress ?? 0) + 1
      : 0;
  if (beatNo && beatNo > (beatPlan?.beats.length ?? 0))
    throw new HttpError(409, '本章的节拍都写完了。可以继续修改，或者标记定稿。');
  if (cont && !(chapter && projects.headVersion(projectId, chapter.id)?.content.trim()))
    throw new HttpError(422, '这一章还没有正文，没法续写');
  if (
    req.mode === 'revise' &&
    !(chapter && projects.headVersion(projectId, chapter.id)?.content.trim())
  )
    throw new HttpError(422, '这一章还没有正文，没有可修改的内容');

  const route = providers.resolve(TASK_BY_MODE[req.mode]);

  // ---- 0. 开始规划/写作某章前，补上前面章节缺失的摘要（FR-7 触发之三） ----
  if (chapter && (req.mode === 'beats' || req.mode === 'write')) {
    for (const { chapter: c, no } of chaptersNeedingSummary(repos, projectId, chapter.id)) {
      if (signal?.aborted) break;
      await emit({ type: 'status', text: `正在为第${no}章《${c.title || '未命名'}》生成摘要…` });
      try {
        await ensureSummary(repos, projectId, c.id, { signal });
      } catch (e) {
        await emit({
          type: 'status',
          text: `第${no}章摘要生成失败，已跳过：${describeLLMError(e)}`,
        });
      }
    }
  }

  // ---- 1. 写入用户消息（重新生成时复用原用户消息） ----
  let userMessageId: string | null;
  let userText: string;
  const templateId = req.template_id ?? prior?.template_id ?? null;
  if (req.regenerate) {
    if (!req.parent_id) throw new HttpError(400, '重新生成需要指定用户消息');
    const um = conversations.message(req.parent_id);
    if (um.role !== 'user') throw new HttpError(400, '只能对用户消息重新生成');
    userMessageId = um.id;
    userText = um.content;
  } else {
    const parent =
      req.parent_id === undefined ? conversations.activeLeaf(req.conversation_id) : req.parent_id;
    userText = req.input;
    userMessageId = conversations.insert({
      conversation_id: req.conversation_id,
      parent_id: parent ?? null,
      role: 'user',
      mode: req.mode,
      content: req.input,
      target: {
        chapter_id: chapter?.id ?? null,
        ...(templateId ? { template_id: templateId } : {}),
        ...(direct ? { write_action: 'direct' } : {}),
      },
    });
  }

  const history = conversations
    .pathTo(userMessageId)
    .slice(0, -1)
    .map((m) => ({
      role: m.role,
      mode: m.mode,
      content: m.content,
      target: null,
      created_at: m.created_at,
    }));

  // ---- 2. 组装上下文 ----
  const chapters = projects.chapters(projectId);
  const branch = projects.branch(projectId);
  const idx = chapter ? chapters.findIndex((c) => c.id === chapter.id) : -1;
  const prev = idx > 0 ? chapters[idx - 1] : undefined;
  const chNo = idx + 1;
  const beat = beatNo ? beatPlan!.beats[beatNo - 1]! : null;
  const vars = {
    title: project.title,
    chapter_no: chNo,
    chapter_title: chapter?.title || `第${chNo}章`,
    beat_no: beatNo,
    beat_total: beatPlan?.beats.length ?? 0,
    beat_text: beat ? `${beat.text}${beat.notes ? `（${beat.notes}）` : ''}` : '',
  };
  const append = req.mode === 'write' && !direct && appends(pace, cont);
  const instructionKey: PromptKey =
    req.mode !== 'write'
      ? (`mode.${req.mode}` as PromptKey)
      : direct
        ? beatPlan?.confirmed
          ? 'mode.write'
          : 'mode.write_quick'
        : writePromptKey(pace, cont);
  const taskInstruction = render(prompts.get(instructionKey), vars);
  const outline = projects.outline(projectId).data;
  const chapterText = chapter ? (projects.headVersion(projectId, chapter.id)?.content ?? '') : '';
  const prevChapterText = prev ? (projects.headVersion(projectId, prev.id)?.content ?? '') : '';
  const beats = beatPlan?.beats ?? [];

  // 设定关键词扫描：本次输入 + 最近对话 + 本章节拍/标题/大纲要点 + 前后文末尾
  const scanText = [
    userText,
    project.description,
    ...history.slice(-SCAN_HISTORY_MESSAGES).map((m) => m.content),
    ...beats.map((b) => `${b.text} ${b.notes}`),
    chapter?.title ?? '',
    idx >= 0 ? (outline.chapters[idx]?.gist ?? '') : '',
    prevChapterText ? tailText(prevChapterText, 1500) : '',
    chapterText ? tailText(chapterText, 2000) : '',
  ].join('\n');
  const aliases = repos.characters.aliasMap(projectId);
  const matchedBible = bible.list(projectId).flatMap((entry) => {
    // 人物的别名也参与关键词匹配（FR-19）
    const extra = aliases.get(entry.id);
    const match = matchEntry(
      extra ? { ...entry, keys: [...entry.keys, ...extra] } : entry,
      scanText,
    );
    if (!match) return [];
    // 有分段的条目按分段注入（FR-18），遵守每段的"写作时注入"设置
    const composed = repos.portrait.compose(projectId, entry, scanText);
    // 人物：附上截至上一章的状态、关系和近期经历（FR-19）
    const tracking =
      entry.type === 'character' && idx > 0
        ? repos.characters.contextFor(projectId, entry.id, idx + 1)
        : '';
    return [
      {
        entry: {
          ...entry,
          content: tracking ? `${composed.text}\n【跟踪记录】\n${tracking}` : composed.text,
        },
        tracking: !!tracking,
        match,
        sections: { used: composed.used, skipped: composed.skipped },
      },
    ];
  });

  // 前情摘要：当前章之前（没选章节时用全部）
  const summaryList = (idx >= 0 ? chapters.slice(0, idx) : chapters).flatMap((c) => {
    const row = summaries.row(c.id, branch.id);
    return row ? [{ no: chapters.indexOf(c) + 1, title: c.title, summary: row.summary }] : [];
  });

  const chapterTarget = chapter ? projects.chapterTarget(projectId, chapter.id) : null;
  const templates = repos.templates
    .forTurn(projectId, req.mode, templateId)
    .map((t) => ({ name: t.name, content: render(t.content, { ...vars, input: userText }) }));

  const ctx = assembleContext({
    length: lengthSegment({
      project,
      mode: req.mode,
      chapterTarget,
      chapterNo: chNo,
      writtenWords: chapters.reduce((s, c) => s + c.word_count, 0),
      chapterWritten: chapter?.word_count ?? 0,
    }),
    templates,
    bridges: chapter ? repos.impact.openBridgesFor(projectId, chapter.id).map((b) => b.text) : [],
    systemBase: render(prompts.get('system.base'), vars),
    customSystemPrompt: project.custom_system_prompt,
    taskInstruction,
    premise: project.description,
    mode: req.mode,
    pace,
    append,
    outline,
    chapters,
    chapter,
    chapterText,
    prevChapterText,
    beats,
    history,
    userInput: userText,
    bible: matchedBible,
    style: bible.style(projectId),
    summaries: summaryList,
    agenda: agendaInput(agenda, projectId, history),
    storyMap:
      chapter && (req.mode === 'beats' || req.mode === 'write' || req.mode === 'revise')
        ? mapContextFor(repos, projectId, chapter.id, req.mode)
        : undefined,
  });
  const snapshotId = conversations.saveSnapshot(ctx.segments, ctx.totalTokens);

  // ---- 3. 助手消息占位 ----
  const assistantId = conversations.insert({
    conversation_id: req.conversation_id,
    parent_id: userMessageId,
    role: 'assistant',
    mode: req.mode,
    content: '',
    target: { chapter_id: chapter?.id ?? null },
    model: route.model,
    status: 'streaming',
  });
  conversations.setActiveLeaf(req.conversation_id, assistantId);

  await emit({
    type: 'start',
    user_message_id: req.regenerate ? null : userMessageId,
    assistant_message_id: assistantId,
    model: route.model,
  });
  await emit({
    type: 'context',
    segments: ctx.segments.map(({ content: _c, ...s }) => s),
    total_tokens: ctx.totalTokens,
  });

  // ---- 4. 流式生成 ----
  // 写整章且定了字数：长章节分几次接着写，每次带上剩余字数，才能真的写到目标长度
  const target = req.mode === 'write' && !append ? chapterTarget : null;
  const parts = writingParts(target);
  const lastUser = ctx.messages[ctx.messages.length - 1]!;
  const askWith = (extra: string): ChatMessage => ({
    role: 'user',
    content: `${String(lastUser.content)}\n\n${extra}`,
  });
  let output = '';
  let status: 'done' | 'stopped' | 'error' = 'done';
  const usages: NonNullable<StreamResult['usage']>[] = [];
  let finishReason: string | null | undefined;
  // 思考进度：最多每 0.3 秒报一次
  let thinking = 0;
  let thinkingSentAt = 0;
  const onThinking = (text: string) => {
    thinking += estimateTokens(text);
    if (Date.now() - thinkingSentAt < 300) return;
    thinkingSentAt = Date.now();
    void emit({ type: 'thinking', tokens: thinking });
  };
  let errorMsg: string | null = null;
  let asked = 0;
  for (let part = 1; part <= parts && status === 'done'; part++) {
    let messages = ctx.messages;
    let maxTokens = route.params.max_tokens;
    if (target) {
      const ask = partInstruction({
        target,
        part,
        parts,
        written: countWords(output),
        bias: asked ? countWords(output) / asked : 1,
        unit: project.length_unit,
      });
      asked += ask.words;
      const head = ctx.messages.slice(0, -1);
      messages =
        part === 1
          ? [...head, askWith(ask.text)]
          : [
              ...head,
              lastUser,
              { role: 'assistant', content: cleanProse(output) },
              { role: 'user', content: ask.text },
            ];
      maxTokens ??= Math.max(DEFAULT_MAX_TOKENS, ask.words * 2 + 1000);
    }
    const send = async (text: string) => {
      output += text;
      await emit({ type: 'delta', text });
      if (req.mode === 'write' && chapter)
        await emit({ type: 'chapter_delta', chapter_id: chapter.id, text });
    };
    if (part > 1) await send('\n\n');
    try {
      const gen = route.client.stream(messages, {
        model: route.model,
        temperature: route.params.temperature,
        top_p: route.params.top_p,
        max_tokens: maxTokens,
        signal,
        onThinking,
      });
      for (;;) {
        const r = await gen.next();
        if (r.done) {
          if (r.value?.usage) usages.push(r.value.usage);
          finishReason = r.value?.finish_reason;
          // 还在等回应时点了停止，生成器会安静地结束
          if (signal?.aborted) status = 'stopped';
          break;
        }
        await send(r.value);
        if (signal?.aborted) {
          status = 'stopped';
          break;
        }
      }
    } catch (e) {
      if (signal?.aborted) status = 'stopped';
      else {
        status = 'error';
        errorMsg = describeLLMError(e);
      }
    }
  }
  if (status === 'done' && !output.trim()) {
    status = 'error';
    errorMsg =
      finishReason === 'length'
        ? 'AI 想得太久，输出额度用完了还没写出内容。再试一次通常就行；反复出现时，在设置里把"单次最大输出"调大。'
        : '模型没有返回任何内容。点“重新生成”再试一次；反复出现时，换一个模型试试。';
  }
  const sum = (k: 'prompt_tokens' | 'completion_tokens') =>
    usages.reduce((n, u) => n + (u[k] ?? 0), 0);
  const usage =
    usages.length > 1
      ? { prompt_tokens: sum('prompt_tokens'), completion_tokens: sum('completion_tokens') }
      : usages[0];

  // ---- 5. 解析与落库 ----
  let chapterVersionId: string | undefined;
  let parsed: ReturnType<typeof splitSwBlocks> | null = null;
  if (req.mode === 'write' && chapter) {
    const prose = cleanProse(output);
    if (prose) {
      const existing = projects.headVersion(projectId, chapter.id)?.content ?? '';
      const content = append && existing ? `${existing.trimEnd()}\n\n${prose}` : prose;
      const note =
        status !== 'done'
          ? '生成被中断，内容不完整'
          : beatNo
            ? `第${beatNo}个节拍`
            : append && existing
              ? 'AI 接写'
              : '';
      chapterVersionId = projects.saveContent(projectId, chapter.id, content, 'ai', note, {
        request: userText,
      }).id;
      if (beatNo && status === 'done') projects.setBeatProgress(projectId, chapter.id, beatNo);
    }
  } else {
    parsed = splitSwBlocks(output);
  }

  conversations.finish(assistantId, {
    content: output,
    // 失败原因跟消息存在一起，刷新后还看得到
    parsed: errorMsg ? { ...(parsed ?? { text: output, blocks: [] }), error: errorMsg } : parsed,
    status: errorMsg && !output ? 'error' : status,
    context_snapshot_id: snapshotId,
    token_usage: usage ?? null,
  });

  // 聊完再登记：回复已经存好，登记失败也不影响它
  if (req.mode === 'brainstorm' && parsed && status === 'done' && userText.trim()) {
    await emit({ type: 'status', text: '回复写完了，正在记下定好的内容…' });
    try {
      const blocks = await recordTurn(repos, {
        title: project.title,
        before: withoutRecords(history.findLast((m) => m.role === 'assistant')?.content ?? ''),
        author: userText,
        partner: parsed.text,
        bible: bible.list(projectId),
        agenda: agenda.list(projectId),
        signal,
      });
      if (blocks.length) {
        parsed = { ...parsed, blocks: [...parsed.blocks, ...blocks] };
        conversations.setParsed(assistantId, parsed);
      }
    } catch (e) {
      if (!signal?.aborted)
        await emit({ type: 'status', text: `这一轮没能自动登记：${describeLLMError(e)}` });
    }
  }

  // 提议：设定变更（sw:proposals）进入待确认；不直接写入设定集
  for (const b of parsed?.blocks ?? []) {
    if (b.kind === 'proposals' && b.value !== undefined)
      proposals.createFromBlock(projectId, assistantId, b.value);
  }
  // 正文修改（sw:revision）：每处修改成为待确认卡片，确认后才改正文
  if (req.mode === 'revise' && chapter)
    for (const b of parsed?.blocks ?? [])
      if (b.kind === 'revision' && b.value !== undefined)
        proposals.createChapterEdits(projectId, assistantId, chapter.id, b.value);
  // 待办（sw:agenda）：登记新问题，关闭作者已经答过的问题
  applyAgendaBlocks(repos, projectId, assistantId, parsed?.blocks ?? []);
  // 定稿建议卡片
  if (req.mode !== 'write' && status === 'done' && looksReadyToMoveOn(userText)) {
    const cand = finalizeCandidate(chapters, chapter);
    if (cand) {
      proposals.createFinalizeSuggestion(
        projectId,
        assistantId,
        cand.chapter.id,
        `第${cand.no}章《${cand.chapter.title || '未命名'}》`,
      );
    }
  }

  // 前文有还没检查的修改：提议检查对后文的影响（FR-9a，作者确认后才分析）
  if (req.mode !== 'write' && status === 'done' && looksDoneEditing(userText)) {
    chapters.forEach((c, i) => {
      if (repos.impact.openChange(projectId, c.id)?.status === 'unchecked')
        proposals.createImpactSuggestion(
          projectId,
          assistantId,
          c.id,
          `第${i + 1}章《${c.title || '未命名'}》`,
        );
    });
  }

  if (errorMsg) {
    await emit({ type: 'error', error: errorMsg });
  }
  const [message] = agenda.attach(proposals.attach([conversations.message(assistantId)]));
  await emit({ type: 'done', message: message!, chapter_version_id: chapterVersionId });
}
