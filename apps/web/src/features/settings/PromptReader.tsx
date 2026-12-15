import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Textarea, cx } from '../../components/ui.tsx';
import { VAR_INFO } from './promptInfo.ts';

import { tr } from '../../i18n';

const PRE =
  'overflow-x-auto rounded-md bg-stone-100 p-3 text-xs whitespace-pre-wrap dark:bg-stone-800';

/** 行内：变量显示成标签，**加粗** 生效 */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\{\{\w+\}\}|\*\*[^*]+\*\*)/g).map((part, i) => {
        const v = /^\{\{(\w+)\}\}$/.exec(part)?.[1];
        if (v)
          return (
            <span
              key={i}
              title={part}
              className="mx-0.5 rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-900 dark:bg-sky-900 dark:text-sky-100"
            >
              {VAR_INFO[v] ?? v}
            </span>
          );
        if (part.startsWith('**') && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
        return part;
      })}
    </>
  );
}

/** 把模板文字排成标题、要点、输出格式，方便阅读（不改变内容） */
export function PromptReader({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const s = line.trim();
    if (!s) continue;
    if (line.startsWith('```')) {
      const body = [line.slice(3)];
      const start = i;
      while (++i < lines.length && !lines[i]!.startsWith('```')) body.push(lines[i]!);
      out.push(
        <pre key={start} className={PRE}>
          {body.join('\n')}
        </pre>,
      );
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(s)?.[1];
    const task = /^\[任务:(.+)\]$/.exec(s)?.[1];
    const item = /^(?:[-*]|(\d+)\.)\s+(.*)$/.exec(s);
    if (task)
      out.push(
        <p key={i} className="text-xs text-stone-500">
          {tr('任务：')}
          {task}
        </p>,
      );
    else if (heading)
      out.push(
        <h4 key={i} className="pt-2 font-semibold text-stone-900 dark:text-stone-100">
          <Inline text={heading} />
        </h4>,
      );
    else if (item)
      out.push(
        <div key={i} className={cx('flex gap-2', /^\s{2,}/.test(line) ? 'pl-8' : 'pl-2')}>
          <span className="shrink-0 text-stone-400">{item[1] ? `${item[1]}.` : '•'}</span>
          <span className="min-w-0">
            <Inline text={item[2]!} />
          </span>
        </div>,
      );
    else if (/^(?:\[\{|\{)"/.test(s))
      out.push(
        <pre key={i} className={PRE}>
          {s}
        </pre>,
      );
    else
      out.push(
        <p key={i}>
          <Inline text={s} />
        </p>,
      );
  }
  return <div className="space-y-1.5 text-sm leading-relaxed">{out}</div>;
}

/** 模板输入框：上方列出可用变量，点一下插到光标处 */
export function TemplateTextarea({
  value,
  onChange,
  vars,
  rows,
  label,
  placeholder,
  readOnly,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  vars: readonly string[];
  rows: number;
  label: string;
  placeholder?: string;
  readOnly?: boolean;
  onKeyDown?: (e: KeyboardEvent) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const insert = (v: string) => {
    const el = ref.current?.querySelector('textarea');
    const at = el?.selectionStart ?? value.length;
    const to = el?.selectionEnd ?? at;
    onChange(`${value.slice(0, at)}{{${v}}}${value.slice(to)}`);
    el?.focus();
  };
  return (
    <div ref={ref} className="space-y-2">
      {vars.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-stone-500">{tr('点一下插入：')}</span>
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              disabled={readOnly}
              onClick={() => insert(v)}
              title={`{{${v}}}`}
              className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900 hover:bg-sky-200 dark:bg-sky-900 dark:text-sky-100"
            >
              {VAR_INFO[v] ?? v}
            </button>
          ))}
        </div>
      )}
      <Textarea
        aria-label={label}
        rows={rows}
        className="font-mono text-xs leading-relaxed"
        value={value}
        placeholder={placeholder}
        readOnly={readOnly}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
