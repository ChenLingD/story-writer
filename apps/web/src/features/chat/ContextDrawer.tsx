import { useQuery } from '@tanstack/react-query';
import type { ContextSegment } from '@sw/shared';
import { get } from '../../api.ts';
import { Drawer } from '../../components/ui.tsx';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
/** "本次发送内容"：展示某条 AI 回复所用的上下文片段与 token 估算（PRD FR-6） */
export function ContextDrawer() {
  const id = useUI((s) => s.contextMessageId);
  const show = useUI((s) => s.showContext);
  const { data, error } = useQuery({
    queryKey: ['context', id],
    queryFn: () =>
      get<{ segments: ContextSegment[]; total_tokens: number }>(`/messages/${id}/context`),
    enabled: !!id,
  });

  return (
    <Drawer open={!!id} onClose={() => show(null)} title={tr('本次发送内容')}>
      {error && <p className="text-sm text-red-600">{error.message}</p>}
      {data && (
        <div className="space-y-3">
          <p className="text-sm text-stone-500">
            {tr('合计约')} {data.total_tokens.toLocaleString()} {tr('tokens（估算）')}
          </p>
          {data.segments.map((s, i) => (
            <details key={i} className="rounded-lg border border-stone-200 dark:border-stone-800">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                <span className="font-medium">{s.label}</span>
                {s.truncated && (
                  <span className="rounded bg-amber-100 px-1 text-xs text-amber-700 dark:bg-amber-900 dark:text-amber-300">
                    {tr('已裁剪')}
                  </span>
                )}
                <span className="ml-auto text-xs text-stone-500">
                  {s.tokens.toLocaleString()} tokens
                </span>
              </summary>
              <pre className="max-h-80 overflow-auto border-t border-stone-200 px-3 py-2 text-xs whitespace-pre-wrap dark:border-stone-800">
                {s.content || tr('（空）')}
              </pre>
            </details>
          ))}
        </div>
      )}
    </Drawer>
  );
}
