/**
 * 界面语言（中文 / English）。
 *
 * 文案直接用中文原文当 key：tr('保存') → 英文界面下查 locales/en.ts，查不到就显示中文。
 * 只翻译界面本身；对话、正文、设定等用户内容和发给 AI 的提示词不翻译。
 * 切换语言会刷新页面，这样模块里预先算好的文案（labels.ts、help.ts）也会跟着变。
 */
import { en } from './locales/en';
import { enData, enNouns } from './locales/en-data';
import { enServer, enServerPatterns } from './locales/en-server';

export type Lang = 'zh' | 'en';
const STORAGE_KEY = 'sw.lang';

function detect(): Lang {
  // 非浏览器环境（单元测试）固定中文
  if (typeof localStorage === 'undefined') return 'zh';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    /* 隐私模式等读不了 localStorage */
  }
  return /^zh/i.test(navigator.language) ? 'zh' : 'en';
}

export const lang: Lang = detect();

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';

export function setLang(next: Lang) {
  if (next === lang) return;
  localStorage.setItem(STORAGE_KEY, next);
  window.location.reload();
}

/** 翻译界面文案；{0} {1} 依次替换为参数 */
export function tr(key: string, ...args: unknown[]): string {
  const s = lang === 'en' ? (en[key] ?? key) : key;
  return args.length ? s.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? '')) : s;
}

/** 翻译后端返回的提示（错误信息、进度）：整句、带变量的规则，或"前缀：细节"只翻前缀 */
export function trMsg(msg: string): string {
  if (lang === 'zh' || !msg) return msg;
  const exact = en[msg] ?? enServer[msg];
  if (exact) return exact;
  const noun = /^(.+)不存在$/s.exec(msg)?.[1];
  if (noun && enNouns[noun]) return `${enNouns[noun]} not found`;
  for (const [re, out] of enServerPatterns) {
    if (re.test(msg)) return msg.replace(re, out).trim();
  }
  const i = msg.indexOf('：');
  const head = i > 0 ? (en[msg.slice(0, i)] ?? enServer[msg.slice(0, i)]) : undefined;
  return head ? `${head}: ${msg.slice(i + 1)}` : msg;
}

/** 显示后端预置的默认内容（构思必备项、默认分段、状态字段、"主线"等）：和默认文字完全一致才翻译 */
export function trData(text: string): string {
  return lang === 'en' ? (enData[text] ?? text) : text;
}
