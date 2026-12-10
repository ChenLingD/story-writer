import type { Beat, BibleType, Outline, SelectiveLogic } from './schemas.ts';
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
  /** 摘要状态（章节列表接口返回）：没有 / 最新 / 正文改过后已过期 */
  summary_state?: 'none' | 'fresh' | 'stale';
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
  /** 以这个版本为当前版本的故事线名称（版本历史列表里才有） */
  branches?: string[];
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
  /** 这条消息产生的提议（设定变更、定稿建议等） */
  proposals?: ProposalDTO[];
  /** 这条消息新登记的待定问题 */
  agenda_added?: { id: string; ref_no: number; title: string }[];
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
  /** 准备阶段的进度提示（例如补生成前文摘要） */
  | { type: 'status'; text: string }
  | { type: 'done'; message: MessageDTO; chapter_version_id?: string }
  | { type: 'error'; error: string };

export interface BibleEntryDTO {
  id: string;
  project_id: string;
  type: BibleType;
  name: string;
  keys: string[];
  secondary_keys: string[];
  selective_logic: SelectiveLogic;
  content: string;
  constant: boolean;
  priority: number;
  enabled: boolean;
  source: 'manual' | 'ai' | 'st_worldbook' | 'st_card' | 'draft';
  source_meta: Record<string, unknown>;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ChapterSummaryDTO {
  chapter_id: string;
  chapter_version_id: string | null;
  summary: string;
  /** 用户手动改过：自动流程不覆盖 */
  locked: boolean;
  /** 正文在摘要生成后又改过 */
  stale: boolean;
  model: string | null;
  updated_at: string;
}

export interface FinalizeResultDTO {
  chapter: ChapterDTO;
  summary: ChapterSummaryDTO | null;
  /** generated=新生成；unchanged=正文没变，沿用；locked=手动摘要不覆盖；empty=没有正文；error=生成失败 */
  summary_status: 'generated' | 'unchanged' | 'locked' | 'empty' | 'error';
  error?: string;
  /** 故事图：这次定稿提取出的建议（等作者在故事图里确认） */
  map?: { nodes: number; edges: number; error?: string };
}

export interface ProposalDTO {
  id: string;
  message_id: string | null;
  op: 'add' | 'update' | 'delete';
  /** bible | chapter_final | …（后续里程碑扩展） */
  kind: string;
  target_id: string | null;
  payload: Record<string, unknown>;
  reason: string;
  status: 'pending' | 'accepted' | 'rejected';
  /** update/delete 时目标条目的当前内容，用于 diff */
  target: BibleEntryDTO | null;
  created_at: string;
}

// ---------- 待办（未定问题与阶段必备项） ----------
export type AgendaStage = 'brainstorm' | 'outline' | 'writing';
export type AgendaStatus = 'open' | 'decided' | 'dropped';

export interface AgendaItemDTO {
  id: string;
  /** 项目内编号，显示为 Q{ref_no}，也是模型引用它的方式 */
  ref_no: number;
  stage: AgendaStage;
  /** 阶段必备项的固定键（premise / protagonist …），普通问题为空 */
  checklist_key: string | null;
  required: boolean;
  title: string;
  detail: string;
  status: AgendaStatus;
  /** 决定后的结论 */
  resolution: string;
  source: 'ai' | 'manual' | 'default';
  created_message_id: string | null;
  resolved_message_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface AgendaEventDTO {
  id: string;
  item_id: string;
  action: 'created' | 'decided' | 'dropped' | 'reopened' | 'edited';
  note: string;
  message_id: string | null;
  created_at: string;
}

export interface StageReadiness {
  done: number;
  total: number;
  ready: boolean;
}

export interface AgendaDTO {
  items: AgendaItemDTO[];
  readiness: { brainstorm: StageReadiness };
  /** 所有等待作者确认的提议（设定、定稿、结论），汇总到待办里 */
  pending_proposals: ProposalDTO[];
}

// ---------- 人物画像（FR-18） ----------
export interface SectionDTO {
  key: string;
  label: string;
  hint: string;
  content: string;
  order_index: number;
  /** 条目自己加的分段（不在模板里） */
  custom: boolean;
  hidden: boolean;
  inject: 'inherit' | 'always' | 'on_keyword' | 'never';
  /** inherit 时取模板的设置 */
  effective_inject: 'always' | 'on_keyword' | 'never';
  keywords: string[];
  /** AI 描述 / Polish / 拆分 的待确认结果 */
  pending: {
    content: string;
    source: string;
    instruction: string;
    /** 模型对这一段的理解和改动说明 */
    note: string;
    model: string | null;
  } | null;
  revision_count: number;
  updated_at: string | null;
}

export interface SectionRevisionDTO {
  id: string;
  content: string;
  source: 'manual' | 'ai_describe' | 'ai_polish' | 'ai_split' | 'import' | 'restore';
  instruction: string;
  model: string | null;
  created_at: string;
  current: boolean;
}

export interface CharacterImageDTO {
  id: string;
  entry_id: string;
  mime: string;
  width: number | null;
  height: number | null;
  label: 'face' | 'full_body' | 'hands' | 'feet' | 'outfit' | 'hair' | 'custom';
  custom_label: string;
  note: string;
  target_section_keys: string[];
  order_index: number;
  url: string;
}

export interface PortraitDTO {
  entry_id: string;
  sections: SectionDTO[];
  images: CharacterImageDTO[];
  /** 还没分段的原始内容（旧条目、导入的角色卡描述） */
  legacy_content: string;
}

export interface PortraitTaskResultDTO {
  portrait: PortraitDTO;
  /** 直接写入的分段（原本为空） */
  filled: string[];
  /** 作为待确认结果的分段（原本有内容） */
  pending: string[];
  model: string;
}

// ---------- 故事线（M3） ----------
export interface BranchDTO {
  id: string;
  name: string;
  parent_branch_id: string | null;
  parent_name: string | null;
  /** 从哪一章分出来的（只用于显示） */
  fork_point: { chapter_id: string | null; chapter_title: string } | null;
  created_at: string;
  current: boolean;
  chapter_count: number;
  word_count: number;
}

// ---------- 故事图（M3.5） ----------
export interface StoryNodeDTO {
  id: string;
  origin_id: string | null;
  kind: 'event' | 'foreshadow';
  title: string;
  description: string;
  chapter_id: string | null;
  anchor: { quote: string } | null;
  story_time: string;
  story_time_sort: number | null;
  character_ids: string[];
  importance: number;
  plotline: string;
  source: 'manual' | 'ai';
  /** proposed：AI 建议，等作者确认 */
  status: 'active' | 'proposed';
  /** 按批注修订得到的修改建议 */
  pending: (Partial<Omit<StoryNodeDTO, 'pending'>> & { note?: string }) | null;
  reason: string;
  open_comments: number;
  updated_at: string;
}

export interface StoryEdgeDTO {
  id: string;
  from_node_id: string;
  to_node_id: string;
  kind: 'sequence' | 'cause' | 'foreshadow' | 'conflict';
  label: string;
  source: 'manual' | 'ai';
  /** proposed：AI 建议新增；remove：AI 建议删除 */
  status: 'active' | 'proposed' | 'remove';
  reason: string;
  open_comments: number;
}

export interface NodePosition {
  x: number;
  y: number;
  pinned: boolean;
}

export interface StoryMapDTO {
  branch_id: string;
  nodes: StoryNodeDTO[];
  edges: StoryEdgeDTO[];
  layouts: { narrative: Record<string, NodePosition>; story_time: Record<string, NodePosition> };
  /** 当前线从哪里分出来 */
  fork: { parent_name: string; chapter_id: string | null; chapter_title: string } | null;
  /** 已定稿但还没提取过事件的章节 */
  unextracted_chapter_ids: string[];
}

export interface MapCommentDTO {
  id: string;
  target_kind: 'node' | 'edge';
  target_id: string;
  text: string;
  resolved: boolean;
  created_at: string;
}

export interface MapCompareDTO {
  with_branch: { id: string; name: string };
  added: string[];
  changed: { id: string; before: { title: string; description: string } }[];
  /** 对方线有、当前线没有的节点 */
  removed: StoryNodeDTO[];
}

export interface MapSuggestResultDTO {
  nodes: number;
  edges: number;
  updates: number;
  model: string;
}
