import { clearDraft, readDraft, writeDraft } from '../../drafts.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { EditorState } from '@tiptap/pm/state';
import { redoDepth, undoDepth } from '@tiptap/pm/history';
import { useQueryClient } from '@tanstack/react-query';
import type { ChapterCommentDTO, ChapterVersionDTO, SelectionAction } from '@sw/shared';
import { applyEdits } from '@sw/shared';
import { put } from '../../api.ts';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';
import {
  CommentHighlight,
  getCommentHighlights,
  setCommentHighlights,
} from './editing/commentHighlight.ts';
import { SelectionCard, type CardKind, type SelectionInfo } from './editing/SelectionCard.tsx';
import { stepsKey } from './editing/UndoRedo.tsx';

import { tr } from '../../i18n';
const SAVE_DELAY_MS = 1500;
const AROUND = 1000;

/** 在编辑器里找一段原文，返回 ProseMirror 位置（先找全文，找不到再找开头一小段） */
export function findQuote(editor: Editor, quote: string): { from: number; to: number } | null {
  const tries = [quote.trim(), quote.split('\n')[0]!.trim(), quote.trim().slice(0, 8)].filter(
    (q) => q.length >= 2,
  );
  for (const q of tries) {
    const hit = findExact(editor, q);
    if (hit) return hit;
  }
  return null;
}

/** 在单个段落里逐字找（替换正文时用，不能只匹配一部分） */
function findExact(editor: Editor, q: string): { from: number; to: number } | null {
  let hit: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (hit || !node.isTextblock) return !hit;
    const i = node.textContent.indexOf(q);
    if (i >= 0) hit = { from: pos + 1 + i, to: pos + 1 + i + q.length };
    return false;
  });
  return hit;
}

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

/** 给批注面板等外部组件用：读正文、定位、用 AI 的修改替换一段 */
export interface EditorHandle {
  text(): string;
  select(quote: string): boolean;
  /** 替换一段原文并立即存成"修订"版本；range 里的文字仍等于 quote 时优先用 range */
  replace(
    quote: string,
    replacement: string,
    note: string,
    range?: { from: number; to: number },
  ): Promise<boolean>;
  /** 立即保存还没存的修改（撤销 / 重做版本前调用） */
  flush(): Promise<void>;
}

/**
 * 清空编辑器的打字撤销记录。正文被外部替换（AI 写入、修订、撤销版本）后调用：
 * 之后 Ctrl+Z 不会去撤销替换之前的打字，而是按版本一步步往回退。
 */
function resetHistory(editor: Editor) {
  if (editor.isDestroyed) return;
  const keep = getCommentHighlights(editor);
  const s = editor.state;
  editor.view.updateState(
    EditorState.create({ doc: s.doc, plugins: s.plugins, selection: s.selection }),
  );
  setCommentHighlights(editor, keep);
}

type StepKind = 'undo' | 'redo';

/** Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z → 撤销还是重做 */
function stepKey(e: KeyboardEvent): StepKind | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  return k === 'z' ? (e.shiftKey ? 'redo' : 'undo') : k === 'y' ? 'redo' : null;
}

