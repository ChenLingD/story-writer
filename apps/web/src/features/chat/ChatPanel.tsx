import { useDraft } from '../../drafts.ts';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  ChapterDTO,
  ConversationDTO,
  CustomTemplateDTO,
  MessageDTO,
  WorkMode,
} from '@sw/shared';
import {
  countWords,
  agreesToRewrite,
  detectRewrite,
  detectWriteIntent,
  looksLikeChapterDraft,
  looksLikeChapterEdit,
} from '@sw/shared';
import { post } from '../../api.ts';
import { Markdown } from '../../components/Markdown.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { Button, Textarea, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { modeLabel } from '../../labels.ts';
import {
  qk,
  useChapters,
  useConversation,
  useTemplates,
  useTurn,
  useResumeTurn,
} from '../../queries.ts';
import { useUI } from '../../store.ts';
import { useFinalize } from '../artifact/useFinalize.ts';
import { CompareLink } from '../artifact/DraftCompare.tsx';
import { useStoryFlow, type NextAction, type StoryFlow } from '../workspace/flow.ts';
import { BlockCard } from './BlockCards.tsx';
import { AgendaClosed } from './AgendaClosed.tsx';
import { ProposalList } from './ProposalCards.tsx';
import { ReplyProgress } from './ReplyProgress.tsx';
import { ToChapterDialog } from './ToChapterDialog.tsx';
import { useChatScroll } from './useChatScroll.ts';
import { WriteCard, type PendingWrite } from './WriteCard.tsx';

import { countText } from '../../wordUnit.ts';
import { tr, trData, trMsg } from '../../i18n';
/** 用按钮或菜单发起的任务 */
type Task =
  | { kind: 'mode'; mode: WorkMode; writeAction?: 'continue'; fromMenu?: boolean }
  | { kind: 'template'; template: CustomTemplateDTO };

