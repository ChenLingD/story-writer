import { useDraft } from '../../drafts.ts';
import { useState } from 'react';
import type { Beat, ChapterDTO } from '@sw/shared';
import { Button, Textarea, cx } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { paceLabel } from '../../labels.ts';
import { useBeats, useProject, useSaveBeats, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
/** 正文上方的节拍规划区：编辑、确认、开始写作（PRD FR-3） */
export function BeatsPanel({
  projectId,
  chapter,
  chapterNo,
  hasContent,
}: {
  projectId: string;
  chapter: ChapterDTO;
  chapterNo: number;
  hasContent: boolean;
}) {
  const { data: plan } = useBeats(projectId, chapter.id);
  const { data: project } = useProject(projectId);
  const saveBeats = useSaveBeats(projectId, chapter.id);
  const turn = useTurn(projectId);
  const streaming = useUI((s) => s.streaming);
  // draft 为 null 时显示服务器上的节拍；有本地修改时显示 draft
  const [draft, setDraft] = useDraft<Beat[] | null>(`${projectId}.beats.${chapter.id}`, null);
  const [open, setOpen] = useState<boolean | null>(null);
  const beats = draft ?? plan?.beats ?? [];
  const dirty = draft !== null;
  const setBeats = (fn: (bs: Beat[]) => Beat[]) => setDraft(fn(beats));

  const pace = chapter.pace ?? project?.default_pace ?? 'quick';
  const needsBeats = pace === 'planned';
  const expanded = open ?? (!hasContent || !plan?.confirmed);

  const update = (i: number, patch: Partial<Beat>) => {
    setBeats((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  };
  const move = (i: number, d: -1 | 1) => {
    setBeats((bs) => {
      const next = [...bs];
      const [x] = next.splice(i, 1);
      next.splice(i + d, 0, x!);
      return next;
    });
  };

  const persist = async (confirmed: boolean) => {
    const cleaned = beats.filter((b) => b.text.trim());
    await saveBeats.mutateAsync({ beats: cleaned, confirmed });
    setDraft(null);
  };

  const confirmAndWrite = async () => {
    await persist(true);
    void turn({ mode: 'write', input: '', chapter_id: chapter.id });
  };

  const planWithAI = () => {
    void turn({ mode: 'beats', input: '', chapter_id: chapter.id });
  };

  const busy = !!streaming || saveBeats.isPending;

  // 直接写、也没列过节拍：不占地方（想列时从"更多操作"里规划）
  if (pace === 'quick' && !beats.length && !dirty) return null;

  return (
    <div className="border-b border-stone-200 bg-stone-100/60 px-6 py-3 text-sm dark:border-stone-800 dark:bg-stone-900/40">
      <button
        className="flex w-full items-center gap-2 text-left"
        onClick={() => setOpen(!expanded)}
      >
        <span className="text-xs">{expanded ? '▾' : '▸'}</span>
        <span className="font-medium">
          {tr('第')}
          {chapterNo}
          {tr('章节拍')}
          <HelpTip content={HELP.beats} />
        </span>
        <span
          className={cx(
            'rounded px-1.5 text-xs',
            plan?.confirmed
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300'
              : 'bg-stone-200 text-stone-600 dark:bg-stone-800',
          )}
        >
          {plan?.confirmed ? tr('已确认') : beats.length ? tr('未确认') : tr('未规划')}
        </span>
        <span className="text-xs text-stone-500">
          {tr('节奏：')}
          {paceLabel(pace)}
        </span>
        {dirty && <span className="text-xs text-amber-600">{tr('有未保存的修改')}</span>}
      </button>

      {expanded && (
        <div className="mt-3 space-y-2">
          {!needsBeats && (
            <p className="text-xs text-stone-500">
              {tr(
                '当前节奏不要求节拍，可以直接在左边"更多操作"里选"写本章"。节拍仍然可以写，写作时会作为参考。',
              )}
            </p>
          )}
          {beats.length === 0 && (
            <p className="text-xs text-stone-500">
              {tr(
                '节拍就是这一章依次发生的几件事。先列出来，你能提前看到 AI 打算怎么写；不想列也可以跳过，直接写正文。',
              )}
            </p>
          )}
          <ol className="space-y-2">
            {beats.map((b, i) => (
              <li key={b.id ?? i} className="flex items-start gap-2">
                <span className="mt-1.5 w-5 shrink-0 text-right text-xs text-stone-400">
                  {i + 1}.
                </span>
                <div className="flex-1 space-y-1">
                  <Textarea
                    rows={1}
                    value={b.text}
                    onChange={(e) => update(i, { text: e.target.value })}
                    placeholder={tr('这个场景发生什么')}
                  />
                  <input
                    value={b.notes}
                    onChange={(e) => update(i, { notes: e.target.value })}
                    placeholder={tr('备注（可选）：氛围、视角、要埋的伏笔…')}
                    className="w-full bg-transparent px-1 text-xs text-stone-500 outline-none"
                  />
                </div>
                <div className="flex flex-col text-xs text-stone-400">
                  <button
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    className="disabled:opacity-30"
                    aria-label={tr('上移')}
                  >
                    ▲
                  </button>
                  <button
                    disabled={i === beats.length - 1}
                    onClick={() => move(i, 1)}
                    className="disabled:opacity-30"
                    aria-label={tr('下移')}
                  >
                    ▼
                  </button>
                  <button
                    onClick={() => setBeats((bs) => bs.filter((_, j) => j !== i))}
                    className="hover:text-red-600"
                    aria-label={tr('删除节拍')}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => setBeats((bs) => [...bs, { text: '', notes: '' }])}>
              {tr('+ 节拍')}
            </Button>
            <Button size="sm" disabled={busy} onClick={planWithAI} tip={HELP.beatsPlanAI}>
              {tr('✨ 让 AI 规划')}
            </Button>
            {dirty && (
              <>
                <Button size="sm" disabled={busy} onClick={() => persist(false)}>
                  {tr('保存')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft(null)}
                  tip={HELP.discard_draft}
                >
                  {tr('放弃修改')}
                </Button>
              </>
            )}
            <span className="flex-1" />
            {plan?.confirmed && !dirty ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => persist(false)}>
                {tr('取消确认')}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy || !beats.some((b) => b.text.trim())}
                onClick={() => persist(true)}
                tip={HELP.beatsConfirm}
              >
                {tr('确认节拍')}
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !beats.some((b) => b.text.trim())}
              onClick={confirmAndWrite}
              tip={HELP.beatsConfirmWrite}
            >
              {hasContent ? tr('确认并重写本章') : tr('确认并开始写作')}
            </Button>
          </div>
          {hasContent && dirty && (
            <p className="text-xs text-amber-600">
              {tr(
                '本章已有正文。修改节拍不会自动改写正文；点"确认并重写本章"会生成新版本，旧版本可在历史中找回。',
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
