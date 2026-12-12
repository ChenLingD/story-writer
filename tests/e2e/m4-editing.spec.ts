import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

test('M4：选区精简 → 批注 → 按批注修订 → 对话改正文 → 共写接龙与撤回', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('编辑测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《编辑测试》')).toBeVisible();

  const projects = (await (await page.request.get('/api/projects')).json()) as {
    id: string;
    title: string;
  }[];
  const pid = projects.find((p) => p.title === '编辑测试')!.id;
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '归来' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: '雨还没有停。\n\n林夏站在旧宅门口，伸手摸向门框上方。\n\n门开了。' },
  });
  await page.reload();
  await page.locator('aside').getByText('归来').click();
  const body = page.getByLabel('章节正文');
  await expect(body).toContainText('门开了。');

  // 1. 选中一段 → 精简 → 看到 AI 的理解和对比 → 接受
  await body.getByText('林夏站在旧宅门口').click({ clickCount: 3 });
  const toolbar = page.getByRole('toolbar', { name: '选中文字的操作' });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole('button', { name: '➖ 精简' }).click();
  const card = page.getByRole('dialog', { name: '➖ 精简' });
  await expect(card.getByText(/🤔 你想精简/)).toBeVisible();
  await shot(page, 'm4-01-selection');
  await card.getByRole('button', { name: '接受' }).click();
  await expect(card).toHaveCount(0);
  await expect(body).toContainText('林夏站在旧宅门口，');
  await expect(body).not.toContainText('门框上方');

  // 2. 批注 → 面板里出现、正文高亮
  await body.getByText('门开了。').click({ clickCount: 3 });
  await toolbar.getByRole('button', { name: '💬 批注' }).click();
  await page.getByLabel('批注内容').fill('太突然');
  await page.getByRole('button', { name: '添加', exact: true }).click();
  const panel = page.getByTestId('comments-panel');
  await expect(panel.getByTestId('comment-item')).toContainText('太突然');
  await expect(body.locator('.sw-comment')).toHaveText('门开了。');
  await expect(page.getByRole('button', { name: '💬 批注（1）' })).toBeVisible();

  // 3. 按批注修订 → 接受 → 正文改了、批注解决
  await panel.getByRole('button', { name: '✨ 按批注修订（1）' }).click();
  await expect(panel.getByText('🤔 按批注"太突然"修改这句。')).toBeVisible();
  await shot(page, 'm4-02-comments');
  await panel.getByRole('button', { name: '接受修改' }).click();
  await expect(panel.getByText('✓ 已改，批注已解决')).toBeVisible();
  await expect(body).toContainText('门开了。（已按批注修改）');
  await expect(page.getByRole('button', { name: '💬 批注', exact: true })).toBeVisible();

  // 4. 对话里说"把第一段改紧凑" → 修改卡片 → 应用到正文
  await page.getByPlaceholder(/和 AI 聊聊你的故事/).fill('把第一段改得紧凑一点');
  await page.getByRole('button', { name: '发送' }).click();
  const editCard = page.getByText('✏️ 修改正文');
  await expect(editCard).toBeVisible({ timeout: 10_000 });
  await shot(page, 'm4-03-chat-edit');
  await page.getByRole('button', { name: '应用到正文' }).click();
  await expect(page.getByText('✓ 已应用到正文')).toBeVisible();
  await expect(body).toContainText('雨还没有停，一刻也没有停。');

  // 5. 共写接龙：AI 接一段，可以撤回
  await page.getByRole('combobox').filter({ hasText: '跟随项目' }).selectOption('cowrite');
  const bar = page.getByTestId('segment-bar');
  await bar.getByRole('button', { name: '🤝 AI 接一段' }).click();
  await expect(body).toContainText('门后传来一声咳嗽', { timeout: 10_000 });
  await bar.getByRole('button', { name: '↶ 撤回 AI 这一段' }).click();
  await expect(body).not.toContainText('门后传来一声咳嗽');
  await expect(body).toContainText('门开了。（已按批注修改）');

  // 6. 撤销 / 重做：撤回的那段可以重做回来；再撤销一步看改动；在正文里按 Ctrl+Z
  const redo = page.getByRole('button', { name: '重做', exact: true });
  await redo.click();
  await expect(body).toContainText('门后传来一声咳嗽');
  const banner = page.getByTestId('step-banner');
  await expect(banner).toContainText('↷ 已重做：AI 接写');
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(body).not.toContainText('门后传来一声咳嗽');
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(banner).toContainText('↶ 已撤销：对话修改');
  await expect(body).toContainText('雨还没有停。');
  await banner.getByRole('button', { name: '看改动' }).click();
  await expect(banner).toContainText('一刻也没有停');
  await shot(page, 'm4-04-undo');
  await body.click();
  await page.keyboard.press('Control+y');
  await expect(body).toContainText('雨还没有停，一刻也没有停。');
  await page.keyboard.press('Control+z');
  await expect(body).toContainText('雨还没有停。');
  await expect(body).not.toContainText('一刻也没有停');

  // 打字后 Ctrl+Z 先撤销打的字，不会退回版本
  await body.getByText('门开了。（已按批注修改）').click();
  await page.keyboard.press('End');
  await page.keyboard.type('她进去了');
  await expect(body).toContainText('她进去了');
  await page.keyboard.press('Control+z');
  await expect(body).not.toContainText('她进去了');
  await expect(body).toContainText('门开了。（已按批注修改）');
  await expect(body).toContainText('雨还没有停。');
});
