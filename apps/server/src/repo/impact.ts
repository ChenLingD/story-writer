import type { DatabaseSync } from 'node:sqlite';
import type {
  BridgeDTO,
  ChangeRecordDTO,
  ConflictDTO,
  ConflictLevels,
  ImpactDTO,
} from '@sw/shared';
import { HttpError, newId, notFound, now, parseJson, runTx } from '../db/util.ts';
import type { ProjectRepo } from './projects.ts';

type ChangeRow = Omit<ChangeRecordDTO, 'changes'> & {
  project_id: string;
  branch_id: string;
  changes: string;
};
type ConflictRow = ConflictDTO & { project_id: string; branch_id: string };
type BridgeRow = BridgeDTO & { project_id: string; branch_id: string };

/**
 * 修改影响（FR-9a）：
 * - 改了前面的章节（后面还有已写的章节）→ 记一条修改记录；检查之前的多次修改合并成一条
 * - 分析后产生冲突，每条冲突可以 改后文 / 圆回来（变成待圆事项）/ 保留 / 撤回修改
 */
export class ImpactRepo {
  /** 撤回修改时会恢复旧版本，此时不要再记一条新的修改 */
  private suppress = false;

  constructor(
    private db: DatabaseSync,
    private projects: ProjectRepo,
  ) {
    // 服务重启时中断的分析：恢复成"未检查"
    db.prepare("UPDATE change_records SET status='unchecked' WHERE status='checking'").run();
  }

  private branchId(projectId: string) {
    return this.projects.branch(projectId).id;
  }

  private toChange(r: ChangeRow): ChangeRecordDTO {
    const { project_id: _p, branch_id: _b, changes, ...rest } = r;
    return { ...rest, changes: parseJson<{ what: string }[]>(changes, []) };
  }
  private toConflict(r: ConflictRow): ConflictDTO {
    const { project_id: _p, branch_id: _b, ...rest } = r;
    return rest;
  }
  private toBridge(r: BridgeRow): BridgeDTO {
    const { project_id: _p, branch_id: _b, ...rest } = r;
    return rest;
  }

  /** 后面有已写章节的一章 */
  private hasLaterText(projectId: string, chapterId: string) {
    const list = this.projects.chapters(projectId);
    const i = list.findIndex((c) => c.id === chapterId);
    return i >= 0 && list.slice(i + 1).some((c) => c.word_count > 0);
  }

  /**
   * 手动编辑能否合并进当前版本（ProjectRepo 的钩子）：前文第一次被改时不合并，
   * 否则"修改前"的内容会被原地覆盖，之后就没法对比改了什么。
   */
  allowMerge(projectId: string, branchId: string, chapterId: string): boolean {
    if (this.suppress) return true;
    const open = this.db
      .prepare(
        "SELECT 1 FROM change_records WHERE branch_id=? AND chapter_id=? AND status IN ('unchecked','checking')",
      )
      .get(branchId, chapterId);
    return !!open || !this.hasLaterText(projectId, chapterId);
  }

  /** 正文保存 / 撤销 / 重做后调用（ProjectRepo 的钩子） */
  noteChange(projectId: string, branchId: string, chapterId: string, prevHeadId: string | null) {
    if (this.suppress || !prevHeadId) return;
    const open = this.db
      .prepare(
        "SELECT id FROM change_records WHERE branch_id=? AND chapter_id=? AND status IN ('unchecked','checking')",
      )
      .get(branchId, chapterId) as { id: string } | undefined;
    const t = now();
    if (open) {
      this.db.prepare('UPDATE change_records SET updated_at=? WHERE id=?').run(t, open.id);
      return;
    }
    // 只有后面还有已写的章节时才需要检查影响
    if (!this.hasLaterText(projectId, chapterId)) return;
    this.db
      .prepare(
        `INSERT INTO change_records (id, project_id, branch_id, chapter_id, base_version_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'unchecked', ?, ?)`,
      )
      .run(newId(), projectId, branchId, chapterId, prevHeadId, t, t);
  }

  change(projectId: string, id: string): ChangeRecordDTO {
    const r = this.db
      .prepare('SELECT * FROM change_records WHERE id=? AND project_id=?')
      .get(id, projectId) as unknown as ChangeRow | undefined;
    return r ? this.toChange(r) : notFound('修改记录');
  }

  /** 这一章还没检查的修改（没有就是 null） */
  openChange(projectId: string, chapterId: string): ChangeRecordDTO | null {
    const r = this.db
      .prepare(
        "SELECT * FROM change_records WHERE branch_id=? AND chapter_id=? AND status IN ('unchecked','checking') ORDER BY created_at DESC",
      )
      .get(this.branchId(projectId), chapterId) as unknown as ChangeRow | undefined;
    return r ? this.toChange(r) : null;
  }

  setChecking(id: string) {
    this.db
      .prepare("UPDATE change_records SET status='checking', error='', updated_at=? WHERE id=?")
      .run(now(), id);
  }
  setFailed(id: string, error: string) {
    this.db
      .prepare("UPDATE change_records SET status='unchecked', error=?, updated_at=? WHERE id=?")
      .run(error.slice(0, 300), now(), id);
  }

