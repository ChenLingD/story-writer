import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ChapterDTO, SwBlock } from '@sw/shared';
import { beatsSchema, outlineSchema } from '@sw/shared';
import { post, put } from '../../api.ts';
import { Button } from '../../components/ui.tsx';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

export function BlockCard({
  block,
  projectId,
  chapterId,
  chapters,
}: {
  block: SwBlock;
  projectId: string;
  chapterId: string | null;
  chapters: ChapterDTO[];
}) {
  if (block.error || block.value === undefined) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-950">
        <p className="mb-1 font-medium">
          结构化内容解析失败（{block.kind}）：{block.error}
        </p>
        <p className="mb-1 text-stone-500">可以点"重新生成"，或换一个模型再试。原始输出：</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap">{block.raw}</pre>
      </div>
    );
  }
  if (block.kind === 'outline')
    return <OutlineCard value={block.value} projectId={projectId} truncated={block.truncated} />;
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
        block={{ kind: 'outline', raw: JSON.stringify(value), error: '大纲格式不符' }}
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
    setDone(withChapters ? '已应用大纲并创建章节' : '已应用到大纲');
    setTab('outline');
  };

  return (
    <Card
      title="📑 大纲"
      note={truncated ? '输出可能被截断，请检查是否完整' : undefined}
      actions={
        done ? (
          <span className="text-xs text-emerald-600">✓ {done}</span>
        ) : (
          <>
            <Button size="sm" variant="primary" onClick={() => apply(true)}>
              应用并创建章节
            </Button>
            <Button size="sm" onClick={() => apply(false)}>
              只应用到大纲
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
        block={{ kind: 'beats', raw: JSON.stringify(value), error: '节拍格式不符' }}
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
      title={`🎬 第${idx + 1}章节拍`}
      note={truncated ? '输出可能被截断，请检查是否完整' : undefined}
      actions={
        done ? (
          <span className="text-xs text-emerald-600">✓ 已放到正文上方，编辑后点"确认节拍"</span>
        ) : (
          <Button size="sm" variant="primary" disabled={idx < 0} onClick={apply}>
            采用这组节拍（可再编辑）
          </Button>
        )
      }
    >
      <ol className="list-decimal space-y-1 pl-5">
        {parsed.data.map((b, i) => (
          <li key={i}>
            {b.text}
            {b.notes && <span className="text-xs text-stone-500">（{b.notes}）</span>}
          </li>
        ))}
      </ol>
    </Card>
  );
}
