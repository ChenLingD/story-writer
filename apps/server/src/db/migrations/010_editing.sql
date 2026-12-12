-- M4 编辑交互：正文批注、逐节拍写作进度

CREATE TABLE chapter_comments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  quote TEXT NOT NULL,
  text TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  resolution TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_chapter_comments ON chapter_comments(branch_id, chapter_id);

ALTER TABLE beat_plans ADD COLUMN progress INTEGER NOT NULL DEFAULT 0;
