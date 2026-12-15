import { createContext, useContext } from 'react';
import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';
import { cx } from '../../components/ui.tsx';
import { LABEL_H, labelWidth, type EdgeRoute } from './layout.ts';

export type MapEdgeData = {
  text?: string;
  /** 悬停时显示的完整说明 */
  full: string;
  color: string;
  route?: EdgeRoute;
};
export type MapEdgeType = Edge<MapEdgeData, 'map'>;

/** 点线上的文字也能选中这条线 */
export const EdgeSelectContext = createContext<(id: string) => void>(() => {});

/** 圆角折线 */
function roundedPath(points: [number, number][], r = 8): string {
  const p = points.filter((q, i) => {
    const prev = points[i - 1];
    return !prev || Math.abs(prev[0] - q[0]) > 0.5 || Math.abs(prev[1] - q[1]) > 0.5;
  });
  let d = `M ${p[0]![0]} ${p[0]![1]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!];
    const toward = (t: [number, number]) => {
      const len = Math.hypot(t[0] - b[0], t[1] - b[1]);
      const k = Math.min(r, len / 2) / len;
      return `${b[0] + (t[0] - b[0]) * k} ${b[1] + (t[1] - b[1]) * k}`;
    };
    d += ` L ${toward(a)} Q ${b[0]} ${b[1]} ${toward(c)}`;
  }
  const last = p.at(-1)!;
  return `${d} L ${last[0]} ${last[1]}`;
}

/** 故事图的连线：文字放在线的上方，不压住线和箭头 */
export function MapEdge({ id, data, style, markerEnd, selected }: EdgeProps<MapEdgeType>) {
  const select = useContext(EdgeSelectContext);
  if (!data?.route) return null;
  const path = roundedPath(data.route.points);
  const label = data.route.label;
  return (
    <>
      <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={16} />
      {data.text && label && (
        <EdgeLabelRenderer>
          <button
            type="button"
            title={data.full}
            data-testid="edge-label"
            className={cx(
              'nodrag nopan absolute top-0 left-0 cursor-pointer rounded bg-white/95 text-center text-[11px] leading-none whitespace-nowrap dark:bg-stone-900/95',
              selected && 'ring-1 ring-current',
            )}
            style={{
              transform: `translate(${label.x}px, ${label.y}px)`,
              width: labelWidth(data.text),
              height: LABEL_H,
              color: data.color,
              pointerEvents: 'all',
            }}
            onClick={(e) => {
              e.stopPropagation();
              select(id);
            }}
          >
            {data.text}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { map: MapEdge };
