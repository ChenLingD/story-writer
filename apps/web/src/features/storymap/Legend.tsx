import { useState } from 'react';
import { Panel } from '@xyflow/react';

import { tr } from '../../i18n';
const KEY = 'sw.mapLegend';
export const legendOpen = () => localStorage.getItem(KEY) !== 'closed';

function Card({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex h-5 w-12 shrink-0 items-center justify-center rounded border-2 bg-white text-[10px] dark:bg-stone-900 ${className}`}
    >
      {children}
    </span>
  );
}

function Line({ color, width, dash }: { color: string; width: number; dash?: string }) {
  return (
    <svg width="48" height="10" className="shrink-0" aria-hidden>
      <line
        x1="2"
        y1="5"
        x2="40"
        y2="5"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash}
      />
      <path d="M40 1 L47 5 L40 9 Z" fill={color} />
    </svg>
  );
}

/** 故事图图例：卡片和连线的样式分别是什么意思 */
export function Legend({ comparing }: { comparing: boolean }) {
  const [open, setOpen] = useState(legendOpen);
  const toggle = (v: boolean) => {
    setOpen(v);
    localStorage.setItem(KEY, v ? 'open' : 'closed');
  };
  if (!open)
    return (
      <Panel position="top-right">
        <button
          className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs shadow-sm hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900"
          onClick={() => toggle(true)}
        >
          {tr('❔ 图例')}
        </button>
      </Panel>
    );
  const row = 'flex items-center gap-2';
  return (
    <Panel
      position="top-right"
      className="w-64 rounded-lg border border-stone-200 bg-white/95 p-3 text-xs shadow-md dark:border-stone-700 dark:bg-stone-900/95"
      aria-label={tr('图例')}
    >
      <div className="mb-2 flex items-center font-semibold">
        {tr('图例')}
        <button
          className="ml-auto text-stone-500"
          onClick={() => toggle(false)}
          aria-label={tr('收起图例')}
        >
          ✕
        </button>
      </div>
      <div className="space-y-1.5">
        <div className="text-[11px] text-stone-500">{tr('卡片')}</div>
        <div className={row}>
          <Card className="border-stone-300 dark:border-stone-600">{tr('事件')}</Card>
          {tr('事件（故事里发生的事）')}
        </div>
        <div className={row}>
          <Card className="border-stone-700 dark:border-stone-300">{tr('事件')}</Card>
          {tr('深色粗框：关键事件')}
        </div>
        <div className={row}>
          <Card className="border-dashed border-amber-400">🪝</Card>
          {tr('黄色虚线框：伏笔（埋下、待回收）')}
        </div>
        <div className={row}>
          <Card className="border-dashed border-sky-400 bg-sky-50">AI</Card>
          {tr('蓝色虚线框：AI 建议，点 ✓ 加入后写作时才会用到')}
        </div>
        <div className={row}>
          <span className="w-12 text-center">📌 💬</span>
          {tr('拖过的位置已固定 / 有未解决的批注')}
        </div>
        <div className="pt-1 text-[11px] text-stone-500">{tr('连线（箭头从前因指向后果）')}</div>
        <div className={row}>
          <Line color="#a8a29e" width={1.5} />
          {tr('先后')}
        </div>
        <div className={row}>
          <Line color="#44403c" width={2.5} />
          {tr('因果')}
        </div>
        <div className={row}>
          <Line color="#f59e0b" width={2} dash="6 4" />
          {tr('伏笔 → 回收')}
        </div>
        <div className={row}>
          <Line color="#dc2626" width={2.5} />
          {tr('冲突')}
        </div>
        <div className={row}>
          <Line color="#0284c7" width={2} dash="5 4" />
          {tr('AI 建议的连线，点线可以加上 / 不要')}
        </div>
        <div className={row}>
          <Line color="#dc2626" width={2} dash="5 4" />
          {tr('AI 建议删除的连线')}
        </div>
        {comparing && (
          <>
            <div className="pt-1 text-[11px] text-stone-500">{tr('对比故事线')}</div>
            <div className={row}>
              <Card className="border-emerald-500 bg-emerald-50">{tr('新')}</Card>
              {tr('这条线新增的')}
            </div>
            <div className={row}>
              <Card className="border-amber-500 bg-amber-50">{tr('改')}</Card>
              {tr('改过的（显示之前的标题）')}
            </div>
            <div className={row}>
              <Card className="border-stone-300 bg-stone-100 line-through opacity-60">
                {tr('删')}
              </Card>
              {tr('那条线有、这条线删掉的')}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
