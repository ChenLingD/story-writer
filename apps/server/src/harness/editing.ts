import type { CommentRevisionDTO, SelectionEditDTO } from '@sw/shared';
import { matchEntry, selectionEditSchema } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { formatStyle } from './context.ts';
import { callModel, isObj, str } from './extract-util.ts';
import { render } from './prompts.ts';

const AROUND = 800;
const CHAPTER_MAX = 30_000;

const ACTION_REQUEST: Record<string, string> = {
  rewrite: '改写这段，意思不变，写得更好',
  expand: '扩写这段：补充细节、动作、感官描写或心理，让场景更饱满，篇幅大约增加一倍',
  condense: '精简这段：删去重复和拖沓的地方，保留关键信息和情绪，篇幅大约减少一半',
  restyle: '换一种风格写这段',
};

function chapterNo(repos: Repos, projectId: string, chapterId: string) {
  return repos.projects.chapters(projectId).findIndex((c) => c.id === chapterId) + 1;
}

/** 风格要求（有就附上） */
function styleBlock(repos: Repos, projectId: string) {
  const style = repos.bible.style(projectId);
  const text = style ? formatStyle(style) : '';
  return text ? `风格要求：\n${text}\n` : '';
}

/** 选中文字里提到的人物：附上设定，改写时不写错人 */
function characterBlock(repos: Repos, projectId: string, scan: string) {
  const aliases = repos.characters.aliasMap(projectId);
  const hits = repos.bible
    .list(projectId)
    .filter((e) => e.type === 'character' && e.enabled)
    .filter((e) =>
      matchEntry({ ...e, keys: [...e.keys, ...(aliases.get(e.id) ?? [])], constant: false }, scan),
    )
    .slice(0, 5)
    .map((e) => {
      const t = repos.portrait.compose(projectId, e, scan).text || e.content;
      return `- ${e.name}：${t.replace(/\s+/g, ' ').slice(0, 300)}`;
    });
  return hits.length ? `涉及的人物：\n${hits.join('\n')}\n` : '';
}

/** 选区改写（FR-13）：改写 / 扩写 / 精简 / 换风格 / 自定义，返回替换文字和 AI 的理解 */
export async function rewriteSelection(
  repos: Repos,
  projectId: string,
  chapterId: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<SelectionEditDTO> {
  const p = selectionEditSchema.parse(input);
  repos.projects.chapter(projectId, chapterId);
  if ((p.action === 'custom' || p.action === 'restyle') && !p.instruction.trim() && !p.previous)
    throw new HttpError(422, p.action === 'custom' ? '请写下你想怎么改' : '请写下想换成什么风格');
  const request =
    p.action === 'custom'
      ? p.instruction.trim()
      : p.action === 'restyle'
        ? `换一种风格写这段：${p.instruction.trim()}`
        : `${ACTION_REQUEST[p.action]}${p.instruction.trim() ? `。另外：${p.instruction.trim()}` : ''}`;
  const system = render(repos.prompts.get('edit.selection'), {
    title: repos.projects.get(projectId).title,
    chapter_no: chapterNo(repos, projectId, chapterId),
    request,
    style: styleBlock(repos, projectId),
    characters: characterBlock(repos, projectId, `${p.before.slice(-300)}${p.quote}`),
    before: p.before.slice(-AROUND) || '（无）',
    quote: p.quote,
    after: p.after.slice(0, AROUND) || '（无）',
    previous: p.previous
      ? `\n你上一次给的改法是：\n${p.previous}\n作者看过后希望再调整：${p.instruction.trim() || '换一种改法'}\n`
      : '',
  });
  const { value, model } = await callModel(repos, system, signal, 'revision', '改写结果', 'revise');
  const replacement = str(value.replacement);
  if (!replacement) throw new HttpError(502, '模型没有给出改写后的文字，请重试');
  return { understanding: str(value.understanding), replacement, model };
}

/**
 * 按批注修订（FR-13）：text 是编辑器里当前的正文（可能还没保存），
 * 只处理传入的未解决批注；结果交给前端逐条确认后再应用。
 */
export async function reviseByComments(
  repos: Repos,
  projectId: string,
  chapterId: string,
  input: { text?: unknown; comment_ids?: unknown },
  signal?: AbortSignal,
): Promise<CommentRevisionDTO> {
  const chapter = repos.projects.chapter(projectId, chapterId);
  const text =
    typeof input.text === 'string'
      ? input.text
      : (repos.projects.headVersion(projectId, chapterId)?.content ?? '');
  if (!text.trim()) throw new HttpError(422, '这一章还没有正文');
  const want = Array.isArray(input.comment_ids) ? new Set(input.comment_ids as string[]) : null;
  const comments = repos.comments
    .list(projectId, chapterId)
    .filter((c) => !c.resolved && (!want || want.has(c.id)));
  if (!comments.length) throw new HttpError(422, '没有需要处理的批注');
  const ref = new Map(comments.map((c, i) => [`C${i + 1}`, c.id]));
  const system = render(repos.prompts.get('edit.comments'), {
    title: repos.projects.get(projectId).title,
    chapter_no: chapterNo(repos, projectId, chapterId),
    chapter_title: chapter.title,
    style: styleBlock(repos, projectId),
    comments: comments.map((c, i) => `C${i + 1} 针对「${c.quote}」：${c.text}`).join('\n'),
    text: text.slice(0, CHAPTER_MAX),
  });
  const { value, model } = await callModel(repos, system, signal, 'revision', '修订结果', 'revise');
  const raw = Array.isArray(value.items) ? value.items : [];
  const items = raw.filter(isObj).flatMap((it) => {
    const id = ref.get(str(it.comment).toUpperCase());
    if (!id) return [];
    return [
      {
        comment_id: id,
        understanding: str(it.understanding),
        quote: typeof it.quote === 'string' ? it.quote.trim() : '',
        replacement: typeof it.replacement === 'string' ? it.replacement : '',
      },
    ];
  });
  if (!items.length) throw new HttpError(502, '模型没有按批注给出修改，请重试');
  return { items, model };
}
