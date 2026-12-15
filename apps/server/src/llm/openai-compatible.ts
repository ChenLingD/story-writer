import OpenAI from 'openai';
import type { ChatMessage, LLMProvider, StreamOptions, StreamResult } from './types.ts';
import { DEFAULT_MAX_TOKENS, FALLBACK_MAX_TOKENS } from './types.ts';

/** 适配所有 OpenAI 兼容服务：DeepSeek、OpenRouter、Ollama、LM Studio、各类中转 */
export class OpenAICompatibleProvider implements LLMProvider {
  private client: OpenAI;

  constructor(baseURL: string, apiKey: string) {
    this.client = new OpenAI({
      baseURL,
      apiKey: apiKey || 'no-key',
      maxRetries: 2,
      timeout: 10 * 60 * 1000,
    });
  }

  async *stream(
    messages: ChatMessage[],
    opts: StreamOptions,
  ): AsyncGenerator<string, StreamResult> {
    const open = (max_tokens: number) =>
      this.client.chat.completions.create(
        {
          model: opts.model,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          stream: true,
          stream_options: { include_usage: true },
          temperature: opts.temperature,
          top_p: opts.top_p,
          max_tokens,
        },
        { signal: opts.signal },
      );
    const stream = await open(opts.max_tokens ?? DEFAULT_MAX_TOKENS).catch((e: unknown) => {
      // 用户没有自己设上限，而服务嫌默认值太大：换小一点再发
      const tooBig =
        !opts.max_tokens &&
        e instanceof OpenAI.APIError &&
        (e.status === 400 || e.status === 422) &&
        /max_tokens|max_completion_tokens|context length|maximum context/i.test(e.message);
      if (!tooBig) throw e;
      return open(FALLBACK_MAX_TOKENS);
    });
    const result: StreamResult = {};
    for await (const chunk of stream) {
      const choice = chunk.choices[0];
      const text = choice?.delta?.content;
      if (text) yield text;
      if (choice?.finish_reason) result.finish_reason = choice.finish_reason;
      if (chunk.usage) result.usage = chunk.usage;
    }
    return result;
  }

  async listModels(): Promise<string[]> {
    const page = await this.client.models.list();
    const ids: string[] = [];
    for await (const m of page) ids.push(m.id);
    return ids.sort();
  }
}
