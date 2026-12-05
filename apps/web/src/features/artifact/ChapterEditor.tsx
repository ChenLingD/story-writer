import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useQueryClient } from '@tanstack/react-query';
import type { ChapterVersionDTO } from '@sw/shared';
import { put } from '../../api.ts';
import { qk } from '../../queries.ts';

const SAVE_DELAY_MS = 1500;

/** 正文存储格式：段落之间空一行的纯文本 */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paras = text.split(/\n+/).filter((p) => p.trim() !== '');
  return paras.length ? paras.map((p) => `<p>${esc(p)}</p>`).join('') : '<p></p>';
}

export function editorToText(editor: Editor): string {
  return editor
    .getText({ blockSeparator: '\n\n' })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function ChapterEditor({
  projectId,
  chapterId,
  loaded,
}: {
  projectId: string;
  chapterId: string;
  loaded: ChapterVersionDTO | { id: null; content: string } | undefined;
}) {
  const qc = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const [saveState, setSaveState] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>(
    'idle',
  );

  const save = async (editor: Editor) => {
    if (!dirty.current) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      const v = await put<ChapterVersionDTO>(
        `/projects/${projectId}/chapters/${chapterId}/content`,
        {
          content: editorToText(editor),
        },
      );
      qc.setQueryData(qk.content(projectId, chapterId), v);
      void qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
      void qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) });
      void qc.invalidateQueries({ queryKey: qk.summary(projectId, chapterId) });
      setSaveState('saved');
    } catch {
      dirty.current = true;
      setSaveState('error');
    }
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
      }),
    ],
    content: textToHtml(loaded?.content ?? ''),
    editorProps: {
      attributes: { class: 'prose-story min-h-[50vh] outline-none', 'aria-label': '章节正文' },
    },
    onUpdate: ({ editor }) => {
      dirty.current = true;
      setSaveState('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(editor), SAVE_DELAY_MS);
    },
  });

  const isEmpty = useEditorState({ editor, selector: (ctx) => ctx.editor?.isEmpty ?? true });

  // 外部内容变化（AI 写入、恢复版本）且本地没有未保存修改时，刷新编辑器
  useEffect(() => {
    if (!editor || !loaded || dirty.current) return;
    if (editorToText(editor) !== (loaded.content ?? '').trim()) {
      editor.commands.setContent(textToHtml(loaded.content ?? ''), { emitUpdate: false });
    }
  }, [editor, loaded]);

  // 切换章节或卸载时立即保存
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (editor && dirty.current) void save(editor);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  return (
    <div className="relative">
      <span className="absolute -top-4 right-0 text-xs text-stone-400" aria-live="polite">
        {saveState === 'pending' && '未保存'}
        {saveState === 'saving' && '保存中…'}
        {saveState === 'saved' && '已保存'}
        {saveState === 'error' && <span className="text-red-600">保存失败，继续编辑时会重试</span>}
      </span>
      <EditorContent editor={editor} />
      {isEmpty && (
        <p className="pointer-events-none absolute top-0 left-0 text-stone-400 prose-story">
          在这里直接写，或在左侧对话中让 AI 规划节拍并写作。
        </p>
      )}
    </div>
  );
}
