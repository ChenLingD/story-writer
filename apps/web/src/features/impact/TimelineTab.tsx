import { useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ChapterDTO, ConflictDTO, StoryMapDTO } from '@sw/shared';
import { get } from '../../api.ts';
import { HelpTip, Tip } from '../../components/Tooltip.tsx';
import { Button, Textarea, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { useChapters } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { ConflictFix } from './ConflictFix.tsx';
import { ImpactResult } from './ImpactResult.tsx';
import { SEVERITIES, SEVERITY, countLevels } from './severity.ts';
import { useImpact, useImpactActions } from './useImpact.ts';

import { tr, trMsg } from '../../i18n';
const STATUS_LABEL: Record<ConflictDTO['status'], string> = {
  open: tr('未处理'),
  rewritten: tr('已改正文'),
  bridged: tr('在后续圆回来'),
  kept: tr('保留'),
  reverted: tr('已撤回修改'),
};

/** 跳到正文里的一段 */
export function jumpToText(chapterId: string, quote?: string) {
  const ui = useUI.getState();
  ui.setView('write');
  ui.setChapter(chapterId);
  ui.setTab('text');
  if (quote) ui.setTextFocus({ chapterId, quote });
}

function useChapterLabel(projectId: string) {
  const { data: chapters = [] } = useChapters(projectId);
  return (id: string | null) => {
    const i = chapters.findIndex((c) => c.id === id);
    return i < 0
      ? tr('（已删除的章节）')
      : tr('第{0}章《{1}》', i + 1, chapters[i]!.title || tr('未命名'));
  };
}

/** "时间线"Tab（FR-9 / FR-9a）：修改影响、冲突、待圆事项、伏笔、事件 */
export function TimelineTab({ projectId }: { projectId: string }) {
  const { data } = useImpact(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const label = useChapterLabel(projectId);
  const a = useImpactActions(projectId);
  const [showDone, setShowDone] = useState(false);
  const [newBridge, setNewBridge] = useDraft(`${projectId}.new-bridge`, '');
  const chapterId = useUI((s) => s.chapterId);
  const result = useUI((s) => s.impactResult);

  const pending =
    data?.changes.filter((c) => c.status === 'unchecked' || c.status === 'checking') ?? [];
  // 最重要的排最前面：先按级别，同级按章节先后
  const rank = (c: ConflictDTO) =>
    SEVERITIES.indexOf(c.severity) * 1e4 + chapters.findIndex((x) => x.id === c.chapter_id);
  const open = (data?.conflicts.filter((c) => c.status === 'open') ?? []).sort(
    (x, y) => rank(x) - rank(y),
  );
  const levels = countLevels(open);
  const closed = data?.conflicts.filter((c) => c.status !== 'open') ?? [];
  const bridges = data?.bridges.filter((b) => b.status === 'open') ?? [];
  const doneBridges = data?.bridges.filter((b) => b.status === 'done') ?? [];
  const groups = [...new Set(open.map((c) => c.change_id))].map((id) => ({
    change: data!.changes.find((c) => c.id === id),
    items: open.filter((c) => c.change_id === id),
  }));

  return (
    <div className="space-y-6 p-4 text-sm" data-testid="timeline-tab">
      <section className="space-y-2">
        <h3 className="font-semibold">
          {tr('修改影响')}
          <HelpTip content={HELP.impact_section} />
        </h3>
        {result && <ImpactResult projectId={projectId} label={label(result.chapterId)} />}
        {!pending.length && !open.length && (
          <p className="text-xs text-stone-500">
            {tr(
              '没有待检查的修改，也没有未处理的冲突。回头改了前面的章节后，这里会提示检查对后文的影响。',
            )}
          </p>
        )}
        {pending.map((c) => (
          <div
            key={c.id}
            className="flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40"
          >
            <span className="flex-1">
              ◷ {label(c.chapter_id)} {tr('改过，后面还有已写的章节，还没检查对后文的影响。')}
              {c.error && (
                <span className="block text-xs text-red-600">
                  {tr('上次没检查成：')}
                  {trMsg(c.error)}
                </span>
              )}
            </span>
            {c.status === 'checking' ||
            (a.check.isPending && a.check.variables === c.chapter_id) ? (
              <span className="animate-pulse text-xs text-amber-700">
                {tr('AI 正在检查…通常要 1–3 分钟，可以先做别的')}
              </span>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={a.check.isPending}
                  onClick={() => a.check.mutate(c.chapter_id)}
                  tip={HELP.impact_check}
                >
                  {c.error ? tr('🔍 再试一次') : tr('🔍 检查影响')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => a.dismiss.mutate(c.id)}
                  tip={HELP.impact_dismiss}
                >
                  {tr('不用检查')}
                </Button>
              </>
            )}
          </div>
        ))}
        {open.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="conflict-levels">
            {tr('还没处理：')}
            {SEVERITIES.filter((s) => levels[s] > 0).map((s) => (
              <span key={s} className={cx('rounded px-1.5 py-0.5', SEVERITY[s].chip)}>
                {SEVERITY[s].icon} {SEVERITY[s].label} {levels[s]}
              </span>
            ))}
          </p>
        )}
        {groups.map((g) => (
          <div
            key={g.change?.id ?? 'x'}
            className="space-y-2 rounded-lg border border-stone-200 p-3 dark:border-stone-800"
          >
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex-1">
                <div className="font-medium">
                  {label(g.change?.chapter_id ?? null)} {tr('的修改')}
                </div>
                <ul className="mt-1 list-disc pl-5 text-xs text-stone-600 dark:text-stone-400">
                  {g.change?.changes.map((x, i) => (
                    <li key={i}>{x.what}</li>
                  ))}
                </ul>
              </div>
              {g.change && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={a.revert.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        tr(
                          '把{0}恢复到修改前的版本？（修改后的版本仍在历史里）',
                          label(g.change!.chapter_id),
                        ),
                      )
                    )
                      a.revert.mutate(g.change!.id);
                  }}
                  tip={HELP.impact_revert}
                >
                  {tr('↶ 撤回这次修改')}
                </Button>
              )}
            </div>
            {g.items.map((c) => (
              <ConflictCard key={c.id} projectId={projectId} conflict={c} label={label} />
            ))}
          </div>
        ))}
        {closed.length > 0 && (
          <>
            <button
              className="text-xs text-stone-500 hover:underline"
              onClick={() => setShowDone(!showDone)}
            >
              {showDone ? '▾' : '▸'} {tr('已处理的冲突（')}
              {closed.length}
              {tr('）')}
            </button>
            {showDone && (
              <ul className="space-y-1">
                {closed.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 text-xs text-stone-500">
                    <span className="flex-1 truncate">
                      {label(c.chapter_id)}
                      {tr('：')}
                      {c.problem}
                    </span>
                    <span>
                      {c.status === 'rewritten' && c.resolution
                        ? trMsg(c.resolution)
                        : STATUS_LABEL[c.status]}
                    </span>
                    {c.status === 'kept' && (
                      <button className="hover:underline" onClick={() => a.reopen.mutate(c.id)}>
                        {tr('重新打开')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">
          {tr('待圆事项')}
          <HelpTip content={HELP.bridges} />
        </h3>
        {!bridges.length && (
          <p className="text-xs text-stone-500">
            {tr('没有待圆事项。处理冲突时选"在后续圆回来"，或者在下面手动添加。')}
          </p>
        )}
        <ul className="space-y-1.5">
          {bridges.map((b) => (
            <li
              key={b.id}
              className="flex items-start gap-2 rounded border border-sky-200 bg-sky-50 px-2 py-1.5 dark:border-sky-900 dark:bg-sky-950/40"
            >
              <span className="flex-1">
                {b.text}
                <span className="block text-xs text-stone-500">
                  {tr('写')}
                  {b.after_chapter_id ? tr('{0}之后', label(b.after_chapter_id)) : tr('后续')}
                  {tr('的章节时会提醒 AI')}
                </span>
              </span>
              <Tip content={tr('已经在后面的章节里交代了，不再提醒')}>
                <button
                  className="shrink-0 text-xs text-emerald-700 hover:underline"
                  onClick={() => a.updateBridge.mutate({ id: b.id, status: 'done' })}
                >
                  {tr('✓ 已圆回来')}
                </button>
              </Tip>
              <button
                className="shrink-0 text-xs text-stone-400 hover:text-red-600"
                onClick={() => a.removeBridge.mutate(b.id)}
              >
                {tr('删除')}
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newBridge.trim()) return;
            a.addBridge.mutate({ text: newBridge, after_chapter_id: chapterId });
            setNewBridge('');
          }}
        >
          <Textarea
            rows={1}
            placeholder={tr('手动添加：比如 后面要交代哥哥其实是假死')}
            value={newBridge}
            onChange={(e) => setNewBridge(e.target.value)}
            aria-label={tr('添加待圆事项')}
          />
          <Button type="submit" size="sm" className="shrink-0" disabled={!newBridge.trim()}>
            {tr('添加')}
          </Button>
        </form>
        {doneBridges.length > 0 && (
          <p className="text-xs text-stone-400">
            {tr('已圆回来')} {doneBridges.length} {tr('件')}
          </p>
        )}
      </section>

      <MapLists projectId={projectId} chapters={chapters} label={label} />
    </div>
  );
}

function ConflictCard({
  projectId,
  conflict: c,
  label,
}: {
  projectId: string;
  conflict: ConflictDTO;
  label: (id: string | null) => string;
}) {
  const a = useImpactActions(projectId);
  const [mode, setMode] = useState<'later' | 'earlier' | 'bridge' | null>(null);
  const [bridge, setBridge] = useDraft(`${projectId}.bridge.${c.id}`, c.bridge);
  const sev = SEVERITY[c.severity];
  return (
    <div
      className="space-y-1.5 rounded border border-stone-200 bg-white p-2 dark:border-stone-800 dark:bg-stone-900"
      data-testid="conflict"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cx('rounded px-1.5 py-0.5', sev.chip)}>
          {sev.icon} {sev.label}
        </span>
        <button
          className="text-sky-700 hover:underline dark:text-sky-400"
          onClick={() => jumpToText(c.chapter_id, c.quote)}
          title={tr('跳到原文')}
        >
          {label(c.chapter_id)} →
        </button>
      </div>
      {c.quote && (
        <blockquote className="border-l-2 border-stone-300 pl-2 font-serif text-stone-600 dark:text-stone-400">
          {c.quote}
        </blockquote>
      )}
      <p>{c.problem}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant={mode === 'later' ? 'primary' : undefined}
          onClick={() => setMode(mode === 'later' ? null : 'later')}
          tip={HELP.conflict_rewrite}
        >
          {tr('改后文')}
        </Button>
        <Button
          size="sm"
          variant={mode === 'earlier' ? 'primary' : undefined}
          onClick={() => setMode(mode === 'earlier' ? null : 'earlier')}
          tip={HELP.conflict_earlier}
        >
          {tr('改前文')}
        </Button>
        <Button
          size="sm"
          variant={mode === 'bridge' ? 'primary' : undefined}
          onClick={() => setMode(mode === 'bridge' ? null : 'bridge')}
          tip={HELP.conflict_bridge}
        >
          {tr('在后续圆回来')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => a.keep.mutate(c.id)}
          tip={HELP.conflict_keep}
        >
          {tr('保留')}
        </Button>
      </div>
      {(mode === 'later' || mode === 'earlier') && (
        <ConflictFix key={mode} projectId={projectId} conflict={c} side={mode} label={label} />
      )}
      {mode === 'bridge' && (
        <div className="space-y-1.5">
          <Textarea
            rows={2}
            value={bridge}
            onChange={(e) => setBridge(e.target.value)}
            aria-label={tr('怎么圆回来')}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={a.bridge.isPending || !bridge.trim()}
            onClick={() => a.bridge.mutate({ id: c.id, text: bridge })}
          >
            {tr('采纳，记为待圆事项')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** 伏笔和事件（来自故事图） */
function MapLists({
  projectId,
  chapters,
  label,
}: {
  projectId: string;
  chapters: ChapterDTO[];
  label: (id: string | null) => string;
}) {
  const { data } = useQuery({
    queryKey: ['storymap', projectId],
    queryFn: () => get<StoryMapDTO>(`/projects/${projectId}/storymap`),
  });
  const order = (id: string | null) => {
    const i = chapters.findIndex((c) => c.id === id);
    return i < 0 ? 1e9 : i;
  };
  const nodes = (data?.nodes ?? []).filter((n) => n.status === 'active');
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const foreshadows = nodes
    .filter((n) => n.kind === 'foreshadow')
    .map((n) => {
      const pay = (data?.edges ?? [])
        .filter((e) => e.kind === 'foreshadow' && e.status === 'active' && e.from_node_id === n.id)
        .map((e) => byId.get(e.to_node_id))
        .find(Boolean);
      return { n, pay };
    })
    .sort((x, y) => order(x.n.chapter_id) - order(y.n.chapter_id));
  const events = nodes
    .filter((n) => n.kind === 'event')
    .sort((x, y) => order(x.chapter_id) - order(y.chapter_id));
  const open = (chapterId: string | null, quote?: string) =>
    chapterId && jumpToText(chapterId, quote);

  return (
    <>
      <section className="space-y-2">
        <h3 className="font-semibold">
          {tr('伏笔')}
          <HelpTip content={HELP.foreshadow_list} />
        </h3>
        {!foreshadows.length ? (
          <p className="text-xs text-stone-500">
            {tr('故事图里还没有伏笔。章节定稿后 AI 会提取，也可以在故事图里手动添加。')}
          </p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-left text-stone-500">
              <tr>
                <th className="py-1 font-normal">{tr('伏笔')}</th>
                <th className="font-normal">{tr('埋在')}</th>
                <th className="font-normal">{tr('回收')}</th>
              </tr>
            </thead>
            <tbody>
              {foreshadows.map(({ n, pay }) => (
                <tr key={n.id} className="border-t border-stone-200 dark:border-stone-800">
                  <td className="py-1 pr-2">
                    <button
                      className="text-left hover:underline"
                      onClick={() => open(n.chapter_id, n.anchor?.quote)}
                    >
                      {n.title}
                    </button>
                  </td>
                  <td className="pr-2 whitespace-nowrap text-stone-500">
                    {n.chapter_id ? label(n.chapter_id) : '—'}
                  </td>
                  <td className="whitespace-nowrap">
                    {pay ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ {label(pay.chapter_id)}
                      </span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">{tr('未回收')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">
          {tr('事件')}
          <HelpTip content={HELP.event_list} />
        </h3>
        {!events.length ? (
          <p className="text-xs text-stone-500">{tr('故事图里还没有事件。')}</p>
        ) : (
          <ol className="space-y-1 text-xs">
            {events.map((n) => (
              <li key={n.id} className="flex gap-2">
                <span className="w-28 shrink-0 truncate text-stone-500">
                  {n.chapter_id ? label(n.chapter_id) : '—'}
                </span>
                <button
                  className="min-w-0 flex-1 truncate text-left hover:underline"
                  onClick={() => open(n.chapter_id, n.anchor?.quote)}
                >
                  {n.title}
                </button>
                {n.story_time && <span className="shrink-0 text-stone-400">{n.story_time}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
