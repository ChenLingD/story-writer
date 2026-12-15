import { useCallback, useEffect, useRef, useState } from 'react';
import { useUI } from '../../store.ts';

/** 离底部这么近就算"在底部" */
const NEAR = 40;
const MARGIN = 12;

/**
 * 聊天区的滚动：
 * - 生成时跟着新内容往下走；作者自己往上翻了就不再拉回来。
 * - 写完的那一刻起不再自动滚动：下面冒出待办、设定、大纲卡片时，正在读的文字不能动。
 * - 打开对话时：停在最后一次来回，既看得到自己说的话，也看得到回复的开头。
 */
export function useChatScroll(conversationId: string | undefined) {
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  /** 刚打开，作者还没动过：内容陆续加载时继续对准最后一次来回 */
  const opening = useRef(true);
  const [away, setAway] = useState(false);
  const startedAt = useUI((s) => s.streaming?.startedAt);

  const toBottom = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    opening.current = false;
    stick.current = true;
    list.scrollTop = list.scrollHeight;
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) return;
    opening.current = true;
    let lastTop = list.scrollTop;
    const gap = () => list.scrollHeight - list.clientHeight - list.scrollTop;
    const onScroll = () => {
      // 只有真的往上滚才算"作者自己翻上去了"；内容刚变长时离底部也会很远，那不算
      if (gap() < NEAR) stick.current = true;
      else if (list.scrollTop < lastTop - 1) stick.current = false;
      lastTop = list.scrollTop;
      setAway(gap() >= NEAR);
    };
    const touched = () => {
      opening.current = false;
    };
    const follow = () => {
      if (useUI.getState().streaming) {
        if (stick.current) list.scrollTop = list.scrollHeight;
      } else if (opening.current) {
        const y = (e: HTMLElement) =>
          list.scrollTop + e.getBoundingClientRect().top - list.getBoundingClientRect().top;
        const messages = [...content.querySelectorAll<HTMLElement>('[data-message]')];
        const reply = messages.at(-1);
        const mine = messages.at(-2);
        // 自己那条太长时只露出后半截，给回复留半屏
        if (reply?.hasAttribute('data-reply'))
          list.scrollTop = Math.max(mine ? y(mine) : 0, y(reply) - list.clientHeight / 2) - MARGIN;
        else list.scrollTop = list.scrollHeight;
      }
      setAway(gap() >= NEAR);
    };
    follow();
    const ro = new ResizeObserver(follow);
    ro.observe(content);
    ro.observe(list);
    const acts = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;
    for (const a of acts) list.addEventListener(a, touched, { passive: true });
    list.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      for (const a of acts) list.removeEventListener(a, touched);
      list.removeEventListener('scroll', onScroll);
    };
  }, [conversationId]);

  // 刚发出一条消息：回到底部
  useEffect(() => {
    if (startedAt) toBottom();
  }, [startedAt, toBottom]);

  return { listRef, contentRef, away, toBottom };
}
