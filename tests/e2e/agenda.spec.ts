import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('待办：AI 登记问题 → 确认结论 → 必备项进度 → 提示整理大纲', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '离线测试（Mock）' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('待办测试');
  await page.getByRole('button', { name: '创建' }).click();
  const steps = page.getByRole('list', { name: '写作进度' });
  await expect(steps).toContainText('聊构思 0/5');

  // AI 登记新问题，并提议定下"主角"
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('主角就是林夏吧');
  await input.press('Enter');
  await expect(page.getByText('📝 登记了 1 个待定问题：')).toBeVisible();
  await expect(page.getByText('✔ 可以定下：Q2 主角')).toBeVisible();
  await expect(page.getByRole('tab', { name: /待办/ })).toContainText('7'); // 6 个未决 + 1 个待确认
  await shot(page, 'agenda-01-chat');
  await page.getByRole('button', { name: '就这么定' }).click();
  await expect(page.getByText('✓ 已定下，记入待办历史')).toBeVisible();
  await expect(steps).toContainText('聊构思 1/5');

  // 待办页：其余必备项一项定下、其余跳过
  await page.getByRole('tab', { name: /待办/ }).click();
  await expect(
    page
      .getByRole('listitem', { name: 'Q2 主角' })
      .getByText('主角林夏，28 岁，回旧宅寻找失踪十年的哥哥。'),
  ).toBeVisible();
  const q1 = page.getByRole('listitem', { name: 'Q1 核心设定' });
  await q1.getByRole('button', { name: '定下来' }).click();
  await page.getByRole('textbox', { name: 'Q1 的结论' }).fill('雨夜旧宅里藏着家族秘密。');
  await page.getByRole('button', { name: '保存结论' }).click();
  await expect(q1.getByText('雨夜旧宅里藏着家族秘密。')).toBeVisible();
  for (const name of ['Q3 核心冲突', 'Q4 类型与基调', 'Q5 结局方向']) {
    await page.getByRole('listitem', { name }).getByRole('button', { name: '跳过' }).click();
  }
  await expect(page.getByText('✓ 构思必备项都定下来了，可以在左边点')).toBeVisible();
  await expect(steps).toContainText('聊构思 5/5');
  await expect(page.getByText(/构思必备项都定下来了（5\/5）/)).toBeVisible();

  // 历史
  await q1.getByRole('button', { name: '历史' }).click();
  await expect(q1.getByText(/定下：雨夜旧宅里藏着家族秘密/)).toBeVisible();
  await expect(page.getByRole('button', { name: '▶ 整理成大纲' })).toBeEnabled({ timeout: 500 });
  await shot(page, 'agenda-02-tab');

  // 下一步按钮被强调，点了就整理大纲
  await page.getByRole('button', { name: '▶ 整理成大纲' }).click();
  await expect(page.getByRole('button', { name: '应用并创建章节' })).toBeVisible();
});
