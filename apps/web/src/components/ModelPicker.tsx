import { useState } from 'react';
import type { ProviderDTO } from '@sw/shared';
import { Input, Select } from './ui.tsx';

import { tr } from '../i18n';

/** 选模型：拿到了模型列表就用下拉框，点一下就填好；拿不到或想填别的，可以手动输入 */
export function ModelPicker({
  models,
  caps = {},
  value,
  onChange,
  label,
  disabled,
  live,
}: {
  models: string[];
  caps?: ProviderDTO['model_capabilities'];
  value: string;
  onChange: (m: string) => void;
  label: string;
  disabled?: boolean;
  /** 手动输入时边打边生效（表单里用）；否则离开输入框才生效 */
  live?: boolean;
}) {
  const [manual, setManual] = useState(false);
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (draft.trim() !== value) setDraft(value);
  }
  if (!models.length || manual)
    return (
      <div className="flex min-w-0 flex-1 gap-2">
        <Input
          aria-label={label}
          value={draft}
          disabled={disabled}
          placeholder={tr('模型名')}
          onChange={(e) => {
            setDraft(e.target.value);
            if (live) onChange(e.target.value.trim());
          }}
          onBlur={() => draft !== value && onChange(draft.trim())}
        />
        {models.length > 0 && (
          <button
            type="button"
            className="shrink-0 text-xs text-stone-500 underline"
            onClick={() => setManual(false)}
          >
            {tr('从列表选')}
          </button>
        )}
      </div>
    );
  return (
    <Select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => (e.target.value === '\0' ? setManual(true) : onChange(e.target.value))}
    >
      {!value && <option value="">{tr('请选择模型')}</option>}
      {value && !models.includes(value) && (
        <option value={value}>{tr('{0}（不在服务商的列表里）', value)}</option>
      )}
      {models.map((m) => (
        <option key={m} value={m}>
          {m}
          {caps[m]?.vision ? tr(' · 支持图片') : ''}
        </option>
      ))}
      <option value={'\0'}>{tr('手动填写其他模型…')}</option>
    </Select>
  );
}
