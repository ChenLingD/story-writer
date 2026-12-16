import { Tip } from '../../components/Tooltip.tsx';
import { cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useUI, type ArtifactTab } from '../../store.ts';
import { useAgenda } from '../../queries.ts';
import { AgendaTab } from '../agenda/AgendaTab.tsx';
import { TabIntro } from '../help/TabIntro.tsx';
import { TimelineTab } from '../impact/TimelineTab.tsx';
import { useImpact } from '../impact/useImpact.ts';
import { BibleTab } from '../bible/BibleTab.tsx';
import { StyleTab } from '../style/StyleTab.tsx';
import { ChapterView } from './ChapterView.tsx';
import { OutlineEditor } from './OutlineEditor.tsx';

import { SEVERITY, countLevels, worst } from '../impact/severity.ts';
import { tr } from '../../i18n';
/** 作品本身 | 写作时参考的资料 | 待办 */
const TABS: { key: ArtifactTab; label: string; tip: string; group: 'work' | 'ref' | 'todo' }[] = [
  { key: 'text', label: tr('正文'), tip: HELP.tab_text, group: 'work' },
  { key: 'outline', label: tr('大纲'), tip: HELP.tab_outline, group: 'work' },
  { key: 'bible', label: tr('设定集'), tip: HELP.tab_bible, group: 'ref' },
  { key: 'style', label: tr('风格卡'), tip: HELP.tab_style, group: 'ref' },
  { key: 'agenda', label: tr('待办'), tip: HELP.tab_agenda, group: 'todo' },
  { key: 'timeline', label: tr('时间线'), tip: HELP.tab_timeline, group: 'todo' },
];

export function ArtifactPanel({ projectId }: { projectId: string }) {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const { data: agenda } = useAgenda(projectId);
  const todo =
    (agenda?.items.filter((i) => i.status === 'open' && i.stage !== 'writing').length ?? 0) +
    (agenda?.pending_proposals.length ?? 0);
  const { data: impact } = useImpact(projectId);
  const open = impact?.conflicts.filter((c) => c.status === 'open') ?? [];
  const unchecked = impact?.changes.filter((c) => c.status === 'unchecked').length ?? 0;
  const issues = open.length + unchecked;
  // 颜色跟着最重的那一条走；有修改没检查算黄色
  const top = worst(countLevels(open));
  const tone = top === 'hard' ? 'hard' : top === 'maybe' || unchecked ? 'maybe' : 'note';

  return (
    <section className="flex min-h-0 min-w-0 flex-col">
      <div
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-stone-200 px-3 pt-2 text-sm whitespace-nowrap dark:border-stone-800"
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
                {t.key === 'timeline' && issues > 0 && (
                  <span className={cx('ml-1 rounded-full px-1.5 text-[10px]', SEVERITY[tone].chip)}>
                    {issues}
                  </span>
                )}
                {t.key === 'agenda' && todo > 0 && (
                  <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                    {todo}
                  </span>
                )}
              </button>
            </Tip>
          </span>
        ))}
      </div>
      <TabIntro key={tab} tab={tab} />
      <div
        data-scroll-main
        className={cx('min-h-0 flex-1', tab === 'bible' ? 'overflow-hidden' : 'overflow-y-auto')}
      >
        {tab === 'text' && <ChapterView projectId={projectId} />}
        {tab === 'outline' && <OutlineEditor projectId={projectId} />}
        {tab === 'bible' && <BibleTab projectId={projectId} />}
        {tab === 'style' && <StyleTab projectId={projectId} />}
        {tab === 'agenda' && <AgendaTab projectId={projectId} />}
        {tab === 'timeline' && <TimelineTab projectId={projectId} />}
      </div>
    </section>
  );
}
