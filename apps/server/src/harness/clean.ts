/** 写作/摘要输出清理：去掉模型偶尔包上的代码围栏 */
export function cleanProse(text: string): string {
  return text
    .replace(/^\s*```[a-z]*\s*\n/i, '')
    .replace(/\n```\s*$/, '')
    .trim();
}
