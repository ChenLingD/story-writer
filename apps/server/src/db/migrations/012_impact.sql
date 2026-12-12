-- M5b 修改影响分析（FR-9a）：修改记录、冲突、待圆事项（都按故事线保存，分线时复制未解决的）

-- 改了某章、而它后面还有已写的章节时记一条；检查之前的多次修改合并成一条（base 是开始修改前的版本）
CREATE TABLE change_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  base_version_id TEXT,
  checked_version_id TEXT,
  -- unchecked：有修改未检查；checking：分析中；checked：已检查；reverted：已撤回
  status TEXT NOT NULL DEFAULT 'unchecked',
  -- 分析出的变化清单 [{what}]
  changes TEXT NOT NULL DEFAULT '[]',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  checked_at TEXT
);
CREATE INDEX idx_change_records_branch ON change_records(branch_id, status);

CREATE TABLE conflicts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  change_id TEXT NOT NULL REFERENCES change_records(id) ON DELETE CASCADE,
  source_chapter_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  change TEXT NOT NULL DEFAULT '',
  quote TEXT NOT NULL DEFAULT '',
  problem TEXT NOT NULL DEFAULT '',
  -- hard：硬冲突；maybe：可能不一致；note：只是需要留意
  severity TEXT NOT NULL DEFAULT 'maybe',
  rewrite TEXT NOT NULL DEFAULT '',
  bridge TEXT NOT NULL DEFAULT '',
  -- open / rewritten（改了后文）/ bridged（圆回来）/ kept（保留）/ reverted（撤回了修改）
  status TEXT NOT NULL DEFAULT 'open',
  resolution TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX idx_conflicts_branch ON conflicts(branch_id, status);

-- 待圆事项：写到 after_chapter_id 之后的章节时加入上下文，处理完标记 done
CREATE TABLE bridges (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES story_branches(id) ON DELETE CASCADE,
  conflict_id TEXT,
  after_chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX idx_bridges_branch ON bridges(branch_id, status);