export function ChatPanel({ projectId }: { projectId: string }) {
  const { data: conv } = useConversation(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const streaming = useUI((s) => s.streaming);
  const error = useUI((s) => s.error);
  const notice = useUI((s) => s.notice);
  const setNotice = useUI((s) => s.setNotice);
  const setView = useUI((s) => s.setView);
  const setError = useUI((s) => s.setError);
  const setTab = useUI((s) => s.setTab);
  const setChapter = useUI((s) => s.setChapter);
  const startTurn = useTurn(projectId);
  /** 没能发出去时，把作者写的话放回输入框 */
  const turn = async (req: Parameters<typeof startTurn>[0], typed = req.input) => {
    const received = await startTurn(req);
    if (!received && typed && !inputRef.current) setInput(typed);
  };
  const qc = useQueryClient();
  const flow = useStoryFlow(projectId);
  const finalize = useFinalize(projectId);
  const [input, setInput] = useDraft(`${projectId}.chat`, '');
  const [pending, setPending] = useDraft<(PendingWrite & { fromChat: boolean }) | null>(
    `${projectId}.write`,
    null,
  );
  /** 点了任务按钮，但输入框里还有没发的话：先问要不要带上 */
  const [ask, setAsk] = useState<(Task & { label: string }) | null>(null);
  const inputRef = useRef(input);
  useEffect(() => {
    inputRef.current = input;
  }, [input]);
  useResumeTurn(projectId);
  const { listRef, contentRef, away, unseen, toBottom, toLatest } = useChatScroll(conv?.id);

  const createChapters = useMutation({
    mutationFn: () => post(`/projects/${projectId}/chapters/from-outline`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
      setTab('text');
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  /** 这一章写过之后又聊了几句：可以按聊的重写一稿 */
  const path = conv?.path ?? [];
  const discussed =
    !!flow.chapter?.word_count &&
    flow.chapter.status !== 'final' &&
    path
      .slice(path.findLastIndex((m) => m.mode === 'write' || m.mode === 'revise') + 1)
      .some((m) => m.role === 'assistant' && m.mode === 'brainstorm' && m.status === 'done');

  const busy = !!streaming || finalize.isPending || createChapters.isPending;

  /** 点按钮发起任务。输入框里的话可能还没写完，不能自己发走：有字就先问 */
  const request = (task: Task, label: string) => {
    if (busy) return;
    if (input.trim()) setAsk({ ...task, label });
    else runTask(task, '');
  };

  const runTask = (task: Task, text: string) => {
    setAsk(null);
    if (text) setInput('');
    if (task.kind === 'template') return runTemplate(task.template, text);
    // 从菜单写正文：先过一下确认条（写多长、要不要先列场景）
    if (task.fromMenu && task.mode === 'write' && !task.writeAction)
      return setPending({ no: flow.chapterNo, text, words: null, fromChat: false });
    runMode(task.mode, text, task.writeAction);
  };

  /** 发起一次 AI 任务，text 是作者的话或补充要求 */
  const runMode = (mode: WorkMode, text: string, writeAction?: 'continue') => {
    if (busy) return;
    if (mode === 'write' || mode === 'beats' || mode === 'revise') setTab('text');
    void turn({
      mode,
      input: text,
      chapter_id: flow.chapter?.id ?? null,
      ...(writeAction ? { write_action: writeAction } : {}),
    });
  };

  const sendChat = () => {
    if (busy || !input.trim()) return;
    setAsk(null);
    // 要把写过的一章整章重写：另写一稿，原来的留着对比
    const redo =
      detectRewrite(input) ??
      (discussed && agreesToRewrite(input) ? { chapter: null, words: null } : null);
    const redoNo = redo ? (typeof redo.chapter === 'number' ? redo.chapter : flow.chapterNo) : 0;
    const rewrite = redo && chapters[redoNo - 1]?.word_count ? redo : null;
    // 当前章有正文、话里是在要求改正文时，按"修改正文"处理（AI 给出可确认的修改卡片）
    const edit =
      !rewrite && !!flow.chapter && flow.chapter.word_count > 0 && looksLikeChapterEdit(input);
    const intent = rewrite ?? (edit ? null : detectWriteIntent(input));
    const no = rewrite ? redoNo : intent && writeTarget(intent.chapter);
    if (intent && no) {
      // 前一句还在确认条里没发：合在一起，不能丢
      const text = [pending?.text, input.trim()].filter(Boolean).join('\n');
      setPending({ no, text, words: intent.words ?? pending?.words ?? null, fromChat: true });
      setInput('');
      return;
    }
    const text = input.trim();
    setInput('');
    runMode(edit ? 'revise' : 'brainstorm', text);
  };

  /** 作者想写的是第几章；该先定稿当前章、或章号对不上时返回 null（按普通对话处理） */
  const writeTarget = (which: number | 'next' | null): number | null => {
    // 说"写下一章"、但当前章写了还没定稿：走对话，由定稿建议卡片接手
    if (which === 'next' && flow.chapter?.word_count && flow.chapter.status !== 'final')
      return null;
    const no = which === 'next' ? flow.chapterNo + 1 : (which ?? (flow.chapterNo || 1));
    return no <= chapters.length + 1 ? no : null;
  };

  const runTemplate = (t: CustomTemplateDTO, text: string) => {
    if (busy) return;
    if (t.mode === 'write' || t.mode === 'beats') setTab('text');
    void turn({
      mode: t.mode,
      input: text || tr('按「{0}」来做。', t.name),
      chapter_id: flow.chapter?.id ?? null,
      template_id: t.id,
      ...(t.mode === 'write' ? { write_action: 'direct' as const } : {}),
    });
  };

  const runNext = (a: NextAction) => {
    switch (a.kind) {
      case 'turn':
        return request({ kind: 'mode', mode: a.mode }, a.label);
      case 'create_chapters':
        return createChapters.mutate();
      case 'finalize':
        if (flow.chapter) finalize.mutate(flow.chapter.id);
        return;
      case 'open_beats':
        return setTab('text');
      case 'goto_chapter':
        setChapter(a.chapterId);
        return setTab('text');
    }
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-col">
      <FlowSteps flow={flow} />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto" data-testid="chat-list">
          <div ref={contentRef} className="space-y-4 p-4">
            {conv?.path.length === 0 && !streaming && <EmptyChat />}
            {conv?.path
              // 正在生成的这条由下面的进度区显示，写完后一次换过来
              .filter((m) => !streaming || m.id !== streaming.assistantId)
              .map((m) => (
                <Message key={m.id} m={m} conv={conv} projectId={projectId} chapters={chapters} />
              ))}
            {streaming && (
              <div className="space-y-1">
                <div className="text-xs text-stone-400">AI · {modeLabel(streaming.mode)}</div>
                {streaming.status && !streaming.text ? (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200">
                    {streaming.status}
                  </div>
                ) : streaming.mode === 'write' ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950">
                    {tr('正在写入正文…')} {countText(streaming.text)} {tr('（右侧实时显示）')}
                  </div>
                ) : (
                  <div>
                    <Markdown
                      text={streaming.text.replace(/```sw:[\s\S]*$/, '…（正在生成结构化内容）')}
                    />
                    {streaming.status ? (
                      <p className="mt-1 text-xs text-stone-500">{streaming.status}</p>
                    ) : (
                      streaming.text && <span className="animate-pulse text-sm">▍</span>
                    )}
                  </div>
                )}
                <ReplyProgress s={streaming} />
              </div>
            )}
            {notice && (
              <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200">
                <span className="flex-1">{notice.text}</span>
                {notice.actions?.map((a) => (
                  <button
                    key={a}
                    className="shrink-0 underline"
                    onClick={() => {
                      setNotice(null);
                      if (a === 'timeline') {
                        setView('write');
                        useUI.getState().setTab('timeline');
                      } else setView(a);
                    }}
                  >
                    {a === 'map'
                      ? tr('去故事图看看')
                      : a === 'characters'
                        ? tr('去人物页看看')
                        : tr('去看冲突')}
                  </button>
                ))}
                <button onClick={() => setNotice(null)} aria-label={tr('关闭提示')}>
                  ✕
                </button>
              </div>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
                <span className="flex-1">{error}</span>
                <button onClick={() => setError(null)} aria-label={tr('关闭提示')}>
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>
        {away && (
          <Tip content={HELP.chat_to_bottom}>
            <button
              className={cx(
                'absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border px-3 py-1 shadow-md',
                unseen
                  ? 'border-emerald-700 bg-emerald-700 text-sm font-medium text-white hover:bg-emerald-800'
                  : 'border-stone-300 bg-white text-xs hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800',
              )}
              onClick={unseen ? toLatest : toBottom}
            >
              {unseen ? tr('↓ AI 已经回复了，点这里看') : tr('↓ 下面还有内容')}
            </button>
          </Tip>
        )}
      </div>

      <div className="border-t border-stone-200 p-3 dark:border-stone-800">
        {flow.step === 1 && flow.brainstorm.ready && (
          <p className="mb-2 rounded-md bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            {tr('✓ 构思必备项都定下来了（')}
            {flow.brainstorm.done}/{flow.brainstorm.total}
            {tr('），可以点"▶ 整理成大纲"进入下一步；想继续聊也没问题。')}
          </p>
        )}
        {ask && (
          <div
            role="region"
            aria-label={tr('输入框里还有没发的话')}
            className="mb-2 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/50"
          >
            <p>
              {tr('输入框里还有没发的话。要把它作为要求，和「{0}」一起发给 AI 吗？', ask.label)}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                tip={HELP.draft_keep}
                onClick={() => runTask(ask, '')}
              >
                {tr('不带，留在输入框')}
              </Button>
              <Button
                size="sm"
                disabled={busy}
                tip={HELP.draft_send}
                onClick={() => runTask(ask, input.trim())}
              >
                {tr('带上，一起发')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                tip={HELP.draft_cancel}
                onClick={() => setAsk(null)}
              >
                {tr('取消')}
              </Button>
            </div>
          </div>
        )}
        {pending && (
          <WriteCard
            key={`${pending.no}:${pending.text}`}
            projectId={projectId}
            pending={pending}
            chapters={chapters}
            busy={busy}
            onClose={() => setPending(null)}
            onCancel={() => {
              // 作者的话还没发出去，放回输入框
              setInput([pending.text, input].filter(Boolean).join('\n'));
              setPending(null);
            }}
            onFailed={() => setPending(pending)}
            onEdit={
              flow.chapter?.word_count && pending.no === flow.chapterNo
                ? () => {
                    setPending(null);
                    runMode('revise', pending.text);
                  }
                : undefined
            }
            onChat={
              pending.fromChat
                ? () => {
                    setPending(null);
                    void turn({
                      mode: 'brainstorm',
                      input: pending.text,
                      chapter_id: flow.chapter?.id ?? null,
                    });
                  }
                : undefined
            }
          />
        )}
        {!pending && !busy && flow.next && !!conv?.path.length && (
          <p className="mb-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            <b>{tr('下一步：')}</b>
            {flow.next.tip.split('\n')[0]}
          </p>
        )}
        <Textarea
          rows={3}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (!e.target.value.trim()) setAsk(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              sendChat();
            }
          }}
          placeholder={tr('和 AI 聊聊你的故事…（Enter 发送，Shift+Enter 换行）')}
          className="w-full resize-none"
        />
        <div className="mt-2 flex items-center gap-2">
          {flow.next && (
            <Button
              variant={flow.next.kind === 'turn' && flow.next.emphasis ? 'primary' : 'secondary'}
              className={
                flow.next.kind === 'turn' && flow.next.emphasis
                  ? ''
                  : 'border-sky-300 text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300 dark:hover:bg-sky-950'
              }
              disabled={busy}
              tip={
                flow.next.kind === 'turn'
                  ? tr('{0}\n输入框里有字时，会先问你要不要一起发。', flow.next.tip)
                  : flow.next.tip
              }
              onClick={() => runNext(flow.next!)}
            >
              ▶ {flow.next.label}
            </Button>
          )}
          {discussed && !pending && (
            <Button
              variant="secondary"
              disabled={busy}
              tip={HELP.write_discussed}
              onClick={() => {
                const said = tr('按我们刚才聊的，重写这一章。');
                setPending({
                  no: flow.chapterNo,
                  text: [said, input.trim()].filter(Boolean).join('\n'),
                  words: null,
                  fromChat: false,
                });
                setInput('');
              }}
            >
              {tr('✍ 按聊的重写第{0}章', flow.chapterNo)}
            </Button>
          )}
          <ActionsMenu
            projectId={projectId}
            flow={flow}
            disabled={busy}
            onRun={(mode, label, writeAction) =>
              request({ kind: 'mode', mode, writeAction, fromMenu: true }, label)
            }
            onTemplate={(template) => request({ kind: 'template', template }, template.name)}
          />
          <span className="flex-1" />
          {streaming ? (
            <Button variant="secondary" onClick={streaming.stop} tip={tr('停止生成')}>
              {tr('■ 停止')}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={busy || !input.trim()}
              onClick={sendChat}
              tip={HELP.send}
            >
              {tr('发送')}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** 顶部进度：聊构思 → 定大纲 → 逐章写。只是指引，任何一步都可以随时回头 */
function FlowSteps({ flow }: { flow: StoryFlow }) {
  const setTab = useUI((s) => s.setTab);
  const steps = [
    {
      n: 1,
      label:
        flow.step === 1 && flow.brainstorm.total
          ? tr('聊构思 {0}/{1}', flow.brainstorm.done, flow.brainstorm.total)
          : tr('聊构思'),
      tip: tr('{0}\n数字是构思必备项进度，点击查看待办。', HELP.step1),
      onClick: () => setTab('agenda'),
    },
    { n: 2, label: tr('定大纲'), tip: HELP.step2, onClick: () => setTab('outline') },
    {
      n: 3,
      label:
        flow.step === 3 && flow.chapter ? tr('逐章写 · 第{0}章', flow.chapterNo) : tr('逐章写'),
      tip: HELP.step3,
      onClick: () => setTab('text'),
    },
  ] as const;
  return (
    <ol
      aria-label={tr('写作进度')}
      className="flex items-center gap-1 border-b border-stone-200 px-3 py-2 text-xs dark:border-stone-800"
    >
      {steps.map((s, i) => {
        const state = s.n < flow.step ? 'done' : s.n === flow.step ? 'current' : 'todo';
        return (
          <li key={s.n} className="flex items-center gap-1">
            {i > 0 && <span className="text-stone-300 dark:text-stone-700">→</span>}
            <Tip content={s.tip}>
              <button
                type="button"
                onClick={s.onClick}
                aria-current={state === 'current' ? 'step' : undefined}
                className={cx(
                  'flex items-center gap-1 rounded-full px-2.5 py-1',
                  state === 'current' &&
                    'bg-stone-900 font-medium text-white dark:bg-stone-100 dark:text-stone-900',
                  state === 'done' && 'text-emerald-700 dark:text-emerald-400',
                  state === 'todo' && 'text-stone-400',
                  !s.onClick && 'cursor-default',
                )}
              >
                <span>{state === 'done' ? '✓' : s.n}</span>
                {s.label}
              </button>
            </Tip>
          </li>
        );
      })}
    </ol>
  );
}

/** "更多操作"：随时可以直接让 AI 做某件事，每项都写明作用 */
function ActionsMenu({
  projectId,
  flow,
  disabled,
  onRun,
  onTemplate,
}: {
  projectId: string;
  flow: StoryFlow;
  disabled: boolean;
  onRun: (m: WorkMode, label: string, writeAction?: 'continue') => void;
  onTemplate: (t: CustomTemplateDTO) => void;
}) {
  const { data: all = [] } = useTemplates();
  const templates = all.filter(
    (t) => t.enabled && t.usage === 'button' && (!t.project_id || t.project_id === projectId),
  );
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const ch = flow.chapter;
  const chLabel = ch ? tr('第{0}章', flow.chapterNo) : tr('本章');
  const noText = !ch?.word_count ? tr('这一章还没有正文。') : undefined;
  const items: {
    mode: WorkMode;
    label: string;
    desc: string;
    blocked?: string;
    action?: 'continue';
  }[] = [
    { mode: 'outline', label: tr('📑 整理 / 更新大纲'), desc: HELP.act_outline },
    {
      mode: 'beats',
      label: tr('🎬 规划{0}节拍', chLabel),
      desc: HELP.act_beats,
      blocked: ch ? undefined : HELP.act_need_chapter,
    },
    {
      mode: 'write',
      label: tr('✍ 写{0}', chLabel),
      desc: HELP.act_write,
      blocked: ch ? undefined : HELP.act_need_chapter,
    },
    {
      mode: 'write',
      action: 'continue',
      label: tr('➕ 在{0}末尾续写', chLabel),
      desc: HELP.act_continue,
      blocked: !ch ? HELP.act_need_chapter : noText,
    },
    {
      mode: 'revise',
      label: tr('✏️ 按要求修改{0}', chLabel),
      desc: HELP.act_revise,
      blocked: !ch ? HELP.act_need_chapter : noText,
    },
  ];

  return (
    <div ref={ref} className="relative">
      <Button
        variant="ghost"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        tip={open ? undefined : HELP.moreActions}
        onClick={() => setOpen((v) => !v)}
      >
        {tr('更多操作 ▾')}
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute bottom-full left-0 z-30 mb-1 max-h-[70vh] w-80 overflow-y-auto rounded-lg border border-stone-200 bg-white shadow-lg dark:border-stone-700 dark:bg-stone-900"
        >
          <p className="border-b border-stone-100 px-3 py-1.5 text-[11px] text-stone-500 dark:border-stone-800">
            {tr('有额外要求可以先写在输入框里，点了会问你要不要一起发。')}
          </p>
          {items.map((it) => (
            <button
              key={it.mode + (it.action ?? '')}
              role="menuitem"
              disabled={!!it.blocked}
              onClick={() => {
                setOpen(false);
                onRun(it.mode, it.label, it.action);
              }}
              className="block w-full px-3 py-2 text-left hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-stone-800"
            >
              <span className="block text-sm font-medium">{it.label}</span>
              <span className="block text-xs whitespace-pre-line text-stone-500">
                {it.blocked ?? it.desc}
              </span>
            </button>
          ))}
          <p className="border-t border-stone-100 px-3 pt-2 pb-1 text-[11px] text-stone-500 dark:border-stone-800">
            {tr('我的模板')}
          </p>
          {templates.map((t) => {
            const needsChapter = t.mode === 'beats' || t.mode === 'write' || t.mode === 'revise';
            const blocked =
              needsChapter && !ch
                ? HELP.act_need_chapter
                : t.mode === 'revise'
                  ? noText
                  : undefined;
            return (
              <button
                key={t.id}
                role="menuitem"
                disabled={!!blocked}
                title={blocked}
                onClick={() => {
                  setOpen(false);
                  onTemplate(t);
                }}
                className="block w-full px-3 py-1.5 text-left text-sm hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-stone-800"
              >
                {t.name}
                <span className="ml-2 text-xs text-stone-500">{modeLabel(t.mode)}</span>
              </button>
            );
          })}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              useUI.getState().openSettings('prompts');
            }}
            className="block w-full px-3 pt-1.5 pb-2 text-left text-sm text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            {tr('+ 添加自己的模板…')}
          </button>
        </div>
      )}
    </div>
  );
}

function EmptyChat() {
  return (
    <div className="mx-auto mt-6 max-w-sm space-y-3 rounded-xl border border-dashed border-stone-300 p-5 text-sm text-stone-600 dark:border-stone-700 dark:text-stone-400">
      <p className="font-medium text-stone-800 dark:text-stone-200">{tr('从这里开始')}</p>
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>{tr('在下面的输入框里聊聊你想写的故事——人物、世界、冲突，想到什么说什么。')}</li>
        <li>
          {tr('聊得差不多了，点')} <b>{tr('▶ 整理成大纲')}</b>
          {tr('，AI 会把讨论整理成大纲和章节列表。')}
        </li>
        <li>{tr('然后一章一章来：在这里说"写第1章"，正文会直接写到右边。')}</li>
      </ol>
      <p className="text-xs text-stone-500">
        {tr('不确定某个按钮做什么？把鼠标停在上面就会显示说明。每一步都可以随时回头修改。')}
      </p>
      <Button size="sm" onClick={() => useUI.getState().setHelpOpen(true)}>
        {tr('❓ 看看每个部分是做什么的')}
      </Button>
    </div>
  );
}

function Message({
  m,
  conv,
  projectId,
  chapters,
}: {
  m: MessageDTO;
  conv: ConversationDTO;
  projectId: string;
  chapters: ChapterDTO[];
}) {
  const qc = useQueryClient();
  const turn = useTurn(projectId);
  const streaming = useUI((s) => s.streaming);
  const showContext = useUI((s) => s.showContext);
  const setChapter = useUI((s) => s.setChapter);
  const setTab = useUI((s) => s.setTab);
  // 正在编辑这条消息时是编辑中的文字，否则为 null
  const [draft, setDraft] = useDraft<string | null>(`${projectId}.msg.${m.id}`, null);
  const [toChapter, setToChapter] = useState(false);

  const sibIdx = m.sibling_ids.indexOf(m.id);
  const switchTo = async (id: string) => {
    const c = await post<ConversationDTO>(`/conversations/${conv.id}/switch`, { message_id: id });
    qc.setQueryData(qk.conversation(projectId), c);
  };

  const chapterIdx = chapters.findIndex((c) => c.id === m.target?.chapter_id);
  const busy = !!streaming;

  const swipe = m.sibling_ids.length > 1 && (
    <Tip content={HELP.swipe}>
      <span className="inline-flex items-center gap-1 text-xs text-stone-500">
        <button
          disabled={busy || sibIdx <= 0}
          onClick={() => switchTo(m.sibling_ids[sibIdx - 1]!)}
          className="disabled:opacity-30"
        >
          ◀
        </button>
        {sibIdx + 1}/{m.sibling_ids.length}
        <button
          disabled={busy || sibIdx >= m.sibling_ids.length - 1}
          onClick={() => switchTo(m.sibling_ids[sibIdx + 1]!)}
          className="disabled:opacity-30"
        >
          ▶
        </button>
      </span>
    </Tip>
  );

  if (m.role === 'user') {
    return (
      <div className="group flex flex-col items-end gap-1" data-message>
        <div className="text-xs text-stone-400">
          {modeLabel(m.mode)}
          {chapterIdx >= 0 && tr(' · 第{0}章', chapterIdx + 1)}
        </div>
        {draft !== null ? (
          <div className="w-full max-w-[85%] space-y-1">
            <Textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            <div className="flex justify-end gap-1">
              <Button size="sm" onClick={() => setDraft(null)}>
                {tr('取消')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  // 没发出去就回到编辑状态，改好的文字还在
                  void turn({
                    mode: m.mode,
                    input: draft,
                    parent_id: m.parent_id,
                    chapter_id: m.target?.chapter_id ?? null,
                    write_action: m.target?.write_action,
                    template_id: m.target?.template_id ?? undefined,
                  }).then((ok) => ok || setDraft(draft));
                }}
              >
                {tr('发送（新分支）')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-stone-200 px-3 py-2 text-sm whitespace-pre-wrap dark:bg-stone-800">
            {m.content || (
              <span className="text-stone-500">
                {tr('（')}
                {modeLabel(m.mode)}
                {tr('）')}
              </span>
            )}
          </div>
        )}
        {/* 固定高度：正式消息换上来时多出"编辑"一行，不能把下面的回复往下推 */}
        <div className="flex min-h-4 items-center gap-2">
          {swipe}
          {draft === null && m.id !== 'pending-user' && (
            <Tip content={HELP.editMessage}>
              <button
                className="text-xs text-stone-400 opacity-0 group-hover:opacity-100 hover:text-stone-700"
                disabled={busy}
                onClick={() => setDraft(m.content)}
              >
                {tr('✎ 编辑')}
              </button>
            </Tip>
          )}
        </div>
      </div>
    );
  }

  const text = m.parsed ? m.parsed.text : m.content;
  const isDraft = m.mode === 'brainstorm' && looksLikeChapterDraft(text);
  return (
    <div className="group space-y-1" data-message data-reply>
      <div className="text-xs text-stone-400">
        AI · {modeLabel(m.mode)}
        {m.model && ` · ${m.model}`}
        {m.status === 'stopped' && tr(' · 已停止')}
        {m.status === 'error' && tr(' · 出错')}
      </div>
      {m.mode === 'write' && !m.content ? null : m.mode === 'write' ? (
        <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm dark:border-stone-800 dark:bg-stone-900">
          <span className="flex-1">
            {tr('✎ 已写入')}
            {chapterIdx >= 0 ? tr('第{0}章', chapterIdx + 1) : tr('章节')} {tr('· 约')}{' '}
            {countText(m.content)}
          </span>
          {chapterIdx >= 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setChapter(chapters[chapterIdx]!.id);
                setTab('text');
              }}
            >
              {tr('查看正文')}
            </Button>
          )}
          {chapterIdx >= 0 && (
            <CompareLink projectId={projectId} chapterId={chapters[chapterIdx]!.id} />
          )}
        </div>
      ) : (
        text && <Markdown text={text} />
      )}
      {m.status === 'streaming' && <p className="text-sm text-stone-500">{tr('AI 正在回复…')}</p>}
      {m.parsed?.error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {m.content ? tr('⚠ 没写完：') : tr('⚠ 没有收到回复：')}
          {trMsg(m.parsed.error)}
        </p>
      ) : (
        !m.content &&
        m.status === 'stopped' && (
          <p className="text-sm text-stone-500">{tr('你在 AI 回复之前点了停止。')}</p>
        )
      )}
      {m.parsed?.blocks
        // 解析成功的提议 / 待办块由下方的卡片展示
        .filter(
          (b) =>
            // 设定提议、待办、正文修改都显示为下方的确认卡片，不再重复显示原始内容
            !(
              (b.kind === 'proposals' || b.kind === 'agenda' || b.kind === 'revision') &&
              !b.error &&
              b.value !== undefined
            ),
        )
        .map((b, i) => (
          <BlockCard
            key={i}
            block={b}
            projectId={projectId}
            chapterId={m.target?.chapter_id ?? null}
            chapters={chapters}
            messageId={m.id}
          />
        ))}
      {[
        { list: m.agenda_added?.filter((a) => !a.later) ?? [], later: false },
        { list: m.agenda_added?.filter((a) => a.later) ?? [], later: true },
      ].map(
        ({ list, later }) =>
          list.length > 0 && (
            <div
              key={String(later)}
              className={cx(
                'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-1.5 text-xs',
                later
                  ? 'border-stone-200 text-stone-500 dark:border-stone-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
              )}
            >
              <span>
                {later
                  ? tr('记下 {0} 个细节，写到时再定：', list.length)
                  : tr('📝 登记了 {0} 个待定问题：', list.length)}
              </span>
              {list.map((a) => (
                <span key={a.id}>
                  Q{a.ref_no} {trData(a.title)}
                </span>
              ))}
              <button className="underline" onClick={() => setTab('agenda')}>
                {tr('查看待办')}
              </button>
            </div>
          ),
      )}
      {m.agenda_closed && m.agenda_closed.length > 0 && (
        <AgendaClosed items={m.agenda_closed} projectId={projectId} />
      )}
      {m.proposals && m.proposals.length > 0 && (
        <ProposalList proposals={m.proposals} projectId={projectId} />
      )}
      {isDraft && chapters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/50">
          <span className="min-w-0 flex-1">
            {tr('这条回复像是一整章正文。它现在只在聊天里，要放进章节才算数。')}
          </span>
          <Button
            size="sm"
            variant="primary"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setToChapter(true)}
            tip={HELP.to_chapter}
          >
            {tr('📄 放进正文')}
          </Button>
        </div>
      )}
      <div className="flex items-center gap-3 text-xs text-stone-400">
        {swipe}
        <Tip content={HELP.regenerate}>
          <button
            className="hover:text-stone-700"
            disabled={busy || !m.parent_id}
            onClick={() =>
              void turn({
                mode: m.mode,
                regenerate: true,
                parent_id: m.parent_id,
                chapter_id: m.target?.chapter_id ?? null,
              })
            }
          >
            {tr('↻ 重新生成')}
          </button>
        </Tip>
        {m.mode !== 'write' && chapters.length > 0 && !isDraft && countWords(text) >= 200 && (
          <Tip content={HELP.to_chapter}>
            <button
              className="hover:text-stone-700"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setToChapter(true)}
            >
              {tr('📄 放进正文')}
            </button>
          </Tip>
        )}
        {toChapter && (
          <ToChapterDialog
            draftKey={`${projectId}.to-chapter.${m.id}`}
            projectId={projectId}
            reply={text}
            chapters={chapters}
            onClose={() => setToChapter(false)}
          />
        )}
        <Tip content={HELP.contextView}>
          <button className="hover:text-stone-700" onClick={() => showContext(m.id)}>
            {tr('📋 本次发送内容')}
          </button>
        </Tip>
      </div>
    </div>
  );
}
