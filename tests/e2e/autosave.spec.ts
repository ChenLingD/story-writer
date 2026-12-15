import { expect, test, type Page } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (name: string) => ({ path: `tests/e2e/.results/screens/${name}.png` });

async function newProject(page: Page, title: string) {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill(title);
  await page.getByRole('button', { name: '创建' }).click();
}
const chat = (page: Page) => page.getByPlaceholder(/和 AI 聊聊你的故事/);
const editor = (page: Page) => page.locator('.ProseMirror');

/** 直接关掉网页（不给它收尾的机会，和浏览器崩溃一样），再重新打开 */
async function reopen(page: Page) {
  const ctx = page.context();
  await page.close();
  const next = await ctx.newPage();
  await next.goto('/');
  return next;
}

test('直接关网页：没发出去的话、没存的正文、停在哪一页都还在', async ({ page }) => {
  await newProject(page, '自动保存');
  await page.getByRole('button', { name: '+ 新章节' }).click();
  await expect(editor(page)).toBeVisible();
  // 正文存不到服务端：只能靠浏览器里的备份
  await page.route('**/content', (r) =>
    r.request().method() === 'PUT' ? r.abort() : r.continue(),
  );
  await editor(page).click();
  await page.keyboard.type('她推开门，雨声一下子涌了进来。');
  await chat(page).fill('我还没想好要不要发这句');

  let p = await reopen(page);
  await expect(chat(p)).toHaveValue('我还没想好要不要发这句');
  await expect(editor(p)).toContainText('她推开门，雨声一下子涌了进来。');
  // 恢复后自动补存到服务端：清掉浏览器里的备份也还在
  await expect
    .poll(() => p.evaluate(() => Object.keys(localStorage).some((k) => k.includes('.text.'))))
    .toBe(false);
  await p.reload();
  await expect(editor(p)).toContainText('她推开门，雨声一下子涌了进来。');

  await p.getByRole('tab', { name: /^风格卡/ }).click();
  await expect(p.getByRole('button', { name: '保存风格卡' })).toBeVisible();
  p = await reopen(p);
  await expect(p.getByRole('button', { name: '保存风格卡' })).toBeVisible();
});

test('正文刚打完字马上刷新，不用等自动保存', async ({ page }) => {
  await newProject(page, '马上刷新');
  await page.getByRole('button', { name: '+ 新章节' }).click();
  await editor(page).click();
  await page.keyboard.type('灯灭了。');
  await page.reload();
  await expect(editor(page)).toContainText('灯灭了。');
});

test('回复生成到一半关网页：重新打开接着显示，写完正常收尾；接上后也能停止', async ({ page }) => {
  await newProject(page, '接着生成');
  await chat(page).fill('模拟思考一下');
  await chat(page).press('Enter');
  await expect(page.getByLabel('回复进度')).toContainText('AI 正在思考');
  let p = await reopen(page);
  await expect(p.getByLabel('回复进度')).toBeVisible();
  await p.screenshot(shot('autosave-01-resumed'));
  await expect(p.getByText(/我理解你的想法：「模拟思考一下」/)).toHaveCount(1);
  await expect(p.getByLabel('回复进度')).toBeHidden();
  await expect(chat(p)).toHaveValue('');

  await chat(p).fill('模拟思考第二次');
  await chat(p).press('Enter');
  await expect(p.getByLabel('回复进度')).toContainText('AI 正在思考');
  p = await reopen(p);
  await p.getByRole('button', { name: '■ 停止' }).click();
  await expect(p.getByText('你在 AI 回复之前点了停止。')).toBeVisible();
  await expect(p.getByLabel('回复进度')).toBeHidden();
});

test('服务没开时发送：文字回到输入框', async ({ page }) => {
  await newProject(page, '发不出去');
  await page.route('**/turns', (r) => r.abort());
  await chat(page).fill('这句话不能丢');
  await chat(page).press('Enter');
  await expect(page.getByText(/服务的连接断了/)).toBeVisible();
  await expect(chat(page)).toHaveValue('这句话不能丢');
});
