import type { SelectiveLogic } from './schemas.ts';

/**
 * 设定条目关键词匹配（architecture §3.4，与 ST 世界书机制一致）：
 * - 大小写不敏感的子串匹配；`/pattern/flags` 形式按正则匹配
 * - 有次关键词时按 selective_logic 组合
 */
export interface MatchableEntry {
  keys: string[];
  secondary_keys: string[];
  selective_logic: SelectiveLogic;
  constant: boolean;
  enabled: boolean;
}

export type MatchResult = { by: 'constant' } | { by: 'keyword'; key: string } | null;

const REGEX_KEY = /^\/(.+)\/([a-z]*)$/;

export function keyMatches(key: string, text: string, lowerText = text.toLowerCase()): boolean {
  const k = key.trim();
  if (!k) return false;
  const m = REGEX_KEY.exec(k);
  if (m) {
    try {
      return new RegExp(m[1]!, m[2]!.replace(/g/g, '')).test(text);
    } catch {
      return false;
    }
  }
  return lowerText.includes(k.toLowerCase());
}

export function matchEntry(entry: MatchableEntry, text: string): MatchResult {
  if (!entry.enabled) return null;
  if (entry.constant) return { by: 'constant' };
  const lower = text.toLowerCase();
  const hit = entry.keys.find((k) => keyMatches(k, text, lower));
  if (!hit) return null;
  const sec = entry.secondary_keys.filter((k) => k.trim());
  if (sec.length) {
    const hits = sec.filter((k) => keyMatches(k, text, lower)).length;
    const ok =
      entry.selective_logic === 'and_any'
        ? hits > 0
        : entry.selective_logic === 'and_all'
          ? hits === sec.length
          : entry.selective_logic === 'not_any'
            ? hits === 0
            : hits < sec.length; // not_all
    if (!ok) return null;
  }
  return { by: 'keyword', key: hit };
}
