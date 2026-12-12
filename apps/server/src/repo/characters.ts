import type { DatabaseSync } from 'node:sqlite';
import type {
  AliasDTO,
  BibleEntryDTO,
  CharacterDetailDTO,
  CharacterEventDTO,
  CharacterRelationDTO,
  CharacterSettings,
  CharacterStateDTO,
  CharacterSuggestionDTO,
  CharacterSummaryDTO,
  CharacterTagDTO,
  CharactersOverviewDTO,
  StateFieldDTO,
  TagDimensionDTO,
  TrackConflict,
  UpdateBatchDTO,
} from '@sw/shared';
import {
  characterEventInputSchema,
  characterStateInputSchema,
  dimensionInputSchema,
  relationInputSchema,
  relationPatchSchema,
  relationTypeSchema,
} from '@sw/shared';
import { HttpError, newId, notFound, now, parseJson, presentOnly, runTx } from '../db/util.ts';
import type { BibleRepo } from './bible.ts';
import type { ProjectRepo } from './projects.ts';

/** 默认状态字段（AI 可以按世界观再提议，如"境界"） */
export const DEFAULT_STATE_FIELDS = [
  { key: 'location', label: '所在位置', hint: '现在在哪里' },
  { key: 'health', label: '生死 / 健康', hint: '活着、受伤、重病、死亡……' },
  { key: 'mood', label: '情绪状态', hint: '此刻的情绪和心态' },
  { key: 'items', label: '持有的重要物品', hint: '身上带着、掌握着的关键东西' },
  { key: 'secrets', label: '已知的秘密', hint: '他 / 她知道了什么别人不知道的事' },
  { key: 'faction', label: '所属阵营', hint: '站在哪一边、属于哪个组织' },
];

/** 分类取值的默认配色（按顺序轮流使用） */
export const PALETTE = [
  '#2563eb',
  '#16a34a',
  '#dc2626',
  '#9333ea',
  '#ea580c',
  '#0891b2',
  '#ca8a04',
  '#db2777',
  '#4b5563',
  '#65a30d',
];

type Row = Record<string, unknown>;
const STATUS = (s: unknown) => (s === 'proposed' ? 'proposed' : 'active') as 'active' | 'proposed';

const toDimension = (r: Row): TagDimensionDTO => ({
  id: r.id as string,
  name: r.name as string,
  values: parseJson(r.values as string, []),
  origin: r.origin === 'world' ? 'world' : 'user',
  linked_section_key: (r.linked_section_key as string | null) ?? null,
  order_index: r.order_index as number,
  status: STATUS(r.status),
  reason: r.reason as string,
});
const toTag = (r: Row): CharacterTagDTO => ({
  id: r.id as string,
  entry_id: r.entry_id as string,
  dimension_id: (r.dimension_id as string | null) ?? null,
  value: r.value as string,
  source: r.source === 'ai' ? 'ai' : 'manual',
  status: STATUS(r.status),
  reason: r.reason as string,
});
const toRelation = (r: Row): CharacterRelationDTO => ({
  id: r.id as string,
  from_entry_id: r.from_entry_id as string,
  to_entry_id: r.to_entry_id as string,
  type: relationTypeSchema.parse(r.type),
  label: r.label as string,
  directed: !!r.directed,
  since_chapter_id: (r.since_chapter_id as string | null) ?? null,
  until_chapter_id: (r.until_chapter_id as string | null) ?? null,
  note: r.note as string,
  source: r.source === 'ai' ? 'ai' : 'manual',
  status: STATUS(r.status),
  replaces_id: (r.replaces_id as string | null) ?? null,
  reason: r.reason as string,
  batch_id: (r.batch_id as string | null) ?? null,
});
const toEvent = (r: Row): CharacterEventDTO => ({
  id: r.id as string,
  entry_id: r.entry_id as string,
  chapter_id: r.chapter_id as string,
  story_node_id: (r.story_node_id as string | null) ?? null,
  content: r.content as string,
  importance: r.importance as number,
  anchor: parseJson(r.anchor as string | null, null),
  source: r.source === 'manual' ? 'manual' : 'ai',
  status: STATUS(r.status),
  batch_id: (r.batch_id as string | null) ?? null,
  created_at: r.created_at as string,
});
const toState = (r: Row): CharacterStateDTO => ({
  id: r.id as string,
  entry_id: r.entry_id as string,
  field_key: r.field_key as string,
  value: r.value as string,
  chapter_id: (r.chapter_id as string | null) ?? null,
  source: r.source === 'manual' ? 'manual' : 'ai',
  status: STATUS(r.status),
  batch_id: (r.batch_id as string | null) ?? null,
  created_at: r.created_at as string,
});
const toBatch = (r: Row): UpdateBatchDTO => ({
  id: r.id as string,
  chapter_id: r.chapter_id as string,
  undone: !!r.undone,
  created_at: r.created_at as string,
  summary: {
    characters: [],
    events: 0,
    states: 0,
    relations: 0,
    new_characters: 0,
    conflicts: [],
    model: '',
    ...parseJson<Partial<UpdateBatchDTO['summary']>>(r.summary as string, {}),
  },
});
const toSuggestion = (r: Row): CharacterSuggestionDTO => ({
  id: r.id as string,
  kind: r.kind === 'merge' ? 'merge' : 'new',
  payload: parseJson(r.payload as string, {}),
  reason: r.reason as string,
  batch_id: (r.batch_id as string | null) ?? null,
});

/** 人物管理：别名、分类、关系、事件日志、状态、出场、更新批次（FR-19） */
export class CharacterRepo {
  constructor(
    private db: DatabaseSync,
    private projects: ProjectRepo,
    private bible: BibleRepo,
  ) {}

