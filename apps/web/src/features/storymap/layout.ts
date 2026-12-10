import type { ChapterDTO, StoryNodeDTO } from '@sw/shared';

export type LaneMode = 'none' | 'plotline' | 'character';
export type MapViewKind = 'narrative' | 'story_time';

export const COL_W = 280;
export const NODE_W = 220;
export const ROW_H = 118;
export const HEADER_H = 84;
export const LANE_GAP = 36;
export const LANE_LABEL_X = -170;

export interface Lane {
  key: string;
  label: string;
  top: number;
  height: number;
}

export interface LayoutResult {
  pos: Map<string, { x: number; y: number }>;
  lanes: Lane[];
  /** 叙述顺序视图的章节列 */
  columns: { chapterId: string | null; label: string; x: number }[];
  height: number;
}

export function laneKey(n: StoryNodeDTO, mode: LaneMode): string {
  if (mode === 'plotline') return n.plotline.trim() || '';
  if (mode === 'character') return n.character_ids[0] ?? '';
  return '';
}

/**
 * 自动排版：
 * - 叙述顺序：每章一列（没定章节的放最后一列），同一泳道、同一列里的节点往下叠；
 * - 故事内时间：按 story_time_sort 排成一行（没有的按章节顺序估计），每个节点一列。
 * 泳道：不分 / 按剧情线 / 按人物（第一个涉及的人物）。
 */
export function autoLayout(
  nodes: StoryNodeDTO[],
  chapters: ChapterDTO[],
  view: MapViewKind,
  lanes: LaneMode,
  laneLabel: (key: string) => string,
): LayoutResult {
  const chIdx = new Map(chapters.map((c, i) => [c.id, i]));
  const colOf = (n: StoryNodeDTO) => chIdx.get(n.chapter_id ?? '') ?? chapters.length;

  // 泳道顺序：按第一次出现的章节
  const laneFirst = new Map<string, number>();
  for (const n of nodes) {
    const k = laneKey(n, lanes);
    laneFirst.set(k, Math.min(laneFirst.get(k) ?? Infinity, colOf(n)));
  }
  const laneKeys = [...laneFirst.keys()].sort(
    (a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0) || laneFirst.get(a)! - laneFirst.get(b)!,
  );

  const pos = new Map<string, { x: number; y: number }>();
  const result: Lane[] = [];
  let top = HEADER_H;

  if (view === 'narrative') {
    for (const k of laneKeys) {
      const inLane = nodes.filter((n) => laneKey(n, lanes) === k);
      const stack = new Map<number, number>();
      let rows = 1;
      for (const n of inLane) {
        const col = colOf(n);
        const i = stack.get(col) ?? 0;
        stack.set(col, i + 1);
        rows = Math.max(rows, i + 1);
        pos.set(n.id, { x: col * COL_W, y: top + i * ROW_H });
      }
      result.push({ key: k, label: laneLabel(k), top, height: rows * ROW_H });
      top += rows * ROW_H + LANE_GAP;
    }
  } else {
    const order = (n: StoryNodeDTO) => n.story_time_sort ?? colOf(n) * 10;
    const sorted = [...nodes].sort((a, b) => order(a) - order(b) || colOf(a) - colOf(b));
    const rank = new Map(sorted.map((n, i) => [n.id, i]));
    for (const k of laneKeys) {
      for (const n of nodes)
        if (laneKey(n, lanes) === k) pos.set(n.id, { x: rank.get(n.id)! * (NODE_W + 40), y: top });
      result.push({ key: k, label: laneLabel(k), top, height: ROW_H });
      top += ROW_H + LANE_GAP;
    }
  }

  const columns =
    view === 'narrative'
      ? [
          ...chapters.map((c, i) => ({
            chapterId: c.id as string | null,
            label: `第${i + 1}章 ${c.title}`,
            x: i * COL_W,
          })),
          ...(nodes.some((n) => colOf(n) === chapters.length)
            ? [{ chapterId: null, label: '未定章节', x: chapters.length * COL_W }]
            : []),
        ]
      : [];
  return {
    pos,
    lanes: lanes === 'none' ? [] : result,
    columns,
    height: Math.max(top, HEADER_H + ROW_H),
  };
}

/** 叙述顺序视图里，横坐标落在哪一章 */
export function chapterAtX(x: number, chapters: ChapterDTO[]): string | null {
  const i = Math.floor((x + COL_W * 0.2) / COL_W);
  return chapters[i]?.id ?? null;
}
