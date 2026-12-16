import type { DatabaseSync } from 'node:sqlite';
import type { ChapterDraftDTO, ChapterVersionDTO } from '@sw/shared';
import { newId, now } from '../db/util.ts';

/**
 * 同一章的多稿：整章写一次就是新的一稿，之后在它上面的手改、AI 小修、接写都属于这一稿。
 * tip_version_id 是这一稿最后停在的版本，换到别的稿以后还能回到这里。
 */
interface DraftRow {
  id: string;
  chapter_id: string;
  no: number;
  name: string;
  request: string;
  tip_version_id: string | null;
  created_at: string;
}
type VersionRow = ChapterVersionDTO & { draft_id: string | null };

/** 写入一个版本时，它算新的一稿还是接在原来那稿上 */
export function startsNewDraft(
  source: ChapterVersionDTO['source'],
  content: string,
  before: string,
): boolean {
  const old = before.trim();
  if (!old) return true;
  if (source === 'import') return true;
  // AI 接着写的（续写、逐节拍、共写）还是同一稿
  return source === 'ai' && !content.startsWith(old);
}

export class DraftsRepo {
  constructor(private db: DatabaseSync) {}

  private rows(chapterId: string): DraftRow[] {
    return this.db
      .prepare('SELECT * FROM chapter_drafts WHERE chapter_id = ? ORDER BY no')
      .all(chapterId) as unknown as DraftRow[];
  }

  create(chapterId: string, createdAt = now(), request = ''): string {
    const id = newId();
    const { n } = this.db
      .prepare('SELECT COALESCE(MAX(no), 0) + 1 AS n FROM chapter_drafts WHERE chapter_id = ?')
      .get(chapterId) as { n: number };
    this.db
      .prepare(
        'INSERT INTO chapter_drafts (id, chapter_id, no, request, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(id, chapterId, n, request.trim().slice(0, 500), createdAt);
    return id;
  }

  /** 当前版本换了：记下这一稿停在哪里 */
  moveTip(versionId: string | null | undefined) {
    if (!versionId) return;
    this.db
      .prepare(
        `UPDATE chapter_drafts SET tip_version_id = ?
         WHERE id = (SELECT draft_id FROM chapter_versions WHERE id = ?)`,
      )
      .run(versionId, versionId);
  }

  assign(versionId: string, draftId: string) {
    this.db
      .prepare('UPDATE chapter_versions SET draft_id = ? WHERE id = ?')
      .run(draftId, versionId);
    this.moveTip(versionId);
  }

  /** 给还没归稿的旧版本补上（升级前写的、从旧备份恢复的） */
  ensure(chapterId: string) {
    const missing = this.db
      .prepare('SELECT 1 FROM chapter_versions WHERE chapter_id = ? AND draft_id IS NULL LIMIT 1')
      .get(chapterId);
    if (!missing) return;
    const versions = this.db
      .prepare('SELECT * FROM chapter_versions WHERE chapter_id = ? ORDER BY created_at, rowid')
      .all(chapterId) as unknown as VersionRow[];
    const byId = new Map(versions.map((v) => [v.id, v]));
    for (const v of versions) {
      if (v.draft_id) continue;
      const parent = v.parent_version_id ? byId.get(v.parent_version_id) : undefined;
      const from =
        v.source === 'restore'
          ? versions.find((x) => x.id !== v.id && x.draft_id && x.content === v.content)
          : undefined;
      v.draft_id =
        from?.draft_id ??
        (parent?.draft_id && !startsNewDraft(v.source, v.content, parent.content)
          ? parent.draft_id
          : this.create(chapterId, v.created_at));
      this.assign(v.id, v.draft_id);
    }
  }

  draftOf(versionId: string | null): string | null {
    if (!versionId) return null;
    const r = this.db
      .prepare('SELECT draft_id FROM chapter_versions WHERE id = ?')
      .get(versionId) as { draft_id: string | null } | undefined;
    return r?.draft_id ?? null;
  }

  /** headId：当前故事线正在用的版本 */
  list(chapterId: string, headId: string | null): ChapterDraftDTO[] {
    this.ensure(chapterId);
    const current = this.draftOf(headId);
    return this.rows(chapterId).flatMap((d) => {
      const vid = d.id === current ? headId : d.tip_version_id;
      const v = this.db
        .prepare('SELECT content, word_count, note, updated_at FROM chapter_versions WHERE id = ?')
        .get(vid) as
        Pick<ChapterVersionDTO, 'content' | 'word_count' | 'note' | 'updated_at'> | undefined;
      // 空白的开头不算一稿
      if (!v?.content.trim()) return [];
      return [
        {
          id: d.id,
          chapter_id: chapterId,
          no: d.no,
          name: d.name,
          request: d.request,
          version_id: vid!,
          word_count: v.word_count,
          incomplete: v.note.startsWith('生成被中断'),
          current: d.id === current,
          created_at: d.created_at,
          updated_at: v.updated_at,
        },
      ];
    });
  }

  rename(draftId: string, name: string) {
    this.db
      .prepare('UPDATE chapter_drafts SET name = ? WHERE id = ?')
      .run(name.trim().slice(0, 40), draftId);
  }
}
