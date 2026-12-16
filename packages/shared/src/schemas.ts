import { z } from 'zod';

export const writingPaceSchema = z.enum([
  'planned',
  'beat_by_beat',
  'cowrite',
  'freeform',
  'quick',
]);
export const workModeSchema = z.enum(['brainstorm', 'outline', 'beats', 'write', 'revise']);
export const chapterStatusSchema = z.enum(['empty', 'planning', 'draft', 'final']);
export const taskKindSchema = z.enum([
  'chat',
  'outline',
  'beats',
  'write',
  'revise',
  'summarize',
  'extract',
  'consistency',
  'vision_describe',
  'polish',
]);

// ---------- 模型配置 ----------
export const providerParamsSchema = z
  .object({
    temperature: z.number().min(0).max(2).optional(),
    top_p: z.number().min(0).max(1).optional(),
    max_tokens: z.number().int().positive().optional(),
  })
  .partial();

export const providerInputSchema = z.object({
  name: z.string().min(1),
  base_url: z.string().url(),
  /** 不传或传空字符串时保留原 key（更新场景） */
  api_key: z.string().optional(),
  default_model: z.string().default(''),
  params: providerParamsSchema.default({}),
});
export type ProviderInput = z.input<typeof providerInputSchema>;

export const taskRouteInputSchema = z.object({
  provider_id: z.string(),
  model: z.string().min(1),
});

// ---------- 项目 ----------
export const wordTargetSchema = z.number().int().min(100).max(10_000_000).nullable();

export const projectInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  default_pace: writingPaceSchema.default('planned'),
  custom_system_prompt: z.string().default(''),
  /** 全书目标字数 / 每章默认字数；null = 没定 */
  target_words: wordTargetSchema.default(null),
  chapter_words: wordTargetSchema.default(null),
  /** 字数按什么计：zh = 中文字，en = 英文单词 */
  length_unit: z.enum(['zh', 'en']).default('zh'),
});
export type ProjectInput = z.input<typeof projectInputSchema>;

// ---------- 大纲 / 节拍 ----------
export const outlineChapterSchema = z.object({
  title: z.string().default(''),
  gist: z.string().default(''),
});
export const outlineSchema = z.object({
  logline: z.string().default(''),
  synopsis: z.string().default(''),
  arcs: z.array(z.string()).default([]),
  chapters: z.array(outlineChapterSchema).default([]),
});
export type Outline = z.output<typeof outlineSchema>;

export const beatSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  notes: z.string().default(''),
});
export const beatsSchema = z.array(beatSchema);
export type Beat = z.output<typeof beatSchema>;

// ---------- 回合 ----------
export const turnRequestSchema = z.object({
  conversation_id: z.string(),
  /** 新消息挂在哪个父消息下；不传则接在 active leaf 后 */
  parent_id: z.string().nullable().optional(),
  mode: workModeSchema,
  /** 用户输入；regenerate 时为空 */
  input: z.string().default(''),
  /** 重新生成：对 parent_id 指向的用户消息重新回复 */
  regenerate: z.boolean().default(false),
  chapter_id: z.string().nullable().optional(),
  /** 写作模式的变体（M4）：continue = 在章末接着写，不受写作节奏限制 */
  /** direct = 不管写作节奏，直接写出整章（没有确认节拍也可以） */
  write_action: z.enum(['continue', 'direct']).optional(),
  /** 用"我的模板"里的某个按钮模板发起 */
  template_id: z.string().optional(),
});
export type TurnRequest = z.input<typeof turnRequestSchema>;

// ---------- 篇幅（sw:length） ----------
const looseWords = z.coerce.number().int().positive().nullable().catch(null).default(null);
/** 模型按作者的想法建议的篇幅，作者点"采用"后写进项目 */
export const lengthBlockSchema = z.object({
  total_words: looseWords,
  chapters: looseWords,
  chapter_words: looseWords,
  reason: z.coerce.string().default(''),
});

