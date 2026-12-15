import type { ConflictDTO, ConflictFixDTO } from '@sw/shared';
import { applyEdits, locateQuote, numberParagraphs } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { callModel, isObj, str } from './extract-util.ts';
import { render } from './prompts.ts';

const CHAPTER_MAX = 30_000;
const MAX_EDITS = 8;

/** 可以改的章节：有冲突的这一章，或者它前面的任意一章 */
function targetOf(repos: Repos, projectId: string, conflict: ConflictDTO, chapterId: string) {
  const chapters = repos.projects.chapters(projectId);
  const no = (id: string) => chapters.findIndex((c) => c.id === id) + 1;
  const at = no(chapterId);
  if (!at || at > no(conflict.chapter_id))
    throw new HttpError(422, '只能改有冲突的这一章，或者它前面的章节');
  return { no: at, conflictNo: no(conflict.chapter_id), sourceNo: no(conflict.source_chapter_id) };
}

/** 按作者的说明，给出在指定章节里消除这处冲突的改法。不写入正文 */
export async function suggestFix(
  repos: Repos,
  projectId: string,
  conflictId: string,
  input: { chapter_id?: string; instruction?: string; previous?: ConflictFixDTO['edits'] },
  signal?: AbortSignal,
): Promise<ConflictFixDTO> {
  const { projects, impact, prompts } = repos;
  const conflict = impact.conflict(projectId, conflictId);
  const target = input.chapter_id || conflict.chapter_id;
  const { no, conflictNo, sourceNo } = targetOf(repos, projectId, conflict, target);
  const later = target === conflict.chapter_id;
  const textOf = (id: string) => projects.headVersion(projectId, id)?.content ?? '';
  const text = textOf(target);
  if (!text.trim()) throw new HttpError(409, '这一章还没有正文');
  // 对照：引起冲突的那一章和有冲突的这一章，去掉正要改的。改中间章节时两章都要看，否则会改出新矛盾
  const others = [
    { id: conflict.source_chapter_id, n: sourceNo },
    { id: conflict.chapter_id, n: conflictNo },
  ].filter((o) => o.id !== target && o.n > 0);
  const previous = Array.isArray(input.previous) ? input.previous.filter(isObj) : [];
  const system = render(prompts.get('impact.fix'), {
    title: projects.get(projectId).title,
    target_no: no,
    direction: later
      ? `让第${no}章和前文（第${sourceNo}章）一致`
      : `保留第${conflictNo}章的写法，改第${no}章来配合它`,
    conflict_no: conflictNo,
    quote: conflict.quote || '（没有具体原文）',
    problem: conflict.problem,
    change: conflict.change || '（未说明）',
    instruction: input.instruction?.trim() || '（没有特别说明，由你判断怎么改最自然）',
    previous: previous.length
      ? `【上一次的改法】\n作者看过，不满意或想再调整：\n${previous.map((e) => `原文：${str(e.quote)}\n改成：${str(e.replacement)}`).join('\n\n')}`
      : '',
    other:
      others
        .map((o) => `【第${o.n}章正文（供对照，不要改）】\n${textOf(o.id).slice(0, CHAPTER_MAX)}`)
        .join('\n\n') || '（没有）',
    chapter: numberParagraphs(text.slice(0, CHAPTER_MAX)),
  });
  const { value } = await callModel(repos, system, signal, 'fix', '冲突的改法', 'revise');
  const edits = (Array.isArray(value.edits) ? value.edits : [])
    .filter(isObj)
    .flatMap((e) => {
      const hit = locateQuote(text, str(e.quote).replace(/^\[第\d+段\]\s*/, ''));
      if (!hit || typeof e.replacement !== 'string') return [];
      const quote = text.slice(hit.start, hit.end);
      const replacement = e.replacement.replace(/^\[第\d+段\]\s*/, '').trim();
      return replacement === quote.trim() ? [] : [{ quote, replacement }];
    })
    .slice(0, MAX_EDITS);
  const understanding = str(value.understanding);
  if (!edits.length)
    throw new HttpError(
      502,
      `AI 没有给出能用的改法${understanding ? `：${understanding}` : ''}。可以写明想怎么改，再试一次。`,
    );
  return { understanding, edits };
}

/** 把作者确认过的改法写进正文。有一处对不上就整个不应用，避免只改一半 */
export function applyFix(
  repos: Repos,
  projectId: string,
  conflictId: string,
  input: { chapter_id?: string; edits?: ConflictFixDTO['edits'] },
) {
  const { projects, impact } = repos;
  const conflict = impact.conflict(projectId, conflictId);
  const target = input.chapter_id || conflict.chapter_id;
  const { no, conflictNo, sourceNo } = targetOf(repos, projectId, conflict, target);
  const edits = (input.edits ?? []).filter(
    (e) => str(e?.quote) && typeof e.replacement === 'string',
  );
  if (!edits.length) throw new HttpError(422, '没有要应用的改动');
  const r = applyEdits(projects.headVersion(projectId, target)?.content ?? '', edits);
  if (r.applied.some((x) => !x))
    throw new HttpError(409, '正文里找不到这段原文了（可能已经改过），没有应用。');
  const later = target === conflict.chapter_id;
  const why = later ? `按第${sourceNo}章的修改调整` : `配合第${conflictNo}章修改`;
  const save = () =>
    projects.saveContent(
      projectId,
      target,
      r.text,
      'revise',
      `${why}：${conflict.problem}`.slice(0, 120),
    );
  // 改后文是在收尾，不算新的修改；改前文可能影响别的章节，照常记一条"有修改未检查"
  const version = later ? impact.quietly(save) : save();
  return {
    conflict: impact.resolveConflict(projectId, conflict.id, 'rewritten', `改了第${no}章`),
    version,
  };
}
