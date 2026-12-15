import { useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  BibleEntryDTO,
  BibleType,
  ChapterEditPayload,
  FinalizeResultDTO,
  ProposalDTO,
} from '@sw/shared';
import { locateQuote, normalizeBibleType } from '@sw/shared';
import { ChapterDiff } from '../../components/ChapterDiff.tsx';
import { HELP } from '../../help.ts';
import { post } from '../../api.ts';
import { Button, Field, Input, Select, Textarea } from '../../components/ui.tsx';
import { TextDiff } from '../../components/TextDiff.tsx';
import { BIBLE_TYPES } from '../../labels.ts';
import { qk, useContent } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr, trData, trMsg } from '../../i18n';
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
  const edits = proposals.filter((p) => p.kind === 'chapter_edit' && p.status === 'pending');
  const messageId = edits[0]?.message_id;
  return (
    <div className="space-y-2">
      {edits.length > 1 && messageId && (
        <ApplyAllEdits projectId={projectId} messageId={messageId} count={edits.length} />
      )}
      {proposals.map((p) =>
        p.kind === 'chapter_edit' ? (
          <ChapterEditCard key={p.id} p={p} projectId={projectId} />
        ) : p.kind === 'impact_check' ? (
          <ImpactCheckCard key={p.id} p={p} projectId={projectId} />
        ) : p.kind === 'chapter_final' ? (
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
        setError(tr('已定稿，但摘要生成失败：{0}', trMsg(r.finalize.error ?? '')));
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
        qc.invalidateQueries({ queryKey: qk.bible(projectId) }),
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: ['summary', projectId] }),
        qc.invalidateQueries({ queryKey: qk.agenda(projectId) }),
        qc.invalidateQueries({ queryKey: ['content', projectId] }),
        qc.invalidateQueries({ queryKey: ['versions', projectId] }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
}

/** 应用之后打开那一章，让作者看到改动 */
function useShowChapter() {
  const setChapter = useUI((s) => s.setChapter);
  const setTab = useUI((s) => s.setTab);
  return (chapterId: string) => {
    setChapter(chapterId);
    setTab('text');
  };
}

/** 一次应用这条回复里的全部修改（合成一个版本） */
function ApplyAllEdits({
  projectId,
  messageId,
  count,
}: {
  projectId: string;
  messageId: string;
  count: number;
}) {
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);
  const setNotice = useUI((s) => s.setNotice);
  const show = useShowChapter();
  const apply = useMutation({
    mutationFn: () =>
      post<{ applied: string[]; failed: string[]; proposals: ProposalDTO[] }>(
        `/projects/${projectId}/messages/${messageId}/apply-edits`,
      ),
    onSuccess: (r) => {
      const cid = String(r.proposals[0]?.payload.chapter_id ?? '');
      if (cid) show(cid);
      if (r.failed.length)
        setNotice({
          text: tr(
            '应用了 {0} 处修改；{1} 处在正文里找不到原文（可能已经改过），没有应用。',
            r.applied.length,
            r.failed.length,
          ),
        });
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: ['content', projectId] }),
        qc.invalidateQueries({ queryKey: ['versions', projectId] }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  return (
    <div className="flex items-center gap-2 text-xs">
      <Button
        size="sm"
        variant="primary"
        disabled={apply.isPending}
        onClick={() => apply.mutate()}
        tip={HELP.edit_apply_all}
      >
        {tr('全部应用到正文（')}
        {count} {tr('处）')}
      </Button>
    </div>
  );
}

/** 对话中提议的正文修改：局部修改显示前后对比；整章改写显示全章对比 */
function ChapterEditCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const show = useShowChapter();
  const e = p.payload as unknown as ChapterEditPayload;
  const { data: current } = useContent(projectId, e.chapter_id);
  const [open, setOpen] = useState(false);
  const missing = !!e.quote && !!current && !locateQuote(current.content, e.quote);
  return (
    <Shell
      title={e.rewrite ? tr('✏️ 整章改写') : tr('✏️ 修改正文')}
      footer={
        p.status === 'accepted' ? (
          <>
            {done(tr('已应用到正文'))}
            <Button size="sm" variant="ghost" onClick={() => show(e.chapter_id)}>
              {tr('查看')}
            </Button>
          </>
        ) : p.status === 'rejected' ? (
          ignored
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={resolve.isPending}
              onClick={() =>
                resolve.mutate({ action: 'accept' }, { onSuccess: () => show(e.chapter_id) })
              }
              tip={HELP.edit_apply}
            >
              {tr('应用到正文')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
            >
              {tr('不要')}
            </Button>
            {missing && (
              <span className="text-xs text-amber-700">
                {tr('正文里找不到这段原文了，可能已经改过')}
              </span>
            )}
          </>
        )
      }
    >
      {e.note && <p className="text-xs text-stone-500">{e.note}</p>}
      {e.rewrite ? (
        <>
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>
            {open ? tr('收起对比') : tr('展开和现在正文的对比')}
          </Button>
          {open && current && (
            <div className="max-h-96 overflow-y-auto">
              <ChapterDiff before={current.content} after={e.rewrite} />
            </div>
          )}
        </>
      ) : (
        <TextDiff before={e.quote ?? ''} after={e.replacement ?? ''} />
      )}
    </Shell>
  );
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
const ignored = <span className="text-xs text-stone-400">{tr('已忽略')}</span>;

function BibleProposalCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const openBibleEntry = useUI((s) => s.openBibleEntry);
  const [editing, setEditing] = useDraft<Payload | null>(`${projectId}.proposal.${p.id}`, null);
  const data = p.payload as Payload;
  const t = p.target;
  const name = data.name ?? t?.name ?? tr('（未命名）');
  const type: BibleType = data.type ?? t?.type ?? 'other';
  const icon = BIBLE_TYPES[type]?.icon ?? '📄';
  const verb =
    p.op === 'add' ? tr('＋ 新设定') : p.op === 'update' ? tr('✎ 修改设定') : tr('－ 删除设定');

  const footer =
    p.status === 'accepted' ? (
      <>
        {done(
          p.op === 'delete' ? tr('已删除') : p.op === 'add' ? tr('已加入设定集') : tr('已更新设定'),
        )}
        {p.op !== 'delete' && t && (
          <Button size="sm" variant="ghost" onClick={() => openBibleEntry(t.id)}>
            {tr('查看')}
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
          {tr('保存并接受')}
        </Button>
        <Button size="sm" onClick={() => setEditing(null)}>
          {tr('取消')}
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
          {tr('接受')}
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
            {tr('修改后接受')}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ action: 'reject' })}
        >
          {tr('忽略')}
        </Button>
      </>
    );

  return (
    <Shell
      title={
        <>
          {verb}
          {tr('：')}
          {icon} {name}
          <span className="ml-1 font-normal text-stone-500">
            {tr('（')}
            {BIBLE_TYPES[type]?.label}
            {tr('）')}
          </span>
        </>
      }
      footer={footer}
    >
      {p.reason && (
        <p className="text-xs text-stone-500">
          {tr('理由：')}
          {p.reason}
        </p>
      )}
      {editing ? (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <Field label={tr('名称')}>
              <Input
                value={editing.name ?? ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </Field>
            <Field label={tr('类型')}>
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
          <Field label={tr('关键词（逗号分隔）')}>
            <Input
              value={(editing.keys ?? []).join(tr('，'))}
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
          <Field label={tr('内容')}>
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
            <p className="text-xs text-stone-500">
              {tr('关键词：')}
              {data.keys.join(tr('、'))}
            </p>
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
        {tr('名称：')}
        {target.name} → {data.name}
      </p>,
    );
  if (data.type !== undefined && data.type !== target.type)
    rows.push(
      <p key="t" className="text-xs">
        {tr('类型：')}
        {BIBLE_TYPES[target.type].label} → {BIBLE_TYPES[data.type].label}
      </p>,
    );
  if (data.keys !== undefined && data.keys.join() !== target.keys.join())
    rows.push(
      <p key="k" className="text-xs">
        {tr('关键词：')}
        {target.keys.join(tr('、')) || tr('（无）')} → {data.keys.join(tr('、'))}
      </p>,
    );
  if (data.content !== undefined && data.content !== target.content)
    rows.push(<TextDiff key="c" before={target.content} after={data.content} />);
  return rows.length ? (
    <>{rows}</>
  ) : (
    <p className="text-xs text-stone-500">{tr('与当前设定相同')}</p>
  );
}

function FinalizeCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const label = String(p.payload.chapter_label ?? tr('这一章'));
  return (
    <Shell
      title={tr('✔ 定稿建议')}
      footer={
        p.status === 'accepted' ? (
          done(tr('已定稿，摘要已更新'))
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
              {resolve.isPending ? tr('正在生成摘要…') : tr('定稿并生成摘要')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
            >
              {tr('暂不')}
            </Button>
          </>
        )
      }
    >
      <p>
        {label}
        {tr('还没有定稿。定稿后会生成本章摘要，供后面的章节参考；之后仍可以继续修改。')}
      </p>
    </Shell>
  );
}

/** "改好了"：前文有还没检查的修改，确认后检查对后文的影响（FR-9a） */
function ImpactCheckCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const label = String(p.payload.chapter_label ?? tr('前面的章节'));
  const goTimeline = () => useUI.getState().setTab('timeline');
  return (
    <Shell
      title={tr('🔍 检查修改对后文的影响')}
      footer={
        p.status === 'accepted' ? (
          <>
            {done(tr('已检查'))}
            <Button size="sm" variant="ghost" onClick={goTimeline}>
              {tr('去时间线看结果')}
            </Button>
          </>
        ) : p.status === 'rejected' ? (
          ignored
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={resolve.isPending}
              onClick={() =>
                resolve.mutate(
                  { action: 'accept' },
                  {
                    onSuccess: (r) => {
                      const im = (r as { impact?: { changes: unknown[]; conflicts: unknown[] } })
                        .impact;
                      if (!im) return;
                      useUI.getState().setNotice({
                        text: !im.changes.length
                          ? tr('{0}的修改没有改变故事事实，不影响后文。', label)
                          : im.conflicts.length
                            ? tr(
                                '{0}的修改改变了 {1} 处事实，后文有 {2} 处可能对不上。',
                                label,
                                im.changes.length,
                                im.conflicts.length,
                              )
                            : tr(
                                '{0}的修改改变了 {1} 处事实，后文没发现对不上的地方。',
                                label,
                                im.changes.length,
                              ),
                        actions: im.conflicts.length ? ['timeline'] : [],
                      });
                    },
                  },
                )
              }
              tip={HELP.impact_card}
            >
              {resolve.isPending ? tr('AI 正在检查…') : tr('检查影响')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
            >
              {tr('暂不')}
            </Button>
          </>
        )
      }
    >
      <p>
        {label}
        {tr('改过，而后面已经写了别的章节。要检查这次修改和后面的内容有没有对不上的地方吗？')}
      </p>
    </Shell>
  );
}

/** 待定问题有了结论：确认（可先修改结论）后关闭这一项 */
function AgendaResolveCard({ p, projectId }: { p: ProposalDTO; projectId: string }) {
  const resolve = useResolve(projectId, p.id);
  const setTab = useUI((s) => s.setTab);
  const [draft, setDraft] = useDraft<string | null>(`${projectId}.proposal.${p.id}`, null);
  const resolution = String(p.payload.resolution ?? '');
  return (
    <Shell
      title={tr(
        '✔ 可以定下：Q{0} {1}',
        String(p.payload.ref_no ?? ''),
        trData(String(p.payload.title ?? '')),
      )}
      footer={
        p.status === 'accepted' ? (
          <>
            {done(tr('已定下，记入待办历史'))}
            <Button size="sm" variant="ghost" onClick={() => setTab('agenda')}>
              {tr('查看待办')}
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
              {tr('确认这个结论')}
            </Button>
            <Button size="sm" onClick={() => setDraft(null)}>
              {tr('取消')}
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'accept' })}
              tip={tr('把这个问题标记为已决定，结论会在之后每次对话和写作时发给 AI。')}
            >
              {tr('就这么定')}
            </Button>
            <Button size="sm" onClick={() => setDraft(resolution)}>
              {tr('改一下再定')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ action: 'reject' })}
              tip={tr('问题保持待定，之后可以继续讨论。')}
            >
              {tr('还没定')}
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
      title={tr('提议（{0}）', p.kind)}
      footer={
        p.status === 'pending' ? (
          <>
            <span className="text-xs text-stone-500">
              {tr('这类提议暂不支持自动应用，可以手动参考。')}
            </span>
            <Button size="sm" variant="ghost" onClick={() => resolve.mutate({ action: 'reject' })}>
              {tr('忽略')}
            </Button>
          </>
        ) : (
          ignored
        )
      }
    >
      {p.reason && (
        <p className="text-xs text-stone-500">
          {tr('理由：')}
          {p.reason}
        </p>
      )}
      <pre className="text-xs whitespace-pre-wrap">{JSON.stringify(p.payload, null, 2)}</pre>
    </Shell>
  );
}
