import { clearDrafts, hasDraft, useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AgendaEventDTO, AgendaItemDTO, AgendaUpdate } from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { HelpTip } from '../../components/Tooltip.tsx';
import { Button, Input, Textarea, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useAgenda } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { ProposalList } from '../chat/ProposalCards.tsx';

import { tr, trData } from '../../i18n';
const EVENT_LABEL: Record<AgendaEventDTO['action'], string> = {
  created: tr('登记'),
  decided: tr('定下'),
  dropped: tr('搁置'),
  reopened: tr('重新打开'),
  edited: tr('修改'),
};

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * 待办：像点单一样逐项处理"还没定的事"。
 * 顶部是等你确认的提议，然后是构思必备项和其他待定问题，最后是已完成的历史。
 */
export function AgendaTab({ projectId }: { projectId: string }) {
  const { data } = useAgenda(projectId);
  const [showDone, setShowDone] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [adding, setAdding] = useState(() => hasDraft(`${projectId}.question.`));

  if (!data) return <p className="p-6 text-sm text-stone-500">{tr('加载中…')}</p>;
  const { items, readiness, pending_proposals } = data;
  const required = items.filter((i) => i.required);
  const open = items.filter((i) => !i.required && i.status === 'open' && i.stage !== 'writing');
  const later = items.filter((i) => !i.required && i.status === 'open' && i.stage === 'writing');
  const closed = items
    .filter((i) => !i.required && i.status !== 'open')
    .sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''));
  const r = readiness.brainstorm;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 text-sm">
      <div className="flex items-start gap-3">
        <p className="flex-1 text-stone-500">{HELP.agenda_intro}</p>
        <Button size="sm" onClick={() => setAdding(true)} tip={HELP.agenda_add}>
          {tr('+ 添加问题')}
        </Button>
      </div>
      {adding && <AddForm projectId={projectId} onDone={() => setAdding(false)} />}

      {pending_proposals.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">
            {tr('等你确认（')}
            {pending_proposals.length}
            {tr('）')}
            <HelpTip content={HELP.agenda_pending} />
          </h3>
          <ProposalList proposals={pending_proposals} projectId={projectId} />
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center gap-3">
          <h3 className="font-medium">
            {tr('构思必备')}
            <HelpTip content={HELP.agenda_required} />
          </h3>
          <div
            className="h-1.5 w-32 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
            role="progressbar"
            aria-label={tr('构思必备进度')}
            aria-valuenow={r.done}
            aria-valuemax={r.total}
          >
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-xs text-stone-500">
            {r.done}/{r.total}
          </span>
        </div>
        {r.ready && (
          <p className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            {tr('✓ 构思必备项都定下来了，可以在左边点"▶ 整理成大纲"进入下一步。')}
          </p>
        )}
        <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
          {required.map((i) => (
            <AgendaRow key={i.id} item={i} projectId={projectId} />
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-medium">
          {tr('待定问题（')}
          {open.length}
          {tr('）')}
        </h3>
        {open.length === 0 ? (
          <p className="text-xs text-stone-500">{HELP.agenda_empty}</p>
        ) : (
          <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
            {open.map((i) => (
              <AgendaRow key={i.id} item={i} projectId={projectId} />
            ))}
          </ul>
        )}
      </section>

      {later.length > 0 && (
        <section className="space-y-2">
          <div>
            <button
              className="font-medium"
              aria-expanded={showLater}
              onClick={() => setShowLater(!showLater)}
            >
              {showLater ? '▾' : '▸'} {tr('写到时再定（{0}）', later.length)}
            </button>
            <HelpTip content={HELP.agenda_later} />
          </div>
          {showLater && (
            <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {later.map((i) => (
                <AgendaRow key={i.id} item={i} projectId={projectId} />
              ))}
            </ul>
          )}
        </section>
      )}

      {closed.length > 0 && (
        <section className="space-y-2">
          <button className="font-medium" onClick={() => setShowDone(!showDone)}>
            {showDone ? '▾' : '▸'} {tr('已完成（')}
            {closed.length}
            {tr('）')}
          </button>
          {showDone && (
            <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {closed.map((i) => (
                <AgendaRow key={i.id} item={i} projectId={projectId} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function useAgendaMutations(projectId: string, id: string) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
      qc.invalidateQueries({ queryKey: ['agenda-events', projectId, id] }),
    ]);
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  return {
    update: useMutation({
      mutationFn: (patch: AgendaUpdate) => put(`/projects/${projectId}/agenda/${id}`, patch),
      onSuccess: refresh,
      onError,
    }),
    remove: useMutation({
      mutationFn: () => del(`/projects/${projectId}/agenda/${id}`),
      onSuccess: refresh,
      onError,
    }),
  };
}

function AgendaRow({ item, projectId }: { item: AgendaItemDTO; projectId: string }) {
  const { update, remove } = useAgendaMutations(projectId, item.id);
  const [draft, setDraft] = useDraft<string | null>(`${projectId}.decide.${item.id}`, null);
  const [showHistory, setShowHistory] = useState(false);
  const busy = update.isPending || remove.isPending;

  const icon = item.status === 'decided' ? '✓' : item.status === 'dropped' ? '–' : '○';
  return (
    <li className="space-y-1.5 px-3 py-2.5" aria-label={`Q${item.ref_no} ${item.title}`}>
      <div className="flex items-start gap-2">
        <span
          className={cx(
            'mt-0.5 w-4 shrink-0 text-center',
            item.status === 'decided' && 'text-emerald-600',
            item.status === 'dropped' && 'text-stone-400',
            item.status === 'open' && 'text-amber-600',
          )}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="text-xs text-stone-400">Q{item.ref_no}</span>
            <span className={cx('font-medium', item.status === 'dropped' && 'line-through')}>
              {trData(item.title)}
            </span>
            {item.source === 'ai' && (
              <span className="rounded bg-sky-100 px-1 text-[10px] text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                {tr('AI 登记')}
              </span>
            )}
            {item.status === 'dropped' && (
              <span className="text-xs text-stone-400">
                {item.required ? tr('已跳过') : tr('已搁置')}
              </span>
            )}
          </div>
          {item.detail && item.status === 'open' && (
            <p className="text-xs text-stone-500">{trData(item.detail)}</p>
          )}
          {item.status === 'decided' && draft === null && (
            <p className="mt-0.5 whitespace-pre-wrap text-stone-700 dark:text-stone-300">
              {item.resolution}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {item.status === 'open' && draft === null && (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => setDraft('')}
                tip={HELP.agenda_decide}
              >
                {tr('定下来')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => update.mutate({ status: 'dropped' })}
                tip={item.required ? HELP.agenda_skip : HELP.agenda_shelve}
              >
                {item.required ? tr('跳过') : tr('搁置')}
              </Button>
              {!item.required && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    update.mutate({ stage: item.stage === 'writing' ? 'brainstorm' : 'writing' })
                  }
                  tip={item.stage === 'writing' ? HELP.agenda_now : HELP.agenda_to_later}
                >
                  {item.stage === 'writing' ? tr('现在就谈') : tr('写到时再定')}
                </Button>
              )}
              {item.source !== 'default' && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => remove.mutate()}
                  tip={tr('删除这个问题（不留历史）。只是暂时不想讨论的话，用“搁置”。')}
                  aria-label={tr('删除')}
                >
                  ✕
                </Button>
              )}
            </>
          )}
          {item.status === 'decided' && draft === null && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setDraft(item.resolution)}
              tip={tr('修改结论，修改会记入历史。')}
            >
              {tr('修改')}
            </Button>
          )}
          {item.status !== 'open' && draft === null && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => update.mutate({ status: 'open' })}
              tip={HELP.agenda_reopen}
            >
              {tr('重新打开')}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowHistory(!showHistory)}
            tip={tr('这一项的登记、决定、修改记录。')}
          >
            {tr('历史')}
          </Button>
        </div>
      </div>

      {draft !== null && (
        <div className="space-y-1 pl-6">
          <Textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={tr('结论是什么？一两句话就行，之后每次都会发给 AI。')}
            aria-label={tr('Q{0} 的结论', item.ref_no)}
            autoFocus
          />
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="primary"
              disabled={!draft.trim() || busy}
              onClick={() =>
                update.mutate(
                  { status: 'decided', resolution: draft.trim() },
                  { onSuccess: () => setDraft(null) },
                )
              }
            >
              {tr('保存结论')}
            </Button>
            <Button size="sm" onClick={() => setDraft(null)}>
              {tr('取消')}
            </Button>
          </div>
        </div>
      )}

      {showHistory && <History projectId={projectId} id={item.id} />}
    </li>
  );
}

function History({ projectId, id }: { projectId: string; id: string }) {
  const { data = [] } = useQuery({
    queryKey: ['agenda-events', projectId, id],
    queryFn: () => get<AgendaEventDTO[]>(`/projects/${projectId}/agenda/${id}/events`),
  });
  return (
    <ol className="space-y-0.5 border-l border-stone-200 pl-3 text-xs text-stone-500 dark:border-stone-800">
      {data.map((e) => (
        <li key={e.id}>
          <span className="text-stone-400">{fmtTime(e.created_at)}</span> {EVENT_LABEL[e.action]}
          {e.message_id && tr('（来自对话）')}
          {e.note && (
            <span className="text-stone-600 dark:text-stone-400">
              {tr('：')}
              {e.note}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function AddForm({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useDraft(`${projectId}.question.title`, '');
  const [detail, setDetail] = useDraft(`${projectId}.question.detail`, '');
  const close = () => {
    clearDrafts(`${projectId}.question.`);
    onDone();
  };
  const create = useMutation({
    mutationFn: () => post(`/projects/${projectId}/agenda`, { title, detail }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.agenda(projectId) });
      close();
    },
  });
  return (
    <div className="space-y-2 rounded-lg border border-stone-200 p-3 dark:border-stone-800">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={tr('还没定的问题，例如：反派的动机是什么？')}
        aria-label={tr('问题')}
        autoFocus
      />
      <Input
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        placeholder={tr('补充说明（可选）')}
        aria-label={tr('补充说明')}
      />
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="primary"
          disabled={!title.trim() || create.isPending}
          onClick={() => create.mutate()}
        >
          {tr('添加')}
        </Button>
        <Button size="sm" onClick={close}>
          {tr('取消')}
        </Button>
      </div>
    </div>
  );
}
