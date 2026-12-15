import { useMemo } from 'react';
import { diffChars, diffLines } from 'diff';

import { countWords, detectLengthUnit } from '@sw/shared';
import { countText, withUnit } from '../wordUnit.ts';
import { tr } from '../i18n';
type Part = { kind: 'same' | 'add' | 'del'; text: string };
type Block =
  { kind: 'same'; text: string } | { kind: 'change'; before: string; after: string; parts: Part[] };

/**
 * 章节对比：先按段落比，相邻的"删 + 增"再按字比，
 * 这样长章节也不会变成满屏碎片，改了几个字的段落能看清改了哪里。
 */
export function diffChapter(before: string, after: string) {
  const lines = diffLines(before, after);
  const blocks: Block[] = [];
  let added = 0;
  let removed = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (!l.added && !l.removed) {
      blocks.push({ kind: 'same', text: l.value });
      continue;
    }
    let del = '';
    let add = '';
    while (i < lines.length && (lines[i]!.added || lines[i]!.removed)) {
      if (lines[i]!.added) add += lines[i]!.value;
      else del += lines[i]!.value;
      i++;
    }
    i--;
    const parts: Part[] =
      del && add && Math.max(del.length, add.length) < 4000
        ? diffChars(del, add).map((p) => ({
            kind: p.added ? 'add' : p.removed ? 'del' : 'same',
            text: p.value,
          }))
        : [
            ...(del ? [{ kind: 'del' as const, text: del }] : []),
            ...(add ? [{ kind: 'add' as const, text: add }] : []),
          ];
    for (const p of parts) {
      if (p.kind === 'add') added += countWords(p.text);
      if (p.kind === 'del') removed += countWords(p.text);
    }
    blocks.push({ kind: 'change', before: del, after: add, parts });
  }
  return { blocks, added, removed };
}

/** 未改动的长段落折叠，只留首尾 */
function Same({ text }: { text: string }) {
  if (text.length <= 240) return <span className="text-stone-500">{text}</span>;
  return (
    <span className="text-stone-500">
      {text.slice(0, 80)}
      <span className="mx-1 rounded bg-stone-200 px-1 text-[11px] dark:bg-stone-800">
        {tr('…未改动')} {countText(text.slice(80, -80))}…
      </span>
      {text.slice(-80)}
    </span>
  );
}

export function ChapterDiff({ before, after }: { before: string; after: string }) {
  const { blocks, added, removed } = useMemo(() => diffChapter(before, after), [before, after]);
  const unit = detectLengthUnit(after || before);
  if (before === after) return <p className="text-sm text-stone-500">{tr('两个版本内容相同。')}</p>;
  return (
    <div>
      <p className="mb-2 text-xs text-stone-500">
        <span className="text-emerald-700 dark:text-emerald-400">+{withUnit(added, unit)}</span>
        {' · '}
        <span className="text-red-700 dark:text-red-400">−{withUnit(removed, unit)}</span>
        {' · '}
        {tr('删除线是旧版本，绿色是新版本')}
      </p>
      <div className="prose-story font-serif text-sm leading-relaxed whitespace-pre-wrap">
        {blocks.map((b, i) =>
          b.kind === 'same' ? (
            <Same key={i} text={b.text} />
          ) : (
            <span key={i}>
              {b.parts.map((p, j) =>
                p.kind === 'add' ? (
                  <ins
                    key={j}
                    className="bg-emerald-100 text-emerald-900 no-underline dark:bg-emerald-900/50 dark:text-emerald-100"
                  >
                    {p.text}
                  </ins>
                ) : p.kind === 'del' ? (
                  <del
                    key={j}
                    className="bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200"
                  >
                    {p.text}
                  </del>
                ) : (
                  <span key={j}>{p.text}</span>
                ),
              )}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
