import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ChapterSummaryDTO } from '@sw/shared';
import { newId, now } from '../db/util.ts';

export const contentHash = (text: string) => createHash('sha1').update(text.trim()).digest('hex');

interface SummaryRow {
  chapter_id: string;
  chapter_version_id: string | null;
  content_hash: string;
  summary: string;
  model: string | null;
  locked: number;
  updated_at: string;
}

/** 章节摘要（PRD FR-7）。每章每条故事线一条；是否过期按正文哈希实时判断。 */
export class SummaryRepo {
  constructor(private db: DatabaseSync) {}

  row(chapterId: string, branchId: string): SummaryRow | null {
    return (
      (this.db
        .prepare('SELECT * FROM chapter_summaries WHERE chapter_id = ? AND branch_id = ?')
        .get(chapterId, branchId) as SummaryRow | undefined) ?? null
    );
  }

  get(chapterId: string, branchId: string, currentContent: string): ChapterSummaryDTO | null {
    const r = this.row(chapterId, branchId);
    if (!r) return null;
    return {
      chapter_id: r.chapter_id,
      chapter_version_id: r.chapter_version_id,
      summary: r.summary,
      locked: r.locked === 1,
      stale: r.content_hash !== contentHash(currentContent),
      model: r.model,
      updated_at: r.updated_at,
    };
  }

  save(input: {
    chapterId: string;
    branchId: string;
    versionId: string | null;
    hash: string;
    summary: string;
    model: string | null;
    locked: boolean;
  }) {
    const t = now();
    this.db
      .prepare(
        `INSERT INTO chapter_summaries (id, chapter_id, branch_id, chapter_version_id, content_hash, summary, model, locked, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(chapter_id, branch_id) DO UPDATE SET chapter_version_id=excluded.chapter_version_id,
           content_hash=excluded.content_hash, summary=excluded.summary, model=excluded.model,
           locked=excluded.locked, updated_at=excluded.updated_at`,
      )
      .run(
        newId(),
        input.chapterId,
        input.branchId,
        input.versionId,
        input.hash,
        input.summary,
        input.model,
        input.locked ? 1 : 0,
        t,
        t,
      );
  }
}
