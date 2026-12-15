import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  useChapters,
  useConversation,
  useProject,
  useProviders,
  useRoutes,
} from '../../queries.ts';
import { Tip } from '../../components/Tooltip.tsx';
import { cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useUI } from '../../store.ts';
import { ChapterList } from '../chapters/ChapterList.tsx';
import { ChatPanel } from '../chat/ChatPanel.tsx';
import { ArtifactPanel } from '../artifact/ArtifactPanel.tsx';
import { ContextDrawer } from '../chat/ContextDrawer.tsx';
import { BranchMenu } from './BranchMenu.tsx';
import { IoMenu } from '../io/IoMenu.tsx';
import { StoryMapPage } from '../storymap/StoryMapPage.tsx';
import { CharactersPage } from '../characters/CharactersPage.tsx';

import { HelpButton } from '../help/HelpGuide.tsx';
import { LangToggle } from '../../components/LangToggle.tsx';
import { tr } from '../../i18n';
/** 小于这个宽度时一次只显示一栏（对话 / 作品切换） */
const NARROW = 1024;
/** 小于这个宽度时目录默认收起 */
const LIST_AUTO_COLLAPSE = 1280;
const CHAT_MIN_PX = 300;
const ARTIFACT_MIN_PX = 360;

function useWindowWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

const readPct = () => {
  const v = Number(localStorage.getItem('sw.chatPct'));
  return v >= 20 && v <= 75 ? v : 42;
};

