import type { ChapterDTO, StoryEdgeDTO, StoryNodeDTO } from '@sw/shared';

export type LaneMode = 'none' | 'plotline' | 'character';
export type MapViewKind = 'narrative' | 'story_time';

export const NODE_W = 220;
/** 一个卡片位的宽度（卡片 + 间距） */
export const SLOT_W = 270;
/** 兼容旧名：空章节占一个卡片位 */
export const COL_W = SLOT_W;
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
  columns: { chapterId: string | null; label: string; x: number; width: number }[];
  height: number;
}

export function laneKey(n: StoryNodeDTO, mode: LaneMode): string {
  if (mode === 'plotline') return n.plotline.trim() || '';
  if (mode === 'character') return n.character_ids[0] ?? '';
  return '';
}

/**
 * 自动排版：
 * - 叙述顺序：每章占一段横向区域。章内事件按发生顺序从左往右排成一行，
 *   伏笔放在下面一行、对齐引出它的事件；章节区域的宽度按需要的卡片位撑开；
 * - 故事内时间：按 story_time_sort 排成一行（没有的按章节顺序估计），每个节点一列。
 * 泳道：不分 / 按剧情线 / 按人物（第一个涉及的人物）。
 */
export function autoLayout(
  nodes: StoryNodeDTO[],
  chapters: ChapterDTO[],
  view: MapViewKind,
  lanes: LaneMode,
  laneLabel: (key: string) => string,
  edges: StoryEdgeDTO[] = [],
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

  const chapterCount = chapters.length + (nodes.some((n) => colOf(n) === chapters.length) ? 1 : 0);
  // 叙述顺序：先算每个（泳道, 章）里事件和伏笔占几个卡片位，再算每章的起点
  const narrative = new Map<string, { row: 0 | 1; slot: number }>();
  const chapterSlots = new Array<number>(chapterCount).fill(1);
  if (view === 'narrative') {
    const sourceOf = new Map<string, string>();
    for (const e of edges)
      if (!sourceOf.has(e.to_node_id)) sourceOf.set(e.to_node_id, e.from_node_id);
    for (const k of laneKeys)
      for (let c = 0; c < chapterCount; c++) {
        const here = nodes.filter((n) => laneKey(n, lanes) === k && colOf(n) === c);
        const events = here.filter((n) => n.kind !== 'foreshadow');
        events.forEach((n, i) => narrative.set(n.id, { row: 0, slot: i }));
        let next = 0;
        for (const n of here.filter((n) => n.kind === 'foreshadow')) {
          const src = narrative.get(sourceOf.get(n.id) ?? '');
          const slot = Math.max(next, src?.row === 0 ? src.slot : next);
          narrative.set(n.id, { row: 1, slot });
          next = slot + 1;
        }
        chapterSlots[c] = Math.max(chapterSlots[c]!, events.length, next);
      }
  }
  const chapterX: number[] = [];
  chapterSlots.reduce((x, w, i) => ((chapterX[i] = x), x + w * SLOT_W + 40), 0);

  if (view === 'narrative') {
    for (const k of laneKeys) {
      const inLane = nodes.filter((n) => laneKey(n, lanes) === k);
      const twoRows = inLane.some((n) => narrative.get(n.id)?.row === 1);
      for (const n of inLane) {
        const p = narrative.get(n.id)!;
        pos.set(n.id, { x: chapterX[colOf(n)]! + p.slot * SLOT_W, y: top + p.row * ROW_H });
      }
      const rows = twoRows ? 2 : 1;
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
            x: chapterX[i]!,
            width: chapterSlots[i]! * SLOT_W - (SLOT_W - NODE_W),
          })),
          ...(chapterCount > chapters.length
            ? [
                {
                  chapterId: null,
                  label: '未定章节',
                  x: chapterX[chapters.length]!,
                  width: chapterSlots[chapters.length]! * SLOT_W - (SLOT_W - NODE_W),
                },
              ]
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
export function chapterAtX(x: number, columns: LayoutResult['columns']): string | null {
  const hit = [...columns].reverse().find((c) => x >= c.x - 40);
  return hit?.chapterId ?? null;
}
