import { useDraft } from '../../drafts.ts';
import { useState, type ReactNode } from 'react';
import type {
  CharacterDetailDTO,
  CharacterEventDTO,
  CharacterRelationDTO,
  CharactersOverviewDTO,
  RelationType,
} from '@sw/shared';
import { del, post, put } from '../../api.ts';
import { Button, Input, Select, cx } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { useUI } from '../../store.ts';
import { Avatar, TagChip } from './CategoryView.tsx';
import { REL, REL_TYPES, colorOf, useChapterInfo, useCharMutation, useDetail } from './shared.ts';

import { tr, trData } from '../../i18n';
function Section({ title, tip, children }: { title: string; tip?: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-stone-200 pt-3 dark:border-stone-800">
      <h4 className="text-xs font-semibold text-stone-500">
        {title}
        {tip && <HelpTip content={tip} />}
      </h4>
      {children}
    </section>
  );
}

function Pending({ onAccept, onReject }: { onAccept: () => void; onReject: () => void }) {
  return (
    <span className="ml-1 inline-flex gap-1">
      <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        {tr('待确认')}
      </span>
      <button className="text-xs text-green-700 hover:underline" onClick={onAccept}>
        {tr('确认')}
      </button>
      <button className="text-xs text-stone-500 hover:underline" onClick={onReject}>
        {tr('不要')}
      </button>
    </span>
  );
}

export function CharacterDetail({
  projectId,
  ov,
  id,
  onClose,
}: {
  projectId: string;
  ov: CharactersOverviewDTO;
  id: string;
  onClose: () => void;
}) {
  const { data: d } = useDetail(projectId, id);
  if (!d) return <div className="p-4 text-sm text-stone-500">{tr('加载中…')}</div>;
  return <DetailBody projectId={projectId} ov={ov} d={d} onClose={onClose} />;
}

