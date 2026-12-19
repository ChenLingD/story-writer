import { expect, test, type Page } from '@playwright/test';
import { openProviderForm } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('M1：配置模型 → 新建项目 → 构思 → 大纲 → 节拍 → 写作 → 手动编辑', async ({ page }) => {
  await page.goto('/');

  // 1. 配置离线测试模型
  await openProviderForm(page);
  await page.getByRole('button', { name: '测试连接' }).click();
  await expect(page.getByText(/连接成功/)).toBeVisible();
  await shot(page, '01-settings');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');

  // 2. 新建项目（默认直接写；这里选规划写作，走一遍节拍）
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('雨夜旧宅');
  await expect(page.getByRole('radio').first()).toBeChecked();
  await shot(page, '02-new-project');
  await page.getByRole('radio', { name: /规划写作/ }).check();
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《雨夜旧宅》')).toBeVisible();
  await expect(page.getByText('从这里开始')).toBeVisible();
  await shot(page, '02b-empty-project');

  // 3. 构思
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('我想写一个雨夜回到旧宅的故事');
  await input.press('Enter');
  await expect(page.getByText(/模拟回复/)).toBeVisible();

  // 4. 大纲 → 应用并创建章节
  await expect(page.getByRole('list', { name: '写作进度' })).toContainText('1聊构思');
  // 悬停显示说明
  await page.getByRole('button', { name: '▶ 整理成大纲' }).hover();
  await expect(page.getByRole('tooltip')).toContainText('整理（或更新）全书大纲');
  await shot(page, '03a-tooltip');
  await page.getByRole('button', { name: '更多操作 ▾' }).click();
  await expect(page.getByRole('menuitem', { name: /写本章/ })).toBeDisabled();
  await shot(page, '03b-actions-menu');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '▶ 整理成大纲' }).click();
  await page.getByRole('button', { name: '应用并创建章节' }).click();
  await expect(page.getByText('✓ 已应用大纲并创建章节')).toBeVisible();
  await expect(page.locator('aside').getByText('归来')).toBeVisible();
  await shot(page, '03-outline');

  // 5. 第 1 章节拍 → 采用 → 确认并开始写作
  await page.locator('aside').getByText('归来').click();
  await expect(page.getByRole('list', { name: '写作进度' })).toContainText('逐章写 · 第1章');
  await page.getByRole('button', { name: '▶ 规划第1章节拍' }).click();
  await page.getByRole('button', { name: /采用这组节拍/ }).click();
  await expect(page.getByText('未确认')).toBeVisible();
  await shot(page, '04-beats');
  await page.getByRole('button', { name: '确认并开始写作' }).click();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('雨还没有停', { timeout: 15_000 });
  await shot(page, '05-written');

  // 6. 手动编辑并自动保存
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('她屏住呼吸，慢慢走向楼梯。');
  await expect(page.getByText('已保存')).toBeVisible({ timeout: 10_000 });

  // 7. 刷新后内容仍在
  await page.reload();
  await page.locator('aside').getByText('归来').click();
  await expect(page.getByLabel('章节正文')).toContainText('她屏住呼吸');

  // 8. 本次发送内容
  await page.getByRole('button', { name: '📋 本次发送内容' }).last().click();
  await expect(page.getByText('合计约')).toBeVisible();
  await shot(page, '06-context');
});
