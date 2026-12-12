import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export type HighlightItem = { id: string; quote: string; active?: boolean };

const key = new PluginKey<HighlightItem[]>('commentHighlight');

/** 在文档里找一段文字（只在单个段落内找），返回所有位置 */
function findAll(doc: PMNode, quote: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  if (!quote.trim()) return out;
  const q = quote.trim();
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textContent;
    let i = text.indexOf(q);
    // 跨段落的引文：至少标出它在第一段里的开头
    if (i < 0) {
      const head = q.split('\n')[0]!.trim();
      if (head.length >= 2 && head !== q) i = text.indexOf(head);
      if (i >= 0) out.push({ from: pos + 1 + i, to: pos + 1 + i + head.length });
      return false;
    }
    out.push({ from: pos + 1 + i, to: pos + 1 + i + q.length });
    return false;
  });
  return out;
}

/**
 * 批注高亮：用装饰（decoration）标出批注针对的原文，不改动正文内容。
 * 列表通过 setCommentHighlights 更新。
 */
export const CommentHighlight = Extension.create({
  name: 'commentHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin<HighlightItem[]>({
        key,
        state: {
          init: () => [],
          apply: (tr, value) => (tr.getMeta(key) as HighlightItem[] | undefined) ?? value,
        },
        props: {
          decorations(state) {
            const items = key.getState(state) ?? [];
            if (!items.length) return null;
            const decos: Decoration[] = [];
            for (const it of items) {
              const hit = findAll(state.doc, it.quote)[0];
              if (hit)
                decos.push(
                  Decoration.inline(hit.from, hit.to, {
                    class: it.active ? 'sw-comment sw-comment-active' : 'sw-comment',
                    'data-comment-id': it.id,
                  }),
                );
            }
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

export function setCommentHighlights(editor: Editor, items: HighlightItem[]) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(key, items).setMeta('addToHistory', false));
}

export function getCommentHighlights(editor: Editor): HighlightItem[] {
  return key.getState(editor.state) ?? [];
}
