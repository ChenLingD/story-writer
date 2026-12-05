import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FinalizeResultDTO } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Button } from '../../components/ui.tsx';
import { STATUS } from '../../labels.ts';
import { qk, useChapters, useContent } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BeatsPanel } from './BeatsPanel.tsx';
import { ChapterEditor } from './ChapterEditor.tsx';
import { SummaryPanel } from './SummaryPanel.tsx';
import { VersionHistory } from './VersionHistory.tsx';

export function ChapterView({ projectId }: { projectId: string }) {
  const chapterId = useUI((s) => s.chapterId);
  const streaming = useUI((s) => s.streaming);
  const { data: chapters = [] } = useChapters(projectId);
  const { data: content } = useContent(projectId, chapterId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const qc = useQueryClient();
  const setError = useUI((s) => s.setError);

  const idx = chapters.findIndex((c) => c.id === chapterId);
  const chapter = idx >= 0 ? chapters[idx]! : null;

  const setStatus = useMutation({
    mutationFn: (status: string) => put(`/projects/${projectId}/chapters/${chapterId}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });
  // 定稿：生成本章摘要（正文没变或摘要被手动改过时不调用模型）
  const finalize = useMutation({
    mutationFn: () =>
      post<FinalizeResultDTO>(`/projects/${projectId}/chapters/${chapterId}/finalize`),
    onSuccess: (r) => {
      if (r.summary_status === 'error') setError(`已定稿，但摘要生成失败：${r.error ?? ''}`);
      qc.setQueryData(qk.summary(projectId, r.chapter.id), r.summary);
      return Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: qk.conversation(projectId) }),
      ]);
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  if (!chapter) {
    return (
      <div className="prose-story p-8 text-stone-500">
        还没有章节。先在左边对话里聊聊你想写的故事，整理出大纲后可以一键创建章节；也可以点左下角"+
        新章节"。
      </div>
    );
  }

  const isWriting = streaming?.mode === 'write' && streaming.chapterId === chapter.id;
  const existing = content?.content ?? '';

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-stone-200 bg-stone-50/95 px-6 py-2 text-sm backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <h2 className="font-semibold">
          第{idx + 1}章 {chapter.title || '未命名'}
        </h2>
        <span className="text-xs text-stone-500">
          {STATUS[chapter.status].icon} {STATUS[chapter.status].label} ·{' '}
          {chapter.word_count.toLocaleString()} 字
        </span>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}>
            🕘 历史
          </Button>
          {chapter.status === 'final' ? (
            <Button size="sm" variant="ghost" onClick={() => setStatus.mutate('draft')}>
              取消定稿
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              disabled={!existing || finalize.isPending}
              onClick={() => finalize.mutate()}
            >
              {finalize.isPending ? '定稿中，生成摘要…' : '✔ 标记定稿'}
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

      <div className="px-8 py-6">
        {isWriting ? (
          <div className="prose-story whitespace-pre-wrap" aria-live="polite">
            {chapter.pace === 'freeform' && existing ? existing + '\n\n' : ''}
            {streaming.text}
            <span className="animate-pulse">▍</span>
          </div>
        ) : (
          <ChapterEditor
            key={chapter.id}
            projectId={projectId}
            chapterId={chapter.id}
            loaded={content}
          />
        )}
      </div>

      <VersionHistory
        projectId={projectId}
        chapterId={chapter.id}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
}
