import { monotonicFactory } from 'ulid';

// 同一毫秒内生成的 id 仍保持递增，按 id 排序 = 按创建顺序
const ulid = monotonicFactory();

export const newId = () => ulid();
export const now = () => new Date().toISOString();

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (text == null || text === '') return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export class HttpError extends Error {
  constructor(
    public status: 400 | 404 | 409 | 422 | 500 | 502,
    message: string,
  ) {
    super(message);
  }
}

export function notFound(what: string): never {
  throw new HttpError(404, `${what}不存在`);
}

/** 在事务中执行（node:sqlite 没有内置 transaction 包装） */
export function runTx<T>(db: import('node:sqlite').DatabaseSync, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/**
 * 局部更新：只保留请求里实际出现的字段。
 * zod v4 的 `.partial()` 仍会给缺省字段填默认值，直接合并会把没传的字段重置。
 */
export function presentOnly<T extends object>(parsed: T, raw: unknown): Partial<T> {
  const keys = raw && typeof raw === 'object' ? Object.keys(raw) : [];
  return Object.fromEntries(
    Object.entries(parsed).filter(([k, v]) => keys.includes(k) && v !== undefined),
  ) as Partial<T>;
}
