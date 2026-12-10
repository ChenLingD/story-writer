import type { BibleType, PortraitTaskResultDTO, SectionDTO, TemplateSection } from '@sw/shared';
import {
  describeRequestSchema,
  polishRequestSchema,
  splitSwBlocks,
  templateSectionSchema,
} from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { ChatMessage, ContentPart } from '../llm/types.ts';
import type { Repos } from '../repo/index.ts';
import { BIBLE_TYPE_LABEL } from './context.ts';
import { IMAGE_LABEL_TEXT } from '../repo/portrait.ts';
import { POLISH_INSTRUCTIONS, render } from './prompts.ts';

export interface VisionStatus {
  available: boolean;
  model: string | null;
  reason: string;
}

/** "AI 描述"能不能用：需要明确能看图的模型 */
export function visionStatus(repos: Repos): VisionStatus {
  const { providers } = repos;
  const explicit = providers.routes().find((r) => r.task_kind === 'vision_describe');
  try {
    const route = providers.resolve('vision_describe');
    const caps = providers.get(route.providerId).model_capabilities[route.model];
    if (explicit) {
      if (caps?.vision === false)
        return {
          available: false,
          model: route.model,
          reason: `「${route.model}」测试时不支持图片，请在设置 → 任务路由里给"视觉描述"换一个模型`,
        };
      return { available: true, model: route.model, reason: '' };
    }
    if (caps?.vision === true) return { available: true, model: route.model, reason: '' };
    return {
      available: false,
      model: null,
      reason:
        '还没有能看图的模型：请在设置里测试连接时勾选"检测图片输入"，或在任务路由里给"视觉描述"指定模型',
    };
  } catch (e) {
    return { available: false, model: null, reason: (e as Error).message };
  }
}

