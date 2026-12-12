import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FinalizeResultDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { qk } from '../../queries.ts';
import { useUI, type Notice } from '../../store.ts';

/** 定稿并生成本章摘要（正文没变或摘要被手动改过时不调用模型） */
export function useFinalize(projectId: string) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const setNotice = useUI((s) => s.setNotice);
  return useMutation({
    mutationFn: (chapterId: string) =>
      post<FinalizeResultDTO>(`/projects/${projectId}/chapters/${chapterId}/finalize`),
    onSuccess: (r) => {
      if (r.summary_status === 'error') setError(`已定稿，但摘要生成失败：${r.error ?? ''}`);
      const notice = finalizeNotice(r);
      if (notice) setNotice(notice);
      void qc.invalidateQueries({ queryKey: ['storymap', projectId] });
      void qc.invalidateQueries({ queryKey: ['characters', projectId] });
      qc.setQueryData(qk.summary(projectId, r.chapter.id), r.summary);
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}

/** 定稿后的提示：故事图建议 + 人物更新 + 发现的矛盾 */
export function finalizeNotice(r: FinalizeResultDTO): Notice | null {
  const parts: string[] = [];
  const actions: Notice['actions'] = [];
  const m = r.map;
  if (m?.error) parts.push(`故事图提取没成功：${m.error}`);
  else if (m && (m.nodes || m.edges)) {
    parts.push(
      `AI 从这一章找出了 ${m.nodes} 个事件 / 伏笔、${m.edges} 条关系，作为建议放在故事图上`,
    );
    actions.push('map');
  }
  const c = r.characters;
  if (c?.error) parts.push(`人物跟踪没成功：${c.error}`);
  else if (c && !c.skipped && (c.characters || c.proposals)) {
    let t = `《${r.chapter.title}》更新了 ${c.characters} 个人物（${c.events} 条经历、${c.states} 项状态）`;
    if (c.proposals) t += `，另有 ${c.proposals} 条建议等你确认`;
    if (c.conflicts.length)
      t += `。⚠ 发现 ${c.conflicts.length} 处可能的前后矛盾：${c.conflicts
        .slice(0, 2)
        .map((x) => `${x.name}——${x.issue}`)
        .join('；')}`;
    parts.push(t);
    actions.push('characters');
  }
  const im = r.impact;
  if (im?.error) parts.push(`检查这次修改对后文的影响没成功：${im.error}`);
  else if (im)
    parts.push(
      !im.changes
        ? '这次修改没有改变故事事实，不影响后文'
        : im.conflicts
          ? `这次修改改变了 ${im.changes} 处事实，后文有 ${im.conflicts} 处可能对不上`
          : `这次修改改变了 ${im.changes} 处事实，后文没发现对不上的地方`,
    );
  if (im?.conflicts) actions.push('timeline');
  return parts.length ? { text: `已定稿。${parts.join('。')}。`, actions } : null;
}
