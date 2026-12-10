import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FinalizeResultDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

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
      const m = r.map;
      if (m?.error) setNotice({ text: `已定稿。故事图提取没成功：${m.error}` });
      else if (m && (m.nodes || m.edges))
        setNotice({
          text: `已定稿。AI 从这一章找出了 ${m.nodes} 个事件 / 伏笔、${m.edges} 条关系，作为建议放在故事图上，等你确认。`,
          action: 'map',
        });
      void qc.invalidateQueries({ queryKey: ['storymap', projectId] });
      qc.setQueryData(qk.summary(projectId, r.chapter.id), r.summary);
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}
