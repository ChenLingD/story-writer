import { contentHash } from './summaries.ts';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  MapCommentDTO,
  MapCompareDTO,
  MapView,
  StoryEdgeDTO,
  StoryMapDTO,
  StoryNodeDTO,
} from '@sw/shared';
import {
  storyEdgeInputSchema,
  storyEdgeKindSchema,
  storyNodeInputSchema,
  storyNodeKindSchema,
} from '@sw/shared';
import { z } from 'zod';
import { HttpError, newId, notFound, now, parseJson } from '../db/util.ts';
import type { ProjectRepo } from './projects.ts';

interface NodeRow {
  id: string;
  project_id: string;
  branch_id: string;
  origin_id: string | null;
  kind: StoryNodeDTO['kind'];
  title: string;
  description: string;
  chapter_id: string | null;
  anchor: string | null;
  story_time: string;
  story_time_sort: number | null;
  character_ids: string;
  importance: number;
  plotline: string;
  source: StoryNodeDTO['source'];
  status: StoryNodeDTO['status'];
  pending: string | null;
  reason: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
}

interface EdgeRow {
  id: string;
  project_id: string;
  branch_id: string;
  origin_id: string | null;
  from_node_id: string;
  to_node_id: string;
  kind: StoryEdgeDTO['kind'];
  label: string;
  source: StoryEdgeDTO['source'];
  status: StoryEdgeDTO['status'];
  reason: string;
  created_at: string;
}

/** 节点里参与"是否改变"判断的字段 */
const _HASH_FIELDS = [
  'kind',
  'title',
  'description',
  'chapter_id',
  'story_time',
  'character_ids',
  'plotline',
] as const;

function hashOf(n: Pick<NodeRow, (typeof _HASH_FIELDS)[number]>): string {
  const ids = [...parseJson<string[]>(n.character_ids, [])].sort();
  return crypto
    .createHash('sha1')
    .update(
      JSON.stringify([n.kind, n.title, n.description, n.chapter_id, n.story_time, ids, n.plotline]),
    )
    .digest('hex');
}

/** 修改时只取传了的字段（zod v4 的 partial 仍会填默认值，所以单独定义） */
const nodePatchSchema = z
  .object({
    kind: storyNodeKindSchema,
    title: z.string().trim().min(1, '请填写事件标题'),
    description: z.string(),
    chapter_id: z.string().nullable(),
    anchor: z.object({ quote: z.string() }).nullable(),
    story_time: z.string(),
    story_time_sort: z.number().nullable(),
    character_ids: z.array(z.string()),
    importance: z.number().int().min(1).max(3),
    plotline: z.string(),
  })
  .partial();
const edgePatchSchema = z.object({ kind: storyEdgeKindSchema, label: z.string() }).partial();

/** 故事图（FR-17）：按当前故事线读写 */
export class StoryMapRepo {
  constructor(
    private db: DatabaseSync,
    private projects: ProjectRepo,
  ) {}

  private branchId(projectId: string) {
    return this.projects.branch(projectId).id;
  }

  private nodeRow(projectId: string, id: string): NodeRow {
    const r = this.db
      .prepare('SELECT * FROM story_nodes WHERE id=? AND branch_id=?')
      .get(id, this.branchId(projectId)) as NodeRow | undefined;
    return r ?? notFound('节点');
  }

  private edgeRow(projectId: string, id: string): EdgeRow {
    const r = this.db
      .prepare('SELECT * FROM story_edges WHERE id=? AND branch_id=?')
      .get(id, this.branchId(projectId)) as EdgeRow | undefined;
    return r ?? notFound('连线');
  }

  private openComments(branchId: string): Map<string, number> {
    return new Map(
      (
        this.db
          .prepare(
            'SELECT target_id, COUNT(*) AS n FROM map_comments WHERE branch_id=? AND resolved=0 GROUP BY target_id',
          )
          .all(branchId) as { target_id: string; n: number }[]
      ).map((r) => [r.target_id, r.n]),
    );
  }

