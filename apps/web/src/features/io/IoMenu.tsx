import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api.ts';
import { Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { useUI } from '../../store.ts';
import { useBible } from '../../queries.ts';
import { ImportDialog } from '../bible/ImportDialog.tsx';
import { StExportDialog } from '../bible/StExportDialog.tsx';
import { DraftImportDialog } from './DraftImportDialog.tsx';

import { tr } from '../../i18n';
/** 让浏览器下载一个接口返回的文件（文件名由服务端给） */
export function download(url: string) {
  const a = document.createElement('a');
  a.href = `/api${url}`;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** 选一个 zip 备份并恢复成新项目，返回新项目 */
export async function restoreFromFile(file: File): Promise<{ project_id: string; title: string }> {
  const res = await fetch('/api/backup/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/zip' },
    body: file,
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = (JSON.parse(text) as { error?: string }).error ?? text;
    } catch {
      /* 非 JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return JSON.parse(text) as { project_id: string; title: string };
}

/** 顶栏"📦 导入 / 导出"：导入草稿、导出正文、备份项目 */
export function IoMenu({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [stDialog, setStDialog] = useState<'import' | 'export' | null>(null);
  const { data: bible = [] } = useBible(projectId);
  const chapterId = useUI((s) => s.chapterId);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', down);
    return () => window.removeEventListener('mousedown', down);
  }, [open]);

  const base = `/projects/${projectId}`;
  const items: { label: string; tip: string; run: () => void; hidden?: boolean; sep?: boolean }[] =
    [
      {
        label: tr('📄 导入草稿（TXT / MD）…'),
        tip: HELP.draft_import,
        run: () => setImporting(true),
      },
      {
        label: tr('📚 导入世界书 / 角色卡…'),
        tip: HELP.bible_import,
        run: () => setStDialog('import'),
      },
      {
        label: tr('📚 导出世界书到 SillyTavern…'),
        tip: HELP.bible_export,
        run: () => setStDialog('export'),
      },
      {
        label: tr('⬇ 导出本章 · Markdown'),
        tip: HELP.export_chapter,
        run: () => download(`${base}/export?format=md&chapter_id=${chapterId}`),
        hidden: !chapterId,
        sep: true,
      },
      {
        label: tr('⬇ 导出本章 · TXT'),
        tip: HELP.export_chapter,
        run: () => download(`${base}/export?format=txt&chapter_id=${chapterId}`),
        hidden: !chapterId,
      },
      {
        label: tr('⬇ 导出全书 · Markdown'),
        tip: HELP.export_book,
        run: () => download(`${base}/export?format=md`),
        sep: !chapterId,
      },
      {
        label: tr('⬇ 导出全书 · TXT'),
        tip: HELP.export_book,
        run: () => download(`${base}/export?format=txt`),
      },
      {
        label: tr('🗄 备份整个项目（zip）'),
        tip: HELP.backup,
        run: () => download(`${base}/backup`),
        sep: true,
      },
    ];

  return (
    <div className="relative" ref={box}>
      <Tip content={HELP.io_menu}>
        <button
          className="shrink-0 rounded px-2 py-1 text-sm hover:bg-stone-200 dark:hover:bg-stone-800"
          onClick={() => setOpen(!open)}
          aria-haspopup="menu"
          aria-expanded={open}
        >
          {tr('📦 导入 / 导出')}
        </button>
      </Tip>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-40 mt-1 w-60 rounded-lg border border-stone-200 bg-white p-1 text-sm shadow-xl dark:border-stone-700 dark:bg-stone-900"
        >
          {items
            .filter((it) => !it.hidden)
            .map((it) => (
              <div key={it.label}>
                {it.sep && <div className="my-1 border-t border-stone-200 dark:border-stone-700" />}
                <Tip content={it.tip}>
                  <button
                    role="menuitem"
                    className="w-full rounded px-2 py-1.5 text-left hover:bg-stone-100 dark:hover:bg-stone-800"
                    onClick={() => {
                      setOpen(false);
                      it.run();
                    }}
                  >
                    {it.label}
                  </button>
                </Tip>
              </div>
            ))}
        </div>
      )}
      <ImportDialog
        projectId={projectId}
        open={stDialog === 'import'}
        onClose={() => setStDialog(null)}
        existing={bible}
      />
      <StExportDialog
        projectId={projectId}
        open={stDialog === 'export'}
        onClose={() => setStDialog(null)}
      />
      <DraftImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        projectId={projectId}
      />
    </div>
  );
}
