import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChapterDTO,
  CharacterDetailDTO,
  CharactersOverviewDTO,
  CharacterSummaryDTO,
  RelationType,
  TagDimensionDTO,
} from '@sw/shared';
import { get } from '../../api.ts';
import { useChapters } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
export const NONE: never[] = [];

export const REL_TYPES: { value: RelationType; label: string; color: string }[] = [
  { value: 'family', label: tr('亲属'), color: '#16a34a' },
  { value: 'lover', label: tr('恋人'), color: '#db2777' },
  { value: 'mentor', label: tr('师徒'), color: '#9333ea' },
  { value: 'friend', label: tr('朋友'), color: '#2563eb' },
  { value: 'ally', label: tr('同盟'), color: '#0891b2' },
  { value: 'enemy', label: tr('敌对'), color: '#dc2626' },
  { value: 'superior', label: tr('上下级'), color: '#ca8a04' },
  { value: 'custom', label: tr('其他'), color: '#78716c' },
];
export const REL = Object.fromEntries(REL_TYPES.map((t) => [t.value, t])) as Record<
  RelationType,
  (typeof REL_TYPES)[number]
>;

export const ovKey = (pid: string) => ['characters', pid] as const;
export const detailKey = (pid: string, id: string) => ['characters', pid, 'detail', id] as const;

export function useOverview(projectId: string) {
  return useQuery({
    queryKey: ovKey(projectId),
    queryFn: () => get<CharactersOverviewDTO>(`/projects/${projectId}/characters`),
  });
}
export function useDetail(projectId: string, id: string | null) {
  return useQuery({
    queryKey: detailKey(projectId, id ?? ''),
    queryFn: () => get<CharacterDetailDTO>(`/projects/${projectId}/characters/${id}/detail`),
    enabled: !!id,
  });
}

/** 改动后刷新人物页（总览 + 详情）以及会受影响的设定集 */
export function useCharMutation<T>(projectId: string, fn: (arg: T) => Promise<unknown>) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['characters', projectId] }),
        qc.invalidateQueries({ queryKey: ['bible', projectId] }),
      ]),
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}

/** 章节编号与名称 */
export function useChapterInfo(projectId: string) {
  const { data: chapters = NONE } = useChapters(projectId);
  return useMemo(() => {
    const no = new Map(chapters.map((c, i) => [c.id, i + 1]));
    const byId = new Map(chapters.map((c) => [c.id, c]));
    const label = (id: string | null | undefined) => {
      if (!id) return tr('开始前');
      const n = no.get(id);
      return n ? tr('第{0}章', n) : tr('其他线');
    };
    const title = (id: string | null | undefined) => {
      const c = id ? byId.get(id) : undefined;
      return c ? tr('{0}《{1}》', label(id), c.title) : label(id);
    };
    return { chapters: chapters as ChapterDTO[], no, label, title };
  }, [chapters]);
}

/** 某人在某维度上的取值（只算已生效的；proposed 显示为建议） */
export function tagOf(c: CharacterSummaryDTO, d: TagDimensionDTO) {
  const ts = c.tags.filter((t) => t.dimension_id === d.id);
  return ts.find((t) => t.status === 'active') ?? ts[0] ?? null;
}
export function colorOf(d: TagDimensionDTO | undefined, value: string | undefined) {
  return d?.values.find((v) => v.value === value)?.color ?? '#a8a29e';
}

export function matchesSearch(c: CharacterSummaryDTO, q: string) {
  if (!q.trim()) return true;
  const s = q.trim().toLowerCase();
  return [c.name, c.brief, ...c.aliases.map((a) => a.alias), ...c.tags.map((t) => t.value)].some(
    (x) => x.toLowerCase().includes(s),
  );
}
