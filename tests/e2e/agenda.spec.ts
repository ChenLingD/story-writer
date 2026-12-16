import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('待办：AI 登记问题 → 对话里答过的直接关闭、可撤销 → 必备项进度 → 提示整理大纲', async ({
  page,
}) => {
  await page.goto('/');
  await setupMock(page);

  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('待办测试');
  await page.getByRole('button', { name: '创建' }).click();
  const steps = page.getByRole('list', { name: '写作进度' });
  await expect(steps).toContainText('聊构思 0/6');

  // AI 登记新问题，并直接定下"主角"
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('主角就是林夏吧');
  await input.press('Enter');
  await expect(page.getByText('📝 登记了 1 个待定问题：')).toBeVisible();
  await expect(page.getByText('✔ 已定下 Q2 主角')).toBeVisible();
  await expect(page.getByRole('tab', { name: /待办/ })).toContainText('6');
  await expect(steps).toContainText('聊构思 1/6');
  await shot(page, 'agenda-01-chat');
  // 撤销后回到待定，再说一次又会定下
  await page.getByRole('button', { name: '撤销 Q2' }).click();
  await expect(page.getByText('✔ 已定下 Q2 主角')).toBeHidden();
  await expect(steps).toContainText('聊构思 0/6');
  await input.fill('主角就定林夏');
  await input.press('Enter');
  await expect(page.getByText('✔ 已定下 Q2 主角')).toBeVisible();
  await expect(steps).toContainText('聊构思 1/6');

  // 细节先放一边：不算在待办数量里
  await page.getByRole('tab', { name: /待办/ }).click();
  await page
    .getByRole('listitem', { name: /^Q7 / })
    .getByRole('button', { name: '写到时再定' })
    .click();
  await page.getByRole('button', { name: /写到时再定（1）/ }).click();
  await expect(page.getByRole('button', { name: '现在就谈' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /待办/ })).toContainText('5');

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
  for (const name of ['Q3 核心冲突', 'Q4 类型与基调', 'Q5 结局方向', 'Q6 主线走向']) {
    await page.getByRole('listitem', { name }).getByRole('button', { name: '跳过' }).click();
  }
  await expect(page.getByText('✓ 构思必备项都定下来了，可以在左边点')).toBeVisible();
  await expect(steps).toContainText('聊构思 6/6');
  await expect(page.getByText(/构思必备项都定下来了（6\/6）/)).toBeVisible();

  // 历史
  await q1.getByRole('button', { name: '历史' }).click();
  await expect(q1.getByText(/定下：雨夜旧宅里藏着家族秘密/)).toBeVisible();
  await expect(page.getByRole('button', { name: '▶ 整理成大纲' })).toBeEnabled({ timeout: 500 });
  await shot(page, 'agenda-02-tab');

  // 下一步按钮被强调，点了就整理大纲
  await page.getByRole('button', { name: '▶ 整理成大纲' }).click();
  await expect(page.getByRole('button', { name: '应用并创建章节' })).toBeVisible();
});
