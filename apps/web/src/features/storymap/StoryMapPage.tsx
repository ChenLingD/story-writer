import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BranchDTO,
  MapCompareDTO,
  MapSuggestResultDTO,
  StoryMapDTO,
  StoryNodeDTO,
} from '@sw/shared';
import { get, post, put } from '../../api.ts';
import { Button, Input, Select, cx } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { qk, useBible, useChapters, useProject } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BranchMenu } from '../workspace/BranchMenu.tsx';
import { DetailPanel, type Selection } from './DetailPanel.tsx';
import {
  NODE_W,
  HEADER_H,
  LANE_LABEL_X,
  autoLayout,
  EDGE_KIND_LABEL,
  edgeLabel,
  chapterAtX,
  routesFor,
  type LaneMode,
  type MapViewKind,
} from './layout.ts';
import { MapActionsContext, nodeTypes, type EventData } from './MapNodes.tsx';
import { Legend, legendOpen } from './Legend.tsx';
import { EdgeSelectContext, edgeTypes, type MapEdgeData } from './MapEdge.tsx';
import { TabIntro } from '../help/TabIntro.tsx';

import { LangToggle } from '../../components/LangToggle.tsx';
import { HelpButton } from '../help/HelpGuide.tsx';
import { useChapterMarks } from '../impact/useImpact.ts';
import { tr, trData } from '../../i18n';
const EDGE_STYLE: Record<string, { stroke: string; strokeWidth: number; dash?: string }> = {
  sequence: { stroke: '#a8a29e', strokeWidth: 1.5 },
  cause: { stroke: '#44403c', strokeWidth: 2.5 },
  foreshadow: { stroke: '#f59e0b', strokeWidth: 2, dash: '6 4' },
  conflict: { stroke: '#dc2626', strokeWidth: 2.5 },
};
const COMPACT_ZOOM = 0.35;
/** 稳定的空数组：默认值每次渲染都新建会让 useMemo 链反复失效 */
const NONE: never[] = [];

export function StoryMapPage({ projectId }: { projectId: string }) {
  return (
    <ReactFlowProvider>
      <MapInner projectId={projectId} />
    </ReactFlowProvider>
  );
}

