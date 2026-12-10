import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { put } from '../../api.ts';
import { Tip } from '../../components/Tooltip.tsx';
import { Button, Select } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { PACES, STATUS } from '../../labels.ts';
import { qk, useChapters, useContent, useProject } from '../../queries.ts';
import { useUI } from '../../store.ts';
import { BeatsPanel } from './BeatsPanel.tsx';
import { ChapterEditor } from './ChapterEditor.tsx';
import { SummaryPanel } from './SummaryPanel.tsx';
import { useFinalize } from './useFinalize.ts';
import { VersionHistory } from './VersionHistory.tsx';

export function ChapterView({ projectId }: { projectId: string }) {
  const chapterId = useUI((s) => s.chapterId);
  const streaming = useUI((s) => s.streaming);
  const { data: chapters = [] } = useChapters(projectId);
  const { data: content } = useContent(projectId, chapterId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const qc = useQueryClient();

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

  if (!chapter) {
    return (
      <div className="mx-auto mt-10 max-w-md space-y-3 p-6 text-sm text-stone-600 dark:text-stone-400">
        <p className="font-medium text-stone-800 dark:text-stone-200">这里会显示章节正文</p>
        <p>还没有章节。通常的顺序是：</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>在左边和 AI 聊你的故事想法；</li>
          <li>点"▶ 整理成大纲"，确认大纲卡片后会自动创建章节；</li>
          <li>回到这里，一章一章规划节拍、写正文。</li>
        </ol>
        <p className="text-xs text-stone-500">也可以打开顶部的"📑 目录"，点"+ 新章节"手动添加。</p>
      </div>
    );
  }

  const isWriting = streaming?.mode === 'write' && streaming.chapterId === chapter.id;
  const existing = content?.content ?? '';

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-stone-200 bg-stone-50/95 px-4 py-2 md:px-6 text-sm backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <h2 className="font-semibold">
          第{idx + 1}章 {chapter.title || '未命名'}
        </h2>
        <span className="text-xs text-stone-500">
          {STATUS[chapter.status].icon} {STATUS[chapter.status].label} ·{' '}
          {chapter.word_count.toLocaleString()} 字
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Tip content={HELP.pace}>
            <label className="flex items-center gap-1 text-xs text-stone-500">
              节奏
              <Select
                className="!w-auto !py-0.5 text-xs"
                value={chapter.pace ?? ''}
                onChange={(e) => setPace.mutate(e.target.value || null)}
              >
                <option value="">
                  跟随项目（{PACES.find((p) => p.value === project?.default_pace)?.label}）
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
            🗺 在故事图中
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)} tip={HELP.history}>
            🕘 历史
          </Button>
          {chapter.status === 'final' ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStatus.mutate('draft')}
              tip={HELP.unfinalize}
            >
              取消定稿
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              disabled={!existing || finalize.isPending}
              onClick={() => finalize.mutate(chapter.id)}
              tip={existing ? HELP.finalize : '本章还没有正文，写完后才能定稿。'}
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
