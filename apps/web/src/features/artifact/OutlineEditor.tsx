import { useDraft } from '../../drafts.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Outline, OutlineDTO } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Button, Field, Input, Textarea } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { LengthBar } from './LengthBar.tsx';
import { qk, useOutline, useTurn } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
const EMPTY: Outline = { logline: '', synopsis: '', arcs: [], chapters: [] };

export function OutlineEditor({ projectId }: { projectId: string }) {
  const { data } = useOutline(projectId);
  const qc = useQueryClient();
  const turn = useTurn(projectId);
  const streaming = useUI((s) => s.streaming);
  // draft 为 null 时显示服务器上的大纲
  const [draft, setDraft] = useDraft<Outline | null>(`${projectId}.outline`, null);
  const o = draft ?? data?.data ?? EMPTY;
  const dirty = draft !== null;

  const edit = (patch: Partial<Outline>) => setDraft({ ...o, ...patch });

  const save = useMutation({
    mutationFn: (x: Outline) =>
      put<OutlineDTO>(`/projects/${projectId}/outline`, {
        ...x,
        arcs: x.arcs.filter((a) => a.trim()),
      }),
    onSuccess: (d) => {
      qc.setQueryData(qk.outline(projectId), d);
      setDraft(null);
    },
  });
  const sync = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync(o);
      return post(`/projects/${projectId}/chapters/from-outline`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
  });

  const isEmpty = !o.logline && !o.synopsis && o.chapters.length === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-6">
      {isEmpty && !dirty && (
        <div className="rounded-lg border border-dashed border-stone-300 p-4 text-sm text-stone-500 dark:border-stone-700">
          <p>
            {tr('还没有大纲。先在左边和 AI 聊聊你的想法，然后让 AI 整理；也可以直接在下面填写。')}
          </p>
          <Button
            size="sm"
            className="mt-2"
            disabled={!!streaming}
            tip={HELP.act_outline}
            onClick={() => void turn({ mode: 'outline', input: '', chapter_id: null })}
          >
            {tr('▶ 让 AI 整理大纲')}
          </Button>
        </div>
      )}
      <LengthBar projectId={projectId} />
      <Field label={tr('一句话梗概')}>
        <Input value={o.logline} onChange={(e) => edit({ logline: e.target.value })} />
      </Field>
      <Field label={tr('故事梗概')}>
        <Textarea
          rows={5}
          value={o.synopsis}
          onChange={(e) => edit({ synopsis: e.target.value })}
        />
      </Field>
      <Field label={tr('主线 / 副线（每行一条）')}>
        <Textarea
          rows={3}
          value={o.arcs.join('\n')}
          onChange={(e) => edit({ arcs: e.target.value.split('\n') })}
        />
      </Field>

      <div className="space-y-2">
        <div className="text-xs font-medium text-stone-600 dark:text-stone-400">
          {tr('章节列表')}
        </div>
        {o.chapters.map((c, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="mt-1.5 w-6 text-right text-xs text-stone-400">{i + 1}</span>
            <Input
              className="!w-48"
              value={c.title}
              placeholder={tr('章节标题')}
              onChange={(e) =>
                edit({
                  chapters: o.chapters.map((x, j) =>
                    j === i ? { ...x, title: e.target.value } : x,
                  ),
                })
              }
            />
            <Input
              value={c.gist}
              placeholder={tr('本章内容')}
              onChange={(e) =>
                edit({
                  chapters: o.chapters.map((x, j) =>
                    j === i ? { ...x, gist: e.target.value } : x,
                  ),
                })
              }
            />
            <button
              className="mt-1.5 text-xs text-stone-400 hover:text-red-600"
              onClick={() => edit({ chapters: o.chapters.filter((_, j) => j !== i) })}
              aria-label={tr('删除')}
            >
              ✕
            </button>
          </div>
        ))}
        <Button
          size="sm"
          onClick={() => edit({ chapters: [...o.chapters, { title: '', gist: '' }] })}
        >
          {tr('+ 章节')}
        </Button>
      </div>

      <div className="flex gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
        <Button
          variant="primary"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate(o)}
        >
          {tr('保存大纲')}
        </Button>
        <Button
          disabled={o.chapters.length === 0 || sync.isPending}
          onClick={() => sync.mutate()}
          tip={tr('按下面的章节列表在左侧目录里创建章节；已存在的章节不会重复创建，只补上缺少的。')}
        >
          {tr('按大纲创建 / 补全章节')}
        </Button>
        {dirty && (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDraft(null)}
              tip={HELP.discard_draft}
            >
              {tr('放弃修改')}
            </Button>
            <span className="self-center text-xs text-amber-600">{tr('有未保存的修改')}</span>
          </>
        )}
        {save.error && (
          <span className="self-center text-xs text-red-600">{save.error.message}</span>
        )}
      </div>
    </div>
  );
}
