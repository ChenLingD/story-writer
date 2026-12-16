import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BY_HAND } from '../../keyScroll.ts';
import { useUI } from '../../store.ts';

/** 离底部这么近就算"在底部" */
const NEAR = 40;
const MARGIN = 12;
/** 聊天区高度变化超过这么多，才算是弹出或收起了卡片（提示文字只有一两行） */
const CARD = 60;
/** 作者动了滚轮、键盘等之后，这段时间里往上的移动才算作者翻的 */
const BY_HAND_MS = 1000;

/**
 * 聊天区的滚动：
 * - 生成时跟着新内容往下走；作者自己往上翻了就不再拉回来。
 *   页面因为排版变化挪动不算作者翻的，否则会误停，新消息就留在屏幕外了。
 * - 作者切到别的窗口时写完的：回来时停在最后一次来回。
 * - 作者翻上去时写完的：不动，用按钮提醒（unseen）。
 * - 写完的那一刻起不再自动滚动：下面冒出待办、设定、大纲卡片时，正在读的文字不能动。
 * - 打开对话时：停在最后一次来回，既看得到自己说的话，也看得到回复的开头。
 */
export function useChatScroll(conversationId: string | undefined) {
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  /** 刚打开，作者还没动过：内容陆续加载时继续对准最后一次来回 */
  const opening = useRef(true);
  const follow = useRef<() => void>(() => {});
  const [away, setAway] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const startedAt = useUI((s) => s.streaming?.startedAt);

  const toBottom = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    opening.current = false;
    stick.current = true;
    setUnseen(false);
    list.scrollTop = list.scrollHeight;
  }, []);
  const toLatest = useCallback(() => {
    opening.current = true;
    stick.current = true;
    setUnseen(false);
    follow.current();
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) return;
    opening.current = true;
    let lastTop = list.scrollTop;
    let handUntil = 0;
    let view = list.clientHeight;
    let total = content.offsetHeight;
    const gap = () => list.scrollHeight - list.clientHeight - list.scrollTop;
    const onScroll = () => {
      if (gap() < NEAR) {
        stick.current = true;
        setUnseen(false);
      } else if (list.scrollTop < lastTop - 1 && performance.now() < handUntil)
        stick.current = false;
      lastTop = list.scrollTop;
      setAway(gap() >= NEAR);
    };
    const touched = (e: Event) => {
      opening.current = false;
      // 按住滚动条拖动时收不到后续事件，多留一些时间
      const bar = e.type === 'pointerdown' && e.target === list;
      handUntil = performance.now() + (bar ? 10 * BY_HAND_MS : BY_HAND_MS);
    };
    follow.current = () => {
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
      } else if (Math.abs(view - list.clientHeight) > CARD && content.offsetHeight === total)
        // 输入框上方弹出、收起确认卡片：内容跟着移动同样的高度，最后的回复不会被盖住
        // 内容原本不满一屏时，空着的部分先被占掉
        list.scrollTop += view - list.clientHeight - (view > total ? view - total : 0);
      view = list.clientHeight;
      total = content.offsetHeight;
      setAway(gap() >= NEAR);
    };
    follow.current();
    const ro = new ResizeObserver(() => follow.current());
    ro.observe(content);
    ro.observe(list);
    const acts = ['wheel', 'pointerdown', 'keydown', 'touchstart', 'touchmove', BY_HAND] as const;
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

  const replying = useRef(false);
  useLayoutEffect(() => {
    if (replying.current && !startedAt) {
      if (!stick.current) setUnseen(true);
      else if (document.hidden) opening.current = true;
    } else if (!replying.current && startedAt) setUnseen(false);
    replying.current = !!startedAt;
  }, [startedAt]);
  // 每次有新内容都跟一次。不能只靠 ResizeObserver：网页在后台时浏览器不会通知它
  useLayoutEffect(() => follow.current());

  return { listRef, contentRef, away, unseen, toBottom, toLatest };
}
