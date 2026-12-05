import { diffChars } from 'diff';

/** 行内文字 diff：删除划线、新增高亮（中文按字比较） */
export function TextDiff({ before, after }: { before: string; after: string }) {
  const parts = diffChars(before, after);
  return (
    <div className="text-sm leading-relaxed whitespace-pre-wrap">
      {parts.map((p, i) =>
        p.added ? (
          <ins
            key={i}
            className="bg-emerald-100 text-emerald-900 no-underline dark:bg-emerald-900/50 dark:text-emerald-100"
          >
            {p.value}
          </ins>
        ) : p.removed ? (
          <del key={i} className="bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">
            {p.value}
          </del>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </div>
  );
}
