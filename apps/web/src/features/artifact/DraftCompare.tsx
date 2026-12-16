import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChapterDraftDTO, ChapterVersionDTO } from '@sw/shared';
import { get, post, put } from '../../api.ts';
import { ChapterDiff } from '../../components/ChapterDiff.tsx';
import { Button, Dialog, Input, Select, cx } from '../../components/ui.tsx';
import { useDraft } from '../../drafts.ts';
import { HELP } from '../../help.ts';
import { qk, useChapters, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { useUnit, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';

/** 放在 versions 键下面：正文有新版本时一起刷新 */
const draftsKey = (pid: string, cid: string) => [...qk.versions(pid, cid), 'drafts'] as const;

export const useDrafts = (pid: string, cid: string | null) =>
  useQuery({
    queryKey: draftsKey(pid, cid ?? ''),
    queryFn: () => get<ChapterDraftDTO[]>(`/projects/${pid}/chapters/${cid}/drafts`),
    enabled: !!cid,
  });

const nameOf = (d: ChapterDraftDTO) =>
  d.name ? tr('第{0}稿 · {1}', d.no, d.name) : tr('第{0}稿', d.no);

/** 聊天里"已写入正文"旁边的入口：有两稿以上才出现 */
export function CompareLink({ projectId, chapterId }: { projectId: string; chapterId: string }) {
  const { data: drafts = [] } = useDrafts(projectId, chapterId);
  if (drafts.length < 2) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      tip={HELP.drafts}
      onClick={() => {
        const ui = useUI.getState();
        ui.setChapter(chapterId);
        ui.setTab('text');
        ui.setCompare(chapterId);
      }}
    >
      {tr('📑 对比各稿')}
    </Button>
  );
}

/** 同一章的几稿并排对比，选一稿用；没选的都留着 */
export function DraftCompare({
  projectId,
  chapterId,
  onClose,
}: {
  projectId: string;
  chapterId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const turn = useTurn(projectId);
  const streaming = useUI((s) => s.streaming);
  const { data: chapters = [] } = useChapters(projectId);
  const { data: drafts = [], error: loadError } = useDrafts(projectId, chapterId);
  const [picked, setPicked] = useState<[string | null, string | null]>([null, null]);
  const [view, setView] = useState<'side' | 'diff'>('side');
  const [together, setTogether] = useState(true);
  const [request, setRequest] = useDraft(`${projectId}.redraft.${chapterId}`, '');
  const base = `/projects/${projectId}/chapters/${chapterId}`;

  // 默认：右边是正在用的这一稿，左边是另外最新的一稿
  const find = (id: string | null) => drafts.find((d) => d.id === id);
  const right = find(picked[1]) ?? drafts.find((d) => d.current) ?? drafts.at(-1);
  const left =
    find(picked[0]) ?? [...drafts].reverse().find((d) => d.id !== right?.id) ?? undefined;
  const leftText = useDraftText(base, left);
  const rightText = useDraftText(base, right);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.content(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
      qc.invalidateQueries({ queryKey: qk.summary(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.branches(projectId) }),
      qc.invalidateQueries({ queryKey: ['impact', projectId] }),
    ]);
  const use = useMutation({
    mutationFn: (d: ChapterDraftDTO) => post<ChapterVersionDTO>(`${base}/drafts/${d.id}/use`),
    onMutate: () => setPicked([left?.id ?? null, right?.id ?? null]),
    onSuccess: (v) => {
      qc.setQueryData(qk.content(projectId, chapterId), v);
      return refresh();
    },
  });
  const copy = useMutation({
    mutationFn: () => post(`${base}/drafts`),
    onSuccess: async () => {
      setPicked([null, null]);
      await refresh();
    },
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      put<ChapterDraftDTO[]>(`${base}/drafts/${id}`, { name }),
    onSuccess: (list) => qc.setQueryData(draftsKey(projectId, chapterId), list),
  });
  const error = loadError ?? use.error ?? copy.error ?? rename.error;
  const busy = !!streaming || use.isPending || copy.isPending;

  const rewrite = () => {
    const input = request.trim();
    setRequest('');
    onClose();
    void turn({ mode: 'write', write_action: 'direct', input, chapter_id: chapterId }).then(
      (ok) => ok || setRequest(input),
    );
  };

  // 一起滚动：两边长短不同，按比例对齐
  const cols = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)] as const;
  const leader = useRef<{ side: 0 | 1; until: number }>({ side: 0, until: 0 });
  const onScroll = (side: 0 | 1, now: number) => {
    if (!together || (leader.current.side !== side && now < leader.current.until)) return;
    leader.current = { side, until: now + 120 };
    const a = cols[side].current;
    const b = cols[side ? 0 : 1].current;
    if (!a || !b) return;
    const range = a.scrollHeight - a.clientHeight;
    b.scrollTop = range > 0 ? (a.scrollTop / range) * (b.scrollHeight - b.clientHeight) : 0;
  };

  const no = chapters.findIndex((c) => c.id === chapterId) + 1;
  const column = (side: 0 | 1, d: ChapterDraftDTO | undefined, text: string | undefined) =>
    d && (
      <DraftColumn
        key={side}
        label={side ? tr('右边看哪一稿') : tr('左边看哪一稿')}
        projectId={projectId}
        drafts={drafts}
        draft={d}
        text={view === 'side' ? text : null}
        busy={busy}
        scrollRef={cols[side]}
        onScroll={(t) => onScroll(side, t)}
        onPick={(id) => {
          const next: [string | null, string | null] = [left?.id ?? null, right?.id ?? null];
          // 选了另一边那稿：两边对调
          if (next[side ? 0 : 1] === id) next[side ? 0 : 1] = next[side];
          next[side] = id;
          setPicked(next);
        }}
        onUse={() => use.mutate(d)}
        onRename={(name) => rename.mutate({ id: d.id, name })}
      />
    );

  return (
    <Dialog open full onClose={onClose} title={tr('第{0}章的各稿', no)}>
      <div className="flex h-full flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-stone-500">
            {drafts.length > 1
              ? tr('共 {0} 稿。选一稿用在正文里，其他的都留着，随时能换回来。', drafts.length)
              : tr('现在只有一稿。在下面写上想怎么改，让 AI 另写一稿，就能并排比较。')}
          </p>
          {drafts.length > 1 && (
            <>
              <div
                role="radiogroup"
                aria-label={tr('对比方式')}
                className="flex overflow-hidden rounded-md border border-stone-300 text-xs dark:border-stone-700"
              >
                {(
                  [
                    ['side', tr('并排看')],
                    ['diff', tr('标出不同')],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    role="radio"
                    aria-checked={view === k}
                    onClick={() => setView(k)}
                    className={cx(
                      'px-2.5 py-1',
                      view === k && 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {view === 'side' && (
                <label className="flex items-center gap-1 text-xs text-stone-500">
                  <input
                    type="checkbox"
                    checked={together}
                    onChange={(e) => setTogether(e.target.checked)}
                  />
                  {tr('两边一起滚动')}
                </label>
              )}
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || !drafts.length}
            tip={HELP.draft_copy}
            onClick={() => copy.mutate()}
          >
            {tr('⧉ 复制成新的一稿')}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-red-600 dark:text-red-400">
            {error.message}
          </p>
        )}

        <div
          className={cx(
            'grid gap-4',
            view === 'side' && 'min-h-0 flex-1 auto-rows-[minmax(0,1fr)]',
            left && 'md:grid-cols-2',
          )}
        >
          {column(0, left, leftText)}
          {column(1, right, rightText)}
        </div>
        {view === 'diff' && left && right && (
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-950">
            {leftText !== undefined && rightText !== undefined ? (
              <>
                <p className="mb-1 text-xs text-stone-500">
                  {tr(
                    '删除线是左边（{0}）才有的，绿色是右边（{1}）才有的。两稿写法差很多时，并排看更清楚。',
                    nameOf(left),
                    nameOf(right),
                  )}
                </p>
                <ChapterDiff before={leftText} after={rightText} />
              </>
            ) : (
              <p className="text-stone-500">{tr('载入中…')}</p>
            )}
          </div>
        )}

        <form
          className="flex items-center gap-2 border-t border-stone-200 pt-3 dark:border-stone-800"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) rewrite();
          }}
        >
          <Input
            aria-label={tr('这一稿想怎么写')}
            placeholder={tr('这一稿想怎么写，比如"换成第一人称，对话保留"（可以不填）')}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
          <Button
            type="submit"
            variant="primary"
            className="shrink-0"
            disabled={busy}
            tip={HELP.draft_more}
          >
            {tr('✍ 再写一稿')}
          </Button>
        </form>
      </div>
    </Dialog>
  );
}

function useDraftText(base: string, d: ChapterDraftDTO | undefined): string | undefined {
  const { data } = useQuery({
    // 手动修改会原地更新同一个版本，所以带上修改时间
    queryKey: ['version', d?.version_id, d?.updated_at],
    queryFn: () => get<ChapterVersionDTO>(`${base}/versions/${d!.version_id}`),
    enabled: !!d,
    staleTime: Infinity,
  });
  return data?.content;
}

function DraftColumn({
  label,
  projectId,
  drafts,
  draft,
  text,
  busy,
  scrollRef,
  onScroll,
  onPick,
  onUse,
  onRename,
}: {
  label: string;
  projectId: string;
  drafts: ChapterDraftDTO[];
  draft: ChapterDraftDTO;
  /** null = 不显示正文（"标出不同"时） */
  text: string | null | undefined;
  busy: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: (time: number) => void;
  onPick: (id: string) => void;
  onUse: () => void;
  onRename: (name: string) => void;
}) {
  const unit = useUnit(projectId);
  const [name, setName] = useState<string | null>(null);
  const saveName = () => {
    if (name !== null && name.trim() !== draft.name) onRename(name);
    setName(null);
  };
  return (
    <section aria-label={nameOf(draft)} className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {name === null ? (
          <>
            <Select
              aria-label={label}
              className="!w-auto min-w-0 flex-1"
              value={draft.id}
              onChange={(e) => onPick(e.target.value)}
            >
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {nameOf(d)}
                  {tr('（{0}）', withUnit(d.word_count, unit))}
                  {d.current && tr(' · 正在用')}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="ghost"
              tip={HELP.draft_name}
              onClick={() => setName(draft.name)}
            >
              {tr('✎ 起名')}
            </Button>
          </>
        ) : (
          <Input
            autoFocus
            className="!w-auto min-w-0 flex-1"
            aria-label={tr('这一稿的名字')}
            placeholder={tr('比如：第一人称版')}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveName();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setName(null);
              }
            }}
          />
        )}
        {draft.current ? (
          <span className="rounded bg-emerald-100 px-2 py-1 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
            {tr('✓ 正文正在用')}
          </span>
        ) : (
          <Button size="sm" variant="primary" disabled={busy} tip={HELP.draft_use} onClick={onUse}>
            {tr('用这一稿')}
          </Button>
        )}
      </div>
      <p className="min-h-4 truncate text-xs text-stone-500" title={draft.request || undefined}>
        {draft.incomplete && (
          <span className="text-amber-700 dark:text-amber-400">
            {tr('⚠ 写到一半中断了，不完整。')}
          </span>
        )}
        {draft.request && tr('当时的要求：{0}', draft.request)}
      </p>
      {text !== null && (
        <div
          ref={scrollRef}
          onScroll={(e) => onScroll(e.timeStamp)}
          data-scroll-main
          className="prose-story min-h-0 flex-1 overflow-y-auto rounded-lg border border-stone-200 bg-white px-6 py-4 whitespace-pre-wrap dark:border-stone-800 dark:bg-stone-950"
        >
          {text === undefined
            ? tr('载入中…')
            : text
                .split(/\n+/)
                .filter((p) => p.trim())
                .map((p, i) => <p key={i}>{p}</p>)}
        </div>
      )}
    </section>
  );
}
