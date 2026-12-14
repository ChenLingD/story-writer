import { useCallback, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CharactersOverviewDTO, CharacterSummaryDTO } from '@sw/shared';
import { Select, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { Avatar } from './CategoryView.tsx';
import { REL, REL_TYPES, colorOf, tagOf, useChapterInfo } from './shared.ts';

import { tr } from '../../i18n';
type CharData = { c: CharacterSummaryDTO; color: string; dim: boolean; selected: boolean };
type CharNode = Node<CharData, 'char'>;

function CharNodeView({ data }: NodeProps<CharNode>) {
  return (
    <div
      className={cx(
        'flex w-24 flex-col items-center gap-1 text-center transition-opacity',
        data.dim && 'opacity-30',
      )}
    >
      <span
        className={cx(
          'rounded-full p-0.5',
          data.selected && 'ring-2 ring-stone-900 dark:ring-stone-100',
        )}
        style={{ background: data.color }}
      >
        <Avatar c={data.c} size={44} />
      </span>
      <span className="rounded bg-white/80 px-1 text-xs font-medium dark:bg-stone-900/80">
        {data.c.name}
      </span>
      {SIDES.map(([id, p]) => (
        <span key={id}>
          <Handle
            id={`s-${id}`}
            type="source"
            position={p}
            className="!opacity-0"
            style={HANDLE_AT[id]}
          />
          <Handle
            id={`t-${id}`}
            type="target"
            position={p}
            className="!opacity-0"
            style={HANDLE_AT[id]}
          />
        </span>
      ))}
    </div>
  );
}
const nodeTypes = { char: CharNodeView };
const SIDES = [
  ['top', Position.Top],
  ['right', Position.Right],
  ['bottom', Position.Bottom],
  ['left', Position.Left],
] as const;
/** 把左右两侧的连接点放在头像的高度 */
const HANDLE_AT: Record<string, React.CSSProperties> = {
  left: { top: 24 },
  right: { top: 24 },
};
/** 按两个人的相对位置选连接的边：横向为主连左右，纵向为主连上下 */
function sides(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy))
    return dx >= 0 ? (['right', 'left'] as const) : (['left', 'right'] as const);
  return dy >= 0 ? (['bottom', 'top'] as const) : (['top', 'bottom'] as const);
}

/** 圆形排布；聚焦时选中的人在中间，1 层、2 层各一圈 */
function layout(ids: string[], focus: string | null, hop: Map<string, number>) {
  const pos = new Map<string, { x: number; y: number }>();
  const ring = (list: string[], r: number, phase = 0) =>
    list.forEach((id, i) => {
      const a = phase + (2 * Math.PI * i) / Math.max(1, list.length) - Math.PI / 2;
      pos.set(id, { x: Math.cos(a) * r, y: Math.sin(a) * r });
    });
  if (focus) {
    pos.set(focus, { x: 0, y: 0 });
    const h1 = ids.filter((id) => hop.get(id) === 1);
    const h2 = ids.filter((id) => hop.get(id) === 2);
    ring(h1, Math.max(180, h1.length * 30));
    ring(h2, Math.max(360, h1.length * 30 + 180, h2.length * 25), Math.PI / Math.max(2, h2.length));
  } else ring(ids, Math.max(220, ids.length * 32));
  return pos;
}

