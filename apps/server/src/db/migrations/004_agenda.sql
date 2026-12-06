-- 待办：未定问题与阶段必备项（订单栈式逐项完成，保留历史）
CREATE TABLE agenda_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ref_no INTEGER NOT NULL,
  stage TEXT NOT NULL DEFAULT 'brainstorm',
  checklist_key TEXT,
  required INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  resolution TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'ai',
  created_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  resolved_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT,
  UNIQUE (project_id, ref_no)
);
CREATE INDEX idx_agenda_project ON agenda_items(project_id, status);
CREATE INDEX idx_agenda_created_msg ON agenda_items(created_message_id);

CREATE TABLE agenda_events (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES agenda_items(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_agenda_events_item ON agenda_events(item_id);