  private branchId(projectId: string) {
    return this.projects.branch(projectId).id;
  }
  private all(sql: string, ...args: (string | number | null)[]): Row[] {
    return this.db.prepare(sql).all(...args) as Row[];
  }
  private one(sql: string, ...args: (string | number | null)[]): Row | undefined {
    return this.db.prepare(sql).get(...args) as Row | undefined;
  }
  private run(sql: string, ...args: (string | number | null)[]) {
    return this.db.prepare(sql).run(...args);
  }
  /** 只允许操作本项目的人物条目 */
  private character(projectId: string, entryId: string): BibleEntryDTO {
    const e = this.bible.get(projectId, entryId);
    if (e.type !== 'character') throw new HttpError(422, '这个条目不是人物');
    return e;
  }
  /** 章节在当前线里的顺序（1 起）；不在线里返回 Infinity */
  chapterOrder(projectId: string): (chapterId: string | null) => number {
    const order = new Map(this.projects.chapters(projectId).map((c, i) => [c.id, i + 1]));
    return (id) => (id === null ? 0 : (order.get(id) ?? Infinity));
  }

  // ---------- 设置 ----------
  settings(projectId: string): CharacterSettings {
    const r = this.one('SELECT character_settings FROM projects WHERE id=?', projectId);
    if (!r) notFound('项目');
    return {
      events_need_confirm: false,
      states_need_confirm: false,
      ...parseJson<Partial<CharacterSettings>>(r.character_settings as string, {}),
    };
  }
  setSettings(projectId: string, input: Partial<CharacterSettings>): CharacterSettings {
    const s = { ...this.settings(projectId) };
    if (typeof input.events_need_confirm === 'boolean')
      s.events_need_confirm = input.events_need_confirm;
    if (typeof input.states_need_confirm === 'boolean')
      s.states_need_confirm = input.states_need_confirm;
    this.run('UPDATE projects SET character_settings=? WHERE id=?', JSON.stringify(s), projectId);
    return s;
  }

  // ---------- 别名 ----------
  aliases(projectId: string): AliasDTO[] {
    return this.all(
      `SELECT a.* FROM character_aliases a JOIN bible_entries b ON b.id=a.entry_id
       WHERE b.project_id=? ORDER BY a.created_at`,
      projectId,
    ).map((r) => ({
      id: r.id as string,
      entry_id: r.entry_id as string,
      alias: r.alias as string,
      kind: (['name', 'nickname', 'title'].includes(r.kind as string)
        ? r.kind
        : 'other') as AliasDTO['kind'],
    }));
  }
  /** 人物 id → 别名（关键词匹配用） */
  aliasMap(projectId: string): Map<string, string[]> {
    const m = new Map<string, string[]>();
    for (const a of this.aliases(projectId))
      m.set(a.entry_id, [...(m.get(a.entry_id) ?? []), a.alias]);
    return m;
  }
  addAlias(projectId: string, entryId: string, alias: string, kind = 'other'): boolean {
    const e = this.character(projectId, entryId);
    const a = alias.trim();
    if (!a || a === e.name) return false;
    const r = this.run(
      'INSERT OR IGNORE INTO character_aliases (id, entry_id, alias, kind, created_at) VALUES (?, ?, ?, ?, ?)',
      newId(),
      entryId,
      a,
      kind,
      now(),
    );
    return Number(r.changes) > 0;
  }
  removeAlias(projectId: string, aliasId: string) {
    const r = this.one(
      `SELECT a.id FROM character_aliases a JOIN bible_entries b ON b.id=a.entry_id WHERE a.id=? AND b.project_id=?`,
      aliasId,
      projectId,
    );
    if (!r) notFound('别名');
    this.run('DELETE FROM character_aliases WHERE id=?', aliasId);
  }

