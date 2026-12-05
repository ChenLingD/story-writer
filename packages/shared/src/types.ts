/** 写作节奏（PRD FR-3a），默认 planned */
export type WritingPace = 'planned' | 'beat_by_beat' | 'cowrite' | 'freeform' | 'quick';

/** 工作模式（PRD FR-3） */
export type WorkMode = 'brainstorm' | 'outline' | 'beats' | 'write' | 'revise';

/** 任务路由类型（architecture §3.5） */
export type TaskKind =
  | 'chat'
  | 'outline'
  | 'beats'
  | 'write'
  | 'revise'
  | 'summarize'
  | 'extract'
  | 'consistency'
  | 'vision_describe'
  | 'polish';

export type ChapterStatus = 'empty' | 'planning' | 'draft' | 'final';

export interface HealthResponse {
  ok: true;
  name: 'story-writer';
  version: string;
  db: { path: string; schemaVersion: number };
}
