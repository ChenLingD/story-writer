import { useDraft } from '../../drafts.ts';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterCommentDTO } from '@sw/shared';
import { post, put } from '../../api.ts';
import { LengthSelect } from '../../components/LengthSelect.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { Button, Input, Select, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { PACES, STATUS } from '../../labels.ts';
import { qk, useBeats, useChapters, useContent, useProject, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BeatsPanel } from './BeatsPanel.tsx';
import { ChapterEditor, type EditorHandle } from './ChapterEditor.tsx';
import { CommentsPanel, useComments } from './editing/CommentsPanel.tsx';
import { ChapterHints } from '../impact/ChapterHints.tsx';
import { useConsistency } from '../impact/useImpact.ts';
import {
  describeStep,
  StepBanner,
  useStepAction,
  useSteps,
  type LastStep,
} from './editing/UndoRedo.tsx';
import { SummaryPanel } from './SummaryPanel.tsx';
import { useFinalize } from './useFinalize.ts';
import { DraftCompare, useDrafts } from './DraftCompare.tsx';
import { VersionHistory } from './VersionHistory.tsx';

import { useUnit, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';
/** 稳定的空数组：默认值每次渲染都新建会让批注高亮反复刷新 */
const NO_COMMENTS: ChapterCommentDTO[] = [];

export function ChapterView({ projectId }: { projectId: string }) {
  const chapterId = useUI((s) => s.chapterId);
  const streaming = useUI((s) => s.streaming);
  const { data: chapters = [] } = useChapters(projectId);
  const { data: content } = useContent(projectId, chapterId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const compare = useUI((s) => s.compare);
  const setCompare = useUI((s) => s.setCompare);
  const { data: drafts = [] } = useDrafts(projectId, chapterId);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [handle, setHandle] = useState<EditorHandle | null>(null);
  const qc = useQueryClient();
  const { data: comments = NO_COMMENTS } = useComments(projectId, chapterId ?? '');
  const openComments = comments.filter((c) => !c.resolved).length;
  const consistency = useConsistency(projectId, (r) => {
    if (r.comments) setCommentsOpen(true);
    useUI.getState().setNotice({
      text: r.comments
        ? tr(
            '一致性检查发现 {0} 处可能对不上的地方，已作为批注标在正文里（黄色高亮）。可以逐条看，或者点"按批注修订"。',
            r.comments,
          )
        : r.issues.length
          ? tr(
              '一致性检查提出了 {0} 个疑点，但在正文里没找到对应的原文：{1}',
              r.issues.length,
              r.issues.map((x) => x.problem).join(tr('；')),
            )
          : tr('一致性检查没发现和设定、前文对不上的地方。'),
    });
  });

  // 撤销 / 重做（版本级，像 Word 的 Ctrl+Z）
  const { data: steps } = useSteps(projectId, chapterId ?? '');
  const [last, setLast] = useState<LastStep | null>(null);
  const [lastFor, setLastFor] = useState(chapterId);
  if (lastFor !== chapterId) {
    setLastFor(chapterId);
    setLast(null);
  }
  const stepAction = useStepAction(
    projectId,
    chapterId ?? '',
    async () => {
      await handle?.flush();
    },
    setLast,
  );
  const busy = stepAction.isPending || !!streaming;
  const doStep = (kind: 'undo' | 'redo') => {
    if (busy || !steps?.[kind]) return;
    stepAction.mutate(kind);
  };
  // 焦点不在输入框 / 正文里时（比如刚点过按钮），Ctrl+Z / Ctrl+Y 也按版本撤销 / 重做
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const kind = k === 'z' ? (e.shiftKey ? 'redo' : 'undo') : k === 'y' ? 'redo' : null;
      if (!kind) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      e.preventDefault();
      doStep(kind);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const idx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = idx >= 0 ? chapters[idx]! : null;

  const setStatus = useMutation({
    mutationFn: (status: string) => put(`/projects/${projectId}/chapters/${chapterId}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });
  const finalize = useFinalize(projectId);
  const { data: project } = useProject(projectId);
  const setPace = useMutation({
    mutationFn: (pace: string | null) =>
      put(`/projects/${projectId}/chapters/${chapterId}`, { pace }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });

  const unit = useUnit(projectId);
  const setTarget = useMutation({
    mutationFn: (target_words: number | null) =>
      put(`/projects/${projectId}/chapters/${chapterId}`, { target_words }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });

  if (!chapter) {
    return (
      <div className="mx-auto mt-10 max-w-md space-y-3 p-6 text-sm text-stone-600 dark:text-stone-400">
        <p className="font-medium text-stone-800 dark:text-stone-200">{tr('这里会显示章节正文')}</p>
        <p>{tr('还没有章节。通常的顺序是：')}</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{tr('在左边和 AI 聊你的故事想法；')}</li>
          <li>{tr('点"▶ 整理成大纲"，确认大纲卡片后会自动创建章节；')}</li>
          <li>{tr('回到这里，一章一章规划节拍、写正文。')}</li>
        </ol>
        <p className="text-xs text-stone-500">
          {tr('也可以打开顶部的"📑 目录"，点"+ 新章节"手动添加。')}
        </p>
        <p className="text-xs text-stone-500">
          {tr('已经有写好的草稿？点顶部"📦 导入 / 导出"→"导入草稿"，按章节标题自动切分。')}
        </p>
      </div>
    );
  }

  const isWriting = streaming?.mode === 'write' && streaming.chapterId === chapter.id;
  const pace = chapter.pace ?? project?.default_pace ?? 'planned';
  const appendPace = pace === 'freeform' || pace === 'beat_by_beat' || pace === 'cowrite';
  const existing = content?.content ?? '';

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-stone-200 bg-stone-50/95 px-4 py-2 md:px-6 text-sm backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <h2 className="font-semibold">
          {tr('第')}
          {idx + 1}
          {tr('章')} {chapter.title || tr('未命名')}
        </h2>
        <Tip content={HELP.word_count}>
          <span className="text-xs text-stone-500">
            {STATUS[chapter.status].icon} {STATUS[chapter.status].label} ·{' '}
            {withUnit(chapter.word_count, unit)}
          </span>
        </Tip>
        <Tip content={HELP.chapter_length}>
          <label className="flex items-center gap-1 text-xs text-stone-500">
            {tr('目标')}
            <LengthSelect
              label={tr('本章目标字数')}
              unit={unit}
              value={chapter.target_words}
              inherited={project?.chapter_words}
              onChange={(v) => setTarget.mutate(v)}
            />
          </label>
        </Tip>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={tr('撤销')}
            disabled={busy || !steps?.undo}
            onClick={() => doStep('undo')}
            tip={
              steps?.undo
                ? tr('撤销（Ctrl+Z）：{0}\n\n{1}', describeStep(steps.undo), HELP.undo_step)
                : tr('没有可撤销的修改')
            }
          >
            ↶
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={tr('重做')}
            disabled={busy || !steps?.redo}
            onClick={() => doStep('redo')}
            tip={
              steps?.redo
                ? tr('重做（Ctrl+Y）：{0}', describeStep(steps.redo))
                : tr('没有可重做的（撤销之后才能重做）')
            }
          >
            ↷
          </Button>
          <Tip content={HELP.pace}>
            <label className="flex items-center gap-1 text-xs text-stone-500">
              {tr('节奏')}
              <Select
                className="!w-auto !py-0.5 text-xs"
                value={chapter.pace ?? ''}
                onChange={(e) => setPace.mutate(e.target.value || null)}
              >
                <option value="">
                  {tr('跟随项目（')}
                  {PACES.find((p) => p.value === project?.default_pace)?.label}
                  {tr('）')}
                </option>
                {PACES.filter((p) => p.available).map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </label>
          </Tip>
          <Button
            size="sm"
            variant="ghost"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const quote = window.getSelection()?.toString().trim().slice(0, 60) ?? '';
              useUI.getState().setMapFocus({ chapterId: chapter.id, quote });
              useUI.getState().setView('map');
            }}
            tip={HELP.map_locate}
          >
            {tr('🗺 在故事图中')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!existing || consistency.isPending || !!streaming}
            onClick={() => consistency.mutate(chapter.id)}
            tip={HELP.consistency_check}
          >
            {consistency.isPending ? tr('检查中…') : tr('🔍 一致性')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={commentsOpen}
            onClick={() => setCommentsOpen(!commentsOpen)}
            tip={HELP.comments_open}
          >
            {tr('💬 批注')}
            {openComments ? tr('（{0}）', openComments) : ''}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!existing}
            onClick={async () => {
              // 刚改的字先存下来，对比里看到的才是最新的
              await handle?.flush();
              setCompare(chapter.id);
            }}
            tip={HELP.drafts}
          >
            {drafts.length > 1 ? tr('📑 多稿（{0}）', drafts.length) : tr('📑 多稿')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)} tip={HELP.history}>
            {tr('🕘 历史')}
          </Button>
          {chapter.status === 'final' ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStatus.mutate('draft')}
              tip={HELP.unfinalize}
            >
              {tr('取消定稿')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              disabled={!existing || finalize.isPending}
              onClick={() => finalize.mutate(chapter.id)}
              tip={existing ? HELP.finalize : tr('本章还没有正文，写完后才能定稿。')}
            >
              {finalize.isPending ? tr('定稿中，生成摘要…') : tr('✔ 标记定稿')}
            </Button>
          )}
        </div>
      </div>

      <SummaryPanel projectId={projectId} chapterId={chapter.id} />
      <BeatsPanel
        projectId={projectId}
        chapter={chapter}
        chapterNo={idx + 1}
        hasContent={!!existing}
      />
      <ChapterHints projectId={projectId} chapter={chapter} chapters={chapters} />

      {last && (
        <StepBanner
          last={last}
          canUndo={!!steps?.undo}
          canRedo={!!steps?.redo}
          busy={busy}
          onStep={doStep}
          onClose={() => setLast(null)}
        />
      )}

      <div className={cx('flex gap-4 px-8 py-6', commentsOpen && 'pr-4')}>
        <div className="min-w-0 flex-1">
          {isWriting ? (
            <div className="prose-story whitespace-pre-wrap" aria-live="polite">
              {appendPace || streaming.append ? (existing ? existing + '\n\n' : '') : ''}
              {streaming.text}
              <span className="animate-pulse">▍</span>
            </div>
          ) : (
            <ChapterEditor
              key={chapter.id}
              projectId={projectId}
              chapterId={chapter.id}
              loaded={content}
              comments={comments}
              activeCommentId={activeComment}
              onReady={setHandle}
              onCommentClick={(id) => {
                setActiveComment(id);
                setCommentsOpen(true);
              }}
              onCommentAdded={() => setCommentsOpen(true)}
              onVersionStep={doStep}
            />
          )}
          {!isWriting && (
            <SegmentBar
              projectId={projectId}
              chapterId={chapter.id}
              pace={pace}
              content={content}
            />
          )}
        </div>
        {commentsOpen && (
          <aside className="w-72 shrink-0 self-start lg:sticky lg:top-14">
            <CommentsPanel
              projectId={projectId}
              chapterId={chapter.id}
              handle={handle}
              activeId={activeComment}
              onActivate={setActiveComment}
            />
          </aside>
        )}
      </div>

      <VersionHistory
        projectId={projectId}
        chapterId={chapter.id}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
      />
      {compare === chapter.id && (
        <DraftCompare
          projectId={projectId}
          chapterId={chapter.id}
          onClose={() => setCompare(null)}
        />
      )}
    </div>
  );
}

/**
 * 正文下方的接写操作（M4）：
 * - 逐节拍：写下一个节拍；
 * - 共写接龙：AI 接一段；
 * - 当前版本是 AI 接写的一段时：撤回这一段。
 */
function SegmentBar({
  projectId,
  chapterId,
  pace,
  content,
}: {
  projectId: string;
  chapterId: string;
  pace: string;
  content: ReturnType<typeof useContent>['data'];
}) {
  const qc = useQueryClient();
  const turn = useTurn(projectId);
  const streaming = useUI((s) => s.streaming);
  const setError = useUI((s) => s.setError);
  const { data: plan } = useBeats(projectId, chapterId);
  const [ask, setAsk] = useDraft(`${projectId}.ask.${chapterId}`, '');
  const head = content && content.id ? content : null;
  const canUndo =
    !!head && head.source === 'ai' && !!head.parent_version_id && /节拍|接写/.test(head.note);
  const undo = useMutation({
    mutationFn: () => post(`/projects/${projectId}/chapters/${chapterId}/undo-segment`),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['content', projectId] }),
        qc.invalidateQueries({ queryKey: ['versions', projectId] }),
        qc.invalidateQueries({ queryKey: ['beats', projectId] }),
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
      ]),
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  const beatMode = pace === 'beat_by_beat' && !!plan?.confirmed && plan.beats.length > 0;
  const next =
    beatMode && plan!.progress < plan!.beats.length ? plan!.beats[plan!.progress]! : null;
  const cowrite = pace === 'cowrite' && !!head?.content.trim();
  if (!beatMode && !cowrite && !canUndo) return null;

  const write = () => {
    const input = ask.trim();
    setAsk('');
    void turn({ mode: 'write', input, chapter_id: chapterId }).then((ok) => ok || setAsk(input));
  };

  return (
    <div
      className="mt-6 space-y-2 rounded-lg border border-dashed border-stone-300 p-3 text-sm dark:border-stone-700"
      data-testid="segment-bar"
    >
      {beatMode && (
        <div className="text-xs text-stone-500">
          {tr('逐节拍：已写')} {plan!.progress}/{plan!.beats.length} {tr('个节拍')}
          {next ? tr('，下一个：{0}', next.text) : tr('，全部写完了。可以修改，或者标记定稿。')}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {(next || cowrite) && (
          <>
            <Input
              className="!w-64 py-1 text-xs"
              placeholder={tr('补充要求（可选）')}
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              aria-label={tr('接写要求')}
            />
            <Button
              size="sm"
              variant="primary"
              disabled={!!streaming}
              onClick={write}
              tip={next ? HELP.write_next_beat : HELP.cowrite_next}
            >
              {next ? tr('▶ 写第{0}个节拍', plan!.progress + 1) : tr('🤝 AI 接一段')}
            </Button>
          </>
        )}
        {canUndo && (
          <Button
            size="sm"
            variant="ghost"
            disabled={undo.isPending || !!streaming}
            onClick={() => undo.mutate()}
            tip={HELP.undo_segment}
          >
            {tr('↶ 撤回 AI 这一段')}
          </Button>
        )}
      </div>
    </div>
  );
}
