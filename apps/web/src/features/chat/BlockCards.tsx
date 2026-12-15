import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO, SwBlock } from '@sw/shared';
import { beatsSchema, lengthBlockSchema, outlineSchema } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Button } from '../../components/ui.tsx';
import { qk, useProject } from '../../queries.ts';
import { useSetLength } from '../artifact/LengthBar.tsx';
import { useUI } from '../../store.ts';

import { withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';
export function BlockCard({
  block,
  projectId,
  chapterId,
  chapters,
  messageId,
}: {
  block: SwBlock;
  projectId: string;
  chapterId: string | null;
  chapters: ChapterDTO[];
  messageId?: string;
}) {
  if (block.error || block.value === undefined) {
    return <ParseErrorCard block={block} projectId={projectId} messageId={messageId} />;
  }
  if (block.kind === 'outline')
    return <OutlineCard value={block.value} projectId={projectId} truncated={block.truncated} />;
  if (block.kind === 'length') return <LengthCard value={block.value} projectId={projectId} />;
  if (block.kind === 'beats')
    return (
      <BeatsCard
        value={block.value}
        projectId={projectId}
        chapterId={chapterId}
        chapters={chapters}
        truncated={block.truncated}
      />
    );
  return (
    <pre className="rounded-lg border border-stone-200 p-3 text-xs whitespace-pre-wrap dark:border-stone-800">
      {JSON.stringify(block.value, null, 2)}
    </pre>
  );
}

const BLOCK_LABEL: Record<string, string> = {
  outline: tr('大纲'),
  beats: tr('节拍'),
  proposals: tr('设定提议'),
  revision: tr('正文修改'),
  length: tr('篇幅建议'),
};

/** 结构化块解析失败：先试"重新解析"（不调用模型，解析器改进后可恢复），不行再重新生成 */
function ParseErrorCard({
  block,
  projectId,
  messageId,
}: {
  block: SwBlock;
  projectId: string;
  messageId?: string;
}) {
  const qc = useQueryClient();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const reparse = async () => {
    if (!messageId) return;
    setState('busy');
    try {
      await post(`/messages/${messageId}/reparse`);
      await qc.invalidateQueries({ queryKey: qk.conversation(projectId) });
      setState('failed'); // 成功时卡片会被替换掉；还在说明仍然解析不了
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-950">
      <p className="mb-1 font-medium">
        {tr('AI 返回的')}
        {BLOCK_LABEL[block.kind] ?? block.kind}
        {tr('格式有误，没能显示成卡片。')}
      </p>
      <p className="mb-2 text-stone-500">
        {state === 'failed'
          ? tr('重新解析后仍然不行，可以点下方的"重新生成"让 AI 再写一次。')
          : tr('可以先点"重新解析"（不重新调用 AI）；不行再点下方的"重新生成"。')}
      </p>
      {messageId && (
        <Button
          size="sm"
          disabled={state === 'busy'}
          onClick={reparse}
          tip={tr('用最新的解析规则重新读取这条回复，不调用 AI、不花费 token。')}
        >
          {state === 'busy' ? tr('解析中…') : tr('↻ 重新解析')}
        </Button>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-stone-500">{tr('查看原始输出和错误')}</summary>
        <p className="mt-1 text-stone-500">{block.error}</p>
        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap">{block.raw}</pre>
      </details>
    </div>
  );
}

function Card({
  title,
  children,
  actions,
  note,
}: {
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900">
      <div className="border-b border-stone-200 bg-stone-100 px-3 py-1.5 text-xs font-medium dark:border-stone-800 dark:bg-stone-800">
        {title}
      </div>
      <div className="px-3 py-2 text-sm">{children}</div>
      {note && <p className="px-3 pb-1 text-xs text-amber-600">{note}</p>}
      <div className="flex flex-wrap gap-2 border-t border-stone-200 px-3 py-2 dark:border-stone-800">
        {actions}
      </div>
    </div>
  );
}

/** AI 建议的篇幅：采用后，写正文就按这个字数来 */
function LengthCard({ value, projectId }: { value: unknown; projectId: string }) {
  const { data: project } = useProject(projectId);
  const set = useSetLength(projectId);
  const setTab = useUI((s) => s.setTab);
  const parsed = lengthBlockSchema.safeParse(value);
  if (!parsed.success || !project) return null;
  const v = parsed.data;
  const ok = (n: number | null) => (n && n >= 100 ? n : null);
  const per = ok(
    v.chapter_words ??
      (v.total_words && v.chapters ? Math.round(v.total_words / v.chapters) : null),
  );
  const total = ok(v.total_words ?? (per && v.chapters ? per * v.chapters : null));
  if (!per && !total) return null;
  const used = project.chapter_words === per && project.target_words === total;
  return (
    <Card
      title={tr('📏 篇幅建议')}
      actions={
        used ? (
          <>
            <span className="self-center text-xs text-emerald-600">
              {tr('✓ 已采用，之后写正文按这个字数来')}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setTab('outline')}>
              {tr('去调整')}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="primary"
            disabled={set.isPending}
            onClick={() => set.mutate({ target_words: total, chapter_words: per })}
          >
            {tr('采用')}
          </Button>
        )
      }
    >
      <p>
        {[
          total && tr('全书约 {0}', withUnit(total, project.length_unit)),
          v.chapters && tr('{0} 章', v.chapters),
          per && tr('每章约 {0}', withUnit(per, project.length_unit)),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {v.reason && <p className="mt-1 text-xs text-stone-500">{v.reason}</p>}
      {set.error && <p className="mt-1 text-xs text-red-600">{set.error.message}</p>}
    </Card>
  );
}

function OutlineCard({
  value,
  projectId,
  truncated,
}: {
  value: unknown;
  projectId: string;
  truncated?: boolean;
}) {
  const qc = useQueryClient();
  const setTab = useUI((s) => s.setTab);
  const [done, setDone] = useState<string | null>(null);
  const parsed = outlineSchema.safeParse(value);
  if (!parsed.success)
    return (
      <BlockCard
        block={{ kind: 'outline', raw: JSON.stringify(value), error: tr('大纲格式不符') }}
        projectId={projectId}
        chapterId={null}
        chapters={[]}
      />
    );
  const o = parsed.data;

  const apply = async (withChapters: boolean) => {
    await put(`/projects/${projectId}/outline`, o);
    if (withChapters) await post(`/projects/${projectId}/chapters/from-outline`);
    await Promise.all([
      qc.invalidateQueries({ queryKey: qk.outline(projectId) }),
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
    ]);
    setDone(withChapters ? tr('已应用大纲并创建章节') : tr('已应用到大纲'));
    setTab('outline');
  };

  return (
    <Card
      title={tr('📑 大纲')}
      note={truncated ? tr('输出可能被截断，请检查是否完整') : undefined}
      actions={
        done ? (
          <span className="text-xs text-emerald-600">✓ {done}</span>
        ) : (
          <>
            <Button size="sm" variant="primary" onClick={() => apply(true)}>
              {tr('应用并创建章节')}
            </Button>
            <Button size="sm" onClick={() => apply(false)}>
              {tr('只应用到大纲')}
            </Button>
          </>
        )
      }
    >
      {o.logline && <p className="font-medium">{o.logline}</p>}
      {o.synopsis && <p className="mt-1 text-stone-600 dark:text-stone-400">{o.synopsis}</p>}
      {o.chapters.length > 0 && (
        <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-stone-700 dark:text-stone-300">
          {o.chapters.map((c, i) => (
            <li key={i}>
              <span className="font-medium">{c.title}</span>
              {c.gist && <span className="text-stone-500"> —— {c.gist}</span>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function BeatsCard({
  value,
  projectId,
  chapterId,
  chapters,
  truncated,
}: {
  value: unknown;
  projectId: string;
  chapterId: string | null;
  chapters: ChapterDTO[];
  truncated?: boolean;
}) {
  const qc = useQueryClient();
  const setChapter = useUI((s) => s.setChapter);
  const setTab = useUI((s) => s.setTab);
  const [done, setDone] = useState(false);
  const parsed = beatsSchema.safeParse(value);
  const idx = chapters.findIndex((c) => c.id === chapterId);
  if (!parsed.success)
    return (
      <BlockCard
        block={{ kind: 'beats', raw: JSON.stringify(value), error: tr('节拍格式不符') }}
        projectId={projectId}
        chapterId={null}
        chapters={[]}
      />
    );

  const apply = async () => {
    if (!chapterId) return;
    await put(`/projects/${projectId}/chapters/${chapterId}/beats`, {
      beats: parsed.data,
      confirmed: false,
    });
    await Promise.all([
      qc.invalidateQueries({ queryKey: qk.beats(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
    ]);
    setChapter(chapterId);
    setTab('text');
    setDone(true);
  };

  return (
    <Card
      title={tr('🎬 第{0}章节拍', idx + 1)}
      note={truncated ? tr('输出可能被截断，请检查是否完整') : undefined}
      actions={
        done ? (
          <span className="text-xs text-emerald-600">
            {tr('✓ 已放到正文上方，编辑后点"确认节拍"')}
          </span>
        ) : (
          <Button size="sm" variant="primary" disabled={idx < 0} onClick={apply}>
            {tr('采用这组节拍（可再编辑）')}
          </Button>
        )
      }
    >
      <ol className="list-decimal space-y-1 pl-5">
        {parsed.data.map((b, i) => (
          <li key={i}>
            {b.text}
            {b.notes && (
              <span className="text-xs text-stone-500">
                {tr('（')}
                {b.notes}
                {tr('）')}
              </span>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
