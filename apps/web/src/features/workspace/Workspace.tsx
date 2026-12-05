import { useEffect } from 'react';
import { useConversation, useProject, useProviders, useRoutes } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { ChapterList } from '../chapters/ChapterList.tsx';
import { ChatPanel } from '../chat/ChatPanel.tsx';
import { ArtifactPanel } from '../artifact/ArtifactPanel.tsx';
import { ContextDrawer } from '../chat/ContextDrawer.tsx';

export function Workspace({ projectId }: { projectId: string }) {
  const { data: project, error } = useProject(projectId);
  useConversation(projectId);
  const setProject = useUI((s) => s.setProject);
  const setSettingsOpen = useUI((s) => s.setSettingsOpen);
  const { data: providers = [] } = useProviders();
  const { data: routes = [] } = useRoutes();

  useEffect(() => {
    if (error) setProject(null);
  }, [error, setProject]);

  const chatRoute = routes.find((r) => r.task_kind === 'chat');
  const modelLabel = chatRoute?.model ?? providers[0]?.default_model ?? '未配置模型';

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-stone-200 px-4 text-sm dark:border-stone-800">
        <button
          className="text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
          onClick={() => setProject(null)}
          title="返回项目列表"
        >
          ☰
        </button>
        <span className="font-semibold">《{project?.title ?? '…'}》</span>
        <span className="text-stone-500">故事线: 主线</span>
        <nav className="flex gap-1">
          <button className="cursor-not-allowed rounded px-2 py-1 text-stone-400" title="M3.5 推出">
            🗺 故事图
          </button>
          <button className="cursor-not-allowed rounded px-2 py-1 text-stone-400" title="M3.6 推出">
            👥 人物
          </button>
        </nav>
        <button
          className="ml-auto rounded px-2 py-1 text-xs text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800"
          onClick={() => setSettingsOpen(true)}
          title="在设置中切换模型"
        >
          模型: {modelLabel}
        </button>
        <button
          className="rounded px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800"
          onClick={() => setSettingsOpen(true)}
        >
          ⚙ 设置
        </button>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(24rem,1fr)_minmax(30rem,1.4fr)]">
        <ChapterList projectId={projectId} />
        <ChatPanel projectId={projectId} />
        <ArtifactPanel projectId={projectId} />
      </main>
      <ContextDrawer />
    </div>
  );
}
