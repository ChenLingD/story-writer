import type { DatabaseSync } from 'node:sqlite';
import type {
  BeatPlanDTO,
  BranchDTO,
  ChapterDraftDTO,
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
  wordTargetSchema,
  writingPaceSchema,
} from '@sw/shared';
import { z } from 'zod';
import { HttpError, newId, notFound, now, parseJson, presentOnly } from '../db/util.ts';
import { DraftsRepo, startsNewDraft } from './drafts.ts';

/** 同一"手动版本"可持续合并的时间窗口（ADR-0003） */
const MANUAL_MERGE_WINDOW_MS = 10 * 60 * 1000;

type Heads = Record<string, string | null>;

interface BranchRow {
  id: string;
  project_id: string;
  name: string;
  parent_branch_id: string | null;
  heads: string;
  outline_version_id: string | null;
  fork_point: string | null;
  chapter_status: string;
  redo: string;
  created_at: string;
}

/** 撤销 / 重做时显示的一步 */
export type StepInfo = Pick<
  ChapterVersionDTO,
  'id' | 'source' | 'note' | 'word_count' | 'created_at' | 'updated_at'
>;

/** 正文变化的钩子（修改影响分析用，见 ImpactRepo） */
export interface ContentHooks {
  allowMerge?(projectId: string, branchId: string, chapterId: string): boolean;
  changed?(projectId: string, branchId: string, chapterId: string, prevHeadId: string | null): void;
}

/** 写入正文时怎么归稿；都不填就按来源判断 */
export interface DraftChoice {
  /** 归到指定的一稿 */
  id?: string;
  /** 整章换了写法：新的一稿 */
  whole?: boolean;
  /** 内容相同也要存成单独的版本 */
  copy?: boolean;
  /** 作者提的要求，记在新的一稿上 */
  request?: string;
}