// ---------- 我的模板 ----------
export const customTemplateInputSchema = z.object({
  name: z.string().trim().min(1, '请填写模板名称').max(40, '模板名称太长了'),
  mode: workModeSchema,
  usage: z.enum(['button', 'always']).default('button'),
  content: z.string().trim().min(1, '请填写模板内容'),
  enabled: z.boolean().default(true),
  /** null = 所有项目都能用 */
  project_id: z.string().nullable().default(null),
});
export type CustomTemplateInput = z.output<typeof customTemplateInputSchema>;

/** AI 润色模板：只返回改写结果，不保存 */
export const templatePolishInputSchema = z.object({
  name: z.string().default(''),
  mode: workModeSchema,
  usage: z.enum(['button', 'always']).default('button'),
  content: z.string().trim().min(1, '先写几句你想要什么，再让 AI 润色'),
  /** 这次想怎么改（可选） */
  instruction: z.string().default(''),
  /** 上一次润色的结果（重新生成时带上，换个写法） */
  previous: z.string().default(''),
});
export interface TemplatePolishDTO {
  /** AI 对作者意图的理解 */
  understanding: string;
  content: string;
  /** 补充、改动了什么 */
  changes: string[];
}

// ---------- 设定集（M2） ----------
export const bibleTypeSchema = z.enum([
  'character',
  'location',
  'faction',
  'item',
  'lore',
  'other',
]);
export type BibleType = z.output<typeof bibleTypeSchema>;
export const selectiveLogicSchema = z.enum(['and_any', 'and_all', 'not_any', 'not_all']);
export type SelectiveLogic = z.output<typeof selectiveLogicSchema>;
export const bibleSourceSchema = z.enum(['manual', 'ai', 'st_worldbook', 'st_card', 'draft']);

export const bibleEntryInputSchema = z.object({
  type: bibleTypeSchema.default('other'),
  name: z.string().trim().min(1),
  keys: z.array(z.string()).default([]),
  secondary_keys: z.array(z.string()).default([]),
  selective_logic: selectiveLogicSchema.default('and_any'),
  content: z.string().default(''),
  constant: z.boolean().default(false),
  priority: z.number().int().default(100),
  enabled: z.boolean().default(true),
  source: bibleSourceSchema.default('manual'),
  /** 导入时保留的原始字段（ST position/depth 等），回导时还原 */
  source_meta: z.record(z.string(), z.unknown()).default({}),
  notes: z.string().default(''),
});
export type BibleEntryInput = z.input<typeof bibleEntryInputSchema>;

/** 模型写的类型可能是中文，统一归一 */
export function normalizeBibleType(t: unknown): BibleType {
  const s = String(t ?? '')
    .trim()
    .toLowerCase();
  const parsed = bibleTypeSchema.safeParse(s);
  if (parsed.success) return parsed.data;
  if (/人物|角色|人|char/.test(s)) return 'character';
  if (/地点|地方|场所|城|loc|place/.test(s)) return 'location';
  if (/势力|组织|门派|阵营|家族|fac|org/.test(s)) return 'faction';
  if (/物品|道具|法宝|武器|item|obj/.test(s)) return 'item';
  if (/设定|规则|世界|历史|lore|rule|world/.test(s)) return 'lore';
  return 'other';
}

// ---------- 风格卡 ----------
export const styleGuideSchema = z.object({
  voice: z.string().default(''),
  pov: z.string().default(''),
  tense: z.string().default(''),
  pacing: z.string().default(''),
  banned: z.array(z.string()).default([]),
  samples: z.array(z.string()).default([]),
  notes: z.string().default(''),
});
export type StyleGuide = z.output<typeof styleGuideSchema>;

// ---------- 提议（sw:proposals） ----------
export const proposalItemSchema = z.object({
  op: z.enum(['add', 'update', 'delete']).catch('add'),
  kind: z.string().default('bible'),
  targetName: z.string().optional(),
  data: z.record(z.string(), z.unknown()).default({}),
  reason: z.string().default(''),
});
export type ProposalItem = z.output<typeof proposalItemSchema>;

// ---------- 待办（未定问题与阶段必备项） ----------
export const agendaStageSchema = z.enum(['brainstorm', 'outline', 'writing']);
export const agendaStatusSchema = z.enum(['open', 'decided', 'dropped']);

