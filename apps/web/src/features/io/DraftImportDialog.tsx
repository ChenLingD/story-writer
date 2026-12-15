import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DraftImportDTO, MessageDTO, ProjectDTO, SplitRule } from '@sw/shared';
import { countWords, detectLengthUnit, splitDraft, titleFromFileName } from '@sw/shared';
import { post } from '../../api.ts';
import { HelpTip } from '../../components/Tooltip.tsx';
import { Button, Dialog, Field, Input, Select } from '../../components/ui.tsx';
import { HELP } from '../../help.ts';
import { qk, useProviders } from '../../queries.ts';
import { useUI } from '../../store.ts';

import { countText, withUnit } from '../../wordUnit.ts';
import { tr, trMsg } from '../../i18n';
const RULES: { value: SplitRule; label: string }[] = [
  { value: 'auto', label: tr('自动识别') },
  { value: 'chapter', label: tr('按"第X章 / 第X回 / 楔子"等标题') },
  { value: 'markdown', label: tr('按 Markdown 标题（# / ##）') },
  { value: 'regex', label: tr('自定义规则（正则表达式）') },
  { value: 'none', label: tr('不切分，整份作为一章') },
];

/** TXT 常见 GBK 编码：先按 UTF-8 严格解码，失败再按 GB18030 */
export async function readTextFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('gb18030').decode(buf);
  }
}

/**
 * 导入草稿（FR-11）：选 TXT / MD → 预览切章（可换规则）→ 追加为章节；
 * 可选让 AI 通读，在对话里说明理解并给出人物 / 设定提议。
 * projectId 为空时先用书名新建项目。
 */
