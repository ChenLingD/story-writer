import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChangeRecordDTO,
  ConflictDTO,
  ConflictFixDTO,
  ConflictLevels,
  ConsistencyResultDTO,
  ImpactDTO,
} from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { qk } from '../../queries.ts';
import { countLevels } from './severity.ts';
import { useUI } from '../../store.ts';

/** 放在章节键下面：章节列表刷新时一起刷新 */
export const impactKey = (pid: string) => [...qk.chapters(pid), 'impact'] as const;

export function useImpact(projectId: string) {
  return useQuery({
    queryKey: impactKey(projectId),
    queryFn: () => get<ImpactDTO>(`/projects/${projectId}/impact`),
    // 同时开着两个窗口时，切回来能看到另一边处理过的结果
    refetchOnWindowFocus: true,
    // 检查时间较长，期间可能刷新过页面：隔几秒看一次有没有结果
    refetchInterval: (q) =>
      q.state.data?.changes.some((c) => c.status === 'checking') ? 4000 : false,
  });
}

export type ChapterMark = {
  /** 改过、还没检查对后文的影响；checking = 正在检查 */
  state: 'unchecked' | 'checking' | null;
  levels: ConflictLevels;
};

/**
 * 每一章的标记（◷ 和各级冲突数）。目录和故事图用的就是时间线那份数据，
 * 不另外向后端要一份，所以两边不会对不上。
 */
export function useChapterMarks(projectId: string): Map<string, ChapterMark> {
  const { data } = useImpact(projectId);
  return useMemo(() => {
    const out = new Map<string, ChapterMark>();
    const get = (id: string) => {
      const m = out.get(id) ?? { state: null, levels: countLevels([]) };
      out.set(id, m);
      return m;
    };
    for (const c of data?.changes ?? [])
      if (c.status === 'unchecked' || c.status === 'checking') get(c.chapter_id).state = c.status;
    for (const c of data?.conflicts ?? [])
      if (c.status === 'open') get(c.chapter_id).levels[c.severity]++;
    return out;
  }, [data]);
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
      // 失败原因记在修改记录里，也要刷新才看得到
      onError: async (e: unknown) => {
        onError(e);
        await done();
      },
    });

  const check = m(
    (chapterId: string) => {
      setError(null);
      useUI.setState({ impactResult: null });
      const run = post<CheckResult>(`${base}/chapters/${chapterId}/impact/check`);
      // 让"正在检查"的状态尽快出现在所有地方，切换章节或标签页后也看得到
      setTimeout(() => void qc.invalidateQueries({ queryKey: impactKey(projectId) }), 400);
      return run;
    },
    (r, chapterId) =>
      useUI.setState({
        impactResult: {
          projectId,
          chapterId,
          changes: r.changes,
          conflicts: countLevels(r.conflicts),
        },
      }),
  );
  // 开始处理冲突后，"检查完了，有 N 处"就过时了，收起来
  const clear = () => useUI.setState({ impactResult: null });
  return {
    check,
    dismiss: m((changeId: string) => post<ChangeRecordDTO>(`${base}/changes/${changeId}/dismiss`)),
    revert: m((changeId: string) => post(`${base}/changes/${changeId}/revert`)),
    /** 应用改法（改后文或改前文） */
    apply: m(
      (a: { id: string; chapter_id: string; edits: ConflictFixDTO['edits'] }) =>
        post(`${base}/conflicts/${a.id}/apply`, { chapter_id: a.chapter_id, edits: a.edits }),
      clear,
    ),
    bridge: m(
      (a: { id: string; text?: string }) =>
        post(`${base}/conflicts/${a.id}/bridge`, { text: a.text }),
      clear,
    ),
    keep: m((id: string) => post(`${base}/conflicts/${id}/keep`), clear),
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
