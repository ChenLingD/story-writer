import { useState } from 'react';
import type { CharactersOverviewDTO, TagDimensionDTO } from '@sw/shared';
import { del, post, put } from '../../api.ts';
import { Button, Dialog, Input } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { useCharMutation } from './shared.ts';

import { tr, trData } from '../../i18n';
function DimensionRow({
  d,
  save,
  remove,
}: {
  d: TagDimensionDTO;
  save: (patch: { name?: string; values?: { value: string; color: string }[] }) => void;
  remove: () => void;
}) {
  const [name, setName] = useState(d.name);
  const [newValue, setNewValue] = useState('');
  return (
    <div
      className="space-y-1.5 rounded border border-stone-200 p-2 dark:border-stone-800"
      data-testid="dimension-row"
    >
      <div className="flex items-center gap-2">
        <Input
          className="py-0.5 font-medium"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== d.name && save({ name })}
          aria-label={tr('维度名称')}
        />
        {d.status === 'proposed' && (
          <span className="shrink-0 text-xs text-amber-700">{tr('AI 建议')}</span>
        )}
        <Button
          size="sm"
          variant="danger"
          onClick={remove}
          tip={tr('删除这个维度和人物身上它的标签')}
        >
          {tr('删除')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {d.values.map((v) => (
          <span
            key={v.value}
            className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs"
            style={{ borderColor: v.color }}
          >
            <input
              type="color"
              value={v.color}
              className="h-3.5 w-3.5 cursor-pointer border-0 p-0"
              title={tr('改颜色')}
              onChange={(e) =>
                save({
                  values: d.values.map((x) =>
                    x.value === v.value ? { ...x, color: e.target.value } : x,
                  ),
                })
              }
            />
            {v.value}
            <button
              className="text-stone-400 hover:text-red-600"
              aria-label={tr('删除取值 {0}', v.value)}
              title={tr('删除这个取值（人物身上的这个标签也会去掉）')}
              onClick={() => save({ values: d.values.filter((x) => x.value !== v.value) })}
            >
              ×
            </button>
          </span>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newValue.trim()) return;
            save({ values: [...d.values, { value: newValue.trim(), color: '' }] });
            setNewValue('');
          }}
        >
          <Input
            className="!w-24 py-0.5 text-xs"
            placeholder={tr('+ 取值')}
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            aria-label={tr('添加取值')}
          />
        </form>
      </div>
    </div>
  );
}

export function ManageDialog({
  projectId,
  ov,
  open,
  onClose,
}: {
  projectId: string;
  ov: CharactersOverviewDTO;
  open: boolean;
  onClose: () => void;
}) {
  const base = `/projects/${projectId}/characters`;
  const m = useCharMutation(projectId, (f: () => Promise<unknown>) => f());
  const [dimName, setDimName] = useState('');
  const [field, setField] = useState({ label: '', hint: '' });

  return (
    <Dialog open={open} onClose={onClose} title={tr('管理分类和状态')}>
      <div className="space-y-5 text-sm">
        <section className="space-y-2">
          <h3 className="font-semibold">{tr('分类维度')}</h3>
          <p className="text-xs text-stone-500">
            {tr('比如"阵营""种族""所属机构"。每个人物在每个维度上选一个取值。')}
          </p>
          {ov.dimensions.map((d) => (
            <DimensionRow
              key={d.id}
              d={d}
              save={(patch) => m.mutate(() => put(`${base}/dimensions/${d.id}`, patch))}
              remove={() => {
                if (window.confirm(tr('删除维度「{0}」？', d.name)))
                  m.mutate(() => del(`${base}/dimensions/${d.id}`));
              }}
            />
          ))}
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!dimName.trim()) return;
              m.mutate(() => post(`${base}/dimensions`, { name: dimName.trim(), values: [] }));
              setDimName('');
            }}
          >
            <Input
              placeholder={tr('新维度名称')}
              value={dimName}
              onChange={(e) => setDimName(e.target.value)}
              aria-label={tr('新维度名称')}
            />
            <Button type="submit">{tr('添加维度')}</Button>
          </form>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">{tr('逐章跟踪的状态')}</h3>
          <p className="text-xs text-stone-500">
            {tr('章节定稿后，AI 按这些字段记录人物状态的变化。')}
          </p>
          <ul className="space-y-1">
            {ov.state_fields.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0 font-medium">{trData(f.label)}</span>
                <span className="flex-1 text-stone-500">{trData(f.hint)}</span>
                {f.status === 'proposed' && (
                  <button
                    className="text-green-700 hover:underline"
                    onClick={() =>
                      m.mutate(() => put(`${base}/state-fields/${f.id}`, { status: 'active' }))
                    }
                  >
                    {tr('启用（AI 建议）')}
                  </button>
                )}
                <button
                  className="text-stone-400 hover:text-red-600"
                  onClick={() => m.mutate(() => del(`${base}/state-fields/${f.id}`))}
                  aria-label={tr('删除状态字段 {0}', f.label)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!field.label.trim()) return;
              m.mutate(() => post(`${base}/state-fields`, field));
              setField({ label: '', hint: '' });
            }}
          >
            <Input
              className="!w-32"
              placeholder={tr('名称，如：境界')}
              value={field.label}
              onChange={(e) => setField({ ...field, label: e.target.value })}
              aria-label={tr('状态字段名称')}
            />
            <Input
              placeholder={tr('说明（给 AI 看）')}
              value={field.hint}
              onChange={(e) => setField({ ...field, hint: e.target.value })}
              aria-label={tr('状态字段说明')}
            />
            <Button type="submit">{tr('添加')}</Button>
          </form>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">
            {tr('定稿后的自动记录')}
            <HelpTip content={HELP.ch_settings} />
          </h3>
          {(
            [
              ['events_need_confirm', tr('经历先作为建议，等我确认')],
              ['states_need_confirm', tr('状态变化先作为建议，等我确认')],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ov.settings[k]}
                onChange={(e) => m.mutate(() => put(`${base}/settings`, { [k]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
        </section>
      </div>
    </Dialog>
  );
}
