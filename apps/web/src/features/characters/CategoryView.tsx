import { useMemo, useState } from 'react';
import type { CharactersOverviewDTO, CharacterSummaryDTO, TagDimensionDTO } from '@sw/shared';
import { Select, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { colorOf, tagOf, useChapterInfo } from './shared.ts';

import { tr, trData } from '../../i18n';
export function Avatar({ c, size = 40 }: { c: CharacterSummaryDTO; size?: number }) {
  return c.avatar_image_id ? (
    <img
      src={`/api/images/${c.avatar_image_id}`}
      alt=""
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-stone-200 font-semibold text-stone-600 dark:bg-stone-800 dark:text-stone-300"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {c.name.slice(0, 1)}
    </span>
  );
}

export function TagChip({
  value,
  color,
  proposed,
}: {
  value: string;
  color?: string;
  proposed?: boolean;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] leading-none',
        proposed && 'border border-dashed',
      )}
      style={{
        background: color ? `${color}22` : undefined,
        color: color ?? undefined,
        borderColor: color,
      }}
      title={proposed ? tr('AI 建议，还没确认') : undefined}
    >
      {value}
      {proposed && '?'}
    </span>
  );
}

function Card({
  c,
  ov,
  selected,
  onSelect,
  projectId,
}: {
  c: CharacterSummaryDTO;
  ov: CharactersOverviewDTO;
  selected: boolean;
  onSelect: () => void;
  projectId: string;
}) {
  const info = useChapterInfo(projectId);
  const fields = new Map(ov.state_fields.map((f) => [f.key, trData(f.label)]));
  const state = Object.entries(c.state).slice(0, 2);
  return (
    <button
      onClick={onSelect}
      className={cx(
        'flex w-60 flex-col gap-1.5 rounded-lg border bg-white p-3 text-left text-sm shadow-sm transition hover:shadow dark:bg-stone-900',
        selected
          ? 'border-stone-900 ring-1 ring-stone-900 dark:border-stone-100 dark:ring-stone-100'
          : 'border-stone-200 dark:border-stone-800',
      )}
      data-testid="character-card"
    >
      <div className="flex items-center gap-2">
        <Avatar c={c} />
        <div className="min-w-0">
          <div className="truncate font-semibold">{c.name}</div>
          {c.aliases.length > 0 && (
            <div className="truncate text-xs text-stone-500">
              {tr('又称')} {c.aliases.map((a) => a.alias).join(tr('、'))}
            </div>
          )}
        </div>
      </div>
      {c.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {c.tags.map((t) => {
            const d = ov.dimensions.find((x) => x.id === t.dimension_id);
            return (
              <TagChip
                key={t.id}
                value={t.value}
                color={d ? colorOf(d, t.value) : '#57534e'}
                proposed={t.status === 'proposed'}
              />
            );
          })}
        </div>
      )}
      {c.brief && (
        <p className="line-clamp-2 text-xs text-stone-600 dark:text-stone-400">{c.brief}</p>
      )}
      {state.length > 0 && (
        <div className="space-y-0.5 text-xs text-stone-500">
          {state.map(([k, v]) => (
            <div key={k} className="truncate">
              {fields.get(k) ?? k}
              {tr('：')}
              {v.value}
            </div>
          ))}
        </div>
      )}
      <div className="text-[11px] text-stone-400">
        {c.appearance_count
          ? tr('出场 {0} 章 · {1}起', c.appearance_count, info.label(c.first_chapter_id))
          : tr('还没有出场记录')}
      </div>
    </button>
  );
}

export function CategoryView({
  projectId,
  ov,
  list,
  selectedId,
  onSelect,
}: {
  projectId: string;
  ov: CharactersOverviewDTO;
  list: CharacterSummaryDTO[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const dims = ov.dimensions;
  const [groupId, setGroupId] = useState<string>('');
  const group = dims.find((d) => d.id === groupId) ?? dims[0];
  /** dimension_id → 选中的取值 */
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const toggle = (d: TagDimensionDTO, v: string) =>
    setFilters((f) => {
      const cur = f[d.id] ?? [];
      return { ...f, [d.id]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] };
    });

  const filtered = useMemo(
    () =>
      list.filter((c) =>
        Object.entries(filters).every(([did, vals]) => {
          if (!vals.length) return true;
          const d = dims.find((x) => x.id === did);
          return d ? vals.includes(tagOf(c, d)?.value ?? '') : true;
        }),
      ),
    [list, filters, dims],
  );

  const groups = useMemo(() => {
    if (!group) return [{ key: '', label: '', color: '', items: filtered }];
    const out = group.values.map((v) => ({
      key: v.value,
      label: v.value,
      color: v.color,
      items: filtered.filter((c) => tagOf(c, group)?.value === v.value),
    }));
    const rest = filtered.filter((c) => !tagOf(c, group));
    if (rest.length)
      out.push({ key: '__none', label: tr('未分类'), color: '#a8a29e', items: rest });
    return out.filter((g) => g.items.length);
  }, [group, filtered]);

  return (
    <div className="flex h-full flex-col">
      {dims.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-200 px-4 py-2 text-xs dark:border-stone-800">
          <Tip content={HELP.ch_group}>
            <label className="flex items-center gap-1">
              {tr('分组')}
              <Select
                className="!w-auto py-0.5 text-xs"
                value={group?.id ?? ''}
                onChange={(e) => setGroupId(e.target.value)}
                aria-label={tr('分组维度')}
              >
                {dims.map((d) => (
                  <option key={d.id} value={d.id}>
                    {tr('按')}
                    {d.name}
                    {d.status === 'proposed' ? tr('（建议）') : ''}
                  </option>
                ))}
              </Select>
            </label>
          </Tip>
          <Tip content={HELP.ch_filter}>
            <span className="text-stone-500">{tr('筛选：')}</span>
          </Tip>
          {dims.map((d) => (
            <span key={d.id} className="flex flex-wrap items-center gap-1">
              <span className="text-stone-500">{d.name}</span>
              {d.values.map((v) => {
                const on = filters[d.id]?.includes(v.value);
                return (
                  <button
                    key={v.value}
                    onClick={() => toggle(d, v.value)}
                    aria-pressed={!!on}
                    className={cx(
                      'rounded-full border px-1.5 py-0.5',
                      on ? 'text-white' : 'bg-white dark:bg-stone-900',
                    )}
                    style={{ borderColor: v.color, background: on ? v.color : undefined }}
                  >
                    {v.value}
                  </button>
                );
              })}
            </span>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {groups.map((g) => (
          <section key={g.key}>
            {g.label && (
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <span className="h-3 w-3 rounded-full" style={{ background: g.color }} />
                {g.label}
                <span className="font-normal text-stone-400">{g.items.length}</span>
              </h3>
            )}
            <div className="flex flex-wrap gap-3">
              {g.items.map((c) => (
                <Card
                  key={c.id}
                  c={c}
                  ov={ov}
                  projectId={projectId}
                  selected={c.id === selectedId}
                  onSelect={() => onSelect(c.id)}
                />
              ))}
            </div>
          </section>
        ))}
        {!filtered.length && (
          <p className="text-sm text-stone-500">{tr('没有符合条件的人物。试试清空搜索或筛选。')}</p>
        )}
      </div>
    </div>
  );
}
