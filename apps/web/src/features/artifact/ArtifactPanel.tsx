import { cx } from '../../components/ui.tsx';
import { useUI, type ArtifactTab } from '../../store.ts';
import { BibleTab } from '../bible/BibleTab.tsx';
import { StyleTab } from '../style/StyleTab.tsx';
import { ChapterView } from './ChapterView.tsx';
import { OutlineEditor } from './OutlineEditor.tsx';

const TABS: { key: ArtifactTab; label: string; milestone?: string }[] = [
  { key: 'text', label: '正文' },
  { key: 'outline', label: '大纲' },
  { key: 'bible', label: '设定集' },
  { key: 'style', label: '风格卡' },
  { key: 'timeline', label: '时间线与伏笔', milestone: 'M5' },
];

export function ArtifactPanel({ projectId }: { projectId: string }) {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <section className="flex min-h-0 flex-col">
      <div
        className="flex gap-1 border-b border-stone-200 px-3 pt-2 text-sm dark:border-stone-800"
        role="tablist"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cx(
              '-mb-px border-b-2 px-3 py-1.5',
              tab === t.key
                ? 'border-stone-800 font-medium dark:border-stone-200'
                : 'border-transparent text-stone-500',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        className={cx('min-h-0 flex-1', tab === 'bible' ? 'overflow-hidden' : 'overflow-y-auto')}
      >
        {tab === 'text' && <ChapterView projectId={projectId} />}
        {tab === 'outline' && <OutlineEditor projectId={projectId} />}
        {tab === 'bible' && <BibleTab projectId={projectId} />}
        {tab === 'style' && <StyleTab projectId={projectId} />}
        {current.milestone && (
          <p className="p-8 text-sm text-stone-500">
            「{current.label}」将在 {current.milestone} 推出。
          </p>
        )}
      </div>
    </section>
  );
}
