import type { ConflictDTO, ConsistencyResultDTO } from '@sw/shared';
import { locateQuote, matchEntry, numberParagraphs } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { callModel, isObj, str } from './extract-util.ts';
import { render } from './prompts.ts';

const DIFF_MAX = 15_000;
const LATER_EXCERPT = 1_200;
const CHAPTER_MAX = 30_000;
const MAX_SUSPECTS = 6;

const paras = (t: string) =>
  t
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

/** 段落级 diff（LCS）：返回有变化的片段 */
export function diffParagraphs(a: string, b: string): { before: string[]; after: string[] }[] {
  const x = paras(a);
  const y = paras(b);
  const n = x.length;
  const m = y.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const hunks: { before: string[]; after: string[] }[] = [];
  let cur: { before: string[]; after: string[] } | null = null;
  let i = 0;
  let j = 0;
  const flush = () => {
    if (cur) hunks.push(cur);
    cur = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      flush();
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i]![j + 1]! >= dp[i + 1]![j]!)) {
      (cur ??= { before: [], after: [] }).after.push(y[j++]!);
    } else {
      (cur ??= { before: [], after: [] }).before.push(x[i++]!);
    }
  }
  flush();
  return hunks;
}

const SEVERITY = new Set(['hard', 'maybe', 'note']);

/**
 * 检查一章的修改对后文的影响（FR-9a）。分两步省 token：
 * 1. 修改前后有变化的段落 + 后面各章摘要 → 改了什么、哪些章可能受影响；
 * 2. 只读可能受影响的章节原文，定位冲突，并给出"改后文"和"圆回来"两种写法。
 */
