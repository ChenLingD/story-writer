import { useState } from 'react';

/**
 * 没保存、没发出去的文字：每次改动都立刻写进浏览器本地，关掉网页、浏览器崩溃、重启电脑都还在。
 * 键以项目 id 开头，删除项目时一起清掉。API key 之类的设置不走这里。
 */
const PREFIX = 'sw.draft.';

/** base 是打草稿时原来的内容：原来的内容后来变了（例如已经保存），旧草稿就作废 */
interface Stored {
  base: string;
  value: unknown;
}

export function readDraft<T>(key: string, base: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return undefined;
    const d = JSON.parse(raw) as Stored;
    if (d.base === base) return d.value as T;
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* 隐私模式读不了，或内容损坏：当作没有草稿 */
  }
  return undefined;
}

export function writeDraft(key: string, base: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ base, value } satisfies Stored));
  } catch {
    /* 存不下时不影响继续写 */
  }
}

/** 清掉一个草稿 */
export const clearDraft = (key: string) => localStorage.removeItem(PREFIX + key);

/** 清掉以 prefix 开头的所有草稿 */
export function clearDrafts(prefix: string) {
  for (const k of Object.keys(localStorage))
    if (k.startsWith(PREFIX + prefix)) localStorage.removeItem(k);
}

export const hasDraft = (prefix: string) =>
  Object.keys(localStorage).some((k) => k.startsWith(PREFIX + prefix));

/** 和 useState 一样用，但内容会留到下次打开。改回 initial 就等于清掉草稿 */
export function useDraft<T>(key: string, initial: T): [T, (value: T) => void] {
  const base = JSON.stringify(initial);
  const load = () => {
    const d = readDraft<T>(key, base);
    return { key, value: d === undefined ? initial : d };
  };
  const [state, setState] = useState(load);
  let cur = state;
  if (cur.key !== key) {
    cur = load();
    setState(cur);
  }
  const set = (value: T) => {
    setState({ key, value });
    if (JSON.stringify(value) === base) clearDraft(key);
    else writeDraft(key, base, value);
  };
  return [cur.value, set];
}