export class ProjectRepo {
  hooks: ContentHooks = {};
  private drafts: DraftsRepo;
  constructor(private db: DatabaseSync) {
    this.drafts = new DraftsRepo(db);
  }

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
          `INSERT INTO projects (id, title, description, default_pace, custom_system_prompt, target_words, chapter_words, length_unit, current_branch_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          p.title,
          p.description,
          p.default_pace,
          p.custom_system_prompt,
          p.target_words,
          p.chapter_words,
          p.length_unit,
          branchId,
          t,
          t,
        );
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
        `UPDATE projects SET title=?, description=?, default_pace=?, custom_system_prompt=?, target_words=?, chapter_words=?, length_unit=?, updated_at=? WHERE id=?`,
      )
      .run(
        p.title ?? cur.title,
        p.description ?? cur.description,
        p.default_pace ?? cur.default_pace,
        p.custom_system_prompt ?? cur.custom_system_prompt,
        p.target_words === undefined ? cur.target_words : p.target_words,
        p.chapter_words === undefined ? cur.chapter_words : p.chapter_words,
        p.length_unit ?? cur.length_unit,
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

  private statuses(b: BranchRow): Record<string, ChapterStatus> {
    return parseJson<Record<string, ChapterStatus>>(b.chapter_status, {});
  }

  /** 章节状态按故事线保存 */
  private setStatus(projectId: string, chapterId: string, status: ChapterStatus) {
    const b = this.branch(projectId);
    this.db
      .prepare('UPDATE story_branches SET chapter_status=? WHERE id=?')
      .run(JSON.stringify({ ...this.statuses(b), [chapterId]: status }), b.id);
  }

  private setHeads(branchId: string, heads: Heads) {
    this.db
      .prepare('UPDATE story_branches SET heads=? WHERE id=?')
      .run(JSON.stringify(heads), branchId);
  }

  branches(projectId: string): BranchDTO[] {
    const p = this.get(projectId);
    const rows = this.db
      .prepare('SELECT * FROM story_branches WHERE project_id = ? ORDER BY created_at')
      .all(projectId) as unknown as BranchRow[];
    const names = new Map(rows.map((r) => [r.id, r.name]));
    return rows.map((r) => {
      const heads = this.heads(r);
      const ids = Object.values(heads).filter((v): v is string => !!v);
      const wc = ids.length
        ? (
            this.db
              .prepare(
                `SELECT COALESCE(SUM(word_count), 0) AS n FROM chapter_versions WHERE id IN (${ids.map(() => '?').join(',')})`,
              )
              .get(...ids) as { n: number }
          ).n
        : 0;
      return {
        id: r.id,
        name: r.name,
        parent_branch_id: r.parent_branch_id,
        parent_name: r.parent_branch_id ? (names.get(r.parent_branch_id) ?? null) : null,
        fork_point: parseJson<BranchDTO['fork_point']>(r.fork_point, null),
        created_at: r.created_at,
        current: r.id === p.current_branch_id,
        chapter_count: Object.keys(heads).length,
        word_count: wc,
      };
    });
  }

  private branchRow(projectId: string, branchId: string): BranchRow {
    const r = this.db
      .prepare('SELECT * FROM story_branches WHERE id = ? AND project_id = ?')
      .get(branchId, projectId) as BranchRow | undefined;
    return r ?? notFound('故事线');
  }

  /**
   * 从当前故事线分出一条新线：复制章节版本指针、章节状态、大纲版本、节拍、摘要。
   * 版本内容本身是共享的（写时才产生新版本），所以复制很轻。返回新线 id（已切换过去）。
   */
  forkBranch(projectId: string, input: { name?: string; chapter_id?: string | null }): string {
    const b = this.branch(projectId);
    const name = input.name?.trim() || `${b.name} 的分支`;
    const chapter = input.chapter_id
      ? this.chapters(projectId).find((c) => c.id === input.chapter_id)
      : undefined;
    const id = newId();
    const t = now();
    this.tx(() => {
      this.db
        .prepare(
          `INSERT INTO story_branches (id, project_id, name, parent_branch_id, heads, outline_version_id, fork_point, chapter_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          projectId,
          name,
          b.id,
          b.heads,
          b.outline_version_id,
          JSON.stringify(chapter ? { chapter_id: chapter.id, chapter_title: chapter.title } : null),
          b.chapter_status,
          t,
        );
      for (const r of this.db.prepare('SELECT * FROM beat_plans WHERE branch_id = ?').all(b.id) as {
        chapter_id: string;
        beats: string;
        confirmed: number;
        progress: number;
      }[])
        this.db
          .prepare(
            `INSERT INTO beat_plans (id, chapter_id, branch_id, beats, confirmed, progress, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(newId(), r.chapter_id, id, r.beats, r.confirmed, r.progress, t, t);
      for (const r of this.db
        .prepare('SELECT * FROM chapter_summaries WHERE branch_id = ?')
        .all(b.id) as {
        chapter_id: string;
        chapter_version_id: string | null;
        content_hash: string;
        summary: string;
        model: string | null;
        locked: number;
      }[])
        this.db
          .prepare(
            `INSERT INTO chapter_summaries (id, chapter_id, branch_id, chapter_version_id, content_hash, summary, model, locked, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            newId(),
            r.chapter_id,
            id,
            r.chapter_version_id,
            r.content_hash,
            r.summary,
            r.model,
            r.locked,
            t,
            t,
          );
      this.db.prepare('UPDATE projects SET current_branch_id=? WHERE id=?').run(id, projectId);
    });
    this.touch(projectId);
    return id;
  }

  switchBranch(projectId: string, branchId: string) {
    this.branchRow(projectId, branchId);
    this.db.prepare('UPDATE projects SET current_branch_id=? WHERE id=?').run(branchId, projectId);
    this.touch(projectId);
  }

  renameBranch(projectId: string, branchId: string, name: string) {
    this.branchRow(projectId, branchId);
    if (!name.trim()) throw new HttpError(422, '请填写故事线名称');
    this.db.prepare('UPDATE story_branches SET name=? WHERE id=?').run(name.trim(), branchId);
  }

  /** 删除故事线：不能删当前线和唯一的线；只属于这条线的章节一起删除 */
  deleteBranch(projectId: string, branchId: string) {
    const b = this.branchRow(projectId, branchId);
    if (this.get(projectId).current_branch_id === branchId)
      throw new HttpError(409, '不能删除正在使用的故事线，请先切换到别的线');
    const own = Object.keys(this.heads(b));
    this.tx(() => {
      // 子线改挂到被删线的父线上
      this.db
        .prepare('UPDATE story_branches SET parent_branch_id=? WHERE parent_branch_id=?')
        .run(b.parent_branch_id, branchId);
      this.db.prepare('DELETE FROM story_branches WHERE id=?').run(branchId);
      const used = new Set(
        (
          this.db
            .prepare('SELECT heads FROM story_branches WHERE project_id = ?')
            .all(projectId) as { heads: string }[]
        ).flatMap((r) => Object.keys(parseJson<Heads>(r.heads, {}))),
      );
      for (const cid of own)
        if (!used.has(cid)) this.db.prepare('DELETE FROM chapters WHERE id=?').run(cid);
    });
    this.touch(projectId);
  }

  /** 每个版本是哪些故事线的当前版本（版本历史里标注） */
  versionBranches(projectId: string): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const r of this.db
      .prepare('SELECT name, heads FROM story_branches WHERE project_id = ? ORDER BY created_at')
      .all(projectId) as { name: string; heads: string }[])
      for (const v of Object.values(parseJson<Heads>(r.heads, {})))
        if (v) out.set(v, [...(out.get(v) ?? []), r.name]);
    return out;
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
    const statuses = this.statuses(b);
    return rows
      .filter((r) => r.id in heads)
      .map((r) => ({
        id: r.id,
        order_index: r.order_index,
        title: r.title,
        status: statuses[r.id] ?? r.status,
        pace: r.pace,
        head_version_id: heads[r.id] ?? null,
        word_count: r.wc ?? 0,
        target_words: r.target_words ?? null,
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
        target_words: wordTargetSchema,
        order_index: z.number(),
      })
      .partial()
      .parse(input);
    this.db
      .prepare('UPDATE chapters SET title=?, pace=?, target_words=?, order_index=? WHERE id=?')
      .run(
        p.title ?? cur.title,
        p.pace === undefined ? cur.pace : p.pace,
        p.target_words === undefined ? cur.target_words : p.target_words,
        p.order_index ?? cur.order_index,
        chapterId,
      );
    if (p.status && p.status !== cur.status) this.setStatus(projectId, chapterId, p.status);
    this.touch(projectId);
    return this.chapter(projectId, chapterId);
  }

  setChapterStatus(projectId: string, chapterId: string, status: ChapterStatus) {
    this.setStatus(projectId, chapterId, status);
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
    draft: DraftChoice = {},
  ): ChapterVersionDTO {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    if (!(chapterId in heads)) notFound('章节');
    const headId = heads[chapterId] ?? null;
    const head = headId ? this.version(headId) : null;
    const t = now();
    const wc = countWords(content);

    if (head && head.content === content && !draft.copy) return head;
    this.drafts.ensure(chapterId);

    if (
      source === 'manual' &&
      head?.source === 'manual' &&
      Date.now() - Date.parse(head.created_at) < MANUAL_MERGE_WINDOW_MS &&
      !this.versionSharedWithOtherBranch(projectId, b.id, head.id) &&
      !this.hasChildren(head.id) &&
      (this.hooks.allowMerge?.(projectId, b.id, chapterId) ?? true)
    ) {
      this.setRedo(b, chapterId, []);
      this.db
        .prepare('UPDATE chapter_versions SET content=?, word_count=?, updated_at=? WHERE id=?')
        .run(content, wc, t, head.id);
      this.touch(projectId);
      this.hooks.changed?.(projectId, b.id, chapterId, head.id);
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
      const current = this.drafts.draftOf(headId);
      const fresh =
        draft.copy || draft.whole || startsNewDraft(source, content, head?.content ?? '');
      this.drafts.assign(
        id,
        draft.id ?? (current && !fresh ? current : this.drafts.create(chapterId, t, draft.request)),
      );
      this.setHeads(b.id, { ...heads, [chapterId]: id });
      this.setRedo(b, chapterId, []);
      const status = this.chapter(projectId, chapterId).status;
      // 定稿后整章换成了新写的内容：旧的定稿不再成立，退回草稿等作者重新确认
      const replaced = source === 'ai' && status === 'final' && !!head?.content;
      if (status === 'empty' || status === 'planning' || replaced)
        this.setStatus(projectId, chapterId, 'draft');
    });
    this.touch(projectId);
    this.hooks.changed?.(projectId, b.id, chapterId, headId);
    return this.version(id);
  }

  // ---------- 撤销 / 重做（像 Word 的 Ctrl+Z / Ctrl+Y） ----------
  private hasChildren(versionId: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM chapter_versions WHERE parent_version_id = ? LIMIT 1')
      .get(versionId);
  }

  private redoStack(b: BranchRow, chapterId: string): string[] {
    return parseJson<Record<string, string[]>>(b.redo, {})[chapterId] ?? [];
  }

  private setRedo(b: BranchRow, chapterId: string, stack: string[]) {
    const all = parseJson<Record<string, string[]>>(b.redo, {});
    if (!stack.length && !all[chapterId]) return;
    if (stack.length) all[chapterId] = stack;
    else delete all[chapterId];
    this.db.prepare('UPDATE story_branches SET redo=? WHERE id=?').run(JSON.stringify(all), b.id);
  }

  private stepInfo(id: string | null | undefined): StepInfo | null {
    if (!id) return null;
    return this.db
      .prepare(
        'SELECT id, source, note, word_count, created_at, updated_at FROM chapter_versions WHERE id = ?',
      )
      .get(id) as unknown as StepInfo | null;
  }

  /** 撤销会撤掉哪一步（当前版本）、重做会回到哪一步 */
  steps(projectId: string, chapterId: string): { undo: StepInfo | null; redo: StepInfo | null } {
    const b = this.branch(projectId);
    const headId = this.heads(b)[chapterId] ?? null;
    const head = headId ? this.version(headId) : null;
    const stack = this.redoStack(b, chapterId);
    return {
      undo: head && head.parent_version_id ? this.stepInfo(head.id) : null,
      redo: this.stepInfo(stack[stack.length - 1]),
    };
  }

  /** 撤销：head 退回上一版本，当前版本进重做栈。返回被撤掉的那一步 */
  undoStep(projectId: string, chapterId: string): { step: StepInfo; head: ChapterVersionDTO } {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    const headId = heads[chapterId];
    const head = headId ? this.version(headId) : null;
    if (!head || !head.parent_version_id)
      throw new HttpError(409, '已经是最早的一步，没有可撤销的了');
    this.tx(() => {
      this.setHeads(b.id, { ...heads, [chapterId]: head.parent_version_id });
      this.setRedo(b, chapterId, [...this.redoStack(b, chapterId), head.id]);
      this.drafts.moveTip(head.parent_version_id);
    });
    this.touch(projectId);
    this.hooks.changed?.(projectId, b.id, chapterId, head.id);
    return { step: this.stepInfo(head.id)!, head: this.version(head.parent_version_id) };
  }

  /** 重做：回到最近撤销掉的那一步 */
  redoStep(projectId: string, chapterId: string): { step: StepInfo; head: ChapterVersionDTO } {
    const b = this.branch(projectId);
    const heads = this.heads(b);
    const stack = this.redoStack(b, chapterId);
    const id = stack[stack.length - 1];
    if (!id) throw new HttpError(409, '没有可重做的了');
    const v = this.version(id);
    if (v.parent_version_id !== (heads[chapterId] ?? null)) {
      this.setRedo(b, chapterId, []);
      throw new HttpError(409, '正文在撤销之后又改过了，不能重做');
    }
    this.tx(() => {
      this.setHeads(b.id, { ...heads, [chapterId]: id });
      this.setRedo(b, chapterId, stack.slice(0, -1));
      this.drafts.moveTip(id);
    });
    this.touch(projectId);
    this.hooks.changed?.(projectId, b.id, chapterId, heads[chapterId] ?? null);
    return { step: this.stepInfo(id)!, head: v };
  }

  restoreVersion(projectId: string, chapterId: string, versionId: string): ChapterVersionDTO {
    const v = this.version(versionId);
    if (v.chapter_id !== chapterId) throw new HttpError(400, '版本不属于该章节');
    this.drafts.ensure(chapterId);
    const id = this.drafts.draftOf(versionId) ?? undefined;
    return this.saveContent(projectId, chapterId, v.content, 'restore', `恢复自 ${v.created_at}`, {
      id,
    });
  }

  // ---------- 多稿 ----------
  draftList(projectId: string, chapterId: string): ChapterDraftDTO[] {
    return this.drafts.list(chapterId, this.chapter(projectId, chapterId).head_version_id);
  }

  private draft(projectId: string, chapterId: string, draftId: string): ChapterDraftDTO {
    return this.draftList(projectId, chapterId).find((d) => d.id === draftId) ?? notFound('这一稿');
  }

  renameDraft(projectId: string, chapterId: string, draftId: string, name: string) {
    this.draft(projectId, chapterId, draftId);
    this.drafts.rename(draftId, name);
  }

  /** 正文换成某一稿；现在这一稿原样留着 */
  useDraft(projectId: string, chapterId: string, draftId: string): ChapterVersionDTO {
    const d = this.draft(projectId, chapterId, draftId);
    const v = this.version(d.version_id);
    if (d.current) return v;
    return this.saveContent(
      projectId,
      chapterId,
      v.content,
      'restore',
      `换成${d.name || `第${d.no}稿`}`,
      { id: d.id, copy: true },
    );
  }

  /** 把现在的正文复制成新的一稿，接着改不影响原来那稿 */
  copyDraft(projectId: string, chapterId: string): ChapterVersionDTO {
    const head = this.headVersion(projectId, chapterId);
    if (!head?.content.trim()) throw new HttpError(422, '这一章还没有正文');
    return this.saveContent(projectId, chapterId, head.content, 'manual', '复制成新的一稿', {
      copy: true,
    });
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
      .prepare(
        'SELECT beats, confirmed, progress, updated_at FROM beat_plans WHERE chapter_id = ? AND branch_id = ?',
      )
      .get(chapterId, b.id) as
      { beats: string; confirmed: number; progress: number; updated_at: string } | undefined;
    const beats = beatsSchema.parse(parseJson(r?.beats, []));
    return {
      chapter_id: chapterId,
      beats,
      confirmed: r?.confirmed === 1,
      progress: Math.min(r?.progress ?? 0, beats.length),
      updated_at: r?.updated_at,
    };
  }

  /** 逐节拍写作：记录写到第几个节拍 */
  setBeatProgress(projectId: string, chapterId: string, progress: number) {
    const b = this.branch(projectId);
    this.db
      .prepare('UPDATE beat_plans SET progress = ? WHERE chapter_id = ? AND branch_id = ?')
      .run(Math.max(0, progress), chapterId, b.id);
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

  /** 这一章的目标字数：单章设置优先，其次项目的每章字数；都没设返回 null */
  chapterTarget(projectId: string, chapterId: string): number | null {
    return (
      this.chapter(projectId, chapterId).target_words ?? this.get(projectId).chapter_words ?? null
    );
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