  private nodeDTO(r: NodeRow, comments: Map<string, number>): StoryNodeDTO {
    return {
      id: r.id,
      origin_id: r.origin_id,
      kind: r.kind,
      title: r.title,
      description: r.description,
      chapter_id: r.chapter_id,
      anchor: parseJson<{ quote: string } | null>(r.anchor, null),
      story_time: r.story_time,
      story_time_sort: r.story_time_sort,
      character_ids: parseJson<string[]>(r.character_ids, []),
      importance: r.importance,
      plotline: r.plotline,
      source: r.source,
      status: r.status,
      pending: parseJson<StoryNodeDTO['pending']>(r.pending, null),
      reason: r.reason,
      open_comments: comments.get(r.id) ?? 0,
      updated_at: r.updated_at,
    };
  }

  private edgeDTO(r: EdgeRow, comments: Map<string, number>): StoryEdgeDTO {
    return {
      id: r.id,
      from_node_id: r.from_node_id,
      to_node_id: r.to_node_id,
      kind: r.kind,
      label: r.label,
      source: r.source,
      status: r.status,
      reason: r.reason,
      open_comments: comments.get(r.id) ?? 0,
    };
  }

  nodes(projectId: string, opts: { includeProposed?: boolean } = {}): StoryNodeDTO[] {
    const b = this.branchId(projectId);
    const comments = this.openComments(b);
    return (
      this.db
        .prepare('SELECT * FROM story_nodes WHERE branch_id=? ORDER BY created_at, id')
        .all(b) as unknown as NodeRow[]
    )
      .filter((r) => opts.includeProposed !== false || r.status === 'active')
      .map((r) => this.nodeDTO(r, comments));
  }

  edges(projectId: string): StoryEdgeDTO[] {
    const b = this.branchId(projectId);
    const comments = this.openComments(b);
    return (
      this.db
        .prepare('SELECT * FROM story_edges WHERE branch_id=? ORDER BY created_at, id')
        .all(b) as unknown as EdgeRow[]
    ).map((r) => this.edgeDTO(r, comments));
  }

  node(projectId: string, id: string): StoryNodeDTO {
    return this.nodeDTO(this.nodeRow(projectId, id), this.openComments(this.branchId(projectId)));
  }

  map(projectId: string): StoryMapDTO {
    const branch = this.projects.branch(projectId);
    const layouts: StoryMapDTO['layouts'] = { narrative: {}, story_time: {} };
    for (const r of this.db
      .prepare('SELECT * FROM node_layouts WHERE branch_id=?')
      .all(branch.id) as { node_id: string; view: MapView; x: number; y: number; pinned: number }[])
      layouts[r.view][r.node_id] = { x: r.x, y: r.y, pinned: !!r.pinned };
    const b = this.projects.branches(projectId).find((x) => x.current)!;
    const fork =
      b.parent_name && b.fork_point
        ? {
            parent_name: b.parent_name,
            chapter_id: b.fork_point.chapter_id,
            chapter_title: b.fork_point.chapter_title,
          }
        : b.parent_name
          ? { parent_name: b.parent_name, chapter_id: null, chapter_title: '' }
          : null;
    const extracted = new Map(
      (
        this.db
          .prepare('SELECT chapter_id, content_hash FROM map_extractions WHERE branch_id=?')
          .all(branch.id) as { chapter_id: string; content_hash: string }[]
      ).map((r) => [r.chapter_id, r.content_hash]),
    );
    const chapters = this.projects.chapters(projectId);
    return {
      branch_id: branch.id,
      nodes: this.nodes(projectId),
      edges: this.edges(projectId),
      layouts,
      fork,
      unextracted_chapter_ids: chapters
        .filter((c) => c.status === 'final' && !extracted.has(c.id))
        .map((c) => c.id),
      stale_chapter_ids: chapters
        .filter((c) => {
          const hash = extracted.get(c.id);
          const text = hash ? (this.projects.headVersion(projectId, c.id)?.content ?? '') : '';
          return !!text.trim() && contentHash(text) !== hash;
        })
        .map((c) => c.id),
    };
  }