function DetailBody({
  projectId,
  ov,
  d,
  onClose,
}: {
  projectId: string;
  ov: CharactersOverviewDTO;
  d: CharacterDetailDTO;
  onClose: () => void;
}) {
  const c = d.summary;
  const base = `/projects/${projectId}/characters`;
  const info = useChapterInfo(projectId);
  const setView = useUI((s) => s.setView);
  const setChapter = useUI((s) => s.setChapter);
  const setTab = useUI((s) => s.setTab);
  const setTextFocus = useUI((s) => s.setTextFocus);
  const setMapFocus = useUI((s) => s.setMapFocus);
  const openBibleEntry = useUI((s) => s.openBibleEntry);
  const m = useCharMutation(projectId, (f: () => Promise<unknown>) => f());
  const names = new Map(ov.characters.map((x) => [x.id, x.name]));
  const fieldLabel = new Map(ov.state_fields.map((f) => [f.key, trData(f.label)]));

  const [alias, setAlias] = useDraft(`${projectId}.char-alias.${c.id}`, '');
  const [freeTag, setFreeTag] = useDraft(`${projectId}.char-tag.${c.id}`, '');
  const [history, setHistory] = useState(false);
  const [stateForm, setStateForm] = useDraft<{
    field: string;
    value: string;
    chapter: string;
  } | null>(`${projectId}.char-state.${c.id}`, null);
  const [relForm, setRelForm] = useDraft<{
    to: string;
    type: RelationType;
    label: string;
    directed: boolean;
    since: string;
  } | null>(`${projectId}.char-rel.${c.id}`, null);

  const openText = (chapterId: string, quote?: string) => {
    setChapter(chapterId);
    setTab('text');
    if (quote) setTextFocus({ chapterId, quote });
    setView('write');
  };

  const relText = (r: CharacterRelationDTO) => {
    const other = names.get(r.from_entry_id === c.id ? r.to_entry_id : r.from_entry_id) ?? '?';
    const arrow = r.directed ? (r.from_entry_id === c.id ? '→' : '←') : '—';
    const range =
      r.since_chapter_id || r.until_chapter_id
        ? tr(
            '（{0}{1}）',
            info.label(r.since_chapter_id),
            r.until_chapter_id ? tr(' – {0}结束', info.label(r.until_chapter_id)) : tr(' 起'),
          )
        : '';
    return { other, arrow, range };
  };

  const eventsByChapter = new Map<string, CharacterEventDTO[]>();
  for (const e of d.events)
    eventsByChapter.set(e.chapter_id, [...(eventsByChapter.get(e.chapter_id) ?? []), e]);

  return (
    <div className="flex h-full flex-col" data-testid="character-detail">
      <div className="flex items-center gap-3 border-b border-stone-200 p-3 dark:border-stone-800">
        <Avatar c={c} size={48} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold">{c.name}</div>
          <button
            className="text-xs text-stone-500 hover:underline"
            onClick={() => {
              openBibleEntry(c.id);
              setView('write');
            }}
            title={HELP.ch_to_bible}
          >
            {tr('在设定集中打开档案 →')}
          </button>
        </div>
        <button
          className="text-stone-500 hover:text-stone-900"
          onClick={onClose}
          aria-label={tr('关闭详情')}
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm">
        {c.brief && <p className="text-xs text-stone-600 dark:text-stone-400">{c.brief}</p>}

        <Section title={tr('别名')} tip={HELP.ch_aliases}>
          <div className="flex flex-wrap items-center gap-1">
            {c.aliases.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-1 rounded bg-stone-200 px-1.5 py-0.5 text-xs dark:bg-stone-800"
              >
                {a.alias}
                <button
                  aria-label={tr('删除别名 {0}', a.alias)}
                  className="text-stone-500 hover:text-red-600"
                  onClick={() => m.mutate(() => del(`${base}/aliases/${a.id}`))}
                >
                  ×
                </button>
              </span>
            ))}
            <form
              className="inline-flex"
              onSubmit={(e) => {
                e.preventDefault();
                if (!alias.trim()) return;
                m.mutate(() => post(`${base}/${c.id}/aliases`, { alias, kind: 'nickname' }));
                setAlias('');
              }}
            >
              <Input
                className="!w-24 py-0.5 text-xs"
                placeholder={tr('+ 别名')}
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                aria-label={tr('添加别名')}
              />
            </form>
          </div>
        </Section>

        <Section title={tr('分类')} tip={HELP.ch_tags}>
          {ov.dimensions.map((dim) => {
            const ts = c.tags.filter((t) => t.dimension_id === dim.id);
            const active = ts.find((t) => t.status === 'active');
            const proposed = ts.find((t) => t.status === 'proposed');
            return (
              <div key={dim.id} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 truncate text-stone-500">{dim.name}</span>
                <Select
                  className="!w-auto py-0.5 text-xs"
                  value={active?.value ?? ''}
                  aria-label={tr('{0}取值', dim.name)}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v && active) m.mutate(() => del(`${base}/tags/${active.id}`));
                    else if (v)
                      m.mutate(() =>
                        post(`${base}/tags`, { entry_id: c.id, dimension_id: dim.id, value: v }),
                      );
                  }}
                >
                  <option value="">{tr('（未分类）')}</option>
                  {dim.values.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.value}
                    </option>
                  ))}
                </Select>
                {proposed && (
                  <span className="inline-flex items-center gap-1">
                    <TagChip value={proposed.value} color={colorOf(dim, proposed.value)} proposed />
                    <Pending
                      onAccept={() => m.mutate(() => post(`${base}/tags/${proposed.id}/accept`))}
                      onReject={() => m.mutate(() => del(`${base}/tags/${proposed.id}`))}
                    />
                  </span>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-1">
            {c.tags
              .filter((t) => !t.dimension_id)
              .map((t) => (
                <span key={t.id} className="inline-flex items-center gap-1">
                  <TagChip value={t.value} color="#57534e" proposed={t.status === 'proposed'} />
                  {t.status === 'proposed' ? (
                    <Pending
                      onAccept={() => m.mutate(() => post(`${base}/tags/${t.id}/accept`))}
                      onReject={() => m.mutate(() => del(`${base}/tags/${t.id}`))}
                    />
                  ) : (
                    <button
                      aria-label={tr('删除标签 {0}', t.value)}
                      className="text-xs text-stone-400 hover:text-red-600"
                      onClick={() => m.mutate(() => del(`${base}/tags/${t.id}`))}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            <form
              className="inline-flex"
              onSubmit={(e) => {
                e.preventDefault();
                if (!freeTag.trim()) return;
                m.mutate(() =>
                  post(`${base}/tags`, { entry_id: c.id, dimension_id: null, value: freeTag }),
                );
                setFreeTag('');
              }}
            >
              <Input
                className="!w-24 py-0.5 text-xs"
                placeholder={tr('+ 自由标签')}
                value={freeTag}
                onChange={(e) => setFreeTag(e.target.value)}
                aria-label={tr('添加自由标签')}
              />
            </form>
          </div>
        </Section>

        <Section title={tr('当前状态')} tip={HELP.ch_state}>
          {ov.state_fields
            .filter((f) => f.status === 'active')
            .map((f) => {
              const s = c.state[f.key];
              return (
                <div key={f.key} className="flex gap-2 text-xs">
                  <span className="w-24 shrink-0 text-stone-500">{trData(f.label)}</span>
                  {s ? (
                    <span>
                      {s.value}{' '}
                      <span className="text-stone-400">
                        {tr('（')}
                        {info.label(s.chapter_id)}
                        {tr('起）')}
                      </span>
                    </span>
                  ) : (
                    <span className="text-stone-300">—</span>
                  )}
                </div>
              );
            })}
          {d.states
            .filter((s) => s.status === 'proposed')
            .map((s) => (
              <div key={s.id} className="text-xs">
                <span className="text-stone-500">{fieldLabel.get(s.field_key) ?? s.field_key}</span>{' '}
                → {s.value}
                {tr('（')}
                {info.label(s.chapter_id)}
                {tr('）')}
                <Pending
                  onAccept={() => m.mutate(() => post(`${base}/states/${s.id}/accept`))}
                  onReject={() => m.mutate(() => del(`${base}/states/${s.id}`))}
                />
              </div>
            ))}
          <div className="flex gap-3 text-xs">
            {d.states.length > 0 && (
              <button
                className="text-stone-500 hover:underline"
                onClick={() => setHistory(!history)}
              >
                {history ? tr('收起历史') : tr('历史（{0}）', d.states.length)}
              </button>
            )}
            <button
              className="text-stone-500 hover:underline"
              title={HELP.ch_state_add}
              onClick={() =>
                setStateForm(
                  stateForm
                    ? null
                    : {
                        field: ov.state_fields[0]?.key ?? '',
                        value: '',
                        chapter: c.last_chapter_id ?? '',
                      },
                )
              }
            >
              {tr('+ 记一条状态')}
            </button>
          </div>
          {stateForm && (
            <form
              className="space-y-1 rounded border border-stone-200 p-2 dark:border-stone-800"
              onSubmit={(e) => {
                e.preventDefault();
                if (!stateForm.value.trim()) return;
                m.mutate(() =>
                  post(`${base}/states`, {
                    entry_id: c.id,
                    field_key: stateForm.field,
                    value: stateForm.value,
                    chapter_id: stateForm.chapter || null,
                  }),
                );
                setStateForm(null);
              }}
            >
              <div className="flex gap-1">
                <Select
                  className="py-0.5 text-xs"
                  value={stateForm.field}
                  onChange={(e) => setStateForm({ ...stateForm, field: e.target.value })}
                  aria-label={tr('状态字段')}
                >
                  {ov.state_fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {trData(f.label)}
                    </option>
                  ))}
                </Select>
                <Select
                  className="py-0.5 text-xs"
                  value={stateForm.chapter}
                  onChange={(e) => setStateForm({ ...stateForm, chapter: e.target.value })}
                  aria-label={tr('从哪一章起')}
                >
                  <option value="">{tr('故事开始时')}</option>
                  {info.chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {info.title(ch.id)}
                      {tr('起')}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-1">
                <Input
                  className="py-0.5 text-xs"
                  placeholder={tr('状态，比如：受了重伤')}
                  value={stateForm.value}
                  onChange={(e) => setStateForm({ ...stateForm, value: e.target.value })}
                  aria-label={tr('状态值')}
                />
                <Button size="sm" type="submit">
                  {tr('记下')}
                </Button>
              </div>
            </form>
          )}
          {history && (
            <ul className="space-y-0.5 text-xs">
              {d.states.map((s) => (
                <li key={s.id} className="group flex gap-2">
                  <span className="w-12 shrink-0 text-stone-400">{info.label(s.chapter_id)}</span>
                  <span className="text-stone-500">
                    {fieldLabel.get(s.field_key) ?? s.field_key}
                  </span>
                  <span
                    className={cx('flex-1', s.status === 'proposed' && 'italic text-amber-700')}
                  >
                    {s.value}
                  </span>
                  <button
                    className="invisible text-stone-400 group-hover:visible hover:text-red-600"
                    aria-label={tr('删除这条状态')}
                    onClick={() => m.mutate(() => del(`${base}/states/${s.id}`))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={tr('关系')} tip={HELP.ch_relations}>
          <ul className="space-y-1 text-xs">
            {d.relations.map((r) => {
              const t = relText(r);
              const ended = !!r.until_chapter_id;
              return (
                <li
                  key={r.id}
                  className={cx(
                    'group flex flex-wrap items-center gap-1',
                    ended && 'text-stone-400',
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: REL[r.type].color }}
                  />
                  <span>{t.arrow}</span>
                  <span className="font-medium">{t.other}</span>
                  <span>
                    {REL[r.type].label}
                    {r.label && `·${r.label}`}
                  </span>
                  <span className="text-stone-400">{t.range}</span>
                  {r.status === 'proposed' ? (
                    <Pending
                      onAccept={() => m.mutate(() => post(`${base}/relations/${r.id}/accept`))}
                      onReject={() => m.mutate(() => post(`${base}/relations/${r.id}/reject`))}
                    />
                  ) : (
                    <button
                      className="invisible text-stone-400 group-hover:visible hover:text-red-600"
                      aria-label={tr('删除这条关系')}
                      onClick={() => m.mutate(() => del(`${base}/relations/${r.id}`))}
                    >
                      ×
                    </button>
                  )}
                  {r.reason && r.status === 'proposed' && (
                    <span className="w-full pl-3 text-stone-500">{r.reason}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {!d.relations.length && <p className="text-xs text-stone-400">{tr('还没有关系。')}</p>}
          <button
            className="text-xs text-stone-500 hover:underline"
            title={HELP.ch_rel_add}
            onClick={() =>
              setRelForm(
                relForm
                  ? null
                  : {
                      to: ov.characters.find((x) => x.id !== c.id)?.id ?? '',
                      type: 'friend',
                      label: '',
                      directed: false,
                      since: '',
                    },
              )
            }
          >
            {tr('+ 加一条关系')}
          </button>
          {relForm && (
            <form
              className="space-y-1 rounded border border-stone-200 p-2 dark:border-stone-800"
              onSubmit={(e) => {
                e.preventDefault();
                if (!relForm.to) return;
                m.mutate(() =>
                  post(`${base}/relations`, {
                    from_entry_id: c.id,
                    to_entry_id: relForm.to,
                    type: relForm.type,
                    label: relForm.label,
                    directed: relForm.directed,
                    since_chapter_id: relForm.since || null,
                  }),
                );
                setRelForm(null);
              }}
            >
              <div className="flex gap-1">
                <Select
                  className="py-0.5 text-xs"
                  value={relForm.to}
                  onChange={(e) => setRelForm({ ...relForm, to: e.target.value })}
                  aria-label={tr('关系对象')}
                >
                  {ov.characters
                    .filter((x) => x.id !== c.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </Select>
                <Select
                  className="py-0.5 text-xs"
                  value={relForm.type}
                  onChange={(e) => setRelForm({ ...relForm, type: e.target.value as RelationType })}
                  aria-label={tr('关系类型')}
                >
                  {REL_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-center gap-1">
                <Input
                  className="py-0.5 text-xs"
                  placeholder={tr('具体关系，如：表妹、带教')}
                  value={relForm.label}
                  onChange={(e) => setRelForm({ ...relForm, label: e.target.value })}
                  aria-label={tr('具体关系')}
                />
                <label
                  className="flex shrink-0 items-center gap-1 text-xs"
                  title={tr('暗恋、效忠、上下级这类单向关系：从这个人指向对方')}
                >
                  <input
                    type="checkbox"
                    checked={relForm.directed}
                    onChange={(e) => setRelForm({ ...relForm, directed: e.target.checked })}
                  />
                  {tr('单向')}
                </label>
              </div>
              <div className="flex gap-1">
                <Select
                  className="py-0.5 text-xs"
                  value={relForm.since}
                  onChange={(e) => setRelForm({ ...relForm, since: e.target.value })}
                  aria-label={tr('从哪一章开始')}
                >
                  <option value="">{tr('故事开始前就有')}</option>
                  {info.chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {info.title(ch.id)}
                      {tr('开始')}
                    </option>
                  ))}
                </Select>
                <Button size="sm" type="submit">
                  {tr('添加')}
                </Button>
              </div>
            </form>
          )}
        </Section>

        <Section title={tr('经历')} tip={HELP.ch_events}>
          {d.events.length === 0 && (
            <p className="text-xs text-stone-400">
              {tr('还没有记录。章节定稿后，AI 会把这个人物在这一章的经历记在这里。')}
            </p>
          )}
          {[...eventsByChapter].map(([chId, evs]) => (
            <div key={chId} className="space-y-1">
              <div className="text-xs font-medium text-stone-500">{info.title(chId)}</div>
              {evs.map((e) => (
                <div
                  key={e.id}
                  className="group rounded border border-stone-200 p-1.5 text-xs dark:border-stone-800"
                >
                  <div className="flex gap-1">
                    <span
                      className="shrink-0 text-amber-500"
                      title={tr('重要程度 {0}', e.importance)}
                    >
                      {'⭐'.repeat(e.importance)}
                    </span>
                    <span className={cx('flex-1', e.status === 'proposed' && 'italic')}>
                      {e.content}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-stone-500">
                    {e.status === 'proposed' && (
                      <Pending
                        onAccept={() => m.mutate(() => post(`${base}/events/${e.id}/accept`))}
                        onReject={() => m.mutate(() => del(`${base}/events/${e.id}`))}
                      />
                    )}
                    <button
                      className="hover:underline"
                      title={HELP.ch_event_text}
                      onClick={() => openText(e.chapter_id, e.anchor?.quote)}
                    >
                      {tr('📄 看原文')}
                    </button>
                    {e.story_node_id && (
                      <button
                        className="hover:underline"
                        title={HELP.ch_event_map}
                        onClick={() => {
                          setMapFocus({ chapterId: e.chapter_id, quote: e.anchor?.quote ?? '' });
                          setView('map');
                        }}
                      >
                        {tr('🗺 故事图')}
                      </button>
                    )}
                    <button
                      className="invisible hover:underline group-hover:visible"
                      onClick={() => {
                        const v = window.prompt(tr('修改这条经历'), e.content);
                        if (v && v.trim() && v !== e.content)
                          m.mutate(() => put(`${base}/events/${e.id}`, { content: v }));
                      }}
                    >
                      {tr('改')}
                    </button>
                    <button
                      className="invisible hover:text-red-600 group-hover:visible"
                      onClick={() => m.mutate(() => del(`${base}/events/${e.id}`))}
                    >
                      {tr('删除')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </Section>

        <Section title={tr('出场')} tip={HELP.ch_appearances}>
          {d.appearances.length ? (
            <div className="flex flex-wrap gap-1">
              {d.appearances.map((a) => (
                <button
                  key={a.chapter_id}
                  onClick={() => openText(a.chapter_id)}
                  className="rounded bg-stone-200 px-1.5 py-0.5 text-xs hover:bg-stone-300 dark:bg-stone-800"
                  title={tr('{0}：提到 {1} 次', info.title(a.chapter_id), a.mention_count)}
                >
                  {info.label(a.chapter_id)} · {a.mention_count}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-stone-400">{tr('还没有出场记录（章节定稿后统计）。')}</p>
          )}
        </Section>
      </div>
    </div>
  );
}
