import type { DatabaseSync } from 'node:sqlite';
import type { ChapterCommentDTO } from '@sw/shared';
import { HttpError, newId, notFound, now } from '../db/util.ts';
import type { ProjectRepo } from './projects.ts';

type Row = {
  id: string;
  chapter_id: string;
  quote: string;
  text: string;
  resolved: number;
  resolution: string;
  created_at: string;
};
const toDTO = (r: Row): ChapterCommentDTO => ({
  id: r.id,
  chapter_id: r.chapter_id,
  quote: r.quote,
  text: r.text,
  resolved: !!r.resolved,
  resolution: r.resolution,
  created_at: r.created_at,
});

/** 正文批注（FR-13）：挂在当前故事线的某一章上，用引文定位 */
export class CommentRepo {
  constructor(
    private db: DatabaseSync,
    private projects: ProjectRepo,
  ) {}

  list(projectId: string, chapterId: string): ChapterCommentDTO[] {
    this.projects.chapter(projectId, chapterId);
    return (
      this.db
        .prepare(
          'SELECT * FROM chapter_comments WHERE branch_id=? AND chapter_id=? ORDER BY created_at',
        )
        .all(this.projects.branch(projectId).id, chapterId) as Row[]
    ).map(toDTO);
  }

  get(projectId: string, id: string): ChapterCommentDTO {
    const r = this.db
      .prepare('SELECT * FROM chapter_comments WHERE id=? AND branch_id=?')
      .get(id, this.projects.branch(projectId).id) as Row | undefined;
    if (!r) notFound('批注');
    return toDTO(r);
  }

  create(projectId: string, chapterId: string, input: { quote?: unknown; text?: unknown }) {
    this.projects.chapter(projectId, chapterId);
    const quote = String(input.quote ?? '').trim();
    const text = String(input.text ?? '').trim();
    if (!quote) throw new HttpError(422, '请先在正文里选中要批注的文字');
    if (!text) throw new HttpError(422, '请写下批注内容');
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO chapter_comments (id, project_id, branch_id, chapter_id, quote, text, resolved, resolution, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, '', ?)`,
      )
      .run(id, projectId, this.projects.branch(projectId).id, chapterId, quote, text, now());
    return this.get(projectId, id);
  }

  update(
    projectId: string,
    id: string,
    input: { text?: unknown; resolved?: unknown; resolution?: unknown; quote?: unknown },
  ) {
    const c = this.get(projectId, id);
    this.db
      .prepare('UPDATE chapter_comments SET text=?, resolved=?, resolution=?, quote=? WHERE id=?')
      .run(
        typeof input.text === 'string' && input.text.trim() ? input.text.trim() : c.text,
        typeof input.resolved === 'boolean' ? (input.resolved ? 1 : 0) : c.resolved ? 1 : 0,
        typeof input.resolution === 'string' ? input.resolution : c.resolution,
        typeof input.quote === 'string' && input.quote.trim() ? input.quote.trim() : c.quote,
        id,
      );
    return this.get(projectId, id);
  }

  delete(projectId: string, id: string) {
    this.get(projectId, id);
    this.db.prepare('DELETE FROM chapter_comments WHERE id=?').run(id);
  }

  copyBranch(fromBranchId: string, toBranchId: string) {
    for (const r of this.db
      .prepare('SELECT id FROM chapter_comments WHERE branch_id=?')
      .all(fromBranchId) as { id: string }[])
      this.db
        .prepare(
          `INSERT INTO chapter_comments (id, project_id, branch_id, chapter_id, quote, text, resolved, resolution, created_at)
           SELECT ?, project_id, ?, chapter_id, quote, text, resolved, resolution, created_at FROM chapter_comments WHERE id=?`,
        )
        .run(newId(), toBranchId, r.id);
  }
}
