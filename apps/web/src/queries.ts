import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  AgendaDTO,
  BeatPlanDTO,
  BibleEntryDTO,
  ChapterSummaryDTO,
  StyleGuide,
  ChapterDTO,
  ChapterVersionDTO,
  ConversationDTO,
  CustomTemplateDTO,
  OutlineDTO,
  ProjectDTO,
  ProviderDTO,
  TaskRouteDTO,
  TurnRequest,
  WorkMode,
} from '@sw/shared';
import { get, post, put, streamTurn } from './api.ts';
import { useUI, type StreamingState } from './store.ts';

export const qk = {
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  chapters: (id: string) => ['chapters', id] as const,
  content: (pid: string, cid: string) => ['content', pid, cid] as const,
  versions: (pid: string, cid: string) => ['versions', pid, cid] as const,
  beats: (pid: string, cid: string) => ['beats', pid, cid] as const,
  outline: (id: string) => ['outline', id] as const,
  conversation: (id: string) => ['conversation', id] as const,
  providers: ['providers'] as const,
  routes: ['routes'] as const,
  prompts: ['prompts'] as const,
  templates: ['templates'] as const,
  models: (id: string) => ['models', id] as const,
  bible: (id: string) => ['bible', id] as const,
  style: (id: string) => ['style', id] as const,
  summary: (pid: string, cid: string) => ['summary', pid, cid] as const,
  agenda: (pid: string) => ['agenda', pid] as const,
  portrait: (pid: string, eid: string) => ['portrait', pid, eid] as const,
  template: (pid: string, type: string) => ['template', pid, type] as const,
  vision: ['vision-status'] as const,
  branches: (pid: string) => ['branches', pid] as const,
};

export const useProjects = () =>
  useQuery({ queryKey: qk.projects, queryFn: () => get<ProjectDTO[]>('/projects') });
export const useProject = (id: string) =>
  useQuery({ queryKey: qk.project(id), queryFn: () => get<ProjectDTO>(`/projects/${id}`) });
export const useChapters = (id: string) =>
  useQuery({
    queryKey: qk.chapters(id),
    queryFn: () => get<ChapterDTO[]>(`/projects/${id}/chapters`),
  });
export const useOutline = (id: string) =>
  useQuery({ queryKey: qk.outline(id), queryFn: () => get<OutlineDTO>(`/projects/${id}/outline`) });
export const useConversation = (id: string) =>
  useQuery({
    queryKey: qk.conversation(id),
    queryFn: () => get<ConversationDTO>(`/projects/${id}/conversation`),
  });
export const useProviders = () =>
  useQuery({ queryKey: qk.providers, queryFn: () => get<ProviderDTO[]>('/providers') });
export const useRoutes = () =>
  useQuery({ queryKey: qk.routes, queryFn: () => get<TaskRouteDTO[]>('/task-routes') });

export const useTemplates = () =>
  useQuery({ queryKey: qk.templates, queryFn: () => get<CustomTemplateDTO[]>('/templates') });
/** 服务商的模型列表；拿不到（没填 key、连不上）时为空，界面退回手动填写 */
export const useModels = (providerId: string | null) =>
  useQuery({
    queryKey: qk.models(providerId ?? ''),
    queryFn: () => get<string[]>(`/providers/${providerId}/models`),
    enabled: !!providerId,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

export const useContent = (pid: string, cid: string | null) =>
  useQuery({
    queryKey: qk.content(pid, cid ?? ''),
    queryFn: () =>
      get<ChapterVersionDTO | { id: null; content: string }>(
        `/projects/${pid}/chapters/${cid}/content`,
      ),
    enabled: !!cid,
  });

export const useBeats = (pid: string, cid: string | null) =>
  useQuery({
    queryKey: qk.beats(pid, cid ?? ''),
    queryFn: () => get<BeatPlanDTO>(`/projects/${pid}/chapters/${cid}/beats`),
    enabled: !!cid,
  });

export function useSaveBeats(pid: string, cid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Pick<BeatPlanDTO, 'beats' | 'confirmed'>) =>
      put<BeatPlanDTO>(`/projects/${pid}/chapters/${cid}/beats`, body),
    onSuccess: (data) => {
      qc.setQueryData(qk.beats(pid, cid), data);
      void qc.invalidateQueries({ queryKey: qk.chapters(pid) });
    },
  });
}

