import type { ChapterDTO, StoryEdgeDTO, StoryNodeDTO } from '@sw/shared';

import { tr } from '../../i18n';
export type LaneMode = 'none' | 'plotline' | 'character';
export type MapViewKind = 'narrative' | 'story_time';

export const NODE_W = 220;
export const HEADER_H = 84;
export const LANE_GAP = 36;
export const LANE_LABEL_X = -170;
/** 还没量到实际高度时，先按这个高度排 */
export const NODE_H = 130;
/** 左右连接点离卡片顶部的距离：固定值，同一行的连线才是水平的 */
export const PORT_Y = 34;
/** 线停在卡片左边圆点的外面，箭头才不会被圆点挡住 */
export const ARROW_GAP = 6;

export const EDGE_KIND_LABEL: Record<StoryEdgeDTO['kind'], string> = {
  sequence: tr('先后'),
  cause: tr('因果'),
  foreshadow: tr('伏笔 → 回收'),
  conflict: tr('冲突'),
};

/** 线上显示的说明最多这么多字，完整内容点线在详情里看 */
const LABEL_MAX = 16;
const clip = (t: string) => (t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1)}…` : t);

/** 连线上显示的文字（排版和显示共用，保证间距按实际文字留） */
export function edgeLabel(e: StoryEdgeDTO): string | undefined {
  if (e.status === 'remove') return tr('建议删除');
  if (e.label) return clip(e.label);
  return e.kind === 'sequence' && e.status !== 'proposed' ? undefined : EDGE_KIND_LABEL[e.kind];
}

/** 估算标签宽度（11px 字号：中文约 11.5px，英文数字约 6.5px，加上底色内边距） */
export function labelWidth(text: string | undefined): number {
  if (!text) return 0;
  let w = 0;
  for (const ch of text) w += ch.charCodeAt(0) < 256 ? 6.5 : 11.5;
  return w + 14;
}

/** 两张卡片之间最小的空隙 */
const MIN_GAP = 50;
/** 标签两侧还要留出箭头和连接点的位置 */
const LABEL_PAD = 48;
/** 连线走的横向通道：每条占这么高（上面放文字，下面是线） */
const CHANNEL_H = 24;
/** 文字框的高度 */
export const LABEL_H = 18;
const GUTTER_TOP = 10;
const GUTTER_BOTTOM = 20;

export interface Lane {
  key: string;
  label: string;
  top: number;
  height: number;
}

export interface EdgeRoute {
  /** 折线的拐点 */
  points: [number, number][];
  /** 文字框左上角 */
  label: { x: number; y: number } | null;
}

export interface LayoutResult {
  pos: Map<string, { x: number; y: number }>;
  /** 每条连线怎么走（卡片都在自动排版的位置上时；拖动过的见 routesFor） */
  routes: Map<string, EdgeRoute>;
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
 * - 叙述顺序：每章占一段横向区域。章内事件从左往右排成一行，
 *   伏笔放在下面一行、对齐和它相连的事件；
 * - 故事内时间：按 story_time_sort 排（没有的按章节顺序估计），每个节点一列。
 * 泳道：不分 / 按剧情线 / 按人物（第一个涉及的人物）。
 *
 * 两种视图都落在同一个网格上（第几行、第几列）。行高按卡片的实际高度算，
 * 行与行之间留出连线走的通道，所以卡片不会叠在一起，线和文字也不会被卡片盖住。
 */
export function autoLayout(
  nodes: StoryNodeDTO[],
  chapters: ChapterDTO[],
  view: MapViewKind,
  lanes: LaneMode,
  laneLabel: (key: string) => string,
  edges: StoryEdgeDTO[] = [],
  heights: Map<string, number> = new Map(),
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

  // ---------- 1. 每张卡片在第几行、第几列 ----------
  const cell = new Map<string, { band: number; col: number }>();
  const bandLane: number[] = []; // 行 → 泳道
  const chapterCount = chapters.length + (nodes.some((n) => colOf(n) === chapters.length) ? 1 : 0);
  const chapterStart: number[] = []; // 叙述顺序：每章从第几列开始
  const chapterSlots = new Array<number>(chapterCount).fill(1);
  let colCount = 0;
  if (view === 'narrative') {
    const place = new Map<string, { row: 0 | 1; slot: number }>();
    for (const k of laneKeys)
      for (let c = 0; c < chapterCount; c++) {
        const here = nodes.filter((n) => laneKey(n, lanes) === k && colOf(n) === c);
        const events = here.filter((n) => n.kind !== 'foreshadow');
        events.forEach((n, i) => place.set(n.id, { row: 0, slot: i }));
        const eventSlot = new Map(events.map((n, i) => [n.id, i]));
        // 伏笔对齐引出它的事件；没有的话对齐它指向的事件
        const want = (id: string) =>
          edges
            .filter((e) => e.to_node_id === id)
            .map((e) => eventSlot.get(e.from_node_id))
            .concat(
              edges.filter((e) => e.from_node_id === id).map((e) => eventSlot.get(e.to_node_id)),
            )
            .find((x) => x !== undefined) ?? 0;
        let next = 0;
        for (const { n, at } of here
          .filter((n) => n.kind === 'foreshadow')
          .map((n) => ({ n, at: want(n.id) }))
          .sort((a, b) => a.at - b.at)) {
          const slot = Math.max(next, at);
          place.set(n.id, { row: 1, slot });
          next = slot + 1;
        }
        chapterSlots[c] = Math.max(chapterSlots[c]!, events.length, next);
      }
    for (let c = 0; c < chapterCount; c++) {
      chapterStart[c] = colCount;
      colCount += chapterSlots[c]!;
    }
    laneKeys.forEach((k, li) => {
      const inLane = nodes.filter((n) => laneKey(n, lanes) === k);
      const rows = [0, 1].filter((r) => inLane.some((n) => place.get(n.id)!.row === r));
      for (const r of rows) {
        for (const n of inLane) {
          const p = place.get(n.id)!;
          if (p.row === r)
            cell.set(n.id, { band: bandLane.length, col: chapterStart[colOf(n)]! + p.slot });
        }
        bandLane.push(li);
      }
    });
  } else {
    const order = (n: StoryNodeDTO) => n.story_time_sort ?? colOf(n) * 10;
    const sorted = [...nodes].sort((a, b) => order(a) - order(b) || colOf(a) - colOf(b));
    sorted.forEach((n, i) => cell.set(n.id, { band: laneKeys.indexOf(laneKey(n, lanes)), col: i }));
    laneKeys.forEach((_, li) => bandLane.push(li));
    colCount = sorted.length;
  }

  // ---------- 2. 列的横坐标：同一行里直接相连的两张卡片，空隙要放得下线上的文字 ----------
  const taken = new Set([...cell.values()].map((c) => `${c.band}:${c.col}`));
  const usable = edges.filter(
    (e) => cell.has(e.from_node_id) && cell.has(e.to_node_id) && e.from_node_id !== e.to_node_id,
  );
  const straight = new Set<string>();
  const pairs = new Set<string>();
  const gaps = new Array<number>(Math.max(colCount, 1)).fill(MIN_GAP);
  for (const c of chapterStart) gaps[c] = MIN_GAP + 40;
  for (const e of usable) {
    const a = cell.get(e.from_node_id)!,
      b = cell.get(e.to_node_id)!;
    const pair = `${e.from_node_id}>${e.to_node_id}`;
    if (a.band !== b.band || b.col <= a.col || pairs.has(pair)) continue;
    let clear = true;
    for (let c = a.col + 1; c < b.col; c++) if (taken.has(`${a.band}:${c}`)) clear = false;
    if (!clear) continue;
    pairs.add(pair);
    straight.add(e.id);
    if (b.col === a.col + 1)
      gaps[b.col] = Math.max(gaps[b.col]!, labelWidth(edgeLabel(e)) + LABEL_PAD);
  }
  const colX: number[] = [];
  for (let c = 0; c < colCount; c++) colX[c] = c ? colX[c - 1]! + NODE_W + gaps[c]! : 0;

  // ---------- 3. 其余连线：从卡片上 / 下边出来，走行与行之间的通道 ----------
  type Side = 'top' | 'bottom';
  const plans = usable
    .filter((e) => !straight.has(e.id))
    .map((e) => {
      const a = cell.get(e.from_node_id)!,
        b = cell.get(e.to_node_id)!;
      const d = b.band - a.band;
      return {
        e,
        a,
        b,
        /** 通道编号 = 它下面那一行的编号 */
        gutter: d > 0 ? a.band + 1 : a.band,
        out: (d > 0 ? 'bottom' : 'top') as Side,
        /** 隔着别的行：从目标卡片左边的空隙绕过去，接到左侧 */
        into: (Math.abs(d) > 1 ? null : d > 0 || d === 0 ? 'top' : 'bottom') as Side | null,
        sx: 0,
        tx: 0,
        w: labelWidth(edgeLabel(e)),
        labelX: 0,
        channel: 0,
      };
    });
  // 同一条边上有几条线时均匀分开，按对面的位置排，少交叉
  const ports = new Map<string, { toward: number; set: (x: number) => void; col: number }[]>();
  const addPort = (
    id: string,
    side: Side,
    col: number,
    toward: number,
    set: (x: number) => void,
  ) => {
    const k = `${id}:${side}`;
    ports.set(k, [...(ports.get(k) ?? []), { toward, set, col }]);
  };
  const sideUse = new Map<string, number>();
  for (const p of plans) {
    addPort(p.e.from_node_id, p.out, p.a.col, p.b.col, (x) => (p.sx = x));
    if (p.into) addPort(p.e.to_node_id, p.into, p.b.col, p.a.col, (x) => (p.tx = x));
    else {
      const n = sideUse.get(p.e.to_node_id) ?? 0;
      sideUse.set(p.e.to_node_id, n + 1);
      p.tx = colX[p.b.col]! - 16 - (n % 3) * 7;
    }
  }
  for (const list of ports.values())
    list
      .sort((x, y) => x.toward - y.toward)
      .forEach((q, i) => q.set(colX[q.col]! + (NODE_W * (i + 1)) / (list.length + 1)));

  // 每个通道里有哪些竖线：放文字时躲开
  const bandCount = bandLane.length;
  const verticals: number[][] = Array.from({ length: bandCount + 1 }, () => []);
  for (const p of plans) {
    verticals[p.gutter]!.push(p.sx, p.tx);
    const [lo, hi] = [Math.min(p.gutter, p.b.band), Math.max(p.gutter, p.b.band)];
    if (!p.into) for (let g = lo; g <= hi; g++) verticals[g]!.push(p.tx);
  }
  const channels: { lo: number; hi: number }[][][] = Array.from(
    { length: bandCount + 1 },
    () => [],
  );
  for (const p of [...plans].sort((x, y) => Math.abs(y.tx - y.sx) - Math.abs(x.tx - x.sx))) {
    const a = Math.min(p.sx, p.tx),
      b = Math.max(p.sx, p.tx);
    const free = (x: number) => !verticals[p.gutter]!.some((v) => v > x - 4 && v < x + p.w + 4);
    const mid = (a + b - p.w) / 2;
    const options: number[] = [];
    if (b - a >= p.w + 12) for (let d = 0; mid - d >= a + 6; d += 6) options.push(mid - d, mid + d);
    options.push(b + 6, a - 6 - p.w);
    p.labelX = options.find(free) ?? options[0]!;
    const lo = p.w ? Math.min(a, p.labelX) : a,
      hi = p.w ? Math.max(b, p.labelX + p.w) : b;
    const rows = channels[p.gutter]!;
    let k = rows.findIndex((r) => r.every((q) => hi + 12 < q.lo || lo - 12 > q.hi));
    if (k < 0) k = rows.push([]) - 1;
    rows[k]!.push({ lo, hi });
    p.channel = k;
  }

  // ---------- 4. 行的纵坐标 ----------
  const bandH = new Array<number>(bandCount).fill(0);
  for (const n of nodes) {
    const b = cell.get(n.id)!.band;
    bandH[b] = Math.max(bandH[b]!, heights.get(n.id) ?? NODE_H);
  }
  const bandY: number[] = [];
  const gutterY: number[] = [];
  const result: Lane[] = [];
  let top = HEADER_H;
  for (let b = 0; b < bandCount; b++) {
    const first = b === 0 || bandLane[b] !== bandLane[b - 1];
    if (first && b > 0) top += LANE_GAP;
    const laneTop = top;
    gutterY[b] = top;
    const n = channels[b]!.length;
    top += n ? GUTTER_TOP + n * CHANNEL_H + GUTTER_BOTTOM : first ? 0 : 28;
    bandY[b] = top;
    top += bandH[b]!;
    const k = laneKeys[bandLane[b]!]!;
    if (first) result.push({ key: k, label: laneLabel(k), top: laneTop, height: top - laneTop });
    else result.at(-1)!.height = top - result.at(-1)!.top;
  }

  const pos = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const c = cell.get(n.id)!;
    pos.set(n.id, { x: colX[c.col]!, y: bandY[c.band]! });
  }
  const routes = new Map<string, EdgeRoute>();
  for (const e of usable) {
    if (!straight.has(e.id)) continue;
    const a = pos.get(e.from_node_id)!,
      b = pos.get(e.to_node_id)!;
    const y = a.y + PORT_Y;
    const w = labelWidth(edgeLabel(e));
    // 往左偏一点，给箭头让位置
    const x = (a.x + NODE_W + b.x - w) / 2 - 4;
    routes.set(e.id, {
      points: [
        [a.x + NODE_W, y],
        [b.x - ARROW_GAP, y],
      ],
      label: w ? { x, y: y - LABEL_H - 5 } : null,
    });
  }
  for (const p of plans) {
    const h = (id: string) => heights.get(id) ?? NODE_H;
    const a = pos.get(p.e.from_node_id)!,
      b = pos.get(p.e.to_node_id)!;
    const y = gutterY[p.gutter]! + GUTTER_TOP + (p.channel + 1) * CHANNEL_H;
    const points: [number, number][] = [
      [p.sx, p.out === 'top' ? a.y : a.y + h(p.e.from_node_id)],
      [p.sx, y],
      [p.tx, y],
    ];
    if (p.into) points.push([p.tx, p.into === 'top' ? b.y : b.y + h(p.e.to_node_id)]);
    else points.push([p.tx, b.y + PORT_Y], [b.x - ARROW_GAP, b.y + PORT_Y]);
    routes.set(p.e.id, {
      points,
      label: p.w ? { x: p.labelX, y: y - LABEL_H - 3 } : null,
    });
  }
  const chapterX = chapterStart.map((c) => colX[c]!);
  const chapterW = chapterStart.map((c, i) => colX[c + chapterSlots[i]! - 1]! + NODE_W - colX[c]!);

  const columns =
    view === 'narrative'
      ? [
          ...chapters.map((c, i) => ({
            chapterId: c.id as string | null,
            label: tr('第{0}章 {1}', i + 1, c.title),
            x: chapterX[i]!,
            width: chapterW[i]!,
          })),
          ...(chapterCount > chapters.length
            ? [
                {
                  chapterId: null,
                  label: tr('未定章节'),
                  x: chapterX[chapters.length]!,
                  width: chapterW[chapters.length]!,
                },
              ]
            : []),
        ]
      : [];
  return {
    pos,
    routes,
    lanes: lanes === 'none' ? [] : result,
    columns,
    height: Math.max(top, HEADER_H + NODE_H),
  };
}

type Box = { x1: number; y1: number; x2: number; y2: number };
const overlap = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
const segments = (points: [number, number][]): Box[] =>
  points.slice(1).map((q, i) => ({
    x1: Math.min(points[i]![0], q[0]),
    y1: Math.min(points[i]![1], q[1]),
    x2: Math.max(points[i]![0], q[0]),
    y2: Math.max(points[i]![1], q[1]),
  }));

/**
 * 卡片被拖动过时的走线：没动过的线照旧，连着动过的卡片的线就近重连，
 * 文字沿着线找一个不压卡片、不压别的文字和线的位置。
 */
export function routesFor(
  edges: StoryEdgeDTO[],
  layout: LayoutResult,
  current: Map<string, { x: number; y: number }>,
  heights: Map<string, number>,
): Map<string, EdgeRoute> {
  const moved = new Set(
    [...current]
      .filter(([id, p]) => {
        const q = layout.pos.get(id);
        return !q || Math.abs(q.x - p.x) > 1 || Math.abs(q.y - p.y) > 1;
      })
      .map(([id]) => id),
  );
  if (!moved.size) return layout.routes;
  const h = (id: string) => heights.get(id) ?? NODE_H;
  const cards = [...current].map(([id, p]) => ({
    x1: p.x,
    y1: p.y,
    x2: p.x + NODE_W,
    y2: p.y + h(id),
  }));
  const out = new Map<string, EdgeRoute>();
  const labels: Box[] = [];
  const lines: { id: string; box: Box }[] = [];
  const keep = (id: string, r: EdgeRoute) => {
    out.set(id, r);
    for (const box of segments(r.points)) lines.push({ id, box });
  };
  const loose: { e: StoryEdgeDTO; points: [number, number][] }[] = [];
  for (const e of edges) {
    const a = current.get(e.from_node_id),
      b = current.get(e.to_node_id);
    if (!a || !b) continue;
    const r = layout.routes.get(e.id);
    if (r && !moved.has(e.from_node_id) && !moved.has(e.to_node_id)) {
      keep(e.id, r);
      const w = labelWidth(edgeLabel(e));
      if (r.label)
        labels.push({ x1: r.label.x, y1: r.label.y, x2: r.label.x + w, y2: r.label.y + LABEL_H });
      continue;
    }
    const ah = h(e.from_node_id),
      bh = h(e.to_node_id);
    const ax = a.x + NODE_W / 2,
      bx = b.x + NODE_W / 2;
    let points: [number, number][];
    if (b.x >= a.x + NODE_W + 24) {
      const mx = (a.x + NODE_W + b.x) / 2;
      const [y1, y2] = [a.y + PORT_Y, b.y + PORT_Y];
      points = [
        [a.x + NODE_W, y1],
        [mx, y1],
        [mx, y2],
        [b.x - ARROW_GAP, y2],
      ];
    } else {
      const down = b.y >= a.y + ah;
      const up = b.y + bh <= a.y;
      const y1 = down ? a.y + ah : a.y;
      const y2 = up ? b.y + bh : b.y;
      const my = down || up ? (y1 + y2) / 2 : Math.min(a.y, b.y) - 24;
      points = [
        [ax, y1],
        [ax, my],
        [bx, my],
        [bx, y2],
      ];
    }
    for (const box of segments(points)) lines.push({ id: e.id, box });
    loose.push({ e, points });
  }
  for (const { e, points } of loose) {
    const w = labelWidth(edgeLabel(e));
    if (!w) {
      out.set(e.id, { points, label: null });
      continue;
    }
    let best = { x: 0, y: 0 };
    let bestCost = Infinity;
    for (const s of segments(points))
      for (const t of [0.5, 0.3, 0.7, 0.1, 0.9]) {
        const x = s.x1 + (s.x2 - s.x1) * t,
          y = s.y1 + (s.y2 - s.y1) * t;
        const tries =
          s.x2 - s.x1 > s.y2 - s.y1
            ? [
                { x: x - w / 2, y: y - LABEL_H - 4 },
                { x: x - w / 2, y: y + 4 },
              ]
            : [
                { x: x + 6, y: y - LABEL_H / 2 },
                { x: x - 6 - w, y: y - LABEL_H / 2 },
              ];
        for (const c of tries) {
          const box = { x1: c.x, y1: c.y, x2: c.x + w, y2: c.y + LABEL_H };
          const cost =
            cards.filter((q) => overlap(box, q)).length * 4 +
            labels.filter((q) => overlap(box, q)).length * 4 +
            lines.filter((q) => overlap(box, q.box)).length;
          if (cost < bestCost) [best, bestCost] = [c, cost];
        }
      }
    labels.push({ x1: best.x, y1: best.y, x2: best.x + w, y2: best.y + LABEL_H });
    out.set(e.id, { points, label: best });
  }
  return out;
}

/** 叙述顺序视图里，横坐标落在哪一章 */
export function chapterAtX(x: number, columns: LayoutResult['columns']): string | null {
  const hit = [...columns].reverse().find((c) => x >= c.x - 40);
  return hit?.chapterId ?? null;
}