async function runRaw(
  repos: Repos,
  task: 'vision_describe' | 'polish',
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<{ value: unknown; error?: string; model: string }> {
  const route = repos.providers.resolve(task);
  let out = '';
  const gen = route.client.stream(messages, {
    model: route.model,
    temperature: route.params.temperature,
    max_tokens: route.params.max_tokens,
    signal,
  });
  for (;;) {
    const r = await gen.next();
    if (r.done) break;
    out += r.value;
  }
  const block = splitSwBlocks(out).blocks.find((b) => b.kind === 'sections');
  let value: unknown = block?.value;
  if (!block) {
    // 有的模型直接输出 JSON，不带代码块
    try {
      value = JSON.parse(out.trim());
    } catch {
      value = undefined;
    }
  }
  return { value, error: block?.error, model: route.model };
}

async function run(
  repos: Repos,
  task: 'vision_describe' | 'polish',
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<{ sections: Record<string, string>; notes: Record<string, string>; model: string }> {
  const { value, error, model } = await runRaw(repos, task, messages, signal);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new HttpError(502, `模型没有按格式返回分段内容${error ? `：${error}` : ''}`);
  const sections: Record<string, string> = {};
  const notes: Record<string, string> = {};
  // 值可以是字符串，也可以是 {content, note}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string') sections[k] = v;
    else if (
      v &&
      typeof v === 'object' &&
      typeof (v as { content?: unknown }).content === 'string'
    ) {
      sections[k] = (v as { content: string }).content;
      const note = (v as { note?: unknown }).note;
      if (typeof note === 'string' && note.trim()) notes[k] = note.trim();
    }
  }
  return { sections, notes, model };
}

const profileText = (all: SectionDTO[], other: string) =>
  all
    .filter((s) => s.content.trim())
    .map((s) => `【${s.label}】${s.content.trim()}`)
    .concat(other.trim() ? [`【其他】${other.trim()}`] : [])
    .join('\n') || '（暂无）';

const sectionList = (list: SectionDTO[], withContent = false) =>
  list
    .map((s) =>
      withContent
        ? `- ${s.key}（${s.label}）：\n${s.content.trim() || '（空）'}`
        : `- ${s.key}（${s.label}）${s.hint ? `：${s.hint}` : ''}`,
    )
    .join('\n');

/** AI 描述：按照片标签描述对应分段；有内容的分段只给提议 */
export async function describePortrait(
  repos: Repos,
  projectId: string,
  entryId: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<PortraitTaskResultDTO> {
  const req = describeRequestSchema.parse(input ?? {});
  const vs = visionStatus(repos);
  if (!vs.available) throw new HttpError(422, vs.reason);
  const { portrait, bible, projects } = repos;
  const entry = bible.get(projectId, entryId);
  const all = portrait.sections(projectId, entry).filter((s) => !s.hidden);
  let images = portrait.images(projectId, entryId);
  if (req.image_ids) images = images.filter((i) => req.image_ids!.includes(i.id));
  if (!images.length) throw new HttpError(422, '请先上传参考照片');

  const covered = new Set(images.flatMap((i) => i.target_section_keys));
  let keys = req.section_keys ?? all.map((s) => s.key).filter((k) => covered.has(k));
  if (req.section_keys)
    images = images.filter((i) => i.target_section_keys.some((k) => keys.includes(k)));
  keys = keys.filter((k) => all.some((s) => s.key === k));
  if (!keys.length || !images.length)
    throw new HttpError(422, '没有照片对应要描述的分段：请在照片上设置"用于描述"的分段');

  const targets = all.filter((s) => keys.includes(s.key));
  const existing = all
    .filter((s) => s.content.trim())
    .map((s) => `【${s.label}】${s.content.trim()}`)
    .concat(entry.content.trim() ? [entry.content.trim()] : [])
    .join('\n');
  const system = render(repos.prompts.get('portrait.describe'), {
    title: projects.get(projectId).title,
    name: entry.name,
    sections: sectionList(targets),
    existing: existing || '（暂无）',
  });
  const parts: ContentPart[] = [];
  images.forEach((img, i) => {
    const { bytes, mime } = portrait.readImage(img.id);
    const label =
      img.label === 'custom' ? img.custom_label || '自定义' : IMAGE_LABEL_TEXT[img.label];
    const forKeys = img.target_section_keys
      .map((k) => all.find((s) => s.key === k)?.label)
      .filter(Boolean)
      .join('、');
    parts.push({
      type: 'text',
      text: `照片 ${i + 1}：${label}，用于描述：${forKeys || '（未指定）'}${img.note ? `。作者说明：${img.note}` : ''}`,
    });
    parts.push({
      type: 'image_url',
      image_url: { url: `data:${mime};base64,${bytes.toString('base64')}` },
    });
  });
  parts.push({ type: 'text', text: '请按要求输出 sw:sections。' });
  const { sections, model } = await run(
    repos,
    'vision_describe',
    [
      { role: 'system', content: system },
      { role: 'user', content: parts },
    ],
    signal,
  );
  const picked = Object.fromEntries(Object.entries(sections).filter(([k]) => keys.includes(k)));
  const r = portrait.applyAi(projectId, entryId, picked, 'ai_describe', { model });
  if (!r.filled.length && !r.pending.length) throw new HttpError(502, '模型没有返回可用的分段内容');
  return { portrait: portrait.portrait(projectId, entryId), ...r, model };
}

/** Polish：保留事实只改表达；结果一律待确认，显示 diff */
export async function polishPortrait(
  repos: Repos,
  projectId: string,
  entryId: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<PortraitTaskResultDTO> {
  const req = polishRequestSchema.parse(input);
  const { portrait, bible, projects } = repos;
  const entry = bible.get(projectId, entryId);
  const all = portrait.sections(projectId, entry).filter((s) => !s.hidden);
  const targets = all.filter((s) => req.section_keys.includes(s.key) && s.content.trim());
  if (!targets.length) throw new HttpError(422, '选中的分段还没有内容，先写一点再润色');
  const instruction =
    req.preset === 'custom' ? req.instruction.trim() : POLISH_INSTRUCTIONS[req.preset];
  if (!instruction) throw new HttpError(422, '请填写自定义要求');
  const imgs = req.allow_new_details ? portrait.images(projectId, entryId) : [];
  const system = render(repos.prompts.get('portrait.polish'), {
    title: projects.get(projectId).title,
    name: entry.name,
    instruction,
    detail_rule: req.allow_new_details
      ? '可以补充新的细节和设定（有参考照片时可以参考照片），但作者写下的必须全部保留。'
      : '为了把作者的意思写具体，可以补充表现方式和例子（示例台词、典型动作、具体场景），但不要加入作者没提过的新设定事实（身世、经历、人物关系、外貌特征）。',
    sections: sectionList(targets, true),
    premise: projects.get(projectId).description.trim() || '（无）',
    profile: profileText(all, entry.content),
  });
  // 允许补充细节且有照片、有视觉模型时，带上照片走视觉模型
  const withImages = imgs.length > 0 && visionStatus(repos).available;
  const ask = '请按要求输出 sw:sections。';
  const user: ChatMessage['content'] = withImages
    ? [
        ...imgs.map((img): ContentPart => ({
          type: 'image_url',
          image_url: {
            url: `data:${img.mime};base64,${portrait.readImage(img.id).bytes.toString('base64')}`,
          },
        })),
        { type: 'text', text: ask },
      ]
    : ask;
  const { sections, notes, model } = await run(
    repos,
    withImages ? 'vision_describe' : 'polish',
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    signal,
  );
  const keys = targets.map((s) => s.key);
  const picked = Object.fromEntries(Object.entries(sections).filter(([k]) => keys.includes(k)));
  const r = portrait.applyAi(projectId, entryId, picked, 'ai_polish', {
    model,
    instruction,
    notes,
    forcePending: true,
  });
  if (!r.pending.length) throw new HttpError(502, '模型没有返回可用的分段内容');
  return { portrait: portrait.portrait(projectId, entryId), ...r, model };
}

/** 把整段旧内容（如导入的角色卡描述）拆到分段；拆完后整段内容只保留放不进分段的部分 */
export async function splitPortrait(
  repos: Repos,
  projectId: string,
  entryId: string,
  signal?: AbortSignal,
): Promise<PortraitTaskResultDTO> {
  const { portrait, bible } = repos;
  const entry = bible.get(projectId, entryId);
  if (!entry.content.trim()) throw new HttpError(422, '没有需要拆分的内容');
  const all = portrait.sections(projectId, entry).filter((s) => !s.hidden);
  const system = render(repos.prompts.get('portrait.split'), {
    name: entry.name,
    sections: sectionList(all),
    content: entry.content,
  });
  const { sections, model } = await run(
    repos,
    'polish',
    [
      { role: 'system', content: system },
      { role: 'user', content: '请按要求输出 sw:sections。' },
    ],
    signal,
  );
  const rest = (sections._rest ?? '').trim();
  delete sections._rest;
  const r = portrait.applyAi(projectId, entryId, sections, 'ai_split', { model });
  if (!r.filled.length && !r.pending.length) throw new HttpError(502, '模型没有返回可用的分段内容');
  bible.update(projectId, entryId, { content: rest });
  return { portrait: portrait.portrait(projectId, entryId), ...r, model };
}

export interface TemplateSuggestion extends TemplateSection {
  reason: string;
}

/** 根据设定集 / 世界书 / 大纲，建议这个世界特有的分段（不直接写入模板，由作者挑选） */
export async function suggestTemplate(
  repos: Repos,
  projectId: string,
  type: BibleType,
  signal?: AbortSignal,
): Promise<TemplateSuggestion[]> {
  const { projects, bible, portrait } = repos;
  const project = projects.get(projectId);
  const current = portrait.template(projectId, type);
  const outline = projects.outline(projectId).data;
  const entries = bible.list(projectId).filter((e) => e.enabled);
  let budget = 6000;
  const lines: string[] = [];
  for (const e of entries) {
    const line = `- ${e.name}（${BIBLE_TYPE_LABEL[e.type] ?? e.type}）：${e.content.trim().slice(0, 300)}`;
    if (line.length > budget) break;
    budget -= line.length;
    lines.push(line);
  }
  if (!lines.length && !project.description.trim() && !outline.synopsis.trim())
    throw new HttpError(422, '设定集、简介和大纲都还是空的，AI 没有依据来建议分段');
  const typeLabel = BIBLE_TYPE_LABEL[type] ?? type;
  const system = render(repos.prompts.get('portrait.template'), {
    title: project.title,
    type_label: typeLabel,
    sections: current.map((x) => `- ${x.label}`).join('\n') || '（无）',
    premise: project.description.trim() || '（无）',
    outline: [outline.logline, outline.synopsis].filter((x) => x.trim()).join('\n') || '（无）',
    bible: lines.join('\n') || '（无）',
  });
  const { value } = await runRaw(
    repos,
    'polish',
    [
      { role: 'system', content: system },
      { role: 'user', content: '请按要求输出 sw:sections。' },
    ],
    signal,
  );
  if (!Array.isArray(value)) throw new HttpError(502, '模型没有按格式返回建议');
  const taken = new Set(current.flatMap((x) => [x.key, x.label]));
  const out: TemplateSuggestion[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const parsed = templateSectionSchema.safeParse({
      key: String(r.key ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_'),
      label: r.label,
      hint: typeof r.hint === 'string' ? r.hint : '',
      origin: 'world',
    });
    if (!parsed.success || taken.has(parsed.data.key) || taken.has(parsed.data.label)) continue;
    taken.add(parsed.data.key);
    out.push({ ...parsed.data, reason: typeof r.reason === 'string' ? r.reason : '' });
  }
  return out.slice(0, 5);
}
