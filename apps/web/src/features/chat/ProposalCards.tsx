import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BibleEntryDTO, BibleType, FinalizeResultDTO, ProposalDTO } from '@sw/shared';
import { normalizeBibleType } from '@sw/shared';
import { post } from '../../api.ts';
import { Button, Field, Input, Select, Textarea } from '../../components/ui.tsx';
import { TextDiff } from '../../components/TextDiff.tsx';
import { BIBLE_TYPES } from '../../labels.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

type Payload = Partial<
  Pick<
    BibleEntryDTO,
    'type' | 'name' | 'keys' | 'content' | 'secondary_keys' | 'constant' | 'notes'
  >
>;

export function ProposalList({
  proposals,
  projectId,
}: {
  proposals: ProposalDTO[];
  projectId: string;
}) {
  return (
    <div className="space-y-2">
      {proposals.map((p) =>
        p.kind === 'chapter_final' ? (
          <FinalizeCard key={p.id} p={p} projectId={projectId} />
        ) : p.kind === 'bible' ? (
          <BibleProposalCard key={p.id} p={p} projectId={projectId} />
        ) : p.kind === 'agenda' ? (
          <AgendaResolveCard key={p.id} p={p} projectId={projectId} />
        ) : (
          <OtherProposalCard key={p.id} p={p} projectId={projectId} />
        ),
      )}
    </div>
  );
}

function useResolve(projectId: string, id: string) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  return useMutation({
    mutationFn: ({
      action,
      payload,
    }: {
      action: 'accept' | 'reject';
      payload?: Payload | { resolution: string };
    }) =>
      post<{ proposal: ProposalDTO; finalize?: FinalizeResultDTO }>(
        `/projects/${projectId}/proposals/${id}/${action}`,
        payload ? { payload } : {},
      ),
    onSuccess: (r) => {
      if (r.finalize?.summary_status === 'error')
        setError(`已定稿，但摘要生成失败：${r.finalize.error ?? ''}`);
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
        qc.invalidateQueries({ queryKey: qk.bible(projectId) }),
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: ['summary', projectId] }),
        qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}

function Shell({
  title,
  children,
  footer,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-sky-300 bg-white dark:border-sky-800 dark:bg-stone-900">
      <div className="border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium dark:border-sky-900 dark:bg-sky-950">
        {title}
      </div>
      {children && <div className="space-y-1 px-3 py-2 text-sm">{children}</div>}
      <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 px-3 py-2 dark:border-stone-800">
        {footer}
      </div>
    </div>
  );
}

const done = (text: string) => <span className="text-xs text-emerald-600">✓ {text}</span>;
const ignored = <span className="text-xs text-stone-400">已忽略</span>;

function BibleProposalCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const openBibleEntry = useUI((s) => s.openBibleEntry);
  const [editing, setEditing] = useState<Payload | null>(null);
  const data = p.payload as Payload;
  const t = p.target;
  const name = data.name ?? t?.name ?? '（未命名）';
  const type: BibleType = data.type ?? t?.type ?? 'other';
  const icon = BIBLE_TYPES[type]?.icon ?? '📄';
  const verb = p.op === 'add' ? '＋ 新设定' : p.op === 'update' ? '✎ 修改设定' : '－ 删除设定';

  const footer =
    p.status === 'accepted' ? (
      <>
        {done(p.op === 'delete' ? '已删除' : p.op === 'add' ? '已加入设定集' : '已更新设定')}
        {p.op !== 'delete' && t && (
          <Button size="sm" variant="ghost" onClick={() => openBibleEntry(t.id)}>
            查看
          </Button>
        )}
      </>
    ) : p.status === 'rejected' ? (
      ignored
    ) : editing ? (
      <>
        <Button
          size="sm"
          variant="primary"
          disabled={resolve.isPending || !editing.name?.trim()}
          onClick={() => resolve.mutate({ action: 'accept', payload: editing })}
        >
          保存并接受
        </Button>
        <Button size="sm" onClick={() => setEditing(null)}>
          取消
        </Button>
      </>
    ) : (
      <>
        <Button
          size="sm"
          variant="primary"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ action: 'accept' })}
        >
          接受
        </Button>
        {p.op !== 'delete' && (
          <Button
            size="sm"
            disabled={resolve.isPending}
            onClick={() =>
              setEditing({
                type,
                name,
                keys: data.keys ?? t?.keys ?? [name],
                content: data.content ?? t?.content ?? '',
              })
            }
          >
            修改后接受
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ action: 'reject' })}
        >
          忽略
        </Button>
      </>
    );

  return (
    <Shell
      title={
        <>
          {verb}：{icon} {name}
          <span className="ml-1 font-normal text-stone-500">（{BIBLE_TYPES[type]?.label}）</span>
        </>
      }
      footer={footer}
    >
      {p.reason && <p className="text-xs text-stone-500">理由：{p.reason}</p>}
      {editing ? (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <Field label="名称">
              <Input
                value={editing.name ?? ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </Field>
            <Field label="类型">
              <Select
                value={editing.type}
                onChange={(e) =>
                  setEditing({ ...editing, type: normalizeBibleType(e.target.value) })
                }
              >
                {Object.entries(BIBLE_TYPES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="关键词（逗号分隔）">
            <Input
              value={(editing.keys ?? []).join('，')}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  keys: e.target.value
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
          <Field label="内容">
            <Textarea
              rows={5}
              value={editing.content ?? ''}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
            />
          </Field>
        </div>
      ) : p.op === 'add' ? (
        <>
          {data.keys && data.keys.length > 0 && (
            <p className="text-xs text-stone-500">关键词：{data.keys.join('、')}</p>
          )}
          {data.content && <p className="whitespace-pre-wrap">{data.content}</p>}
        </>
      ) : p.op === 'update' && t ? (
        <UpdateDiff target={t} data={data} live={p.status === 'pending'} />
      ) : p.op === 'delete' && t ? (
        <p className="text-stone-500 line-through">{t.content}</p>
      ) : null}
    </Shell>
  );
}

/** 修改提议：逐字段对比（已处理的提议只显示提议内容，因为当前条目可能已变化） */
function UpdateDiff({
  target,
  data,
  live,
}: {
  target: BibleEntryDTO;
  data: Payload;
  live: boolean;
}) {
  if (!live) return data.content ? <p className="whitespace-pre-wrap">{data.content}</p> : null;
  const rows: React.ReactNode[] = [];
  if (data.name !== undefined && data.name !== target.name)
    rows.push(
      <p key="n" className="text-xs">
        名称：{target.name} → {data.name}
      </p>,
    );
  if (data.type !== undefined && data.type !== target.type)
    rows.push(
      <p key="t" className="text-xs">
        类型：{BIBLE_TYPES[target.type].label} → {BIBLE_TYPES[data.type].label}
      </p>,
    );
  if (data.keys !== undefined && data.keys.join() !== target.keys.join())
    rows.push(
      <p key="k" className="text-xs">
        关键词：{target.keys.join('、') || '（无）'} → {data.keys.join('、')}
      </p>,
    );
  if (data.content !== undefined && data.content !== target.content)
    rows.push(<TextDiff key="c" before={target.content} after={data.content} />);
  return rows.length ? <>{rows}</> : <p className="text-xs text-stone-500">与当前设定相同</p>;
}

function FinalizeCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const label = String(p.payload.chapter_label ?? '这一章');
  return (
    <Shell
      title="✔ 定稿建议"
      footer={
        p.status === 'accepted' ? (
          done('已定稿，摘要已更新')
        ) : p.status === 'rejected' ? (
          ignored
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'accept' })}
            >
              {resolve.isPending ? '正在生成摘要…' : '定稿并生成摘要'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
            >
              暂不
            </Button>
          </>
        )
      }
    >
      <p>{label}还没有定稿。定稿后会生成本章摘要，供后面的章节参考；之后仍可以继续修改。</p>
    </Shell>
  );
}

/** 待定问题有了结论：确认（可先修改结论）后关闭这一项 */
function AgendaResolveCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const setTab = useUI((s) => s.setTab);
  const [draft, setDraft] = useState<string | null>(null);
  const resolution = String(p.payload.resolution ?? '');
  return (
    <Shell
      title={`✔ 可以定下：Q${String(p.payload.ref_no ?? '')} ${String(p.payload.title ?? '')}`}
      footer={
        p.status === 'accepted' ? (
          <>
            {done('已定下，记入待办历史')}
            <Button size="sm" variant="ghost" onClick={() => setTab('agenda')}>
              查看待办
            </Button>
          </>
        ) : p.status === 'rejected' ? (
          ignored
        ) : draft !== null ? (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={!draft.trim() || resolve.isPending}
              onClick={() => resolve.mutate({ action: 'accept', payload: { resolution: draft } })}
            >
              确认这个结论
            </Button>
            <Button size="sm" onClick={() => setDraft(null)}>
              取消
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'accept' })}
              tip="把这个问题标记为已决定，结论会在之后每次对话和写作时发给 AI。"
            >
              就这么定
            </Button>
            <Button size="sm" onClick={() => setDraft(resolution)}>
              改一下再定
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
              tip="问题保持待定，之后可以继续讨论。"
            >
              还没定
            </Button>
          </>
        )
      }
    >
      {draft !== null ? (
        <Textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
      ) : (
        <p>{resolution}</p>
      )}
    </Shell>
  );
}

function OtherProposalCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  return (
    <Shell
      title={`提议（${p.kind}）`}
      footer={
        p.status === 'pending' ? (
          <>
            <span className="text-xs text-stone-500">这类提议暂不支持自动应用，可以手动参考。</span>
            <Button size="sm" variant="ghost" onClick={() => resolve.mutate({ action: 'reject' })}>
              忽略
            </Button>
          </>
        ) : (
          ignored
        )
      }
    >
      {p.reason && <p className="text-xs text-stone-500">理由：{p.reason}</p>}
      <pre className="text-xs whitespace-pre-wrap">{JSON.stringify(p.payload, null, 2)}</pre>
    </Shell>
  );
}
