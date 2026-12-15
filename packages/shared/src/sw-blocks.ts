import { parseLenientJson } from './lenient-json.ts';

/** 结构化输出块类型（architecture §3.3） */
export const SW_BLOCK_KINDS = [
  'outline',
  'beats',
  'proposals',
  'revision',
  'sections',
  'tracker',
  'storymap',
  'characters',
  'length',
] as const;
export type SwBlockKind = (typeof SW_BLOCK_KINDS)[number];

export interface SwBlock {
  kind: string;
  raw: string;
  /** 解析成功时的值 */
  value?: unknown;
  /** 解析失败原因 */
  error?: string;
  repaired?: boolean;
  /** 输出被截断，块没有闭合 */
  truncated?: boolean;
}

export interface SplitResult {
  /** 去掉结构化块后给用户看的文本 */
  text: string;
  blocks: SwBlock[];
}

const FENCE_RE = /```sw:([a-z_]+)[^\n]*\n([\s\S]*?)(?:```|$)/g;

/**
 * 从模型输出中拆出 `sw:*` 结构化块和自然语言文本。
 * 未闭合的最后一个块（输出被截断）也会尝试解析，并标记 truncated。
 */
export function splitSwBlocks(output: string): SplitResult {
  const blocks: SwBlock[] = [];
  const text = output.replace(FENCE_RE, (match, kind: string, body: string) => {
    const truncated = !match.endsWith('```');
    const parsed = parseLenientJson(body);
    const block: SwBlock = { kind, raw: body.trim(), truncated };
    if (parsed.ok) {
      block.value = parsed.value;
      block.repaired = parsed.repaired;
    } else {
      block.error = parsed.error;
    }
    blocks.push(block);
    return '';
  });
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), blocks };
}
