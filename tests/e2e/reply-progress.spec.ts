import { expect, test } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (name: string) => ({ path: `tests/e2e/.results/screens/${name}.png` });

test('等 AI 回复：时间和 token 一直在跳；失败了说明原因，刷新后还在，可以重新生成', async ({
  page,
}) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('等待测试');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const progress = page.getByLabel('回复进度');

  await input.fill('模拟思考一下');
  await input.press('Enter');
  await expect(progress).toContainText('AI 正在思考');
  const tokens = async () =>
    Number(/约 ([\d,]+) token/.exec((await progress.textContent()) ?? '')?.[1]?.replace(',', ''));
  const first = await tokens();
  expect(first).toBeGreaterThan(0);
  await expect(progress).toContainText('0:01');
  expect(await tokens()).toBeGreaterThan(first);
  await page.screenshot(shot('reply-01-thinking'));
  await expect(page.getByText(/我理解你的想法：「模拟思考一下」/)).toBeVisible();
  await expect(progress).toBeHidden();

  await input.fill('模拟断线');
  await input.press('Enter');
  const alert = page.getByText(/⚠ 没有收到回复：.*连接中途断了/);
  await expect(alert).toBeVisible();
  await page.screenshot(shot('reply-02-failed'));
  await page.reload();
  await expect(alert).toBeVisible();
  await expect(page.getByRole('button', { name: '↻ 重新生成' }).last()).toBeEnabled();
});

test('长回复写完后留在屏幕上，不会被下面的卡片顶走；刷新后也一样', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('滚动测试');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const start = page.getByText('（长回复开头）先说结论。');
  const end = page.getByText('（长回复结尾）');
  const more = page.getByRole('button', { name: '↓ 下面还有内容' });

  // 记下回复在每一帧是否都在页面里：换成完整消息时不能空一下
  await page.evaluate(() => {
    const w = window as unknown as { gaps: number; seen: boolean };
    w.gaps = 0;
    const pos = window as unknown as { y: number[] };
    pos.y = [];
    w.seen = false;
    const tick = () => {
      const has = document
        .querySelector('[data-testid=chat-list]')
        ?.textContent?.includes('长回复开头');
      if (has) w.seen = true;
      else if (w.seen) w.gaps++;
      requestAnimationFrame(tick);
    };
    tick();
  });
  // 从回复写完（出现卡片）前后起，逐帧记下回复开头的位置：一动都不能动
  await page.evaluate(() => {
    const pos = window as unknown as { y: number[] };
    const tick = () => {
      const p = [...document.querySelectorAll('[data-testid=chat-list] p')];
      const end = p.some((e) => e.textContent?.includes('（长回复结尾）'));
      const first = p.find((e) => e.textContent?.includes('（长回复开头）'));
      if (end && first) pos.y.push(first.getBoundingClientRect().top);
      requestAnimationFrame(tick);
    };
    tick();
  });
  const mine = page.getByTestId('chat-list').getByText('模拟长回复', { exact: true });
  await input.fill('模拟长回复');
  await input.press('Enter');
  await expect(page.getByText('阁楼').first()).toBeAttached();
  await expect(page.getByLabel('回复进度')).toBeHidden();
  await expect(end).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { gaps: number }).gaps)).toBe(0);
  await expect(start).toBeInViewport();
  await expect(mine).toBeInViewport();
  // 卡片很多、底部提示出现之后再等一会儿，确认没有后续的跳动
  await page.waitForTimeout(500);
  const ys = await page.evaluate(() => (window as unknown as { y: number[] }).y.slice(-40));
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2);
  await page.screenshot(shot('reply-03-long'));

  await more.click();
  await expect(more).toBeHidden();
  await expect(page.getByText('旧宅的门厅，常年上锁。')).toBeInViewport();

  await page.reload();
  await expect(start).toBeInViewport();
  await expect(mine).toBeInViewport();
  await expect(more).toBeVisible();
});

test('切到别的窗口等回复、或翻上去看旧内容：回来都能看到自己的话和回复', async ({ page }) => {
  // 网页在后台时，浏览器不会通知 ResizeObserver，回到前台才补一次
  await page.addInitScript(() => {
    const w = window as unknown as { bg: (on: boolean) => void };
    let hidden = false;
    const waiting = new Set<() => void>();
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    const Real = window.ResizeObserver;
    window.ResizeObserver = class extends Real {
      constructor(cb: ResizeObserverCallback) {
        super((entries, ro) => {
          if (hidden) waiting.add(() => cb(entries, ro));
          else cb(entries, ro);
        });
      }
    };
    w.bg = (on) => {
      hidden = on;
      if (!on) waiting.forEach((f) => f());
      waiting.clear();
    };
  });
  const background = (on: boolean) =>
    page.evaluate((v) => (window as unknown as { bg: (on: boolean) => void }).bg(v), on);
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('后台测试');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const list = page.getByTestId('chat-list');
  const progress = page.getByLabel('回复进度');
  const said = (t: string) => list.getByText(t, { exact: true });

  await input.fill('模拟长回复');
  await input.press('Enter');
  await expect(page.getByText('阁楼').first()).toBeAttached();
  await expect(progress).toBeHidden();

  await input.fill('模拟思考一下');
  await input.press('Enter');
  await expect(progress).toBeVisible();
  await background(true);
  await expect(page.getByText(/我理解你的想法：「模拟思考一下」/)).toBeAttached();
  await expect(progress).toBeHidden();
  await background(false);
  await expect(said('模拟思考一下')).toBeInViewport();
  await expect(page.getByText(/我理解你的想法：「模拟思考一下」/)).toBeInViewport();

  // 等的时候自己翻上去：不拉回来，但写完有醒目的提醒
  await input.fill('再模拟思考');
  await input.press('Enter');
  await expect(progress).toBeVisible();
  await list.hover();
  await page.mouse.wheel(0, -2000);
  const seen = page.getByRole('button', { name: '↓ AI 已经回复了，点这里看' });
  await expect(seen).toBeVisible();
  await expect(said('再模拟思考')).not.toBeInViewport();
  await page.screenshot(shot('reply-04-unseen'));
  await seen.click();
  await expect(said('再模拟思考')).toBeInViewport();
  await expect(page.getByText(/我理解你的想法：「再模拟思考」/)).toBeInViewport();
  await expect(seen).toBeHidden();
});
