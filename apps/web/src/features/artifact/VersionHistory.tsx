import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChapterVersionDTO } from '@sw/shared';
import { get, post } from '../../api.ts';
import { ChapterDiff } from '../../components/ChapterDiff.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { Button, Drawer, cx } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { SOURCE_LABEL } from '../../labels.ts';
import { qk, useContent } from '../../queries.ts';

import { useUnit, withUnit } from '../../wordUnit.ts';
import { tr } from '../../i18n';
type VersionMeta = Omit<ChapterVersionDTO, 'content'>;

const when = (s: string) =>
  new Date(s).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** 章节版本历史：列表、预览、任意两版对比、恢复（恢复也是新版本，不丢历史） */
export function VersionHistory({
  projectId,
  chapterId,
  open,
  onClose,
}: {
  projectId: string;
  chapterId: string;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const unit = useUnit(projectId);
  const base = `/projects/${projectId}/chapters/${chapterId}`;
  const { data: head } = useContent(projectId, chapterId);
  const headId = head && 'id' in head ? head.id : null;
  const { data: versions = [] } = useQuery({
    queryKey: qk.versions(projectId, chapterId),
    queryFn: () => get<VersionMeta[]>(`${base}/versions`),
    enabled: open,
  });
  /** 勾选用于对比的版本（最多两个） */
  const [picked, setPicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  // 手动修改会原地更新同一个版本，所以带上修改时间
  const stamp = (id: string) => versions.find((v) => v.id === id)?.updated_at;
  const fetchVersion = (id: string) =>
    qc.fetchQuery({
      queryKey: ['version', id, stamp(id)],
      queryFn: () => get<ChapterVersionDTO>(`${base}/versions/${id}`),
      staleTime: Infinity,
    });

  // 对比：两个勾选按时间先后；只勾一个时和当前版本比
  const pair = (() => {
    if (picked.length === 2) {
      const [a, b] = picked.map((id) => versions.find((v) => v.id === id)!);
      return a!.created_at <= b!.created_at ? [a!.id, b!.id] : [b!.id, a!.id];
    }
    if (picked.length === 1 && headId && picked[0] !== headId) return [picked[0]!, headId];
    return null;
  })();
  const { data: diff } = useQuery({
    queryKey: ['version-diff', pair?.map((id) => `${id}@${stamp(id)}`).join(':')],
    queryFn: async () => {
      const [a, b] = await Promise.all(pair!.map(fetchVersion));
      return { before: a!, after: b! };
    },
    enabled: !!pair,
  });
  const { data: previewData } = useQuery({
    queryKey: ['version-preview', preview, preview && stamp(preview)],
    queryFn: () => fetchVersion(preview!),
    enabled: !!preview && !pair,
  });

  const restore = async (id: string) => {
    const v = await post<ChapterVersionDTO>(`${base}/versions/${id}/restore`);
    qc.setQueryData(qk.content(projectId, chapterId), v);
    await Promise.all([
      qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
      qc.invalidateQueries({ queryKey: ['branches', projectId] }),
    ]);
    setPicked([]);
    setPreview(null);
  };

  const toggle = (id: string) =>
    setPicked((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.slice(-1), id].slice(-2),
    );
  const label = (id: string) => {
    const v = versions.find((x) => x.id === id);
    return v ? `${SOURCE_LABEL[v.source] ?? v.source} ${when(v.created_at)}` : '';
  };

  return (
    <Drawer open={open} onClose={onClose} title={tr('版本历史')} wide={!!pair}>
      <div className={cx('gap-4', pair && 'grid grid-cols-[16rem_1fr]')}>
        <div>
          <p className="mb-2 flex items-center gap-1 text-xs text-stone-500">
            {tr('勾选版本可以对比')}
            <HelpTip content={HELP.version_compare} />
          </p>
          <ul className="space-y-1" aria-label={tr('版本列表')}>
            {versions.map((v) => {
              const isHead = headId === v.id;
              const others = v.branches ?? [];
              return (
                <li key={v.id}>
                  <div
                    className={cx(
                      'flex gap-2 rounded-lg border px-2 py-2 text-sm',
                      preview === v.id || picked.includes(v.id)
                        ? 'border-stone-800 dark:border-stone-200'
                        : 'border-stone-200 dark:border-stone-800',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={picked.includes(v.id)}
                      onChange={() => toggle(v.id)}
                      aria-label={tr('对比 {0}', label(v.id))}
                    />
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        setPicked([]);
                        setPreview(preview === v.id ? null : v.id);
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{SOURCE_LABEL[v.source] ?? v.source}</span>
                        {isHead && (
                          <span className="rounded bg-emerald-100 px-1 text-xs text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                            {tr('当前')}
                          </span>
                        )}
                        {others.map((n) => (
                          <span
                            key={n}
                            className="rounded bg-sky-100 px-1 text-[11px] text-sky-800 dark:bg-sky-900/50 dark:text-sky-200"
                          >
                            🌿 {n}
                          </span>
                        ))}
                        <span className="ml-auto text-xs text-stone-500">
                          {withUnit(v.word_count, unit)}
                        </span>
                      </div>
                      <div className="text-xs text-stone-500">
                        {when(v.updated_at)}
                        {v.note && ` · ${v.note}`}
                      </div>
                    </button>
                  </div>
                  {preview === v.id && !pair && previewData && (
                    <div className="mt-1 space-y-2 rounded-lg bg-white p-3 dark:bg-stone-950">
                      <pre className="prose-story max-h-72 overflow-auto text-sm whitespace-pre-wrap">
                        {previewData.content}
                      </pre>
                      {!isHead && (
                        <div className="flex gap-2">
                          <Button size="sm" variant="primary" onClick={() => restore(v.id)}>
                            {tr('恢复到这个版本')}
                          </Button>
                          <Button size="sm" onClick={() => setPicked([v.id])}>
                            {tr('和当前对比')}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {versions.length === 0 && (
              <p className="text-sm text-stone-500">{tr('还没有版本。')}</p>
            )}
          </ul>
          <p className="mt-4 text-xs text-stone-500">
            {tr('恢复会生成一个新版本，不会删除任何历史。标着 🌿 的是各条故事线正在用的版本。')}
          </p>
        </div>
        {pair && (
          <section aria-label={tr('版本对比')} className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-red-700 dark:text-red-400">
                {tr('旧：')}
                {label(pair[0]!)}
              </span>
              <span>→</span>
              <span className="text-emerald-700 dark:text-emerald-400">
                {tr('新：')}
                {pair[1] === headId ? tr('当前版本') : label(pair[1]!)}
              </span>
              <span className="ml-auto flex gap-1">
                {pair[0] !== headId && (
                  <Button size="sm" onClick={() => restore(pair[0]!)}>
                    {tr('恢复旧的')}
                  </Button>
                )}
                {pair[1] !== headId && (
                  <Button size="sm" onClick={() => restore(pair[1]!)}>
                    {tr('恢复新的')}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setPicked([])}>
                  {tr('关闭对比')}
                </Button>
              </span>
            </div>
            {diff ? (
              <ChapterDiff before={diff.before.content} after={diff.after.content} />
            ) : (
              <p className="text-sm text-stone-500">{tr('载入中…')}</p>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}