export function Workspace({ projectId }: { projectId: string }) {
  const { data: project, error } = useProject(projectId);
  useConversation(projectId);
  const setProject = useUI((s) => s.setProject);
  const setSettingsOpen = useUI((s) => s.setSettingsOpen);
  const chapterId = useUI((s) => s.chapterId);
  const tab = useUI((s) => s.tab);
  const setChapter = useUI((s) => s.setChapter);
  const view = useUI((s) => s.view);
  const setView = useUI((s) => s.setView);
  const { data: providers = [] } = useProviders();
  const { data: routes = [] } = useRoutes();

  const width = useWindowWidth();
  const narrow = width < NARROW;
  // 宽屏目录：用户手动开关过就记住；否则按窗口宽度决定。窄屏目录是临时抽屉，单独管理。
  const [listPref, setListPref] = useState<boolean | null>(() => {
    const v = localStorage.getItem('sw.listOpen');
    return v === null ? null : v === '1';
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const listOpen = narrow ? drawerOpen : (listPref ?? width >= LIST_AUTO_COLLAPSE);
  const toggleList = (open: boolean) => {
    if (narrow) return setDrawerOpen(open);
    setListPref(open);
    localStorage.setItem('sw.listOpen', open ? '1' : '0');
  };
  // 窄屏：当前显示哪一栏
  const [pane, setPane] = useState<'chat' | 'work'>('chat');
  const [chatPct, setChatPct] = useState(readPct);

  useEffect(() => {
    if (error) setProject(null);
  }, [error, setProject]);

  // 窄屏下切换章节或右侧标签时，自动切到"作品"栏，并收起目录抽屉
  // （渲染期间根据变化调整 state，避免 effect 里 setState）
  const [lastNav, setLastNav] = useState({ chapterId, tab });
  if (lastNav.chapterId !== chapterId || lastNav.tab !== tab) {
    setLastNav({ chapterId, tab });
    // 刚打开项目时自动选中章节，不算"切换"
    if (narrow && (lastNav.chapterId !== null || lastNav.tab !== tab)) {
      setPane('work');
      setDrawerOpen(false);
    }
  }

  // 打开项目自动选中正在写的那一章（第一个还没定稿的），这样"下一步"总有内容。
  // 放在这里而不是目录里：目录收起时也要生效。
  const { data: chapters } = useChapters(projectId);
  useEffect(() => {
    if (!chapters) return;
    if (chapters.length && !chapters.some((c) => c.id === chapterId))
      setChapter((chapters.find((c) => c.status !== 'final') ?? chapters.at(-1)!).id);
    if (!chapters.length && chapterId) setChapter(null);
  }, [chapters, chapterId, setChapter]);

  const chatRoute = routes.find((r) => r.task_kind === 'chat');
  const modelLabel = chatRoute?.model ?? providers[0]?.default_model ?? tr('未配置模型');

  // 拖动对话 / 作品之间的分隔条
  const splitRef = useRef<HTMLDivElement>(null);
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const box = splitRef.current?.getBoundingClientRect();
    if (!box) return;
    const move = (ev: PointerEvent) => {
      const x = Math.min(Math.max(ev.clientX - box.left, CHAT_MIN_PX), box.width - ARTIFACT_MIN_PX);
      setChatPct(Math.round((x / box.width) * 1000) / 10);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setChatPct((p) => {
        localStorage.setItem('sw.chatPct', String(p));
        return p;
      });
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const listButton = (
    <Tip content={listOpen ? tr('收起章节目录') : tr('展开章节目录')}>
      <button
        className={cx(
          'rounded px-2 py-1 text-xs hover:bg-stone-200 dark:hover:bg-stone-800',
          listOpen ? 'text-stone-900 dark:text-stone-100' : 'text-stone-500',
        )}
        onClick={() => toggleList(!listOpen)}
        aria-pressed={listOpen}
      >
        {tr('📑 目录')}
      </button>
    </Tip>
  );

  if (view === 'map')
    return (
      <div className="h-full">
        <StoryMapPage projectId={projectId} />
      </div>
    );
  if (view === 'characters')
    return (
      <div className="h-full">
        <CharactersPage projectId={projectId} />
      </div>
    );

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-stone-200 px-3 text-sm dark:border-stone-800">
        <Tip content={HELP.backToProjects}>
          <button
            className="px-1 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
            onClick={() => setProject(null)}
            aria-label={tr('返回项目列表')}
          >
            ☰
          </button>
        </Tip>
        <span className="min-w-0 truncate font-semibold">
          {tr('《')}
          {project?.title ?? '…'}
          {tr('》')}
        </span>
        <BranchMenu projectId={projectId} />
        {listButton}
        {narrow && (
          <div
            role="tablist"
            aria-label={tr('显示')}
            className="flex shrink-0 rounded-md border border-stone-300 p-0.5 text-xs dark:border-stone-700"
          >
            {(
              [
                ['chat', tr('对话')],
                ['work', tr('作品')],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={pane === k}
                onClick={() => setPane(k)}
                className={cx(
                  'rounded px-2.5 py-0.5',
                  pane === k && 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <Tip content={HELP.map_open}>
          <button
            className="shrink-0 rounded px-2 py-1 text-sm hover:bg-stone-200 dark:hover:bg-stone-800"
            onClick={() => setView('map')}
          >
            {tr('🗺 故事图')}
          </button>
        </Tip>
        <Tip content={HELP.ch_open}>
          <button
            className="shrink-0 rounded px-2 py-1 text-sm hover:bg-stone-200 dark:hover:bg-stone-800"
            onClick={() => setView('characters')}
          >
            {tr('👥 人物')}
          </button>
        </Tip>
        <IoMenu projectId={projectId} />
        <span className="ml-auto" />
        <Tip content={HELP.modelBadge}>
          <button
            className="hidden truncate rounded px-2 py-1 text-xs text-stone-500 hover:bg-stone-200 sm:block dark:hover:bg-stone-800"
            onClick={() => setSettingsOpen(true)}
          >
            {tr('模型:')} {modelLabel}
          </button>
        </Tip>
        <Tip content={HELP.settings}>
          <button
            className="shrink-0 rounded px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800"
            onClick={() => setSettingsOpen(true)}
          >
            {tr('⚙ 设置')}
          </button>
        </Tip>
        <HelpButton />
        <LangToggle />
      </header>

      <main className="relative flex min-h-0 flex-1">
        {listOpen &&
          (narrow ? (
            <>
              <div
                className="absolute inset-0 z-20 bg-black/20"
                onClick={() => toggleList(false)}
                aria-hidden
              />
              <div className="absolute inset-y-0 left-0 z-30 grid w-64 grid-cols-[minmax(0,1fr)] bg-stone-50 shadow-xl dark:bg-stone-950">
                <ChapterList projectId={projectId} />
              </div>
            </>
          ) : (
            <div className="grid w-56 shrink-0 grid-cols-[minmax(0,1fr)]">
              <ChapterList projectId={projectId} />
            </div>
          ))}

        <div ref={splitRef} className="flex min-w-0 flex-1">
          <div
            className={cx(
              'grid min-w-0 grid-cols-[minmax(0,1fr)]',
              narrow ? (pane === 'chat' ? 'flex-1' : 'hidden') : '',
            )}
            style={narrow ? undefined : { width: `${chatPct}%`, minWidth: CHAT_MIN_PX }}
          >
            <ChatPanel projectId={projectId} />
          </div>
          {!narrow && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={tr('拖动调整对话和作品的宽度')}
              onPointerDown={startDrag}
              onDoubleClick={() => {
                setChatPct(42);
                localStorage.removeItem('sw.chatPct');
              }}
              className="w-1 shrink-0 cursor-col-resize bg-stone-200 transition-colors hover:bg-sky-400 dark:bg-stone-800"
              title={tr('拖动调整宽度，双击恢复默认')}
            />
          )}
          <div
            className={cx(
              'grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]',
              narrow && pane !== 'work' && 'hidden',
            )}
            style={narrow ? undefined : { minWidth: ARTIFACT_MIN_PX }}
          >
            <ArtifactPanel projectId={projectId} />
          </div>
        </div>
      </main>
      <ContextDrawer />
    </div>
  );
}
