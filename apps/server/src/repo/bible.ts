import type { DatabaseSync } from 'node:sqlite';
import type { BibleEntryDTO, StyleGuide } from '@sw/shared';
import { bibleEntryInputSchema, styleGuideSchema } from '@sw/shared';
import { newId, notFound, now, parseJson, presentOnly, runTx } from '../db/util.ts';

interface BibleRow {
  id: string;
  project_id: string;
  type: BibleEntryDTO['type'];
  name: string;
  keys: string;
  secondary_keys: string;
  selective_logic: BibleEntryDTO['selective_logic'];
  content: string;
  constant: number;
  priority: number;
  enabled: number;
  source: BibleEntryDTO['source'];
  source_meta: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

const toDTO = (r: BibleRow): BibleEntryDTO => ({
  ...r,
  keys: parseJson<string[]>(r.keys, []),
  secondary_keys: parseJson<string[]>(r.secondary_keys, []),
  constant: r.constant === 1,
  enabled: r.enabled === 1,
  source_meta: parseJson<Record<string, unknown>>(r.source_meta, {}),
});

/** 设定集与风格卡（PRD FR-4、FR-8） */
export class BibleRepo {
  constructor(private db: DatabaseSync) {}

  list(projectId: string): BibleEntryDTO[] {
    return (
      this.db
        .prepare(
          'SELECT * FROM bible_entries WHERE project_id = ? ORDER BY type, priority DESC, name',
        )
        .all(projectId) as unknown as BibleRow[]
    ).map(toDTO);
  }

  get(projectId: string, id: string): BibleEntryDTO {
    const r = this.db
      .prepare('SELECT * FROM bible_entries WHERE id = ? AND project_id = ?')
      .get(id, projectId) as BibleRow | undefined;
    return r ? toDTO(r) : notFound('设定条目');
  }

  /** 按名称或关键词查找（模型提议用名称指代条目） */
  findByName(projectId: string, name: string): BibleEntryDTO | null {
    const n = name.trim().toLowerCase();
    if (!n) return null;
    const all = this.list(projectId);
    return (
      all.find((e) => e.name.toLowerCase() === n) ??
      all.find((e) => e.keys.some((k) => k.toLowerCase() === n)) ??
      null
    );
  }

  create(projectId: string, input: unknown): BibleEntryDTO {
    const e = bibleEntryInputSchema.parse(input);
    const id = newId();
    const t = now();
    this.db
      .prepare(
        `INSERT INTO bible_entries (id, project_id, type, name, keys, secondary_keys, selective_logic, content, constant, priority, enabled, source, source_meta, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        projectId,
        e.type,
        e.name,
        JSON.stringify(e.keys),
        JSON.stringify(e.secondary_keys),
        e.selective_logic,
        e.content,
        e.constant ? 1 : 0,
        e.priority,
        e.enabled ? 1 : 0,
        e.source,
        JSON.stringify(e.source_meta),
        e.notes,
        t,
        t,
      );
    return this.get(projectId, id);
  }

  createMany(projectId: string, inputs: unknown[]): BibleEntryDTO[] {
    return runTx(this.db, () => inputs.map((i) => this.create(projectId, i)));
  }

  update(projectId: string, id: string, input: unknown): BibleEntryDTO {
    const cur = this.get(projectId, id);
    const p = presentOnly(bibleEntryInputSchema.partial().parse(input), input);
    const e = {
      ...cur,
      ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)),
    } as BibleEntryDTO;
    this.db
      .prepare(
        `UPDATE bible_entries SET type=?, name=?, keys=?, secondary_keys=?, selective_logic=?, content=?, constant=?, priority=?, enabled=?, source=?, source_meta=?, notes=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        e.type,
        e.name,
        JSON.stringify(e.keys),
        JSON.stringify(e.secondary_keys),
        e.selective_logic,
        e.content,
        e.constant ? 1 : 0,
        e.priority,
        e.enabled ? 1 : 0,
        e.source,
        JSON.stringify(e.source_meta),
        e.notes,
        now(),
        id,
      );
    return this.get(projectId, id);
  }

  delete(projectId: string, id: string) {
    this.get(projectId, id);
    this.db.prepare('DELETE FROM bible_entries WHERE id = ?').run(id);
  }

  // ---------- 风格卡 ----------
  style(projectId: string): StyleGuide {
    const r = this.db
      .prepare('SELECT data FROM style_guides WHERE project_id = ?')
      .get(projectId) as { data: string } | undefined;
    return styleGuideSchema.parse(parseJson(r?.data, {}));
  }

  setStyle(projectId: string, input: unknown): StyleGuide {
    const data = styleGuideSchema.parse(input);
    this.db
      .prepare(
        `INSERT INTO style_guides (project_id, data, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(project_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`,
      )
      .run(projectId, JSON.stringify(data), now());
    return this.style(projectId);
  }
}
