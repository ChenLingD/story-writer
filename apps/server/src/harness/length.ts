import type { LengthUnit, ProjectDTO, WorkMode } from '@sw/shared';

/** 发给模型时把单位说死：只写"字"，模型写英文时可能当成字符数，写中文时可能当成 token */
const UNIT: Record<LengthUnit, { name: string; rule: string }> = {
  zh: { name: '个中文字', rule: '长度按中文字计：每个汉字算 1，标点和空格不算，也不是 token 数。' },
  en: {
    name: '个英文单词',
    rule: '长度按英文单词（words）计，不是字符数，也不是 token 数。正文用英文写。',
  },
};

/** 篇幅信息：告诉模型全书和本章打算写多长（没定时，构思和大纲阶段请模型帮作者定下来） */
export function lengthSegment(opts: {
  project: ProjectDTO;
  mode: WorkMode;
  /** 当前章的目标字数（单章设置优先，其次项目的每章字数） */
  chapterTarget: number | null;
  chapterNo: number;
  /** 全书各章合计 */
  writtenWords: number;
  /** 当前章现有正文的长度 */
  chapterWritten: number;
}): string {
  const { project, mode, chapterTarget, chapterNo, writtenWords, chapterWritten } = opts;
  const lines: string[] = [];
  const u = UNIT[project.length_unit];
  if (project.target_words) {
    const n = project.chapter_words
      ? `，按每章字数算大约 ${Math.max(1, Math.round(project.target_words / project.chapter_words))} 章`
      : '';
    lines.push(
      `全书目标：约 ${project.target_words} ${u.name}${n}。全书各章合计已写 ${writtenWords} ${u.name}（不是某一章的字数）。`,
    );
  }
  if (project.chapter_words) lines.push(`每章默认：约 ${project.chapter_words} ${u.name}。`);
  if (chapterNo && (chapterTarget || lines.length)) {
    const goal =
      chapterTarget && (mode === 'beats' || mode === 'write' || mode === 'revise')
        ? `目标约 ${chapterTarget} ${u.name}，`
        : '';
    const has = chapterWritten ? `现有正文 ${chapterWritten} ${u.name}` : '还没有正文';
    lines.push(`当前是第${chapterNo}章：${goal}${has}。`);
  }
  if (chapterTarget && mode === 'beats')
    lines.push('节拍的数量和内容要撑得起这个字数，每个节拍大约能写 400–900 ' + u.name + '。');
  if (!lines.length) return '';
  lines.push(u.rule);
  return lines.join('\n');
}

/** 篇幅要求，放在用户消息里；很长的章节分几次写，第 part 次从 1 开始 */
export function partInstruction(opts: {
  target: number;
  part: number;
  parts: number;
  written: number;
  /** 前几次实际写的 ÷ 要求写的；模型习惯写短或写长时据此调整要求 */
  bias?: number;
  unit: LengthUnit;
}): { text: string; words: number } {
  const { target, part, parts, written } = opts;
  const u = UNIT[opts.unit];
  const left = parts - part + 1;
  const bias = Math.min(1.5, Math.max(0.65, opts.bias ?? 1));
  const words = Math.max(150, Math.round((target - written) / left / bias / 50) * 50);
  const lines = ['【篇幅要求】'];
  if (parts === 1) lines.push(`本章写约 ${words} ${u.name}。`);
  else {
    lines.push(
      `本章约 ${target} ${u.name}，分 ${parts} 次写完，现在写第 ${part} 次，写约 ${words} ${u.name}。`,
    );
    if (part > 1) lines.push('紧接着上文往下写。');
    lines.push(part < parts ? '本次不要收尾。' : '写到本章结束。');
  }
  lines.push(u.rule);
  return { text: lines.join('\n'), words };
}
