import { useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const GAP = 6;
const MARGIN = 8;

/**
 * 悬停 / 键盘聚焦时显示的简短说明。
 * 外层用 display: contents 的 span，不影响子元素布局（flex-1、w-full 等照常生效）；
 * 浮层渲染到 body，按视口夹紧位置，上方放不下时放到下方。
 */
export function Tip({
  content,
  children,
  delay = 300,
}: {
  content?: ReactNode;
  children: ReactElement;
  delay?: number;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!anchor || !tipRef.current) return;
    const { width, height } = tipRef.current.getBoundingClientRect();
    const left = Math.min(
      Math.max(anchor.left + anchor.width / 2 - width / 2, MARGIN),
      window.innerWidth - width - MARGIN,
    );
    let top = anchor.top - height - GAP;
    if (top < MARGIN) top = anchor.bottom + GAP;
    setPos({ left, top });
  }, [anchor]);

  if (!content) return children;

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = wrapRef.current?.firstElementChild;
      if (el) setAnchor(el.getBoundingClientRect());
    }, delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setAnchor(null);
    setPos(null);
  };

  return (
    <span
      ref={wrapRef}
      className="contents"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={(e) => {
        // 只在键盘聚焦时显示，鼠标点击后不弹
        if ((e.target as HTMLElement).matches(':focus-visible')) show();
      }}
      onBlur={hide}
      onMouseDown={hide}
      aria-describedby={anchor ? id : undefined}
    >
      {children}
      {anchor &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            style={{
              position: 'fixed',
              left: pos?.left ?? 0,
              top: pos?.top ?? 0,
              visibility: pos ? 'visible' : 'hidden',
            }}
            className="pointer-events-none z-[100] max-w-72 rounded-md bg-stone-900 px-2.5 py-1.5 text-xs leading-relaxed font-normal whitespace-pre-line text-white shadow-lg dark:bg-stone-100 dark:text-stone-900"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}

/**
 * 标签旁的小问号，悬停看说明。
 * 放在 <label> 里时不能参与可访问名称（否则输入框的名字会变成"名称 说明"），所以 aria-hidden。
 */
export function HelpTip({ content }: { content: ReactNode }) {
  return (
    <Tip content={content} delay={100}>
      <span
        aria-hidden
        className="ml-1 inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-stone-400 align-middle text-[9px] leading-none text-stone-500 dark:border-stone-600"
      >
        ?
      </span>
    </Tip>
  );
}
