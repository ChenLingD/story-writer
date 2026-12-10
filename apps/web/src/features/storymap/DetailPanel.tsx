import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BibleEntryDTO,
  ChapterDTO,
  MapCommentDTO,
  StoryEdgeDTO,
  StoryMapDTO,
  StoryNodeDTO,
} from '@sw/shared';
import { del, get, post, put } from '../../api.ts';
import { Button, Field, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';

export const EDGE_KINDS: Record<StoryEdgeDTO['kind'], string> = {
  sequence: '先后',
  cause: '因果',
  foreshadow: '伏笔 → 回收',
  conflict: '冲突',
};

const FIELD_LABEL: Record<string, string> = {
  title: '标题',
  description: '简述',
  story_time: '故事内时间',
  story_time_sort: '时间顺序',
  plotline: '剧情线',
  importance: '重要程度',
  kind: '类型',
  character_ids: '人物',
};

export type Selection = { kind: 'node' | 'edge'; id: string } | null;

export function DetailPanel({
  projectId,
  map,
  selection,
  chapters,
  characters,
  onChanged,
  onClose,
  onJump,
  onFork,
}: {
  projectId: string;
  map: StoryMapDTO;
  selection: NonNullable<Selection>;
  chapters: ChapterDTO[];
  characters: BibleEntryDTO[];
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onJump: (n: StoryNodeDTO) => void;
  onFork: (n: StoryNodeDTO) => void;
}) {
  const node = selection.kind === 'node' ? map.nodes.find((n) => n.id === selection.id) : undefined;
  const edge = selection.kind === 'edge' ? map.edges.find((e) => e.id === selection.id) : undefined;
  if (!node && !edge)
    return (
      <aside className="w-80 shrink-0 border-l border-stone-200 p-4 text-sm text-stone-500 dark:border-stone-800">
        这个节点已经不存在了。
      </aside>
    );
  return (
    <aside
      className="flex w-80 shrink-0 flex-col border-l border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-950"
      aria-label={node ? '节点详情' : '连线详情'}
    >
      <div className="flex items-center border-b border-stone-200 px-3 py-2 text-sm font-semibold dark:border-stone-800">
        {node ? (node.kind === 'foreshadow' ? '伏笔' : '事件') : '连线'}
        <button className="ml-auto text-stone-500" onClick={onClose} aria-label="关闭详情">
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
        {node && (
          <NodeDetail
            key={`${node.id}:${node.updated_at}`}
            projectId={projectId}
            node={node}
            chapters={chapters}
            characters={characters}
            onChanged={onChanged}
            onClose={onClose}
            onJump={onJump}
            onFork={onFork}
          />
        )}
        {edge && (
          <EdgeDetail
            key={edge.id}
            projectId={projectId}
            edge={edge}
            map={map}
            onChanged={onChanged}
            onClose={onClose}
          />
        )}
        <Comments
          projectId={projectId}
          targetKind={selection.kind}
          targetId={selection.id}
          onChanged={onChanged}
        />
      </div>
    </aside>
  );
}

function NodeDetail({
  projectId,
  node,
  chapters,
  characters,
  onChanged,
  onClose,
  onJump,
  onFork,
}: {
  projectId: string;
  node: StoryNodeDTO;
  chapters: ChapterDTO[];
  characters: BibleEntryDTO[];
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onJump: (n: StoryNodeDTO) => void;
  onFork: (n: StoryNodeDTO) => void;
}) {
  const base = `/projects/${projectId}/storymap/nodes/${node.id}`;
  const [d, setD] = useState(node);
  const patch = (p: Partial<StoryNodeDTO>) => setD({ ...d, ...p });
  const fields = [
    'kind',
    'title',
    'description',
    'chapter_id',
    'story_time',
    'story_time_sort',
    'character_ids',
    'importance',
    'plotline',
  ] as const;
  const dirty = fields.some((k) => JSON.stringify(d[k]) !== JSON.stringify(node[k]));
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => onChanged(),
  });
  const chName = (id: string) => characters.find((c) => c.id === id)?.name ?? '（已删除）';
  const show = (k: string, v: unknown) =>
    k === 'character_ids'
      ? (v as string[]).map(chName).join('、') || '无'
      : k === 'kind'
        ? v === 'foreshadow'
          ? '伏笔'
          : '事件'
        : String(v ?? '') || '（空）';
  const plotlines = [...new Set([node.plotline].filter(Boolean))];

  return (
    <div className="space-y-3">
      {node.status === 'proposed' && (
        <div className="rounded-md border border-sky-200 bg-sky-50 p-2 text-xs dark:border-sky-900 dark:bg-sky-950/40">
          <p className="mb-1.5 text-sky-800 dark:text-sky-300">
            AI 建议加入这个节点{node.reason && `（${node.reason}）`}。可以先改一改再加入。
          </p>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                act.mutate(() => post(`${base}/accept`, dirty ? { edited: pick(d, fields) } : {}))
              }
            >
              ✓ 加入故事图
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                act.mutate(async () => {
                  await post(`${base}/reject`);
                  onClose();
                })
              }
            >
              不要
            </Button>
          </div>
        </div>
      )}
      {node.pending && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs dark:border-amber-800 dark:bg-amber-950/30">
          <p className="mb-1 font-medium text-amber-900 dark:text-amber-200">按批注修订的建议</p>
          {node.pending.note && (
            <p className="mb-1.5 text-stone-700 dark:text-stone-300">💬 {node.pending.note}</p>
          )}
          <ul className="mb-2 space-y-1">
            {Object.entries(node.pending)
              .filter(([k]) => k !== 'note')
              .map(([k, v]) => (
                <li key={k}>
                  <span className="text-stone-500">{FIELD_LABEL[k] ?? k}：</span>
                  <del className="text-red-700 dark:text-red-300">
                    {show(k, node[k as keyof StoryNodeDTO])}
                  </del>{' '}
                  →{' '}
                  <ins className="text-emerald-800 no-underline dark:text-emerald-300">
                    {show(k, v)}
                  </ins>
                </li>
              ))}
          </ul>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="primary"
              onClick={() => act.mutate(() => post(`${base}/pending/accept`))}
            >
              接受修改
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => act.mutate(() => post(`${base}/pending/reject`))}
            >
              不要
            </Button>
          </div>
        </div>
      )}

      <Field label="标题">
        <Input
          value={d.title}
          onChange={(e) => patch({ title: e.target.value })}
          aria-label="节点标题"
        />
      </Field>
      <Field label="简述">
        <Textarea
          rows={3}
          value={d.description}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="类型">
          <Select
            value={d.kind}
            onChange={(e) => patch({ kind: e.target.value as StoryNodeDTO['kind'] })}
          >
            <option value="event">事件</option>
            <option value="foreshadow">伏笔</option>
          </Select>
        </Field>
        <Field label="重要程度">
          <Select
            value={d.importance}
            onChange={(e) => patch({ importance: Number(e.target.value) })}
          >
            <option value={1}>次要</option>
            <option value={2}>一般</option>
            <option value={3}>关键</option>
          </Select>
        </Field>
      </div>
      <Field label="所属章节">
        <Select
          value={d.chapter_id ?? ''}
          onChange={(e) => patch({ chapter_id: e.target.value || null })}
          aria-label="所属章节"
        >
          <option value="">未定章节</option>
          {chapters.map((c, i) => (
            <option key={c.id} value={c.id}>
              第{i + 1}章 {c.title}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-[1fr_5rem] gap-2">
        <Field label="故事内时间" tip={HELP.map_story_time}>
          <Input
            value={d.story_time}
            placeholder="例如：十年前"
            onChange={(e) => patch({ story_time: e.target.value })}
          />
        </Field>
        <Field label="顺序" tip={HELP.map_story_order}>
          <Input
            type="number"
            value={d.story_time_sort ?? ''}
            onChange={(e) =>
              patch({ story_time_sort: e.target.value === '' ? null : Number(e.target.value) })
            }
          />
        </Field>
      </div>
      <Field label="剧情线" tip={HELP.map_plotline}>
        <Input
          value={d.plotline}
          list="sw-plotlines"
          placeholder="例如：主线"
          onChange={(e) => patch({ plotline: e.target.value })}
        />
        <datalist id="sw-plotlines">
          {plotlines.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </Field>
      {characters.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-stone-600 dark:text-stone-400">
            涉及人物
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {characters.map((c) => (
              <label key={c.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={d.character_ids.includes(c.id)}
                  onChange={(e) =>
                    patch({
                      character_ids: e.target.checked
                        ? [...d.character_ids, c.id]
                        : d.character_ids.filter((x) => x !== c.id),
                    })
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      )}
      {dirty && node.status === 'active' && (
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="primary"
            onClick={() => act.mutate(() => put(base, pick(d, fields)))}
          >
            保存
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setD(node)}>
            放弃修改
          </Button>
        </div>
      )}
      {act.error && <p className="text-xs text-red-600">{act.error.message}</p>}

      <div className="flex flex-wrap gap-1 border-t border-stone-200 pt-3 dark:border-stone-800">
        {node.chapter_id && (
          <Button size="sm" onClick={() => onJump(node)} tip={HELP.map_jump}>
            ↗ 跳到原文
          </Button>
        )}
        {node.status === 'active' && (
          <Button size="sm" variant="ghost" onClick={() => onFork(node)} tip={HELP.map_fork_here}>
            ⑂ 从这里分出新故事线
          </Button>
        )}
        {node.status === 'active' && (
          <Button
            size="sm"
            variant="danger"
            className="ml-auto"
            onClick={() => {
              if (confirm(`删除「${node.title}」？相关连线会一起删除。`))
                act.mutate(async () => {
                  await del(base);
                  onClose();
                });
            }}
          >
            删除
          </Button>
        )}
      </div>
      {node.anchor && (
        <p className="text-[11px] text-stone-500">原文定位：「{node.anchor.quote}」</p>
      )}
    </div>
  );
}

function pick<T extends object, K extends keyof T>(o: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
}

function EdgeDetail({
  projectId,
  edge,
  map,
  onChanged,
  onClose,
}: {
  projectId: string;
  edge: StoryEdgeDTO;
  map: StoryMapDTO;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
}) {
  const base = `/projects/${projectId}/storymap/edges/${edge.id}`;
  const title = (id: string) => map.nodes.find((n) => n.id === id)?.title ?? '?';
  const [label, setLabel] = useState(edge.label);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => onChanged(),
  });
  return (
    <div className="space-y-3">
      <p>
        「{title(edge.from_node_id)}」 → 「{title(edge.to_node_id)}」
      </p>
      {edge.status !== 'active' && (
        <div
          className={cx(
            'rounded-md border p-2 text-xs',
            edge.status === 'remove'
              ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30'
              : 'border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40',
          )}
        >
          <p className="mb-1.5">
            {edge.status === 'remove' ? 'AI 建议删除这条连线' : 'AI 建议加上这条连线'}
            {edge.reason && `：${edge.reason}`}
          </p>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                act.mutate(async () => {
                  await post(`${base}/accept`);
                  if (edge.status === 'remove') onClose();
                })
              }
            >
              {edge.status === 'remove' ? '删除' : '✓ 加上'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                act.mutate(async () => {
                  await post(`${base}/reject`);
                  if (edge.status === 'proposed') onClose();
                })
              }
            >
              {edge.status === 'remove' ? '保留' : '不要'}
            </Button>
          </div>
        </div>
      )}
      <Field label="关系" tip={HELP.map_edge_kind}>
        <Select
          aria-label="连线类型"
          value={edge.kind}
          onChange={(e) => act.mutate(() => put(base, { kind: e.target.value }))}
        >
          {Object.entries(EDGE_KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="说明（显示在线上）">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => label !== edge.label && act.mutate(() => put(base, { label }))}
        />
      </Field>
      <Button
        size="sm"
        variant="danger"
        onClick={() =>
          act.mutate(async () => {
            await del(base);
            onClose();
          })
        }
      >
        删除连线
      </Button>
      {act.error && <p className="text-xs text-red-600">{act.error.message}</p>}
    </div>
  );
}

function Comments({
  projectId,
  targetKind,
  targetId,
  onChanged,
}: {
  projectId: string;
  targetKind: 'node' | 'edge';
  targetId: string;
  onChanged: () => Promise<unknown>;
}) {
  const qc = useQueryClient();
  const base = `/projects/${projectId}/storymap/comments`;
  const key = ['map-comments', projectId, targetId];
  const { data = [] } = useQuery({
    queryKey: key,
    queryFn: () => get<MapCommentDTO[]>(`${base}/${targetId}`),
  });
  const [text, setText] = useState('');
  const refresh = async (list?: MapCommentDTO[]) => {
    if (list) qc.setQueryData(key, list);
    else await qc.invalidateQueries({ queryKey: key });
    await onChanged();
  };
  return (
    <section className="border-t border-stone-200 pt-3 dark:border-stone-800" aria-label="批注">
      <div className="mb-1 flex items-center gap-1 text-xs font-medium">
        💬 批注
        <HelpTip content={HELP.map_comments} />
      </div>
      <ul className="space-y-1.5">
        {data.map((c) => (
          <li
            key={c.id}
            className={cx(
              'flex items-start gap-1.5 text-xs',
              c.resolved && 'text-stone-400 line-through',
            )}
          >
            <input
              type="checkbox"
              className="mt-0.5"
              checked={c.resolved}
              aria-label="已解决"
              onChange={async (e) =>
                refresh(
                  await put<MapCommentDTO[]>(`${base}/${c.id}`, { resolved: e.target.checked }),
                )
              }
            />
            <span className="min-w-0 flex-1 whitespace-pre-wrap">{c.text}</span>
            <button
              className="text-stone-400 hover:text-red-600"
              aria-label="删除批注"
              onClick={async () => {
                await del(`${base}/${c.id}`);
                await refresh();
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-1"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const list = await post<MapCommentDTO[]>(base, {
            target_kind: targetKind,
            target_id: targetId,
            text,
          });
          setText('');
          await refresh(list);
        }}
      >
        <Input
          className="!py-1 text-xs"
          placeholder="例如：这件事应该发生在十年前"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="新批注"
        />
        <Button size="sm" type="submit" className="shrink-0" disabled={!text.trim()}>
          添加
        </Button>
      </form>
    </section>
  );
}
