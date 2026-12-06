import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FinalizeResultDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

/** 定稿并生成本章摘要（正文没变或摘要被手动改过时不调用模型） */
export function useFinalize(projectId: string) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  return useMutation({
    mutationFn: (chapterId: string) =>
      post<FinalizeResultDTO>(`/projects/${projectId}/chapters/${chapterId}/finalize`),
    onSuccess: (r) => {
      if (r.summary_status === 'error') setError(`已定稿，但摘要生成失败：${r.error ?? ''}`);
      qc.setQueryData(qk.summary(projectId, r.chapter.id), r.summary);
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}
