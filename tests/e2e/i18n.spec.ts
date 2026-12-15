import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

// 英文浏览器第一次打开默认英文界面
test.use({ locale: 'en-US' });

test('界面语言：英文浏览器默认英文 → 切到中文 → 切回英文；用户内容不翻译', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: '+ New project' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'i18n-01-home-en');

  // 切到中文：刷新后界面变中文，选择记住
  await page.getByRole('button', { name: '中文' }).click();
  await expect(page.getByRole('button', { name: '+ 新建项目' })).toBeVisible();
  await setupMock(page);

  // 对话加载得慢时就按发送：消息不能丢
  await page.route('**/api/projects/*/conversation', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('雨夜旧宅');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('我想写一个雨夜回到旧宅的故事');
  await input.press('Enter');
  await expect(page.getByText(/模拟回复/)).toBeVisible();

  // 切回英文：界面英文，项目名和对话内容保持原样
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('button', { name: '⚙ Settings' })).toBeVisible();
  await expect(page.getByText('《雨夜旧宅》').or(page.getByText('“雨夜旧宅”'))).toBeVisible();
  await expect(page.getByText('我想写一个雨夜回到旧宅的故事', { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder(/Talk about your story with the AI/)).toBeVisible();
  await page.getByRole('button', { name: '▶ Build outline' }).hover();
  await expect(page.getByRole('tooltip')).toContainText('book outline');
  await shot(page, 'i18n-02-workspace-en');

  // 后端预置的默认内容按原文匹配翻译显示：默认故事线、构思必备项
  await expect(page.getByRole('button', { name: /🌿 Main/ })).toBeVisible();
  await page.getByRole('tab', { name: 'To-do' }).click();
  await expect(page.getByText('Premise', { exact: true })).toBeVisible();

  // 右侧各个标签页
  for (const tab of ['Outline', 'Bible', 'Style', 'To-do', 'Timeline']) {
    await page.getByRole('tab', { name: tab }).click();
    await shot(page, `i18n-03-tab-${tab.toLowerCase()}`);
  }

  // 设置
  await page.getByRole('button', { name: '⚙ Settings' }).click();
  await expect(page.getByRole('button', { name: 'Model services' })).toBeVisible();
  await shot(page, 'i18n-04-settings-en');
  await page.keyboard.press('Escape');

  // 刷新后仍是英文
  await page.reload();
  await expect(page.getByRole('button', { name: '⚙ Settings' })).toBeVisible();
});