function Inner({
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
  onSelect: (id: string | null) => void;
}) {
  const info = useChapterInfo(projectId);
  const total = info.chapters.length;
  const [at, setAt] = useState<number | null>(null);
  const upto = at ?? total;
  const [colorDim, setColorDim] = useState('');
  const dim = ov.dimensions.find((d) => d.id === colorDim) ?? ov.dimensions[0];
  const [depth, setDepth] = useState<0 | 1 | 2>(1);

  const order = useCallback(
    (id: string | null) => (id ? (info.no.get(id) ?? Infinity) : 0),
    [info],
  );
  const ids = useMemo(() => new Set(list.map((c) => c.id)), [list]);
  const rels = useMemo(
    () =>
      ov.relations.filter(
        (r) =>
          ids.has(r.from_entry_id) &&
          ids.has(r.to_entry_id) &&
          order(r.since_chapter_id) <= upto &&
          (r.until_chapter_id === null || order(r.until_chapter_id) > upto) &&
          !(r.replaces_id && r.until_chapter_id && !r.since_chapter_id),
      ),
    [ov.relations, ids, upto, order],
  );

  const focus = selectedId && depth ? selectedId : null;
  const hop = useMemo(() => {
    const h = new Map<string, number>();
    if (!focus) return h;
    h.set(focus, 0);
    for (let d = 1; d <= depth; d++)
      for (const r of rels) {
        const [a, b] = [r.from_entry_id, r.to_entry_id];
        if (h.get(a) === d - 1 && !h.has(b)) h.set(b, d);
        if (h.get(b) === d - 1 && !h.has(a)) h.set(a, d);
      }
    return h;
  }, [focus, depth, rels]);

  const shown = useMemo(() => list.filter((c) => !focus || hop.has(c.id)), [list, focus, hop]);
  const baseNodes = useMemo((): CharNode[] => {
    const pos = layout(
      shown.map((c) => c.id),
      focus,
      hop,
    );
    return shown.map((c) => ({
      id: c.id,
      type: 'char',
      // 先给出尺寸：fitView 时节点还没测量
      width: 96,
      height: 80,
      position: pos.get(c.id) ?? { x: 0, y: 0 },
      data: {
        c,
        color: dim ? colorOf(dim, tagOf(c, dim)?.value) : '#d6d3d1',
        dim: false,
        selected: c.id === selectedId,
      },
    }));
  }, [shown, focus, hop, dim, selectedId]);

  const [nodes, setNodes] = useState<CharNode[]>([]);
  const [prevBase, setPrevBase] = useState<CharNode[] | null>(null);
  if (prevBase !== baseNodes) {
    setPrevBase(baseNodes);
    setNodes(baseNodes);
  }
  const onNodesChange = useCallback(
    (changes: NodeChangeset<CharNode>) => setNodes((ns) => changes.applyTo(ns)),
    [],
  );

  const posOf = useMemo(() => new Map(nodes.map((n) => [n.id, n.position])), [nodes]);
  const edges = useMemo(
    (): Edge[] =>
      rels
        .filter((r) => !focus || (hop.has(r.from_entry_id) && hop.has(r.to_entry_id)))
        .map((r) => {
          const t = REL[r.type];
          const [s, e] = sides(
            posOf.get(r.from_entry_id) ?? { x: 0, y: 0 },
            posOf.get(r.to_entry_id) ?? { x: 0, y: 0 },
          );
          return {
            id: r.id,
            source: r.from_entry_id,
            target: r.to_entry_id,
            sourceHandle: `s-${s}`,
            targetHandle: `t-${e}`,
            type: 'straight',
            label: `${r.label || t.label}${r.status === 'proposed' ? tr('（建议）') : ''}`,
            labelStyle: { fontSize: 11, fill: t.color },
            labelBgStyle: { fill: 'white', fillOpacity: 0.85 },
            style: {
              stroke: t.color,
              strokeWidth: 2,
              strokeDasharray: r.status === 'proposed' ? '5 4' : undefined,
            },
            markerEnd: r.directed ? { type: MarkerType.ArrowClosed, color: t.color } : undefined,
          };
        }),
    [rels, focus, hop, posOf],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-200 px-4 py-2 text-xs dark:border-stone-800">
        {total > 0 && (
          <Tip content={HELP.ch_rel_chapter}>
            <label className="flex items-center gap-2">
              {tr('看到')}
              <input
                type="range"
                min={0}
                max={total}
                value={upto}
                onChange={(e) => setAt(Number(e.target.value))}
                aria-label={tr('章节')}
                className="!w-40"
              />
              <span className="w-16">{upto === 0 ? tr('故事开始前') : tr('第{0}章', upto)}</span>
            </label>
          </Tip>
        )}
        {ov.dimensions.length > 0 && (
          <Tip content={HELP.ch_rel_color}>
            <label className="flex items-center gap-1">
              {tr('上色')}
              <Select
                className="!w-auto py-0.5 text-xs"
                value={dim?.id ?? ''}
                onChange={(e) => setColorDim(e.target.value)}
                aria-label={tr('上色维度')}
              >
                {ov.dimensions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {tr('按')}
                    {d.name}
                  </option>
                ))}
              </Select>
            </label>
          </Tip>
        )}
        <Tip content={HELP.ch_rel_focus}>
          <span className="flex items-center gap-1">
            {tr('聚焦')}
            {([0, 1, 2] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDepth(d)}
                aria-pressed={depth === d}
                className={cx(
                  'rounded border px-1.5 py-0.5',
                  depth === d
                    ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                    : 'border-stone-300 dark:border-stone-700',
                )}
              >
                {d === 0 ? tr('全部') : tr('{0} 层', d)}
              </button>
            ))}
          </span>
        </Tip>
        <span className="flex flex-wrap items-center gap-2 text-stone-500">
          {REL_TYPES.filter((t) => rels.some((r) => r.type === t.value)).map((t) => (
            <span key={t.value} className="flex items-center gap-1">
              <span className="h-0.5 w-4" style={{ background: t.color }} />
              {t.label}
            </span>
          ))}
          {rels.some((r) => r.status === 'proposed') && <span>{tr('虚线 = AI 建议')}</span>}
        </span>
      </div>
      <div className="relative min-h-0 flex-1" data-testid="relation-graph">
        <ReactFlow
          key={focus ?? 'all'}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_, n) => onSelect(n.id)}
          onPaneClick={() => onSelect(null)}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1.2 }}
          minZoom={0.2}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
        {!rels.length && (
          <p className="pointer-events-none absolute inset-x-0 top-6 text-center text-sm text-stone-500">
            {ov.relations.length
              ? tr('这一章为止还没有关系。拖动上方的章节滑块看看。')
              : tr('还没有人物关系。定稿章节后 AI 会建议关系，也可以在右侧人物详情里手动添加。')}
          </p>
        )}
      </div>
    </div>
  );
}

export function RelationView(props: Parameters<typeof Inner>[0]) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}
