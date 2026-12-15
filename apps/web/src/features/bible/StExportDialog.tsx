import { Dialog, cx } from '../../components/ui.tsx';
import { useBible } from '../../queries.ts';

import { tr } from '../../i18n';

/** 导出世界书：先下载，再一步步说明在 SillyTavern 里怎么导入 */
export function StExportDialog({
  projectId,
  open,
  onClose,
}: {
  projectId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { data: entries = [] } = useBible(projectId);
  return (
    <Dialog open={open} onClose={onClose} title={tr('导出世界书到 SillyTavern')}>
      <ol className="space-y-4 text-sm">
        <li className="space-y-2">
          <p className="font-medium">{tr('1. 下载世界书文件')}</p>
          <p className="text-xs text-stone-500">
            {tr('把设定集里的 {0} 个条目打包成一个 JSON 文件。', entries.length)}
          </p>
          <a
            className={cx(
              'inline-flex items-center rounded-md bg-stone-900 px-3 py-1.5 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900',
              entries.length === 0 && 'pointer-events-none opacity-50',
            )}
            href={`/api/projects/${projectId}/bible/export/worldbook`}
            download
          >
            {tr('⇩ 下载世界书')}
          </a>
          {entries.length === 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {tr('设定集还是空的，先添加几个条目再导出。')}
            </p>
          )}
        </li>
        <li>
          <p className="font-medium">{tr('2. 在 SillyTavern 里打开世界书面板')}</p>
          <p className="text-xs leading-relaxed text-stone-500">
            {tr('点顶部一排图标里的"书本"图标（World Info / 世界书）。')}
          </p>
        </li>
        <li>
          <p className="font-medium">{tr('3. 导入刚下载的文件')}</p>
          <p className="text-xs leading-relaxed text-stone-500">
            {tr('点面板里的导入按钮（Import World Info，箭头进入文件的图标），选刚才下载的 JSON。')}
          </p>
        </li>
        <li>
          <p className="font-medium">{tr('4. 启用它')}</p>
          <p className="text-xs leading-relaxed text-stone-500">
            {tr('在"Active World(s)"下拉框里勾选这本世界书，聊天时才会生效。')}
          </p>
        </li>
      </ol>
      <p className="mt-4 border-t border-stone-200 pt-3 text-xs text-stone-500 dark:border-stone-800">
        {tr('想导出单个人物的角色卡：打开设定集里的那个人物，点"⇩ 导出角色卡 PNG"。')}
      </p>
    </Dialog>
  );
}
