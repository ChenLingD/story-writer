import { useMemo, useState } from 'react';
import type { ClassifyResultDTO, TrackResultDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { Button, Input, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { useProject } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BranchMenu } from '../workspace/BranchMenu.tsx';
import { CategoryView } from './CategoryView.tsx';
import { CharacterDetail } from './CharacterDetail.tsx';
import { Inbox } from './Inbox.tsx';
import { ManageDialog } from './ManageDialog.tsx';
import { RelationView } from './RelationView.tsx';
import { TableView } from './TableView.tsx';
import { NONE, matchesSearch, useCharMutation, useOverview } from './shared.ts';

import { LangToggle } from '../../components/LangToggle.tsx';
import { TabIntro } from '../help/TabIntro.tsx';
import { HelpButton } from '../help/HelpGuide.tsx';
import { tr } from '../../i18n';
type Mode = 'category' | 'relation' | 'table';
const MODES: { value: Mode; label: string }[] = [
  { value: 'category', label: tr('分类') },
  { value: 'relation', label: tr('关系') },
  { value: 'table', label: tr('表格') },
];

export function CharactersPage({ projectId }: { projectId: string }) {
  const setView = useUI((s) => s.setView);
  const setTab = useUI((s) => s.setTab);
  const setNotice = useUI((s) => s.setNotice);
  const selectedId = useUI((s) => s.characterId);
  const openCharacter = useUI((s) => s.openCharacter);
  const { data: project } = useProject(projectId);
  const { data: ov } = useOverview(projectId);
  const [mode, setMode] = useState<Mode>(
    () => (localStorage.getItem('sw.charMode') as Mode | null) ?? 'category',
  );
  const [q, setQ] = useState('');
  const [manage, setManage] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const characters = ov?.characters ?? NONE;
  const list = useMemo(() => characters.filter((c) => matchesSearch(c, q)), [characters, q]);
  const select = (id: string | null) => openCharacter(id);
  const selected = selectedId && characters.some((c) => c.id === selectedId) ? selectedId : null;

  const classify = useCharMutation(projectId, async () => {
    const r = await post<ClassifyResultDTO>(`/projects/${projectId}/characters/classify`);
    setMsg(
      r.dimensions || r.tags || r.aliases || r.state_fields || r.merges
        ? tr(
            'AI 建议了 {0} 个分类维度、{1} 个标签、{2} 个别名{3}{4}。在右侧确认。',
            r.dimensions,
            r.tags,
            r.aliases,
            r.state_fields ? tr('、{0} 个状态字段', r.state_fields) : '',
            r.merges ? tr('，还发现 {0} 对可能重复的人物', r.merges) : '',
          )
        : tr('AI 没有新的分类建议。'),
    );
  });
  const track = useCharMutation(projectId, async () => {
    const r = await post<TrackResultDTO>(`/projects/${projectId}/characters/track`);
    setMsg(
      tr(
        '更新了 {0} 个人物：{1} 条经历、{2} 项状态{3}{4}。',
        r.characters,
        r.events,
        r.states,
        r.proposals ? tr('，{0} 条建议等你确认', r.proposals) : '',
        r.conflicts.length ? tr('。⚠ 发现 {0} 处可能的矛盾', r.conflicts.length) : '',
      ),
    );
  });

  if (!ov) return <div className="p-6 text-sm text-stone-500">{tr('加载中…')}</div>;
  const untracked = ov.untracked_chapter_ids.length;
  const busy = classify.isPending || track.isPending;

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2 text-sm dark:border-stone-800">
        <Button size="sm" variant="ghost" onClick={() => setView('write')}>
          {tr('← 返回写作')}
        </Button>
        <span className="font-semibold">
          {tr('《')}
          {project?.title ?? '…'}
          {tr('》人物')}
        </span>
        <BranchMenu projectId={projectId} />
        <span className="mx-1 h-5 w-px bg-stone-300 dark:bg-stone-700" />
        <Tip content={HELP.ch_view}>
          <div
            className="flex overflow-hidden rounded-md border border-stone-300 dark:border-stone-700"
            role="group"
            aria-label={tr('视图')}
          >
            {MODES.map((m) => (
              <button
                key={m.value}
                aria-pressed={mode === m.value}
                onClick={() => {
                  setMode(m.value);
                  localStorage.setItem('sw.charMode', m.value);
                }}
                className={cx(
                  'px-2 py-1 text-xs',
                  mode === m.value
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'hover:bg-stone-100 dark:hover:bg-stone-800',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </Tip>
        <Tip content={HELP.ch_search}>
          <Input
            className="!w-40 py-1 text-xs"
            placeholder={tr('搜索人物…')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={tr('搜索人物')}
          />
        </Tip>
        <span className="ml-auto" />
        {characters.length > 0 && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => classify.mutate()}
            tip={HELP.ch_classify}
          >
            {classify.isPending ? tr('AI 正在分类…') : tr('✨ AI 建议分类')}
          </Button>
        )}
        {untracked > 0 && (
          <Button size="sm" disabled={busy} onClick={() => track.mutate()} tip={HELP.ch_track}>
            {track.isPending ? tr('AI 正在读章节…') : tr('🔄 跟踪 {0} 个定稿章节', untracked)}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setManage(true)} tip={HELP.ch_manage}>
          {tr('⚙ 管理分类')}
        </Button>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <HelpButton />
          <LangToggle />
        </span>
      </header>
      <TabIntro tab="characters" />

      {msg && (
        <div className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200">
          <span className="flex-1">{msg}</span>
          <button onClick={() => setMsg(null)} aria-label={tr('关闭提示')}>
            ✕
          </button>
        </div>
      )}

      {characters.length === 0 ? (
        <div className="mx-auto mt-16 max-w-md space-y-3 text-center text-sm text-stone-600 dark:text-stone-400">
          <p className="text-base font-medium text-stone-800 dark:text-stone-200">
            {tr('还没有人物')}
          </p>
          <p>
            {tr(
              '人物来自设定集。你可以在设定集里新建人物、导入 SillyTavern 世界书 / 角色卡，或者在构思对话里让 AI 提议人物。',
            )}
          </p>
          <p>{tr('有了人物、章节定稿之后，这里会记下每个人的经历、状态和关系。')}</p>
          <Button
            variant="primary"
            onClick={() => {
              setTab('bible');
              setView('write');
              setNotice(null);
            }}
          >
            {tr('去设定集')}
          </Button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1">
            {mode === 'category' && (
              <CategoryView
                projectId={projectId}
                ov={ov}
                list={list}
                selectedId={selected}
                onSelect={select}
              />
            )}
            {mode === 'relation' && (
              <RelationView
                projectId={projectId}
                ov={ov}
                list={list}
                selectedId={selected}
                onSelect={select}
              />
            )}
            {mode === 'table' && (
              <TableView
                projectId={projectId}
                ov={ov}
                list={list}
                selectedId={selected}
                onSelect={select}
              />
            )}
          </main>
          <aside className="flex w-96 shrink-0 flex-col border-l border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-950">
            {selected ? (
              <CharacterDetail
                projectId={projectId}
                ov={ov}
                id={selected}
                onClose={() => select(null)}
              />
            ) : (
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                <h3 className="text-sm font-semibold">{tr('待处理')}</h3>
                <Inbox projectId={projectId} ov={ov} />
                {!ov.dimensions.length && (
                  <p className="text-xs text-stone-500">
                    {tr(
                      '还没有分类。点上方"✨ AI 建议分类"，AI 会按这个故事的世界观提出分类方式；也可以在"⚙ 管理分类"里自己建。',
                    )}
                  </p>
                )}
                {!ov.batches.length && !untracked && (
                  <p className="text-xs text-stone-500">
                    {tr(
                      '章节定稿后，AI 会自动记下这一章里人物的经历、状态和关系变化。点一张人物卡看详情。',
                    )}
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
      <ManageDialog projectId={projectId} ov={ov} open={manage} onClose={() => setManage(false)} />
    </div>
  );
}
