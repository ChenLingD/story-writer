import { create } from 'zustand';
import type { ConflictLevels, WorkMode } from '@sw/shared';
import { clearDrafts } from './drafts.ts';

export type ArtifactTab = 'text' | 'outline' | 'bible' | 'style' | 'agenda' | 'timeline';

export interface StreamingState {
  assistantId: string | null;
  mode: WorkMode;
  chapterId: string | null;
  /** 续写：正文流式显示时接在已有正文后面 */
  append?: boolean;
  text: string;
  /** 准备阶段的进度（例如正在补前文摘要） */
  status?: string;
  /** 开始等待的时间 */
  startedAt: number;
  /** 最近一次收到新内容的时间（心跳不算） */
  activeAt: number;
  /** 推理模型已经思考了多少 token（估算） */
  thinking: number;
  abort: AbortController;
  /** 停止生成 */
  stop: () => void;
}

interface UIState {
  projectId: string | null;
  chapterId: string | null;
  tab: ArtifactTab;
  /** 设定集中选中的条目 */
  bibleEntryId: string | null;
  settingsOpen: boolean;
  /** 打开设置时先显示哪一页 */
  settingsSection: string | null;
  helpOpen: boolean;
  /** 正在对比哪一章的各稿 */
  compare: string | null;
  contextMessageId: string | null;
  streaming: StreamingState | null;
  error: string | null;
  /** 写作页 / 故事图页 / 人物页 */
  view: View;
  /** 人物页打开时选中的人物 */
  characterId: string | null;
  /** 跳到正文某段（故事图 → 正文） */
  textFocus: { chapterId: string; quote: string } | null;
  /** 在故事图中定位（正文 → 故事图） */
  mapFocus: { chapterId: string; quote: string } | null;
  /** 非错误的提示（例如定稿后故事图有新建议） */
  notice: Notice | null;
  /** 最近一次"检查影响"的结果 */
  impactResult: ImpactResultState | null;
  setView: (v: View) => void;
  /** 打开人物页并选中某人（null = 只打开人物页） */
  openCharacter: (id: string | null) => void;
  setTextFocus: (f: { chapterId: string; quote: string } | null) => void;
  setMapFocus: (f: { chapterId: string; quote: string } | null) => void;
  setNotice: (n: Notice | null) => void;
  setProject: (id: string | null) => void;
  setChapter: (id: string | null) => void;
  setTab: (t: ArtifactTab) => void;
  openBibleEntry: (id: string | null) => void;
  setSettingsOpen: (v: boolean) => void;
  openSettings: (section: string) => void;
  setHelpOpen: (v: boolean) => void;
  setCompare: (chapterId: string | null) => void;
  showContext: (id: string | null) => void;
  setStreaming: (
    s: StreamingState | null | ((cur: StreamingState | null) => StreamingState | null),
  ) => void;
  setError: (e: string | null) => void;
}

export type ImpactResultState = {
  projectId: string;
  chapterId: string;
  changes: { what: string }[];
  conflicts: ConflictLevels;
};

export type View = 'write' | 'map' | 'characters';
/** 提示条；actions 是提示里可以直接跳过去的页面 */
export type Notice = { text: string; actions?: ('map' | 'characters' | 'timeline')[] };

const savedProject = localStorage.getItem('sw.projectId');

/** 每个项目记住上次停在哪一章、哪一页，下次打开接着来 */
type Place = Pick<UIState, 'chapterId' | 'tab' | 'view' | 'bibleEntryId' | 'characterId'>;
const START: Place = {
  chapterId: null,
  tab: 'text',
  view: 'write',
  bibleEntryId: null,
  characterId: null,
};
const TABS: ArtifactTab[] = ['text', 'outline', 'bible', 'style', 'agenda', 'timeline'];
const VIEWS: View[] = ['write', 'map', 'characters'];
const placeKey = (projectId: string) => `sw.place.${projectId}`;

function readPlace(projectId: string | null): Place {
  if (!projectId) return START;
  try {
    const p = JSON.parse(localStorage.getItem(placeKey(projectId)) ?? '{}') as Partial<Place>;
    return {
      ...START,
      ...p,
      tab: p.tab && TABS.includes(p.tab) ? p.tab : START.tab,
      view: p.view && VIEWS.includes(p.view) ? p.view : START.view,
    };
  } catch {
    return START;
  }
}

/** 删除项目时清掉它在浏览器里留下的东西 */
export function forgetProject(projectId: string) {
  localStorage.removeItem(placeKey(projectId));
  clearDrafts(`${projectId}.`);
}

export const useUI = create<UIState>((set) => ({
  projectId: savedProject,
  ...readPlace(savedProject),
  settingsOpen: false,
  settingsSection: null,
  helpOpen: false,
  compare: null,
  contextMessageId: null,
  streaming: null,
  error: null,
  textFocus: null,
  mapFocus: null,
  notice: null,
  impactResult: null,
  setView: (view) => set({ view }),
  openCharacter: (characterId) => set({ view: 'characters', characterId }),
  setTextFocus: (textFocus) => set({ textFocus }),
  setMapFocus: (mapFocus) => set({ mapFocus }),
  setNotice: (notice) => set({ notice }),
  setProject: (id) => {
    if (id) localStorage.setItem('sw.projectId', id);
    else localStorage.removeItem('sw.projectId');
    set({
      projectId: id,
      ...readPlace(id),
    });
  },
  setChapter: (id) => set({ chapterId: id }),
  setTab: (tab) => set({ tab }),
  openBibleEntry: (bibleEntryId) => set({ bibleEntryId, tab: 'bible' }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen, settingsSection: null }),
  openSettings: (settingsSection) => set({ settingsOpen: true, settingsSection }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setCompare: (compare) => set({ compare }),
  showContext: (contextMessageId) => set({ contextMessageId }),
  setStreaming: (s) => set((st) => ({ streaming: typeof s === 'function' ? s(st.streaming) : s })),
  setError: (error) => set({ error }),
}));

useUI.subscribe((s, prev) => {
  if (!s.projectId || s.projectId !== prev.projectId) return;
  const { chapterId, tab, view, bibleEntryId, characterId } = s;
  if (
    chapterId === prev.chapterId &&
    tab === prev.tab &&
    view === prev.view &&
    bibleEntryId === prev.bibleEntryId &&
    characterId === prev.characterId
  )
    return;
  localStorage.setItem(
    placeKey(s.projectId),
    JSON.stringify({ chapterId, tab, view, bibleEntryId, characterId } satisfies Place),
  );
});
