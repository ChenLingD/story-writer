import { useCallback, useEffect, useRef, useState } from 'react';
import { useUI } from '../../store.ts';

/** 离底部这么近就算"在底部" */
const NEAR = 40;

/**
 * 聊天区的滚动：
 * - 生成时跟着新内容往下走；作者自己往上翻了就不再拉回来。
 * - 写完后下面会冒出待办、设定卡片：只往下滚到最后一条回复的开头为止，不把回复顶出屏幕。
 */
export function useChatScroll() {
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);
  const startedAt = useUI((s) => s.streaming?.startedAt);

  const toBottom = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    stick.current = true;
    list.scrollTop = list.scrollHeight;
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) return;
    let lastTop = list.scrollTop;
    const gap = () => list.scrollHeight - list.clientHeight - list.scrollTop;
    const onScroll = () => {
      // 只有真的往上滚才算"作者自己翻上去了"；内容刚变长时离底部也会很远，那不算
      if (gap() < NEAR) stick.current = true;
      else if (list.scrollTop < lastTop - 1) stick.current = false;
      lastTop = list.scrollTop;
      setAway(gap() >= NEAR);
    };
    const follow = () => {
      if (stick.current) {
        const bottom = list.scrollHeight - list.clientHeight;
        // 最后一条是回复，而且已经写完：停在它的开头，或者保持现在的位置
        const last = [...content.querySelectorAll<HTMLElement>('[data-message]')].at(-1);
        const reply = last?.hasAttribute('data-reply') ? last : null;
        const top =
          useUI.getState().streaming || !reply
            ? bottom
            : list.scrollTop +
              reply.getBoundingClientRect().top -
              list.getBoundingClientRect().top -
              12;
        list.scrollTop = Math.min(bottom, Math.max(list.scrollTop, top));
      }
      setAway(gap() >= NEAR);
    };
    const ro = new ResizeObserver(follow);
    ro.observe(content);
    ro.observe(list);
    list.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      list.removeEventListener('scroll', onScroll);
    };
  }, []);

  // 刚发出一条消息：回到底部
  useEffect(() => {
    if (startedAt) toBottom();
  }, [startedAt, toBottom]);

  return { listRef, contentRef, away, toBottom };
}
