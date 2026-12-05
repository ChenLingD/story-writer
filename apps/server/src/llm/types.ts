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

/** 单次请求的输出上限，防止失控生成（PRD 非功能需求） */
export const DEFAULT_MAX_TOKENS = 8192;
