import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// 生成使用说明（docs/guide.md）的截图：npm run docs:screens
// 独立端口、临时数据目录、离线演示模型，不影响日常数据
const dataDir = path.join(os.tmpdir(), `sw-guide-${process.pid}`);
const env = { SW_PORT: '8789', SW_WEB_PORT: '5175', SW_DATA_DIR: dataDir };

export default defineConfig({
  testDir: 'tests/guide',
  timeout: 180_000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5175',
    viewport: { width: 1440, height: 860 },
    locale: 'zh-CN',
    colorScheme: 'light',
    actionTimeout: 15_000,
  },
  outputDir: 'tests/guide/.results',
  webServer: [
    {
      command: 'npm run start -w @sw/server',
      url: 'http://127.0.0.1:8789/api/health',
      env,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -w @sw/web -- --bypass-lock',
      url: 'http://127.0.0.1:5175',
      env,
      reuseExistingServer: false,
    },
  ],
});