/** 发起回合：流式更新 store，结束后刷新相关数据 */
export function useTurn(projectId: string) {
  const qc = useQueryClient();
  const { setStreaming, setError } = useUI.getState();

  /** 返回 false：没能发给服务（作者的话要留着） */
  return async (
    req: Omit<TurnRequest, 'conversation_id'> & { mode: WorkMode },
  ): Promise<boolean> => {
    if (useUI.getState().streaming) return false;
    // 刚打开项目、对话还没加载完就发送：等它加载好再发，不能把作者的话丢掉
    let conv: ConversationDTO;
    try {
      conv = await qc.ensureQueryData({
        queryKey: qk.conversation(projectId),
        queryFn: () => get<ConversationDTO>(`/projects/${projectId}/conversation`),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
    if (useUI.getState().streaming) return false;
    const abort = new AbortController();
    setError(null);
    setStreaming({
      assistantId: null,
      mode: req.mode,
      chapterId: req.chapter_id ?? null,
      append: req.write_action === 'continue',
      text: '',
      startedAt: Date.now(),
      activeAt: Date.now(),
      thinking: 0,
      abort,
      stop: stopTurn(projectId, abort),
    });

    // 先把用户消息乐观地显示出来
    if (!req.regenerate && req.input) {
      qc.setQueryData<ConversationDTO>(qk.conversation(projectId), (c) =>
        c
          ? {
              ...c,
              path: [
                ...(req.parent_id !== undefined
                  ? c.path.slice(0, c.path.findIndex((m) => m.id === req.parent_id) + 1)
                  : c.path),
                {
                  id: 'pending-user',
                  parent_id: null,
                  role: 'user',
                  mode: req.mode,
                  content: req.input ?? '',
                  parsed: null,
                  target: null,
                  model: null,
                  status: 'done',
                  created_at: new Date().toISOString(),
                  sibling_ids: [],
                },
              ],
            }
          : c,
      );
    } else if (req.regenerate && req.parent_id) {
      qc.setQueryData<ConversationDTO>(qk.conversation(projectId), (c) =>
        c
          ? { ...c, path: c.path.slice(0, c.path.findIndex((m) => m.id === req.parent_id) + 1) }
          : c,
      );
    }

    return follow(qc, projectId, { ...req, conversation_id: conv.id }, abort);
  };
}

/** 停止生成：通知服务停下，已经写出来的部分会留着。服务没反应就只断开页面 */
const stopTurn = (projectId: string, abort: AbortController) => () => {
  const giveUp = () => abort.abort();
  post(`/projects/${projectId}/turns/stop`).catch(giveUp);
  setTimeout(giveUp, 5000);
};

/**
 * 跟着一次回合直到结束，把进度写进 store，结束后刷新数据。
 * req 为 null 表示接上还在生成的回复。返回服务端是否收到了这次请求。
 */
async function follow(
  qc: QueryClient,
  projectId: string,
  req: TurnRequest | null,
  abort: AbortController,
): Promise<boolean> {
  const { setError } = useUI.getState();
  /** 只更新自己这一次的进度 */
  const update = (patch: (s: StreamingState) => Partial<StreamingState>) =>
    useUI.getState().setStreaming((s) => (s?.abort === abort ? { ...s, ...patch(s) } : s));
  let received = false;
  let chapterId = req?.chapter_id ?? null;
  try {
    await streamTurn(
      projectId,
      req,
      (e) => {
        const activeAt = Date.now();
        if (e.type === 'resume') {
          received = true;
          chapterId = e.chapter_id;
          useUI.getState().setStreaming({
            assistantId: null,
            mode: e.mode,
            chapterId,
            append: e.append,
            text: '',
            startedAt: e.started_at,
            activeAt,
            thinking: 0,
            abort,
            stop: stopTurn(projectId, abort),
          });
        } else if (e.type === 'start') {
          received = true;
          update(() => ({ assistantId: e.assistant_message_id }));
        } else if (e.type === 'delta')
          update((s) => ({ text: s.text + e.text, status: undefined, activeAt }));
        else if (e.type === 'thinking')
          update(() => ({ thinking: e.tokens, status: undefined, activeAt }));
        else if (e.type === 'status') update(() => ({ status: e.text, activeAt }));
        else if (e.type === 'error') setError(e.error);
        else if (e.type === 'done')
          // 回复直接放进对话，不指望下面的重新加载一定成功
          qc.setQueryData<ConversationDTO>(qk.conversation(projectId), (c) =>
            c ? { ...c, path: [...c.path.filter((m) => m.id !== e.message.id), e.message] } : c,
          );
      },
      abort.signal,
    );
  } catch (e) {
    if (!abort.signal.aborted) setError(e instanceof Error ? e.message : String(e));
  }
  if (!req && !received) return false;
  // 先换成完整的对话，再收起进度区：中间不会空一下
  //（服务断了时重新加载可能一直没结果，最多等 3 秒）
  await Promise.race([
    qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  useUI.getState().setStreaming((s) => (s?.abort === abort ? null : s));
  await Promise.all([
    qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
    chapterId ? qc.invalidateQueries({ queryKey: ['content', projectId] }) : null,
    chapterId ? qc.invalidateQueries({ queryKey: ['versions', projectId] }) : null,
    chapterId ? qc.invalidateQueries({ queryKey: ['beats', projectId] }) : null,
    qc.invalidateQueries({ queryKey: ['summary', projectId] }),
    qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
  ]);
  return received;
}

/** 打开项目时：上次关网页时还在生成的回复，接着显示；已经写完的，重新加载对话 */
export function useResumeTurn(projectId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (useUI.getState().streaming) return;
    const abort = new AbortController();
    void follow(qc, projectId, null, abort).then((resumed) => {
      if (resumed || abort.signal.aborted) return;
      const conv = qc.getQueryData<ConversationDTO>(qk.conversation(projectId));
      if (conv?.path.some((m) => m.status === 'streaming'))
        void qc.invalidateQueries({ queryKey: qk.conversation(projectId) });
    });
    return () => abort.abort();
  }, [qc, projectId]);
}

export const useBible = (pid: string) =>
  useQuery({
    queryKey: qk.bible(pid),
    queryFn: () => get<BibleEntryDTO[]>(`/projects/${pid}/bible`),
  });
export const useStyle = (pid: string) =>
  useQuery({ queryKey: qk.style(pid), queryFn: () => get<StyleGuide>(`/projects/${pid}/style`) });
export const useSummary = (pid: string, cid: string | null) =>
  useQuery({
    queryKey: qk.summary(pid, cid ?? ''),
    queryFn: () => get<ChapterSummaryDTO | null>(`/projects/${pid}/chapters/${cid}/summary`),
    enabled: !!cid,
  });

export const useAgenda = (pid: string) =>
  useQuery({ queryKey: qk.agenda(pid), queryFn: () => get<AgendaDTO>(`/projects/${pid}/agenda`) });
