import { useDraft } from '../../drafts.ts';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BibleEntryDTO,
  CharacterImageDTO,
  PortraitDTO,
  PortraitTaskResultDTO,
  SectionDTO,
  SectionRevisionDTO,
} from '@sw/shared';
import { embedCharacterCard } from '@sw/shared';
import { ApiError, del, get, post, put } from '../../api.ts';
import { TextDiff } from '../../components/TextDiff.tsx';
import { Button, Input, Select, Textarea, cx } from '../../components/ui.tsx';
import { HelpTip, Tip } from '../../components/Tooltip.tsx';
import { HELP } from '../../help.ts';
import { qk } from '../../queries.ts';

import { tr, trData } from '../../i18n';
export const IMAGE_LABELS: Record<CharacterImageDTO['label'], string> = {
  face: tr('头像'),
  full_body: tr('全身'),
  hands: tr('手部'),
  feet: tr('脚部'),
  outfit: tr('服装'),
  hair: tr('发型'),
  custom: tr('自定义'),
};
const PRESETS = {
  polish: tr('润色'),
  vivid: tr('更生动'),
  concise: tr('更简洁'),
  specific: tr('更具体'),
  custom: tr('自定义…'),
} as const;
type Preset = keyof typeof PRESETS;
const INJECT = {
  inherit: tr('跟随模板'),
  always: tr('总是注入'),
  on_keyword: tr('提到关键词时'),
  never: tr('不注入'),
} as const;
const SOURCE: Record<SectionRevisionDTO['source'], string> = {
  manual: tr('手写'),
  ai_describe: tr('AI 描述'),
  ai_polish: tr('AI 润色'),
  ai_split: tr('AI 拆分'),
  import: tr('导入'),
  restore: tr('回退'),
};

interface VisionStatus {
  available: boolean;
  model: string | null;
  reason: string;
}

const errText = (e: unknown) =>
  e instanceof ApiError || e instanceof Error ? e.message : tr('出错了');

