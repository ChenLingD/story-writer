/**
 * 宽松 JSON 解析：容忍弱模型常见的格式问题（ADR-0002）。
 * - 代码围栏、前后多余文字
 * - 尾逗号
 * - 智能引号 / 全角引号（仅当不替换就解析不了时）
 * - 字符串里没转义的英文引号（如 "那句"别走"落了空"）
 * - 闭合后多余的括号或文字；中间漏写或多写的右括号
 * - 被截断的输出（自动补全未闭合的字符串、括号）
 */
export type LenientResult<T = unknown> =
  { ok: true; value: T; repaired: boolean } | { ok: false; error: string };

export function parseLenientJson<T = unknown>(input: string): LenientResult<T> {
  const text = input.trim();
  try {
    return { ok: true, value: JSON.parse(text) as T, repaired: false };
  } catch {
    // fall through to repair
  }
  // 先不动引号：中文正文里的“”通常是内容（如 木牌写着“今日已打烊”），替换会把 JSON 弄坏。
  // 只有这样仍解析不了，才把智能引号当成 JSON 引号再试一次。
  let firstError = '';
  for (const opts of [
    { fixQuotes: false },
    { fixQuotes: false, innerQuotes: true },
    { fixQuotes: true },
  ]) {
    const repaired = repairJson(text, opts);
    if (repaired === null) return { ok: false, error: '找不到 JSON 内容' };
    try {
      return { ok: true, value: JSON.parse(repaired) as T, repaired: true };
    } catch (e) {
      firstError ||= e instanceof Error ? e.message : String(e);
    }
  }
  return { ok: false, error: firstError };
}

/** 字符串里遇到的引号是不是真的结尾：后面应当紧跟 JSON 的分隔符 */
function closesString(rest: string): boolean {
  const next = rest.trimStart();
  if (!next || /^[}\]:]/.test(next)) return true;
  return /^,\s*(["{[\]}\d-]|true|false|null|$)/.test(next);
}

export function repairJson(
  input: string,
  opts: { fixQuotes?: boolean; innerQuotes?: boolean } = {},
): string | null {
  let text = input.replace(/^```[a-zA-Z:_-]*\s*\n?/, '').replace(/\n?```\s*$/, '');
  if (opts.fixQuotes ?? true) text = text.replace(/[“”＂]/g, '"');

  const start = text.search(/[[{]/);
  if (start === -1) return null;
  text = text.slice(start);

  // 单遍扫描：跟踪字符串与括号栈，截掉闭合后的多余文字，补全截断
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') {
        if (opts.innerQuotes && !closesString(text.slice(i + 1, i + 40))) {
          text = text.slice(0, i) + '\\"' + text.slice(i + 1);
          i++;
        } else inString = false;
      } else if (ch === '\n') {
        // 字符串内的裸换行 → 转义
        text = text.slice(0, i) + '\\n' + text.slice(i + 1);
        i++;
      }
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') {
      // 对象里该写键名的地方出现了 ", {"：前面的对象漏了右括号（常见于
      // [{"data": {...,"reason": "..."}, {...}] 这种 data 没闭合就写了 reason），
      // 在逗号前把对象补到外层数组为止
      if (stack.at(-1) === '}' && stack.includes(']')) {
        let j = i - 1;
        while (j >= 0 && /\s/.test(text[j]!)) j--;
        if (text[j] === ',') {
          let fix = '';
          while (stack.at(-1) === '}') fix += stack.pop()!;
          text = text.slice(0, j) + fix + text.slice(j);
          i += fix.length;
        }
      }
      stack.push(ch === '{' ? '}' : ']');
    } else if (ch === '}' || ch === ']') {
      if (stack.at(-1) !== ch) {
        if (stack.includes(ch)) {
          // 漏写了内层的右括号（如 [{"data": {...}] 少一个 }）：先补上缺的
          let fix = '';
          while (stack.at(-1) !== ch) fix += stack.pop()!;
          text = text.slice(0, i) + fix + text.slice(i);
          i += fix.length;
        } else {
          // 多余的右括号：删掉
          text = text.slice(0, i) + text.slice(i + 1);
          i--;
          continue;
        }
      }
      stack.pop();
      if (stack.length === 0) {
        end = i + 1;
        break;
      }
    }
  }

  if (end !== -1) {
    text = text.slice(0, end);
  } else {
    // 截断：闭合字符串，去掉悬空的逗号/冒号/不完整键，补括号
    if (inString) text += '"';
    text = text.replace(/[,:]\s*$/, '');
    text = text.replace(/,\s*"[^"]*"\s*$/, (m) => (stack.at(-1) === '}' ? '' : m));
    text += stack.reverse().join('');
  }

  // 尾逗号
  text = text.replace(/,(\s*[}\]])/g, '$1');
  return text;
}
