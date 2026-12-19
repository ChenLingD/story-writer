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
  /** 全书目标字数 / 每章默认字数；null = 没定 */
  target_words: number | null;
  chapter_words: number | null;
  /** 字数按什么计：zh = 中文字，en = 英文单词 */
  length_unit: 'zh' | 'en';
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
  /** 这一章单独设的目标字数；null = 跟随项目的每章字数 */
  target_words: number | null;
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

/** 同一章的一稿：整章写一次是新的一稿，之后的修改都算在这一稿里 */
export interface ChapterDraftDTO {
  id: string;
  chapter_id: string;
  /** 第几稿 */
  no: number;
  /** 作者起的名字，没起为空 */
  name: string;
  /** 写这一稿时作者提的要求 */
  request: string;
  /** 这一稿最新的版本 */
  version_id: string;
  word_count: number;
  /** 写到一半被中断 */
  incomplete: boolean;
  /** 正文正在用这一稿 */
  current: boolean;
  created_at: string;
  updated_at: string;
}

/** 作者自己写的模板 */
export interface CustomTemplateDTO {
  id: string;
  project_id: string | null;
  name: string;
  mode: WorkMode;
  usage: 'button' | 'always';
  content: string;
  enabled: boolean;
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
  /** 逐节拍写作：已经写完的节拍数（M4） */
  progress: number;
  updated_at?: string;
}

