import { create } from 'zustand';
import type { ConflictLevels, WorkMode } from '@sw/shared';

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

export const useUI = create<UIState>((set) => ({
  projectId: savedProject,
  chapterId: null,
  tab: 'text',
  bibleEntryId: null,
  settingsOpen: false,
  settingsSection: null,
  helpOpen: false,
  contextMessageId: null,
  streaming: null,
  error: null,
  view: 'write',
  characterId: null,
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
      chapterId: null,
      tab: 'text',
      bibleEntryId: null,
      view: 'write',
      characterId: null,
    });
  },
  setChapter: (id) => set({ chapterId: id }),
  setTab: (tab) => set({ tab }),
  openBibleEntry: (bibleEntryId) => set({ bibleEntryId, tab: 'bible' }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen, settingsSection: null }),
  openSettings: (settingsSection) => set({ settingsOpen: true, settingsSection }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  showContext: (contextMessageId) => set({ contextMessageId }),
  setStreaming: (s) => set((st) => ({ streaming: typeof s === 'function' ? s(st.streaming) : s })),
  setError: (error) => set({ error }),
}));