/** 人物画像：参考照片 + 分段档案 + AI 描述 / Polish（FR-18） */
export function PortraitPanel({ projectId, entry }: { projectId: string; entry: BibleEntryDTO }) {
  const qc = useQueryClient();
  const base = `/projects/${projectId}/bible/${entry.id}`;
  const key = qk.portrait(projectId, entry.id);
  const { data: p } = useQuery({
    queryKey: key,
    queryFn: () => get<PortraitDTO>(`${base}/portrait`),
  });
  const { data: vision } = useQuery({
    queryKey: qk.vision,
    queryFn: () => get<VisionStatus>('/vision-status'),
  });
  const setP = (next: PortraitDTO) => qc.setQueryData(key, next);
  const [notice, setNotice] = useState('');
  const [preset, setPreset] = useState<Preset>('polish');
  const [instruction, setInstruction] = useDraft(`${projectId}.portrait-ask.${entry.id}`, '');
  const [allowDetails, setAllowDetails] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  const describe = useMutation({
    mutationFn: (keys?: string[]) =>
      post<PortraitTaskResultDTO>(`${base}/describe`, keys ? { section_keys: keys } : {}),
    onSuccess: (r) => {
      setP(r.portrait);
      setNotice(resultNotice(r, tr('描述')));
    },
  });
  const polish = useMutation({
    mutationFn: (keys: string[]) =>
      post<PortraitTaskResultDTO>(`${base}/polish`, {
        section_keys: keys,
        preset,
        instruction,
        allow_new_details: allowDetails,
      }),
    onSuccess: (r) => {
      setP(r.portrait);
      setNotice(resultNotice(r, tr('润色')));
    },
  });
  const split = useMutation({
    mutationFn: () => post<PortraitTaskResultDTO>(`${base}/split`),
    onSuccess: async (r) => {
      setP(r.portrait);
      setNotice(resultNotice(r, tr('拆分')));
      await qc.invalidateQueries({ queryKey: qk.bible(projectId) });
    },
  });
  const addSection = useMutation({
    mutationFn: (label: string) => post<PortraitDTO>(`${base}/sections`, { label }),
    onSuccess: setP,
  });
  const busy = describe.isPending || polish.isPending || split.isPending;
  const error = describe.error ?? polish.error ?? split.error;

  if (!p) return <p className="text-sm text-stone-500">{tr('载入人物画像…')}</p>;
  const visible = p.sections.filter((s) => !s.hidden);
  const hidden = p.sections.filter((s) => s.hidden);
  const withContent = visible.filter((s) => s.content.trim()).map((s) => s.key);
  const describeBlocked = !vision?.available
    ? vision?.reason || tr('没有可用的视觉模型')
    : p.images.length === 0
      ? tr('先上传参考照片')
      : '';

  return (
    <section className="space-y-4" aria-label={tr('人物画像')}>
      <Photos projectId={projectId} entry={entry} portrait={p} />

      <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-900/40">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            disabled={busy || !!describeBlocked}
            onClick={() => describe.mutate(undefined)}
            tip={
              describeBlocked
                ? tr('{0}\n\n现在不能用：{1}', HELP.portrait_describe, describeBlocked)
                : HELP.portrait_describe
            }
          >
            {describe.isPending ? tr('AI 描述中…') : tr('✨ AI 按照片描述')}
          </Button>
          <span className="mx-1 h-5 w-px bg-stone-300 dark:bg-stone-700" />
          <Select
            aria-label={tr('润色方式')}
            className="!w-auto !py-1 text-xs"
            value={preset}
            onChange={(e) => setPreset(e.target.value as Preset)}
          >
            {Object.entries(PRESETS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          {preset === 'custom' && (
            <Input
              className="!w-48 !py-1 text-xs"
              placeholder={tr('例如：语气更冷一点')}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
          )}
          <label className="flex items-center gap-1 text-xs text-stone-600 dark:text-stone-400">
            <input
              type="checkbox"
              checked={allowDetails}
              onChange={(e) => setAllowDetails(e.target.checked)}
            />
            {tr('允许补充细节')}
            <HelpTip content={HELP.portrait_allow_details} />
          </label>
          <Button
            size="sm"
            disabled={
              busy || withContent.length === 0 || (preset === 'custom' && !instruction.trim())
            }
            onClick={() => polish.mutate(withContent)}
            tip={
              withContent.length ? HELP.portrait_polish : tr('分段都还是空的，先写一点或让 AI 描述')
            }
          >
            {polish.isPending ? tr('润色中…') : tr('✨ 润色全部分段')}
          </Button>
        </div>
        {(notice || error) && (
          <p
            className={cx(
              'text-xs',
              error ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400',
            )}
          >
            {error ? errText(error) : notice}
          </p>
        )}
      </div>

      {p.legacy_content.trim() && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
          {tr('下方"其他内容"里还有没分段的文字（写作时作为「其他」一起发给 AI）。')}
          <Button
            size="sm"
            className="ml-auto"
            disabled={busy}
            onClick={() => split.mutate()}
            tip={HELP.portrait_split}
          >
            {split.isPending ? tr('拆分中…') : tr('✨ AI 拆分到分段')}
          </Button>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center gap-1 text-sm font-medium">
          {tr('人物档案')}
          <HelpTip content={HELP.portrait_sections} />
        </div>
        {visible.map((s) => (
          <SectionCard
            draftKey={`${projectId}.portrait.${entry.id}.${s.key}`}
            key={`${s.key}:${s.updated_at}`}
            base={base}
            section={s}
            busy={busy}
            canDescribe={
              !describeBlocked && p.images.some((i) => i.target_section_keys.includes(s.key))
            }
            onDescribe={() => describe.mutate([s.key])}
            onPolish={() => polish.mutate([s.key])}
            polishLabel={PRESETS[preset].replace('…', '')}
            onChange={setP}
          />
        ))}
        <AddSection onAdd={(label) => addSection.mutate(label)} />
        {hidden.length > 0 && (
          <div className="text-xs text-stone-500">
            <button className="underline" onClick={() => setShowHidden(!showHidden)}>
              {tr('已隐藏')} {hidden.length} {tr('个分段')}
            </button>
            {showHidden && (
              <ul className="mt-1 flex flex-wrap gap-2">
                {hidden.map((s) => (
                  <li key={s.key}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () =>
                        setP(await put<PortraitDTO>(`${base}/sections/${s.key}`, { hidden: false }))
                      }
                    >
                      {tr('↺ 恢复「')}
                      {trData(s.label)}
                      {tr('」')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function resultNotice(r: PortraitTaskResultDTO, verb: string): string {
  const parts: string[] = [];
  if (r.filled.length) parts.push(tr('已填入 {0} 段', r.filled.length));
  if (r.pending.length)
    parts.push(tr('{0} 段的{1}结果等你确认（见下方对比）', r.pending.length, verb));
  return tr('{0}。（{1}）', parts.join(tr('，')), r.model);
}

function AddSection({ onAdd }: { onAdd: (label: string) => void }) {
  const [label, setLabel] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        onAdd(label.trim());
        setLabel('');
      }}
    >
      <Input
        className="!w-56 !py-1 text-xs"
        placeholder={tr('给这个人物加一个分段，例如：口头禅')}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Button size="sm" type="submit" disabled={!label.trim()}>
        {tr('+ 分段')}
      </Button>
    </form>
  );
}

function SectionCard({
  draftKey,
  base,
  section: s,
  busy,
  canDescribe,
  onDescribe,
  onPolish,
  polishLabel,
  onChange,
}: {
  draftKey: string;
  base: string;
  section: SectionDTO;
  busy: boolean;
  canDescribe: boolean;
  onDescribe: () => void;
  onPolish: () => void;
  polishLabel: string;
  onChange: (p: PortraitDTO) => void;
}) {
  const [text, setText] = useDraft(`${draftKey}.text`, s.content);
  const [draft, setDraft] = useDraft(`${draftKey}.pending`, s.pending?.content ?? '');
  const [editingDiff, setEditingDiff] = useState(false);
  const [history, setHistory] = useState(false);
  // 改动很大时对比会很乱，默认直接看新版本
  const [plain, setPlain] = useState(
    () => !!s.pending && s.pending.content.length > s.content.length * 1.6,
  );
  const url = `${base}/sections/${encodeURIComponent(s.key)}`;
  const save = useMutation({
    mutationFn: (patch: object) => put<PortraitDTO>(url, patch),
    onSuccess: onChange,
  });
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) =>
      post<PortraitDTO>(`${url}/${path}`, body),
    onSuccess: onChange,
  });
  const dirty = text !== s.content;

  return (
    <div
      className="rounded-lg border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-950"
      role="group"
      aria-label={tr('分段 {0}', s.label)}
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        {s.custom ? (
          <input
            className="w-32 rounded border border-transparent bg-transparent px-1 text-sm font-medium hover:border-stone-300 focus:border-stone-400 focus:outline-none"
            defaultValue={s.label}
            aria-label={tr('分段名称')}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value.trim() !== s.label &&
              save.mutate({ label: e.target.value.trim() })
            }
          />
        ) : (
          <span className="text-sm font-medium">{trData(s.label)}</span>
        )}
        {s.revision_count > 0 && (
          <Tip content={HELP.portrait_history}>
            <button
              className="text-[11px] text-stone-500 hover:underline"
              onClick={() => setHistory(!history)}
            >
              {tr('历史')} {s.revision_count}
            </button>
          </Tip>
        )}
        {dirty && (
          <span className="text-[11px] text-amber-600">{tr('未保存（离开输入框自动保存）')}</span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Tip content={HELP.portrait_inject}>
            <span>
              <Select
                aria-label={tr('{0} 写作时注入', s.label)}
                className="!w-auto !py-0.5 text-[11px]"
                value={s.inject}
                onChange={(e) => save.mutate({ inject: e.target.value })}
              >
                {Object.entries(INJECT).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k === 'inherit' ? tr('{0}（{1}）', v, INJECT[s.effective_inject]) : v}
                  </option>
                ))}
              </Select>
            </span>
          </Tip>
          {canDescribe && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={onDescribe}
              tip={tr('只为这一段按照片写描述')}
            >
              {tr('✨ 描述')}
            </Button>
          )}
          {s.content.trim() && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={onPolish}
              tip={HELP.portrait_polish}
            >
              ✨ {polishLabel}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => onChange(await del<PortraitDTO>(url))}
            tip={s.custom ? tr('删除这个分段（只在这个人物里）') : HELP.portrait_hide}
          >
            {s.custom ? '✕' : tr('隐藏')}
          </Button>
        </div>
      </div>
      <Textarea
        rows={Math.min(8, Math.max(2, Math.ceil(text.length / 40)))}
        value={text}
        placeholder={trData(s.hint) || tr('在这里写……')}
        className="font-serif leading-relaxed"
        aria-label={tr('{0} 内容', s.label)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => dirty && save.mutate({ content: text })}
      />
      {s.pending && (
        <div className="mt-2 rounded-md border border-sky-200 bg-sky-50 p-2 dark:border-sky-900 dark:bg-sky-950/30">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-sky-800 dark:text-sky-300">
            <span>
              {SOURCE[s.pending.source as SectionRevisionDTO['source']] ?? 'AI'} {tr('的建议')}
              {s.pending.model && tr('（{0}）', s.pending.model)}
            </span>
            {!editingDiff && (
              <button className="ml-auto underline" onClick={() => setPlain(!plain)}>
                {plain ? tr('看改动对比') : tr('只看新版本')}
              </button>
            )}
          </div>
          {s.pending.note && (
            <p className="mb-1.5 rounded bg-white/70 px-2 py-1 text-xs text-stone-700 dark:bg-stone-900/60 dark:text-stone-300">
              💬 {s.pending.note}
            </p>
          )}
          {!editingDiff && !plain && (
            <p className="mb-1 text-[11px] text-stone-500">{tr('删除线是原文，绿色是新内容')}</p>
          )}
          {editingDiff ? (
            <Textarea
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="font-serif leading-relaxed"
              aria-label={tr('{0} 建议（可修改）', s.label)}
            />
          ) : plain ? (
            <p className="font-serif text-sm leading-relaxed whitespace-pre-wrap">
              {s.pending.content}
            </p>
          ) : (
            <TextDiff before={s.content} after={s.pending.content} />
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="primary"
              disabled={act.isPending}
              onClick={() =>
                act.mutate({ path: 'accept', body: editingDiff ? { content: draft } : {} })
              }
            >
              {editingDiff ? tr('用改过的版本') : tr('接受')}
            </Button>
            {!editingDiff && (
              <Button size="sm" onClick={() => setEditingDiff(true)}>
                {tr('改一改再接受')}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => act.mutate({ path: 'reject' })}>
              {tr('不要')}
            </Button>
          </div>
        </div>
      )}
      {history && <Revisions url={url} onRestore={onChange} />}
      {(save.error || act.error) && (
        <p className="mt-1 text-xs text-red-600">{errText(save.error ?? act.error)}</p>
      )}
    </div>
  );
}

function Revisions({ url, onRestore }: { url: string; onRestore: (p: PortraitDTO) => void }) {
  const { data = [] } = useQuery({
    queryKey: ['revisions', url],
    queryFn: () => get<SectionRevisionDTO[]>(`${url}/revisions`),
  });
  return (
    <ol className="mt-2 space-y-1.5 border-t border-stone-200 pt-2 text-xs dark:border-stone-800">
      {data.map((r) => (
        <li key={r.id} className="flex gap-2">
          <span className="w-28 shrink-0 text-stone-500">
            {new Date(r.created_at).toLocaleString('zh-CN', {
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
            <br />
            {SOURCE[r.source]}
          </span>
          <span className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap">{r.content}</span>
          {r.current ? (
            <span className="shrink-0 text-emerald-600">{tr('当前')}</span>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0"
              onClick={async () =>
                onRestore(await post<PortraitDTO>(`${url}/restore`, { revision_id: r.id }))
              }
            >
              {tr('回到这一版')}
            </Button>
          )}
        </li>
      ))}
    </ol>
  );
}

// ---------------- 照片 ----------------

async function uploadImage(base: string, file: File, label: CharacterImageDTO['label']) {
  const form = new FormData();
  form.append('file', file);
  form.append('label', label);
  try {
    const bmp = await createImageBitmap(file);
    form.append('width', String(bmp.width));
    form.append('height', String(bmp.height));
    bmp.close();
  } catch {
    /* 尺寸可选 */
  }
  const res = await fetch(`/api${base}/images`, { method: 'POST', body: form });
  if (!res.ok) {
    const t = await res.text();
    let msg = t;
    try {
      msg = (JSON.parse(t) as { error?: string }).error ?? t;
    } catch {
      /* 非 JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as CharacterImageDTO;
}

function Photos({
  projectId,
  entry,
  portrait,
}: {
  projectId: string;
  entry: BibleEntryDTO;
  portrait: PortraitDTO;
}) {
  const qc = useQueryClient();
  const base = `/projects/${projectId}/bible/${entry.id}`;
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: qk.portrait(projectId, entry.id) });
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      let first = portrait.images.length === 0;
      for (const f of files) {
        await uploadImage(base, f, first ? 'face' : 'full_body');
        first = false;
      }
    },
    onSettled: refresh,
  });
  const update = async (img: CharacterImageDTO, patch: Partial<CharacterImageDTO>) => {
    await put(`/projects/${projectId}/images/${img.id}`, patch);
    await refresh();
  };
  const sections = portrait.sections.filter((s) => !s.hidden);
  const current = portrait.images.find((i) => i.id === open);

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1 text-sm font-medium">
        {tr('参考照片')}
        <HelpTip content={HELP.portrait_upload} />
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => exportCard(projectId, entry)}
          tip={HELP.portrait_card}
        >
          {tr('⇩ 导出角色卡 PNG')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {portrait.images.map((img) => (
          <button
            key={img.id}
            className={cx(
              'relative h-24 w-20 overflow-hidden rounded-md border-2 bg-stone-100 dark:bg-stone-900',
              open === img.id ? 'border-stone-800 dark:border-stone-200' : 'border-transparent',
            )}
            onClick={() => setOpen(open === img.id ? null : img.id)}
            aria-label={tr(
              '照片：{0}',
              img.label === 'custom' ? img.custom_label || tr('自定义') : IMAGE_LABELS[img.label],
            )}
          >
            <img src={`${img.url}`} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[10px] text-white">
              {img.label === 'custom' ? img.custom_label || tr('自定义') : IMAGE_LABELS[img.label]}
            </span>
          </button>
        ))}
        <Tip content={HELP.portrait_upload}>
          <button
            className="flex h-24 w-20 flex-col items-center justify-center rounded-md border-2 border-dashed border-stone-300 text-xs text-stone-500 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-900"
            onClick={() => fileRef.current?.click()}
            disabled={upload.isPending}
          >
            <span className="text-lg">{tr('＋')}</span>
            {upload.isPending ? tr('上传中…') : tr('上传照片')}
          </button>
        </Tip>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          aria-label={tr('选择参考照片')}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) upload.mutate(files);
          }}
        />
      </div>
      {upload.error && <p className="mt-1 text-xs text-red-600">{errText(upload.error)}</p>}
      {portrait.images.length === 0 && (
        <p className="mt-1 text-xs text-stone-500">
          {tr(
            '有现实中的参考对象？上传几张照片（头像、全身、手部……），再点"AI 按照片描述"，AI 会按分段写出外貌等描述。',
          )}
        </p>
      )}
      {current && (
        <div
          className="mt-2 grid gap-2 rounded-lg border border-stone-200 p-3 text-xs sm:grid-cols-2 dark:border-stone-800"
          aria-label={tr('照片设置')}
        >
          <label className="flex items-center gap-2">
            <span className="w-14 shrink-0">{tr('用途')}</span>
            <HelpTip content={HELP.portrait_label} />
            <Select
              className="!py-1 text-xs"
              value={current.label}
              onChange={(e) =>
                update(current, { label: e.target.value as CharacterImageDTO['label'] })
              }
            >
              {Object.entries(IMAGE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </label>
          {current.label === 'custom' && (
            <label className="flex items-center gap-2">
              <span className="w-14 shrink-0">{tr('名称')}</span>
              <Input
                className="!py-1 text-xs"
                defaultValue={current.custom_label}
                onBlur={(e) => update(current, { custom_label: e.target.value })}
              />
            </label>
          )}
          <label className="flex items-center gap-2 sm:col-span-2">
            <span className="w-14 shrink-0">{tr('说明')}</span>
            <HelpTip content={HELP.portrait_note} />
            <Input
              key={current.id}
              className="!py-1 text-xs"
              placeholder={tr('可选，例如：只参考手的形状')}
              defaultValue={current.note}
              onBlur={(e) =>
                e.target.value !== current.note && update(current, { note: e.target.value })
              }
            />
          </label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-2">
            <span className="flex w-14 shrink-0 items-center gap-1">
              {tr('描述')} <HelpTip content={HELP.portrait_targets} />
            </span>
            {sections.map((s) => (
              <label key={s.key} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={current.target_section_keys.includes(s.key)}
                  onChange={(e) =>
                    update(current, {
                      target_section_keys: e.target.checked
                        ? [...current.target_section_keys, s.key]
                        : current.target_section_keys.filter((k) => k !== s.key),
                    })
                  }
                />
                {trData(s.label)}
              </label>
            ))}
          </div>
          <div className="sm:col-span-2">
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                await del(`/projects/${projectId}/images/${current.id}`);
                setOpen(null);
                await refresh();
              }}
            >
              {tr('删除这张照片')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- 角色卡导出 ----------------

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** 头像画成 PNG（任何格式都转成 PNG），把角色卡写进 tEXt；没有头像时生成一张带名字的卡面 */
async function exportCard(projectId: string, entry: BibleEntryDTO) {
  const { card, avatar_url } = await get<{ card: object; avatar_url: string | null }>(
    `/projects/${projectId}/bible/${entry.id}/card`,
  );
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  if (avatar_url) {
    const img = await loadImage(avatar_url);
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
  } else {
    canvas.width = 400;
    canvas.height = 600;
    ctx.fillStyle = '#e7e5e4';
    ctx.fillRect(0, 0, 400, 600);
    ctx.fillStyle = '#44403c';
    ctx.font = '48px serif';
    ctx.textAlign = 'center';
    ctx.fillText(entry.name, 200, 310);
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr('无法生成 PNG')))), 'image/png'),
  );
  const png = embedCharacterCard(new Uint8Array(await blob.arrayBuffer()), card);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' }));
  a.download = `${entry.name}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
