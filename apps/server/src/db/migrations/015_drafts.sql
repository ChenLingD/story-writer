-- 稿：同一章的不同写法。整章写一次是新的一稿，之后的手改、小修都算在这一稿里。
-- 旧数据（以及从旧备份恢复的项目）不在这里补，第一次用到时由 repo/drafts.ts 归好。
CREATE TABLE chapter_drafts (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  no INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  request TEXT NOT NULL DEFAULT '',
  tip_version_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_drafts_chapter ON chapter_drafts(chapter_id, no);

ALTER TABLE chapter_versions ADD COLUMN draft_id TEXT;