export interface MessageDTO {
  id: string;
  parent_id: string | null;
  role: 'user' | 'assistant' | 'system';
  mode: WorkMode;
  content: string;
  /** assistant 消息：拆出的结构化块；没能完成时附上原因 */
  parsed: { text: string; blocks: SwBlock[]; error?: string } | null;
  target: {
    chapter_id?: string | null;
    template_id?: string | null;
    write_action?: 'direct';
  } | null;
  model: string | null;
  status: 'streaming' | 'done' | 'stopped' | 'error';
  created_at: string;
  /** 同一父节点下的兄弟（含自己），用于 swipe */
  sibling_ids: string[];
  /** 这条消息产生的提议（设定变更、定稿建议等） */
  proposals?: ProposalDTO[];
  /** 这条消息新登记的待定问题 */
  agenda_added?: { id: string; ref_no: number; title: string; later?: boolean }[];
  /** 这条消息关闭的待定问题（定下结论，或不用再答）；撤销后不再出现 */
  agenda_closed?: Pick<AgendaItemDTO, 'id' | 'ref_no' | 'title' | 'status' | 'resolution'>[];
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
  /** 推理模型写正文前的思考进度（估算的 token 数，累计） */
  | { type: 'thinking'; tokens: number }
  /** 心跳：服务还在处理。前端长时间收不到任何事件，就知道连接断了 */
  | { type: 'ping' }
  /** 重新打开页面、接上还在生成的回复时，先说明它是哪一种任务 */
  | {
      type: 'resume';
      mode: WorkMode;
      chapter_id: string | null;
      append: boolean;
      /** 开始时间（毫秒） */
      started_at: number;
    }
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
  /** 人物跟踪：这次定稿更新了哪些人物 */
  characters?: TrackResultDTO;
  /** 修改影响：这一章改过且有未检查的修改时，定稿顺带检查对后文的影响 */
  impact?: { changes: number; conflicts: number; error?: string };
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
  /** 提取之后正文又改过的章节：图上的内容可能过时 */
  stale_chapter_ids: string[];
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

// ---------- 人物管理（FR-19） ----------
export type RelationType =
  'family' | 'lover' | 'mentor' | 'friend' | 'ally' | 'enemy' | 'superior' | 'custom';
export type ItemStatus = 'active' | 'proposed';

export interface AliasDTO {
  id: string;
  entry_id: string;
  alias: string;
  kind: 'name' | 'nickname' | 'title' | 'other';
}

export interface TagDimensionDTO {
  id: string;
  name: string;
  values: { value: string; color: string }[];
  origin: 'world' | 'user';
  linked_section_key: string | null;
  order_index: number;
  status: ItemStatus;
  reason: string;
}

export interface CharacterTagDTO {
  id: string;
  entry_id: string;
  /** 空 = 自由标签 */
  dimension_id: string | null;
  value: string;
  source: 'ai' | 'manual';
  status: ItemStatus;
  reason: string;
}

export interface CharacterRelationDTO {
  id: string;
  from_entry_id: string;
  to_entry_id: string;
  type: RelationType;
  label: string;
  directed: boolean;
  /** 空 = 故事开始前就有 */
  since_chapter_id: string | null;
  /** 空 = 一直持续；有值 = 从这一章起不再成立 */
  until_chapter_id: string | null;
  note: string;
  source: 'ai' | 'manual';
  status: ItemStatus;
  /** 提议的关系变化：接受时结束这条旧关系 */
  replaces_id: string | null;
  reason: string;
  batch_id: string | null;
}

export interface StateFieldDTO {
  id: string;
  key: string;
  label: string;
  hint: string;
  origin: 'default' | 'world' | 'user';
  order_index: number;
  status: ItemStatus;
}

export interface CharacterEventDTO {
  id: string;
  entry_id: string;
  chapter_id: string;
  story_node_id: string | null;
  content: string;
  importance: number;
  anchor: { quote: string } | null;
  source: 'ai' | 'manual';
  status: ItemStatus;
  batch_id: string | null;
  created_at: string;
}

export interface CharacterStateDTO {
  id: string;
  entry_id: string;
  field_key: string;
  value: string;
  /** 从哪章起生效；空 = 故事开始时 */
  chapter_id: string | null;
  source: 'ai' | 'manual';
  status: ItemStatus;
  batch_id: string | null;
  created_at: string;
}

export interface CharacterSuggestionDTO {
  id: string;
  kind: 'new' | 'merge';
  /** new: {name, description, aliases}；merge: {keep_id, drop_id, keep_name, drop_name} */
  payload: Record<string, unknown>;
  reason: string;
  batch_id: string | null;
}

export interface TrackConflict {
  entry_id: string | null;
  name: string;
  issue: string;
  quote: string;
}

export interface UpdateBatchDTO {
  id: string;
  chapter_id: string;
  undone: boolean;
  created_at: string;
  summary: {
    characters: string[];
    events: number;
    states: number;
    relations: number;
    new_characters: number;
    conflicts: TrackConflict[];
    model: string;
  };
}

export interface TrackResultDTO {
  batch_id: string | null;
  /** 更新了几个人物 */
  characters: number;
  events: number;
  states: number;
  /** 需要确认的建议数（关系、新人物，以及设置为需确认的事件和状态） */
  proposals: number;
  conflicts: TrackConflict[];
  skipped?: boolean;
  error?: string;
}

export interface CharacterSettings {
  events_need_confirm: boolean;
  states_need_confirm: boolean;
}

/** 列表 / 表格 / 分类墙用的人物概要 */
export interface CharacterSummaryDTO {
  id: string;
  name: string;
  /** 简介：档案第一段或条目内容的开头 */
  brief: string;
  avatar_image_id: string | null;
  aliases: AliasDTO[];
  tags: CharacterTagDTO[];
  /** 当前（最新一章）的状态：field_key → 值 */
  state: Record<string, { value: string; chapter_id: string | null }>;
  first_chapter_id: string | null;
  last_chapter_id: string | null;
  appearance_count: number;
}

export interface CharactersOverviewDTO {
  branch_id: string;
  characters: CharacterSummaryDTO[];
  dimensions: TagDimensionDTO[];
  state_fields: StateFieldDTO[];
  relations: CharacterRelationDTO[];
  suggestions: CharacterSuggestionDTO[];
  batches: UpdateBatchDTO[];
  /** 待确认的事件、状态数 */
  pending: { events: number; states: number };
  settings: CharacterSettings;
  /** 已定稿但还没跟踪过人物的章节 */
  untracked_chapter_ids: string[];
}

export interface CharacterDetailDTO {
  summary: CharacterSummaryDTO;
  events: CharacterEventDTO[];
  states: CharacterStateDTO[];
  relations: CharacterRelationDTO[];
  appearances: { chapter_id: string; mention_count: number }[];
}

export interface ClassifyResultDTO {
  dimensions: number;
  tags: number;
  aliases: number;
  state_fields: number;
  merges: number;
  model: string;
}

// ---------- M4 编辑交互 ----------
export type SelectionAction = 'rewrite' | 'expand' | 'condense' | 'restyle' | 'custom';

/** 选区改写的结果：AI 先说它理解的意图，再给替换文字 */
export interface SelectionEditDTO {
  understanding: string;
  replacement: string;
  model: string;
}

/** 正文批注（按故事线保存，用引文定位） */
export interface ChapterCommentDTO {
  id: string;
  chapter_id: string;
  quote: string;
  text: string;
  resolved: boolean;
  /** 解决方式说明（如"已按批注修改"） */
  resolution: string;
  created_at: string;
}

/** 按批注修订：每条批注的理解和修改 */
export interface CommentRevisionDTO {
  items: {
    comment_id: string;
    understanding: string;
    /** 要替换的原文；空 = 这条批注不需要改正文（只回复） */
    quote: string;
    replacement: string;
  }[];
  model: string;
}

/** 对话中提议的正文修改（proposal kind=chapter_edit 的 payload） */
export interface ChapterEditPayload {
  chapter_id: string;
  /** 局部修改 */
  quote?: string;
  replacement?: string;
  /** 整章改写 */
  rewrite?: string;
  note: string;
}

/** 撤销 / 重做的一步（M4）：一个章节版本的摘要 */
export interface StepInfoDTO {
  id: string;
  source: ChapterVersionDTO['source'];
  note: string;
  word_count: number;
  created_at: string;
  updated_at: string;
}
/** undo：撤销会撤掉的当前这一步；redo：重做会回到的那一步 */
export interface ChapterStepsDTO {
  undo: StepInfoDTO | null;
  redo: StepInfoDTO | null;
}
export interface StepResultDTO {
  step: StepInfoDTO;
  head: ChapterVersionDTO;
  steps: ChapterStepsDTO;
}

/** 导入草稿的结果：新建的章节 */
export interface DraftImportDTO {
  chapters: ChapterDTO[];
}

/** 修改影响分析（FR-9a） */
export interface ChangeRecordDTO {
  id: string;
  chapter_id: string;
  base_version_id: string | null;
  checked_version_id: string | null;
  status: 'unchecked' | 'checking' | 'checked' | 'reverted';
  /** 分析出改了什么 */
  changes: { what: string }[];
  error: string;
  created_at: string;
  updated_at: string;
  checked_at: string | null;
}
/** 各级别的冲突数：硬冲突 / 可能不一致 / 留意 */
export type ConflictLevels = Record<'hard' | 'maybe' | 'note', number>;
export interface ConflictDTO {
  id: string;
  change_id: string;
  source_chapter_id: string;
  chapter_id: string;
  change: string;
  quote: string;
  problem: string;
  severity: 'hard' | 'maybe' | 'note';
  /** 改后文：把 quote 换成这段 */
  rewrite: string;
  /** 圆回来：在后续章节怎么交代 */
  bridge: string;
  status: 'open' | 'rewritten' | 'bridged' | 'kept' | 'reverted';
  resolution: string;
  created_at: string;
}
/** AI 给出的冲突改法：只是建议，作者确认后才写进正文 */
export interface ConflictFixDTO {
  /** AI 对作者意图的理解、打算怎么改 */
  understanding: string;
  edits: { quote: string; replacement: string }[];
}
/** 待圆事项：写 after_chapter_id 之后的章节时加入上下文 */
export interface BridgeDTO {
  id: string;
  conflict_id: string | null;
  after_chapter_id: string | null;
  text: string;
  status: 'open' | 'done';
  created_at: string;
}
export interface ImpactDTO {
  changes: ChangeRecordDTO[];
  conflicts: ConflictDTO[];
  bridges: BridgeDTO[];
}
/** 一致性检查：发现的问题作为批注标在正文里 */
export interface ConsistencyResultDTO {
  issues: { quote: string; problem: string; suggestion: string }[];
  comments: number;
  model: string;
}
