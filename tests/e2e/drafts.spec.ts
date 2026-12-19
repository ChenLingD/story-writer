import { expect, test } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (name: string) => ({ path: `tests/e2e/.results/screens/${name}.png` });
const LONG = Array.from({ length: 40 }, (_, i) => `第${i + 1}夜，老陈照例上塔点灯，海面很平。`);

test('同一章写几稿：重写不丢旧稿 → 并排对比 → 换用 → 再写一稿', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('多稿测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《多稿测试》')).toBeVisible();
  const pid = await page.evaluate(() => localStorage.getItem('sw.projectId'));
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '第一封信' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: LONG.join('\n\n') },
  });
  await page.reload();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('第40夜');

  // 在聊天里说"重写这一章"：另写一稿，不是改几处
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('重写这一章，换成雨夜开场，结尾留悬念');
  await input.press('Enter');
  const card = page.getByRole('region', { name: '写正文' });
  await expect(card.getByText(/现在这稿会留着/)).toBeVisible();
  await card.getByRole('button', { name: '✍ 另写一稿' }).click();
  await expect(editor).toContainText('雨还没有停', { timeout: 20_000 });

  // 聊天里和正文上方都有入口
  await expect(page.getByRole('button', { name: '📑 多稿（2）' })).toBeVisible();
  await page.getByRole('button', { name: '📑 对比各稿' }).click();
  const dialog = page.getByRole('dialog', { name: '第1章的各稿' });
  const first = dialog.getByRole('region', { name: '第1稿' });
  const second = dialog.getByRole('region', { name: '第2稿' });
  await expect(first).toContainText('老陈照例上塔点灯');
  await expect(second).toContainText('雨还没有停');
  await expect(second).toContainText('当时的要求：重写这一章，换成雨夜开场，结尾留悬念');
  await expect(second.getByText('✓ 正文正在用')).toBeVisible();
  await page.screenshot(shot('drafts-01-side'));

  // 键盘翻页
  const body = first.locator('[data-scroll-main]');
  await body.hover();
  await page.keyboard.press('PageDown');
  expect(await body.evaluate((e) => e.scrollTop)).toBeGreaterThan(100);

  // 起名、标出不同
  await first.getByRole('button', { name: '✎ 起名' }).click();
  await page.getByLabel('这一稿的名字').fill('平静版');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('region', { name: '第1稿 · 平静版' })).toBeVisible();
  await dialog.getByRole('radio', { name: '标出不同' }).click();
  await expect(dialog.locator('ins').first()).toBeVisible();
  await page.screenshot(shot('drafts-02-diff'));
  await dialog.getByRole('radio', { name: '并排看' }).click();

  // 换回第 1 稿：正文换掉，第 2 稿还在
  const calm = dialog.getByRole('region', { name: '第1稿 · 平静版' });
  await calm.getByRole('button', { name: '用这一稿' }).click();
  await expect(calm.getByText('✓ 正文正在用')).toBeVisible();
  await expect(second).toContainText('雨还没有停');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(editor).toContainText('第40夜');

  // 从对比窗口再写一稿
  await page.getByRole('button', { name: '📑 多稿（2）' }).click();
  await dialog.getByLabel('这一稿想怎么写').fill('更紧张一些');
  await dialog.getByRole('button', { name: '✍ 再写一稿' }).click();
  await expect(page.getByRole('button', { name: '📑 多稿（3）' })).toBeVisible({ timeout: 20_000 });
});

test('用键盘上下翻看右边的正文和左边的对话', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('键盘测试');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《键盘测试》')).toBeVisible();
  const pid = await page.evaluate(() => localStorage.getItem('sw.projectId'));
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '第一封信' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: LONG.join('\n\n') },
  });
  await page.reload();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('第40夜');
  const pane = page.locator('[data-scroll-main]').first();
  const top = () => pane.evaluate((e) => Math.round(e.scrollTop));
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);

  // 哪里都没点过
  await page.keyboard.press('ArrowDown');
  expect(await top()).toBeGreaterThan(0);
  await page.keyboard.press('End');
  await expect(editor.getByText('第40夜')).toBeInViewport();
  await page.keyboard.press('Home');
  expect(await top()).toBe(0);

  // 光标停在空的聊天框里（刚发完消息）
  await input.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect(await top()).toBeGreaterThan(60);
  // 聊天框里有字：上下键照常移动光标
  await input.fill('第一行\n第二行');
  const kept = await top();
  await page.keyboard.press('ArrowUp');
  expect(await top()).toBe(kept);
  await page.keyboard.press('PageDown');
  expect(await top()).toBeGreaterThan(kept);

  // 点进正文后光标可见：上下键移动光标，不抢
  await pane.evaluate((e) => (e.scrollTop = 0));
  await editor.getByText('第2夜').click();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toContain(
    '第3夜',
  );
  // 拖滚动条到后面，光标已经看不见：接着往下翻，不跳回光标处
  await pane.evaluate((e) => (e.scrollTop = 900));
  await page.keyboard.press('ArrowDown');
  expect(await top()).toBeGreaterThan(900);
});

test('先聊怎么改，再按聊的重写：聊天不动正文，重写是新的一稿', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('先聊再改');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《先聊再改》')).toBeVisible();
  const pid = await page.evaluate(() => localStorage.getItem('sw.projectId'));
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '第一封信' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: { content: LONG.join('\n\n') },
  });
  await page.reload();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('第40夜');
  const rewrite = page.getByRole('button', { name: '✍ 按聊的重写第1章' });
  await expect(rewrite).toHaveCount(0);

  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('我觉得开头太慢了，想改成从争吵开始');
  await input.press('Enter');
  await expect(page.getByText(/模拟回复/)).toBeVisible();
  await expect(editor).toContainText('第40夜');

  // 说"就这么改"和点按钮一样，都先出确认卡片
  const card = page.getByRole('region', { name: '写正文' });
  await input.fill('好，就这么改');
  await input.press('Enter');
  await expect(card).toContainText('好，就这么改');
  await card.getByRole('button', { name: '取消' }).click();
  await input.fill('');
  await rewrite.click();
  await expect(card.getByRole('button', { name: '✏️ 只改聊到的地方' })).toBeVisible();
  await page.screenshot(shot('drafts-03-discussed'));
  await card.getByRole('button', { name: '✍ 另写一稿' }).click();
  await expect(editor).toContainText('雨还没有停', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: '📑 多稿（2）' })).toBeVisible();
  await expect(rewrite).toHaveCount(0);
});
