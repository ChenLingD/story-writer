import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useKeyScroll } from './keyScroll.ts';
import { useUI } from './store.ts';
import { ProjectHome } from './features/projects/ProjectHome.tsx';
import { Workspace } from './features/workspace/Workspace.tsx';
import { HelpGuide } from './features/help/HelpGuide.tsx';
import { SettingsDialog } from './features/settings/SettingsDialog.tsx';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

function Root() {
  const projectId = useUI((s) => s.projectId);
  useKeyScroll();
  return (
    <>
      {projectId ? <Workspace key={projectId} projectId={projectId} /> : <ProjectHome />}
      <SettingsDialog />
      <HelpGuide />
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  );
}
