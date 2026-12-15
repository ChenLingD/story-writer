import { useDraft } from '../../drafts.ts';
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, put } from '../../api.ts';
import { Button, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useTemplates } from '../../queries.ts';
import { CustomTemplateForm, TemplateGuide } from './CustomTemplates.tsx';
import { PROMPT_GROUPS, PROMPT_INFO, type TemplateExample } from './promptInfo.ts';
import { PromptReader, TemplateTextarea } from './PromptReader.tsx';

import { tr } from '../../i18n';

interface PromptItem {
  key: string;
  content: string;
  default: string;
  is_custom: boolean;
}

const varsOf = (s: string) => [...new Set([...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!))];
/** 模板里要求 AI 输出的结构化块（程序靠它显示卡片） */
const blocksOf = (s: string) => [...new Set([...s.matchAll(/```(sw:[a-z_]+)/g)].map((m) => m[1]!))];

/** 设置 → 提示词模板：左边是模板列表（自己的在最上面），右边阅读 / 修改 */
export function PromptsSection() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: qk.prompts,
    queryFn: () => get<PromptItem[]>('/prompts'),
  });
  const { data: mine = [] } = useTemplates();
  // 'guide' = 说明页；'new' = 新建；'t:<id>' = 我的模板；其余为内置模板的 key
  const [selected, setSelected] = useState<string>('guide');
  const [example, setExample] = useState<TemplateExample | null>(null);
  /** 刚从"新建"存下来的模板：沿用同一个表单，撤销记录才不会丢 */
  const [adopted, setAdopted] = useState<{ id: string; key: string } | null>(null);
  const [newCount, setNewCount] = useState(0);
  const item = data.find((p) => p.key === selected);
  const custom = selected.startsWith('t:') ? mine.find((t) => t.id === selected.slice(2)) : null;

  const entry = (key: string, label: ReactNode, badge?: ReactNode) => (
    <li key={key}>
      <button
        aria-current={selected === key || undefined}
        className={cx(
          'flex w-full items-center gap-1 rounded px-2 py-1 text-left',
          selected === key
            ? 'bg-stone-200 font-medium dark:bg-stone-800'
            : 'hover:bg-stone-100 dark:hover:bg-stone-800',
        )}
        onClick={() => setSelected(key)}
      >
        <span className="min-w-0 flex-1">{label}</span>
        {badge}
      </button>
    </li>
  );

  const newKey = `new:${newCount}:${example?.name ?? ''}`;
  const formKey = !custom ? newKey : adopted?.id === custom.id ? adopted.key : custom.id;

  return (
    <div className="flex gap-5">
      <nav className="w-48 shrink-0 text-sm" aria-label={tr('模板列表')}>
        <h3 className="px-2 pb-1 font-semibold">{tr('我的模板')}</h3>
        <ul className="space-y-0.5">
          {entry('guide', tr('怎么写自己的模板'))}
          {mine.map((t) =>
            entry(
              `t:${t.id}`,
              t.name,
              !t.enabled && <span className="text-xs text-stone-500">{tr('停用')}</span>,
            ),
          )}
        </ul>
        <Button
          size="sm"
          variant="primary"
          className="mt-2 w-full"
          onClick={() => {
            setExample(null);
            setSelected('new');
          }}
          tip={HELP.template_new}
        >
          {tr('+ 新建模板')}
        </Button>
        <h3 className="mt-5 border-t border-stone-200 px-2 pt-3 font-semibold dark:border-stone-800">
          {tr('内置模板')}
        </h3>
        {PROMPT_GROUPS.map((g) => (
          <div key={g}>
            <p className="px-2 pt-3 pb-1 text-xs text-stone-500">{g}</p>
            <ul className="space-y-0.5">
              {data
                .filter((p) => PROMPT_INFO[p.key]?.group === g)
                .map((p) =>
                  entry(
                    p.key,
                    PROMPT_INFO[p.key]!.label,
                    p.is_custom && <span className="text-xs text-amber-600">{tr('已修改')}</span>,
                  ),
                )}
            </ul>
          </div>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        {selected === 'guide' && (
          <TemplateGuide
            onUse={(x) => {
              setExample(x);
              setSelected('new');
            }}
          />
        )}
        {(selected === 'new' || custom) && (
          <CustomTemplateForm
            key={formKey}
            template={custom ?? null}
            example={example}
            onSaved={(t) => {
              if (!custom) {
                setAdopted({ id: t.id, key: newKey });
                setNewCount(newCount + 1);
              }
              setSelected(`t:${t.id}`);
            }}
            onDeleted={() => setSelected('guide')}
          />
        )}
        {item && (
          <BuiltinPrompt
            key={`${item.key}:${item.content}`}
            item={item}
            onSaved={(d) => qc.setQueryData(qk.prompts, d)}
          />
        )}
      </div>
    </div>
  );
}

function BuiltinPrompt({
  item,
  onSaved,
}: {
  item: PromptItem;
  onSaved: (d: PromptItem[]) => void;
}) {
  const info = PROMPT_INFO[item.key];
  const [draft, setDraft] = useDraft(`prompt.${item.key}`, item.content);
  const [editing, setEditing] = useState(draft !== item.content);
  const missing = blocksOf(item.default).filter((b) => !draft.includes(b));
  const save = useMutation({
    mutationFn: () => put<PromptItem[]>(`/prompts/${item.key}`, { content: draft }),
    onSuccess: onSaved,
  });
  const reset = useMutation({
    mutationFn: () => del<PromptItem[]>(`/prompts/${item.key}`),
    onSuccess: onSaved,
  });
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{info?.label ?? item.key}</h3>
          <p className="mt-0.5 text-sm text-stone-600 dark:text-stone-400">
            {tr('什么时候用：')}
            {info?.when}
          </p>
        </div>
        {!editing && (
          <Button size="sm" onClick={() => setEditing(true)} tip={HELP.prompt_edit}>
            {tr('✎ 修改')}
          </Button>
        )}
        {item.is_custom && (
          <Button size="sm" disabled={reset.isPending} onClick={() => reset.mutate()}>
            {tr('恢复默认')}
          </Button>
        )}
      </div>

      {editing ? (
        <>
          <ul className="list-disc space-y-1 rounded-md bg-stone-100 py-3 pr-3 pl-7 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300">
            <li>{tr('## 开头的行是小标题，- 开头的行是要点。')}</li>
            <li>{tr('两层花括号里的是变量，发送时会换成实际内容。')}</li>
            <li>{tr('只想加几条自己的要求？不用改这里，新建一个"我的模板"更省事。')}</li>
          </ul>
          <TemplateTextarea
            label={tr('模板内容')}
            rows={20}
            vars={varsOf(item.default)}
            value={draft}
            onChange={setDraft}
          />
          {missing.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {tr(
                '模板里少了输出格式（{0}）。程序靠它识别 AI 的回复，没有的话结果可能显示不成卡片。',
                missing.join(', '),
              )}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="primary"
              disabled={draft === item.content || save.isPending}
              onClick={() => save.mutate()}
            >
              {tr('保存')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDraft(item.content);
                setEditing(false);
              }}
            >
              {tr('取消')}
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
          <PromptReader text={item.content} />
        </div>
      )}
    </div>
  );
}
