import type { ChapterSummaryDTO } from '@sw/shared';
import type { Repos } from '../repo/index.ts';
import { contentHash } from '../repo/summaries.ts';
import { render } from './prompts.ts';
import { cleanProse } from './clean.ts';

/** 摘要时正文最多送多少字（超出时保留开头和结尾） */
const MAX_CHARS = 40000;

export type SummaryOutcome = {
  status: 'generated' | 'unchanged' | 'locked' | 'empty';
  summary: ChapterSummaryDTO | null;
};

/**
 * 生成或复用章节摘要（PRD FR-7）。
 * - 正文哈希与已有摘要一致 → 不调用模型（unchanged）
 * - 摘要被用户手动改过 → 不覆盖（locked），除非 force
 * 只在定稿、确认定稿建议、开始写后续章节时调用，编辑正文本身不会触发。
 */
export async function ensureSummary(
  repos: Repos,
  projectId: string,
  chapterId: string,
  opts: { force?: boolean; signal?: AbortSignal } = {},
): Promise<SummaryOutcome> {
  // 同一章同一时间只跑一个摘要任务：已有任务时等它结束，再重新检查哈希（通常就直接复用了）
  const key = `${repos.projects.branch(projectId).id}:${chapterId}`;
  while (inflight.has(key)) await inflight.get(key)!.catch(() => undefined);
  const task = summarizeOnce(repos, projectId, chapterId, opts);
  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

const inflight = new Map<string, Promise<SummaryOutcome>>();

async function summarizeOnce(
  repos: Repos,
  projectId: string,
  chapterId: string,
  opts: { force?: boolean; signal?: AbortSignal },
): Promise<SummaryOutcome> {
  const { projects, summaries, prompts, providers } = repos;
  const project = projects.get(projectId);
  const branch = projects.branch(projectId);
  const chapters = projects.chapters(projectId);
  const idx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = chapters[idx];
  if (!chapter) throw new Error('章节不存在');
  const head = projects.headVersion(projectId, chapterId);
  const content = head?.content.trim() ?? '';
  if (!content) return { status: 'empty', summary: summaries.get(chapterId, branch.id, '') };

  const hash = contentHash(content);
  const existing = summaries.row(chapterId, branch.id);
  if (existing && !opts.force) {
    if (existing.locked === 1)
      return { status: 'locked', summary: summaries.get(chapterId, branch.id, content) };
    if (existing.content_hash === hash)
      return { status: 'unchanged', summary: summaries.get(chapterId, branch.id, content) };
  }

  const vars = {
    title: project.title,
    chapter_no: idx + 1,
    chapter_title: chapter.title || `第${idx + 1}章`,
  };
  const text =
    content.length > MAX_CHARS
      ? `${content.slice(0, MAX_CHARS / 2)}\n\n（中间省略）\n\n${content.slice(-MAX_CHARS / 2)}`
      : content;
  const system = [
    render(prompts.get('system.base'), vars),
    project.custom_system_prompt,
    render(prompts.get('mode.summarize'), vars),
  ]
    .filter(Boolean)
    .join('\n\n');
  const route = providers.resolve('summarize');
  let out = '';
  const gen = route.client.stream(
    [
      { role: 'system', content: system },
      { role: 'user', content: `第${idx + 1}章《${vars.chapter_title}》正文：\n\n${text}` },
    ],
    {
      model: route.model,
      temperature: route.params.temperature,
      max_tokens: route.params.max_tokens,
      signal: opts.signal,
    },
  );
  for (;;) {
    const r = await gen.next();
    if (r.done) break;
    out += r.value;
  }
  const summary = cleanProse(out);
  if (!summary) throw new Error('模型没有返回摘要');
  summaries.save({
    chapterId,
    branchId: branch.id,
    versionId: head?.id ?? null,
    hash,
    summary,
    model: route.model,
    locked: false,
  });
  return { status: 'generated', summary: summaries.get(chapterId, branch.id, content) };
}

/** 写第 N 章前：为前面有正文、但摘要缺失或过期（且未手动锁定）的章节补摘要 */
export function chaptersNeedingSummary(repos: Repos, projectId: string, beforeChapterId: string) {
  const { projects, summaries } = repos;
  const branch = projects.branch(projectId);
  const chapters = projects.chapters(projectId);
  const idx = chapters.findIndex((c) => c.id === beforeChapterId);
  return chapters.slice(0, Math.max(0, idx)).flatMap((c, i) => {
    if (!c.word_count) return [];
    const content = projects.headVersion(projectId, c.id)?.content ?? '';
    const row = summaries.row(c.id, branch.id);
    if (row && (row.locked === 1 || row.content_hash === contentHash(content))) return [];
    return [{ chapter: c, no: i + 1 }];
  });
}