export const agendaInputSchema = z.object({
  title: z.string().trim().min(1, '请填写问题'),
  detail: z.string().default(''),
  stage: agendaStageSchema.default('brainstorm'),
});
export const agendaUpdateSchema = z.object({
  title: z.string().trim().min(1).optional(),
  detail: z.string().optional(),
  status: agendaStatusSchema.optional(),
  resolution: z.string().optional(),
  /** writing：先不管，写到相关章节时再定 */
  stage: agendaStageSchema.optional(),
});
export type AgendaUpdate = z.output<typeof agendaUpdateSchema>;

/** 逐项校验：某一项写坏了只丢这一项，不连累同一批里的其他项 */
const lenientList = <T extends z.ZodType>(item: T) =>
  z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((list) =>
      list.flatMap((v): z.output<T>[] => {
        const r = item.safeParse(v);
        return r.success ? [r.data] : [];
      }),
    );

/** 模型引用待定问题：ref 可写 "Q3"、3 或 "Q8/Q12"；漏写编号时用 title 对上 */
const agendaRefFields = {
  ref: z
    .union([z.string(), z.number()])
    .nullish()
    .transform((r) => (String(r ?? '').match(/\d+/g) ?? []).map(Number)),
  title: z.string().trim().catch('').default(''),
};

/** 模型输出的 sw:agenda 块（宽松）：登记新问题、定下结论、关闭不用再答的问题 */
export const agendaBlockSchema = z.object({
  add: lenientList(
    z.object({
      title: z.coerce.string().trim().min(1),
      detail: z.coerce.string().default(''),
      /** frame：影响主线走向，现在就要定；detail：写到那一章再定 */
      level: z.enum(['frame', 'detail']).catch('frame').default('frame'),
    }),
  ),
  resolve: lenientList(
    z.object({ ...agendaRefFields, resolution: z.coerce.string().trim().min(1) }),
  ),
  drop: lenientList(
    z.preprocess(
      (v) => (typeof v === 'string' || typeof v === 'number' ? { ref: v } : v),
      z.object({ ...agendaRefFields, reason: z.string().trim().catch('').default('') }),
    ),
  ),
});
export type AgendaBlock = z.output<typeof agendaBlockSchema>;

// ---------- 人物画像（FR-18） ----------
export const sectionInjectSchema = z.enum(['always', 'on_keyword', 'never']);
export type SectionInject = z.output<typeof sectionInjectSchema>;

export const templateSectionSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .regex(/^[\w一-鿿-]+$/, '分段键只能包含文字、数字、下划线'),
  label: z.string().trim().min(1, '请填写分段名称'),
  hint: z.string().default(''),
  inject: sectionInjectSchema.default('always'),
  keywords: z.array(z.string()).default([]),
  origin: z.enum(['default', 'world', 'user']).default('user'),
});
export type TemplateSection = z.output<typeof templateSectionSchema>;
export const sectionTemplateSchema = z.array(templateSectionSchema);

export const imageLabelSchema = z.enum([
  'face',
  'full_body',
  'hands',
  'feet',
  'outfit',
  'hair',
  'custom',
]);
export type ImageLabel = z.output<typeof imageLabelSchema>;

export const imageUpdateSchema = z.object({
  label: imageLabelSchema.optional(),
  custom_label: z.string().optional(),
  note: z.string().optional(),
  target_section_keys: z.array(z.string()).optional(),
  order_index: z.number().int().optional(),
});

export const polishPresetSchema = z.enum(['polish', 'vivid', 'concise', 'specific', 'custom']);
export type PolishPreset = z.output<typeof polishPresetSchema>;

export const sectionUpdateSchema = z.object({
  content: z.string().optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  inject: z.enum(['inherit', 'always', 'on_keyword', 'never']).optional(),
  order_index: z.number().int().optional(),
});
export type SectionUpdate = z.output<typeof sectionUpdateSchema>;