  /** 分析完成：记下变化清单和冲突 */
  finishCheck(
    projectId: string,
    id: string,
    versionId: string | null,
    changes: { what: string }[],
    conflicts: Omit<ConflictDTO, 'id' | 'change_id' | 'status' | 'resolution' | 'created_at'>[],
  ): ConflictDTO[] {
    const rec = this.change(projectId, id);
    const branchId = this.branchId(projectId);
    const t = now();
    const ids: string[] = [];
    runTx(this.db, () => {
      this.db
        .prepare(
          "UPDATE change_records SET status='checked', checked_version_id=?, changes=?, error='', updated_at=?, checked_at=? WHERE id=?",
        )
        .run(versionId, JSON.stringify(changes), t, t, id);
      for (const c of conflicts) {
        const cid = newId();
        ids.push(cid);
        this.db
          .prepare(
            `INSERT INTO conflicts (id, project_id, branch_id, change_id, source_chapter_id, chapter_id, change, quote, problem, severity, rewrite, bridge, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            cid,
            projectId,
            branchId,
            id,
            rec.chapter_id,
            c.chapter_id,
            c.change,
            c.quote,
            c.problem,
            c.severity,
            c.rewrite,
            c.bridge,
            t,
          );
      }
    });
    return ids.map((x) => this.conflict(projectId, x));
  }

  conflict(projectId: string, id: string): ConflictDTO {
    const r = this.db
      .prepare('SELECT * FROM conflicts WHERE id=? AND project_id=?')
      .get(id, projectId) as unknown as ConflictRow | undefined;
    return r ? this.toConflict(r) : notFound('冲突');
  }

  resolveConflict(projectId: string, id: string, status: ConflictDTO['status'], resolution = '') {
    this.conflict(projectId, id);
    this.db
      .prepare('UPDATE conflicts SET status=?, resolution=?, resolved_at=? WHERE id=?')
      .run(status, resolution.slice(0, 300), status === 'open' ? null : now(), id);
    return this.conflict(projectId, id);
  }

  /** 当前故事线的修改记录（未检查的 + 最近检查过的）、冲突、待圆事项 */
  overview(projectId: string): ImpactDTO {
    const b = this.branchId(projectId);
    const changes = (
      this.db
        .prepare(
          `SELECT * FROM change_records WHERE branch_id=? AND (status IN ('unchecked','checking')
             OR id IN (SELECT change_id FROM conflicts WHERE branch_id=?)) ORDER BY created_at DESC LIMIT 100`,
        )
        .all(b, b) as unknown as ChangeRow[]
    ).map((r) => this.toChange(r));
    const conflicts = (
      this.db
        .prepare('SELECT * FROM conflicts WHERE branch_id=? ORDER BY created_at DESC LIMIT 300')
        .all(b) as unknown as ConflictRow[]
    ).map((r) => this.toConflict(r));
    const bridges = (
      this.db
        .prepare('SELECT * FROM bridges WHERE branch_id=? ORDER BY created_at DESC LIMIT 200')
        .all(b) as unknown as BridgeRow[]
    ).map((r) => this.toBridge(r));
    return { changes, conflicts, bridges };
  }

  /** 章节列表上的标记 */
  chapterFlags(
    projectId: string,
  ): Map<string, { state: 'unchecked' | 'checking' | null; conflicts: ConflictLevels }> {
    const b = this.branchId(projectId);
    const out: ReturnType<ImpactRepo['chapterFlags']> = new Map();
    const get = (id: string) => {
      const cur = out.get(id) ?? { state: null, conflicts: { hard: 0, maybe: 0, note: 0 } };
      out.set(id, cur);
      return cur;
    };
    for (const r of this.db
      .prepare(
        "SELECT chapter_id, status FROM change_records WHERE branch_id=? AND status IN ('unchecked','checking')",
      )
      .all(b) as { chapter_id: string; status: 'unchecked' | 'checking' }[])
      get(r.chapter_id).state = r.status;
    for (const r of this.db
      .prepare(
        "SELECT chapter_id, severity, COUNT(*) AS n FROM conflicts WHERE branch_id=? AND status='open' GROUP BY chapter_id, severity",
      )
      .all(b) as { chapter_id: string; severity: keyof ConflictLevels; n: number }[])
      get(r.chapter_id).conflicts[r.severity] = r.n;
    return out;
  }

  // ---------- 待圆事项 ----------
  addBridge(
    projectId: string,
    input: { conflict_id?: string | null; after_chapter_id: string | null; text: string },
  ) {
    const text = input.text.trim();
    if (!text) throw new HttpError(422, '请写下打算怎么圆回来');
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO bridges (id, project_id, branch_id, conflict_id, after_chapter_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        projectId,
        this.branchId(projectId),
        input.conflict_id ?? null,
        input.after_chapter_id,
        text,
        now(),
      );
    return this.bridge(projectId, id);
  }
  bridge(projectId: string, id: string): BridgeDTO {
    const r = this.db
      .prepare('SELECT * FROM bridges WHERE id=? AND project_id=?')
      .get(id, projectId) as unknown as BridgeRow | undefined;
    return r ? this.toBridge(r) : notFound('待圆事项');
  }
  updateBridge(projectId: string, id: string, patch: { text?: string; status?: 'open' | 'done' }) {
    const cur = this.bridge(projectId, id);
    const text = patch.text?.trim() || cur.text;
    const status = patch.status ?? cur.status;
    this.db
      .prepare('UPDATE bridges SET text=?, status=?, resolved_at=? WHERE id=?')
      .run(text, status, status === 'done' ? now() : null, id);
    return this.bridge(projectId, id);
  }
  deleteBridge(projectId: string, id: string) {
    this.bridge(projectId, id);
    this.db.prepare('DELETE FROM bridges WHERE id=?').run(id);
  }

  /** 写第 chapterId 章时要圆的事：未处理、且冲突发生在这一章之前 */
  openBridgesFor(projectId: string, chapterId: string): BridgeDTO[] {
    const list = this.projects.chapters(projectId);
    const at = list.findIndex((c) => c.id === chapterId);
    return (
      this.db
        .prepare("SELECT * FROM bridges WHERE branch_id=? AND status='open' ORDER BY created_at")
        .all(this.branchId(projectId)) as unknown as BridgeRow[]
    )
      .filter((r) => {
        const i = r.after_chapter_id ? list.findIndex((c) => c.id === r.after_chapter_id) : -1;
        return at < 0 || i < at;
      })
      .map((r) => this.toBridge(r));
  }

  /** 处理冲突本身写入的正文（改后文、撤回）不算新的修改 */
  quietly<T>(fn: () => T): T {
    this.suppress = true;
    try {
      return fn();
    } finally {
      this.suppress = false;
    }
  }

  // ---------- 撤回修改 ----------
  /** 恢复到修改前的版本，这次修改的冲突都标为"已撤回" */
  revert(projectId: string, changeId: string) {
    const rec = this.change(projectId, changeId);
    if (!rec.base_version_id) throw new HttpError(409, '找不到修改前的版本');
    this.quietly(() => {
      this.projects.restoreVersion(projectId, rec.chapter_id, rec.base_version_id!);
      this.db
        .prepare("UPDATE change_records SET status='reverted', updated_at=? WHERE id=?")
        .run(now(), changeId);
      this.db
        .prepare(
          "UPDATE conflicts SET status='reverted', resolution='撤回了这次修改', resolved_at=? WHERE change_id=? AND status='open'",
        )
        .run(now(), changeId);
    });
    return this.projects.headVersion(projectId, rec.chapter_id);
  }

  /** 分出新线：复制未完成的修改记录、未处理的冲突和待圆事项 */
  copyBranch(fromBranchId: string, toBranchId: string) {
    const map = new Map<string, string>();
    for (const r of this.db
      .prepare(
        "SELECT * FROM change_records WHERE branch_id=? AND status IN ('unchecked','checking','checked')",
      )
      .all(fromBranchId) as unknown as ChangeRow[]) {
      const id = newId();
      map.set(r.id, id);
      this.db
        .prepare(
          `INSERT INTO change_records (id, project_id, branch_id, chapter_id, base_version_id, checked_version_id, status, changes, error, created_at, updated_at, checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          r.project_id,
          toBranchId,
          r.chapter_id,
          r.base_version_id,
          r.checked_version_id,
          r.status === 'checking' ? 'unchecked' : r.status,
          r.changes,
          r.error,
          r.created_at,
          r.updated_at,
          r.checked_at,
        );
    }
    const cmap = new Map<string, string>();
    for (const r of this.db
      .prepare("SELECT * FROM conflicts WHERE branch_id=? AND status='open'")
      .all(fromBranchId) as unknown as ConflictRow[]) {
      const change = map.get(r.change_id);
      if (!change) continue;
      const id = newId();
      cmap.set(r.id, id);
      this.db
        .prepare(
          `INSERT INTO conflicts (id, project_id, branch_id, change_id, source_chapter_id, chapter_id, change, quote, problem, severity, rewrite, bridge, status, resolution, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', '', ?)`,
        )
        .run(
          id,
          r.project_id,
          toBranchId,
          change,
          r.source_chapter_id,
          r.chapter_id,
          r.change,
          r.quote,
          r.problem,
          r.severity,
          r.rewrite,
          r.bridge,
          r.created_at,
        );
    }
    for (const r of this.db
      .prepare("SELECT * FROM bridges WHERE branch_id=? AND status='open'")
      .all(fromBranchId) as unknown as BridgeRow[])
      this.db
        .prepare(
          `INSERT INTO bridges (id, project_id, branch_id, conflict_id, after_chapter_id, text, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
        )
        .run(
          newId(),
          r.project_id,
          toBranchId,
          r.conflict_id ? (cmap.get(r.conflict_id) ?? null) : null,
          r.after_chapter_id,
          r.text,
          r.created_at,
        );
  }
}
