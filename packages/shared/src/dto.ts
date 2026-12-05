import type { Beat, Outline } from './schemas.ts';
import type { ChapterStatus, WorkMode, WritingPace } from './types.ts';
import type { SwBlock } from './sw-blocks.ts';

export interface ProviderDTO {
  id: string;
  name: string;
  kind: string;
  base_url: string;
  /** 掩码后的 key，例如 sk-****abcd；前端永远拿不到明文 */
  api_key_masked: string;
  has_key: boolean;
  default_model: string;
  params: Record<string, unknown>;
  model_capabilities: Record<string, { vision?: boolean; json_mode?: boolean }>;
}

export interface TaskRouteDTO {
  task_kind: string;
  provider_id: string;
  model: string;
}

export interface ProjectDTO {
  id: string;
  title: string;
  description: string;
  default_pace: WritingPace;
  custom_system_prompt: string;
  current_branch_id: string;
  created_at: string;
  updated_at: string;
}

export interface ChapterDTO {
  id: string;
  order_index: number;
  title: string;
  status: ChapterStatus;
  pace: WritingPace | null;
  head_version_id: string | null;
  word_count: number;
  beats_confirmed: boolean;
}

export interface ChapterVersionDTO {
  id: string;
  chapter_id: string;
  parent_version_id: string | null;
  content: string;
  word_count: number;
  source: 'ai' | 'manual' | 'import' | 'restore' | 'revise';
  note: string;
  created_at: string;
  updated_at: string;
}

export interface OutlineDTO {
  version_id: string | null;
  data: Outline;
}

export interface BeatPlanDTO {
  chapter_id: string;
  beats: Beat[];
  confirmed: boolean;
}

export interface MessageDTO {
  id: string;
  parent_id: string | null;
  role: 'user' | 'assistant' | 'system';
  mode: WorkMode;
  content: string;
  /** assistant 消息：拆出的结构化块 */
  parsed: { text: string; blocks: SwBlock[] } | null;
  target: { chapter_id?: string | null } | null;
  model: string | null;
  status: 'streaming' | 'done' | 'stopped' | 'error';
  created_at: string;
  /** 同一父节点下的兄弟（含自己），用于 swipe */
  sibling_ids: string[];
}

export interface ConversationDTO {
  id: string;
  title: string;
  active_leaf_id: string | null;
  /** 从根到 active leaf 的路径 */
  path: MessageDTO[];
}

export interface ContextSegment {
  kind: string;
  label: string;
  tokens: number;
  truncated: boolean;
  content: string;
}

/** SSE 事件 */
export type TurnEvent =
  | { type: 'start'; user_message_id: string | null; assistant_message_id: string; model: string }
  | { type: 'context'; segments: Omit<ContextSegment, 'content'>[]; total_tokens: number }
  | { type: 'delta'; text: string }
  | { type: 'chapter_delta'; chapter_id: string; text: string }
  | { type: 'done'; message: MessageDTO; chapter_version_id?: string }
  | { type: 'error'; error: string };
