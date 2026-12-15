import type { LengthUnit } from '@sw/shared';
import { countWords, detectLengthUnit } from '@sw/shared';
import { useProject } from './queries.ts';

import { lang, tr } from './i18n';

/** 新项目默认按什么计：跟随界面语言，建项目时可以改 */
export const defaultUnit: LengthUnit = lang === 'en' ? 'en' : 'zh';

export const unitLabel = (u: LengthUnit) => (u === 'en' ? tr('英文单词') : tr('中文字'));

/** "2,000 中文字" / "2,000 words"：字数一律带上单位，免得分不清是字、单词还是 token */
export const withUnit = (n: number, u: LengthUnit) => `${n.toLocaleString()} ${unitLabel(u)}`;

/** 直接数一段文字；没有项目可参考时，单位看文字本身是什么语言 */
export const countText = (text: string, u: LengthUnit = detectLengthUnit(text)) =>
  withUnit(countWords(text), u);

/** 这个项目的字数单位 */
export const useUnit = (projectId: string): LengthUnit =>
  useProject(projectId).data?.length_unit ?? defaultUnit;
