import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('M3：分出故事线 → 新线上改写 → 版本对比 → 切回原线不受影响', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '离线测试（Mock）' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('故事线测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《故事线测试》')).toBeVisible();

  // 用接口准备一章正文
  const projects = (await (await page.request.get('/api/projects')).json()) as {
    id: string;
    title: string;
  }[];
  const pid = projects.find((p) => p.title === '故事线测试')!.id;
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '归来' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: '雨夜，林夏回到旧宅。\n\n门没有锁。' },
  });
  await page.reload();
  await page.locator('aside').getByText('归来').click();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('门没有锁');

  // 分出新故事线
  await page.getByRole('button', { name: /🌿 主线/ }).click();
  await page.getByRole('button', { name: '＋ 从这里分出新故事线' }).click();
  await page.getByLabel('新故事线名称').fill('林夏没回来');
  await page.getByRole('button', { name: '分出并切换' }).click();
  await expect(page.getByRole('button', { name: /🌿 林夏没回来/ })).toBeVisible();
  await expect(editor).toContainText('门没有锁');

  // 新线上改写
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('她终究没有推开那扇门。');
  await expect(page.getByText('已保存')).toBeVisible({ timeout: 10_000 });

  // 版本历史：两个版本分属两条线，可以对比
  await page.getByRole('button', { name: /历史/ }).first().click();
  const list = page.getByRole('list', { name: '版本列表' });
  await expect(list.getByText('🌿 主线')).toBeVisible();
  await expect(list.getByText('🌿 林夏没回来')).toBeVisible();
  await list.getByRole('checkbox').last().check();
  const cmp = page.getByRole('region', { name: '版本对比' });
  await expect(cmp.locator('ins')).toContainText('她终究没有推开那扇门');
  await shot(page, 'm3-01-compare');
  await page.keyboard.press('Escape');
  await page.mouse.click(10, 400);

  // 切回主线：原文不变
  await page.getByRole('button', { name: /🌿 林夏没回来/ }).click();
  const menu = page.getByRole('menu', { name: '故事线' });
  await expect(menu.getByText('从「主线」《归来》处分出')).toBeVisible();
  await expect(menu.getByText(/1 章 · 22 字/)).toBeVisible();
  await shot(page, 'm3-02-menu');
  await menu.getByRole('menuitemradio', { name: /^主线/ }).click();
  await expect(page.getByRole('button', { name: /🌿 主线/ })).toBeVisible();
  await expect(editor).toContainText('门没有锁');
  await expect(editor).not.toContainText('她终究没有推开那扇门');

  // 再切回新线
  await page.getByRole('button', { name: /🌿 主线/ }).click();
  await menu.getByRole('menuitemradio', { name: /^林夏没回来/ }).click();
  await expect(editor).toContainText('她终究没有推开那扇门');
});
