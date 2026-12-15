import { expect, test } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (name: string) => ({ path: `tests/e2e/.results/screens/${name}.png` });

test('等 AI 回复：时间和 token 一直在跳；失败了说明原因，刷新后还在，可以重新生成', async ({
  page,
}) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('等待测试');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const progress = page.getByLabel('回复进度');

  await input.fill('模拟思考一下');
  await input.press('Enter');
  await expect(progress).toContainText('AI 正在思考');
  const tokens = async () =>
    Number(/约 ([\d,]+) token/.exec((await progress.textContent()) ?? '')?.[1]?.replace(',', ''));
  const first = await tokens();
  expect(first).toBeGreaterThan(0);
  await expect(progress).toContainText('0:01');
  expect(await tokens()).toBeGreaterThan(first);
  await page.screenshot(shot('reply-01-thinking'));
  await expect(page.getByText(/我理解你的想法：「模拟思考一下」/)).toBeVisible();
  await expect(progress).toBeHidden();

  await input.fill('模拟断线');
  await input.press('Enter');
  const alert = page.getByText(/⚠ 没有收到回复：.*连接中途断了/);
  await expect(alert).toBeVisible();
  await page.screenshot(shot('reply-02-failed'));
  await page.reload();
  await expect(alert).toBeVisible();
  await expect(page.getByRole('button', { name: '↻ 重新生成' }).last()).toBeEnabled();
});
