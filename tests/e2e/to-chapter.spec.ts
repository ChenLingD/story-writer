import { expect, test } from '@playwright/test';
import { setupMock } from './helpers.ts';

test('对话里写好的一集 → 📄 放进正文 → 自动去掉说明 → 定稿', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  const pr = (await (
    await page.request.post('/api/projects', { data: { title: '放进正文' } })
  ).json()) as { id: string };
  for (const title of ['归来', '阁楼'])
    await page.request.post(`/api/projects/${pr.id}/chapters`, { data: { title } });
  await page.evaluate((id) => localStorage.setItem('sw.projectId', id), pr.id);
  await page.reload();

  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('那先把第1集定稿吧');
  await input.press('Enter');
  await expect(page.getByText('我按这一版把第1集定死了')).toBeVisible();

  await page.getByRole('button', { name: '📄 放进正文' }).click();
  const dlg = page.getByRole('dialog', { name: '放进章节正文' });
  await expect(dlg.getByLabel('放进哪一章')).toHaveValue(/.+/);
  await expect(dlg.getByLabel('放进哪一章').locator('option:checked')).toHaveText(/第1章 归来/);
  const box = dlg.getByLabel('要放进正文的内容');
  await expect(box).toHaveValue(/^第一场｜旧宅门口 · 夜/);
  await expect(box).toHaveValue(/【本集结束】画面停在阁楼的那声闷响。$/);
  await expect(box).not.toHaveValue(/这一场的关键|两个留白|定死了/);
  await dlg.getByRole('button', { name: '放进正文' }).click();

  await expect(page.getByText(/已放进「归来」正文/)).toBeVisible();
  const editor = page.getByLabel('章节正文');
  await expect(editor).toContainText('有人最近来过');
  await expect(editor).not.toContainText('这一场的关键');
  await page.screenshot({ path: 'tests/e2e/.results/screens/to-chapter.png' });
  await page.getByRole('button', { name: '✔ 标记定稿' }).click();
  await expect(page.getByText(/^已定稿。/)).toBeVisible({ timeout: 10_000 });
});