export const describeRequestSchema = z.object({
  section_keys: z.array(z.string()).optional(),
  image_ids: z.array(z.string()).optional(),
});
export const polishRequestSchema = z.object({
  section_keys: z.array(z.string()).min(1),
  preset: polishPresetSchema.default('polish'),
  instruction: z.string().default(''),
  allow_new_details: z.boolean().default(false),
});

// ---------- 故事图（M3.5） ----------
export const storyNodeKindSchema = z.enum(['event', 'foreshadow']);
export const storyEdgeKindSchema = z.enum(['sequence', 'cause', 'foreshadow', 'conflict']);
export type StoryEdgeKind = z.output<typeof storyEdgeKindSchema>;

export const storyNodeInputSchema = z.object({
  kind: storyNodeKindSchema.default('event'),
  title: z.string().trim().min(1, '请填写事件标题'),
  description: z.string().default(''),
  chapter_id: z.string().nullable().default(null),
  anchor: z.object({ quote: z.string() }).nullable().default(null),
  story_time: z.string().default(''),
  story_time_sort: z.number().nullable().default(null),
  character_ids: z.array(z.string()).default([]),
  importance: z.number().int().min(1).max(3).default(2),
  plotline: z.string().default(''),
});
export type StoryNodeInput = z.output<typeof storyNodeInputSchema>;

export const storyEdgeInputSchema = z.object({
  from_node_id: z.string(),
  to_node_id: z.string(),
  kind: storyEdgeKindSchema.default('sequence'),
  label: z.string().default(''),
});

export const mapViewSchema = z.enum(['narrative', 'story_time']);
export type MapView = z.output<typeof mapViewSchema>;

// ---------- 人物管理（FR-19） ----------
export const relationTypeSchema = z
  .enum(['family', 'lover', 'mentor', 'friend', 'ally', 'enemy', 'superior', 'custom'])
  .catch('custom');

export const relationInputSchema = z.object({
  from_entry_id: z.string().min(1),
  to_entry_id: z.string().min(1),
  type: relationTypeSchema.default('custom'),
  label: z.string().default(''),
  directed: z.boolean().default(false),
  since_chapter_id: z.string().nullable().default(null),
  until_chapter_id: z.string().nullable().default(null),
  note: z.string().default(''),
});

export const relationPatchSchema = z
  .object({
    type: relationTypeSchema,
    label: z.string(),
    directed: z.boolean(),
    since_chapter_id: z.string().nullable(),
    until_chapter_id: z.string().nullable(),
    note: z.string(),
  })
  .partial();

export const dimensionInputSchema = z.object({
  name: z.string().trim().min(1, '请填写维度名称'),
  values: z
    .array(z.object({ value: z.string().trim().min(1), color: z.string().default('') }))
    .default([]),
  linked_section_key: z.string().nullable().default(null),
});

export const characterEventInputSchema = z.object({
  entry_id: z.string().min(1),
  chapter_id: z.string().min(1),
  content: z.string().trim().min(1, '请填写事件内容'),
  importance: z.number().int().min(1).max(3).default(2),
  story_node_id: z.string().nullable().default(null),
});

export const characterStateInputSchema = z.object({
  entry_id: z.string().min(1),
  field_key: z.string().min(1),
  value: z.string().default(''),
  chapter_id: z.string().nullable().default(null),
});

// ---------- M4 编辑交互 ----------
export const selectionEditSchema = z.object({
  quote: z.string().min(1, '请先选中要改的文字'),
  /** 选区前后的文字，帮助 AI 衔接 */
  before: z.string().default(''),
  after: z.string().default(''),
  action: z.enum(['rewrite', 'expand', 'condense', 'restyle', 'custom']),
  instruction: z.string().default(''),
  /** 上一次的结果，用于"再调整" */
  previous: z.string().default(''),
});

/** 导入草稿（M5）：切好的章节 */
export const draftImportSchema = z.object({
  chapters: z
    .array(z.object({ title: z.string().default(''), content: z.string().default('') }))
    .min(1, '没有可导入的章节')
    .max(3000, '章节太多了（超过 3000 章），请分几次导入'),
  file_name: z.string().max(200).optional(),
});
