import { clearDraft, useDraft } from '../../drafts.ts';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO, ChapterVersionDTO } from '@sw/shared';
import { countWords, extractProse, markdownToProse, mentionedChapterNo } from '@sw/shared';
import { get, put } from '../../api.ts';
import { Button, Dialog, Field, Select, Textarea } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { countText, useUnit, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';
/**
 * 把对话里的一段稿子放进某一章正文。
 * 默认自动挑出正文（去掉开场白和给作者的说明），作者可以在框里再改。
 */
export function ToChapterDialog({
  projectId,
  draftKey,
  reply,
  chapters,
  onClose,
}: {
  projectId: string;
  draftKey: string;
  reply: string;
  chapters: ChapterDTO[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const unit = useUnit(projectId);
  const current = useUI((s) => s.chapterId);
  const [initial] = useState(() => {
    const sel = window.getSelection()?.toString().trim() ?? '';
    // 先在消息里选中了一段：只放选中的部分
    if (sel.length >= 20 && reply.includes(sel.slice(0, 20)))
      return { text: markdownToProse(sel), how: 'selection' as const };
    const ex = extractProse(reply);
    return { text: ex.text, how: ex.trimmed ? ('auto' as const) : ('all' as const) };
  });
  const [text, setText] = useDraft(draftKey, initial.text);
  const [chapterId, setChapterId] = useState(() => {
    const no = mentionedChapterNo(reply);
    return (no && chapters[no - 1]?.id) || current || chapters[0]?.id || '';
  });
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const target = chapters.find((c) => c.id === chapterId);
  const hasContent = (target?.word_count ?? 0) > 0;

  const save = useMutation({
    mutationFn: async () => {
      let content = text.trim();
      if (hasContent && mode === 'append') {
        const cur = await get<ChapterVersionDTO | { content: string }>(
          `/projects/${projectId}/chapters/${chapterId}/content`,
        );
        content = `${cur.content.trim()}\n\n${content}`;
      }
      return put<ChapterVersionDTO>(`/projects/${projectId}/chapters/${chapterId}/content`, {
        content,
        source: 'chat',
      });
    },
    onSuccess: async (v) => {
      clearDraft(draftKey);
      qc.setQueryData(qk.content(projectId, chapterId), v);
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
        qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) }),
      ]);
      const ui = useUI.getState();
      ui.setChapter(chapterId);
      ui.setTab('text');
      ui.setNotice({
        text: tr(
          '已放进「{0}」正文（{1}）。在右边检查、修改，满意后点"✔ 标记定稿"。',
          target?.title ?? '',
          countText(text, unit),
        ),
      });
      onClose();
    },
  });

  return (
    <Dialog open onClose={onClose} title={tr('放进章节正文')} wide>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-stone-500">
          {initial.how === 'selection'
            ? tr('只放你在消息里选中的部分。')
            : initial.how === 'auto'
              ? tr(
                  '已自动去掉开场白、夹在中间的【这一场的关键】之类的说明，以及结尾给你的备注。请检查一下，可以直接在框里改。',
                )
              : tr('没找到明显的开场白或备注，下面是整条回复，请删掉不属于正文的部分。')}
          {tr('加粗、标题符号已去掉。')}
        </p>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <Field label={tr('放进哪一章')}>
            <Select
              aria-label={tr('放进哪一章')}
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
            >
              {chapters.map((c, i) => (
                <option key={c.id} value={c.id}>
                  {tr('第')}
                  {i + 1}
                  {tr('章')} {c.title}
                  {c.word_count ? tr('（已有 {0}）', withUnit(c.word_count, unit)) : tr('（空）')}
                </option>
              ))}
            </Select>
          </Field>
          {hasContent && (
            <div
              className="flex gap-3 pb-2 text-xs"
              role="radiogroup"
              aria-label={tr('已有正文时')}
            >
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                />
                {tr('作为新的一稿（现在这稿会留着）')}
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                />
                {tr('接在后面')}
              </label>
            </div>
          )}
        </div>
        {hasContent && mode === 'replace' && countWords(text) < target!.word_count / 2 && (
          <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            {tr(
              '要放进去的只有 {0}，比现有正文（{1}）短很多。确认一下内容是不是完整的。',
              countText(text, unit),
              withUnit(target!.word_count, unit),
            )}
          </p>
        )}
        <Textarea
          aria-label={tr('要放进正文的内容')}
          rows={16}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <span className="text-xs text-stone-500">
            {tr('约')} {countText(text, unit)}
          </span>
          {save.error && <span className="text-xs text-red-600">{save.error.message}</span>}
          <Button className="ml-auto" variant="ghost" onClick={onClose}>
            {tr('取消')}
          </Button>
          <Button
            variant="primary"
            disabled={!text.trim() || !chapterId || save.isPending}
            onClick={() => save.mutate()}
            tip={HELP.to_chapter}
          >
            {save.isPending ? tr('保存中…') : tr('放进正文')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
