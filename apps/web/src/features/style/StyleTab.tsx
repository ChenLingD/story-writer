import { useDraft } from '../../drafts.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { StyleGuide } from '@sw/shared';
import { put } from '../../api.ts';
import { Button, Field, Input, Textarea } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useStyle } from '../../queries.ts';

import { tr } from '../../i18n';
const EMPTY: StyleGuide = {
  voice: '',
  pov: '',
  tense: '',
  pacing: '',
  banned: [],
  samples: [],
  notes: '',
};

/** 风格卡（FR-8）：写作、节拍时作为【风格要求】发给模型 */
export function StyleTab({ projectId }: { projectId: string }) {
  const { data } = useStyle(projectId);
  if (!data) return null;
  // 只在首次加载时用服务器数据初始化；保存后 initial 更新，表单不重建
  return <StyleForm projectId={projectId} initial={data} />;
}

function StyleForm({ projectId, initial }: { projectId: string; initial: StyleGuide }) {
  const qc = useQueryClient();
  const [s, setS] = useDraft<StyleGuide>(`${projectId}.style`, { ...EMPTY, ...initial });
  const [bannedText, setBannedText] = useDraft(
    `${projectId}.style-banned`,
    initial.banned.join(tr('、')),
  );
  const patch = (p: Partial<StyleGuide>) => setS({ ...s, ...p });
  const next: StyleGuide = {
    ...s,
    banned: bannedText
      .split(/[,，、\n]/)
      .map((x) => x.trim())
      .filter(Boolean),
    samples: s.samples.filter((x) => x.trim()),
  };
  const dirty = JSON.stringify(next) !== JSON.stringify({ ...EMPTY, ...initial });

  const save = useMutation({
    mutationFn: () => put<StyleGuide>(`/projects/${projectId}/style`, next),
    onSuccess: (d) => qc.setQueryData(qk.style(projectId), d),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <p className="text-sm text-stone-500">
        {tr('写作和规划节拍时，这里的内容会作为【风格要求】发给模型。留空的项不发送。')}
      </p>
      <Field label={tr('文风')} tip={HELP.style_voice}>
        <Textarea rows={2} value={s.voice} onChange={(e) => patch({ voice: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr('人称视角')} tip={HELP.style_pov}>
          <Input
            value={s.pov}
            onChange={(e) => patch({ pov: e.target.value })}
            placeholder={tr('第三人称有限视角（林夏）')}
          />
        </Field>
        <Field label={tr('时态')} tip={HELP.style_tense}>
          <Input
            value={s.tense}
            onChange={(e) => patch({ tense: e.target.value })}
            placeholder={tr('过去时')}
          />
        </Field>
      </div>
      <Field label={tr('节奏')} tip={HELP.style_pacing}>
        <Input
          value={s.pacing}
          onChange={(e) => patch({ pacing: e.target.value })}
          placeholder={tr('场景转换干脆，对话推动情节')}
        />
      </Field>
      <Field
        label={tr('禁用词句（用顿号或逗号分隔）')}
        hint={tr('模型容易反复使用的词，例如：不禁、仿佛、嘴角勾起一抹')}
      >
        <Textarea rows={2} value={bannedText} onChange={(e) => setBannedText(e.target.value)} />
      </Field>
      <Field label={tr('其他要求')}>
        <Textarea rows={3} value={s.notes} onChange={(e) => patch({ notes: e.target.value })} />
      </Field>
      <div className="space-y-2">
        <div className="flex items-center">
          <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
            {tr('参考范文（模型模仿语感，不照搬内容）')}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => patch({ samples: [...s.samples, ''] })}
          >
            {tr('+ 添加范文')}
          </Button>
        </div>
        {s.samples.map((x, i) => (
          <div key={i} className="flex gap-2">
            <Textarea
              rows={4}
              className="flex-1 font-serif"
              value={x}
              aria-label={tr('参考范文{0}', i + 1)}
              onChange={(e) =>
                patch({ samples: s.samples.map((y, j) => (j === i ? e.target.value : y)) })
              }
            />
            <Button
              size="sm"
              variant="danger"
              onClick={() => patch({ samples: s.samples.filter((_, j) => j !== i) })}
            >
              {tr('删除')}
            </Button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? tr('保存中…') : tr('保存风格卡')}
        </Button>
        {save.isSuccess && !dirty && (
          <span className="text-xs text-emerald-600">{tr('✓ 已保存')}</span>
        )}
      </div>
    </div>
  );
}
