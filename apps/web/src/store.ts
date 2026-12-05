import { create } from 'zustand';
import type { WorkMode } from '@sw/shared';

export type ArtifactTab = 'text' | 'outline' | 'bible' | 'style' | 'timeline';

export interface StreamingState {
  assistantId: string | null;
  mode: WorkMode;
  chapterId: string | null;
  text: string;
  /** 准备阶段的进度（例如正在补前文摘要） */
  status?: string;
  abort: AbortController;
}

interface UIState {
  projectId: string | null;
  chapterId: string | null;
  mode: WorkMode;
  tab: ArtifactTab;
  /** 设定集中选中的条目 */
  bibleEntryId: string | null;
  settingsOpen: boolean;
  contextMessageId: string | null;
  streaming: StreamingState | null;
  error: string | null;
  setProject: (id: string | null) => void;
  setChapter: (id: string | null) => void;
  setMode: (m: WorkMode) => void;
  setTab: (t: ArtifactTab) => void;
  openBibleEntry: (id: string | null) => void;
  setSettingsOpen: (v: boolean) => void;
  showContext: (id: string | null) => void;
  setStreaming: (
    s: StreamingState | null | ((cur: StreamingState | null) => StreamingState | null),
  ) => void;
  setError: (e: string | null) => void;
}

const savedProject = localStorage.getItem('sw.projectId');

export const useUI = create<UIState>((set) => ({
  projectId: savedProject,
  chapterId: null,
  mode: 'brainstorm',
  tab: 'text',
  bibleEntryId: null,
  settingsOpen: false,
  contextMessageId: null,
  streaming: null,
  error: null,
  setProject: (id) => {
    if (id) localStorage.setItem('sw.projectId', id);
    else localStorage.removeItem('sw.projectId');
    set({ projectId: id, chapterId: null, mode: 'brainstorm', tab: 'text', bibleEntryId: null });
  },
  setChapter: (id) => set({ chapterId: id }),
  setMode: (mode) => set({ mode }),
  setTab: (tab) => set({ tab }),
  openBibleEntry: (bibleEntryId) => set({ bibleEntryId, tab: 'bible' }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  showContext: (contextMessageId) => set({ contextMessageId }),
  setStreaming: (s) => set((st) => ({ streaming: typeof s === 'function' ? s(st.streaming) : s })),
  setError: (error) => set({ error }),
}));
