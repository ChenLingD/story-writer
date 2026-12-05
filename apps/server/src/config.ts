import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '../../..');

export const config = {
  /** 只监听本机（architecture §7） */
  host: process.env.SW_HOST ?? '127.0.0.1',
  port: Number(process.env.SW_PORT ?? 8787),
  dataDir: process.env.SW_DATA_DIR ?? path.join(REPO_ROOT, 'data'),
  version: '0.0.1',
};
