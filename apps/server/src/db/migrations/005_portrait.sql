-- 人物画像（FR-18）：分段模板、条目分段、分段修订、参考照片

-- 每个项目每种条目类型一份分段模板；sections = [{key,label,hint,inject,keywords,origin}]
CREATE TABLE section_templates (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL,
  sections TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, entry_type)
);

-- 条目的分段内容。模板里的分段第一次写入时才建行；条目自己加的分段 custom=1
CREATE TABLE bible_sections (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL DEFAULT 0,
  custom INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  inject TEXT NOT NULL DEFAULT 'inherit',
  current_revision_id TEXT,
  -- AI 描述 / Polish / 拆分 的待确认结果（每段最多一份）
  pending_content TEXT,
  pending_source TEXT,
  pending_instruction TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (entry_id, key)
);

CREATE TABLE section_revisions (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES bible_sections(id) ON DELETE CASCADE,
  parent_revision_id TEXT,
  content TEXT NOT NULL,
  source TEXT NOT NULL,
  instruction TEXT NOT NULL DEFAULT '',
  model TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_section_revisions ON section_revisions(section_id);

CREATE TABLE character_images (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  label TEXT NOT NULL DEFAULT 'face',
  custom_label TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  target_section_keys TEXT NOT NULL DEFAULT '[]',
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_character_images ON character_images(entry_id);
