import { useMemo, useState } from 'react';
import type { CharactersOverviewDTO, CharacterSummaryDTO } from '@sw/shared';
import { cx } from '../../components/ui.tsx';
import { Avatar, TagChip } from './CategoryView.tsx';
import { colorOf, tagOf, useChapterInfo } from './shared.ts';

import { tr } from '../../i18n';
type Col = {
  key: string;
  label: string;
  sort: (c: CharacterSummaryDTO) => string | number;
  render: (c: CharacterSummaryDTO) => React.ReactNode;
};

export function TableView({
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
  const info = useChapterInfo(projectId);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const chNo = (id: string | null) => (id ? (info.no.get(id) ?? 9999) : 9999);

  const cols: Col[] = useMemo(
    () => [
      {
        key: 'name',
        label: tr('人物'),
        sort: (c) => c.name,
        render: (c) => (
          <span className="flex items-center gap-2">
            <Avatar c={c} size={24} />
            <span className="font-medium">{c.name}</span>
          </span>
        ),
      },
      ...ov.dimensions.map<Col>((d) => ({
        key: `d:${d.id}`,
        label: d.name,
        sort: (c) => tagOf(c, d)?.value ?? '￿',
        render: (c) => {
          const t = tagOf(c, d);
          return t ? (
            <TagChip
              value={t.value}
              color={colorOf(d, t.value)}
              proposed={t.status === 'proposed'}
            />
          ) : null;
        },
      })),
      ...ov.state_fields
        .filter((f) => f.status === 'active')
        .map<Col>((f) => ({
          key: `s:${f.key}`,
          label: f.label,
          sort: (c) => c.state[f.key]?.value ?? '￿',
          render: (c) => {
            const s = c.state[f.key];
            return s ? (
              <span title={tr('{0}起', info.label(s.chapter_id))}>{s.value}</span>
            ) : (
              <span className="text-stone-300">—</span>
            );
          },
        })),
      {
        key: 'first',
        label: tr('首次出场'),
        sort: (c) => chNo(c.first_chapter_id),
        render: (c) => (c.first_chapter_id ? info.label(c.first_chapter_id) : '—'),
      },
      {
        key: 'last',
        label: tr('最近出场'),
        sort: (c) => chNo(c.last_chapter_id),
        render: (c) => (c.last_chapter_id ? info.label(c.last_chapter_id) : '—'),
      },
      {
        key: 'count',
        label: tr('出场章数'),
        sort: (c) => -c.appearance_count,
        render: (c) => c.appearance_count || '—',
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ov, info],
  );

  const rows = useMemo(() => {
    const col = cols.find((c) => c.key === sort.key) ?? cols[0]!;
    return [...list].sort((a, b) => {
      const x = col.sort(a);
      const y = col.sort(b);
      return (
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'zh')) * sort.dir
      );
    });
  }, [list, cols, sort]);

  return (
    <div className="h-full overflow-auto p-4">
      <table className="w-full border-collapse text-sm" data-testid="character-table">
        <thead>
          <tr className="border-b border-stone-300 text-left text-xs text-stone-500 dark:border-stone-700">
            {cols.map((c) => (
              <th key={c.key} className="px-2 py-1.5 font-medium whitespace-nowrap">
                <button
                  className="hover:text-stone-900 dark:hover:text-stone-100"
                  onClick={() =>
                    setSort((s) => ({
                      key: c.key,
                      dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : 1,
                    }))
                  }
                  title={tr('点击排序')}
                >
                  {c.label}
                  {sort.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              onClick={() => onSelect(r.id)}
              className={cx(
                'cursor-pointer border-b border-stone-100 hover:bg-stone-100 dark:border-stone-800 dark:hover:bg-stone-800',
                r.id === selectedId && 'bg-stone-100 dark:bg-stone-800',
              )}
            >
              {cols.map((c) => (
                <td key={c.key} className="max-w-56 truncate px-2 py-1.5">
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
