import type { TurnEvent, TurnRequest } from '@sw/shared';

import { tr, trMsg } from './i18n';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(trMsg(message));
  }
}

/**
 * 网页正在关闭：普通请求会被浏览器取消，这时发出的保存请求加 keepalive 让它发完。
 * 浏览器只给 64KB，更长的正文靠本地草稿兜底，下次打开时补存。
 */
let leaving = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    leaving = true;
    // 很多输入框是"离开时保存"，关网页不会触发离开，这里补上
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  window.addEventListener('pageshow', () => {
    leaving = false;
  });
}

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    keepalive: leaving && method !== 'GET',
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = (JSON.parse(text) as { error?: string }).error ?? text;
    } catch {
      /* 非 JSON */
    }
    throw new ApiError(res.status, msg || tr('请求失败 ({0})', res.status));
  }
  return (text ? JSON.parse(text) : null) as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: unknown, signal?: AbortSignal) =>
  api<T>('POST', path, body ?? {}, signal);
export const put = <T>(path: string, body: unknown) => api<T>('PUT', path, body);
export const del = <T>(path: string) => api<T>('DELETE', path);

/** 服务端每 2 秒发一次心跳；这么久什么都没收到，就是连接断了 */
const LOST_CHECK_MS = 5000;
const LOST_AFTER_CHECKS = 4;

/**
 * 发起一次回合，逐个回调 SSE 事件。没有正常结束（断线、服务重启）时抛错，不会一直等下去。
 * req 为 null 时不发起新的，而是接上这个项目还在生成的回复（没有就直接返回）。
 */
export async function streamTurn(
  projectId: string,
  req: TurnRequest | null,
  onEvent: (e: TurnEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const lost = new AbortController();
  // 数次数而不是看时间差：电脑睡眠后醒来时，定时器只会多走一次，不会误判
  let silent = 0;
  const watch = setInterval(() => {
    if (++silent >= LOST_AFTER_CHECKS) lost.abort();
  }, LOST_CHECK_MS);
  let finished = false;
  let events = 0;
  try {
    await readTurn(projectId, req, AbortSignal.any([signal, lost.signal]), (e) => {
      silent = 0;
      events++;
      if (e.type === 'done' || e.type === 'error') finished = true;
      onEvent(e);
    });
  } catch (e) {
    if (signal.aborted || (e instanceof ApiError && e.message)) throw e;
    // 网络层的报错（Failed to fetch 之类）对作者没有意义，统一成下面的说明
  } finally {
    clearInterval(watch);
  }
  if (!finished && !signal.aborted && (req || events))
    throw new Error(
      tr(
        '和 Story Writer 服务的连接断了，这次回复没有完成。服务可能刚重启过，稍等几秒再点"↻ 重新生成"；还是不行，就看看启动它的窗口是不是关了。',
      ),
    );
}

async function readTurn(
  projectId: string,
  req: TurnRequest | null,
  signal: AbortSignal,
  onEvent: (e: TurnEvent) => void,
): Promise<void> {
  const res = req
    ? await fetch(`/api/projects/${projectId}/turns`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal,
      })
    : await fetch(`/api/projects/${projectId}/turns/live`, { signal });
  if (res.status === 204) return;
  if (!res.ok || !res.body) throw new ApiError(res.status, await res.text());
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = raw
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (!data) continue;
      const ev = JSON.parse(data) as TurnEvent;
      onEvent(
        ev.type === 'error'
          ? { ...ev, error: trMsg(ev.error) }
          : ev.type === 'status'
            ? { ...ev, text: trMsg(ev.text) }
            : ev,
      );
    }
  }
}
