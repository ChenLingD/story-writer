import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

const DRAFT = `第一章 归来
林夏的哥哥还活着，在外地打工。

第二章 来客
哥哥推门进来，说了一句话。

雨停了。

第三章 灯
她有一双蓝眼睛。`;

test('M5b：改前面的章节 → ◷ 提示 → 检查影响 → 改后文 / 圆回来 → 一致性检查', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await setupMock(page);
  const book = `影响测试${Date.now()}`;

  await page.getByRole('button', { name: '📄 从草稿新建' }).click();
  const dialog = page.getByRole('dialog', { name: '从草稿新建项目' });
  await dialog.getByLabel('选择草稿文件').setInputFiles({
    name: `${book}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from(DRAFT, 'utf8'),
  });
  await dialog.getByRole('button', { name: '导入 3 章' }).click();
  await expect(page.getByText(`《${book}》`)).toBeVisible({ timeout: 15_000 });
  const aside = page.locator('aside');
  const body = page.getByLabel('章节正文');

  // 1. 改第一章（后面已有正文）→ 目录出现 ◷，正文上方提示
  await aside.getByText('归来').click();
  await body.getByText('林夏的哥哥还活着，在外地打工。').click();
  await page.keyboard.press('End');
  await page.keyboard.type('后来哥哥死了。');
  await expect(aside.getByLabel('有修改未检查')).toBeVisible({ timeout: 10_000 });
  const hints = page.getByTestId('chapter-hints');
  await expect(hints).toContainText('这一章改过');

  // 2a. 检查失败：原因直接写在提示条上，可以再试
  await body.getByText(/后来哥哥死了。/).click();
  await page.keyboard.press('End');
  await page.keyboard.type('模拟额度用完');
  await expect(page.getByText('已保存').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  await hints.getByRole('button', { name: '🔍 检查影响' }).click();
  await expect(hints.getByRole('alert')).toContainText('输出额度用完', { timeout: 15_000 });
  await expect(hints.getByRole('button', { name: '🔍 再试一次' })).toBeVisible();
  await shot(page, 'm5b-00-failed');
  await body.getByText(/后来哥哥死了。/).click();
  await page.keyboard.press('End');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
  await page.waitForTimeout(2500);

  // 2. 再试一次 → 第二章有冲突，结果显示在同一个地方
  await hints.getByRole('button', { name: '🔍 再试一次' }).click();
  await expect(hints.getByText(/后文有 1 处可能对不上/)).toBeVisible({ timeout: 15_000 });
  await shot(page, 'm5b-00-result');
  await expect(aside.getByLabel('有修改未检查')).toHaveCount(0);
  await expect(aside.getByRole('button', { name: '⚠1' })).toBeVisible();
  await page.getByRole('button', { name: '去看冲突' }).click();
  const tab = page.getByTestId('timeline-tab');
  const conflict = tab.getByTestId('conflict');
  await expect(conflict).toContainText('哥哥已经死了，这里却还在出场说话');
  await expect(conflict).toContainText('哥哥推门进来，说了一句话。');
  await shot(page, 'm5b-01-conflict');

  // 级别：目录和时间线用同样的分级；时间线按重要程度排序（混进两条轻的，故意放前面）
  await page.route('**/impact', async (route) => {
    const res = await route.fetch();
    const data = (await res.json()) as { conflicts: { id: string; severity: string }[] };
    const real = data.conflicts[0]!;
    data.conflicts = [
      { ...real, id: 'n', severity: 'note' },
      { ...real, id: 'm', severity: 'maybe' },
      ...data.conflicts,
    ];
    await route.fulfill({ response: res, json: data });
  });
  await page.reload();
  await page.getByRole('tab', { name: '时间线' }).click();
  await expect(tab.getByTestId('conflict')).toHaveText([/硬冲突/, /可能不一致/, /留意/]);
  await expect(tab.getByTestId('conflict-levels')).toContainText('硬冲突 1');
  await shot(page, 'm5b-01a-levels');
  await page.unroute('**/impact');
  await page.reload();
  await page.getByRole('tab', { name: '时间线' }).click();
  await expect(tab.getByTestId('conflict')).toHaveCount(1);

  // 3. 改后文：看对比、应用到第二章
  await conflict.getByRole('button', { name: '改后文' }).click();
  await expect(conflict.getByLabel('改成', { exact: true })).toHaveValue(
    '哥哥的遗像推门进来，说了一句话。',
  );
  // 写明想怎么改，让 AI 重写；失败时说明原因，原来的改法还在
  const note = conflict.getByPlaceholder(/语气再犹豫一点/);
  await note.fill('模拟失败');
  await conflict.getByRole('button', { name: '🔄 让 AI 重新改' }).click();
  await expect(conflict.getByRole('alert')).toContainText('没有给出能用的改法');
  await expect(conflict.getByLabel('改成', { exact: true })).toHaveValue(
    '哥哥的遗像推门进来，说了一句话。',
  );
  await note.fill('改成失踪');
  await conflict.getByRole('button', { name: '🔄 让 AI 重新改' }).click();
  await expect(conflict.getByLabel('改成', { exact: true })).toHaveValue(
    '失踪多年的哥哥推门进来，说了一句话。',
  );
  await expect(conflict.getByRole('alert')).toHaveCount(0);
  await shot(page, 'm5b-01b-later');
  await conflict.getByLabel('改成', { exact: true }).fill('哥哥的遗像推门进来，说了一句话。');
  await conflict.getByRole('button', { name: /应用到第2章/ }).click();
  await expect(tab.getByTestId('conflict')).toHaveCount(0);
  await expect(aside.getByRole('button', { name: '⚠1' })).toHaveCount(0);
  await aside.getByText('来客').click();
  await expect(body).toContainText('哥哥的遗像推门进来');

  // 4. 再改一次第一章 → 先看改前文，再选圆回来 → 第三章正文上方显示待圆事项
  await aside.getByText('归来').click();
  await body.getByText(/后来哥哥死了。/).click();
  await page.keyboard.press('End');
  await page.keyboard.type('死在矿上。');
  await expect(aside.getByLabel('有修改未检查')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('tab', { name: '时间线' }).click();
  await expect(tab.getByText(/第1章《归来》 改过/)).toBeVisible();
  await expect(tab.getByRole('button', { name: '🔍 检查影响' })).toHaveCount(1);
  await tab.getByRole('button', { name: '🔍 检查影响' }).click();
  await expect(tab.getByTestId('conflict')).toBeVisible({ timeout: 15_000 });
  await tab.getByTestId('conflict').getByRole('button', { name: '改前文' }).click();
  await expect(tab.getByLabel('改哪一章').locator('option')).toHaveText(['第1章《归来》']);
  await tab.getByPlaceholder(/提前说破/).fill('改成失踪');
  await tab.getByRole('button', { name: '✨ 让 AI 给出改法' }).click();
  await expect(tab.getByLabel('改成', { exact: true })).toHaveValue(/林夏的失踪多年的哥哥/);
  await expect(tab.getByRole('button', { name: '应用到第1章《归来》' })).toBeVisible();
  await shot(page, 'm5b-01c-earlier');
  await tab.getByTestId('conflict').getByRole('button', { name: '在后续圆回来' }).click();
  await tab.getByLabel('怎么圆回来').fill('第三章交代：来的是双胞胎弟弟');
  await tab.getByRole('button', { name: '采纳，记为待圆事项' }).click();
  await expect(tab.getByText('第三章交代：来的是双胞胎弟弟')).toBeVisible();
  await aside.getByText('灯').click();
  await expect(page.getByTestId('chapter-hints')).toContainText('第三章交代：来的是双胞胎弟弟');

  // 5. 一致性检查：问题标成批注
  await page.getByRole('button', { name: '🔍 一致性' }).click();
  await expect(page.getByText(/一致性检查发现 1 处/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/设定里林夏是琥珀色的眼睛/).first()).toBeVisible();
  await shot(page, 'm5b-02-consistency');
});
