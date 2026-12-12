import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

const DRAFT = `雨夜旧宅
作者：某人

第一章 归来
\u3000\u3000雨还没有停。
\u3000\u3000林夏站在旧宅门口。

第二章 门
\u3000\u3000门开了。

第三章：灯
\u3000\u3000屋里有一盏灯。`;

test('M5：从草稿新建 → 预览切章 → AI 整理人物 → 导出 TXT → 备份 → 从备份恢复', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await setupMock(page);
  const book = `草稿测试${Date.now()}`;

  // 1. 从草稿新建：预览切章、换规则、序
  await page.getByRole('button', { name: '📄 从草稿新建' }).click();
  const dialog = page.getByRole('dialog', { name: '从草稿新建项目' });
  await dialog.getByLabel('选择草稿文件').setInputFiles({
    name: `${book}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from(DRAFT, 'utf8'),
  });
  await expect(dialog.getByLabel('书名')).toHaveValue(book);
  const summary = dialog.getByTestId('draft-summary');
  await expect(summary).toContainText('将导入 3 章');
  await expect(dialog.getByText('灯', { exact: true })).toBeVisible();
  await dialog.getByLabel('切分规则').selectOption('none');
  await expect(summary).toContainText('将导入 1 章');
  await dialog.getByLabel('切分规则').selectOption('auto');
  await dialog.getByText(/作为"序"单独导入/).click();
  await expect(summary).toContainText('将导入 4 章');
  await dialog.getByText(/作为"序"单独导入/).click();
  await shot(page, 'm5-01-draft');
  await dialog.getByRole('button', { name: '导入 3 章' }).click();

  // 2. 进入项目：章节在目录里，AI 在对话里说明理解并给出人物 / 地点卡片
  await expect(page.getByText(`《${book}》`)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('aside').getByText('归来')).toBeVisible();
  await expect(page.getByLabel('章节正文')).toContainText('雨还没有停。');
  await expect(page.getByText(/我的理解：这是一个雨夜归来的故事/)).toBeVisible();
  await expect(page.getByText('林夏').first()).toBeVisible();
  await shot(page, 'm5-02-imported');

  // 3. 导出全书 TXT
  await page.getByRole('button', { name: '📦 导入 / 导出' }).click();
  const [txt] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: '⬇ 导出全书 · TXT' }).click(),
  ]);
  expect(txt.suggestedFilename()).toBe(`${book}.txt`);
  const text = fs.readFileSync((await txt.path())!, 'utf8');
  expect(text).toContain('第1章 归来\n\n\u3000\u3000雨还没有停。\n\u3000\u3000林夏站在旧宅门口。');
  expect(text).toContain('第2章 门');

  // 4. 备份 → 回到项目列表 → 从备份恢复（同名时加后缀）
  await page.getByRole('button', { name: '📦 导入 / 导出' }).click();
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: '🗄 备份整个项目（zip）' }).click(),
  ]);
  expect(zip.suggestedFilename()).toMatch(new RegExp(`^${book}-备份-\\d{4}-\\d{2}-\\d{2}\\.zip$`));
  await page.getByRole('button', { name: '返回项目列表' }).click();
  await page.getByLabel('选择备份文件').setInputFiles((await zip.path())!);
  await expect(page.getByText(new RegExp(`《${book}（恢复 `)).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('aside').getByText('灯')).toBeVisible();
  await page.locator('aside').getByText('归来').click();
  await expect(page.getByLabel('章节正文')).toContainText('林夏站在旧宅门口。');
});
