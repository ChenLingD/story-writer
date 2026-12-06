import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO, ConversationDTO, MessageDTO, WorkMode } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Markdown } from '../../components/Markdown.tsx';
import { Button, Select, Textarea, cx } from '../../components/ui.tsx';
import { MODES, PACES, modeLabel } from '../../labels.ts';
import { qk, useChapters, useConversation, useProject, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BlockCard } from './BlockCards.tsx';
import { ProposalList } from './ProposalCards.tsx';

export function ChatPanel({ projectId }: { projectId: string }) {
  const { data: conv } = useConversation(projectId);
  const { data: chapters = [] } = useChapters(projectId);
  const { data: project } = useProject(projectId);
  const mode = useUI((s) => s.mode);
  const setMode = useUI((s) => s.setMode);
  const chapterId = useUI((s) => s.chapterId);
  const streaming = useUI((s) => s.streaming);
  const error = useUI((s) => s.error);
  const setError = useUI((s) => s.setError);
  const turn = useTurn(projectId);
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const chapterIdx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = chapterIdx >= 0 ? chapters[chapterIdx]! : null;
  const pace = chapter?.pace ?? project?.default_pace ?? 'planned';
  const needsChapter = MODES.find((m) => m.value === mode)?.needsChapter ?? false;
  const writeBlocked = mode === 'write' && pace === 'planned' && !chapter?.beats_confirmed;

  const setPace = useMutation({
    mutationFn: (p: string | null) =>
      put(`/projects/${projectId}/chapters/${chapterId}`, { pace: p }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [conv?.path.length, streaming?.text]);

  const canSend =
    !streaming &&
    (!needsChapter || !!chapter) &&
    !writeBlocked &&
    (input.trim() !== '' || mode === 'beats' || mode === 'write' || mode === 'outline');

  const send = () => {
    if (!canSend) return;
    const text = input.trim();
    setInput('');
    void turn({ mode, input: text, chapter_id: chapter?.id ?? null });
  };

  return (
    <section className="flex min-h-0 flex-col border-r border-stone-200 dark:border-stone-800">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2 text-sm dark:border-stone-800">
        <div
          className="flex rounded-md border border-stone-300 p-0.5 dark:border-stone-700"
          role="tablist"
          aria-label="工作模式"
        >
          {MODES.map((m) => (
            <button
              key={m.value}
              role="tab"
              aria-selected={mode === m.value}
              className={cx(
                'rounded px-2.5 py-1 text-xs',
                mode === m.value
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                  : 'text-stone-600 dark:text-stone-300',
              )}
              onClick={() => setMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {needsChapter && (
          <span className="text-xs text-stone-500">
            {chapter ? `第${chapterIdx + 1}章《${chapter.title || '未命名'}》` : '请在左侧选择章节'}
          </span>
        )}
        {chapter && (mode === 'write' || mode === 'beats') && (
          <label className="ml-auto flex items-center gap-1 text-xs text-stone-500">
            节奏
            <Select
              className="!w-auto !py-0.5 text-xs"
              value={chapter.pace ?? ''}
              onChange={(e) => setPace.mutate(e.target.value || null)}
            >
              <option value="">
                跟随项目（{PACES.find((p) => p.value === project?.default_pace)?.label}）
              </option>
              {PACES.map((p) => (
                <option key={p.value} value={p.value} disabled={!p.available}>
                  {p.label}
                  {!p.available ? '（即将推出）' : ''}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {conv?.path.length === 0 && !streaming && <EmptyChat />}
        {conv?.path.map((m) => (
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
                正在写入正文… {streaming.text.length} 字（右侧实时显示）
              </div>
            ) : (
              <div>
                <Markdown
                  text={streaming.text.replace(/```sw:[\s\S]*$/, '…（正在生成结构化内容）')}
                />
                <span className="animate-pulse text-sm">▍</span>
              </div>
            )}
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            <span className="flex-1">{error}</span>
            <button onClick={() => setError(null)}>✕</button>
          </div>
        )}
      </div>

      <div className="border-t border-stone-200 p-3 dark:border-stone-800">
        {writeBlocked && (
          <p className="mb-2 text-xs text-amber-700 dark:text-amber-400">
            "规划写作"需要先确认本章节拍：切到"节拍"模式让 AI 规划，或在右侧正文上方编辑并确认。
          </p>
        )}
        <div className="flex gap-2">
          <Textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={placeholder(mode)}
            className="flex-1 resize-none"
          />
          {streaming ? (
            <Button variant="secondary" onClick={() => streaming.abort.abort()} title="停止生成">
              ■ 停止
            </Button>
          ) : (
            <Button variant="primary" disabled={!canSend} onClick={send}>
              发送
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function placeholder(mode: WorkMode) {
  switch (mode) {
    case 'outline':
      return '对大纲的要求（可留空，直接根据讨论整理）';
    case 'beats':
      return '对本章节拍的要求（可留空）';
    case 'write':
      return '对本章写作的补充要求（可留空）';
    default:
      return '和 AI 聊聊你的故事…（Enter 发送，Shift+Enter 换行）';
  }
}

function EmptyChat() {
  return (
    <div className="mt-8 space-y-2 text-center text-sm text-stone-500">
      <p>从"构思"开始，聊聊你想写的故事。</p>
      <p className="text-xs">构思 → 大纲 → 节拍 → 写作，每一步都可以随时回头修改。</p>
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
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.content);

  const sibIdx = m.sibling_ids.indexOf(m.id);
  const switchTo = async (id: string) => {
    const c = await post<ConversationDTO>(`/conversations/${conv.id}/switch`, { message_id: id });
    qc.setQueryData(qk.conversation(projectId), c);
  };

  const chapterIdx = chapters.findIndex((c) => c.id === m.target?.chapter_id);
  const busy = !!streaming;

  const swipe = m.sibling_ids.length > 1 && (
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
  );

  if (m.role === 'user') {
    return (
      <div className="group flex flex-col items-end gap-1">
        <div className="text-xs text-stone-400">
          {modeLabel(m.mode)}
          {chapterIdx >= 0 && ` · 第${chapterIdx + 1}章`}
        </div>
        {editing ? (
          <div className="w-full max-w-[85%] space-y-1">
            <Textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            <div className="flex justify-end gap-1">
              <Button size="sm" onClick={() => setEditing(false)}>
                取消
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  void turn({
                    mode: m.mode,
                    input: draft,
                    parent_id: m.parent_id,
                    chapter_id: m.target?.chapter_id ?? null,
                  });
                }}
              >
                发送（新分支）
              </Button>
            </div>
          </div>
        ) : (
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-stone-200 px-3 py-2 text-sm whitespace-pre-wrap dark:bg-stone-800">
            {m.content || <span className="text-stone-500">（{modeLabel(m.mode)}）</span>}
          </div>
        )}
        <div className="flex items-center gap-2">
          {swipe}
          {!editing && m.id !== 'pending-user' && (
            <button
              className="text-xs text-stone-400 opacity-0 group-hover:opacity-100 hover:text-stone-700"
              disabled={busy}
              onClick={() => {
                setDraft(m.content);
                setEditing(true);
              }}
            >
              ✎ 编辑
            </button>
          )}
        </div>
      </div>
    );
  }

  const text = m.parsed ? m.parsed.text : m.content;
  return (
    <div className="group space-y-1">
      <div className="text-xs text-stone-400">
        AI · {modeLabel(m.mode)}
        {m.model && ` · ${m.model}`}
        {m.status === 'stopped' && ' · 已停止'}
        {m.status === 'error' && ' · 出错'}
      </div>
      {m.mode === 'write' ? (
        <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm dark:border-stone-800 dark:bg-stone-900">
          <span className="flex-1">
            ✎ 已写入{chapterIdx >= 0 ? `第${chapterIdx + 1}章` : '章节'} · 约 {m.content.length} 字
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
              查看正文
            </Button>
          )}
        </div>
      ) : (
        text && <Markdown text={text} />
      )}
      {m.parsed?.blocks
        // 解析成功的提议块由下方的提议卡片展示
        .filter((b) => !(b.kind === 'proposals' && !b.error && b.value !== undefined))
        .map((b, i) => (
          <BlockCard
            key={i}
            block={b}
            projectId={projectId}
            chapterId={m.target?.chapter_id ?? null}
            chapters={chapters}
          />
        ))}
      {m.proposals && m.proposals.length > 0 && (
        <ProposalList proposals={m.proposals} projectId={projectId} />
      )}
      <div className="flex items-center gap-3 text-xs text-stone-400">
        {swipe}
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
          title="重新生成（保留当前回复作为另一个分支）"
        >
          ↻ 重新生成
        </button>
        <button
          className="hover:text-stone-700"
          onClick={() => showContext(m.id)}
          title="查看本次发送给模型的内容"
        >
          📋 本次发送内容
        </button>
      </div>
    </div>
  );
}