export function DraftImportDialog({
  open,
  onClose,
  projectId,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
}) {
  const qc = useQueryClient();
  const { data: providers = [] } = useProviders();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [title, setTitle] = useState('');
  const [rule, setRule] = useState<SplitRule>('auto');
  const [pattern, setPattern] = useState('');
  const [keepPreface, setKeepPreface] = useState(false);
  const [extract, setExtract] = useState(true);
  const [stage, setStage] = useState<'idle' | 'importing' | 'reading'>('idle');
  const [error, setError] = useState('');

  const split = useMemo(
    () => (file ? splitDraft(file.text, rule, pattern) : null),
    [file, rule, pattern],
  );
  const chapters = useMemo(() => {
    if (!split) return [];
    const list = split.chapters;
    return keepPreface && split.preface
      ? [{ title: tr('序'), content: split.preface }, ...list]
      : list;
  }, [split, keepPreface]);
  const total = chapters.reduce((n, c) => n + countWords(c.content), 0);
  const unit = detectLengthUnit(chapters.map((c) => c.content).join('\n'));

  const close = () => {
    if (stage !== 'idle') return;
    setFile(null);
    setError('');
    onClose();
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    const text = await readTextFile(f);
    setFile({ name: f.name, text });
    setTitle(titleFromFileName(f.name));
    setRule('auto');
  };

  const run = async () => {
    if (!file || !chapters.length) return;
    setError('');
    setStage('importing');
    try {
      let pid = projectId;
      if (!pid) {
        const p = await post<ProjectDTO>('/projects', {
          title: title.trim() || tr('未命名'),
          length_unit: unit,
        });
        pid = p.id;
      }
      const r = await post<DraftImportDTO>(`/projects/${pid}/import-draft`, {
        file_name: file.name,
        chapters,
      });
      const ui = useUI.getState();
      if (!projectId) ui.setProject(pid);
      await qc.invalidateQueries({ queryKey: qk.chapters(pid) });
      void qc.invalidateQueries({ queryKey: qk.projects });
      if (r.chapters[0]) ui.setChapter(r.chapters[0].id);
      if (extract && providers.length) {
        setStage('reading');
        try {
          await post<MessageDTO>(`/projects/${pid}/import-draft/extract`, {
            chapter_ids: r.chapters.map((c) => c.id),
            file_name: file.name,
          });
          ui.setNotice({
            text: tr(
              '导入了 {0} 章。AI 读完草稿后在对话里写了它的理解，并整理了人物和设定，确认后会加进设定集。',
              r.chapters.length,
            ),
          });
        } catch (e) {
          ui.setNotice({
            text: tr(
              '导入了 {0} 章，但 AI 整理人物和设定时出错：{1}。可以稍后在对话里让 AI 整理。',
              r.chapters.length,
              e instanceof Error ? e.message : String(e),
            ),
          });
        }
        void qc.invalidateQueries({ queryKey: ['conversation', pid] });
        void qc.invalidateQueries({ queryKey: qk.agenda(pid) });
      } else {
        ui.setNotice({ text: tr('导入了 {0} 章。', r.chapters.length) });
      }
      setStage('idle');
      setFile(null);
      onClose();
    } catch (e) {
      setStage('idle');
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={projectId ? tr('导入草稿') : tr('从草稿新建项目')}
      wide
    >
      <div className="space-y-3 text-sm">
        <p className="text-stone-600 dark:text-stone-400">{HELP.draft_import}</p>
        <label className="flex items-center gap-2">
          <input
            type="file"
            accept=".txt,.md,.markdown,text/plain,text/markdown"
            onChange={(e) => void pick(e.target.files?.[0])}
            aria-label={tr('选择草稿文件')}
          />
        </label>

        {file && split && (
          <>
            {!projectId && (
              <Field label={tr('书名')}>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  aria-label={tr('书名')}
                />
              </Field>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-stone-500">
                {tr('切分规则')}
                <HelpTip content={HELP.draft_rule} />
              </span>
              <Select
                className="!w-auto"
                value={rule}
                onChange={(e) => setRule(e.target.value as SplitRule)}
                aria-label={tr('切分规则')}
              >
                {RULES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                    {rule === 'auto' && r.value === 'auto' && split.rule !== 'none'
                      ? tr('（识别为：{0}）', RULES.find((x) => x.value === split.rule)?.label)
                      : ''}
                  </option>
                ))}
              </Select>
              {rule === 'regex' && (
                <Input
                  className="!w-72 font-mono"
                  placeholder={tr('例如 ^===(.+)===$（括号里的作为标题）')}
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  aria-label={tr('自定义规则')}
                />
              )}
            </div>
            {split.error && (
              <p className="text-amber-700 dark:text-amber-400">{trMsg(split.error)}</p>
            )}
            {split.preface && (
              <label className="flex items-start gap-2 text-stone-600 dark:text-stone-400">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={keepPreface}
                  onChange={(e) => setKeepPreface(e.target.checked)}
                />
                <span>
                  {tr('第一个章节标题之前还有')} {countText(split.preface, unit)}
                  {tr('（')}
                  {split.preface.replace(/\s+/g, ' ').slice(0, 40)}
                  {tr('…），作为"序"单独导入')}
                </span>
              </label>
            )}
            <p className="font-medium" data-testid="draft-summary">
              {tr('将导入')} {chapters.length} {tr('章，共')} {withUnit(total, unit)}
            </p>
            <ol className="max-h-72 space-y-1 overflow-y-auto rounded border border-stone-200 p-2 dark:border-stone-800">
              {chapters.map((c, i) => (
                <li key={i} className="flex gap-2 text-xs">
                  <span className="w-14 shrink-0 text-stone-400">
                    {tr('第')}
                    {i + 1}
                    {tr('章')}
                  </span>
                  <span className="w-40 shrink-0 truncate font-medium">
                    {c.title || tr('（无标题）')}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-stone-500">
                    {c.content.replace(/\s+/g, ' ').slice(0, 80)}
                  </span>
                  <span className="shrink-0 text-stone-400">{countText(c.content, unit)}</span>
                </li>
              ))}
            </ol>
            {providers.length > 0 && (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={extract}
                  onChange={(e) => setExtract(e.target.checked)}
                />
                <span>
                  {tr('导入后让 AI 通读草稿，整理出人物和设定')}
                  <HelpTip content={HELP.draft_extract} />
                </span>
              </label>
            )}
          </>
        )}

        {error && <p className="text-red-600">{error}</p>}
        {stage === 'reading' && (
          <p className="text-sky-700 dark:text-sky-300">
            {tr('已导入章节。AI 正在通读草稿、整理人物和设定（长篇可能要一两分钟）…')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={close} disabled={stage !== 'idle'}>
            {tr('取消')}
          </Button>
          <Button
            variant="primary"
            disabled={
              !file || !chapters.length || stage !== 'idle' || (rule === 'regex' && !!split?.error)
            }
            onClick={() => void run()}
          >
            {stage === 'importing'
              ? tr('导入中…')
              : stage === 'reading'
                ? tr('AI 通读中…')
                : tr('导入 {0} 章', chapters.length || '')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
