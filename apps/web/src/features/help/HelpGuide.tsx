import { Button, Dialog } from '../../components/ui.tsx';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { useUI, type ArtifactTab } from '../../store.ts';

import { tr } from '../../i18n';

interface Row {
  want: string;
  how: string;
  go?: () => void;
}

const STEPS = [
  { n: '1', title: tr('聊构思'), desc: tr('在左边随便聊，AI 帮你把想法变具体。') },
  { n: '2', title: tr('定大纲'), desc: tr('点"▶ 整理成大纲"，AI 列出章节，你确认或修改。') },
  { n: '3', title: tr('写一章'), desc: tr('在左边说"写第1章"，正文直接出现在右边。') },
  {
    n: '4',
    title: tr('改和定稿'),
    desc: tr('自己改，或选中文字让 AI 改。满意了标记定稿，写下一章。'),
  },
];

const WORDS: [string, string][] = [
  [
    tr('节拍'),
    tr(
      '这一章依次发生的几件事。写正文前先列出来，你能提前看到 AI 打算怎么写。不想列也可以直接写。',
    ),
  ],
  [
    tr('定稿'),
    tr('告诉 AI"这一章写完了"。它会生成摘要、记录人物变化，写后面章节时不会忘。之后仍然可以改。'),
  ],
  [tr('设定集'), tr('人物、地点、规则的资料库。相当于 SillyTavern 的世界书。')],
  [tr('常驻'), tr('设定集里勾了"常驻"的条目，每次都会发给 AI；没勾的，提到关键词才发。')],
  [tr('故事线'), tr('同一个故事的另一种走向。分出去随便改，原来的那条不受影响。')],
];

/** 顶栏"❓ 怎么用"：按"我想做什么"查该去哪里，可以直接跳过去 */
export function HelpButton() {
  const setHelpOpen = useUI((s) => s.setHelpOpen);
  return (
    <Tip content={HELP.help_open}>
      <button
        className="shrink-0 rounded px-2 py-1 text-sm hover:bg-stone-200 dark:hover:bg-stone-800"
        onClick={() => setHelpOpen(true)}
      >
        {tr('❓ 怎么用')}
      </button>
    </Tip>
  );
}

export function HelpGuide() {
  const open = useUI((s) => s.helpOpen);
  const ui = useUI.getState();
  const inProject = useUI((s) => !!s.projectId);
  const close = () => ui.setHelpOpen(false);
  const tab = (t: ArtifactTab) => () => {
    ui.setView('write');
    ui.setTab(t);
  };
  const rows: Row[] = [
    {
      want: tr('让 AI 写一章正文'),
      how: tr(
        '左边对话框里说"写第1章"，或点"更多操作 → ✍ 写第1章"。正文写到右边，不会留在聊天里。',
      ),
      go: tab('text'),
    },
    {
      want: tr('规定写多长'),
      how: tr('大纲页最上面的"篇幅"。也可以直接和 AI 说"我想写个中篇，每章三千字"。'),
      go: tab('outline'),
    },
    {
      want: tr('改已经写好的正文'),
      how: tr('直接打字改；选中一段让 AI 改；加批注让 AI 一起改；或在左边说要怎么改。'),
      go: tab('text'),
    },
    {
      want: tr('让 AI 记住人物和世界规则'),
      how: tr('放进设定集。聊天中出现的新设定，AI 会提议加进来。'),
      go: tab('bible'),
    },
    {
      want: tr('换一种文笔'),
      how: tr('风格卡里写要求，或贴一段你喜欢的范文。'),
      go: tab('style'),
    },
    {
      want: tr('记下还没想好的事'),
      how: tr('待办。定下来之后 AI 会一直记得结论。'),
      go: tab('agenda'),
    },
    {
      want: tr('改了前面，怕后面对不上'),
      how: tr('时间线页会检查后面哪些地方有矛盾。'),
      go: tab('timeline'),
    },
    {
      want: tr('看整个故事的脉络'),
      how: tr('故事图：每章的关键事件和伏笔连成一张图。定稿后自动更新。'),
      go: () => ui.setView('map'),
    },
    {
      want: tr('看人物经历了什么、彼此什么关系'),
      how: tr('人物页：每个人的经历、当前状态、关系图。'),
      go: () => ui.setView('characters'),
    },
    {
      want: tr('让 AI 按我自己的套路做事'),
      how: tr('设置 → 提示词模板 → 我的模板。里面有写法说明和例子。'),
      go: () => ui.openSettings('prompts'),
    },
    {
      want: tr('导入草稿、世界书、角色卡，或导出成书'),
      how: tr('顶栏"📦 导入 / 导出"。'),
    },
    {
      want: tr('撤销 AI 或自己的修改'),
      how: tr('正文上方的 ↶，或 Ctrl+Z。更早的版本在"🕘 历史"里。'),
      go: tab('text'),
    },
  ];
  return (
    <Dialog open={open} onClose={close} title={tr('怎么用 Story Writer')} wide>
      <div className="space-y-6 text-sm">
        <section>
          <h3 className="mb-1 font-medium">{tr('左边说话，右边出作品')}</h3>
          <p className="mb-3 text-stone-600 dark:text-stone-400">
            {tr('左边是和 AI 的对话，用来商量和下指令。右边是作品本身：正文、大纲和各种资料。')}
          </p>
          <ol className="grid gap-2 sm:grid-cols-4">
            {STEPS.map((s) => (
              <li
                key={s.n}
                className="rounded-lg border border-stone-200 bg-white p-3 dark:border-stone-700 dark:bg-stone-800"
              >
                <p className="font-medium">
                  {s.n}. {s.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  {s.desc}
                </p>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className="mb-2 font-medium">{tr('我想……该去哪里？')}</h3>
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {rows.map((r) => (
              <li key={r.want} className="grid grid-cols-[12rem_1fr_5rem] items-center gap-3 py-2">
                <span className="font-medium">{r.want}</span>
                <span className="text-stone-600 dark:text-stone-400">{r.how}</span>
                {r.go && inProject ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      close();
                      r.go!();
                    }}
                  >
                    {tr('带我去')}
                  </Button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="mb-2 font-medium">{tr('几个词是什么意思')}</h3>
          <dl className="space-y-1.5">
            {WORDS.map(([w, d]) => (
              <div key={w} className="grid grid-cols-[6rem_1fr] gap-3">
                <dt className="font-medium">{w}</dt>
                <dd className="text-stone-600 dark:text-stone-400">{d}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}
