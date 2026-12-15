import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { get, put, streamTurn } from './api.ts';
import { useUI } from './store.ts';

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

  return async (req: Omit<TurnRequest, 'conversation_id'> & { mode: WorkMode }) => {
    if (useUI.getState().streaming) return;
    // 刚打开项目、对话还没加载完就发送：等它加载好再发，不能把作者的话丢掉
    let conv: ConversationDTO;
    try {
      conv = await qc.ensureQueryData({
        queryKey: qk.conversation(projectId),
        queryFn: () => get<ConversationDTO>(`/projects/${projectId}/conversation`),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    if (useUI.getState().streaming) return;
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

    try {
      await streamTurn(
        projectId,
        { ...req, conversation_id: conv.id },
        (e) => {
          if (e.type === 'start')
            setStreaming((s) => (s ? { ...s, assistantId: e.assistant_message_id } : s));
          else if (e.type === 'delta')
            setStreaming((s) =>
              s ? { ...s, text: s.text + e.text, status: undefined, activeAt: Date.now() } : s,
            );
          else if (e.type === 'thinking')
            setStreaming((s) =>
              s ? { ...s, thinking: e.tokens, status: undefined, activeAt: Date.now() } : s,
            );
          else if (e.type === 'status')
            setStreaming((s) => (s ? { ...s, status: e.text, activeAt: Date.now() } : s));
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
    } finally {
      // 先换成完整的对话，再收起进度区：中间不会空一下
      //（服务断了时重新加载可能一直没结果，最多等 3 秒）
      await Promise.race([
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
      setStreaming(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        req.chapter_id ? qc.invalidateQueries({ queryKey: ['content', projectId] }) : null,
        req.chapter_id ? qc.invalidateQueries({ queryKey: ['versions', projectId] }) : null,
        req.chapter_id ? qc.invalidateQueries({ queryKey: ['beats', projectId] }) : null,
        qc.invalidateQueries({ queryKey: ['summary', projectId] }),
        qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
      ]);
    }
  };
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
