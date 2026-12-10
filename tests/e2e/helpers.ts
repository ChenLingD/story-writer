import { expect, type Page } from '@playwright/test';

/**
 * 打开设置并进入"添加模型服务"表单。
 * 各用例并行跑、共用一个数据库：已经有服务时表单不会自动打开，要先点"+ 添加"。
 */
export async function openProviderForm(page: Page) {
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  const mock = page.getByRole('button', { name: '离线测试（Mock）' });
  const add = page.getByRole('button', { name: '+ 添加' });
  await expect(mock.or(add)).toBeVisible();
  if (!(await mock.isVisible())) await add.click();
  await mock.click();
}

/** 配置离线测试（Mock）模型并关闭设置 */
export async function setupMock(page: Page) {
  await openProviderForm(page);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');
}
