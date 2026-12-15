import { createContext, useContext } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { StoryNodeDTO } from '@sw/shared';
import { cx } from '../../components/ui.tsx';
import { NODE_W } from './layout.ts';

import type { ConflictLevels } from '@sw/shared';
import { ConflictBadge } from '../impact/ConflictBadge.tsx';
import { levelsText, worst } from '../impact/severity.ts';
import { tr } from '../../i18n';
export interface MapActions {
  acceptNode: (id: string) => void;
  rejectNode: (id: string) => void;
}
export const MapActionsContext = createContext<MapActions>({
  acceptNode: () => {},
  rejectNode: () => {},
});

export type EventData = {
  n: StoryNodeDTO;
  chars: string;
  chapterLabel: string | null;
  compare?: 'added' | 'changed' | 'removed';
  before?: string;
  dim?: boolean;
  pinned?: boolean;
};
export type EventNodeType = Node<EventData, 'event'>;

const IMPORTANCE = ['', tr('次要'), tr('一般'), tr('关键')];

/** 事件 / 伏笔卡片 */
export function EventNode({ data, selected }: NodeProps<EventNodeType>) {
  const { n, compare } = data;
  const actions = useContext(MapActionsContext);
  const proposed = n.status === 'proposed';
  const foreshadow = n.kind === 'foreshadow';
  return (
    <div
      style={{ width: NODE_W }}
      className={cx(
        'rounded-lg border-2 bg-white px-2.5 py-2 text-xs shadow-sm transition-opacity dark:bg-stone-900',
        foreshadow ? 'border-dashed border-amber-400' : 'border-stone-300 dark:border-stone-600',
        n.importance === 3 && !foreshadow && 'border-stone-700 dark:border-stone-300',
        proposed && 'border-dashed !border-sky-400 bg-sky-50/80 dark:bg-sky-950/40',
        compare === 'added' && '!border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
        compare === 'changed' && '!border-amber-500 bg-amber-50 dark:bg-amber-950/40',
        compare === 'removed' && '!border-stone-300 bg-stone-100 opacity-60 dark:bg-stone-800',
        selected && 'ring-2 ring-sky-500 ring-offset-1',
        data.dim && 'opacity-25',
      )}
      aria-label={tr('节点 {0}', n.title)}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-stone-400" />
      <div className="flex items-start gap-1">
        {foreshadow && <span title={tr('伏笔')}>🪝</span>}
        <span
          className={cx(
            'min-w-0 flex-1 font-medium leading-snug',
            compare === 'removed' && 'line-through',
          )}
        >
          {n.title}
        </span>
        {data.pinned && <span title={tr('位置已固定')}>📌</span>}
        {n.open_comments > 0 && <span title={tr('未解决的批注')}>💬{n.open_comments}</span>}
      </div>
      {compare === 'changed' && data.before && (
        <div className="mt-0.5 text-[10px] text-amber-800 dark:text-amber-300">
          {tr('之前：')}
          {data.before}
        </div>
      )}
      {n.description && (
        <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-stone-600 dark:text-stone-400">
          {n.description}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-stone-500">
        {data.chapterLabel && <span>{data.chapterLabel}</span>}
        {n.story_time && <span>⏱ {n.story_time}</span>}
        {data.chars && <span>👤 {data.chars}</span>}
        {n.importance !== 2 && <span>{IMPORTANCE[n.importance]}</span>}
      </div>
      {n.pending && (
        <div className="mt-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
          {tr('有修改建议，点开查看')}
        </div>
      )}
      {proposed && (
        <div className="mt-1.5 flex items-center gap-1 border-t border-sky-200 pt-1 dark:border-sky-800">
          <span className="mr-auto text-[10px] text-sky-700 dark:text-sky-300">
            {tr('AI 建议')}
          </span>
          <button
            className="nodrag rounded bg-sky-600 px-1.5 text-[11px] text-white hover:bg-sky-700"
            onClick={(e) => {
              e.stopPropagation();
              actions.acceptNode(n.id);
            }}
          >
            {tr('✓ 加入')}
          </button>
          <button
            className="nodrag rounded px-1.5 text-[11px] text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-700"
            onClick={(e) => {
              e.stopPropagation();
              actions.rejectNode(n.id);
            }}
          >
            ✕
          </button>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-stone-400" />
      {/* 上下两个隐藏的连接点：事件 → 正下方的伏笔时走竖线 */}
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!opacity-0"
        isConnectable={false}
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!opacity-0"
        isConnectable={false}
      />
    </div>
  );
}

export type ChapterData = {
  label: string;
  count: number;
  titles: string[];
  compact: boolean;
  width: number;
  /** 修改影响：有修改未检查 / 和前文修改对不上的处数 */
  unchecked?: boolean;
  conflicts?: ConflictLevels;
};
export type ChapterNodeType = Node<ChapterData, 'chapter'>;

/** 章节块：平时是列标题；缩小后变成概览卡片 */
export function ChapterNode({ data }: NodeProps<ChapterNodeType>) {
  return (
    <div
      style={{ width: data.width }}
      title={tr(
        '章节标题块：位置跟着章节顺序，不能拖动。拖动事件卡片可以调整位置，拖动空白处移动整张图。',
      )}
      className={cx(
        'cursor-default rounded-lg border border-stone-300 bg-stone-100 px-3 py-2 dark:border-stone-700 dark:bg-stone-800',
        data.compact && 'min-h-40 border-2 bg-white text-base dark:bg-stone-900',
      )}
    >
      <div className={cx('font-semibold', data.compact ? 'text-lg' : 'text-sm')}>
        {data.label}
        {data.unchecked && (
          <span
            className="ml-1 text-amber-600"
            title={tr('这一章改过，还没检查对后文的影响（在正文页的时间线里检查）')}
          >
            ◷
          </span>
        )}
        {data.conflicts && worst(data.conflicts) && (
          <span
            className="ml-1"
            title={tr(
              '和前文的修改对不上：{0}（在正文页的时间线里处理）',
              levelsText(data.conflicts),
            )}
          >
            <ConflictBadge levels={data.conflicts} />
          </span>
        )}
      </div>
      <div className="text-xs text-stone-500">
        {data.count} {tr('个节点')}
      </div>
      {data.compact && (
        <ul className="mt-2 space-y-0.5 text-sm text-stone-600 dark:text-stone-300">
          {data.titles.slice(0, 6).map((t, i) => (
            <li key={i} className="truncate">
              · {t}
            </li>
          ))}
          {data.titles.length > 6 && (
            <li className="text-stone-400">
              {tr('…还有')} {data.titles.length - 6} {tr('个')}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export type LaneData = { label: string; height: number; width: number };
export type LaneNodeType = Node<LaneData, 'lane'>;

/** 泳道：左侧标签 + 横贯的浅色背景 */
export function LaneNode({ data }: NodeProps<LaneNodeType>) {
  return (
    <div
      style={{ width: data.width, height: data.height }}
      className="pointer-events-none rounded-lg bg-stone-200/40 dark:bg-stone-800/30"
    >
      <div className="w-36 truncate px-2 py-1 text-xs font-medium text-stone-500">{data.label}</div>
    </div>
  );
}

export type ForkData = { label: string; height: number };
export type ForkNodeType = Node<ForkData, 'fork'>;

/** 分叉标记：从这一章开始是这条线自己的内容 */
export function ForkNode({ data }: NodeProps<ForkNodeType>) {
  return (
    <div className="pointer-events-none flex flex-col items-center" style={{ height: data.height }}>
      <span className="rounded bg-violet-600 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white">
        ⑂ {data.label}
      </span>
      <div className="w-0 flex-1 border-l-2 border-dashed border-violet-400" />
    </div>
  );
}

export const nodeTypes = { event: EventNode, chapter: ChapterNode, lane: LaneNode, fork: ForkNode };