  // ---------- 节点 ----------
  createNode(
    projectId: string,
    input: unknown,
    opts: { source?: 'manual' | 'ai'; status?: 'active' | 'proposed'; reason?: string } = {},
  ): StoryNodeDTO {
    const p = storyNodeInputSchema.parse(input);
    if (p.chapter_id) this.projects.chapter(projectId, p.chapter_id);
    const id = newId();
    const t = now();
    const row = { ...p, character_ids: JSON.stringify(p.character_ids) };
    this.db
      .prepare(
        `INSERT INTO story_nodes (id, project_id, branch_id, kind, title, description, chapter_id, anchor, story_time, story_time_sort,
           character_ids, importance, plotline, source, status, reason, content_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        projectId,
        this.branchId(projectId),
        p.kind,
        p.title,
        p.description,
        p.chapter_id,
        p.anchor ? JSON.stringify(p.anchor) : null,
        p.story_time,
        p.story_time_sort,
        row.character_ids,
        p.importance,
        p.plotline,
        opts.source ?? 'manual',
        opts.status ?? 'active',
        opts.reason ?? '',
        hashOf(row),
        t,
        t,
      );
    return this.node(projectId, id);
  }

  updateNode(projectId: string, id: string, input: unknown): StoryNodeDTO {
    const cur = this.nodeRow(projectId, id);
    const p = nodePatchSchema.parse(input);
    if (p.chapter_id) this.projects.chapter(projectId, p.chapter_id);
    const next: NodeRow = {
      ...cur,
      ...(p.kind !== undefined && { kind: p.kind }),
      ...(p.title !== undefined && { title: p.title }),
      ...(p.description !== undefined && { description: p.description }),
      ...(p.chapter_id !== undefined && { chapter_id: p.chapter_id }),
      ...(p.anchor !== undefined && { anchor: p.anchor ? JSON.stringify(p.anchor) : null }),
      ...(p.story_time !== undefined && { story_time: p.story_time }),
      ...(p.story_time_sort !== undefined && { story_time_sort: p.story_time_sort }),
      ...(p.character_ids !== undefined && { character_ids: JSON.stringify(p.character_ids) }),
      ...(p.importance !== undefined && { importance: p.importance }),
      ...(p.plotline !== undefined && { plotline: p.plotline }),
    };
    this.db
      .prepare(
        `UPDATE story_nodes SET kind=?, title=?, description=?, chapter_id=?, anchor=?, story_time=?, story_time_sort=?,
           character_ids=?, importance=?, plotline=?, content_hash=?, updated_at=? WHERE id=?`,
      )
      .run(
        next.kind,
        next.title,
        next.description,
        next.chapter_id,
        next.anchor,
        next.story_time,
        next.story_time_sort,
        next.character_ids,
        next.importance,
        next.plotline,
        hashOf(next),
        now(),
        id,
      );
    return this.node(projectId, id);
  }

  deleteNode(projectId: string, id: string) {
    this.nodeRow(projectId, id);
    this.db.prepare('DELETE FROM story_nodes WHERE id=?').run(id);
    this.db.prepare('DELETE FROM map_comments WHERE target_id=?').run(id);
  }

  /** 接受 AI 建议的新节点 */
  acceptNode(projectId: string, id: string, edited?: unknown): StoryNodeDTO {
    const r = this.nodeRow(projectId, id);
    if (r.status !== 'proposed') throw new HttpError(409, '这个节点已经在图上了');
    if (edited) this.updateNode(projectId, id, edited);
    this.db.prepare(`UPDATE story_nodes SET status='active' WHERE id=?`).run(id);
    return this.node(projectId, id);
  }

  /** 对已有节点的修改建议 */
  setPending(projectId: string, id: string, pending: StoryNodeDTO['pending']) {
    this.nodeRow(projectId, id);
    this.db
      .prepare('UPDATE story_nodes SET pending=? WHERE id=?')
      .run(pending ? JSON.stringify(pending) : null, id);
  }

  /** 接受修改建议（可以先改过）；处理完成，节点上的批注标记为已解决 */
  acceptPending(projectId: string, id: string, edited?: Record<string, unknown>): StoryNodeDTO {
    const r = this.nodeRow(projectId, id);
    const pending = parseJson<Record<string, unknown> | null>(r.pending, null);
    if (!pending) throw new HttpError(409, '这个节点没有待确认的修改');
    const { note: _note, ...fields } = edited ?? pending;
    void _note;
    this.updateNode(projectId, id, fields);
    this.setPending(projectId, id, null);
    this.db.prepare('UPDATE map_comments SET resolved=1 WHERE target_id=?').run(id);
    return this.node(projectId, id);
  }

  // ---------- 连线 ----------
  createEdge(
    projectId: string,
    input: unknown,
    opts: { source?: 'manual' | 'ai'; status?: 'active' | 'proposed'; reason?: string } = {},
  ): StoryEdgeDTO {
    const p = storyEdgeInputSchema.parse(input);
    if (p.from_node_id === p.to_node_id) throw new HttpError(422, '连线的两端不能是同一个节点');
    this.nodeRow(projectId, p.from_node_id);
    this.nodeRow(projectId, p.to_node_id);
    const b = this.branchId(projectId);
    const dup = this.db
      .prepare(
        'SELECT id FROM story_edges WHERE branch_id=? AND from_node_id=? AND to_node_id=? AND kind=?',
      )
      .get(b, p.from_node_id, p.to_node_id, p.kind) as { id: string } | undefined;
    if (dup) return this.edge(projectId, dup.id);
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO story_edges (id, project_id, branch_id, from_node_id, to_node_id, kind, label, source, status, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        projectId,
        b,
        p.from_node_id,
        p.to_node_id,
        p.kind,
        p.label,
        opts.source ?? 'manual',
        opts.status ?? 'active',
        opts.reason ?? '',
        now(),
      );
    return this.edge(projectId, id);
  }

  edge(projectId: string, id: string): StoryEdgeDTO {
    return this.edgeDTO(this.edgeRow(projectId, id), this.openComments(this.branchId(projectId)));
  }

  updateEdge(projectId: string, id: string, input: unknown): StoryEdgeDTO {
    const cur = this.edgeRow(projectId, id);
    const p = edgePatchSchema.parse(input);
    this.db
      .prepare('UPDATE story_edges SET kind=?, label=? WHERE id=?')
      .run(p.kind ?? cur.kind, p.label ?? cur.label, id);
    return this.edge(projectId, id);
  }

  deleteEdge(projectId: string, id: string) {
    this.edgeRow(projectId, id);
    this.db.prepare('DELETE FROM story_edges WHERE id=?').run(id);
    this.db.prepare('DELETE FROM map_comments WHERE target_id=?').run(id);
  }

  /** proposed → active；remove → 删除 */
  acceptEdge(projectId: string, id: string) {
    const r = this.edgeRow(projectId, id);
    this.db.prepare('UPDATE map_comments SET resolved=1 WHERE target_id=?').run(id);
    if (r.status === 'remove') return this.deleteEdge(projectId, id);
    this.db.prepare(`UPDATE story_edges SET status='active' WHERE id=?`).run(id);
  }

  /** proposed → 删除；remove → 保留 */
  rejectEdge(projectId: string, id: string) {
    const r = this.edgeRow(projectId, id);
    this.db.prepare('UPDATE map_comments SET resolved=1 WHERE target_id=?').run(id);
    if (r.status === 'proposed') return this.deleteEdge(projectId, id);
    this.db.prepare(`UPDATE story_edges SET status='active', reason='' WHERE id=?`).run(id);
  }

  markEdgeRemove(projectId: string, id: string, reason: string) {
    this.edgeRow(projectId, id);
    this.db
      .prepare(`UPDATE story_edges SET status='remove', reason=? WHERE id=? AND status='active'`)
      .run(reason, id);
  }

  // ---------- 布局 ----------
  saveLayout(
    projectId: string,
    view: MapView,
    positions: { node_id: string; x: number; y: number; pinned?: boolean }[],
  ) {
    const b = this.branchId(projectId);
    for (const p of positions)
      this.db
        .prepare(
          `INSERT INTO node_layouts (branch_id, node_id, view, x, y, pinned) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(branch_id, node_id, view) DO UPDATE SET x=excluded.x, y=excluded.y, pinned=excluded.pinned`,
        )
        .run(b, p.node_id, view, p.x, p.y, p.pinned === false ? 0 : 1);
  }

  /** 重新自动排版：清掉这个视图里所有保存的位置 */
  resetLayout(projectId: string, view: MapView) {
    this.db
      .prepare('DELETE FROM node_layouts WHERE branch_id=? AND view=?')
      .run(this.branchId(projectId), view);
  }

  // ---------- 批注 ----------
  comments(projectId: string, targetId: string): MapCommentDTO[] {
    return (
      this.db
        .prepare('SELECT * FROM map_comments WHERE branch_id=? AND target_id=? ORDER BY created_at')
        .all(this.branchId(projectId), targetId) as unknown as (Omit<MapCommentDTO, 'resolved'> & {
        resolved: number;
      })[]
    ).map((r) => ({ ...r, resolved: !!r.resolved }));
  }

  addComment(projectId: string, kind: 'node' | 'edge', targetId: string, text: string) {
    if (kind === 'node') this.nodeRow(projectId, targetId);
    else this.edgeRow(projectId, targetId);
    if (!text.trim()) throw new HttpError(422, '批注不能为空');
    this.db
      .prepare(
        'INSERT INTO map_comments (id, branch_id, target_kind, target_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(newId(), this.branchId(projectId), kind, targetId, text.trim(), now());
    return this.comments(projectId, targetId);
  }

  setCommentResolved(projectId: string, commentId: string, resolved: boolean) {
    const r = this.db
      .prepare('SELECT target_id FROM map_comments WHERE id=? AND branch_id=?')
      .get(commentId, this.branchId(projectId)) as { target_id: string } | undefined;
    if (!r) notFound('批注');
    this.db
      .prepare('UPDATE map_comments SET resolved=? WHERE id=?')
      .run(resolved ? 1 : 0, commentId);
    return this.comments(projectId, r.target_id);
  }

  deleteComment(projectId: string, commentId: string) {
    this.db
      .prepare('DELETE FROM map_comments WHERE id=? AND branch_id=?')
      .run(commentId, this.branchId(projectId));
  }

  /** 带未解决批注的节点和连线 */
  commented(
    projectId: string,
  ): { target_kind: 'node' | 'edge'; target_id: string; texts: string[] }[] {
    const rows = this.db
      .prepare(
        'SELECT target_kind, target_id, text FROM map_comments WHERE branch_id=? AND resolved=0 ORDER BY created_at',
      )
      .all(this.branchId(projectId)) as {
      target_kind: 'node' | 'edge';
      target_id: string;
      text: string;
    }[];
    const m = new Map<
      string,
      { target_kind: 'node' | 'edge'; target_id: string; texts: string[] }
    >();
    for (const r of rows) {
      const cur = m.get(r.target_id) ?? {
        target_kind: r.target_kind,
        target_id: r.target_id,
        texts: [],
      };
      cur.texts.push(r.text);
      m.set(r.target_id, cur);
    }
    return [...m.values()];
  }

  // ---------- 提取记录 ----------
  extractedHash(projectId: string, chapterId: string): string | null {
    const r = this.db
      .prepare('SELECT content_hash FROM map_extractions WHERE branch_id=? AND chapter_id=?')
      .get(this.branchId(projectId), chapterId) as { content_hash: string } | undefined;
    return r?.content_hash ?? null;
  }

  markExtracted(projectId: string, chapterId: string, hash: string) {
    this.db
      .prepare(
        `INSERT INTO map_extractions (branch_id, chapter_id, content_hash, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(branch_id, chapter_id) DO UPDATE SET content_hash=excluded.content_hash, created_at=excluded.created_at`,
      )
      .run(this.branchId(projectId), chapterId, hash, now());
  }

  // ---------- 分支 ----------
  /** fork：复制节点、连线、布局、批注、提取记录；新记录的 origin_id 指回最初的记录 */
  copyBranch(fromBranchId: string, toBranchId: string) {
    const ids = new Map<string, string>();
    for (const r of this.db
      .prepare('SELECT * FROM story_nodes WHERE branch_id=?')
      .all(fromBranchId) as unknown as NodeRow[]) {
      const id = newId();
      ids.set(r.id, id);
      this.db
        .prepare(
          `INSERT INTO story_nodes (id, project_id, branch_id, origin_id, kind, title, description, chapter_id, anchor, story_time,
             story_time_sort, character_ids, importance, plotline, source, status, pending, reason, content_hash, created_at, updated_at)
           SELECT ?, project_id, ?, ?, kind, title, description, chapter_id, anchor, story_time,
             story_time_sort, character_ids, importance, plotline, source, status, pending, reason, content_hash, created_at, updated_at
           FROM story_nodes WHERE id=?`,
        )
        .run(id, toBranchId, r.origin_id ?? r.id, r.id);
    }
    for (const r of this.db
      .prepare('SELECT * FROM story_edges WHERE branch_id=?')
      .all(fromBranchId) as unknown as EdgeRow[]) {
      const id = newId();
      ids.set(r.id, id);
      this.db
        .prepare(
          `INSERT INTO story_edges (id, project_id, branch_id, origin_id, from_node_id, to_node_id, kind, label, source, status, reason, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          r.project_id,
          toBranchId,
          r.origin_id ?? r.id,
          ids.get(r.from_node_id)!,
          ids.get(r.to_node_id)!,
          r.kind,
          r.label,
          r.source,
          r.status,
          r.reason,
          r.created_at,
        );
    }
    for (const r of this.db
      .prepare('SELECT * FROM node_layouts WHERE branch_id=?')
      .all(fromBranchId) as {
      node_id: string;
      view: string;
      x: number;
      y: number;
      pinned: number;
    }[])
      this.db
        .prepare(
          'INSERT INTO node_layouts (branch_id, node_id, view, x, y, pinned) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(toBranchId, ids.get(r.node_id)!, r.view, r.x, r.y, r.pinned);
    for (const r of this.db
      .prepare('SELECT * FROM map_comments WHERE branch_id=?')
      .all(fromBranchId) as unknown as (Omit<MapCommentDTO, 'resolved'> & { resolved: number })[])
      if (ids.has(r.target_id))
        this.db
          .prepare(
            'INSERT INTO map_comments (id, branch_id, target_kind, target_id, text, resolved, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .run(
            newId(),
            toBranchId,
            r.target_kind,
            ids.get(r.target_id)!,
            r.text,
            r.resolved,
            r.created_at,
          );
    this.db
      .prepare(
        `INSERT INTO map_extractions (branch_id, chapter_id, content_hash, created_at)
         SELECT ?, chapter_id, content_hash, created_at FROM map_extractions WHERE branch_id=?`,
      )
      .run(toBranchId, fromBranchId);
  }

  /** 和另一条线对比：按 origin 配对；内容哈希不同为"改变" */
  compare(projectId: string, otherBranchId: string): MapCompareDTO {
    const other = this.projects.branches(projectId).find((b) => b.id === otherBranchId);
    if (!other) notFound('故事线');
    const key = (r: { id: string; origin_id: string | null }) => r.origin_id ?? r.id;
    const mine = this.db
      .prepare(`SELECT * FROM story_nodes WHERE branch_id=? AND status='active'`)
      .all(this.branchId(projectId)) as unknown as NodeRow[];
    const theirs = this.db
      .prepare(`SELECT * FROM story_nodes WHERE branch_id=? AND status='active'`)
      .all(otherBranchId) as unknown as NodeRow[];
    const theirByKey = new Map(theirs.map((r) => [key(r), r]));
    const mineKeys = new Set(mine.map(key));
    const added: string[] = [];
    const changed: MapCompareDTO['changed'] = [];
    for (const r of mine) {
      const t = theirByKey.get(key(r));
      if (!t) added.push(r.id);
      else if (t.content_hash !== r.content_hash)
        changed.push({ id: r.id, before: { title: t.title, description: t.description } });
    }
    const comments = new Map<string, number>();
    return {
      with_branch: { id: other.id, name: other.name },
      added,
      changed,
      removed: theirs.filter((r) => !mineKeys.has(key(r))).map((r) => this.nodeDTO(r, comments)),
    };
  }
}
