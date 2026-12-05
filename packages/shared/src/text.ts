/** 字数：中日韩字符每个算 1，其余按空白分词计数 */
export function countWords(text: string): number {
  const cjk = text.match(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g)?.length ?? 0;
  const rest = text
    .replace(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return cjk + rest;
}

/** 粗略 token 估算（architecture §3.4）：CJK ≈ 1 token/字，其余 ≈ 4 字符/token */
export function estimateTokens(text: string): number {
  const cjk = text.match(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g)?.length ?? 0;
  const other = text.length - cjk;
  return Math.ceil(cjk + other / 4);
}

/** 取文本末尾约 n 个字符，尽量从段落边界开始 */
export function tailText(text: string, n: number): string {
  if (text.length <= n) return text;
  const slice = text.slice(-n);
  const nl = slice.indexOf('\n');
  return nl >= 0 && nl < n / 2 ? slice.slice(nl + 1) : slice;
}