  // ---------- 分类维度与标签 ----------
  dimensions(projectId: string): TagDimensionDTO[] {
    return this.all(
      'SELECT * FROM tag_dimensions WHERE project_id=? ORDER BY order_index, created_at',
      projectId,
    ).map(toDimension);
  }
  dimension(projectId: string, id: string): TagDimensionDTO {
    const r = this.one('SELECT * FROM tag_dimensions WHERE id=? AND project_id=?', id, projectId);
    if (!r) notFound('分类维度');
    return toDimension(r);
  }
  private withColors(values: { value: string; color: string }[]) {
    const seen = new Set<string>();
    return values
      .filter((v) => v.value && !seen.has(v.value) && seen.add(v.value))
      .map((v, i) => ({ value: v.value, color: v.color || PALETTE[i % PALETTE.length]! }));
  }
  createDimension(
    projectId: string,
    input: unknown,
    opts: { status?: 'active' | 'proposed'; origin?: 'world' | 'user'; reason?: string } = {},
  ): TagDimensionDTO {
    const p = dimensionInputSchema.parse(input);
    const same = this.dimensions(projectId).find((d) => d.name === p.name);
    if (same) {
      // 同名维度：补上新取值
      const values = this.withColors([...same.values, ...p.values]);
      this.run('UPDATE tag_dimensions SET "values"=? WHERE id=?', JSON.stringify(values), same.id);
      return this.dimension(projectId, same.id);
    }
    const id = newId();
    const max = this.one(
      'SELECT COALESCE(MAX(order_index), 0) m FROM tag_dimensions WHERE project_id=?',
      projectId,
    )!.m as number;
    this.run(
      `INSERT INTO tag_dimensions (id, project_id, name, "values", origin, linked_section_key, order_index, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      p.name,
      JSON.stringify(this.withColors(p.values)),
      opts.origin ?? 'user',
      p.linked_section_key,
      max + 1,
      opts.status ?? 'active',
      opts.reason ?? '',
      now(),
    );
    return this.dimension(projectId, id);
  }
  updateDimension(projectId: string, id: string, input: unknown): TagDimensionDTO {
    const d = this.dimension(projectId, id);
    const p = presentOnly(dimensionInputSchema.partial().parse(input), input);
    const values = p.values ? this.withColors(p.values) : d.values;
    this.run(
      'UPDATE tag_dimensions SET name=?, "values"=?, linked_section_key=? WHERE id=?',
      p.name ?? d.name,
      JSON.stringify(values),
      p.linked_section_key === undefined ? d.linked_section_key : p.linked_section_key,
      id,
    );
    // 改名的取值：同步改标签
    if (p.values) {
      const keep = new Set(values.map((v) => v.value));
      this.run(
        `DELETE FROM character_tags WHERE dimension_id=? AND value NOT IN (${[...keep].map(() => '?').join(',') || "''"})`,
        id,
        ...keep,
      );
    }
    return this.dimension(projectId, id);
  }
  deleteDimension(projectId: string, id: string) {
    this.dimension(projectId, id);
    this.run('DELETE FROM tag_dimensions WHERE id=?', id);
  }
  /** 接受 AI 提议的维度（连同它下面提议的标签一起） */
  acceptDimension(projectId: string, id: string) {
    this.dimension(projectId, id);
    runTx(this.db, () => {
      this.run("UPDATE tag_dimensions SET status='active' WHERE id=?", id);
    });
    return this.dimension(projectId, id);
  }

  tags(projectId: string): CharacterTagDTO[] {
    return this.all(
      'SELECT * FROM character_tags WHERE project_id=? ORDER BY created_at',
      projectId,
    ).map(toTag);
  }
  /**
   * 打标签。维度标签每人只有一个取值：手动设置（或接受）时替换掉同维度的旧值；
   * AI 提议的不替换，等接受时再换。取值不在维度里的，自动加进维度。
   */
  setTag(
    projectId: string,
    entryId: string,
    dimensionId: string | null,
    value: string,
    opts: { source?: 'ai' | 'manual'; status?: 'active' | 'proposed'; reason?: string } = {},
  ): CharacterTagDTO | null {
    this.character(projectId, entryId);
    const v = value.trim();
    if (!v) return null;
    const status = opts.status ?? 'active';
    if (dimensionId) {
      const d = this.dimension(projectId, dimensionId);
      if (!d.values.some((x) => x.value === v))
        this.run(
          'UPDATE tag_dimensions SET "values"=? WHERE id=?',
          JSON.stringify(this.withColors([...d.values, { value: v, color: '' }])),
          d.id,
        );
      const same = this.one(
        'SELECT * FROM character_tags WHERE entry_id=? AND dimension_id=? AND value=?',
        entryId,
        dimensionId,
        v,
      );
      if (same && (status === 'proposed' || same.status === 'active')) return toTag(same);
      if (status === 'active')
        this.run(
          'DELETE FROM character_tags WHERE entry_id=? AND dimension_id=?',
          entryId,
          dimensionId,
        );
      else
        this.run(
          "DELETE FROM character_tags WHERE entry_id=? AND dimension_id=? AND status='proposed'",
          entryId,
          dimensionId,
        );
    } else {
      const same = this.one(
        'SELECT * FROM character_tags WHERE entry_id=? AND dimension_id IS NULL AND value=?',
        entryId,
        v,
      );
      if (same) return toTag(same);
    }
    const id = newId();
    this.run(
      `INSERT INTO character_tags (id, project_id, entry_id, dimension_id, value, source, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      entryId,
      dimensionId,
      v,
      opts.source ?? 'manual',
      status,
      opts.reason ?? '',
      now(),
    );
    return toTag(this.one('SELECT * FROM character_tags WHERE id=?', id)!);
  }
  private tagRow(projectId: string, id: string): CharacterTagDTO {
    const r = this.one('SELECT * FROM character_tags WHERE id=? AND project_id=?', id, projectId);
    if (!r) notFound('标签');
    return toTag(r);
  }
  removeTag(projectId: string, id: string) {
    this.tagRow(projectId, id);
    this.run('DELETE FROM character_tags WHERE id=?', id);
  }
  acceptTag(projectId: string, id: string) {
    const t = this.tagRow(projectId, id);
    runTx(this.db, () => {
      if (t.dimension_id) {
        this.run("UPDATE tag_dimensions SET status='active' WHERE id=?", t.dimension_id);
        this.run(
          'DELETE FROM character_tags WHERE entry_id=? AND dimension_id=? AND id<>?',
          t.entry_id,
          t.dimension_id,
          id,
        );
      }
      this.run("UPDATE character_tags SET status='active' WHERE id=?", id);
    });
  }

  /** 一次接受所有分类建议：维度、标签、状态字段 */
  acceptAllClassify(projectId: string) {
    runTx(this.db, () => {
      this.run("UPDATE tag_dimensions SET status='active' WHERE project_id=?", projectId);
      this.run("UPDATE state_field_templates SET status='active' WHERE project_id=?", projectId);
    });
    for (const t of this.tags(projectId))
      if (t.status === 'proposed') this.acceptTag(projectId, t.id);
  }

  // ---------- 状态字段 ----------
  stateFields(projectId: string): StateFieldDTO[] {
    const n = this.one(
      'SELECT COUNT(*) n FROM state_field_templates WHERE project_id=?',
      projectId,
    )!.n as number;
    if (!n)
      DEFAULT_STATE_FIELDS.forEach((f, i) =>
        this.run(
          `INSERT INTO state_field_templates (id, project_id, key, label, hint, origin, order_index, status)
           VALUES (?, ?, ?, ?, ?, 'default', ?, 'active')`,
          newId(),
          projectId,
          f.key,
          f.label,
          f.hint,
          i,
        ),
      );
    return this.all(
      'SELECT * FROM state_field_templates WHERE project_id=? ORDER BY order_index',
      projectId,
    ).map((r) => ({
      id: r.id as string,
      key: r.key as string,
      label: r.label as string,
      hint: r.hint as string,
      origin: (['default', 'world'].includes(r.origin as string)
        ? r.origin
        : 'user') as StateFieldDTO['origin'],
      order_index: r.order_index as number,
      status: STATUS(r.status),
    }));
  }
  addStateField(
    projectId: string,
    input: { key?: string; label: string; hint?: string },
    opts: { origin?: 'world' | 'user'; status?: 'active' | 'proposed' } = {},
  ): StateFieldDTO {
    const fields = this.stateFields(projectId);
    const label = input.label.trim();
    if (!label) throw new HttpError(422, '请填写状态名称');
    const same = fields.find((f) => f.label === label || (input.key && f.key === input.key));
    if (same) return same;
    const key = (input.key || `f_${newId().slice(-6).toLowerCase()}`).trim();
    this.run(
      `INSERT INTO state_field_templates (id, project_id, key, label, hint, origin, order_index, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      projectId,
      key,
      label,
      input.hint ?? '',
      opts.origin ?? 'user',
      fields.length,
      opts.status ?? 'active',
    );
    return this.stateFields(projectId).find((f) => f.key === key)!;
  }
  updateStateField(
    projectId: string,
    id: string,
    input: { label?: string; hint?: string; status?: string },
  ) {
    const f = this.stateFields(projectId).find((x) => x.id === id);
    if (!f) notFound('状态字段');
    this.run(
      'UPDATE state_field_templates SET label=?, hint=?, status=? WHERE id=?',
      input.label?.trim() || f.label,
      input.hint ?? f.hint,
      input.status === 'active' ? 'active' : f.status,
      id,
    );
  }
  removeStateField(projectId: string, id: string) {
    const f = this.stateFields(projectId).find((x) => x.id === id);
    if (!f) notFound('状态字段');
    this.run('DELETE FROM state_field_templates WHERE id=?', id);
  }

  // ---------- 关系 ----------
  relations(projectId: string): CharacterRelationDTO[] {
    return this.all(
      'SELECT * FROM character_relations WHERE branch_id=? ORDER BY created_at',
      this.branchId(projectId),
    ).map(toRelation);
  }
  relation(projectId: string, id: string): CharacterRelationDTO {
    const r = this.one(
      'SELECT * FROM character_relations WHERE id=? AND branch_id=?',
      id,
      this.branchId(projectId),
    );
    if (!r) notFound('关系');
    return toRelation(r);
  }
  createRelation(
    projectId: string,
    input: unknown,
    opts: {
      source?: 'ai' | 'manual';
      status?: 'active' | 'proposed';
      replaces_id?: string | null;
      reason?: string;
      batch_id?: string | null;
    } = {},
  ): CharacterRelationDTO {
    const p = relationInputSchema.parse(input);
    if (p.from_entry_id === p.to_entry_id) throw new HttpError(422, '关系的两端不能是同一个人');
    this.character(projectId, p.from_entry_id);
    this.character(projectId, p.to_entry_id);
    const id = newId();
    this.run(
      `INSERT INTO character_relations (id, project_id, branch_id, from_entry_id, to_entry_id, type, label, directed,
         since_chapter_id, until_chapter_id, note, source, status, replaces_id, reason, batch_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      this.branchId(projectId),
      p.from_entry_id,
      p.to_entry_id,
      p.type,
      p.label,
      p.directed ? 1 : 0,
      p.since_chapter_id,
      p.until_chapter_id,
      p.note,
      opts.source ?? 'manual',
      opts.status ?? 'active',
      opts.replaces_id ?? null,
      opts.reason ?? '',
      opts.batch_id ?? null,
      now(),
    );
    return this.relation(projectId, id);
  }
  updateRelation(projectId: string, id: string, input: unknown): CharacterRelationDTO {
    const r = this.relation(projectId, id);
    const p = presentOnly(relationPatchSchema.parse(input), input);
    const m = { ...r, ...p };
    this.run(
      `UPDATE character_relations SET type=?, label=?, directed=?, since_chapter_id=?, until_chapter_id=?, note=? WHERE id=?`,
      m.type,
      m.label,
      m.directed ? 1 : 0,
      m.since_chapter_id,
      m.until_chapter_id,
      m.note,
      id,
    );
    return this.relation(projectId, id);
  }
  deleteRelation(projectId: string, id: string) {
    this.relation(projectId, id);
    this.run('DELETE FROM character_relations WHERE id=?', id);
  }
  /**
   * 接受关系提议：
   * - 新关系：变为生效；
   * - 关系变化（replaces_id）：旧关系在新关系开始的那一章结束；
   * - 关系结束（replaces_id 且自己带 until）：只给旧关系设结束章，这条提议删掉。
   */
  acceptRelation(projectId: string, id: string) {
    const r = this.relation(projectId, id);
    runTx(this.db, () => {
      if (r.replaces_id) {
        const endAt =
          r.until_chapter_id && !r.since_chapter_id ? r.until_chapter_id : r.since_chapter_id;
        this.run(
          'UPDATE character_relations SET until_chapter_id=? WHERE id=?',
          endAt,
          r.replaces_id,
        );
        if (r.until_chapter_id && !r.since_chapter_id) {
          this.run('DELETE FROM character_relations WHERE id=?', id);
          return;
        }
      }
      this.run("UPDATE character_relations SET status='active', replaces_id=NULL WHERE id=?", id);
    });
  }
  rejectRelation(projectId: string, id: string) {
    const r = this.relation(projectId, id);
    if (r.status !== 'proposed') throw new HttpError(409, '这条关系已经生效，要删除请用删除');
    this.run('DELETE FROM character_relations WHERE id=?', id);
  }

  // ---------- 事件日志 ----------
  events(projectId: string, entryId?: string): CharacterEventDTO[] {
    const order = this.chapterOrder(projectId);
    return this.all(
      `SELECT * FROM character_events WHERE branch_id=? ${entryId ? 'AND entry_id=?' : ''} ORDER BY created_at`,
      this.branchId(projectId),
      ...(entryId ? [entryId] : []),
    )
      .map(toEvent)
      .sort((a, b) => order(a.chapter_id) - order(b.chapter_id));
  }
  private eventRow(projectId: string, id: string) {
    const r = this.one(
      'SELECT * FROM character_events WHERE id=? AND branch_id=?',
      id,
      this.branchId(projectId),
    );
    if (!r) notFound('事件');
    return toEvent(r);
  }
  createEvent(
    projectId: string,
    input: unknown,
    opts: {
      source?: 'ai' | 'manual';
      status?: 'active' | 'proposed';
      batch_id?: string | null;
      anchor?: { quote: string } | null;
    } = {},
  ): CharacterEventDTO {
    const p = characterEventInputSchema.parse(input);
    this.character(projectId, p.entry_id);
    const id = newId();
    this.run(
      `INSERT INTO character_events (id, project_id, branch_id, entry_id, chapter_id, story_node_id, content, importance,
         anchor, source, status, batch_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      this.branchId(projectId),
      p.entry_id,
      p.chapter_id,
      p.story_node_id,
      p.content,
      p.importance,
      opts.anchor ? JSON.stringify(opts.anchor) : null,
      opts.source ?? 'manual',
      opts.status ?? 'active',
      opts.batch_id ?? null,
      now(),
    );
    return this.eventRow(projectId, id);
  }
  updateEvent(projectId: string, id: string, input: { content?: string; importance?: number }) {
    const e = this.eventRow(projectId, id);
    this.run(
      'UPDATE character_events SET content=?, importance=? WHERE id=?',
      input.content?.trim() || e.content,
      typeof input.importance === 'number'
        ? Math.min(3, Math.max(1, Math.round(input.importance)))
        : e.importance,
      id,
    );
    return this.eventRow(projectId, id);
  }
  deleteEvent(projectId: string, id: string) {
    this.eventRow(projectId, id);
    this.run('DELETE FROM character_events WHERE id=?', id);
  }
  acceptEvent(projectId: string, id: string) {
    this.eventRow(projectId, id);
    this.run("UPDATE character_events SET status='active' WHERE id=?", id);
  }

  // ---------- 状态 ----------
  states(projectId: string, entryId?: string): CharacterStateDTO[] {
    const order = this.chapterOrder(projectId);
    return this.all(
      `SELECT * FROM character_states WHERE branch_id=? ${entryId ? 'AND entry_id=?' : ''} ORDER BY created_at`,
      this.branchId(projectId),
      ...(entryId ? [entryId] : []),
    )
      .map(toState)
      .sort((a, b) => order(a.chapter_id) - order(b.chapter_id));
  }
  private stateRow(projectId: string, id: string) {
    const r = this.one(
      'SELECT * FROM character_states WHERE id=? AND branch_id=?',
      id,
      this.branchId(projectId),
    );
    if (!r) notFound('状态');
    return toState(r);
  }
  createState(
    projectId: string,
    input: unknown,
    opts: {
      source?: 'ai' | 'manual';
      status?: 'active' | 'proposed';
      batch_id?: string | null;
    } = {},
  ): CharacterStateDTO {
    const p = characterStateInputSchema.parse(input);
    this.character(projectId, p.entry_id);
    const id = newId();
    this.run(
      `INSERT INTO character_states (id, project_id, branch_id, entry_id, field_key, value, chapter_id, source, status, batch_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      this.branchId(projectId),
      p.entry_id,
      p.field_key,
      p.value,
      p.chapter_id,
      opts.source ?? 'manual',
      opts.status ?? 'active',
      opts.batch_id ?? null,
      now(),
    );
    return this.stateRow(projectId, id);
  }
  updateState(
    projectId: string,
    id: string,
    input: { value?: string; chapter_id?: string | null },
  ) {
    const s = this.stateRow(projectId, id);
    this.run(
      'UPDATE character_states SET value=?, chapter_id=? WHERE id=?',
      input.value ?? s.value,
      input.chapter_id === undefined ? s.chapter_id : input.chapter_id,
      id,
    );
    return this.stateRow(projectId, id);
  }
  deleteState(projectId: string, id: string) {
    this.stateRow(projectId, id);
    this.run('DELETE FROM character_states WHERE id=?', id);
  }
  acceptState(projectId: string, id: string) {
    this.stateRow(projectId, id);
    this.run("UPDATE character_states SET status='active' WHERE id=?", id);
  }
  /**
   * 某人截至某章（含）的状态：每个字段取章节顺序 ≤ uptoOrder 的最新一条（只算已生效的）。
   * uptoOrder = Infinity 表示最新状态。
   */
  stateAt(
    projectId: string,
    entryId: string,
    uptoOrder: number,
  ): Record<string, { value: string; chapter_id: string | null }> {
    const order = this.chapterOrder(projectId);
    const out: Record<string, { value: string; chapter_id: string | null; o: number }> = {};
    for (const s of this.states(projectId, entryId)) {
      if (s.status !== 'active') continue;
      const o = order(s.chapter_id);
      if (o > uptoOrder || o === Infinity) continue;
      const cur = out[s.field_key];
      if (!cur || o >= cur.o) out[s.field_key] = { value: s.value, chapter_id: s.chapter_id, o };
    }
    return Object.fromEntries(
      Object.entries(out).map(([k, v]) => [k, { value: v.value, chapter_id: v.chapter_id }]),
    );
  }
  /** 截至某章（含）仍然成立的关系 */
  relationsAt(projectId: string, uptoOrder: number): CharacterRelationDTO[] {
    const order = this.chapterOrder(projectId);
    return this.relations(projectId).filter(
      (r) =>
        r.status === 'active' &&
        order(r.since_chapter_id) <= uptoOrder &&
        (r.until_chapter_id === null || order(r.until_chapter_id) > uptoOrder),
    );
  }

  /** 一次确认所有待确认的经历和状态 */
  acceptAllPending(projectId: string) {
    const b = this.branchId(projectId);
    this.run(
      "UPDATE character_events SET status='active' WHERE branch_id=? AND status='proposed'",
      b,
    );
    this.run(
      "UPDATE character_states SET status='active' WHERE branch_id=? AND status='proposed'",
      b,
    );
  }

  // ---------- 出场 ----------
  setAppearances(projectId: string, chapterId: string, counts: Map<string, number>) {
    const b = this.branchId(projectId);
    runTx(this.db, () => {
      this.run(
        'DELETE FROM character_appearances WHERE branch_id=? AND chapter_id=?',
        b,
        chapterId,
      );
      for (const [entryId, n] of counts)
        if (n > 0)
          this.run(
            'INSERT INTO character_appearances (branch_id, entry_id, chapter_id, mention_count) VALUES (?, ?, ?, ?)',
            b,
            entryId,
            chapterId,
            n,
          );
    });
  }
  appearances(
    projectId: string,
  ): { entry_id: string; chapter_id: string; mention_count: number }[] {
    return this.all(
      'SELECT entry_id, chapter_id, mention_count FROM character_appearances WHERE branch_id=?',
      this.branchId(projectId),
    ) as { entry_id: string; chapter_id: string; mention_count: number }[];
  }

  // ---------- 更新批次 ----------
  createBatch(projectId: string, chapterId: string, hash: string): string {
    const id = newId();
    this.run(
      `INSERT INTO update_batches (id, project_id, branch_id, chapter_id, kind, content_hash, summary, undone, created_at)
       VALUES (?, ?, ?, ?, 'chapter_final', ?, '{}', 0, ?)`,
      id,
      projectId,
      this.branchId(projectId),
      chapterId,
      hash,
      now(),
    );
    return id;
  }
  setBatchSummary(id: string, summary: UpdateBatchDTO['summary']) {
    this.run('UPDATE update_batches SET summary=? WHERE id=?', JSON.stringify(summary), id);
  }
  batches(projectId: string): UpdateBatchDTO[] {
    return this.all(
      'SELECT * FROM update_batches WHERE branch_id=? ORDER BY created_at DESC',
      this.branchId(projectId),
    ).map(toBatch);
  }
  /** 这一章当前正文是否已经跟踪过（同一版本不重复调用模型） */
  trackedHash(projectId: string, chapterId: string): string | null {
    const r = this.one(
      'SELECT content_hash FROM update_batches WHERE branch_id=? AND chapter_id=? AND undone=0 ORDER BY created_at DESC LIMIT 1',
      this.branchId(projectId),
      chapterId,
    );
    return (r?.content_hash as string | undefined) ?? null;
  }
  /** 撤销整批：删掉这批写入的事件、状态、关系提议和新人物建议 */
  undoBatch(projectId: string, id: string) {
    const r = this.one(
      'SELECT * FROM update_batches WHERE id=? AND branch_id=?',
      id,
      this.branchId(projectId),
    );
    if (!r) notFound('更新记录');
    runTx(this.db, () => {
      this.run('DELETE FROM character_events WHERE batch_id=?', id);
      this.run('DELETE FROM character_states WHERE batch_id=?', id);
      this.run("DELETE FROM character_relations WHERE batch_id=? AND status='proposed'", id);
      this.run("DELETE FROM character_suggestions WHERE batch_id=? AND status='pending'", id);
      this.run('UPDATE update_batches SET undone=1 WHERE id=?', id);
    });
  }

  // ---------- 新人物 / 合并建议 ----------
  suggestions(projectId: string): CharacterSuggestionDTO[] {
    return this.all(
      "SELECT * FROM character_suggestions WHERE project_id=? AND status='pending' ORDER BY created_at",
      projectId,
    ).map(toSuggestion);
  }
  addSuggestion(
    projectId: string,
    kind: 'new' | 'merge',
    payload: Record<string, unknown>,
    reason: string,
    batchId: string | null = null,
  ): boolean {
    // 同样的建议还没处理时不重复
    const key = kind === 'new' ? String(payload.name) : `${payload.keep_id}|${payload.drop_id}`;
    const dup = this.suggestions(projectId).some(
      (s) =>
        s.kind === kind &&
        (kind === 'new' ? String(s.payload.name) : `${s.payload.keep_id}|${s.payload.drop_id}`) ===
          key,
    );
    if (dup) return false;
    this.run(
      `INSERT INTO character_suggestions (id, project_id, branch_id, kind, payload, reason, status, batch_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      newId(),
      projectId,
      this.branchId(projectId),
      kind,
      JSON.stringify(payload),
      reason,
      batchId,
      now(),
    );
    return true;
  }
  private suggestion(projectId: string, id: string): CharacterSuggestionDTO {
    const r = this.one(
      "SELECT * FROM character_suggestions WHERE id=? AND project_id=? AND status='pending'",
      id,
      projectId,
    );
    if (!r) notFound('建议');
    return toSuggestion(r);
  }
  /** 接受：新人物 → 加入设定集；合并 → 把 drop 并进 keep。edited 可覆盖新人物的名字和简介 */
  acceptSuggestion(
    projectId: string,
    id: string,
    edited: { name?: string; description?: string } = {},
  ): { entry_id: string } {
    const s = this.suggestion(projectId, id);
    let entryId: string;
    if (s.kind === 'new') {
      const name = (edited.name ?? String(s.payload.name ?? '')).trim();
      if (!name) throw new HttpError(422, '请填写人物名字');
      if (this.bible.findByName(projectId, name))
        throw new HttpError(409, `设定集里已经有「${name}」了`);
      const aliases = Array.isArray(s.payload.aliases) ? (s.payload.aliases as string[]) : [];
      const e = this.bible.create(projectId, {
        type: 'character',
        name,
        keys: [name],
        content: edited.description ?? String(s.payload.description ?? ''),
        source: 'ai',
      });
      for (const a of aliases) this.addAlias(projectId, e.id, String(a), 'nickname');
      // 这一章的出场也补上
      if (typeof s.payload.chapter_id === 'string' && typeof s.payload.mentions === 'number')
        this.run(
          'INSERT OR REPLACE INTO character_appearances (branch_id, entry_id, chapter_id, mention_count) VALUES (?, ?, ?, ?)',
          this.branchId(projectId),
          e.id,
          s.payload.chapter_id,
          s.payload.mentions,
        );
      entryId = e.id;
    } else {
      entryId = String(s.payload.keep_id);
      this.merge(projectId, entryId, String(s.payload.drop_id));
    }
    this.run("UPDATE character_suggestions SET status='accepted' WHERE id=?", id);
    return { entry_id: entryId };
  }
  rejectSuggestion(projectId: string, id: string) {
    this.suggestion(projectId, id);
    this.run("UPDATE character_suggestions SET status='rejected' WHERE id=?", id);
  }

  /** 合并两个人物：drop 的名字、关键词、别名、标签、关系、事件、状态、出场都并进 keep，然后删除 drop */
  merge(projectId: string, keepId: string, dropId: string) {
    if (keepId === dropId) throw new HttpError(422, '不能和自己合并');
    const keep = this.character(projectId, keepId);
    const drop = this.character(projectId, dropId);
    runTx(this.db, () => {
      this.bible.update(projectId, keepId, {
        keys: [...new Set([...keep.keys, ...drop.keys, drop.name])],
        content:
          drop.content.trim() && !keep.content.includes(drop.content.trim())
            ? `${keep.content.trim()}\n\n${drop.content.trim()}`.trim()
            : keep.content,
      });
      this.addAlias(projectId, keepId, drop.name, 'name');
      for (const a of this.all(
        'SELECT alias, kind FROM character_aliases WHERE entry_id=?',
        dropId,
      ))
        this.addAlias(projectId, keepId, a.alias as string, a.kind as string);
      // 标签：keep 已有的维度保留 keep 的
      const keepDims = new Set(
        this.all('SELECT dimension_id FROM character_tags WHERE entry_id=?', keepId).map(
          (r) => r.dimension_id as string | null,
        ),
      );
      for (const t of this.all('SELECT * FROM character_tags WHERE entry_id=?', dropId))
        if (t.dimension_id === null || !keepDims.has(t.dimension_id as string))
          this.run('UPDATE character_tags SET entry_id=? WHERE id=?', keepId, t.id as string);
      for (const table of ['character_events', 'character_states'])
        this.run(`UPDATE ${table} SET entry_id=? WHERE entry_id=?`, keepId, dropId);
      this.run(
        'UPDATE character_relations SET from_entry_id=? WHERE from_entry_id=?',
        keepId,
        dropId,
      );
      this.run('UPDATE character_relations SET to_entry_id=? WHERE to_entry_id=?', keepId, dropId);
      this.run('DELETE FROM character_relations WHERE from_entry_id=to_entry_id');
      for (const a of this.all('SELECT * FROM character_appearances WHERE entry_id=?', dropId))
        this.run(
          `INSERT INTO character_appearances (branch_id, entry_id, chapter_id, mention_count) VALUES (?, ?, ?, ?)
           ON CONFLICT(branch_id, entry_id, chapter_id) DO UPDATE SET mention_count = mention_count + excluded.mention_count`,
          a.branch_id as string,
          keepId,
          a.chapter_id as string,
          a.mention_count as number,
        );
      this.bible.delete(projectId, dropId);
    });
  }

  // ---------- 汇总 ----------
  private avatars(projectId: string): Map<string, string> {
    const m = new Map<string, string>();
    for (const r of this.all(
      `SELECT i.id, i.entry_id FROM character_images i JOIN bible_entries b ON b.id=i.entry_id
       WHERE b.project_id=? AND i.label='face' ORDER BY i.order_index DESC, i.created_at DESC`,
      projectId,
    ))
      m.set(r.entry_id as string, r.id as string);
    return m;
  }
  private briefs(projectId: string): Map<string, string> {
    const m = new Map<string, string>();
    for (const r of this.all(
      `SELECT s.entry_id, s.content FROM bible_sections s JOIN bible_entries b ON b.id=s.entry_id
       WHERE b.project_id=? AND s.content<>'' AND s.hidden=0 ORDER BY s.order_index DESC`,
      projectId,
    ))
      m.set(r.entry_id as string, r.content as string);
    return m;
  }

  summaries(projectId: string): CharacterSummaryDTO[] {
    const chars = this.bible.list(projectId).filter((e) => e.type === 'character');
    const aliases = this.aliases(projectId);
    const tags = this.tags(projectId);
    const avatars = this.avatars(projectId);
    const briefs = this.briefs(projectId);
    const order = this.chapterOrder(projectId);
    const apps = this.appearances(projectId);
    return chars.map((e) => {
      const mine = apps
        .filter((a) => a.entry_id === e.id && order(a.chapter_id) !== Infinity)
        .sort((a, b) => order(a.chapter_id) - order(b.chapter_id));
      const brief = (e.content.trim() || briefs.get(e.id) || '').replace(/\s+/g, ' ').slice(0, 80);
      return {
        id: e.id,
        name: e.name,
        brief,
        avatar_image_id: avatars.get(e.id) ?? null,
        aliases: aliases.filter((a) => a.entry_id === e.id),
        tags: tags.filter((t) => t.entry_id === e.id),
        state: this.stateAt(projectId, e.id, Infinity - 1),
        first_chapter_id: mine[0]?.chapter_id ?? null,
        last_chapter_id: mine.at(-1)?.chapter_id ?? null,
        appearance_count: mine.length,
      };
    });
  }

  overview(projectId: string): CharactersOverviewDTO {
    const tracked = new Set(
      this.all(
        'SELECT DISTINCT chapter_id FROM update_batches WHERE branch_id=? AND undone=0',
        this.branchId(projectId),
      ).map((r) => r.chapter_id as string),
    );
    const pendingEvents = this.one(
      "SELECT COUNT(*) n FROM character_events WHERE branch_id=? AND status='proposed'",
      this.branchId(projectId),
    )!.n as number;
    const pendingStates = this.one(
      "SELECT COUNT(*) n FROM character_states WHERE branch_id=? AND status='proposed'",
      this.branchId(projectId),
    )!.n as number;
    return {
      branch_id: this.branchId(projectId),
      characters: this.summaries(projectId),
      dimensions: this.dimensions(projectId),
      state_fields: this.stateFields(projectId),
      relations: this.relations(projectId),
      suggestions: this.suggestions(projectId),
      batches: this.batches(projectId).slice(0, 20),
      pending: { events: pendingEvents, states: pendingStates },
      settings: this.settings(projectId),
      untracked_chapter_ids: this.projects
        .chapters(projectId)
        .filter((c) => c.status === 'final' && !tracked.has(c.id))
        .map((c) => c.id),
    };
  }

  detail(projectId: string, entryId: string): CharacterDetailDTO {
    this.character(projectId, entryId);
    const summary = this.summaries(projectId).find((s) => s.id === entryId)!;
    const order = this.chapterOrder(projectId);
    return {
      summary,
      events: this.events(projectId, entryId),
      states: this.states(projectId, entryId),
      relations: this.relations(projectId).filter(
        (r) => r.from_entry_id === entryId || r.to_entry_id === entryId,
      ),
      appearances: this.appearances(projectId)
        .filter((a) => a.entry_id === entryId && order(a.chapter_id) !== Infinity)
        .sort((a, b) => order(a.chapter_id) - order(b.chapter_id))
        .map((a) => ({ chapter_id: a.chapter_id, mention_count: a.mention_count })),
    };
  }

  /** 写作上下文：某人截至上一章的状态、仍成立的关系、近期重要事件 */
  contextFor(projectId: string, entryId: string, beforeOrder: number): string {
    const upto = beforeOrder - 1;
    const fields = new Map(this.stateFields(projectId).map((f) => [f.key, f.label]));
    const names = new Map(this.bible.list(projectId).map((e) => [e.id, e.name]));
    const order = this.chapterOrder(projectId);
    const state = Object.entries(this.stateAt(projectId, entryId, upto)).map(
      ([k, v]) => `${fields.get(k) ?? k}：${v.value}`,
    );
    const rels = this.relationsAt(projectId, upto)
      .filter((r) => r.from_entry_id === entryId || r.to_entry_id === entryId)
      .map((r) => {
        const other = names.get(r.from_entry_id === entryId ? r.to_entry_id : r.from_entry_id);
        return `${other}（${r.label || r.type}）`;
      });
    const events = this.events(projectId, entryId)
      .filter((e) => e.status === 'active' && order(e.chapter_id) <= upto && e.importance >= 2)
      .slice(-5)
      .map((e) => `第${order(e.chapter_id)}章：${e.content}`);
    const parts = [
      state.length ? `当前状态（截至第${upto}章）：${state.join('；')}` : '',
      rels.length ? `关系：${rels.join('、')}` : '',
      events.length ? `近期经历：\n${events.map((x) => `- ${x}`).join('\n')}` : '',
    ].filter(Boolean);
    return parts.join('\n');
  }

  /** 分出新故事线：关系、事件、状态、出场、更新记录都复制一份，之后各走各的 */
  copyBranch(fromBranchId: string, toBranchId: string) {
    const batchIds = new Map<string, string>();
    for (const r of this.all('SELECT * FROM update_batches WHERE branch_id=?', fromBranchId)) {
      const id = newId();
      batchIds.set(r.id as string, id);
      this.run(
        `INSERT INTO update_batches (id, project_id, branch_id, chapter_id, kind, content_hash, summary, undone, created_at)
         SELECT ?, project_id, ?, chapter_id, kind, content_hash, summary, undone, created_at FROM update_batches WHERE id=?`,
        id,
        toBranchId,
        r.id as string,
      );
    }
    const bid = (b: unknown) => (b ? (batchIds.get(b as string) ?? null) : null);
    const relIds = new Map<string, string>();
    const rels = this.all('SELECT * FROM character_relations WHERE branch_id=?', fromBranchId);
    for (const r of rels) relIds.set(r.id as string, newId());
    for (const r of rels)
      this.run(
        `INSERT INTO character_relations (id, project_id, branch_id, origin_id, from_entry_id, to_entry_id, type, label, directed,
           since_chapter_id, until_chapter_id, note, source, status, replaces_id, reason, batch_id, created_at)
         SELECT ?, project_id, ?, ?, from_entry_id, to_entry_id, type, label, directed, since_chapter_id, until_chapter_id,
           note, source, status, ?, reason, ?, created_at FROM character_relations WHERE id=?`,
        relIds.get(r.id as string)!,
        toBranchId,
        (r.origin_id as string | null) ?? (r.id as string),
        r.replaces_id ? (relIds.get(r.replaces_id as string) ?? null) : null,
        bid(r.batch_id),
        r.id as string,
      );
    for (const table of ['character_events', 'character_states'] as const) {
      const cols =
        table === 'character_events'
          ? 'entry_id, chapter_id, story_node_id, content, importance, anchor, source, status'
          : 'entry_id, field_key, value, chapter_id, source, status';
      for (const r of this.all(
        `SELECT id, origin_id, batch_id FROM ${table} WHERE branch_id=?`,
        fromBranchId,
      ))
        this.run(
          `INSERT INTO ${table} (id, project_id, branch_id, origin_id, ${cols}, batch_id, created_at)
           SELECT ?, project_id, ?, ?, ${cols}, ?, created_at FROM ${table} WHERE id=?`,
          newId(),
          toBranchId,
          (r.origin_id as string | null) ?? (r.id as string),
          bid(r.batch_id),
          r.id as string,
        );
    }
    this.run(
      `INSERT INTO character_appearances (branch_id, entry_id, chapter_id, mention_count)
       SELECT ?, entry_id, chapter_id, mention_count FROM character_appearances WHERE branch_id=?`,
      toBranchId,
      fromBranchId,
    );
  }

  /** 冲突记录挂在批次上（给"第 N 章更新了几个人物"的提示用） */
  static conflictsOf(b: UpdateBatchDTO): TrackConflict[] {
    return b.summary.conflicts;
  }
}
