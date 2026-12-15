import type { Locator, Page } from '@playwright/test';

export const DIR = 'docs/images/guide';

export type Mark = {
  /** 要标出的元素 */
  at: Locator;
  /** 圆圈里的编号 */
  n: number | string;
  /** 是否画框（默认画） */
  box?: boolean;
};

/** 在截图上画编号圆圈和红框，截图后自动移除 */
async function addMarks(page: Page, marks: Mark[]) {
  const boxes = [];
  for (const m of marks) {
    const b = await m.at
      .first()
      .boundingBox({ timeout: 3000 })
      .catch(() => null);
    if (!b) console.warn(`[guide] 标注 ${m.n} 没找到：${m.at.toString()}`);
    if (b) boxes.push({ ...b, n: String(m.n), box: m.box !== false });
  }
  await page.evaluate((items) => {
    for (const it of items) {
      if (it.box) {
        const r = document.createElement('div');
        r.className = 'guide-mark';
        Object.assign(r.style, {
          position: 'fixed',
          left: `${it.x - 3}px`,
          top: `${it.y - 3}px`,
          width: `${it.width + 6}px`,
          height: `${it.height + 6}px`,
          border: '2.5px solid #e11d48',
          borderRadius: '6px',
          zIndex: '99998',
          pointerEvents: 'none',
        });
        document.body.appendChild(r);
      }
      const c = document.createElement('div');
      c.className = 'guide-mark';
      c.textContent = it.n;
      Object.assign(c.style, {
        position: 'fixed',
        left: `${Math.max(2, it.x - 14)}px`,
        top: `${Math.max(2, it.y - 14)}px`,
        width: '24px',
        height: '24px',
        lineHeight: '24px',
        borderRadius: '12px',
        background: '#e11d48',
        color: 'white',
        font: 'bold 14px system-ui, sans-serif',
        textAlign: 'center',
        zIndex: '99999',
        pointerEvents: 'none',
        boxShadow: '0 1px 3px rgba(0,0,0,.4)',
      });
      document.body.appendChild(c);
    }
  }, boxes);
}

async function clearMarks(page: Page) {
  await page.evaluate(() => document.querySelectorAll('.guide-mark').forEach((e) => e.remove()));
}

/** 整页截图（可带标注） */
export async function shot(page: Page, name: string, marks: Mark[] = []) {
  // 要标注的东西先滚进屏幕（聊天区写完后不会自己滚到卡片）
  for (const m of marks)
    await m.at
      .first()
      .scrollIntoViewIfNeeded({ timeout: 1000 })
      .catch(() => {});
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  await addMarks(page, marks);
  await page.screenshot({ path: `${DIR}/${name}.png` });
  await clearMarks(page);
}

/** 只截某个区域（元素外扩 pad 像素，可带标注） */
export async function shotOf(page: Page, name: string, at: Locator, marks: Mark[] = [], pad = 8) {
  await page.waitForTimeout(250);
  const b = (await at.first().boundingBox())!;
  const vp = page.viewportSize()!;
  await addMarks(page, marks);
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  await page.screenshot({
    path: `${DIR}/${name}.png`,
    clip: {
      x,
      y,
      width: Math.min(vp.width - x, b.width + pad * 2),
      height: Math.min(vp.height - y, b.height + pad * 2),
    },
  });
  await clearMarks(page);
}