export async function checkImpact(
  repos: Repos,
  projectId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<{ changes: { what: string }[]; conflicts: ConflictDTO[] }> {
  const { projects, impact, summaries, prompts } = repos;
  const rec = impact.openChange(projectId, chapterId);
  if (!rec) throw new HttpError(409, '这一章没有还没检查的修改');
  if (rec.status === 'checking') throw new HttpError(409, '正在检查这一章的修改，请稍等');
  impact.setChecking(rec.id);
  try {
    const head = projects.headVersion(projectId, chapterId);
    const base = rec.base_version_id ? projects.version(rec.base_version_id) : null;
    const hunks = base && head ? diffParagraphs(base.content, head.content) : [];
    if (!hunks.length) {
      impact.finishCheck(projectId, rec.id, head?.id ?? null, [], []);
      return { changes: [], conflicts: [] };
    }

    const chapters = projects.chapters(projectId);
    const at = chapters.findIndex((c) => c.id === chapterId);
    const branchId = projects.branch(projectId).id;
    const later = chapters
      .map((c, i) => ({ c, no: i + 1 }))
      .slice(at + 1)
      .filter(({ c }) => c.word_count > 0);
    const project = projects.get(projectId);

    let diff = hunks
      .map(
        (h, k) =>
          `（${k + 1}）修改前：${h.before.join('\n') || '（原来没有这段）'}\n修改后：${h.after.join('\n') || '（删掉了）'}`,
      )
      .join('\n\n');
    if (diff.length > DIFF_MAX) diff = `${diff.slice(0, DIFF_MAX)}\n……（后面的修改略）`;
    const laterText = later
      .map(({ c, no }) => {
        const s = summaries.row(c.id, branchId)?.summary;
        const body =
          s || (projects.headVersion(projectId, c.id)?.content ?? '').slice(0, LATER_EXCERPT);
        return `第${no}章《${c.title || '未命名'}》：${body.replace(/\s+/g, ' ')}`;
      })
      .join('\n');

    const system = render(prompts.get('impact.analyze'), {
      title: project.title,
      chapter_no: at + 1,
      chapter_title: chapters[at]?.title || '未命名',
      later_count: later.length,
      diff,
      later: laterText || '（无）',
    });
    const { value } = await callModel(
      repos,
      system,
      signal,
      'impact',
      '修改影响分析',
      'consistency',
    );
    const changes = (Array.isArray(value.changes) ? value.changes : [])
      .map((c) => ({ what: isObj(c) ? str(c.what) : str(c) }))
      .filter((c) => c.what);
    if (!changes.length) {
      impact.finishCheck(projectId, rec.id, head?.id ?? null, [], []);
      return { changes, conflicts: [] };
    }
    const suspectNos = [
      ...new Set(
        (Array.isArray(value.suspects) ? value.suspects : [])
          .map((s) => Number(isObj(s) ? s.chapter : s))
          .filter((n) => later.some((l) => l.no === n)),
      ),
    ].slice(0, MAX_SUSPECTS);

    type Found = Parameters<typeof impact.finishCheck>[4];
    const changeList = changes.map((c, k) => `${k + 1}. ${c.what}`).join('\n');
    // 各章互不依赖，同时检查：推理模型一章就要几十秒，逐章排队会等好几分钟
    const locate = async (no: number): Promise<Found> => {
      const { c } = later.find((l) => l.no === no)!;
      const text = projects.headVersion(projectId, c.id)?.content ?? '';
      const sys = render(prompts.get('impact.locate'), {
        title: project.title,
        source_no: at + 1,
        changes: changeList,
        chapter_no: no,
        chapter_title: c.title || '未命名',
        chapter: numberParagraphs(text.slice(0, CHAPTER_MAX)),
      });
      const { value: v } = await callModel(
        repos,
        sys,
        signal,
        'conflicts',
        '冲突定位',
        'consistency',
      );
      return (Array.isArray(v.conflicts) ? v.conflicts : []).filter(isObj).flatMap((it) => {
        const problem = str(it.problem);
        if (!problem) return [];
        let quote = str(it.quote).replace(/^\[第\d+段\]\s*/, '');
        const hit = quote ? locateQuote(text, quote) : null;
        quote = hit ? text.slice(hit.start, hit.end) : '';
        const sev = str(it.severity);
        return [
          {
            source_chapter_id: chapterId,
            chapter_id: c.id,
            change: str(it.change),
            quote,
            problem,
            severity: (SEVERITY.has(sev) ? sev : 'maybe') as ConflictDTO['severity'],
            // 找不到原文就没法替换，只保留"圆回来"
            rewrite: quote ? str(it.rewrite) : '',
            bridge: str(it.bridge),
          },
        ];
      });
    };
    const found = (await Promise.all(suspectNos.sort((x, y) => x - y).map(locate))).flat();
    const conflicts = impact.finishCheck(projectId, rec.id, head?.id ?? null, changes, found);
    return { changes, conflicts };
  } catch (e) {
    impact.setFailed(rec.id, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** 本章用到的设定和人物（附截至上一章的跟踪记录） */
function bibleFor(repos: Repos, projectId: string, text: string, chapterNo: number) {
  const aliases = repos.characters.aliasMap(projectId);
  return repos.bible
    .list(projectId)
    .filter((e) => e.enabled)
    .filter((e) => {
      const extra = aliases.get(e.id);
      return !!matchEntry(extra ? { ...e, keys: [...e.keys, ...extra] } : e, text);
    })
    .slice(0, 25)
    .map((e) => {
      const body = repos.portrait.compose(projectId, e, text).text || e.content;
      const tracking =
        e.type === 'character' && chapterNo > 1
          ? repos.characters.contextFor(projectId, e.id, chapterNo)
          : '';
      return `- ${e.name}：${body.replace(/\s+/g, ' ').slice(0, 600)}${tracking ? `\n  截至上一章：${tracking.replace(/\s+/g, ' ').slice(0, 400)}` : ''}`;
    })
    .join('\n');
}

/**
 * 一致性检查（FR-9）：对照设定、人物状态和前文摘要检查本章，
 * 发现的问题作为批注标在正文里（之后可以"按批注修订"）。
 */
export async function checkConsistency(
  repos: Repos,
  projectId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ConsistencyResultDTO> {
  const { projects, summaries, prompts, comments } = repos;
  const chapters = projects.chapters(projectId);
  const at = chapters.findIndex((c) => c.id === chapterId);
  if (at < 0) throw new HttpError(404, '章节不存在');
  const text = projects.headVersion(projectId, chapterId)?.content ?? '';
  if (!text.trim()) throw new HttpError(409, '这一章还没有正文');
  const branchId = projects.branch(projectId).id;
  const prev = chapters
    .slice(0, at)
    .map((c, i) => {
      const s = summaries.row(c.id, branchId)?.summary;
      return s ? `第${i + 1}章《${c.title || '未命名'}》：${s.replace(/\s+/g, ' ')}` : '';
    })
    .filter(Boolean)
    .slice(-15)
    .join('\n');
  const system = render(prompts.get('check.consistency'), {
    title: projects.get(projectId).title,
    chapter_no: at + 1,
    chapter_title: chapters[at]!.title || '未命名',
    bible: bibleFor(repos, projectId, text, at + 1) || '（没有相关设定）',
    summaries: prev || '（没有前文摘要）',
    chapter: text.slice(0, CHAPTER_MAX),
  });
  const { value, model } = await callModel(
    repos,
    system,
    signal,
    'consistency',
    '一致性检查结果',
    'consistency',
  );
  const issues = (Array.isArray(value.issues) ? value.issues : [])
    .filter(isObj)
    .map((it) => {
      const raw = str(it.quote);
      const hit = raw ? locateQuote(text, raw) : null;
      return {
        quote: hit ? text.slice(hit.start, hit.end) : raw,
        problem: str(it.problem),
        suggestion: str(it.suggestion),
        found: !!hit,
      };
    })
    .filter((x) => x.problem);
  let n = 0;
  for (const it of issues) {
    if (!it.found || !it.quote) continue;
    comments.create(projectId, chapterId, {
      quote: it.quote,
      text: `⚠ 一致性：${it.problem}${it.suggestion ? `\n建议：${it.suggestion}` : ''}`,
    });
    n++;
  }
  return {
    issues: issues.map(({ quote, problem, suggestion }) => ({ quote, problem, suggestion })),
    comments: n,
    model,
  };
}
