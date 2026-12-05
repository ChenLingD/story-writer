import type { TurnEvent, WritingPace } from '@sw/shared';
import { splitSwBlocks, turnRequestSchema } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { assembleContext } from './context.ts';
import { render, type PromptKey } from './prompts.ts';

const TASK_BY_MODE = {
  brainstorm: 'chat',
  outline: 'outline',
  beats: 'beats',
  write: 'write',
  revise: 'revise',
} as const;

function writePromptKey(pace: WritingPace): PromptKey {
  if (pace === 'quick') return 'mode.write_quick';
  if (pace === 'freeform') return 'mode.write_freeform';
  return 'mode.write';
}

/** 写作输出清理：去掉模型偶尔包上的代码围栏 */
export function cleanProse(text: string): string {
  return text
    .replace(/^\s*```[a-z]*\s*\n/i, '')
    .replace(/\n```\s*$/, '')
    .trim();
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
  const { projects, conversations, providers, prompts } = repos;
  const project = projects.get(projectId);
  if (conversations.projectOf(req.conversation_id) !== projectId) throw new HttpError(404, '对话不存在');

  const chapter = req.chapter_id ? projects.chapter(projectId, req.chapter_id) : null;
  const pace = projects.effectivePace(projectId, chapter?.id);

  if (req.mode === 'revise') throw new HttpError(422, '修订模式将在 M4 实现');
  if ((req.mode === 'beats' || req.mode === 'write') && !chapter) {
    throw new HttpError(422, '请先选择一个章节');
  }
  const beatPlan = chapter ? projects.beats(projectId, chapter.id) : null;
  if (req.mode === 'write' && pace !== 'quick' && pace !== 'freeform' && !beatPlan?.confirmed) {
    throw new HttpError(409, '当前写作节奏需要先确认本章节拍。可以先规划节拍，或把本章节奏切换为"快速"/"自由续写"。');
  }

  const route = providers.resolve(TASK_BY_MODE[req.mode]);

  // ---- 1. 写入用户消息（重新生成时复用原用户消息） ----
  let userMessageId: string | null;
  let userText: string;
  if (req.regenerate) {
    if (!req.parent_id) throw new HttpError(400, '重新生成需要指定用户消息');
    const um = conversations.message(req.parent_id);
    if (um.role !== 'user') throw new HttpError(400, '只能对用户消息重新生成');
    userMessageId = um.id;
    userText = um.content;
  } else {
    const parent = req.parent_id === undefined ? conversations.activeLeaf(req.conversation_id) : req.parent_id;
    userText = req.input;
    userMessageId = conversations.insert({
      conversation_id: req.conversation_id,
      parent_id: parent ?? null,
      role: 'user',
      mode: req.mode,
      content: req.input,
      target: { chapter_id: chapter?.id ?? null },
    });
  }

  const history = conversations
    .pathTo(userMessageId)
    .slice(0, -1)
    .map((m) => ({ role: m.role, mode: m.mode, content: m.content, target: null }));

  // ---- 2. 组装上下文 ----
  const chapters = projects.chapters(projectId);
  const idx = chapter ? chapters.findIndex((c) => c.id === chapter.id) : -1;
  const prev = idx > 0 ? chapters[idx - 1] : undefined;
  const chNo = idx + 1;
  const vars = { title: project.title, chapter_no: chNo, chapter_title: chapter?.title || `第${chNo}章` };
  const instructionKey: PromptKey = req.mode === 'write' ? writePromptKey(pace) : (`mode.${req.mode}` as PromptKey);
  const taskInstruction = render(prompts.get(instructionKey), vars);

  const ctx = assembleContext({
    systemBase: render(prompts.get('system.base'), vars),
    customSystemPrompt: project.custom_system_prompt,
    taskInstruction,
    mode: req.mode,
    pace,
    outline: projects.outline(projectId).data,
    chapters,
    chapter,
    chapterText: chapter ? (projects.headVersion(projectId, chapter.id)?.content ?? '') : '',
    prevChapterText: prev ? (projects.headVersion(projectId, prev.id)?.content ?? '') : '',
    beats: beatPlan?.beats ?? [],
    history,
    userInput: userText,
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

  await emit({ type: 'start', user_message_id: req.regenerate ? null : userMessageId, assistant_message_id: assistantId, model: route.model });
  await emit({
    type: 'context',
    segments: ctx.segments.map(({ content: _c, ...s }) => s),
    total_tokens: ctx.totalTokens,
  });

  // ---- 4. 流式生成 ----
  let output = '';
  let status: 'done' | 'stopped' | 'error' = 'done';
  let usage: object | undefined;
  let errorMsg: string | null = null;
  try {
    const gen = route.client.stream(ctx.messages, {
      model: route.model,
      temperature: route.params.temperature,
      top_p: route.params.top_p,
      max_tokens: route.params.max_tokens,
      signal,
    });
    for (;;) {
      const r = await gen.next();
      if (r.done) {
        usage = r.value?.usage;
        break;
      }
      output += r.value;
      await emit({ type: 'delta', text: r.value });
      if (req.mode === 'write' && chapter) await emit({ type: 'chapter_delta', chapter_id: chapter.id, text: r.value });
      if (signal?.aborted) {
        status = 'stopped';
        break;
      }
    }
  } catch (e) {
    if (signal?.aborted) status = 'stopped';
    else {
      status = 'error';
      errorMsg = e instanceof Error ? e.message : String(e);
    }
  }

  // ---- 5. 解析与落库 ----
  let chapterVersionId: string | undefined;
  let parsed: ReturnType<typeof splitSwBlocks> | null = null;
  if (req.mode === 'write' && chapter) {
    const prose = cleanProse(output);
    if (prose) {
      const existing = projects.headVersion(projectId, chapter.id)?.content ?? '';
      const content = pace === 'freeform' && existing ? `${existing.trimEnd()}\n\n${prose}` : prose;
      const note = status === 'done' ? '' : '生成被中断，内容不完整';
      chapterVersionId = projects.saveContent(projectId, chapter.id, content, 'ai', note).id;
    }
  } else {
    parsed = splitSwBlocks(output);
  }

  conversations.finish(assistantId, {
    content: output,
    parsed,
    status: errorMsg && !output ? 'error' : status,
    context_snapshot_id: snapshotId,
    token_usage: usage ?? null,
  });

  if (errorMsg) {
    await emit({ type: 'error', error: errorMsg });
  }
  await emit({ type: 'done', message: conversations.message(assistantId), chapter_version_id: chapterVersionId });
}
