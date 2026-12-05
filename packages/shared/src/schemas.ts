import { z } from 'zod';

export const writingPaceSchema = z.enum(['planned', 'beat_by_beat', 'cowrite', 'freeform', 'quick']);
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
export const projectInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  default_pace: writingPaceSchema.default('planned'),
  custom_system_prompt: z.string().default(''),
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
});
export type TurnRequest = z.input<typeof turnRequestSchema>;
