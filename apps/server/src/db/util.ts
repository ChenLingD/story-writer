import { ulid } from 'ulid';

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
