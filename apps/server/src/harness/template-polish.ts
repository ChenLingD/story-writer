import type { TemplatePolishDTO, WorkMode } from '@sw/shared';
import { templatePolishInputSchema } from '@sw/shared';
import { HttpError } from '../db/util.ts';
import type { Repos } from '../repo/index.ts';
import { callModel, str } from './extract-util.ts';
import { render } from './prompts.ts';

const STEP: Record<WorkMode, string> = {
  brainstorm: '聊天：AI 在对话里回答作者，不直接改正文',
  outline: '整理大纲：AI 给出全书大纲',
  beats: '规划节拍：AI 列出一章里依次发生的几件事',
  write: '写正文：AI 直接写出这一章的正文',
  revise: '改正文：AI 给出对现有正文的修改，作者确认后才生效',
};

/** 模板里能用的变量；其他变量程序不会替换，会原样发给模型 */
const VARS: Record<string, string> = {
  title: '书名',
  chapter_no: '章号',
  chapter_title: '章节标题',
  input: '作者在对话框里写的补充要求',
};
const varsIn = (t: string) => new Set([...t.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!));

/** 把作者随手写的模板改成具体、能执行的要求。只返回结果，由作者决定要不要保存 */
export async function polishTemplate(
  repos: Repos,
  input: unknown,
  signal?: AbortSignal,
): Promise<TemplatePolishDTO> {
  const t = templatePolishInputSchema.parse(input);
  const system = render(repos.prompts.get('template.polish'), {
    name: t.name || '（还没起名）',
    step: STEP[t.mode],
    usage:
      t.usage === 'always'
        ? '每次做这一步都自动带上，所以要写成长期适用的要求，不要只针对某一章'
        : '作者点一下才用，像一个按钮，所以要写清这一次具体做什么',
    vars: Object.entries(VARS)
      .map(([k, v]) => `{{${k}}}（${v}）`)
      .join('、'),
    instruction: t.instruction.trim() || '（没有特别要求）',
    previous: t.previous.trim()
      ? `【上一次的润色结果】\n作者看过，想换一个写法。换一种思路，不要和它大同小异：\n${t.previous}`
      : '',
    content: t.content,
  });
  const { value } = await callModel(repos, system, signal, 'template', '润色后的模板', 'polish');
  const content = str(value.content);
  if (!content) throw new HttpError(502, 'AI 没有写出润色后的内容。你的原文没有变，可以再试一次。');
  const known = varsIn(t.content);
  const unknown = [...varsIn(content)].filter((v) => !(v in VARS) && !known.has(v));
  if (unknown.length)
    throw new HttpError(502, 'AI 用了不存在的变量，这次结果不能用。你的原文没有变，可以再试一次。');
  return {
    understanding: str(value.understanding),
    content,
    changes: (Array.isArray(value.changes) ? value.changes : []).map(str).filter(Boolean),
  };
}
