import type { SSEStreamingApi } from 'hono/streaming';
import type { TurnEvent, TurnRequest } from '@sw/shared';

type Resume = Extract<TurnEvent, { type: 'resume' }>;

/** 正在生成的一次回合。事件同时发给所有正在看的页面，并留一份给后来接上的页面 */
class LiveTurn {
  private readonly abort = new AbortController();
  private readonly viewers = new Set<(e: TurnEvent) => void>();
  /** start / context / status 等，按顺序 */
  private readonly notes: TurnEvent[] = [];
  private text = '';
  private thinking: TurnEvent | null = null;
  readonly finished: Promise<void>;

  constructor(
    private readonly resume: Resume,
    run: (emit: (e: TurnEvent) => void, signal: AbortSignal) => Promise<void>,
  ) {
    this.finished = run((e) => this.emit(e), this.abort.signal);
  }

  private emit(e: TurnEvent) {
    if (e.type === 'delta') this.text += e.text;
    else if (e.type === 'thinking') this.thinking = e;
    else if (e.type !== 'chapter_delta') this.notes.push(e);
    for (const send of this.viewers) send(e);
  }

  stop() {
    this.abort.abort();
  }

  /** 把这次回合推给一个页面，直到写完或页面关掉。页面关掉不影响继续生成 */
  async watch(stream: SSEStreamingApi, resuming: boolean) {
    let last: Promise<unknown> = Promise.resolve();
    const send = (e: TurnEvent) => {
      last = stream.writeSSE({ data: JSON.stringify(e) }).catch(() => {});
    };
    let closed = false;
    const gone = new Promise<void>((r) =>
      stream.onAbort(() => {
        closed = true;
        r();
      }),
    );
    // 先补上已经发生的
    if (resuming) send(this.resume);
    const isEnd = (e: TurnEvent) => e.type === 'done' || e.type === 'error';
    for (const e of this.notes) if (!isEnd(e)) send(e);
    if (this.thinking) send(this.thinking);
    if (this.text) send({ type: 'delta', text: this.text });
    for (const e of this.notes) if (isEnd(e)) send(e);
    this.viewers.add(send);
    const ping = setInterval(() => send({ type: 'ping' }), 2000);
    await Promise.race([this.finished, gone]);
    clearInterval(ping);
    this.viewers.delete(send);
    if (!closed) await last;
  }
}

/** 各项目正在生成的回合：只在内存里，服务重启就没有了 */
export class LiveTurns {
  private readonly live = new Map<string, Set<LiveTurn>>();

  start(
    projectId: string,
    req: Partial<TurnRequest>,
    run: (emit: (e: TurnEvent) => void, signal: AbortSignal) => Promise<void>,
    describe: (e: unknown) => string,
  ): LiveTurn {
    const set = this.live.get(projectId) ?? new Set();
    this.live.set(projectId, set);
    const turn = new LiveTurn(
      {
        type: 'resume',
        mode: req.mode ?? 'brainstorm',
        chapter_id: req.chapter_id ?? null,
        append: req.write_action === 'continue',
        started_at: Date.now(),
      },
      async (emit, signal) => {
        try {
          await run(emit, signal);
        } catch (e) {
          emit({ type: 'error', error: describe(e) });
        } finally {
          set.delete(turn);
          if (!set.size) this.live.delete(projectId);
        }
      },
    );
    set.add(turn);
    return turn;
  }

  latest(projectId: string): LiveTurn | undefined {
    return [...(this.live.get(projectId) ?? [])].at(-1);
  }

  stop(projectId: string): number {
    const all = [...(this.live.get(projectId) ?? [])];
    for (const t of all) t.stop();
    return all.length;
  }
}
