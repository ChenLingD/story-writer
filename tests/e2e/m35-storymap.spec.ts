import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('M3.5：定稿 → 故事图出现 AI 建议 → 接受 → 批注修订 → 跳到原文 → 分叉对比', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('故事图测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《故事图测试》')).toBeVisible();

  const projects = (await (await page.request.get('/api/projects')).json()) as {
    id: string;
    title: string;
  }[];
  const pid = projects.find((p) => p.title === '故事图测试')!.id;
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '归来' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: '雨还没有停。林夏站在旧宅门口。\n\n阁楼传来一声响动。' },
  });
  await page.reload();
  await page.locator('aside').getByText('归来').click();

  // 空的故事图有引导
  await page.getByRole('button', { name: '🗺 故事图' }).click();
  await expect(page.getByText('故事图还是空的')).toBeVisible();
  await page.getByRole('button', { name: '← 返回写作' }).click();

  // 定稿 → 提示有故事图建议
  await page.getByRole('button', { name: '✔ 标记定稿' }).click();
  await expect(page.getByText(/AI 从这一章找出了 2 个事件/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '去故事图看看' }).click();

  const ev = page.getByLabel('节点 雨夜回到旧宅');
  await expect(ev).toBeVisible();
  await expect(page.getByLabel('节点 阁楼的响动')).toBeVisible();
  await expect(page.getByText('3 条 AI 建议')).toBeVisible();
  await shot(page, 'm35-01-proposals');

  // 说明这一页是什么；卡片不叠在一起，线上的文字不被卡片挡住
  await expect(page.getByText(/整本书的情节示意图/)).toBeVisible();
  await page.getByRole('button', { name: '🧹 自动整理' }).click();
  await page.waitForTimeout(600);
  const boxes = await Promise.all(
    [ev, page.getByLabel('节点 阁楼的响动'), page.getByTestId('edge-label').first()].map(
      async (l) => (await l.boundingBox())!,
    ),
  );
  boxes.forEach((p, i) =>
    boxes.slice(i + 1).forEach((q) => {
      const apart =
        p.x + p.width <= q.x ||
        q.x + q.width <= p.x ||
        p.y + p.height <= q.y ||
        q.y + q.height <= p.y;
      expect(apart).toBe(true);
    }),
  );

  // 节点卡片上直接接受；拒绝另一个
  await ev.getByRole('button', { name: '✓ 加入' }).click();
  await page.getByLabel('节点 阁楼的响动').getByRole('button', { name: '✕' }).click();
  await expect(page.getByLabel('节点 阁楼的响动')).toHaveCount(0);
  await expect(ev.getByText('AI 建议')).toHaveCount(0);

  // 批注 → 按批注修订 → 接受修改
  await ev.click();
  const panel = page.getByRole('complementary', { name: '节点详情' });
  await panel.getByLabel('新批注').fill('这件事应该发生在十年前');
  await panel.getByRole('button', { name: '添加' }).click();
  await page.getByRole('button', { name: /按批注修订（1）/ }).click();
  await expect(panel.getByText('按批注修订的建议')).toBeVisible();
  await expect(panel.getByText('我理解作者想把它挪到十年前。')).toBeVisible();
  await shot(page, 'm35-02-revise');
  await panel.getByRole('button', { name: '接受修改' }).click();
  await expect(panel.getByText('按批注修订的建议')).toHaveCount(0);
  await expect(ev.getByText('⏱ 十年前')).toBeVisible();

  // 跳到原文：回到写作页并选中那段
  await panel.getByRole('button', { name: '↗ 跳到原文' }).click();
  await expect(page.getByLabel('章节正文')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString()))
    .toBe('雨还没有停。林夏站在');

  // 正文 → 故事图定位
  await page.getByRole('button', { name: '🗺 在故事图中' }).click();
  await expect(page.getByRole('complementary', { name: '节点详情' })).toBeVisible();

  // 分出新故事线 → 新线上改节点 → 对比
  page.once('dialog', (d) => void d.accept('IF线'));
  await page
    .getByRole('complementary', { name: '节点详情' })
    .getByRole('button', { name: '⑂ 从这里分出新故事线' })
    .click();
  await expect(page.getByRole('button', { name: /🌿 IF线/ })).toBeVisible();
  await expect(page.getByText(/从「主线」分出/)).toBeVisible();
  await page.getByLabel('节点 雨夜回到旧宅').click();
  const p2 = page.getByRole('complementary', { name: '节点详情' });
  await p2.getByLabel('节点标题').fill('林夏没有回来');
  await p2.getByRole('button', { name: '保存' }).click();
  await page.getByLabel('对比故事线').selectOption({ label: '对比：主线' });
  await expect(page.getByText('改变 1')).toBeVisible();
  await expect(page.getByText('之前：雨夜回到旧宅')).toBeVisible();
  await shot(page, 'm35-03-compare');
});
