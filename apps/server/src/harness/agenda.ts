import type { SwBlock } from '@sw/shared';
import type { AgendaRepo } from '../repo/agenda.ts';
import type { Repos } from '../repo/index.ts';

/** 上下文组装需要的待办数据 */
export function agendaInput(agenda: AgendaRepo, projectId: string) {
  const items = agenda.list(projectId);
  const { brainstorm } = agenda.readiness(projectId, items);
  return { items, brainstormReady: { done: brainstorm.done, total: brainstorm.total } };
}

/** 处理回复里的 sw:agenda 块：新问题直接登记，结论变成待确认提议 */
export function applyAgendaBlocks(
  repos: Repos,
  projectId: string,
  messageId: string,
  blocks: SwBlock[],
) {
  for (const b of blocks) {
    if (b.kind !== 'agenda' || b.value === undefined) continue;
    const { resolves } = repos.agenda.applyBlock(projectId, messageId, b.value);
    for (const r of resolves)
      repos.proposals.createAgendaResolve(projectId, messageId, r.item, r.resolution);
  }
}
