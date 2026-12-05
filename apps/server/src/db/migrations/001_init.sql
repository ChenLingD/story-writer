-- M0: 基础表。业务表从 M1 开始按里程碑增加。
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