export function ChapterEditor({
  projectId,
  chapterId,
  loaded,
  comments = [],
  activeCommentId = null,
  onReady,
  onCommentClick,
  onCommentAdded,
  onVersionStep,
}: {
  projectId: string;
  chapterId: string;
  loaded: ChapterVersionDTO | { id: null; content: string } | undefined;
  comments?: ChapterCommentDTO[];
  activeCommentId?: string | null;
  onReady?: (h: EditorHandle | null) => void;
  onCommentClick?: (id: string) => void;
  onCommentAdded?: () => void;
  onVersionStep?: (kind: StepKind) => void;
}) {
  const qc = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const saving = useRef(0);
  // 还没存到服务端的正文，每次改动都在浏览器里留一份；关得太急时下次打开补存
  const backupKey = `${projectId}.text.${chapterId}`;
  const loadedId = useRef('');
  const recovered = useRef(false);
  useEffect(() => {
    if (loaded) loadedId.current = String(loaded.id);
  }, [loaded]);
  const [saveState, setSaveState] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>(
    'idle',
  );
  const [card, setCard] = useState<{ kind: CardKind; sel: SelectionInfo } | null>(null);
  const clickRef = useRef(onCommentClick);
  const stepRef = useRef(onVersionStep);
  useEffect(() => {
    clickRef.current = onCommentClick;
    stepRef.current = onVersionStep;
  }, [onCommentClick, onVersionStep]);

  const save = async (editor: Editor, meta?: { source: 'revise'; note: string }) => {
    if (!dirty.current) return;
    dirty.current = false;
    saving.current++;
    setSaveState('saving');
    try {
      const v = await put<ChapterVersionDTO>(
        `/projects/${projectId}/chapters/${chapterId}/content`,
        { content: editorToText(editor), ...meta },
      );
      loadedId.current = String(v.id);
      // 保存期间又改了：备份改成以新版本为准；否则备份用不着了
      if (dirty.current) writeDraft(backupKey, loadedId.current, editorToText(editor));
      else clearDraft(backupKey);
      qc.setQueryData(qk.content(projectId, chapterId), v);
      void qc.invalidateQueries({ queryKey: stepsKey(projectId, chapterId) });
      void qc.invalidateQueries({ queryKey: qk.chapters(projectId) });
      void qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) });
      void qc.invalidateQueries({ queryKey: qk.summary(projectId, chapterId) });
      setSaveState('saved');
    } catch {
      dirty.current = true;
      setSaveState('error');
    } finally {
      saving.current--;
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
      CommentHighlight,
    ],
    content: textToHtml(loaded?.content ?? ''),
    editorProps: {
      attributes: { class: 'prose-story min-h-[50vh] outline-none', 'aria-label': tr('章节正文') },
      // Ctrl+Z / Ctrl+Y：还有打字记录就交给编辑器撤销打字，没有了就按版本撤销 / 重做
      handleKeyDown: (view, event) => {
        const kind = stepKey(event);
        if (!kind || !stepRef.current) return false;
        const depth = kind === 'undo' ? undoDepth(view.state) : redoDepth(view.state);
        if (depth > 0) return false;
        event.preventDefault();
        stepRef.current(kind);
        return true;
      },
      handleClick: (_view, _pos, event) => {
        const el = (event.target as HTMLElement | null)?.closest?.('[data-comment-id]');
        const id = el?.getAttribute('data-comment-id');
        if (id) clickRef.current?.(id);
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      dirty.current = true;
      writeDraft(backupKey, loadedId.current, editorToText(editor));
      setSaveState('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(editor), SAVE_DELAY_MS);
    },
  });

  const isEmpty = useEditorState({ editor, selector: (ctx) => ctx.editor?.isEmpty ?? true });

  // 外部内容变化（AI 写入、恢复版本、对话修改）且本地没有未保存修改时，刷新编辑器
  useEffect(() => {
    if (!editor || !loaded || dirty.current || saving.current) return;
    if (!recovered.current) {
      recovered.current = true;
      const unsaved = readDraft<string>(backupKey, String(loaded.id));
      if (unsaved !== undefined && unsaved !== loaded.content.trim()) {
        editor.commands.setContent(textToHtml(unsaved), { emitUpdate: false });
        dirty.current = true;
        timer.current = setTimeout(() => void save(editor), 0);
        return;
      }
      clearDraft(backupKey);
    }
    if (editorToText(editor) !== (loaded.content ?? '').trim()) {
      editor.commands.setContent(textToHtml(loaded.content ?? ''), { emitUpdate: false });
      resetHistory(editor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, loaded]);

  // 批注高亮
  const highlights = useMemo(
    () =>
      comments
        .filter((c) => !c.resolved)
        .map((c) => ({ id: c.id, quote: c.quote, active: c.id === activeCommentId })),
    [comments, activeCommentId],
  );
  useEffect(() => {
    if (editor) setCommentHighlights(editor, highlights);
  }, [editor, highlights, loaded]);

  // 从故事图 / 人物页"跳到原文"：内容加载好后选中那段并滚动过去
  const textFocus = useUI((s) => s.textFocus);
  useEffect(() => {
    if (!editor || !loaded || !textFocus || textFocus.chapterId !== chapterId) return;
    const t = setTimeout(() => {
      useUI.getState().setTextFocus(null);
      selectQuote(editor, textFocus.quote);
    }, 30);
    return () => clearTimeout(t);
  }, [editor, loaded, textFocus, chapterId]);

  // 对外的操作句柄
  useEffect(() => {
    if (!editor) return;
    const replace: EditorHandle['replace'] = async (quote, replacement, note, range) => {
      const doc = editor.state.doc;
      const r =
        range &&
        range.to <= doc.content.size &&
        doc.textBetween(range.from, range.to, '\n\n') === quote
          ? range
          : findExact(editor, quote.trim());
      if (r) {
        const chain = editor.chain().focus();
        if (!replacement) chain.deleteRange(r).run();
        else if (!replacement.includes('\n'))
          chain.insertContentAt(r, { type: 'text', text: replacement }).run();
        else chain.insertContentAt(r, textToHtml(replacement)).run();
      } else {
        // 跨段落或原文被轻微改动：按纯文本定位替换
        const res = applyEdits(editorToText(editor), [{ quote, replacement }]);
        if (!res.applied[0]) return false;
        editor.commands.setContent(textToHtml(res.text), { emitUpdate: false });
      }
      if (timer.current) clearTimeout(timer.current);
      dirty.current = true;
      await save(editor, { source: 'revise', note });
      resetHistory(editor);
      return true;
    };
    onReady?.({
      text: () => editorToText(editor),
      select: (q) => selectQuote(editor, q),
      replace,
      flush: async () => {
        if (timer.current) clearTimeout(timer.current);
        await save(editor);
      },
    });
    return () => onReady?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // 切换章节、卸载或关闭网页时立即保存
  useEffect(() => {
    const flush = () => {
      if (editor && dirty.current) void save(editor);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      if (timer.current) clearTimeout(timer.current);
      if (editor && dirty.current) void save(editor);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const openCard = (kind: CardKind) => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const doc = editor.state.doc;
    const quote = doc.textBetween(from, to, '\n\n').trim();
    if (!quote) return;
    setCard({
      kind,
      sel: {
        from,
        to,
        quote,
        before: doc.textBetween(Math.max(0, from - AROUND), from, '\n\n'),
        after: doc.textBetween(to, Math.min(doc.content.size, to + AROUND), '\n\n'),
      },
    });
  };

  const ACTIONS: { kind: SelectionAction; label: string; tip: string }[] = [
    { kind: 'rewrite', label: tr('✨ 改写'), tip: HELP.sel_rewrite },
    { kind: 'expand', label: tr('➕ 扩写'), tip: HELP.sel_expand },
    { kind: 'condense', label: tr('➖ 精简'), tip: HELP.sel_condense },
    { kind: 'restyle', label: tr('🎨 换风格'), tip: HELP.sel_restyle },
    { kind: 'custom', label: tr('✏️ 自定义'), tip: HELP.sel_custom },
  ];

  return (
    <div className="relative">
      <span className="absolute -top-4 right-0 text-xs text-stone-400" aria-live="polite">
        {saveState === 'pending' && tr('未保存')}
        {saveState === 'saving' && tr('保存中…')}
        {saveState === 'saved' && tr('已保存')}
        {saveState === 'error' && (
          <span className="text-red-600">{tr('保存失败，继续编辑时会重试')}</span>
        )}
      </span>
      {editor && (
        <BubbleMenu
          editor={editor}
          shouldShow={({ state }) => !card && !state.selection.empty && editor.isEditable}
          options={{ placement: 'top' }}
        >
          <div
            role="toolbar"
            aria-label={tr('选中文字的操作')}
            className="flex overflow-hidden rounded-lg border border-stone-200 bg-white text-xs shadow-lg dark:border-stone-700 dark:bg-stone-900"
          >
            {ACTIONS.map((a) => (
              <Tip key={a.kind} content={a.tip}>
                <button
                  className="px-2 py-1.5 whitespace-nowrap hover:bg-stone-100 dark:hover:bg-stone-800"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => openCard(a.kind)}
                >
                  {a.label}
                </button>
              </Tip>
            ))}
            <Tip content={HELP.sel_comment}>
              <button
                className="border-l border-stone-200 px-2 py-1.5 whitespace-nowrap hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => openCard('comment')}
              >
                {tr('💬 批注')}
              </button>
            </Tip>
          </div>
        </BubbleMenu>
      )}
      <EditorContent editor={editor} />
      {isEmpty && (
        <p className="pointer-events-none absolute top-0 left-0 text-stone-400 prose-story">
          {tr('在这里直接写，或在左侧对话中让 AI 规划节拍并写作。')}
        </p>
      )}
      {card && editor && (
        <SelectionCard
          key={`${card.kind}:${card.sel.from}`}
          projectId={projectId}
          chapterId={chapterId}
          kind={card.kind}
          sel={card.sel}
          onClose={() => {
            setCard(null);
            // 收起选区，浮出菜单随之消失
            if (!editor.isDestroyed) editor.commands.setTextSelection(editor.state.selection.to);
          }}
          onAccept={async (replacement, note) => {
            const ok = await replaceIn(editor, card.sel, replacement);
            if (ok) {
              if (timer.current) clearTimeout(timer.current);
              dirty.current = true;
              await save(editor, { source: 'revise', note });
              resetHistory(editor);
            }
            return ok;
          }}
          onCommentAdded={onCommentAdded}
        />
      )}
    </div>
  );
}

function selectQuote(editor: Editor, quote: string) {
  const r = findQuote(editor, quote);
  if (!r) return false;
  editor.chain().focus().setTextSelection(r).run();
  const dom = editor.view.domAtPos(r.from).node;
  (dom instanceof Element ? dom : dom.parentElement)?.scrollIntoView({ block: 'center' });
  return true;
}

/** 替换选区：选区内的文字没变就直接替换，否则按原文重新定位 */
async function replaceIn(editor: Editor, sel: SelectionInfo, replacement: string) {
  const doc = editor.state.doc;
  const r: { from: number; to: number } | null =
    sel.to <= doc.content.size && doc.textBetween(sel.from, sel.to, '\n\n').trim() === sel.quote
      ? { from: sel.from, to: sel.to }
      : findExact(editor, sel.quote);
  if (!r) {
    const res = applyEdits(editorToText(editor), [{ quote: sel.quote, replacement }]);
    if (!res.applied[0]) return false;
    editor.commands.setContent(textToHtml(res.text), { emitUpdate: false });
    return true;
  }
  const chain = editor.chain().focus();
  if (!replacement.includes('\n')) chain.insertContentAt(r, { type: 'text', text: replacement });
  else chain.insertContentAt(r, textToHtml(replacement));
  chain.run();
  return true;
}
