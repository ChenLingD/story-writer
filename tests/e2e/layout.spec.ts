import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

/** 布局随窗口大小调整：宽屏三栏可拖动、中等宽度目录收起、窄屏单栏切换 */
test('窗口大小变化时界面自适应', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '离线测试（Mock）' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('布局测试');
  await page.getByRole('button', { name: '创建' }).click();

  const chatInput = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const tabs = page.getByRole('tab', { name: '正文' });
  const noOverflow = async () => {
    const [sw, cw] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    if (sw > cw) {
      const culprits = await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter(
            (el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1,
          )
          .slice(0, 8)
          .map((el) => `${el.tagName}.${(el as HTMLElement).className}`.slice(0, 160)),
      );
      console.log('OVERFLOW', sw, cw, culprits);
    }
    expect(sw).toBeLessThanOrEqual(cw);
  };

  // 宽屏：目录展开，三栏都在
  await expect(page.getByText('章节目录')).toBeVisible();
  await expect(chatInput).toBeVisible();
  await expect(tabs).toBeVisible();
  await noOverflow();

  // 拖动分隔条，对话栏变宽
  const sep = page.getByRole('separator');
  const before = (await chatInput.boundingBox())!.width;
  const box = (await sep.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 202, box.y + 200, { steps: 5 });
  await page.mouse.up();
  expect((await chatInput.boundingBox())!.width).toBeGreaterThan(before + 150);
  await shot(page, 'layout-01-wide');

  // 中等宽度：不溢出，两栏都还在
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(chatInput).toBeVisible();
  await expect(tabs).toBeVisible();
  await noOverflow();
  await shot(page, 'layout-02-medium');

  // 中等宽度目录默认收起，可以手动展开 / 收起
  await expect(page.getByText('章节目录')).toBeHidden();
  await page.getByRole('button', { name: '📑 目录' }).click();
  await expect(page.getByText('章节目录')).toBeVisible();
  await noOverflow();
  await page.getByRole('button', { name: '📑 目录' }).click();
  await expect(page.getByText('章节目录')).toBeHidden();

  // 窄屏：一次一栏，用"对话 / 作品"切换；目录是抽屉
  await page.setViewportSize({ width: 800, height: 800 });
  await noOverflow();
  await expect(chatInput).toBeVisible();
  await expect(tabs).toBeHidden();
  await page.getByRole('tab', { name: '作品' }).click();
  await expect(tabs).toBeVisible();
  await expect(chatInput).toBeHidden();
  await shot(page, 'layout-03-narrow-work');
  await page.getByRole('tab', { name: '对话' }).click();
  await page.getByRole('button', { name: '📑 目录' }).click();
  await expect(page.getByText('章节目录')).toBeVisible();
  await shot(page, 'layout-04-narrow-drawer');
});
