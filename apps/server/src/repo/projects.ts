import type { DatabaseSync } from 'node:sqlite';
import type {
  BeatPlanDTO,
  ChapterDTO,
  ChapterStatus,
  ChapterVersionDTO,
  Outline,
  OutlineDTO,
  ProjectDTO,
  WritingPace,
} from '@sw/shared';
import {
  beatsSchema,
  chapterStatusSchema,
  countWords,
  outlineSchema,
  projectInputSchema,
  writingPaceSchema,
} from '@sw/shared';
import { z } from 'zod';
import { HttpError, newId, notFound, now, parseJson, presentOnly } from '../db/util.ts';

/** 同一"手动版本"可持续合并的时间窗口（ADR-0003） */
const MANUAL_MERGE_WINDOW_MS = 10 * 60 * 1000;

type Heads = Record<string, string | null>;

interface BranchRow {
  id: string;
  project_id: string;
  heads: string;
  outline_version_id: string | null;
}

export class ProjectRepo {
  constructor(private db: DatabaseSync) {}

  // ---------- 项目 ----------
  list(): ProjectDTO[] {
    return this.db
      .prepare('SELECT * FROM projects ORDER BY updated_at DESC')
      .all() as unknown as ProjectDTO[];
  }

  get(id: string): ProjectDTO {
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
      ProjectDTO | undefined;
    return r ?? notFound('项目');
  }

