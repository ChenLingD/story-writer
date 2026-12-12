-- M3.6 人物管理（FR-19）
-- 别名、分类维度、标签：整个项目共用（和设定集一样不分故事线）
-- 关系、事件、状态、出场、更新批次：按故事线分别记录，fork 时复制

CREATE TABLE character_aliases (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',          -- name | nickname | title | other
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_alias_entry ON character_aliases(entry_id, alias);

CREATE TABLE tag_dimensions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  "values" TEXT NOT NULL DEFAULT '[]',         -- [{value, color}]
  origin TEXT NOT NULL DEFAULT 'user',         -- world | user
  linked_section_key TEXT,
  order_index REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE character_tags (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  dimension_id TEXT REFERENCES tag_dimensions(id) ON DELETE CASCADE, -- 空 = 自由标签
  value TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_tags_entry ON character_tags(entry_id);

CREATE TABLE character_relations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  origin_id TEXT,
  from_entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  to_entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'custom',         -- family|lover|mentor|friend|ally|enemy|superior|custom
  label TEXT NOT NULL DEFAULT '',
  directed INTEGER NOT NULL DEFAULT 0,
  since_chapter_id TEXT,                       -- 空 = 故事开始前就有
  until_chapter_id TEXT,                       -- 空 = 一直持续；有值 = 从这一章起不再成立
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  replaces_id TEXT,                            -- 提议的"关系变化"：接受时结束这条旧关系
  reason TEXT NOT NULL DEFAULT '',
  batch_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_relations_branch ON character_relations(branch_id);

CREATE TABLE state_field_templates (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'default',      -- default | world | user
  order_index REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  UNIQUE (project_id, key)
);

CREATE TABLE update_batches (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'chapter_final',
  content_hash TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '{}',          -- {characters, events, states, relations, new_characters, conflicts:[...], model}
  undone INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_batches_branch ON update_batches(branch_id, chapter_id);

CREATE TABLE character_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  origin_id TEXT,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  story_node_id TEXT,
  content TEXT NOT NULL,
  importance INTEGER NOT NULL DEFAULT 2,
  anchor TEXT,                                 -- {quote}
  source TEXT NOT NULL DEFAULT 'ai',
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  batch_id TEXT REFERENCES update_batches(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_char_events ON character_events(branch_id, entry_id);

CREATE TABLE character_states (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  origin_id TEXT,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  value TEXT NOT NULL,
  chapter_id TEXT,                             -- 从哪章起生效；空 = 故事开始时
  source TEXT NOT NULL DEFAULT 'ai',
  status TEXT NOT NULL DEFAULT 'active',       -- active | proposed
  batch_id TEXT REFERENCES update_batches(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_char_states ON character_states(branch_id, entry_id);

CREATE TABLE character_appearances (
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES bible_entries(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  mention_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (branch_id, entry_id, chapter_id)
);

-- 需要确认的人物级建议：新人物、合并重复人物
CREATE TABLE character_suggestions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT,
  kind TEXT NOT NULL,                          -- new | merge
  payload TEXT NOT NULL DEFAULT '{}',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',      -- pending | accepted | rejected
  batch_id TEXT REFERENCES update_batches(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

-- 人物跟踪设置：事件、状态是否也需要确认
ALTER TABLE projects ADD COLUMN character_settings TEXT NOT NULL DEFAULT '{}';
