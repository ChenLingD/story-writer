import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clearDraft, readDraft, writeDraft } from './drafts.ts';

type State = { past: string[]; now: string; future: string[] };

/**
 * 一个输入框的撤销 / 重做。
 * 程序改写内容（AI 润色、插入变量）后，浏览器自带的 Ctrl+Z 会失灵，所以自己记：
 * 连续打字合并成一步，AI 的每次改写单独算一步。
 */
export function useTextHistory(initial: string, draftKey: string) {
  const [s, setS] = useState<State>(() => {
    // 上次没保存的内容：接着写，Ctrl+Z 可以退回原来的
    const d = readDraft<string>(draftKey, initial);
    return d === undefined
      ? { past: [], now: initial, future: [] }
      : { past: [initial], now: d, future: [] };
  });
  useEffect(() => {
    if (s.now === initial) clearDraft(draftKey);
    else writeDraft(draftKey, initial, s.now);
  }, [s.now, initial, draftKey]);
  const lastType = useRef(0);

  const push = (next: string, merge: boolean) =>
    setS((c) =>
      next === c.now
        ? c
        : { past: merge ? c.past : [...c.past, c.now].slice(-200), now: next, future: [] },
    );
  /** 打字：一秒内的连续输入算一步 */
  const type = (next: string) => {
    const t = Date.now();
    push(next, t - lastType.current < 1000);
    lastType.current = t;
  };
  /** 整体替换：单独一步 */
  const replace = (next: string) => {
    lastType.current = 0;
    push(next, false);
  };
  const undo = () => {
    lastType.current = 0;
    setS((c) =>
      c.past.length
        ? { past: c.past.slice(0, -1), now: c.past.at(-1)!, future: [c.now, ...c.future] }
        : c,
    );
  };
  const redo = () => {
    lastType.current = 0;
    setS((c) =>
      c.future.length
        ? { past: [...c.past, c.now], now: c.future[0]!, future: c.future.slice(1) }
        : c,
    );
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.nativeEvent.isComposing) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) undo();
    else if (k === 'y' || (k === 'z' && e.shiftKey)) redo();
    else return;
    e.preventDefault();
  };
  return {
    value: s.now,
    type,
    replace,
    undo,
    redo,
    onKeyDown,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
  };
}
