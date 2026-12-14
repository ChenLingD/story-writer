import { useState } from 'react';
import type { CharactersOverviewDTO, CharacterSuggestionDTO } from '@sw/shared';
import { post } from '../../api.ts';
import { Button, Input, Textarea } from '../../components/ui.tsx';
import { HelpTip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { REL, useChapterInfo, useCharMutation } from './shared.ts';

import { tr } from '../../i18n';
function NewCharacter({
  s,
  onAccept,
  onReject,
}: {
  s: CharacterSuggestionDTO;
  onAccept: (edited: { name: string; description: string }) => void;
  onReject: () => void;
}) {
  const [name, setName] = useState(String(s.payload.name ?? ''));
  const [desc, setDesc] = useState(String(s.payload.description ?? ''));
  const aliases = Array.isArray(s.payload.aliases) ? (s.payload.aliases as string[]) : [];
  return (
    <div className="space-y-1 rounded border border-stone-200 bg-white p-2 dark:border-stone-800 dark:bg-stone-900">
      <div className="flex items-center gap-1 text-xs text-stone-500">
        {tr('🆕 新人物 ·')} {s.reason}
        <HelpTip content={HELP.ch_new_char} />
      </div>
      <Input
        className="py-0.5 text-sm font-medium"
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label={tr('新人物名字')}
      />
      <Textarea
        className="text-xs"
        rows={2}
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        aria-label={tr('新人物简介')}
      />
      {aliases.length > 0 && (
        <div className="text-xs text-stone-500">
          {tr('别名：')}
          {aliases.join(tr('、'))}
        </div>
      )}
      <div className="flex gap-1">
        <Button size="sm" variant="primary" onClick={() => onAccept({ name, description: desc })}>
          {tr('加入设定集')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onReject}>
          {tr('不要')}
        </Button>
      </div>
    </div>
  );
}

export function Inbox({ projectId, ov }: { projectId: string; ov: CharactersOverviewDTO }) {
  const base = `/projects/${projectId}/characters`;
  const info = useChapterInfo(projectId);
  const m = useCharMutation(projectId, (f: () => Promise<unknown>) => f());
  const names = new Map(ov.characters.map((c) => [c.id, c.name]));
  const [showBatches, setShowBatches] = useState(false);

  const propDims = ov.dimensions.filter((d) => d.status === 'proposed');
  const propTags = ov.characters.flatMap((c) => c.tags).filter((t) => t.status === 'proposed');
  const propFields = ov.state_fields.filter((f) => f.status === 'proposed');
  const propRels = ov.relations.filter((r) => r.status === 'proposed');
  const pending = ov.pending.events + ov.pending.states;
  const conflicts = ov.batches
    .filter((b) => !b.undone)
    .flatMap((b) => b.summary.conflicts.map((c) => ({ ...c, chapter_id: b.chapter_id })));
  const live = ov.batches.filter((b) => !b.undone);

  const anything =
    propDims.length ||
    propTags.length ||
    propFields.length ||
    propRels.length ||
    pending ||
    ov.suggestions.length ||
    conflicts.length;

  return (
    <div className="space-y-3 text-sm" data-testid="character-inbox">
      {!anything && <p className="text-xs text-stone-500">{tr('没有待处理的建议。')}</p>}

      {conflicts.length > 0 && (
        <div className="space-y-1 rounded border border-red-200 bg-red-50 p-2 text-xs dark:border-red-900 dark:bg-red-950">
          <div className="font-medium text-red-800 dark:text-red-300">
            {tr('⚠ 可能的前后矛盾')}
            <HelpTip content={HELP.ch_conflict} />
          </div>
          {conflicts.map((c, i) => (
            <div key={i}>
              {info.label(c.chapter_id)} · <b>{c.name}</b>
              {tr('：')}
              {c.issue}
              {c.quote && (
                <span className="text-stone-500">
                  {tr('（「')}
                  {c.quote}
                  {tr('」）')}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {(propDims.length > 0 || propTags.length > 0 || propFields.length > 0) && (
        <div className="space-y-1.5 rounded border border-amber-300 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950">
          <div className="text-xs font-medium">{tr('✨ AI 的分类建议')}</div>
          {propDims.map((d) => (
            <div key={d.id} className="text-xs">
              <b>{d.name}</b>
              {tr('：')}
              {d.values.map((v) => v.value).join(' / ')}
              {d.reason && <div className="text-stone-500">{d.reason}</div>}
            </div>
          ))}
          {propFields.length > 0 && (
            <div className="text-xs">
              {tr('新的状态字段：')}
              {propFields.map((f) => f.label).join(tr('、'))}
              <div className="text-stone-500">
                {propFields
                  .map((f) => f.hint)
                  .filter(Boolean)
                  .join(tr('；'))}
              </div>
            </div>
          )}
          {propTags.length > 0 && (
            <div className="text-xs text-stone-600">
              {tr('给人物打了')} {propTags.length} {tr('个标签（卡片上带"?"的就是）。')}
            </div>
          )}
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="primary"
              onClick={() => m.mutate(() => post(`${base}/classify/accept-all`))}
            >
              {tr('全部接受')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => m.mutate(() => post(`${base}/classify/reject-all`))}
            >
              {tr('全部不要')}
            </Button>
          </div>
        </div>
      )}

      {ov.suggestions.map((s) =>
        s.kind === 'new' ? (
          <NewCharacter
            key={s.id}
            s={s}
            onAccept={(edited) =>
              m.mutate(() => post(`${base}/suggestions/${s.id}/accept`, edited))
            }
            onReject={() => m.mutate(() => post(`${base}/suggestions/${s.id}/reject`))}
          />
        ) : (
          <div
            key={s.id}
            className="space-y-1 rounded border border-stone-200 bg-white p-2 text-xs dark:border-stone-800 dark:bg-stone-900"
          >
            <div>
              {tr('🔗 把「')}
              <b>{String(s.payload.drop_name)}</b>
              {tr('」合并进「')}
              <b>{String(s.payload.keep_name)}</b>
              {tr('」')}
              <HelpTip content={HELP.ch_merge} />
            </div>
            {s.reason && <div className="text-stone-500">{s.reason}</div>}
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="primary"
                onClick={() => m.mutate(() => post(`${base}/suggestions/${s.id}/accept`))}
              >
                {tr('合并')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => m.mutate(() => post(`${base}/suggestions/${s.id}/reject`))}
              >
                {tr('不是同一个人')}
              </Button>
            </div>
          </div>
        ),
      )}

      {propRels.length > 0 && (
        <div className="space-y-1 rounded border border-stone-200 bg-white p-2 text-xs dark:border-stone-800 dark:bg-stone-900">
          <div className="font-medium">{tr('关系变化建议')}</div>
          {propRels.map((r) => {
            const ending = r.replaces_id && r.until_chapter_id && !r.since_chapter_id;
            return (
              <div
                key={r.id}
                className="flex flex-wrap items-center gap-1 border-t border-stone-100 pt-1 first:border-0 first:pt-0 dark:border-stone-800"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: REL[r.type].color }} />
                <b>{names.get(r.from_entry_id)}</b>
                {r.directed ? '→' : '—'}
                <b>{names.get(r.to_entry_id)}</b>
                <span>
                  {ending ? tr('关系结束') : r.replaces_id ? tr('变为') : ''}
                  {REL[r.type].label}
                  {r.label && `·${r.label}`}
                </span>
                <span className="text-stone-400">
                  {info.label(r.since_chapter_id ?? r.until_chapter_id)}
                </span>
                <span className="ml-auto flex gap-1">
                  <button
                    className="text-green-700 hover:underline"
                    onClick={() => m.mutate(() => post(`${base}/relations/${r.id}/accept`))}
                  >
                    {tr('接受')}
                  </button>
                  <button
                    className="text-stone-500 hover:underline"
                    onClick={() => m.mutate(() => post(`${base}/relations/${r.id}/reject`))}
                  >
                    {tr('不要')}
                  </button>
                </span>
                {r.reason && <div className="w-full text-stone-500">{r.reason}</div>}
              </div>
            );
          })}
        </div>
      )}

      {pending > 0 && (
        <div className="flex items-center gap-2 rounded border border-stone-200 bg-white p-2 text-xs dark:border-stone-800 dark:bg-stone-900">
          <span className="flex-1">
            {ov.pending.events} {tr('条经历、')}
            {ov.pending.states} {tr('项状态等你确认（在人物详情里逐条看）。')}
          </span>
          <Button size="sm" onClick={() => m.mutate(() => post(`${base}/pending/accept-all`))}>
            {tr('全部确认')}
          </Button>
        </div>
      )}

      {live.length > 0 && (
        <div className="text-xs">
          <button
            className="text-stone-500 hover:underline"
            onClick={() => setShowBatches(!showBatches)}
          >
            {showBatches ? '▾' : '▸'} {tr('更新记录（')}
            {live.length}
            {tr('）')}
          </button>
          <HelpTip content={HELP.ch_batches} />
          {showBatches && (
            <ul className="mt-1 space-y-1">
              {live.map((b) => (
                <li
                  key={b.id}
                  className="rounded border border-stone-200 p-1.5 dark:border-stone-800"
                >
                  <div className="flex items-center gap-1">
                    <span className="flex-1">
                      {info.title(b.chapter_id)}
                      {tr('：')}
                      {b.summary.characters.length} {tr('个人物，')}
                      {b.summary.events} {tr('条经历，')}
                      {b.summary.states} {tr('项状态')}
                      {b.summary.relations ? tr('，{0} 条关系建议', b.summary.relations) : ''}
                      {b.summary.new_characters
                        ? tr('，{0} 个新人物', b.summary.new_characters)
                        : ''}
                    </span>
                    <button
                      className="shrink-0 text-red-600 hover:underline"
                      title={HELP.ch_batches}
                      onClick={() => {
                        if (
                          window.confirm(
                            tr('撤销这一批人物更新？这批记下的经历、状态和未处理的建议会删除。'),
                          )
                        )
                          m.mutate(() => post(`${base}/batches/${b.id}/undo`));
                      }}
                    >
                      {tr('整批撤销')}
                    </button>
                  </div>
                  {b.summary.characters.length > 0 && (
                    <div className="text-stone-500">{b.summary.characters.join(tr('、'))}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
