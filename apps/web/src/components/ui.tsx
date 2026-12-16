import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { useEffect } from 'react';
import { HelpTip, Tip } from './Tooltip.tsx';

import { tr } from '../i18n';
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  tip,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md';
  /** 悬停时显示的简短说明 */
  tip?: ReactNode;
}) {
  const button = (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        variant === 'primary' &&
          'bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300',
        variant === 'secondary' &&
          'border border-stone-300 bg-white hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800',
        variant === 'ghost' &&
          'text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800',
        variant === 'danger' && 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950',
        className,
      )}
    />
  );
  return tip ? <Tip content={tip}>{button}</Tip> : button;
}

const field =
  'w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-500 dark:border-stone-700 dark:bg-stone-900';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(field, props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(field, 'resize-y', props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(field, props.className)} />;
}

export function Field({
  label,
  hint,
  tip,
  children,
}: {
  label: string;
  hint?: string;
  /** 标签旁问号的悬停说明 */
  tip?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
        {label}
        {tip && <HelpTip content={tip} />}
      </span>
      {children}
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
  full,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  /** 占满窗口（并排对比用） */
  full?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className={cx(
          'flex max-h-full w-full flex-col overflow-hidden rounded-xl bg-stone-50 shadow-xl dark:bg-stone-900',
          full ? 'h-full max-w-[1600px]' : wide ? 'max-w-5xl' : 'max-w-lg',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center border-b border-stone-200 px-5 py-3 dark:border-stone-800">
          <h2 className="font-semibold">{title}</h2>
          <button
            className="ml-auto text-stone-500 hover:text-stone-900"
            onClick={onClose}
            aria-label={tr('关闭')}
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5" data-scroll-main>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20" onMouseDown={onClose}>
      <aside
        data-drawer
        className={cx(
          'flex h-full w-full flex-col bg-stone-50 shadow-xl transition-[max-width] dark:bg-stone-900',
          wide ? 'max-w-3xl' : 'max-w-md',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center border-b border-stone-200 px-4 py-3 dark:border-stone-800">
          <h2 className="font-semibold">{title}</h2>
          <button className="ml-auto text-stone-500" onClick={onClose} aria-label={tr('关闭')}>
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4" data-scroll-main>
          {children}
        </div>
      </aside>
    </div>
  );
}
