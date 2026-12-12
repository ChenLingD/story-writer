import type { ChapterDTO, DraftImportDTO, MessageDTO } from '@sw/shared';
import { draftImportSchema, splitSwBlocks } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { render } from './prompts.ts';

/** 一次送给模型的草稿上限（字）；超过时每章只取开头 */
const DRAFT_MAX = 60_000;

/** 导入草稿（FR-11）：按顺序追加为新章节，每章一个"导入"版本 */
export function importDraft(repos: Repos, projectId: string, input: unknown): DraftImportDTO {
  const p = draftImportSchema.parse(input);
  const note = p.file_name ? `导入自 ${p.file_name}` : '导入草稿';
  const created: ChapterDTO[] = [];
  for (const ch of p.chapters) {
    const c = repos.projects.createChapter(projectId, { title: ch.title.trim().slice(0, 80) });
    if (ch.content.trim()) repos.projects.saveContent(projectId, c.id, ch.content, 'import', note);
    created.push(c);
  }
  const all = repos.projects.chapters(projectId);
  return { chapters: all.filter((c) => created.some((x) => x.id === c.id)) };
}

function draftText(repos: Repos, projectId: string, chapterIds: string[]) {
  const all = repos.projects.chapters(projectId);
  const picked = all
    .map((c, i) => ({ c, no: i + 1 }))
    .filter(({ c }) => !chapterIds.length || chapterIds.includes(c.id))
    .map(({ c, no }) => ({
      head: `## 第${no}章 ${c.title}`.trim(),
      text: repos.projects.headVersion(projectId, c.id)?.content ?? '',
    }))
    .filter((x) => x.text.trim());
  if (!picked.length) throw new HttpError(409, '导入的章节里没有正文，没有可整理的内容');
  const total = picked.reduce((n, x) => n + x.text.length, 0);
  const per = total > DRAFT_MAX ? Math.max(400, Math.floor(DRAFT_MAX / picked.length)) : Infinity;
  return {
    count: picked.length,
    excerpted: total > DRAFT_MAX,
    text: picked
      .map(
        (x) => `${x.head}\n${x.text.length > per ? `${x.text.slice(0, per)}……（后略）` : x.text}`,
      )
      .join('\n\n'),
  };
}

/**
 * 让 AI 通读导入的草稿：先说明它的理解，再把人物、设定整理成提议卡片。
 * 结果作为一轮对话追加到当前对话里，卡片的确认流程和平时一样。
 */
export async function extractFromDraft(
  repos: Repos,
  projectId: string,
  input: { chapter_ids?: string[]; file_name?: string },
  signal?: AbortSignal,
): Promise<MessageDTO> {
  const { projects, conversations, proposals, bible, prompts } = repos;
  const project = projects.get(projectId);
  const draft = draftText(repos, projectId, input.chapter_ids ?? []);
  const existing = bible
    .list(projectId)
    .map((e) => `- [${e.type}] ${e.name}：${e.content.replace(/\s+/g, ' ').slice(0, 120)}`)
    .join('\n');
  const system = [
    render(prompts.get('system.base'), { title: project.title }),
    render(prompts.get('import.extract'), {
      file_name: input.file_name || project.title,
      chapter_count: draft.count,
      excerpt_note: draft.excerpted ? '（草稿较长，下面每章只节选了开头部分）' : '',
      existing: existing || '（还没有）',
      draft: draft.text,
    }),
  ].join('\n\n');

  const route = repos.providers.resolve('extract');
  let out = '';
  const gen = route.client.stream(
    [
      { role: 'system', content: system },
      { role: 'user', content: '请通读草稿，说明你的理解，并整理人物和设定。' },
    ],
    {
      model: route.model,
      temperature: route.params.temperature,
      max_tokens: route.params.max_tokens,
      signal,
    },
  );
  for (;;) {
    const r = await gen.next();
    if (r.done) break;
    out += r.value;
  }
  if (!out.trim()) throw new HttpError(502, '模型没有返回内容，请重试');

  // 作为一轮对话记下来：作者"请整理" → AI 的理解 + 提议卡片
  const conv = conversations.forProject(projectId, projects.branch(projectId).id);
  const userId = conversations.insert({
    conversation_id: conv,
    parent_id: conversations.activeLeaf(conv),
    role: 'user',
    mode: 'brainstorm',
    content: `（导入了草稿${input.file_name ? `《${input.file_name}》` : ''}，共 ${draft.count} 章）请通读草稿，整理出人物和设定。`,
  });
  const parsed = splitSwBlocks(out);
  const assistantId = conversations.insert({
    conversation_id: conv,
    parent_id: userId,
    role: 'assistant',
    mode: 'brainstorm',
    content: out,
    model: route.model,
  });
  conversations.finish(assistantId, { content: out, parsed, status: 'done' });
  conversations.setActiveLeaf(conv, assistantId);
  for (const b of parsed.blocks)
    if (b.kind === 'proposals' && b.value !== undefined)
      proposals.createFromBlock(projectId, assistantId, b.value);
  return proposals.attach([conversations.message(assistantId)])[0]!;
}