  create(input: unknown): ProjectDTO {
    const p = projectInputSchema.parse(input);
    const id = newId();
    const branchId = newId();
    const t = now();
    this.tx(() => {
      this.db
        .prepare(
          `INSERT INTO projects (id, title, description, default_pace, custom_system_prompt, current_branch_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, p.title, p.description, p.default_pace, p.custom_system_prompt, branchId, t, t);
      this.db
        .prepare(
          `INSERT INTO story_branches (id, project_id, name, created_at) VALUES (?, ?, '主线', ?)`,
        )
        .run(branchId, id, t);
      this.db
        .prepare(
          `INSERT INTO conversations (id, project_id, branch_id, title, created_at) VALUES (?, ?, ?, '主对话', ?)`,
        )
        .run(newId(), id, branchId, t);
    });
    return this.get(id);
  }

  update(id: string, input: unknown): ProjectDTO {
    const cur = this.get(id);
    const p = presentOnly(projectInputSchema.partial().parse(input), input);
    this.db
      .prepare(
        `UPDATE projects SET title=?, description=?, default_pace=?, custom_system_prompt=?, updated_at=? WHERE id=?`,
      )
      .run(
        p.title ?? cur.title,
        p.description ?? cur.description,
        p.default_pace ?? cur.default_pace,
        p.custom_system_prompt ?? cur.custom_system_prompt,
        now(),
        id,
      );
    return this.get(id);
  }

  delete(id: string) {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  touch(id: string) {
    this.db.prepare('UPDATE projects SET updated_at=? WHERE id=?').run(now(), id);
  }

  // ---------- 分支 ----------
  branch(projectId: string): BranchRow {
    const p = this.get(projectId);
    const b = this.db
      .prepare('SELECT * FROM story_branches WHERE id = ?')
      .get(p.current_branch_id) as BranchRow | undefined;
    return b ?? notFound('故事线');
  }

  private heads(b: BranchRow): Heads {
    return parseJson<Heads>(b.heads, {});
  }

  private setHeads(branchId: string, heads: Heads) {
    this.db
      .prepare('UPDATE story_branches SET heads=? WHERE id=?')
      .run(JSON.stringify(heads), branchId);
  }

  // ---------- 章节 ----------
  chapters(projectId: string): ChapterDTO[] {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    const ids = Object.keys(heads);
    if (ids.length === 0) return [];
    const rows = this.db
      .prepare(
        `SELECT c.*, v.word_count AS wc, bp.confirmed AS bc
         FROM chapters c
         LEFT JOIN chapter_versions v ON v.id = json_extract(?, '$."' || c.id || '"')
         LEFT JOIN beat_plans bp ON bp.chapter_id = c.id AND bp.branch_id = ?
         WHERE c.project_id = ?
         ORDER BY c.order_index`,
      )
      .all(b.heads, b.id, projectId) as unknown as (ChapterDTO & {
      wc: number | null;
      bc: number | null;
    })[];
    return rows
      .filter((r) => r.id in heads)
      .map((r) => ({
        id: r.id,
        order_index: r.order_index,
        title: r.title,
        status: r.status,
        pace: r.pace,
        head_version_id: heads[r.id] ?? null,
        word_count: r.wc ?? 0,
        beats_confirmed: r.bc === 1,
      }));
  }

  chapter(projectId: string, chapterId: string): ChapterDTO {
    return this.chapters(projectId).find((c) => c.id === chapterId) ?? notFound('章节');
  }

  createChapter(
    projectId: string,
    input: { title?: string; after_id?: string | null },
  ): ChapterDTO {
    const b = this.branch(projectId);
    const list = this.chapters(projectId);
    let order: number;
    if (input.after_id) {
      const i = list.findIndex((c) => c.id === input.after_id);
      const a = list[i];
      const next = list[i + 1];
      order = a
        ? next
          ? (a.order_index + next.order_index) / 2
          : a.order_index + 1
        : list.length + 1;
    } else {
      order = (list.at(-1)?.order_index ?? 0) + 1;
    }
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO chapters (id, project_id, order_index, title, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, projectId, order, input.title ?? '', now());
    this.setHeads(b.id, { ...this.heads(b), [id]: null });
    this.touch(projectId);
    return this.chapter(projectId, id);
  }

  updateChapter(projectId: string, chapterId: string, input: unknown): ChapterDTO {
    const cur = this.chapter(projectId, chapterId);
    const p = z
      .object({
        title: z.string(),
        status: chapterStatusSchema,
        pace: writingPaceSchema.nullable(),
        order_index: z.number(),
      })
      .partial()
      .parse(input);
    this.db
      .prepare('UPDATE chapters SET title=?, status=?, pace=?, order_index=? WHERE id=?')
      .run(
        p.title ?? cur.title,
        p.status ?? cur.status,
        p.pace === undefined ? cur.pace : p.pace,
        p.order_index ?? cur.order_index,
        chapterId,
      );
    this.touch(projectId);
    return this.chapter(projectId, chapterId);
  }

  setChapterStatus(projectId: string, chapterId: string, status: ChapterStatus) {
    this.db.prepare('UPDATE chapters SET status=? WHERE id=?').run(status, chapterId);
    this.touch(projectId);
  }

  /** 从当前故事线移除章节（其他故事线不受影响；所有故事线都不再引用时删除） */
  deleteChapter(projectId: string, chapterId: string) {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    delete heads[chapterId];
    this.tx(() => {
      this.setHeads(b.id, heads);
      const stillUsed = (
        this.db.prepare('SELECT heads FROM story_branches WHERE project_id = ?').all(projectId) as {
          heads: string;
        }[]
      ).some((r) => chapterId in parseJson<Heads>(r.heads, {}));
      if (!stillUsed) this.db.prepare('DELETE FROM chapters WHERE id = ?').run(chapterId);
    });
    this.touch(projectId);
  }

  /** 按大纲章节列表补建章节（按顺序对齐，已有的只在标题为空时补标题） */
  chaptersFromOutline(projectId: string): ChapterDTO[] {
    const outline = this.outline(projectId).data;
    const existing = this.chapters(projectId);
    outline.chapters.forEach((oc, i) => {
      const ch = existing[i];
      if (ch) {
        if (!ch.title && oc.title) this.updateChapter(projectId, ch.id, { title: oc.title });
      } else {
        this.createChapter(projectId, { title: oc.title });
      }
    });
    return this.chapters(projectId);
  }

  // ---------- 版本 ----------
  version(versionId: string): ChapterVersionDTO {
    const r = this.db.prepare('SELECT * FROM chapter_versions WHERE id = ?').get(versionId) as
      ChapterVersionDTO | undefined;
    return r ?? notFound('版本');
  }

  headVersion(projectId: string, chapterId: string): ChapterVersionDTO | null {
    const id = this.chapter(projectId, chapterId).head_version_id;
    return id ? this.version(id) : null;
  }

  versions(chapterId: string): Omit<ChapterVersionDTO, 'content'>[] {
    return this.db
      .prepare(
        `SELECT id, chapter_id, parent_version_id, word_count, source, note, created_at, updated_at
         FROM chapter_versions WHERE chapter_id = ? ORDER BY created_at DESC`,
      )
      .all(chapterId) as unknown as Omit<ChapterVersionDTO, 'content'>[];
  }

  /**
   * 写入章节内容。
   * - source=manual 且当前 head 也是最近的手动版本 → 原地更新（合并连续手动编辑）
   * - 否则新建版本并移动 head
   */
  saveContent(
    projectId: string,
    chapterId: string,
    content: string,
    source: ChapterVersionDTO['source'],
    note = '',
  ): ChapterVersionDTO {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    if (!(chapterId in heads)) notFound('章节');
    const headId = heads[chapterId] ?? null;
    const head = headId ? this.version(headId) : null;
    const t = now();
    const wc = countWords(content);

    if (head && head.content === content) return head;

    if (
      source === 'manual' &&
      head?.source === 'manual' &&
      Date.now() - Date.parse(head.created_at) < MANUAL_MERGE_WINDOW_MS &&
      !this.versionSharedWithOtherBranch(projectId, b.id, head.id)
    ) {
      this.db
        .prepare('UPDATE chapter_versions SET content=?, word_count=?, updated_at=? WHERE id=?')
        .run(content, wc, t, head.id);
      this.touch(projectId);
      return this.version(head.id);
    }

    const id = newId();
    this.tx(() => {
      this.db
        .prepare(
          `INSERT INTO chapter_versions (id, chapter_id, parent_version_id, content, word_count, source, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, chapterId, headId, content, wc, source, note, t, t);
      this.setHeads(b.id, { ...heads, [chapterId]: id });
      const ch = this.db.prepare('SELECT status FROM chapters WHERE id=?').get(chapterId) as {
        status: string;
      };
      if (ch.status === 'empty' || ch.status === 'planning')
        this.db.prepare(`UPDATE chapters SET status='draft' WHERE id=?`).run(chapterId);
    });
    this.touch(projectId);
    return this.version(id);
  }

  restoreVersion(projectId: string, chapterId: string, versionId: string): ChapterVersionDTO {
    const v = this.version(versionId);
    if (v.chapter_id !== chapterId) throw new HttpError(400, '版本不属于该章节');
    return this.saveContent(projectId, chapterId, v.content, 'restore', `恢复自 ${v.created_at}`);
  }

  private versionSharedWithOtherBranch(
    projectId: string,
    branchId: string,
    versionId: string,
  ): boolean {
    return (
      this.db
        .prepare('SELECT id, heads FROM story_branches WHERE project_id = ?')
        .all(projectId) as {
        id: string;
        heads: string;
      }[]
    ).some(
      (r) => r.id !== branchId && Object.values(parseJson<Heads>(r.heads, {})).includes(versionId),
    );
  }

  // ---------- 大纲 ----------
  outline(projectId: string): OutlineDTO {
    const b = this.branch(projectId);
    if (!b.outline_version_id) return { version_id: null, data: outlineSchema.parse({}) };
    const r = this.db
      .prepare('SELECT data FROM outline_versions WHERE id = ?')
      .get(b.outline_version_id) as { data: string } | undefined;
    return { version_id: b.outline_version_id, data: outlineSchema.parse(parseJson(r?.data, {})) };
  }

  saveOutline(projectId: string, input: unknown): OutlineDTO {
    const data: Outline = outlineSchema.parse(input);
    const b = this.branch(projectId);
    const id = newId();
    this.tx(() => {
      this.db
        .prepare(
          'INSERT INTO outline_versions (id, project_id, parent_id, data, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, projectId, b.outline_version_id, JSON.stringify(data), now());
      this.db.prepare('UPDATE story_branches SET outline_version_id=? WHERE id=?').run(id, b.id);
    });
    this.touch(projectId);
    return this.outline(projectId);
  }

  // ---------- 节拍 ----------
  beats(projectId: string, chapterId: string): BeatPlanDTO {
    const b = this.branch(projectId);
    const r = this.db
      .prepare('SELECT beats, confirmed FROM beat_plans WHERE chapter_id = ? AND branch_id = ?')
      .get(chapterId, b.id) as { beats: string; confirmed: number } | undefined;
    return {
      chapter_id: chapterId,
      beats: beatsSchema.parse(parseJson(r?.beats, [])),
      confirmed: r?.confirmed === 1,
    };
  }

  saveBeats(projectId: string, chapterId: string, input: unknown): BeatPlanDTO {
    this.chapter(projectId, chapterId);
    const p = z.object({ beats: beatsSchema, confirmed: z.boolean().default(false) }).parse(input);
    const beats = p.beats.map((bt) => ({ ...bt, id: bt.id ?? newId() }));
    const b = this.branch(projectId);
    const t = now();
    this.db
      .prepare(
        `INSERT INTO beat_plans (id, chapter_id, branch_id, beats, confirmed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(chapter_id, branch_id) DO UPDATE SET beats=excluded.beats, confirmed=excluded.confirmed, updated_at=excluded.updated_at`,
      )
      .run(newId(), chapterId, b.id, JSON.stringify(beats), p.confirmed ? 1 : 0, t, t);
    const ch = this.chapter(projectId, chapterId);
    if (ch.status === 'empty') this.setChapterStatus(projectId, chapterId, 'planning');
    this.touch(projectId);
    return this.beats(projectId, chapterId);
  }

  effectivePace(projectId: string, chapterId: string | null | undefined): WritingPace {
    const p = this.get(projectId);
    if (!chapterId) return p.default_pace;
    return this.chapter(projectId, chapterId).pace ?? p.default_pace;
  }

  private tx(fn: () => void) {
    this.db.exec('BEGIN');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
