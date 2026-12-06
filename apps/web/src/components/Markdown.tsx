import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * 聊天回复的 Markdown 渲染。不启用原始 HTML（react-markdown 默认会转义），
 * 样式手写而不引入 typography 插件，保持聊天区紧凑。
 */
const components: Components = {
  h1: ({ node: _node, ...p }) => (
    <h3 className="mt-3 mb-1 text-base font-semibold first:mt-0" {...p} />
  ),
  h2: ({ node: _node, ...p }) => (
    <h3 className="mt-3 mb-1 text-base font-semibold first:mt-0" {...p} />
  ),
  h3: ({ node: _node, ...p }) => <h4 className="mt-2 mb-1 font-semibold first:mt-0" {...p} />,
  h4: ({ node: _node, ...p }) => <h4 className="mt-2 mb-1 font-semibold first:mt-0" {...p} />,
  p: ({ node: _node, ...p }) => <p className="my-1.5 first:mt-0 last:mb-0" {...p} />,
  ul: ({ node: _node, ...p }) => <ul className="my-1.5 list-disc space-y-0.5 pl-5" {...p} />,
  ol: ({ node: _node, ...p }) => <ol className="my-1.5 list-decimal space-y-0.5 pl-5" {...p} />,
  blockquote: ({ node: _node, ...p }) => (
    <blockquote
      className="my-2 border-l-2 border-stone-300 pl-3 text-stone-600 dark:border-stone-700 dark:text-stone-400"
      {...p}
    />
  ),
  hr: () => <hr className="my-3 border-stone-200 dark:border-stone-800" />,
  a: ({ node: _node, ...p }) => (
    <a className="text-sky-700 underline dark:text-sky-400" target="_blank" {...p} />
  ),
  code: ({ node: _node, className, ...p }) =>
    className ? (
      <code className={`${className} text-xs`} {...p} />
    ) : (
      <code className="rounded bg-stone-100 px-1 text-[0.9em] dark:bg-stone-800" {...p} />
    ),
  pre: ({ node: _node, ...p }) => (
    <pre
      className="my-2 overflow-x-auto rounded bg-stone-100 p-2 text-xs dark:bg-stone-900"
      {...p}
    />
  ),
  table: ({ node: _node, ...p }) => (
    <div className="my-2 overflow-x-auto">
      <table className="border-collapse text-xs" {...p} />
    </div>
  ),
  th: ({ node: _node, ...p }) => (
    <th
      className="border border-stone-200 bg-stone-50 px-2 py-1 text-left dark:border-stone-700 dark:bg-stone-900"
      {...p}
    />
  ),
  td: ({ node: _node, ...p }) => (
    <td className="border border-stone-200 px-2 py-1 dark:border-stone-700" {...p} />
  ),
};

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`text-sm leading-relaxed break-words ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
