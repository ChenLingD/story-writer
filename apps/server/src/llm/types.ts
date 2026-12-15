export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ContentPart[];
}

export interface StreamOptions {
  model: string;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  signal?: AbortSignal;
  /** 推理模型在写正文之前输出的思考内容，逐段回调（只用来显示进度，不保存） */
  onThinking?: (text: string) => void;
}

export interface StreamResult {
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  finish_reason?: string | null;
}

export interface LLMProvider {
  /** 流式生成，逐段 yield 文本；返回值为 usage 等信息 */
  stream(messages: ChatMessage[], opts: StreamOptions): AsyncGenerator<string, StreamResult>;
  listModels(): Promise<string[]>;
}

/**
 * 单次请求的输出上限，防止失控生成（PRD 非功能需求）。
 * 推理模型的思考过程也算在里面：给 8192 时，常常还没写出结果就用完了。
 */
export const DEFAULT_MAX_TOKENS = 32_768;
/** 有的服务不接受这么大的上限，被拒绝时退回这个值 */
export const FALLBACK_MAX_TOKENS = 8192;
