import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MessageDTO } from '@sw/shared';
import { put } from '../../api.ts';
import { Button } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { tr, trData } from '../../i18n';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

/** 这条回复关闭了哪些待定问题：系统真正做了什么以这里为准，关错了可以撤销 */
export function AgendaClosed({
  items,
  projectId,
}: {
  items: NonNullable<MessageDTO['agenda_closed']>;
  projectId: string;
}) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const setTab = useUI((s) => s.setTab);
  const undo = useMutation({
    mutationFn: (id: string) => put(`/projects/${projectId}/agenda/${id}`, { status: 'open' }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
        qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
        qc.invalidateQueries({ queryKey: ['agenda-events', projectId] }),
      ]),
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  return (
    <div className="space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium">
                {i.status === 'decided'
                  ? tr('✔ 已定下 Q{0} {1}', i.ref_no, trData(i.title))
                  : tr('– 不用再答 Q{0} {1}', i.ref_no, trData(i.title))}
              </span>
              {i.resolution && (
                <>
                  {tr('：')}
                  {i.resolution}
                </>
              )}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={undo.isPending}
              onClick={() => undo.mutate(i.id)}
              tip={HELP.agenda_undo}
              aria-label={tr('撤销 Q{0}', i.ref_no)}
            >
              {tr('撤销')}
            </Button>
          </li>
        ))}
      </ul>
      <button className="underline" onClick={() => setTab('agenda')}>
        {tr('查看待办')}
      </button>
    </div>
  );
}
