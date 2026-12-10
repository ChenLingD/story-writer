import type { BibleEntryDTO, MapSuggestResultDTO, StoryNodeDTO } from '@sw/shared';
import { splitSwBlocks } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { contentHash } from '../repo/summaries.ts';
import { render } from './prompts.ts';

const KINDS = new Set(['sequence', 'cause', 'foreshadow', 'conflict']);
const CHAPTER_TEXT_MAX = 30_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function callModel(
  repos: Repos,
  system: string,
  signal?: AbortSignal,
): Promise<{ value: Obj; model: string }> {
  const route = repos.providers.resolve('extract');
  let out = '';
  const gen = route.client.stream(
    [
      { role: 'system', content: system },
      { role: 'user', content: '请按要求输出 sw:storymap。' },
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
  const block = splitSwBlocks(out).blocks.find((b) => b.kind === 'storymap');
  if (!block || !isObj(block.value))
    throw new HttpError(
      502,
      `模型没有按格式返回故事图内容${block?.error ? `：${block.error}` : ''}`,
    );
  return { value: block.value, model: route.model };
}

/** 节点编号：按章节顺序排，N1、N2…；返回编号表和给模型看的列表 */
function numberNodes(repos: Repos, projectId: string, nodes: StoryNodeDTO[]) {
  const chapters = repos.projects.chapters(projectId);
  const chNo = new Map(chapters.map((c, i) => [c.id, i + 1]));
  const sorted = [...nodes].sort(
    (a, b) =>
      (chNo.get(a.chapter_id ?? '') ?? 9999) - (chNo.get(b.chapter_id ?? '') ?? 9999) ||
      (a.story_time_sort ?? 0) - (b.story_time_sort ?? 0),
  );
  const refOf = new Map<string, string>();
  const idOf = new Map<string, string>();
  sorted.forEach((n, i) => {
    refOf.set(n.id, `N${i + 1}`);
    idOf.set(`N${i + 1}`, n.id);
  });
  const lines = sorted.map((n) => {
    const no = chNo.get(n.chapter_id ?? '');
    const meta = [
      n.kind === 'foreshadow' ? '伏笔' : '',
      n.plotline,
      n.story_time,
      n.story_time_sort !== null ? `story_order=${n.story_time_sort}` : '',
    ]
      .filter(Boolean)
      .join('，');
    return `${refOf.get(n.id)} [${no ? `第${no}章` : '未定章节'}] ${n.title}${meta ? `（${meta}）` : ''} —— ${n.description}`;
  });
  return { refOf, idOf, text: lines.join('\n') || '（暂无）', chNo, chapters };
}

function characterIndex(entries: BibleEntryDTO[]) {
  const chars = entries.filter((e) => e.type === 'character' && e.enabled);
  const byName = new Map<string, string>();
  for (const c of chars) {
    byName.set(c.name, c.id);
    for (const k of c.keys) if (!k.startsWith('/')) byName.set(k, c.id);
  }
  return {
    names: chars.map((c) => c.name).join('、') || '（设定集里还没有人物）',
    ids: (names: unknown) =>
      Array.isArray(names)
        ? [...new Set(names.map((n) => byName.get(str(n))).filter((x): x is string => !!x))]
        : [],
    nameOf: new Map(chars.map((c) => [c.id, c.name])),
  };
}

/** 引文必须能在正文里找到，否则不保存定位 */
function anchorOf(quote: unknown, text: string): { quote: string } | null {
  const q = str(quote).replace(/^["“「]|["”」]$/g, '');
  if (q.length < 4) return null;
  if (text.includes(q)) return { quote: q };
  const head = q.slice(0, 12);
  if (text.includes(head)) return { quote: head };
  // 模型常把标点、引号改掉：去掉标点后逐段找一小截能在原文里对上的
  const parts = q.split(/[\s，。！？、；：“”‘’"'「」…—,.!?;:]+/).filter((x) => x.length >= 6);
  for (const part of parts) if (text.includes(part)) return { quote: part };
  for (let i = 0; i + 8 <= q.length; i += 4) {
    const w = q.slice(i, i + 8);
    if (text.includes(w)) return { quote: w };
  }
  return null;
}

/**
 * 从一章定稿正文提取事件节点和连线，作为建议（status=proposed）写入当前线。
 * 同一版本只提取一次（force 时重做）。
 */
export async function extractChapterEvents(
  repos: Repos,
  projectId: string,
  chapterId: string,
  opts: { force?: boolean; signal?: AbortSignal } = {},
): Promise<MapSuggestResultDTO & { skipped?: boolean }> {
  const { projects, storymap, bible } = repos;
  const chapter = projects.chapter(projectId, chapterId);
  const head = projects.headVersion(projectId, chapterId);
  const text = head?.content ?? '';
  if (!text.trim()) throw new HttpError(422, '这一章还没有正文');
  const hash = contentHash(text);
  if (!opts.force && storymap.extractedHash(projectId, chapterId) === hash)
    return { nodes: 0, edges: 0, updates: 0, model: '', skipped: true };

  const existing = storymap.nodes(projectId);
  const { idOf, text: nodeText, chNo } = numberNodes(repos, projectId, existing);
  const chars = characterIndex(bible.list(projectId));
  const plotlines = [...new Set(existing.map((n) => n.plotline).filter(Boolean))];
  const system = render(repos.prompts.get('map.extract'), {
    title: projects.get(projectId).title,
    chapter_no: chNo.get(chapterId) ?? '',
    chapter_title: chapter.title,
    plotlines: plotlines.join('、') || '（还没有，可以从"主线"开始）',
    characters: chars.names,
    nodes: nodeText,
  });
  const { value, model } = await callModel(
    repos,
    `${system}\n\n第${chNo.get(chapterId)}章正文：\n${text.slice(0, CHAPTER_TEXT_MAX)}`,
    opts.signal,
  );

  const refs = new Map(idOf);
  let nodes = 0;
  for (const raw of Array.isArray(value.nodes) ? value.nodes.slice(0, 10) : []) {
    if (!isObj(raw) || !str(raw.title)) continue;
    const n = storymap.createNode(
      projectId,
      {
        kind: raw.kind === 'foreshadow' ? 'foreshadow' : 'event',
        title: str(raw.title).slice(0, 40),
        description: str(raw.description),
        chapter_id: chapterId,
        anchor: anchorOf(raw.quote, text),
        story_time: str(raw.story_time),
        story_time_sort: num(raw.story_order),
        character_ids: chars.ids(raw.characters),
        importance: Math.min(3, Math.max(1, Math.round(num(raw.importance) ?? 2))),
        plotline: str(raw.plotline),
      },
      { source: 'ai', status: 'proposed', reason: `第${chNo.get(chapterId)}章定稿时提取` },
    );
    if (str(raw.ref)) refs.set(str(raw.ref), n.id);
    nodes++;
  }
  let edges = 0;
  for (const raw of Array.isArray(value.edges) ? value.edges.slice(0, 20) : []) {
    if (!isObj(raw)) continue;
    const from = refs.get(str(raw.from));
    const to = refs.get(str(raw.to));
    if (!from || !to || from === to) continue;
    storymap.createEdge(
      projectId,
      {
        from_node_id: from,
        to_node_id: to,
        kind: KINDS.has(str(raw.kind)) ? str(raw.kind) : 'sequence',
        label: str(raw.label),
      },
      { source: 'ai', status: 'proposed' },
    );
    edges++;
  }
  storymap.markExtracted(projectId, chapterId, hash);
  return { nodes, edges, updates: 0, model };
}

/** 按批注修订：把带批注的节点/连线交给模型，结果全部作为建议 */
export async function reviseByComments(
  repos: Repos,
  projectId: string,
  signal?: AbortSignal,
): Promise<MapSuggestResultDTO> {
  const { projects, storymap, bible } = repos;
  const commented = storymap.commented(projectId);
  if (!commented.length) throw new HttpError(422, '还没有未解决的批注');
  const nodes = storymap.nodes(projectId);
  const edges = storymap.edges(projectId).filter((e) => e.status === 'active');
  const { refOf, idOf, text: nodeText, chapters } = numberNodes(repos, projectId, nodes);
  const chars = characterIndex(bible.list(projectId));
  const edgeRef = new Map(edges.map((e, i) => [e.id, `E${i + 1}`]));
  const edgeId = new Map(edges.map((e, i) => [`E${i + 1}`, e.id]));
  const edgeText =
    edges
      .map(
        (e) =>
          `${edgeRef.get(e.id)} ${refOf.get(e.from_node_id)} → ${refOf.get(e.to_node_id)}（${e.kind}${e.label ? `：${e.label}` : ''}）`,
      )
      .join('\n') || '（暂无）';
  const commentText = commented
    .map((c) => {
      const ref = c.target_kind === 'node' ? refOf.get(c.target_id) : edgeRef.get(c.target_id);
      return `${ref ?? '?'}：${c.texts.map((t) => `「${t}」`).join(' ')}`;
    })
    .join('\n');
  const system = render(repos.prompts.get('map.revise'), {
    title: projects.get(projectId).title,
    chapters: chapters.map((c, i) => `第${i + 1}章《${c.title}》`).join('、') || '（暂无）',
    characters: chars.names,
    nodes: nodeText,
    edges: edgeText,
    comments: commentText,
  });
  const { value, model } = await callModel(repos, system, signal);

  const refs = new Map(idOf);
  let updates = 0;
  for (const raw of Array.isArray(value.updates) ? value.updates : []) {
    if (!isObj(raw)) continue;
    const id = idOf.get(str(raw.id));
    if (!id) continue;
    const pending: Record<string, unknown> = {};
    for (const k of ['title', 'description', 'story_time', 'plotline'] as const)
      if (typeof raw[k] === 'string') pending[k] = str(raw[k]);
    if (raw.kind === 'event' || raw.kind === 'foreshadow') pending.kind = raw.kind;
    if (num(raw.story_order) !== null) pending.story_time_sort = num(raw.story_order);
    if (num(raw.importance) !== null)
      pending.importance = Math.min(3, Math.max(1, Math.round(num(raw.importance)!)));
    if (Array.isArray(raw.characters)) pending.character_ids = chars.ids(raw.characters);
    if (!Object.keys(pending).length) continue;
    storymap.setPending(projectId, id, { ...pending, note: str(raw.note) });
    updates++;
  }
  let added = 0;
  for (const raw of Array.isArray(value.nodes) ? value.nodes : []) {
    if (!isObj(raw) || !str(raw.title)) continue;
    const ch = chapters[(num(raw.chapter_no) ?? 0) - 1];
    const n = storymap.createNode(
      projectId,
      {
        kind: raw.kind === 'foreshadow' ? 'foreshadow' : 'event',
        title: str(raw.title).slice(0, 40),
        description: str(raw.description),
        chapter_id: ch?.id ?? null,
        story_time: str(raw.story_time),
        story_time_sort: num(raw.story_order),
        character_ids: chars.ids(raw.characters),
        plotline: str(raw.plotline),
      },
      { source: 'ai', status: 'proposed', reason: str(raw.note) || '按批注修订' },
    );
    if (str(raw.ref)) refs.set(str(raw.ref), n.id);
    added++;
  }
  let edgeCount = 0;
  for (const raw of Array.isArray(value.edges) ? value.edges : []) {
    if (!isObj(raw)) continue;
    const from = refs.get(str(raw.from));
    const to = refs.get(str(raw.to));
    if (!from || !to || from === to) continue;
    storymap.createEdge(
      projectId,
      {
        from_node_id: from,
        to_node_id: to,
        kind: KINDS.has(str(raw.kind)) ? str(raw.kind) : 'sequence',
        label: str(raw.label),
      },
      { source: 'ai', status: 'proposed', reason: str(raw.note) },
    );
    edgeCount++;
  }
  for (const raw of Array.isArray(value.remove_edges) ? value.remove_edges : []) {
    const id = edgeId.get(isObj(raw) ? str(raw.id) : str(raw));
    if (!id) continue;
    storymap.markEdgeRemove(projectId, id, isObj(raw) ? str(raw.note) : '');
    edgeCount++;
  }
  if (!updates && !added && !edgeCount) throw new HttpError(502, '模型没有给出修改建议');
  return { nodes: added, edges: edgeCount, updates, model };
}

/** 规划节拍时注入：本章事件 + 还没回收、挂在本章或之前的伏笔 */
export function mapContextFor(repos: Repos, projectId: string, chapterId: string): string {
  const nodes = repos.storymap.nodes(projectId, { includeProposed: false });
  if (!nodes.length) return '';
  const chapters = repos.projects.chapters(projectId);
  const idx = chapters.findIndex((c) => c.id === chapterId);
  const chNo = new Map(chapters.map((c, i) => [c.id, i]));
  const edges = repos.storymap.edges(projectId);
  const paid = new Set(
    edges
      .filter((e) => e.kind === 'foreshadow' && e.status === 'active')
      .map((e) => e.from_node_id),
  );
  const here = nodes.filter((n) => n.chapter_id === chapterId && n.kind === 'event');
  const open = nodes.filter(
    (n) =>
      n.kind === 'foreshadow' && !paid.has(n.id) && (chNo.get(n.chapter_id ?? '') ?? -1) <= idx,
  );
  const parts: string[] = [];
  if (here.length)
    parts.push('本章已有事件：\n' + here.map((n) => `- ${n.title}：${n.description}`).join('\n'));
  if (open.length)
    parts.push(
      '尚未回收的伏笔（可以考虑在本章推进或回收）：\n' +
        open
          .map((n) => {
            const no = chNo.get(n.chapter_id ?? '');
            return `- ${n.title}${no !== undefined ? `（第${no + 1}章埋下）` : ''}：${n.description}`;
          })
          .join('\n'),
    );
  return parts.join('\n\n');
}
