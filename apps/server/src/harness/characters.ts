import type { BibleEntryDTO, ClassifyResultDTO, TrackConflict, TrackResultDTO } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { contentHash } from '../repo/summaries.ts';
import { anchorOf, callModel, isObj, num, str, type Obj } from './extract-util.ts';
import { render } from './prompts.ts';

const CHAPTER_TEXT_MAX = 30_000;
const REL_TYPES = new Set([
  'family',
  'lover',
  'mentor',
  'friend',
  'ally',
  'enemy',
  'superior',
  'custom',
]);
const REL_LABEL: Record<string, string> = {
  family: '亲属',
  lover: '恋人',
  mentor: '师徒',
  friend: '朋友',
  ally: '同盟',
  enemy: '敌对',
  superior: '上下级',
  custom: '其他',
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 人物名字 / 关键词 / 别名 → 人物 id */
function nameIndex(repos: Repos, projectId: string) {
  const chars = repos.bible
    .list(projectId)
    .filter((e) => e.type === 'character' && e.enabled) as BibleEntryDTO[];
  const aliases = repos.characters.aliasMap(projectId);
  const byName = new Map<string, string>();
  const termsOf = new Map<string, string[]>();
  for (const c of chars) {
    const terms = [
      c.name,
      ...c.keys.filter((k) => !k.startsWith('/')),
      ...(aliases.get(c.id) ?? []),
    ]
      .map((t) => t.trim())
      .filter(Boolean);
    termsOf.set(c.id, [...new Set(terms)]);
    for (const t of terms) if (!byName.has(t)) byName.set(t, c.id);
  }
  const idOf = (name: unknown) => {
    const n = str(name);
    if (!n) return undefined;
    return byName.get(n) ?? byName.get(n.replace(/[（(].*[）)]$/, '').trim());
  };
  return { chars, idOf, termsOf, nameOf: new Map(chars.map((c) => [c.id, c.name])) };
}

/** 数提及次数：各个称呼在正文里出现的位置（重叠的只算一次） */
function countMentions(text: string, terms: string[]): number {
  const taken = new Uint8Array(text.length);
  let n = 0;
  for (const t of [...terms].sort((a, b) => b.length - a.length)) {
    if (t.length < 1) continue;
    for (let i = text.indexOf(t); i !== -1; i = text.indexOf(t, i + t.length)) {
      if (taken[i]) continue;
      taken.fill(1, i, i + t.length);
      n++;
    }
  }
  return n;
}

/**
 * 定稿后跟踪人物（FR-19）：一次调用拿到本章人物的经历、状态变化、关系变化、新人物和矛盾。
 * - 事件、状态：直接写入（设置为需确认时写成待确认）；出场：直接写入；
 * - 关系、新人物：作为建议，需要确认；
 * - 同一版本正文只跟踪一次（force 时重做，旧批次会先撤销）。
 */
export async function trackChapter(
  repos: Repos,
  projectId: string,
  chapterId: string,
  opts: { force?: boolean; signal?: AbortSignal } = {},
): Promise<TrackResultDTO> {
  const { projects, characters } = repos;
  const chapter = projects.chapter(projectId, chapterId);
  const text = projects.headVersion(projectId, chapterId)?.content ?? '';
  if (!text.trim()) throw new HttpError(422, '这一章还没有正文');
  const hash = contentHash(text);
  const empty: TrackResultDTO = {
    batch_id: null,
    characters: 0,
    events: 0,
    states: 0,
    proposals: 0,
    conflicts: [],
  };
  if (!opts.force && characters.trackedHash(projectId, chapterId) === hash)
    return { ...empty, skipped: true };

  const order = characters.chapterOrder(projectId);
  const chNo = order(chapterId);
  const idx = nameIndex(repos, projectId);
  const fields = characters.stateFields(projectId).filter((f) => f.status === 'active');
  const fieldLabel = new Map(fields.map((f) => [f.key, f.label]));
  const charLines = idx.chars.map((c) => {
    const alias = idx.termsOf.get(c.id)!.filter((t) => t !== c.name);
    const st = Object.entries(characters.stateAt(projectId, c.id, chNo - 1))
      .map(([k, v]) => `${fieldLabel.get(k) ?? k}=${v.value}`)
      .join('；');
    return `- ${c.name}${alias.length ? `（又称：${alias.join('、')}）` : ''}${st ? `：${st}` : ''}`;
  });
  // 截至上一章仍成立的关系，编号 R1…
  const rels = characters.relationsAt(projectId, chNo - 1);
  const relRef = new Map(rels.map((r, i) => [`R${i + 1}`, r]));
  const relLines = rels.map(
    (r, i) =>
      `R${i + 1} ${idx.nameOf.get(r.from_entry_id)} ${r.directed ? '→' : '—'} ${idx.nameOf.get(r.to_entry_id)}：${REL_LABEL[r.type]}${r.label ? `·${r.label}` : ''}`,
  );

  const system = render(repos.prompts.get('characters.track'), {
    title: projects.get(projectId).title,
    chapter_no: chNo,
    chapter_title: chapter.title,
    fields: fields.map((f) => `${f.key}（${f.label}）`).join('、'),
    characters: charLines.join('\n') || '（设定集里还没有人物）',
    relations: relLines.join('\n') || '（暂无）',
  });
  const { value, model } = await callModel(
    repos,
    `${system}\n\n第${chNo}章正文：\n${text.slice(0, CHAPTER_TEXT_MAX)}`,
    opts.signal,
    'characters',
    '人物跟踪结果',
  );

  // 重做时先撤销这一章之前的批次
  if (opts.force)
    for (const b of characters.batches(projectId))
      if (b.chapter_id === chapterId && !b.undone) characters.undoBatch(projectId, b.id);

  const settings = characters.settings(projectId);
  const batchId = characters.createBatch(projectId, chapterId, hash);
  const touched = new Set<string>();
  let events = 0;
  let states = 0;
  let proposals = 0;
  let relations = 0;

  // 出场：模型判断谁出场，次数由程序数
  const present = new Set(
    arr(value.present)
      .map(idx.idOf)
      .filter((x): x is string => !!x),
  );
  const counts = new Map<string, number>();
  for (const id of present) counts.set(id, Math.max(1, countMentions(text, idx.termsOf.get(id)!)));
  characters.setAppearances(projectId, chapterId, counts);

  // 本章的故事图节点：事件按原文定位关联到节点
  const nodes = repos.storymap
    .nodes(projectId)
    .filter((n) => n.chapter_id === chapterId && n.anchor);
  const nodeFor = (quote: string | undefined) => {
    if (!quote) return null;
    const hit = nodes.find(
      (n) =>
        n.anchor!.quote.includes(quote.slice(0, 8)) || quote.includes(n.anchor!.quote.slice(0, 8)),
    );
    return hit?.id ?? null;
  };

  for (const raw of arr(value.events)) {
    if (!isObj(raw)) continue;
    const id = idx.idOf(raw.character);
    const content = str(raw.content);
    if (!id || !content) continue;
    const anchor = anchorOf(raw.quote, text);
    characters.createEvent(
      projectId,
      {
        entry_id: id,
        chapter_id: chapterId,
        content,
        importance: Math.min(3, Math.max(1, num(raw.importance) ?? 2)),
        story_node_id: nodeFor(anchor?.quote),
      },
      {
        source: 'ai',
        status: settings.events_need_confirm ? 'proposed' : 'active',
        batch_id: batchId,
        anchor,
      },
    );
    touched.add(id);
    events++;
    if (settings.events_need_confirm) proposals++;
  }

  for (const raw of arr(value.states)) {
    if (!isObj(raw)) continue;
    const id = idx.idOf(raw.character);
    const field = str(raw.field);
    const v = str(raw.value);
    if (!id || !v || !fieldLabel.has(field)) continue;
    // 和截至上一章的值一样就不重复记
    if (characters.stateAt(projectId, id, chNo - 1)[field]?.value === v) continue;
    characters.createState(
      projectId,
      { entry_id: id, field_key: field, value: v, chapter_id: chapterId },
      {
        source: 'ai',
        status: settings.states_need_confirm ? 'proposed' : 'active',
        batch_id: batchId,
      },
    );
    touched.add(id);
    states++;
    if (settings.states_need_confirm) proposals++;
  }

  for (const raw of arr(value.relations)) {
    if (!isObj(raw)) continue;
    const from = idx.idOf(raw.from);
    const to = idx.idOf(raw.to);
    if (!from || !to || from === to) continue;
    const change = str(raw.change) || 'new';
    const old = relRef.get(str(raw.replaces));
    const type = REL_TYPES.has(str(raw.type)) ? str(raw.type) : 'custom';
    const reason = str(raw.note) || `第${chNo}章`;
    if (change === 'end') {
      if (!old) continue;
      characters.createRelation(
        projectId,
        {
          from_entry_id: old.from_entry_id,
          to_entry_id: old.to_entry_id,
          type: old.type,
          label: old.label,
          directed: old.directed,
          since_chapter_id: null,
          until_chapter_id: chapterId,
        },
        { source: 'ai', status: 'proposed', replaces_id: old.id, reason, batch_id: batchId },
      );
    } else {
      // 已经有一模一样的关系就跳过
      const same = rels.some(
        (r) =>
          r.type === type &&
          ((r.from_entry_id === from && r.to_entry_id === to) ||
            (!r.directed && r.from_entry_id === to && r.to_entry_id === from)) &&
          (r.label === str(raw.label) || !str(raw.label)),
      );
      if (same && change === 'new') continue;
      characters.createRelation(
        projectId,
        {
          from_entry_id: from,
          to_entry_id: to,
          type,
          label: str(raw.label),
          directed: raw.directed === true,
          since_chapter_id: chapterId,
          note: str(raw.note),
        },
        {
          source: 'ai',
          status: 'proposed',
          replaces_id: change === 'change' ? (old?.id ?? null) : null,
          reason,
          batch_id: batchId,
        },
      );
    }
    touched.add(from);
    touched.add(to);
    relations++;
    proposals++;
  }

  let newChars = 0;
  for (const raw of arr(value.new_characters)) {
    if (!isObj(raw)) continue;
    const name = str(raw.name);
    if (!name || idx.idOf(name)) continue;
    const aliases = arr(raw.aliases).map(str).filter(Boolean);
    const added = characters.addSuggestion(
      projectId,
      'new',
      {
        name,
        description: str(raw.description),
        aliases,
        chapter_id: chapterId,
        mentions: Math.max(1, countMentions(text, [name, ...aliases])),
      },
      `第${chNo}章出现的新人物`,
      batchId,
    );
    if (added) {
      newChars++;
      proposals++;
    }
  }

  const conflicts: TrackConflict[] = arr(value.conflicts)
    .filter(isObj)
    .map((c: Obj) => ({
      entry_id: idx.idOf(c.character) ?? null,
      name: str(c.character),
      issue: str(c.issue),
      quote: anchorOf(c.quote, text)?.quote ?? '',
    }))
    .filter((c) => c.issue);

  characters.setBatchSummary(batchId, {
    characters: [...touched].map((id) => idx.nameOf.get(id) ?? '').filter(Boolean),
    events,
    states,
    relations,
    new_characters: newChars,
    conflicts,
    model,
  });
  return { batch_id: batchId, characters: touched.size, events, states, proposals, conflicts };
}

/** AI 建议人物分类：维度、标签、别名、世界特有的状态字段、疑似重复的人物 */
export async function classifyCharacters(
  repos: Repos,
  projectId: string,
  signal?: AbortSignal,
): Promise<ClassifyResultDTO> {
  const { characters, bible, projects } = repos;
  const entries = bible.list(projectId);
  const idx = nameIndex(repos, projectId);
  if (!idx.chars.length) throw new HttpError(422, '设定集里还没有人物');
  const project = projects.get(projectId);
  const world = entries
    .filter((e) => e.type !== 'character' && e.enabled)
    .map((e) => `- ${e.name}：${e.content.replace(/\s+/g, ' ').slice(0, 200)}`)
    .join('\n');
  const charText = idx.chars
    .map((c) => {
      const composed = repos.portrait.compose(projectId, c, '').text || c.content;
      return `- ${c.name}：${composed.replace(/\s+/g, ' ').slice(0, 300)}`;
    })
    .join('\n');
  const dims = characters.dimensions(projectId);
  const fields = characters.stateFields(projectId);
  const system = render(repos.prompts.get('characters.classify'), {
    title: project.title,
    premise: project.description.slice(0, 1500) || '（无）',
    world: world.slice(0, 8000) || '（无）',
    characters: charText.slice(0, 12000),
    dimensions:
      dims.map((d) => `${d.name}（${d.values.map((v) => v.value).join('/')}）`).join('、') ||
      '（无）',
    fields: fields.map((f) => f.label).join('、'),
  });
  const { value, model } = await callModel(repos, system, signal, 'characters', '人物分类建议');
  const out: ClassifyResultDTO = {
    dimensions: 0,
    tags: 0,
    aliases: 0,
    state_fields: 0,
    merges: 0,
    model,
  };

  const dimByName = new Map(dims.map((d) => [d.name, d.id]));
  for (const raw of arr(value.dimensions)) {
    if (!isObj(raw) || !str(raw.name)) continue;
    const values = arr(raw.values)
      .map(str)
      .filter(Boolean)
      .map((v) => ({ value: v, color: '' }));
    const existed = dimByName.has(str(raw.name));
    const d = characters.createDimension(
      projectId,
      { name: str(raw.name), values },
      { status: 'proposed', origin: 'world', reason: str(raw.reason) },
    );
    dimByName.set(d.name, d.id);
    if (!existed) out.dimensions++;
  }
  for (const raw of arr(value.tags)) {
    if (!isObj(raw)) continue;
    const id = idx.idOf(raw.character);
    const dim = dimByName.get(str(raw.dimension));
    if (!id || !dim) continue;
    const t = characters.setTag(projectId, id, dim, str(raw.value), {
      source: 'ai',
      status: 'proposed',
    });
    if (t?.status === 'proposed') out.tags++;
  }
  for (const raw of arr(value.free_tags)) {
    if (!isObj(raw)) continue;
    const id = idx.idOf(raw.character);
    if (!id) continue;
    const t = characters.setTag(projectId, id, null, str(raw.tag), {
      source: 'ai',
      status: 'proposed',
    });
    if (t?.status === 'proposed') out.tags++;
  }
  for (const raw of arr(value.aliases)) {
    if (!isObj(raw)) continue;
    const id = idx.idOf(raw.character);
    const alias = str(raw.alias);
    if (!id || !alias || idx.idOf(alias)) continue;
    const kind = ['nickname', 'title', 'name'].includes(str(raw.kind)) ? str(raw.kind) : 'other';
    if (characters.addAlias(projectId, id, alias, kind)) out.aliases++;
  }
  for (const raw of arr(value.state_fields)) {
    if (!isObj(raw) || !str(raw.label)) continue;
    const before = characters.stateFields(projectId).length;
    characters.addStateField(
      projectId,
      {
        key: str(raw.key).replace(/[^a-z0-9_]/gi, '') || undefined,
        label: str(raw.label),
        hint: str(raw.hint),
      },
      { origin: 'world', status: 'proposed' },
    );
    if (characters.stateFields(projectId).length > before) out.state_fields++;
  }
  for (const raw of arr(value.duplicates)) {
    if (!isObj(raw)) continue;
    const [a, b] = arr(raw.names).map(idx.idOf);
    if (!a || !b || a === b) continue;
    if (
      characters.addSuggestion(
        projectId,
        'merge',
        { keep_id: a, drop_id: b, keep_name: idx.nameOf.get(a), drop_name: idx.nameOf.get(b) },
        str(raw.reason),
      )
    )
      out.merges++;
  }
  return out;
}
