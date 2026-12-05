import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChapterVersionDTO } from '@sw/shared';
import { get, post } from '../../api.ts';
import { Button, Drawer, cx } from '../../components/ui.tsx';
import { SOURCE_LABEL } from '../../labels.ts';
import { qk, useContent } from '../../queries.ts';

/** 章节版本历史（M1 基础版：列表、预览、恢复；对比在 M3） */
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
  const { data: head } = useContent(projectId, chapterId);
  const { data: versions = [] } = useQuery({
    queryKey: qk.versions(projectId, chapterId),
    queryFn: () =>
      get<Omit<ChapterVersionDTO, 'content'>[]>(
        `/projects/${projectId}/chapters/${chapterId}/versions`,
      ),
    enabled: open,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const { data: preview } = useQuery({
    queryKey: ['version', selected],
    queryFn: () =>
      get<ChapterVersionDTO>(`/projects/${projectId}/chapters/${chapterId}/versions/${selected}`),
    enabled: !!selected,
  });

  const restore = async (id: string) => {
    const v = await post<ChapterVersionDTO>(
      `/projects/${projectId}/chapters/${chapterId}/versions/${id}/restore`,
    );
    qc.setQueryData(qk.content(projectId, chapterId), v);
    await Promise.all([
      qc.invalidateQueries({ queryKey: qk.versions(projectId, chapterId) }),
      qc.invalidateQueries({ queryKey: qk.chapters(projectId) }),
    ]);
    setSelected(null);
  };

  return (
    <Drawer open={open} onClose={onClose} title="版本历史">
      <ul className="space-y-1">
        {versions.map((v) => (
          <li key={v.id}>
            <button
              className={cx(
                'w-full rounded-lg border px-3 py-2 text-left text-sm',
                selected === v.id
                  ? 'border-stone-800 dark:border-stone-200'
                  : 'border-stone-200 dark:border-stone-800',
              )}
              onClick={() => setSelected(selected === v.id ? null : v.id)}
            >
              <div className="flex items-center gap-2">
                <span className="font-medium">{SOURCE_LABEL[v.source] ?? v.source}</span>
                {head && 'id' in head && head.id === v.id && (
                  <span className="rounded bg-emerald-100 px-1 text-xs text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                    当前
                  </span>
                )}
                <span className="ml-auto text-xs text-stone-500">
                  {v.word_count.toLocaleString()} 字
                </span>
              </div>
              <div className="text-xs text-stone-500">
                {new Date(v.updated_at).toLocaleString()}
                {v.note && ` · ${v.note}`}
              </div>
            </button>
            {selected === v.id && preview && (
              <div className="mt-1 space-y-2 rounded-lg bg-white p-3 dark:bg-stone-950">
                <pre className="prose-story max-h-72 overflow-auto text-sm whitespace-pre-wrap">
                  {preview.content}
                </pre>
                {!(head && 'id' in head && head.id === v.id) && (
                  <Button size="sm" variant="primary" onClick={() => restore(v.id)}>
                    恢复到这个版本
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
        {versions.length === 0 && <p className="text-sm text-stone-500">还没有版本。</p>}
      </ul>
      <p className="mt-4 text-xs text-stone-500">恢复会生成一个新版本，不会删除任何历史。</p>
    </Drawer>
  );
}
