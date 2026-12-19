import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO } from '@sw/shared';
import { post, put } from '../../api.ts';
import { LengthSelect } from '../../components/LengthSelect.tsx';
import { Button } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useProject, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { defaultUnit, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';

export interface PendingWrite {
  /** 第几章（可以正好是最后一章的下一章：会先新建） */
  no: number;
  /** 作者的原话，作为写作要求一起发送 */
  text: string;
  /** 话里提到的字数 */
  words: number | null;
}

/**
 * 要写正文之前的确认条：写哪一章、写多长、直接写还是先列场景。
 * 正文会写进右侧章节，不会留在聊天里。
 */
export function WriteCard({
  projectId,
  pending,
  chapters,
  busy,
  onClose,
  onCancel,
  onFailed,
  onChat,
  onEdit,
}: {
  projectId: string;
  pending: PendingWrite;
  chapters: ChapterDTO[];
  busy: boolean;
  onClose: () => void;
  /** 取消：作者的原话放回输入框 */
  onCancel: () => void;
  /** 没能发给服务：把这张卡片放回来 */
  onFailed: () => void;
  /** 作者只是想聊聊：按普通对话发送 */
  onChat?: () => void;
  /** 不重写整章，只改聊到的地方 */
  onEdit?: () => void;
}) {
  const qc = useQueryClient();
  const turn = useTurn(projectId);
  const setError = useUI((s) => s.setError);
  const { data: project } = useProject(projectId);
  const chapter = chapters[pending.no - 1] ?? null;
  const unit = project?.length_unit ?? defaultUnit;
  const [words, setWords] = useState<number | null>(pending.words ?? chapter?.target_words ?? null);
  const [starting, setStarting] = useState(false);

  const start = async (how: 'write' | 'beats') => {
    setStarting(true);
    try {
      const ch =
        chapter ?? (await post<ChapterDTO>(`/projects/${projectId}/chapters`, { title: '' }));
      if (words !== (ch.target_words ?? null))
        await put(`/projects/${projectId}/chapters/${ch.id}`, { target_words: words });
      await qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
      const ui = useUI.getState();
      ui.setChapter(ch.id);
      ui.setTab('text');
      onClose();
      void turn({
        mode: how,
        input: pending.text,
        chapter_id: ch.id,
        ...(how === 'write' ? { write_action: 'direct' as const } : {}),
      }).then((ok) => ok || onFailed());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStarting(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={tr('写正文')}
      className="mb-2 space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/50"
    >
      <p className="font-medium">
        {chapter
          ? tr('写第{0}章《{1}》', pending.no, chapter.title || tr('未命名'))
          : tr('新建第{0}章并开始写', pending.no)}
      </p>
      {pending.text && (
        <div className="space-y-1 rounded-md bg-white px-2.5 py-2 dark:bg-stone-900">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            {tr('你的这句话还没发给 AI，选一个按钮才会发送：')}
          </p>
          <p className="max-h-24 overflow-y-auto whitespace-pre-wrap">{pending.text}</p>
        </div>
      )}
      <p className="text-xs text-stone-600 dark:text-stone-400">
        {tr('正文会直接写进右边的章节，不会写在聊天里。')}
        {!!chapter?.word_count &&
          tr(
            ' 这一章已有 {0}。这次会写成新的一稿，现在这稿会留着，写完可以并排对比。',
            withUnit(chapter.word_count, unit),
          )}
        {chapter?.beats_confirmed && !chapter.word_count && tr(' 会按你确认过的节拍写。')}
      </p>
      <label className="flex items-center gap-2 text-xs">
        {tr('写多长')}
        <LengthSelect
          label={tr('这一章写多长')}
          unit={unit}
          value={words}
          inherited={project?.chapter_words}
          onChange={setWords}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={busy || starting}
          onClick={() => void start('write')}
          tip={HELP.write_direct}
        >
          {chapter?.word_count ? tr('✍ 另写一稿') : tr('✍ 直接写正文')}
        </Button>
        {onEdit && (
          <Button size="sm" disabled={busy || starting} onClick={onEdit} tip={HELP.write_edit_only}>
            {tr('✏️ 只改聊到的地方')}
          </Button>
        )}
        {!chapter?.beats_confirmed && !chapter?.word_count && (
          <Button
            size="sm"
            disabled={busy || starting}
            onClick={() => void start('beats')}
            tip={HELP.write_beats_first}
          >
            {tr('🎬 先列出这章的场景给我看')}
          </Button>
        )}
        {onChat && (
          <Button size="sm" variant="ghost" onClick={onChat} tip={HELP.write_just_chat}>
            {tr('💬 不写正文，当聊天发送')}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onCancel} tip={HELP.write_cancel}>
          {tr('取消')}
        </Button>
      </div>
    </div>
  );
}