function MapInner({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const rf = useReactFlow();
  const setView = useUI((s) => s.setView);
  const setChapter = useUI((s) => s.setChapter);
  const setTab = useUI((s) => s.setTab);
  const setTextFocus = useUI((s) => s.setTextFocus);
  const mapFocus = useUI((s) => s.mapFocus);
  const setMapFocus = useUI((s) => s.setMapFocus);
  const { data: project } = useProject(projectId);
  const { data: chapters = NONE } = useChapters(projectId);
  const marks = useChapterMarks(projectId);
  const { data: bible = NONE } = useBible(projectId);
  const characters = useMemo(() => bible.filter((e) => e.type === 'character'), [bible]);
  const mapKey = ['storymap', projectId];
  const { data: map } = useQuery({
    queryKey: mapKey,
    queryFn: () => get<StoryMapDTO>(`/projects/${projectId}/storymap`),
  });
  const { data: branches = NONE as BranchDTO[] } = useQuery({
    queryKey: qk.branches(projectId),
    queryFn: () => get<BranchDTO[]>(`/projects/${projectId}/branches`),
  });
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: mapKey }), [qc, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [view, setMapView] = useState<MapViewKind>(
    () => (localStorage.getItem('sw.mapView') as MapViewKind) || 'narrative',
  );
  const [lanes, setLanes] = useState<LaneMode>(
    () => (localStorage.getItem('sw.mapLanes') as LaneMode) || 'plotline',
  );
  const [compareWith, setCompareWith] = useState('');
  const [q, setQ] = useState('');
  const [kindFilter, setKindFilter] = useState<'' | 'event' | 'foreshadow'>('');
  const [charFilter, setCharFilter] = useState('');
  const [selection, setSelection] = useState<Selection>(null);
  const [compact, setCompact] = useState(false);
  const [notice, setNotice] = useState('');

  const { data: compare } = useQuery({
    queryKey: ['map-compare', projectId, map?.branch_id, compareWith],
    queryFn: () =>
      get<MapCompareDTO>(`/projects/${projectId}/storymap/compare?with=${compareWith}`),
    enabled: !!compareWith && !!map && compareWith !== map.branch_id,
  });

  // ---------- 排版 ----------
  const charName = useMemo(() => new Map(characters.map((c) => [c.id, c.name])), [characters]);
  const allNodes = useMemo(
    () => [
      ...(map?.nodes ?? []),
      ...(compare?.removed ?? []).map((n) => ({ ...n, id: `ghost-${n.id}` })),
    ],
    [map, compare],
  );
  // 卡片的实际高度（文字多少、有没有"加入"按钮都会影响），量到以后按它排行距
  const [rfNodes, setRfNodes] = useState<Node[]>([]);
  const heightKey = JSON.stringify(
    rfNodes
      .filter((n) => n.type === 'event' && n.measured?.height)
      .map((n) => [n.id, Math.ceil(n.measured!.height!)]),
  );
  const heights = useMemo(() => new Map(JSON.parse(heightKey) as [string, number][]), [heightKey]);
  const layout = useMemo(
    () =>
      autoLayout(
        allNodes,
        chapters,
        view,
        lanes,
        (k) => (lanes === 'character' ? (charName.get(k) ?? tr('无人物')) : k || tr('未分剧情线')),
        map?.edges ?? NONE,
        heights,
      ),
    [allNodes, chapters, view, lanes, charName, map, heights],
  );
  const saved = useMemo(() => map?.layouts[view] ?? {}, [map, view]);

  const matches = useCallback(
    (n: StoryNodeDTO) => {
      const s = q.trim().toLowerCase();
      return (
        (!s || `${n.title} ${n.description} ${n.story_time}`.toLowerCase().includes(s)) &&
        (!kindFilter || n.kind === kindFilter) &&
        (!charFilter || n.character_ids.includes(charFilter))
      );
    },
    [q, kindFilter, charFilter],
  );
  const filtering = !!(q.trim() || kindFilter || charFilter);

  const baseNodes = useMemo((): Node[] => {
    if (!map) return [];
    const chNo = new Map(chapters.map((c, i) => [c.id, i + 1]));
    const added = new Set(compare?.added ?? []);
    const changed = new Map((compare?.changed ?? []).map((c) => [c.id, c.before]));
    const out: Node[] = [];
    const right = Math.max(
      0,
      ...layout.columns.map((c) => c.x + c.width),
      ...[...layout.pos.values()].map((p) => p.x + NODE_W),
    );
    const width = right + 200;
    for (const lane of layout.lanes)
      out.push({
        id: `lane-${lane.key}`,
        type: 'lane',
        position: { x: LANE_LABEL_X, y: lane.top - 8 },
        data: { label: lane.label, height: lane.height + 16, width: width - LANE_LABEL_X },
        draggable: false,
        selectable: false,
        zIndex: -1,
        hidden: compact,
      });
    for (const col of layout.columns) {
      const inCol = map.nodes.filter((n) => (n.chapter_id ?? null) === col.chapterId);
      out.push({
        id: `chapter-${col.chapterId ?? 'none'}`,
        type: 'chapter',
        position: { x: col.x, y: 0 },
        data: {
          label: col.label,
          count: inCol.length,
          titles: inCol.map((n) => n.title),
          compact,
          width: col.width,
          unchecked: !!marks.get(col.chapterId ?? '')?.state,
          conflicts: marks.get(col.chapterId ?? '')?.levels,
        },
        draggable: false,
        selectable: false,
        // 章节列不能拖；加 nopan 让按住它拖动时也不会带着整张图移动
        className: 'nopan',
      });
    }
    if (map.fork && view === 'narrative') {
      const col = layout.columns.find((c) => c.chapterId === map.fork!.chapter_id);
      if (col)
        out.push({
          id: 'fork-marker',
          type: 'fork',
          position: { x: col.x - 34, y: -26 },
          data: { label: tr('从「{0}」分出', map.fork.parent_name), height: layout.height + 30 },
          draggable: false,
          selectable: false,
          zIndex: -1,
        });
    }
    for (const n of allNodes) {
      const ghost = n.id.startsWith('ghost-');
      const p = saved[n.id];
      const auto = layout.pos.get(n.id) ?? { x: 0, y: HEADER_H };
      const data: EventData = {
        n,
        chars: n.character_ids
          .map((id) => charName.get(id))
          .filter(Boolean)
          .join(tr('、')),
        chapterLabel:
          view === 'story_time' && n.chapter_id
            ? tr('第{0}章', chNo.get(n.chapter_id) ?? '?')
            : null,
        compare: ghost
          ? 'removed'
          : added.has(n.id)
            ? 'added'
            : changed.has(n.id)
              ? 'changed'
              : undefined,
        before: changed.get(n.id)?.title,
        dim: filtering && !matches(n),
        pinned: !!p?.pinned,
      };
      out.push({
        id: n.id,
        type: 'event',
        position: p ? { x: p.x, y: p.y } : auto,
        data,
        draggable: !ghost,
        selectable: !ghost,
        connectable: !ghost && n.status === 'active',
        hidden: compact && view === 'narrative',
        selected: selection?.kind === 'node' && selection.id === n.id,
      });
    }
    return out;
  }, [
    map,
    chapters,
    marks,
    compare,
    layout,
    allNodes,
    saved,
    charName,
    view,
    compact,
    filtering,
    matches,
    selection,
  ]);

  // React Flow 需要自己管理节点尺寸等状态：基础数据变化时合并进来（保留测量结果）
  const [prevBase, setPrevBase] = useState<Node[] | null>(null);
  if (prevBase !== baseNodes) {
    setPrevBase(baseNodes);
    const old = new Map(rfNodes.map((n) => [n.id, n]));
    setRfNodes(
      baseNodes.map((n) => {
        const o = old.get(n.id);
        return o?.measured ? { ...n, measured: o.measured } : n;
      }),
    );
  }
  const onNodesChange = useCallback(
    (changes: NodeChangeset<Node>) => setRfNodes((ns) => changes.applyTo(ns)),
    [],
  );

  const routes = useMemo(
    () =>
      routesFor(
        map?.edges ?? NONE,
        layout,
        new Map(rfNodes.filter((n) => n.type === 'event').map((n) => [n.id, n.position])),
        heights,
      ),
    [map, layout, rfNodes, heights],
  );
  const edges = useMemo((): Edge[] => {
    if (!map) return [];
    return map.edges.map((e) => {
      const st = EDGE_STYLE[e.kind] ?? EDGE_STYLE.sequence!;
      const pending = e.status !== 'active';
      const color =
        e.status === 'proposed' ? '#0284c7' : e.status === 'remove' ? '#dc2626' : st.stroke;
      const sel = selection?.kind === 'edge' && selection.id === e.id;
      return {
        id: e.id,
        type: 'map',
        source: e.from_node_id,
        target: e.to_node_id,
        data: {
          text: edgeLabel(e),
          full: `${EDGE_KIND_LABEL[e.kind]}${e.label ? ` · ${e.label}` : ''}`,
          color,
          route: routes.get(e.id),
        } satisfies MapEdgeData,
        hidden: compact && view === 'narrative',
        selected: sel,
        style: {
          stroke: color,
          strokeWidth: st.strokeWidth + (sel ? 1.5 : 0),
          strokeDasharray: pending ? '5 4' : st.dash,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
          width: 16,
          height: 16,
          markerUnits: 'userSpaceOnUse',
        },
      };
    });
  }, [map, selection, compact, view, routes]);

  /** 适应窗口：只框住事件卡片（章节很多时框住全部会缩得太小，看不清卡片） */
  const fitEvents = (duration: number) => {
    const ids = (map?.nodes ?? []).map((n) => ({ id: n.id }));
    void rf.fitView({
      duration,
      maxZoom: 1,
      minZoom: COMPACT_ZOOM + 0.1,
      // 图例开着时右边留出它的位置，不挡卡片
      padding: {
        top: '30px',
        bottom: '30px',
        left: '150px',
        right: legendOpen() ? '290px' : '40px',
      },
      ...(ids.length ? { nodes: ids } : {}),
    });
  };

  // 打开故事图 / 切换故事线后，等卡片量好尺寸再框住事件
  const fitted = useRef('');
  useEffect(() => {
    const key = `${map?.branch_id}:${view}`;
    if (!map || fitted.current === key) return;
    const t = setTimeout(() => {
      fitted.current = key;
      fitEvents(0);
    }, 80);
    return () => clearTimeout(t);
  });

  // ---------- 动作 ----------
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => refresh(),
    onError: (e) => setNotice(e.message),
  });
  const ai = useMutation({
    mutationFn: (path: 'extract' | 'reextract' | 'revise') =>
      path === 'reextract'
        ? post<MapSuggestResultDTO>(`/projects/${projectId}/storymap/extract`, {
            chapter_ids: map?.stale_chapter_ids,
          })
        : post<MapSuggestResultDTO>(`/projects/${projectId}/storymap/${path}`),
    onSuccess: async (r) => {
      setNotice(
        tr(
          'AI 给出了 {0}建议（{1}），虚线的就是，确认后才会生效。',
          [
            r.nodes && tr('{0} 个新节点', r.nodes),
            r.edges && tr('{0} 条连线', r.edges),
            r.updates && tr('{0} 处修改', r.updates),
          ]
            .filter(Boolean)
            .join(tr('、')) || tr('0 条'),
          r.model,
        ),
      );
      await refresh();
    },
    onError: (e) => setNotice(e.message),
  });
  const actions = useMemo(
    () => ({
      acceptNode: (id: string) =>
        act.mutate(() => post(`/projects/${projectId}/storymap/nodes/${id}/accept`)),
      rejectNode: (id: string) =>
        act.mutate(() => post(`/projects/${projectId}/storymap/nodes/${id}/reject`)),
    }),
    [act, projectId],
  );

  const selectEdge = useCallback((id: string) => setSelection({ kind: 'edge', id }), []);
  const onNodeDragStop = (_: unknown, node: Node) => {
    if (node.type !== 'event') return;
    act.mutate(() =>
      put(`/projects/${projectId}/storymap/layout/${view}`, {
        positions: [{ node_id: node.id, x: node.position.x, y: node.position.y }],
      }),
    );
  };
  const onConnect = (c: Connection) => {
    if (!c.source || !c.target) return;
    act.mutate(async () => {
      const e = await post<{ id: string }>(`/projects/${projectId}/storymap/edges`, {
        from_node_id: c.source,
        to_node_id: c.target,
        kind: 'sequence',
      });
      setSelection({ kind: 'edge', id: e.id });
    });
  };
  const addNodeAt = (pos: { x: number; y: number } | null) =>
    act.mutate(async () => {
      const chapterId = pos && view === 'narrative' ? chapterAtX(pos.x, layout.columns) : null;
      const n = await post<StoryNodeDTO>(`/projects/${projectId}/storymap/nodes`, {
        title: tr('新事件'),
        chapter_id: chapterId,
      });
      if (pos)
        await put(`/projects/${projectId}/storymap/layout/${view}`, {
          positions: [{ node_id: n.id, x: pos.x, y: pos.y }],
        });
      setSelection({ kind: 'node', id: n.id });
    });

  const jump = (n: StoryNodeDTO) => {
    if (!n.chapter_id) return;
    setChapter(n.chapter_id);
    setTab('text');
    if (n.anchor) setTextFocus({ chapterId: n.chapter_id, quote: n.anchor.quote });
    setView('write');
  };
  const forkHere = (n: StoryNodeDTO) => {
    const name = prompt(
      tr('新故事线的名称'),
      `${branches.find((b) => b.current)?.name ?? tr('主线')}——${n.title}`,
    );
    if (name === null) return;
    act.mutate(async () => {
      await post(`/projects/${projectId}/branches`, { name, chapter_id: n.chapter_id });
      await qc.invalidateQueries();
      setSelection(null);
      setCompareWith('');
    });
  };

  // 从正文"在故事图中定位"过来：选中最匹配的节点并居中
  const focusOn = (f: NonNullable<typeof mapFocus>) => {
    if (!map) return;
    setMapFocus(null);
    const mapFocus = f;
    const inChapter = map.nodes.filter((n) => n.chapter_id === mapFocus.chapterId);
    const sel = mapFocus.quote;
    const hit =
      (sel &&
        inChapter.find(
          (n) =>
            n.anchor &&
            (sel.includes(n.anchor.quote.slice(0, 8)) || n.anchor.quote.includes(sel.slice(0, 8))),
        )) ||
      inChapter[0];
    if (hit) {
      setSelection({ kind: 'node', id: hit.id });
      if (compact) setCompact(false);
      const p = map.layouts[view][hit.id] ?? layout.pos.get(hit.id);
      if (p)
        setTimeout(() => void rf.setCenter(p.x + 110, p.y + 40, { zoom: 1, duration: 300 }), 50);
    } else setNotice(tr('这一章在故事图上还没有节点。'));
  };
  useEffect(() => {
    if (!mapFocus || !map) return;
    const t = setTimeout(() => focusOn(mapFocus), 150);
    return () => clearTimeout(t);
  });

  const proposedCount =
    (map?.nodes.filter((n) => n.status === 'proposed').length ?? 0) +
    (map?.edges.filter((e) => e.status === 'proposed').length ?? 0);
  const pendingCount =
    (map?.nodes.filter((n) => n.pending).length ?? 0) +
    (map?.edges.filter((e) => e.status === 'remove').length ?? 0);
  const commentCount =
    (map?.nodes.reduce((s, n) => s + n.open_comments, 0) ?? 0) +
    (map?.edges.reduce((s, e) => s + e.open_comments, 0) ?? 0);
  const unextracted = map?.unextracted_chapter_ids.length ?? 0;
  const stale = (map?.stale_chapter_ids ?? []).map(
    (id) => chapters.findIndex((c) => c.id === id) + 1,
  );
  const otherBranches = branches.filter((b) => !b.current);

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2 text-sm dark:border-stone-800">
        <Button size="sm" variant="ghost" onClick={() => setView('write')}>
          {tr('← 返回写作')}
        </Button>
        <span className="font-semibold">
          {tr('《')}
          {project?.title ?? '…'}
          {tr('》故事图')}
        </span>
        <BranchMenu projectId={projectId} />
        <span className="mx-1 h-5 w-px bg-stone-300 dark:bg-stone-700" />
        <Tip content={HELP.map_view}>
          <div
            role="radiogroup"
            aria-label={tr('横轴')}
            className="flex rounded-md border border-stone-300 p-0.5 text-xs dark:border-stone-700"
          >
            {(
              [
                ['narrative', tr('叙述顺序')],
                ['story_time', tr('故事内时间')],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="radio"
                aria-checked={view === k}
                onClick={() => {
                  setMapView(k);
                  localStorage.setItem('sw.mapView', k);
                }}
                className={cx(
                  'rounded px-2 py-0.5',
                  view === k && 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </Tip>
        <Tip content={HELP.map_lanes}>
          <span>
            <Select
              aria-label={tr('泳道')}
              className="!w-auto !py-0.5 text-xs"
              value={lanes}
              onChange={(e) => {
                setLanes(e.target.value as LaneMode);
                localStorage.setItem('sw.mapLanes', e.target.value);
              }}
            >
              <option value="none">{tr('泳道：不分')}</option>
              <option value="plotline">{tr('泳道：按剧情线')}</option>
              <option value="character">{tr('泳道：按人物')}</option>
            </Select>
          </span>
        </Tip>
        {otherBranches.length > 0 && (
          <Tip content={HELP.map_compare}>
            <span>
              <Select
                aria-label={tr('对比故事线')}
                className="!w-auto !py-0.5 text-xs"
                value={compareWith}
                onChange={(e) => setCompareWith(e.target.value)}
              >
                <option value="">{tr('不对比')}</option>
                {otherBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {tr('对比：')}
                    {trData(b.name)}
                  </option>
                ))}
              </Select>
            </span>
          </Tip>
        )}
        <Input
          className="!w-36 !py-0.5 text-xs"
          placeholder={tr('🔍 搜索节点')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          aria-label={tr('按类型筛选')}
          className="!w-auto !py-0.5 text-xs"
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
        >
          <option value="">{tr('全部类型')}</option>
          <option value="event">{tr('只看事件')}</option>
          <option value="foreshadow">{tr('只看伏笔')}</option>
        </Select>
        {characters.length > 0 && (
          <Select
            aria-label={tr('按人物筛选')}
            className="!w-auto !py-0.5 text-xs"
            value={charFilter}
            onChange={(e) => setCharFilter(e.target.value)}
          >
            <option value="">{tr('全部人物')}</option>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <HelpButton />
          <LangToggle />
        </span>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-3 py-1.5 text-xs dark:border-stone-800 dark:bg-stone-900/40">
        <Button size="sm" onClick={() => addNodeAt(null)} tip={HELP.map_add}>
          {tr('+ 事件')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            act.mutate(async () => {
              await fetch(`/api/projects/${projectId}/storymap/layout/${view}`, {
                method: 'DELETE',
              });
              setTimeout(() => fitEvents(300), 150);
            })
          }
          tip={HELP.map_autolayout}
        >
          {tr('🧹 自动整理')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => fitEvents(300)}>
          {tr('适应窗口')}
        </Button>
        {unextracted > 0 && (
          <Button
            size="sm"
            disabled={ai.isPending}
            onClick={() => ai.mutate('extract')}
            tip={HELP.map_extract}
          >
            {ai.isPending && ai.variables === 'extract'
              ? tr('AI 提取中…')
              : tr('✨ 从 {0} 个定稿章节提取事件', unextracted)}
          </Button>
        )}
        {stale.length > 0 && (
          <Button
            size="sm"
            disabled={ai.isPending}
            onClick={() => ai.mutate('reextract')}
            tip={HELP.map_reextract}
          >
            {ai.isPending && ai.variables === 'reextract'
              ? tr('AI 提取中…')
              : tr('🔄 第{0}章改过，重新提取', stale.join(tr('、')))}
          </Button>
        )}
        {commentCount > 0 && (
          <Button
            size="sm"
            disabled={ai.isPending}
            onClick={() => ai.mutate('revise')}
            tip={HELP.map_revise}
          >
            {ai.isPending && ai.variables === 'revise'
              ? tr('AI 修订中…')
              : tr('✨ 按批注修订（{0}）', commentCount)}
          </Button>
        )}
        {proposedCount > 0 && (
          <span className="flex items-center gap-1 rounded bg-sky-100 px-2 py-0.5 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
            {tr('{0} 条 AI 建议还没加入，写作时不会用到', proposedCount)}
            <button
              className="underline"
              onClick={() => act.mutate(() => post(`/projects/${projectId}/storymap/accept-all`))}
            >
              {tr('全部加入')}
            </button>
          </span>
        )}
        {pendingCount > 0 && (
          <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
            {pendingCount} {tr('处修改建议待确认（点节点 / 连线查看）')}
          </span>
        )}
        {compare && (
          <span className="text-stone-600 dark:text-stone-300">
            {tr('和「')}
            {trData(compare.with_branch.name)}
            {tr('」相比：')}
            <span className="text-emerald-700">
              {tr('新增')} {compare.added.length}
            </span>{' '}
            ·{' '}
            <span className="text-amber-700">
              {tr('改变')} {compare.changed.length}
            </span>{' '}
            ·{' '}
            <span className="text-stone-500">
              {tr('删除')} {compare.removed.length}
            </span>
          </span>
        )}
        {notice && (
          <span className="flex items-center gap-1 text-stone-600 dark:text-stone-300">
            {notice}
            <button onClick={() => setNotice('')} aria-label={tr('关闭提示')}>
              ✕
            </button>
          </span>
        )}
      </div>

      <TabIntro tab="map" />

      <div className="flex min-h-0 flex-1">
        <div
          className="relative min-w-0 flex-1"
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('.react-flow__node, .react-flow__edge')) return;
            addNodeAt(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }}
        >
          <EdgeSelectContext.Provider value={selectEdge}>
            <MapActionsContext.Provider value={actions}>
              <ReactFlow
                nodes={rfNodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onNodeDragStop={onNodeDragStop}
                onConnect={onConnect}
                onNodeClick={(_, n) =>
                  n.type === 'event' && setSelection({ kind: 'node', id: n.id })
                }
                onEdgeClick={(_, e) => setSelection({ kind: 'edge', id: e.id })}
                onPaneClick={() => setSelection(null)}
                onMove={(_, vp) => {
                  const c = vp.zoom < COMPACT_ZOOM;
                  if (c !== compact) setCompact(c);
                }}
                zoomOnDoubleClick={false}
                minZoom={0.15}
                proOptions={{ hideAttribution: true }}
              >
                <Background gap={24} />
                <Controls showInteractive={false} />
                <MiniMap pannable zoomable nodeStrokeWidth={2} ariaLabel={tr('小地图')} />
                <Legend comparing={!!compare} />
              </ReactFlow>
            </MapActionsContext.Provider>
          </EdgeSelectContext.Provider>
          {map && map.nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-24 mx-auto max-w-md rounded-lg border border-dashed border-stone-300 bg-white/90 p-4 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900/90 dark:text-stone-300">
              <p className="mb-2 font-medium">{tr('故事图还是空的')}</p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>
                  {tr('章节定稿时，AI 会提取关键事件和伏笔，作为建议出现在这里，你确认后才加入。')}
                </li>
                <li>
                  {tr(
                    '也可以点"+ 事件"或在空白处双击，手动添加；从节点右边的圆点拖到另一个节点就能连线。',
                  )}
                </li>
                {unextracted > 0 && (
                  <li>{tr('已经有定稿的章节？点上方"✨ 从定稿章节提取事件"。')}</li>
                )}
              </ul>
            </div>
          )}
          {compact && view === 'narrative' && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded bg-stone-800/80 px-2 py-0.5 text-xs text-white">
              {tr('已缩小：只显示章节，放大可以看到事件')}
            </div>
          )}
        </div>
        {selection && map && (
          <DetailPanel
            projectId={projectId}
            map={map}
            selection={selection}
            chapters={chapters}
            characters={characters}
            onChanged={refresh}
            onClose={() => setSelection(null)}
            onJump={jump}
            onFork={forkHere}
          />
        )}
      </div>
    </div>
  );
}
