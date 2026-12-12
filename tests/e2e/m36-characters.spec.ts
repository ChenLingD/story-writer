import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('M3.6：定稿 → 人物更新提示 → 确认新人物和关系 → AI 分类 → 三种视图 → 详情跳原文 → 整批撤销', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('人物测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《人物测试》')).toBeVisible();

  const projects = (await (await page.request.get('/api/projects')).json()) as {
    id: string;
    title: string;
  }[];
  const pid = projects.find((p) => p.title === '人物测试')!.id;
  for (const name of ['林夏', '林远'])
    await page.request.post(`/api/projects/${pid}/bible`, {
      data: { type: 'character', name, keys: [name] },
    });
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '归来' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: '雨还没有停。林夏站在旧宅门口。\n\n周婶撑伞出来，说林远还是没有消息。' },
  });
  await page.reload();

  // 空的跟踪状态：人物页有引导
  await page.getByRole('button', { name: '👥 人物' }).click();
  await expect(page.getByTestId('character-card')).toHaveCount(2);
  await expect(page.getByText('章节定稿后，AI 会自动记下')).toBeVisible();
  await page.getByRole('button', { name: '← 返回写作' }).click();

  // 定稿 → 提示更新了几个人物
  await page.locator('aside').getByText('归来').click();
  await page.getByRole('button', { name: '✔ 标记定稿' }).click();
  await expect(
    page.getByText(/《归来》更新了 2 个人物（1 条经历、2 项状态），另有 2 条建议/),
  ).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole('button', { name: '去人物页看看' }).click();

  // 待处理：新人物 + 关系建议
  const inbox = page.getByTestId('character-inbox');
  await expect(inbox.getByLabel('新人物名字')).toHaveValue('周婶');
  await shot(page, 'm36-01-inbox');
  await inbox.getByRole('button', { name: '加入设定集' }).click();
  await expect(page.getByTestId('character-card')).toHaveCount(3);
  await expect(inbox.getByText('关系变化建议')).toBeVisible();
  await inbox.getByRole('button', { name: '接受' }).click();
  await expect(inbox.getByText('关系变化建议')).toHaveCount(0);

  // AI 建议分类 → 全部接受 → 按阵营分组
  await page.getByRole('button', { name: '✨ AI 建议分类' }).click();
  await expect(inbox.getByText('✨ AI 的分类建议')).toBeVisible();
  await expect(inbox.getByText('阵营', { exact: true })).toBeVisible();
  await inbox.getByRole('button', { name: '全部接受' }).click();
  await expect(inbox.getByText('✨ AI 的分类建议')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /林家/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /外人/ })).toBeVisible();

  // 筛选：只看外人
  await page.getByRole('button', { name: '外人', exact: true }).click();
  await expect(page.getByTestId('character-card')).toHaveCount(1);
  await page.getByRole('button', { name: '外人', exact: true }).click();
  await expect(page.getByTestId('character-card')).toHaveCount(3);
  await shot(page, 'm36-02-category');

  // 搜索别名
  await page.getByLabel('搜索人物').fill('夏夏');
  await expect(page.getByTestId('character-card')).toHaveCount(1);
  await page.getByLabel('搜索人物').fill('');

  // 关系视图
  await page.getByRole('button', { name: '关系', exact: true }).click();
  await expect(page.getByTestId('relation-graph').getByText('兄妹')).toBeVisible();
  await page.getByLabel('章节').fill('0');
  await expect(page.getByText('这一章为止还没有关系')).toBeVisible();
  await page.getByLabel('章节').fill('1');
  await shot(page, 'm36-03-relations');

  // 表格视图
  await page.getByRole('button', { name: '表格', exact: true }).click();
  const table = page.getByTestId('character-table');
  await expect(table.getByRole('row', { name: /林夏/ })).toContainText('旧宅阁楼');
  await table.getByRole('row', { name: /林夏/ }).click();

  // 详情：经历、状态、出场；看原文
  const detail = page.getByTestId('character-detail');
  await expect(detail.getByText('林夏回到旧宅，发现有人来过。')).toBeVisible();
  await expect(detail.getByText('轻伤')).toBeVisible();
  await expect(detail.getByRole('button', { name: '第1章 · 1' })).toBeVisible();
  await shot(page, 'm36-04-detail');
  await detail.getByRole('button', { name: '📄 看原文' }).click();
  await expect(page.getByLabel('章节正文')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString()))
    .toBe('雨还没有停。林夏站在');

  // 整批撤销
  await page.getByRole('button', { name: '👥 人物' }).click();
  await detail.getByRole('button', { name: '关闭详情' }).click();
  await inbox.getByRole('button', { name: /更新记录（1）/ }).click();
  page.once('dialog', (d) => void d.accept());
  await inbox.getByRole('button', { name: '整批撤销' }).click();
  await expect(page.getByRole('button', { name: '🔄 跟踪 1 个定稿章节' })).toBeVisible();
  await page.getByRole('button', { name: '表格', exact: true }).click();
  await expect(table.getByRole('row', { name: /林夏/ })).not.toContainText('旧宅阁楼');
});
