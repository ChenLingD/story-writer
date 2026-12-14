import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChangeRecordDTO, ConflictDTO, ConsistencyResultDTO, ImpactDTO } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
/** 放在章节键下面：章节列表刷新时一起刷新 */
export const impactKey = (pid: string) => [...qk.chapters(pid), 'impact'] as const;

export function useImpact(projectId: string) {
  return useQuery({
    queryKey: impactKey(projectId),
    queryFn: () => get<ImpactDTO>(`/projects/${projectId}/impact`),
  });
}

type CheckResult = { changes: { what: string }[]; conflicts: ConflictDTO[] };

/** 修改影响的各种操作；完成后刷新章节、正文、冲突列表 */
export function useImpactActions(projectId: string) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const base = `/projects/${projectId}`;
  const done = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
      qc.invalidateQueries({ queryKey: ['content', projectId] }),
      qc.invalidateQueries({ queryKey: ['versions', projectId] }),
    ]);
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const m = <A, R>(fn: (a: A) => Promise<R>, onSuccess?: (r: R, a: A) => void) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- 固定数量、固定顺序
    useMutation({
      mutationFn: fn,
      onSuccess: async (r: R, a: A) => {
        await done();
        onSuccess?.(r, a);
      },
      onError,
    });

  const check = m(
    (chapterId: string) => post<CheckResult>(`${base}/chapters/${chapterId}/impact/check`),
    (r) =>
      useUI.getState().setNotice({
        text: !r.changes.length
          ? tr('检查完了：这次修改没有改变故事事实（只是措辞、节奏上的调整），不影响后文。')
          : r.conflicts.length
            ? tr(
                '检查完了：这次修改改变了 {0} 处事实，后文有 {1} 处可能对不上。',
                r.changes.length,
                r.conflicts.length,
              )
            : tr('检查完了：这次修改改变了 {0} 处事实，后文没发现对不上的地方。', r.changes.length),
        actions: r.conflicts.length ? ['timeline'] : [],
      }),
  );
  return {
    check,
    dismiss: m((changeId: string) => post<ChangeRecordDTO>(`${base}/changes/${changeId}/dismiss`)),
    revert: m((changeId: string) => post(`${base}/changes/${changeId}/revert`)),
    rewrite: m((a: { id: string; replacement?: string }) =>
      post(`${base}/conflicts/${a.id}/rewrite`, { replacement: a.replacement }),
    ),
    bridge: m((a: { id: string; text?: string }) =>
      post(`${base}/conflicts/${a.id}/bridge`, { text: a.text }),
    ),
    keep: m((id: string) => post(`${base}/conflicts/${id}/keep`)),
    reopen: m((id: string) => post(`${base}/conflicts/${id}/reopen`)),
    updateBridge: m((a: { id: string; text?: string; status?: 'open' | 'done' }) =>
      put(`${base}/bridges/${a.id}`, { text: a.text, status: a.status }),
    ),
    addBridge: m((a: { text: string; after_chapter_id: string | null }) =>
      post(`${base}/bridges`, a),
    ),
    removeBridge: m((id: string) => del(`${base}/bridges/${id}`)),
  };
}

/** 一致性检查：问题作为批注标在正文里 */
export function useConsistency(projectId: string, onDone: (r: ConsistencyResultDTO) => void) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  return useMutation({
    mutationFn: (chapterId: string) =>
      post<ConsistencyResultDTO>(`/projects/${projectId}/chapters/${chapterId}/consistency`),
    onSuccess: async (r, chapterId) => {
      await qc.invalidateQueries({ queryKey: ['comments', projectId, chapterId] });
      onDone(r);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}
