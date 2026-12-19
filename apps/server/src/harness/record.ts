import type { AgendaItemDTO, BibleEntryDTO, SwBlock } from '@sw/shared';
import { splitSwBlocks } from '@sw/shared';
import type { Repos } from '../repo/index.ts';
import { render } from './prompts.ts';

const KINDS = ['proposals', 'agenda', 'length'];

/** 对话记录里去掉登记用的代码块：留着的话，模型会照着旧消息继续输出 */
export const withoutRecords = (text: string) =>
  text.replace(/```sw:(?:proposals|agenda|length)\b[\s\S]*?(?:```|$)/g, '').trim();

/**
 * 聊完一轮之后，另外调用一次模型，把作者定下的东西记下来（设定、结论、篇幅）。
 * 聊天本身不管登记：一边构思一边填表，想法会变得又干又像模板。
 */
export async function recordTurn(
  repos: Repos,
  opts: {
    title: string;
    before: string;
    author: string;
    partner: string;
    bible: BibleEntryDTO[];
    agenda: AgendaItemDTO[];
    signal?: AbortSignal;
  },
): Promise<SwBlock[]> {
  const route = repos.providers.resolve('extract');
  const said = `${opts.author}\n${opts.partner}`;
  const prompt = render(repos.prompts.get('mode.record'), {
    title: opts.title,
    // 聊到的条目给全文，才能写出改后的完整内容；其余只给名字，免得重复记
    existing:
      opts.bible
        .map((b) => (said.includes(b.name) ? `- ${b.name}：${b.content}` : `- ${b.name}`))
        .join('\n') || '（还没有）',
    open:
      opts.agenda
        .filter((i) => i.status === 'open')
        .map((i) => `[Q${i.ref_no}] ${i.title}`)
        .join('\n') || '（没有）',
    before: opts.before || '（没有）',
    author: opts.author,
    partner: opts.partner,
  });
  let out = '';
  const gen = route.client.stream([{ role: 'user', content: prompt }], {
    model: route.model,
    temperature: 0.2,
    signal: opts.signal,
  });
  for await (const text of gen) out += text;
  return splitSwBlocks(out).blocks.filter((b) => KINDS.includes(b.kind) && b.value !== undefined);
}
