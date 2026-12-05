import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BibleEntryDTO, BibleEntryInput, BibleType, StImportPreview } from '@sw/shared';
import { parseStFile } from '@sw/shared';
import { post } from '../../api.ts';
import { Button, Dialog, Select } from '../../components/ui.tsx';
import { BIBLE_TYPES } from '../../labels.ts';
import { qk } from '../../queries.ts';

interface Row {
  entry: BibleEntryInput;
  checked: boolean;
  duplicate: boolean;
  file: string;
}

/** 导入向导：选文件 → 预览（可改类型、取消勾选）→ 导入。导入后条目完全可编辑。 */
export function ImportDialog({
  projectId,
  open,
  onClose,
  existing,
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  existing: BibleEntryDTO[];
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [sources, setSources] = useState<{ file: string; preview: StImportPreview }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [result, setResult] = useState<number | null>(null);

  const reset = () => {
    setRows([]);
    setSources([]);
    setErrors([]);
    setResult(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    reset();
    const names = new Set(existing.map((e) => e.name.toLowerCase()));
    const nextRows: Row[] = [];
    const nextSources: typeof sources = [];
    const errs: string[] = [];
    for (const f of Array.from(files)) {
      try {
        const preview = parseStFile(f.name, new Uint8Array(await f.arrayBuffer()));
        nextSources.push({ file: f.name, preview });
        for (const entry of preview.entries) {
          const duplicate = names.has(entry.name.toLowerCase());
          nextRows.push({ entry, checked: !duplicate, duplicate, file: f.name });
        }
      } catch (e) {
        errs.push(`${f.name}：${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setRows(nextRows);
    setSources(nextSources);
    setErrors(errs);
  };

  const doImport = useMutation({
    mutationFn: () =>
      post<{ created: number }>(`/projects/${projectId}/bible/import`, {
        entries: rows.filter((r) => r.checked).map((r) => r.entry),
      }),
    onSuccess: async (r) => {
      setResult(r.created);
      setRows([]);
      await qc.invalidateQueries({ queryKey: qk.bible(projectId) });
    },
  });

  const update = (i: number, p: Partial<Row>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const checkedCount = rows.filter((r) => r.checked).length;

  return (
    <Dialog open={open} onClose={close} title="导入 SillyTavern 世界书 / 角色卡" wide>
      <div className="space-y-4 text-sm">
        <div className="rounded-lg border border-dashed border-stone-300 p-4 dark:border-stone-700">
          <input
            type="file"
            accept=".json,.png,application/json,image/png"
            multiple
            aria-label="选择文件"
            onChange={(e) => void onFiles(e.target.files)}
          />
          <p className="mt-2 text-xs text-stone-500">
            支持 ST 世界书 JSON、角色卡 PNG /
            JSON（V1/V2/V3，含内嵌世界书）。导入后的条目可以随意修改，不需要和原文件一致。
          </p>
        </div>

        {errors.map((e) => (
          <p key={e} className="text-xs text-red-600">
            {e}
          </p>
        ))}
        {result !== null && <p className="text-emerald-600">✓ 已导入 {result} 个条目</p>}

        {sources.length > 0 && rows.length > 0 && (
          <>
            <p className="text-xs text-stone-500">
              {sources
                .map(
                  (s) =>
                    `${s.preview.kind === 'card' ? '角色卡' : '世界书'}《${s.preview.name}》${s.preview.entries.length} 条`,
                )
                .join('；')}
              。可以调整类型、取消不需要的条目；同名条目默认不勾选。
            </p>
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-stone-200 dark:border-stone-800">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-stone-100 text-left dark:bg-stone-800">
                  <tr>
                    <th className="w-8 p-2">
                      <input
                        type="checkbox"
                        aria-label="全选"
                        checked={checkedCount === rows.length}
                        onChange={(e) =>
                          setRows(rows.map((r) => ({ ...r, checked: e.target.checked })))
                        }
                      />
                    </th>
                    <th className="p-2">名称</th>
                    <th className="w-28 p-2">类型</th>
                    <th className="p-2">关键词</th>
                    <th className="p-2">内容</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr
                      key={i}
                      className="border-t border-stone-200 align-top dark:border-stone-800"
                    >
                      <td className="p-2">
                        <input
                          type="checkbox"
                          checked={r.checked}
                          onChange={(e) => update(i, { checked: e.target.checked })}
                          aria-label={`导入 ${r.entry.name}`}
                        />
                      </td>
                      <td className="p-2 font-medium">
                        {r.entry.name}
                        {r.entry.constant && <span className="ml-1 text-amber-600">常驻</span>}
                        {r.entry.enabled === false && (
                          <span className="ml-1 text-stone-400">已禁用</span>
                        )}
                        {r.duplicate && <span className="ml-1 text-red-600">同名已存在</span>}
                      </td>
                      <td className="p-2">
                        <Select
                          className="!py-0.5 text-xs"
                          value={r.entry.type ?? 'other'}
                          onChange={(e) =>
                            update(i, { entry: { ...r.entry, type: e.target.value as BibleType } })
                          }
                        >
                          {Object.entries(BIBLE_TYPES).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="p-2 text-stone-500">{(r.entry.keys ?? []).join('、')}</td>
                      <td className="p-2 text-stone-600 dark:text-stone-400">
                        {(r.entry.content ?? '').slice(0, 80)}
                        {(r.entry.content ?? '').length > 80 && '…'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                disabled={!checkedCount || doImport.isPending}
                onClick={() => doImport.mutate()}
              >
                导入 {checkedCount} 个条目
              </Button>
              <Button variant="ghost" onClick={reset}>
                重新选择
              </Button>
              {doImport.error && (
                <span className="text-xs text-red-600">{doImport.error.message}</span>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
