-- 篇幅：全书目标字数、每章默认字数；单章可以单独设
ALTER TABLE projects ADD COLUMN target_words INTEGER;
ALTER TABLE projects ADD COLUMN chapter_words INTEGER;
ALTER TABLE chapters ADD COLUMN target_words INTEGER;

-- 作者自己写的模板。project_id 为空 = 所有项目都能用
CREATE TABLE custom_templates (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- 用在哪一步：brainstorm / outline / beats / write / revise
  mode TEXT NOT NULL,
  -- button：在"更多操作"里点了才用；always：每次做这一步都自动带上
  usage TEXT NOT NULL DEFAULT 'button',
  content TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_custom_templates_project ON custom_templates(project_id);
