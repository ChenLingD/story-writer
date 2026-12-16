import { useEffect } from 'react';

/** 聊天区靠它分辨"作者自己翻的"（见 useChatScroll） */
export const BY_HAND = 'scroll-by-hand';

const LINE = 60;

const scrollable = (e: Element) =>
  e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);

function scrollerAt(from: Element | null, inside: Element | null): HTMLElement | null {
  for (let e = from; e && e !== document.body; e = e.parentElement)
    if (e instanceof HTMLElement && scrollable(e) && (!inside || inside.contains(e))) return e;
  return null;
}

/** 光标在不在看得见的地方：拖过滚动条以后，光标常常还留在很远的上面 */
function caretVisible(box: HTMLElement): boolean {
  const s = window.getSelection();
  if (!s?.rangeCount || !s.focusNode) return false;
  const r = document.createRange();
  r.setStart(s.focusNode, s.focusOffset);
  r.collapse(true);
  let at = r.getBoundingClientRect();
  // 空段落量不到光标，用所在的元素代替
  if (!at.height)
    at = (
      s.focusNode instanceof Element ? s.focusNode : s.focusNode.parentElement!
    ).getBoundingClientRect();
  const b = box.getBoundingClientRect();
  return at.bottom > b.top && at.top < b.bottom;
}

/**
 * 用键盘翻页：↑ ↓、PageUp / PageDown、Home / End、空格，滚动鼠标所在的那一栏
 * （鼠标不在任何一栏上时滚动右边的正文）。正在打字时不抢按键。
 */
export function useKeyScroll() {
  useEffect(() => {
    let under: Element | null = null;
    const onMove = (e: PointerEvent) => {
      under = e.target instanceof Element ? e.target : null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const move = {
        ArrowDown: 'down',
        ArrowUp: 'up',
        PageDown: 'next',
        PageUp: 'prev',
        Home: 'top',
        End: 'bottom',
        ' ': 'next',
      }[e.key];
      if (!move || (e.shiftKey && e.key !== ' ')) return;
      const t = e.target instanceof HTMLElement ? e.target : document.body;
      if (t.closest('select, [role="menu"], [role="listbox"], [role="slider"], .react-flow'))
        return;

      const dialog = [...document.querySelectorAll('[role="dialog"], aside[data-drawer]')].at(-1);
      const box =
        scrollerAt(under?.isConnected ? under : null, dialog ?? null) ??
        [...(dialog ?? document).querySelectorAll<HTMLElement>('[data-scroll-main]')].find(
          scrollable,
        );
      if (!box) return;

      const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      const page = e.key === 'PageDown' || e.key === 'PageUp';
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) {
        // 输入框空着（比如刚发完消息）：上下键没有别的用处
        if (!page && !(arrow && !t.value)) return;
        if (t instanceof HTMLInputElement && /radio|range|number|date/.test(t.type)) return;
      } else if (t.isContentEditable) {
        // 光标看得见：照常移动光标；看不见：先滚动，不要一下跳回光标那里
        if (!(arrow || page) || caretVisible(box)) return;
      } else if (e.key === ' ' && t.closest('button, a, summary, [role="tab"], [role="button"]'))
        return;

      e.preventDefault();
      e.stopPropagation();
      box.dispatchEvent(new Event(BY_HAND));
      const pageBy = box.clientHeight * 0.9;
      const back = e.key === ' ' && e.shiftKey;
      if (move === 'top') box.scrollTop = 0;
      else if (move === 'bottom') box.scrollTop = box.scrollHeight;
      else
        box.scrollTop += { down: LINE, up: -LINE, next: back ? -pageBy : pageBy, prev: -pageBy }[
          move as 'down'
        ];
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    // 抢在编辑器之前判断
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);
}
