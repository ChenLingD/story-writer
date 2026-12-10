-- M3.5 故事图：节点、连线、布局、批注（都按故事线保存，fork 时复制，origin_id 用于两条线对比）

CREATE TABLE story_nodes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  origin_id TEXT,
  kind TEXT NOT NULL DEFAULT 'event',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  chapter_id TEXT,
  -- 正文定位：{quote}，一小段原文
  anchor TEXT,
  story_time TEXT NOT NULL DEFAULT '',
  story_time_sort REAL,
  character_ids TEXT NOT NULL DEFAULT '[]',
  importance INTEGER NOT NULL DEFAULT 2,
  plotline TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  -- active：已在图上；proposed：AI 建议，等作者确认
  status TEXT NOT NULL DEFAULT 'active',
  -- 对已有节点的修改建议（按批注修订）：{fields..., note}
  pending TEXT,
  reason TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_story_nodes_branch ON story_nodes(branch_id);

CREATE TABLE story_edges (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  origin_id TEXT,
  from_node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'sequence',
  label TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  -- active / proposed（AI 建议新增）/ remove（AI 建议删除）
  status TEXT NOT NULL DEFAULT 'active',
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_story_edges_branch ON story_edges(branch_id);

CREATE TABLE node_layouts (
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
  view TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (branch_id, node_id, view)
);

CREATE TABLE map_comments (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  target_kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  text TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_map_comments_target ON map_comments(target_id);

-- 哪些章节版本已经提取过事件（同一版本不重复提取）
CREATE TABLE map_extractions (
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (branch_id, chapter_id)
);
