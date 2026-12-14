import { HELP } from '../help.ts';
import { lang, setLang, type Lang } from '../i18n';
import { Tip } from './Tooltip.tsx';

const OPTIONS: { value: Lang; label: string }[] = [
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'EN' },
];

/** 界面语言切换：中文 / EN。切换后刷新页面 */
export function LangToggle() {
  return (
    <Tip content={HELP.lang_toggle}>
      <div
        role="group"
        aria-label="Language / 语言"
        className="flex shrink-0 overflow-hidden rounded border border-stone-300 text-xs dark:border-stone-700"
      >
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            aria-pressed={lang === o.value}
            onClick={() => setLang(o.value)}
            className={
              lang === o.value
                ? 'bg-stone-800 px-2 py-1 text-white dark:bg-stone-200 dark:text-stone-900'
                : 'px-2 py-1 text-stone-600 hover:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800'
            }
          >
            {o.label}
          </button>
        ))}
      </div>
    </Tip>
  );
}
