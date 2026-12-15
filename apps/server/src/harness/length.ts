import type { Beat, ProjectDTO, WorkMode } from '@sw/shared';

/** 篇幅信息：告诉模型全书和本章打算写多长（没定时，构思和大纲阶段请模型帮作者定下来） */
export function lengthSegment(opts: {
  project: ProjectDTO;
  mode: WorkMode;
  /** 当前章的目标字数（单章设置优先，其次项目的每章字数） */
  chapterTarget: number | null;
  chapterNo: number;
  writtenWords: number;
}): string {
  const { project, mode, chapterTarget, chapterNo, writtenWords } = opts;
  const lines: string[] = [];
  if (project.target_words) {
    const n = project.chapter_words
      ? `，按每章字数算大约 ${Math.max(1, Math.round(project.target_words / project.chapter_words))} 章`
      : '';
    lines.push(`全书目标：约 ${project.target_words} 字${n}。目前已写 ${writtenWords} 字。`);
  }
  if (project.chapter_words) lines.push(`每章默认：约 ${project.chapter_words} 字。`);
  if (chapterTarget && chapterNo && (mode === 'beats' || mode === 'write' || mode === 'revise'))
    lines.push(`第${chapterNo}章目标：约 ${chapterTarget} 字。`);
  if (chapterTarget && mode === 'beats')
    lines.push('节拍的数量和内容要撑得起这个字数，每个节拍大约能写 400–900 字。');
  if (!lines.length)
    return mode === 'brainstorm' || mode === 'outline' ? '作者还没有定全书和每章的字数。' : '';
  return lines.join('\n');
}

/**
 * 长章节分几次写：第 part 次（从 1 开始）的要求，放在用户消息里。
 * 模型一次写很长时容易越写越简略，分段并给出每段字数才能接近目标。
 */
export function partInstruction(opts: {
  target: number;
  part: number;
  parts: number;
  written: number;
  beats: Beat[];
}): { text: string; words: number } {
  const { target, part, parts, written, beats } = opts;
  const left = parts - part + 1;
  const words = Math.max(300, Math.round((target - written) / left / 50) * 50);
  const lines = ['【篇幅要求】'];
  if (parts === 1) {
    lines.push(`本章写约 ${words} 字，上下浮动不超过 15%。`);
  } else {
    lines.push(
      `本章目标约 ${target} 字，分 ${parts} 次写完，现在写第 ${part} 次，本次写约 ${words} 字，最多 ${Math.round(words * 1.15)} 字。`,
    );
    if (beats.length) {
      const lo = Math.floor(((part - 1) * beats.length) / parts);
      const hi = Math.max(lo + 1, Math.ceil((part * beats.length) / parts));
      const range = hi - lo > 1 ? `第 ${lo + 1}–${hi} 个节拍` : `第 ${lo + 1} 个节拍`;
      lines.push(`本次大致对应${range}；前面已经写过的内容不要重复，后面的节拍不要提前写。`);
    } else {
      lines.push(`把整章情节按先后分成 ${parts} 份，本次写第 ${part} 份。`);
    }
    if (part > 1) lines.push('紧接着上文最后一句往下写，不重复、不回顾。');
    lines.push(
      part < parts
        ? '本次不要收尾，停在情节还在进行的地方，也不要写"未完待续"之类的话。'
        : '这是最后一次，写到本章自然结束。',
    );
  }
  lines.push('用具体的动作、对话和环境把场景写足，不要概括带过，也不要靠重复凑字数。');
  return { text: lines.join('\n'), words };
}
