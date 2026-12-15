import type { MessageDTO, SwBlock } from '@sw/shared';
import type { AgendaRepo } from '../repo/agenda.ts';
import type { Repos } from '../repo/index.ts';

/** 上下文组装需要的待办数据 */
export function agendaInput(
  agenda: AgendaRepo,
  projectId: string,
  history: Pick<MessageDTO, 'role' | 'content' | 'created_at'>[],
) {
  const items = agenda.list(projectId);
  const { brainstorm } = agenda.readiness(projectId, items);
  // AI 上次回复之后，作者在待办页处理掉的问题：对话记录里看不到，要单独告诉模型
  // （失败的回复不算：模型并没有看到）
  const since = history.findLast((m) => m.role === 'assistant' && m.content.trim())?.created_at;
  const justAnswered = since
    ? items.filter((i) => i.status !== 'open' && !i.resolved_message_id && i.resolved_at! > since)
    : [];
  return {
    items,
    justAnswered,
    brainstormReady: { done: brainstorm.done, total: brainstorm.total },
  };
}

/** 处理回复里的 sw:agenda 块：登记新问题，关闭作者已经答过的问题（对话里显示结果，可撤销） */
export function applyAgendaBlocks(
  repos: Repos,
  projectId: string,
  messageId: string,
  blocks: SwBlock[],
) {
  for (const b of blocks) {
    if (b.kind !== 'agenda' || b.value === undefined) continue;
    repos.agenda.applyBlock(projectId, messageId, b.value);
  }
}
