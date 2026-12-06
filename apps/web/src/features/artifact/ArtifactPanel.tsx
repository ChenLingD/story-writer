import { Tip } from '../../components/Tooltip.tsx';
import { cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useUI, type ArtifactTab } from '../../store.ts';
import { BibleTab } from '../bible/BibleTab.tsx';
import { StyleTab } from '../style/StyleTab.tsx';
import { ChapterView } from './ChapterView.tsx';
import { OutlineEditor } from './OutlineEditor.tsx';

/** 前两个是作品本身，后两个是写作时参考的资料 */
const TABS: { key: ArtifactTab; label: string; tip: string; group: 'work' | 'ref' }[] = [
  { key: 'text', label: '正文', tip: HELP.tab_text, group: 'work' },
  { key: 'outline', label: '大纲', tip: HELP.tab_outline, group: 'work' },
  { key: 'bible', label: '设定集', tip: HELP.tab_bible, group: 'ref' },
  { key: 'style', label: '风格卡', tip: HELP.tab_style, group: 'ref' },
];

export function ArtifactPanel({ projectId }: { projectId: string }) {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);

  return (
    <section className="flex min-h-0 flex-col">
      <div
        className="flex gap-1 border-b border-stone-200 px-3 pt-2 text-sm dark:border-stone-800"
        role="tablist"
      >
        {TABS.map((t, i) => (
          <span key={t.key} className="flex items-end">
            {i > 0 && t.group !== TABS[i - 1]!.group && (
              <span
                aria-hidden
                className="mx-2 mb-2 self-stretch border-l border-stone-200 dark:border-stone-800"
              />
            )}
            <Tip content={t.tip}>
              <button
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
            </Tip>
          </span>
        ))}
      </div>
      <div
        className={cx('min-h-0 flex-1', tab === 'bible' ? 'overflow-hidden' : 'overflow-y-auto')}
      >
        {tab === 'text' && <ChapterView projectId={projectId} />}
        {tab === 'outline' && <OutlineEditor projectId={projectId} />}
        {tab === 'bible' && <BibleTab projectId={projectId} />}
        {tab === 'style' && <StyleTab projectId={projectId} />}
      </div>
    </section>
  );
}
