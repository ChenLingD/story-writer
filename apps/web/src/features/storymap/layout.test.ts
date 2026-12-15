import { describe, expect, it } from 'vitest';
import type { ChapterDTO, StoryEdgeDTO, StoryNodeDTO } from '@sw/shared';
import {
  LABEL_H,
  NODE_W,
  autoLayout,
  edgeLabel,
  labelWidth,
  routesFor,
  type LaneMode,
  type MapViewKind,
} from './layout.ts';

const chapters = ['c1', 'c2', 'c3'].map((id) => ({ id, title: id }) as ChapterDTO);
const node = (
  id: string,
  kind: 'event' | 'foreshadow',
  chapter_id: string,
  plotline: string,
  sort: number,
) =>
  ({
    id,
    kind,
    chapter_id,
    plotline,
    story_time_sort: sort,
    character_ids: [sort % 2 ? 'x' : 'y'],
  }) as StoryNodeDTO;
const edge = (from: string, to: string, label = '前一件事引出了后一件事') =>
  ({
    id: `${from}>${to}:${label}`,
    from_node_id: from,
    to_node_id: to,
    kind: 'cause',
    status: 'proposed',
    label,
  }) as StoryEdgeDTO;

const nodes = [
  node('a', 'event', 'c1', '主线', 10),
  node('f', 'foreshadow', 'c1', '主线', 5),
  node('b', 'event', 'c1', '主线', 30),
  node('c', 'event', 'c1', '主线', 35),
  node('g', 'foreshadow', 'c1', '主线', 40),
  node('d', 'event', 'c1', '主线', 50),
  node('e', 'event', 'c2', '暗线', 60),
  node('h', 'event', 'c2', '感情线', 61),
  node('i', 'event', 'c3', '主线', 70),
];
const edges = [
  edge('f', 'a'),
  edge('a', 'b'),
  edge('a', 'c'),
  edge('b', 'c'),
  edge('c', 'd'),
  edge('g', 'd'),
  edge('a', 'd'),
  edge('a', 'b', '同一对卡片的第二条'),
  edge('d', 'a', '倒着指回去'),
  edge('d', 'e'),
  edge('a', 'h'),
  edge('h', 'b'),
  edge('f', 'i'),
  edge('e', 'i'),
];
const heights = new Map(nodes.map((n, i) => [n.id, 100 + i * 9]));

type Box = { x1: number; y1: number; x2: number; y2: number };
const hit = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

describe('故事图自动整理', () => {
  const cases: [MapViewKind, LaneMode][] = [
    ['narrative', 'none'],
    ['narrative', 'plotline'],
    ['narrative', 'character'],
    ['story_time', 'none'],
    ['story_time', 'plotline'],
  ];
  it.each(cases)('%s / %s：卡片、连线、文字互不遮挡', (view, lanes) => {
    const r = autoLayout(nodes, chapters, view, lanes, (k) => k, edges, heights);
    const cards = nodes.map((n) => {
      const p = r.pos.get(n.id)!;
      return { id: n.id, x1: p.x, y1: p.y, x2: p.x + NODE_W, y2: p.y + heights.get(n.id)! };
    });
    const labels = edges.map((e) => {
      const l = r.routes.get(e.id)!.label!;
      return { id: e.id, x1: l.x, y1: l.y, x2: l.x + labelWidth(edgeLabel(e)), y2: l.y + LABEL_H };
    });
    const lines = edges.flatMap((e) => {
      const p = r.routes.get(e.id)!.points;
      return p.slice(1).map((q, i) => ({
        id: e.id,
        x1: Math.min(p[i]![0], q[0]),
        y1: Math.min(p[i]![1], q[1]),
        x2: Math.max(p[i]![0], q[0]),
        y2: Math.max(p[i]![1], q[1]),
      }));
    });
    const clashes: string[] = [];
    cards.forEach((a, i) =>
      cards.slice(i + 1).forEach((b) => hit(a, b) && clashes.push(`卡片 ${a.id} / ${b.id}`)),
    );
    labels.forEach((a, i) => {
      labels.slice(i + 1).forEach((b) => hit(a, b) && clashes.push(`文字 ${a.id} / ${b.id}`));
      cards.forEach((b) => hit(a, b) && clashes.push(`文字 ${a.id} / 卡片 ${b.id}`));
      lines.forEach((b) => hit(a, b) && clashes.push(`文字 ${a.id} / 线 ${b.id}`));
    });
    lines.forEach((a) =>
      cards.forEach((b) => hit(a, b) && clashes.push(`线 ${a.id} / 卡片 ${b.id}`)),
    );
    expect(clashes).toEqual([]);
  });

  it('拖动一张卡片后：没动过的线不变，重连的文字不压卡片和别的文字', () => {
    const some = edges.slice(0, 6);
    const r = autoLayout(nodes, chapters, 'narrative', 'plotline', (k) => k, some, heights);
    const now = new Map(r.pos);
    const b = now.get('b')!;
    now.set('b', { x: b.x + 30, y: b.y + 420 });
    const routes = routesFor(some, r, now, heights);
    expect(routes.get(some[4]!.id)).toBe(r.routes.get(some[4]!.id));
    const boxes = [
      ...[...now].map(([id, p]) => ({
        x1: p.x,
        y1: p.y,
        x2: p.x + NODE_W,
        y2: p.y + heights.get(id)!,
      })),
      ...some.map((e) => {
        const l = routes.get(e.id)!.label!;
        return { x1: l.x, y1: l.y, x2: l.x + labelWidth(edgeLabel(e)), y2: l.y + LABEL_H };
      }),
    ];
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => expect(hit(p, q)).toBe(false)));
  });
});
