import type { TaskKind } from '@sw/shared';
import type { BibleEntryDTO } from '@sw/shared';
import { splitSwBlocks } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import { isDropped } from '../llm/errors.ts';
import type { Repos } from '../repo/index.ts';

/** 结构化提取类任务（故事图、人物跟踪）共用的小工具 */
export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
export const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function callModel(
  repos: Repos,
  system: string,
  signal?: AbortSignal,
  kind = 'storymap',
  label = '故事图内容',
  task: TaskKind = 'extract',
): Promise<{ value: Obj; model: string }> {
  const route = repos.providers.resolve(task);
  const request = async () => {
    let out = '';
    const gen = route.client.stream(
      [
        { role: 'system', content: system },
        { role: 'user', content: `请按要求输出 sw:${kind}。` },
      ],
      {
        model: route.model,
        temperature: route.params.temperature,
        max_tokens: route.params.max_tokens,
        signal,
      },
    );
    for (;;) {
      const r = await gen.next();
      if (r.done) return { out, cut: r.value?.finish_reason === 'length' };
      out += r.value;
    }
  };
  // 思考时间长，偶尔会断线：自动重来一次，还断就告诉作者
  const { out, cut } = await request().catch((e: unknown) => {
    if (signal?.aborted || !isDropped(e)) throw e;
    return request();
  });
  const block = splitSwBlocks(out).blocks.find((b) => b.kind === kind);
  if (cut && (!block || block.truncated))
    throw new HttpError(
      502,
      'AI 想得太久，输出额度用完了还没写出完整结果。再试一次通常就行；反复出现时，在设置里把"单次最大输出"调大。',
    );
  if (!block || !isObj(block.value))
    throw new HttpError(502, `模型没有按格式返回${label}${block?.error ? `：${block.error}` : ''}`);
  return { value: block.value, model: route.model };
}

export function characterIndex(entries: BibleEntryDTO[]) {
  const chars = entries.filter((e) => e.type === 'character' && e.enabled);
  const byName = new Map<string, string>();
  for (const c of chars) {
    byName.set(c.name, c.id);
    for (const k of c.keys) if (!k.startsWith('/')) byName.set(k, c.id);
  }
  return {
    names: chars.map((c) => c.name).join('、') || '（设定集里还没有人物）',
    ids: (names: unknown) =>
      Array.isArray(names)
        ? [...new Set(names.map((n) => byName.get(str(n))).filter((x): x is string => !!x))]
        : [],
    nameOf: new Map(chars.map((c) => [c.id, c.name])),
  };
}

/** 引文必须能在正文里找到，否则不保存定位 */
export function anchorOf(quote: unknown, text: string): { quote: string } | null {
  const q = str(quote).replace(/^["“「]|["”」]$/g, '');
  if (q.length < 4) return null;
  if (text.includes(q)) return { quote: q };
  const head = q.slice(0, 12);
  if (text.includes(head)) return { quote: head };
  // 模型常把标点、引号改掉：去掉标点后逐段找一小截能在原文里对上的
  const parts = q.split(/[\s，。！？、；：“”‘’"'「」…—,.!?;:]+/).filter((x) => x.length >= 6);
  for (const part of parts) if (text.includes(part)) return { quote: part };
  for (let i = 0; i + 8 <= q.length; i += 4) {
    const w = q.slice(i, i + 8);
    if (text.includes(w)) return { quote: w };
  }
  return null;
}
