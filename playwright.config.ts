import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// E2E 使用独立端口和临时数据目录，不影响日常数据
const dataDir = path.join(os.tmpdir(), `sw-e2e-${process.pid}`);
const env = { SW_PORT: '8788', SW_WEB_PORT: '5174', SW_DATA_DIR: dataDir };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: {
    // 偶发失败时留下现场
    trace: 'retain-on-failure', baseURL: 'http://127.0.0.1:5174', viewport: { width: 1440, height: 900 }, locale: 'zh-CN' },
  outputDir: 'tests/e2e/.results',
  webServer: [
    { command: 'npm run start -w @sw/server', url: 'http://127.0.0.1:8788/api/health', env, reuseExistingServer: false },
    // Playwright 在 Windows 上强制结束 Vite，进程锁文件会残留；E2E 用独立端口（strictPort），跳过锁检查
    { command: 'npm run dev -w @sw/web -- --bypass-lock', url: 'http://127.0.0.1:5174', env, reuseExistingServer: false },
  ],
});
