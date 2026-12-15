import { useState } from 'react';
import type { ArtifactTab } from '../../store.ts';

import { tr } from '../../i18n';

/** 每个标签页"这里是什么 / 你要做什么"：直接显示在页面上，不用悬停去找 */
type IntroKey = ArtifactTab | 'map' | 'characters';
const INTRO: Record<IntroKey, { what: string; todo: string }> = {
  text: {
    what: tr('这一章的正文。AI 写的内容直接出现在这里，你可以像在 Word 里一样随手改，自动保存。'),
    todo: tr(
      '想让 AI 写：在左边说"写第1章"。想让 AI 改：选中一段文字，或者在左边说"把第二段改得更紧张"。满意了点"✔ 标记定稿"。',
    ),
  },
  outline: {
    what: tr('整本书的骨架：讲什么故事、分几章、每章发生什么、打算写多长。'),
    todo: tr(
      '一般让 AI 根据聊天整理，你来改。篇幅也在这里定：定了每章字数，AI 写正文时就会照着写。',
    ),
  },
  bible: {
    what: tr('故事的资料库：人物、地点、势力、规则。写到相关内容时，AI 会自动翻出对应的条目来看。'),
    todo: tr(
      '聊天时 AI 会提议加新条目，点确认就进来了。也可以自己新建，或者导入 SillyTavern 的世界书和角色卡。',
    ),
  },
  style: {
    what: tr('告诉 AI 用什么样的文笔写：人称、节奏、不要用的词、你喜欢的范文。'),
    todo: tr('想到什么填什么，全部可以留空。最管用的是贴一两段你喜欢的文字当范文。'),
  },
  agenda: {
    what: tr('还没想好的事，和等你点头的建议，都在这里排队。'),
    todo: tr('逐条定下来或跳过。定下来的结论 AI 会一直记着，不会因为聊得太长而忘掉。'),
  },
  timeline: {
    what: tr('改了前面的章节之后，后面有没有对不上的地方，在这里检查和处理。'),
    todo: tr(
      '平时不用管。改过已写好的章节后来看一眼，AI 会列出冲突，你决定改后文、改前文，还是以后圆回来。',
    ),
  },
  map: {
    what: tr(
      '整本书的情节示意图。每章定稿后，AI 从正文里挑出关键事件和伏笔（🪝 埋下、还没交代的线索），一件事一张卡片，箭头表示哪件事引出了哪件事。',
    ),
    todo: tr(
      '蓝色虚线框是 AI 的建议：对的点"✓ 加入"，不要的点 ✕。加入以后，AI 规划节拍、写正文、改正文时会看到这一章的事件和还没回收的伏笔，减少写漏和前后矛盾。',
    ),
  },
  characters: {
    what: tr('每个人物的档案：经历过什么、现在什么状态、和谁是什么关系。每章定稿后 AI 自动更新。'),
    todo: tr(
      '从第 2 章起，写作时提到谁，AI 就会看到这个人截至上一章的状态、经历和关系。经历和状态自动生效；新人物和关系是建议，在右侧"待处理"里确认后才会用到。',
    ),
  },
};

const key = (t: IntroKey) => `sw.intro.${t}`;

export function TabIntro({ tab }: { tab: IntroKey }) {
  const [, refresh] = useState(0);
  const closed = localStorage.getItem(key(tab)) === '0';
  const set = (open: boolean) => {
    localStorage.setItem(key(tab), open ? '1' : '0');
    refresh((n) => n + 1);
  };
  if (closed)
    return (
      <button
        className="shrink-0 px-6 py-1 text-left text-xs text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
        onClick={() => set(true)}
      >
        {tr('ⓘ 这一页是做什么的？')}
      </button>
    );
  const intro = INTRO[tab];
  return (
    <div
      role="note"
      className="flex shrink-0 items-start gap-3 border-b border-sky-200 bg-sky-50 px-6 py-2 text-xs leading-relaxed text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p>
          <b>{tr('这是什么：')}</b>
          {intro.what}
        </p>
        <p>
          <b>{tr('怎么用：')}</b>
          {intro.todo}
        </p>
      </div>
      <button
        className="shrink-0 underline opacity-70 hover:opacity-100"
        onClick={() => set(false)}
      >
        {tr('知道了')}
      </button>
    </div>
  );
}
