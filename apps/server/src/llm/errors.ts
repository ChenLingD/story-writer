import OpenAI from 'openai';

/** 连上了（或正在连），但很久没有收到任何内容 */
export class StalledError extends Error {
  constructor(ms: number) {
    super(
      `等了 ${Math.round(ms / 60_000)} 分钟，AI 一直没有新内容，已经停下。可能是模型服务太忙或网络卡住了，点“重新生成”再试一次。`,
    );
  }
}

/** 输出到一半连接断了。SDK 只会重试"没连上"，这种要自己处理 */
export function isDropped(e: unknown): boolean {
  if (!(e instanceof Error) || e.name === 'AbortError') return false;
  const code = (x: unknown) => String((x as { code?: unknown } | undefined)?.code ?? '');
  return (
    /^(terminated|premature close|other side closed|socket hang up)$/i.test(e.message) ||
    /^(UND_ERR_SOCKET|UND_ERR_BODY_TIMEOUT|ECONNRESET|EPIPE|ETIMEDOUT|ERR_STREAM_PREMATURE_CLOSE)$/.test(
      code(e) || code(e.cause),
    )
  );
}

/** 把模型服务的报错翻译成作者能看懂、知道下一步怎么做的中文提示 */
export function describeLLMError(e: unknown): string {
  if (e instanceof OpenAI.APIConnectionTimeoutError) {
    return '连接模型服务超时（网络不稳定，或需要代理才能访问）。可以点“重新生成”再试一次。';
  }
  if (e instanceof OpenAI.APIConnectionError) {
    return '连不上模型服务（网络问题，或 Base URL 填错了）。检查网络后点“重新生成”再试。';
  }
  if (e instanceof OpenAI.APIError) {
    const detail = e.message ? `（${e.message}）` : '';
    switch (e.status) {
      case 401:
        return `API key 无效或已失效，请到设置里检查${detail}`;
      case 402:
        return `账户余额不足，请到服务商后台充值${detail}`;
      case 404:
        return `找不到这个模型或接口，请到设置里检查模型名和 Base URL${detail}`;
      case 429:
        return `请求太频繁或额度已用完，稍等一会儿再试${detail}`;
    }
    if (e.status && e.status >= 500) {
      return `模型服务暂时出错（${e.status}），稍后点“重新生成”再试${detail}`;
    }
  }
  if (isDropped(e))
    return '和模型服务的连接中途断了，没有收到完整结果。一般是网络波动，再试一次就行。';
  return e instanceof Error ? e.message : String(e);
}
