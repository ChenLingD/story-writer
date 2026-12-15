import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  BibleEntryDTO,
  BibleEntryInput,
  BibleType,
  StImportPreview,
  ClassifyResultDTO,
} from '@sw/shared';
import { parseStFile } from '@sw/shared';
import { post } from '../../api.ts';
import { Button, Dialog, Select, cx } from '../../components/ui.tsx';
import { BIBLE_TYPES } from '../../labels.ts';
import { qk } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { tr } from '../../i18n';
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
  onSuggestSections,
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
  existing: BibleEntryDTO[];
  /** 导入后让 AI 建议这个世界特有的人物分段 */
  onSuggestSections?: () => void;
}) {
  const qc = useQueryClient();
  const setNotice = useUI((s) => s.setNotice);
  const [rows, setRows] = useState<Row[]>([]);
  const [sources, setSources] = useState<
    { file: string; preview: StImportPreview; avatar?: { data_base64: string; mime: string } }[]
  >([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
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
        const bytes = new Uint8Array(await f.arrayBuffer());
        const preview = parseStFile(f.name, bytes);
        // 角色卡 PNG 本身就是人物头像
        const avatar =
          preview.kind === 'card' && bytes[0] === 0x89
            ? { data_base64: toBase64(bytes), mime: 'image/png' }
            : undefined;
        nextSources.push({ file: f.name, preview, avatar });
        for (const entry of preview.entries) {
          const duplicate = names.has(entry.name.toLowerCase());
          nextRows.push({ entry, checked: !duplicate, duplicate, file: f.name });
        }
      } catch (e) {
        errs.push(tr('{0}：{1}', f.name, e instanceof Error ? e.message : String(e)));
      }
    }
    setRows(nextRows);
    setSources(nextSources);
    setErrors(errs);
  };

  const doImport = useMutation({
    // 每个文件单独提交：角色卡的头像跟着自己的条目走
    mutationFn: async () => {
      let created = 0;
      const chars = rows.filter((r) => r.checked && r.entry.type === 'character').length;
      for (const src of sources) {
        const entries = rows.filter((r) => r.checked && r.file === src.file).map((r) => r.entry);
        if (!entries.length) continue;
        const r = await post<{ created: number }>(`/projects/${projectId}/bible/import`, {
          entries,
          avatar: src.avatar,
        });
        created += r.created;
      }
      return { created, chars };
    },
    onSuccess: async (r) => {
      setResult(r.created);
      setRows([]);
      await qc.invalidateQueries({ queryKey: qk.bible(projectId) });
      // 导入了一批人物：后台让 AI 按这个世界观建议分类（FR-19），完成后提示
      if (r.chars >= 2)
        void post<ClassifyResultDTO>(`/projects/${projectId}/characters/classify`)
          .then((c) => {
            void qc.invalidateQueries({ queryKey: ['characters', projectId] });
            if (c.dimensions || c.tags)
              setNotice({
                text: tr(
                  '导入了 {0} 个人物。AI 按这个世界观建议了 {1} 个分类维度、{2} 个标签{3}，等你确认。',
                  r.chars,
                  c.dimensions,
                  c.tags,
                  c.merges ? tr('，还发现 {0} 对可能重复的人物', c.merges) : '',
                ),
                actions: ['characters'],
              });
          })
          .catch(() => undefined);
    },
  });

  const update = (i: number, p: Partial<Row>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const checkedCount = rows.filter((r) => r.checked).length;

  return (
    <Dialog open={open} onClose={close} title={tr('导入 SillyTavern 世界书 / 角色卡')} wide>
      <div className="space-y-4 text-sm">
        <label
          className={cx(
            'flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center',
            dragging
              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950'
              : 'border-stone-300 hover:border-stone-500 dark:border-stone-700',
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void onFiles(e.dataTransfer.files);
          }}
        >
          <span className="font-medium">{tr('把文件拖到这里，或者点这里选文件')}</span>
          <span className="text-xs text-stone-500">
            {tr('世界书是 .json 文件；角色卡是一张 .png 图片（或 .json）。可以一次选多个。')}
          </span>
          <input
            type="file"
            accept=".json,.png,application/json,image/png"
            multiple
            className="sr-only"
            aria-label={tr('选择文件')}
            onChange={(e) => void onFiles(e.target.files)}
          />
        </label>
        {rows.length === 0 && result === null && (
          <div className="space-y-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            <p className="font-medium text-stone-800 dark:text-stone-200">{tr('文件在哪里找？')}</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                {tr(
                  '从 SillyTavern 导出：世界书面板里选中一本，点导出按钮；角色卡在角色面板里点导出，选 PNG 或 JSON。',
                )}
              </li>
              <li>
                {tr('直接在 SillyTavern 的文件夹里拿：')}
                <code>data/default-user/worlds</code> {tr('（世界书）、')}
                <code>data/default-user/characters</code> {tr('（角色卡）。')}
              </li>
              <li>{tr('从角色卡网站下载的 PNG 图片，直接拖进来就行。')}</li>
            </ul>
            <p>
              {tr('选好后会先列出里面的内容，你勾选要哪些，点"导入"才会加进设定集。之后都能改。')}
            </p>
          </div>
        )}

        {errors.map((e) => (
          <p key={e} className="text-xs text-red-600">
            {e}
          </p>
        ))}
        {result !== null && (
          <div className="space-y-2">
            <p className="text-emerald-600">
              {tr('✓ 已导入')} {result} {tr('个条目')}
            </p>
            {onSuggestSections && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 p-3 text-xs text-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
                {tr('这个世界可能需要特有的人物分段（例如"种族""境界"）。')}
                <Button
                  size="sm"
                  onClick={() => {
                    close();
                    onSuggestSections();
                  }}
                >
                  {tr('✨ 让 AI 建议人物分段')}
                </Button>
              </div>
            )}
          </div>
        )}

        {sources.length > 0 && rows.length > 0 && (
          <>
            <p className="text-xs text-stone-500">
              {sources
                .map((s) =>
                  tr(
                    '{0}《{1}》{2} 条',
                    s.preview.kind === 'card' ? tr('角色卡') : tr('世界书'),
                    s.preview.name,
                    s.preview.entries.length,
                  ),
                )
                .join(tr('；'))}
              {tr('。可以调整类型、取消不需要的条目；同名条目默认不勾选。')}
            </p>
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-stone-200 dark:border-stone-800">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-stone-100 text-left dark:bg-stone-800">
                  <tr>
                    <th className="w-8 p-2">
                      <input
                        type="checkbox"
                        aria-label={tr('全选')}
                        checked={checkedCount === rows.length}
                        onChange={(e) =>
                          setRows(rows.map((r) => ({ ...r, checked: e.target.checked })))
                        }
                      />
                    </th>
                    <th className="p-2">{tr('名称')}</th>
                    <th className="w-28 p-2">{tr('类型')}</th>
                    <th className="p-2">{tr('关键词')}</th>
                    <th className="p-2">{tr('内容')}</th>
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
                          aria-label={tr('导入 {0}', r.entry.name)}
                        />
                      </td>
                      <td className="p-2 font-medium">
                        {r.entry.name}
                        {r.entry.constant && (
                          <span className="ml-1 text-amber-600">{tr('常驻')}</span>
                        )}
                        {r.entry.enabled === false && (
                          <span className="ml-1 text-stone-400">{tr('已禁用')}</span>
                        )}
                        {r.duplicate && (
                          <span className="ml-1 text-red-600">{tr('同名已存在')}</span>
                        )}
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
                      <td className="p-2 text-stone-500">{(r.entry.keys ?? []).join(tr('、'))}</td>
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
                {tr('导入')} {checkedCount} {tr('个条目')}
              </Button>
              <Button variant="ghost" onClick={reset}>
                {tr('重新选择')}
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

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
