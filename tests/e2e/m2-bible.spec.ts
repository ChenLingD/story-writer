import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png` });

/** 最小 PNG 角色卡：tEXt 块 chara = base64(JSON)（CRC 不校验） */
function cardPng(card: object): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
  };
  const b64 = Buffer.from(JSON.stringify(card), 'utf8').toString('base64');
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.alloc(13)),
    chunk('tEXt', Buffer.concat([Buffer.from('chara\0', 'latin1'), Buffer.from(b64, 'latin1')])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('M2：导入世界书/角色卡 → 编辑 → 导出 → 风格卡 → 人物提议 → 定稿摘要 → 上下文', async ({
  page,
}) => {
  await page.goto('/');

  // 配置 mock 模型、新建项目
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '离线测试（Mock）' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('雨夜旧宅 M2');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《雨夜旧宅 M2》')).toBeVisible();

  // 1. 导入 ST 世界书
  await page.getByRole('tab', { name: '设定集' }).click();
  await page.getByRole('button', { name: '⇪ 导入世界书/角色卡' }).click();
  await page.getByLabel('选择文件').setInputFiles({
    name: 'st-worldbook.json',
    mimeType: 'application/json',
    buffer: readFileSync('tests/fixtures/st-worldbook.json'),
  });
  await expect(page.getByText('世界书《st-worldbook》3 条')).toBeVisible();
  await shot(page, 'm2-01-import-preview');
  await page.getByRole('button', { name: '导入 3 个条目' }).click();
  await expect(page.getByText('✓ 已导入 3 个条目')).toBeVisible();

  // 2. 导入 PNG 角色卡（含内嵌世界书）
  await page.getByLabel('选择文件').setInputFiles({
    name: 'card.png',
    mimeType: 'image/png',
    buffer: cardPng({
      spec: 'chara_card_v2',
      data: {
        name: '艾琳',
        description: '{{char}}是一名半精灵游侠。',
        personality: '冷静',
        character_book: {
          entries: [{ keys: ['银月城'], content: '北方的城市。', comment: '银月城' }],
        },
      },
    }),
  });
  await expect(page.getByText('角色卡《艾琳》2 条')).toBeVisible();
  await page.getByRole('button', { name: '导入 2 个条目' }).click();
  await expect(page.getByText('✓ 已导入 2 个条目')).toBeVisible();
  await page.keyboard.press('Escape');

  const list = page.getByRole('list', { name: '设定条目' });
  await expect(list.getByRole('button')).toHaveCount(5);

  // 3. 编辑条目、搜索
  await list.getByRole('button', { name: /旧宅/ }).click();
  const content = page.getByRole('textbox', { name: '内容', exact: true });
  await expect(content).toHaveValue('林家祖宅，三层木楼，阁楼常年上锁。');
  await content.fill('林家祖宅，三层木楼，阁楼常年上锁，钥匙藏在门框上。');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await page.getByPlaceholder(/搜索/).fill('半精灵');
  await expect(list.getByRole('button')).toHaveCount(1);
  await page.getByPlaceholder(/搜索/).fill('');
  await shot(page, 'm2-02-bible');

  // 4. 导出为 ST 世界书
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: '⇩ 导出' }).click();
  const file = await (await download).path();
  const exported = JSON.parse(readFileSync(file, 'utf8')) as {
    entries: Record<string, { comment: string; content: string; position: number }>;
  };
  const house = Object.values(exported.entries).find((e) => e.comment === '旧宅')!;
  expect(house.content).toContain('钥匙藏在门框上');
  expect(Object.values(exported.entries).find((e) => e.comment === '守夜人规则')!.position).toBe(1);

  // 5. 风格卡
  await page.getByRole('tab', { name: '风格卡' }).click();
  await page.getByRole('textbox', { name: /^文风/ }).fill('冷峻克制，短句为主');
  await page.getByRole('textbox', { name: /^禁用词句/ }).fill('不禁、仿佛');
  await page.getByRole('button', { name: '保存风格卡' }).click();
  await expect(page.getByText('✓ 已保存')).toBeVisible();

  // 6. 构思中的人物提议 → 接受 → 出现在设定集
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  await input.fill('加一个人物：林夏的哥哥');
  await input.press('Enter');
  await expect(page.getByText('＋ 新设定：👤 林舟')).toBeVisible();
  await shot(page, 'm2-03-proposal');
  await page.getByRole('button', { name: '接受', exact: true }).click();
  await expect(page.getByText('✓ 已加入设定集')).toBeVisible();
  await page.getByRole('button', { name: '查看', exact: true }).click();
  await expect(page.getByLabel('名称', { exact: true })).toHaveValue('林舟');

  // 7. 大纲 → 章节；第 1 章用"快速"节奏写
  await page.getByRole('tab', { name: '大纲' }).first().click();
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.getByRole('button', { name: '应用并创建章节' }).click();
  await page.locator('aside').getByText('归来').click();
  await page.getByRole('tab', { name: '正文' }).click();
  await page.getByRole('tab', { name: '写作' }).click();
  await page.getByLabel('节奏').selectOption('quick');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByLabel('章节正文')).toContainText('雨还没有停', { timeout: 15_000 });

  // 8. 聊天里说"这章就这样" → 定稿建议 → 定稿并生成摘要
  await page.getByRole('tab', { name: '构思' }).click();
  await input.fill('这章就这样吧，可以写下一章了');
  await input.press('Enter');
  await expect(page.getByText('第1章《归来》还没有定稿')).toBeVisible();
  await page.getByRole('button', { name: '定稿并生成摘要' }).click();
  await expect(page.getByText('✓ 已定稿，摘要已更新')).toBeVisible();
  await expect(page.getByText('▸ 本章摘要')).toBeVisible();
  await page.getByText('▸ 本章摘要').click();
  await expect(page.getByText(/模拟摘要/)).toBeVisible();
  await shot(page, 'm2-04-summary');

  // 9. 写第 2 章：上下文包含前情摘要、常驻设定、命中的设定、风格要求
  await page.locator('aside').getByText('阁楼').click();
  await page.getByRole('tab', { name: '写作' }).click();
  await page.getByLabel('节奏').selectOption('quick');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByLabel('章节正文')).toContainText('雨还没有停', { timeout: 15_000 });
  await page.getByRole('button', { name: '📋 本次发送内容' }).last().click();
  const drawer = page.getByRole('complementary');
  await expect(drawer.getByText('前情摘要')).toBeVisible();
  await expect(drawer.getByText('设定 · 守夜人规则（设定）· 常驻')).toBeVisible();
  await expect(drawer.getByText(/设定 · 旧宅（设定）· 命中「旧宅」/)).toBeVisible();
  await expect(drawer.getByText('风格要求')).toBeVisible();
  await shot(page, 'm2-05-context');
});
