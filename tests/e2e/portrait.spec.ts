import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseStFile } from '../../packages/shared/src/sillytavern.ts';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `tests/e2e/.results/screens/${name}.png`, fullPage: false });

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('M2.5：人物画像 → 照片 → AI 描述 → 改后接受 → 润色 → 历史 → 模板建议 → 导出角色卡', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '离线测试（Mock）' }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('画像测试');
  await page.getByRole('button', { name: '创建' }).click();

  // 新建人物：显示默认分段
  await page.getByRole('tab', { name: '设定集' }).click();
  await page.getByRole('button', { name: '+ 新建' }).click();
  const portrait = page.getByRole('region', { name: '人物画像' });
  await expect(portrait.getByRole('group', { name: '分段 外貌' })).toBeVisible();
  await expect(portrait.getByRole('group')).toHaveCount(6);

  // 没有视觉模型：AI 描述不可用
  const describeBtn = portrait.getByRole('button', { name: '✨ AI 按照片描述' });
  await expect(describeBtn).toBeDisabled();

  // 手写外貌（离开输入框自动保存）
  const appearance = portrait.getByLabel('外貌 内容');
  await appearance.fill('我写的：琥珀色眼睛');
  await portrait.getByLabel('说话方式 内容').click();
  await expect(
    portrait.getByRole('group', { name: '分段 外貌' }).getByText('历史 1'),
  ).toBeVisible();

  // 上传照片（第一张默认是头像 → 外貌）
  await portrait.getByLabel('选择参考照片').setInputFiles({
    name: 'face.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await expect(portrait.getByRole('button', { name: '照片：头像' })).toBeVisible();
  await portrait.getByRole('button', { name: '照片：头像' }).click();
  await expect(page.getByLabel('照片设置')).toBeVisible();

  // 在设置里测试图片输入后，AI 描述可用
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '编辑' }).first().click();
  await page.getByLabel('同时检测图片输入').check();
  await page.getByRole('button', { name: '测试连接' }).click();
  await expect(page.getByText(/支持图片输入/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(describeBtn).toBeEnabled();
  await describeBtn.click();

  // 外貌已有手写内容 → 显示为建议（diff），原文不被覆盖
  const appGroup = portrait.getByRole('group', { name: '分段 外貌' });
  await expect(appGroup.getByText(/AI 描述 的建议/)).toBeVisible();
  await expect(appearance).toHaveValue('我写的：琥珀色眼睛');
  await shot(page, 'portrait-01-describe-diff');

  // 改一改再接受
  await appGroup.getByRole('button', { name: '改一改再接受' }).click();
  await appGroup.getByLabel('外貌 建议（可修改）').fill('琥珀色眼睛，黑发及肩。');
  await appGroup.getByRole('button', { name: '用改过的版本' }).click();
  await expect(appearance).toHaveValue('琥珀色眼睛，黑发及肩。');

  // 润色：结果待确认，接受
  await portrait.getByLabel('润色方式').selectOption('vivid');
  await appGroup.getByRole('button', { name: '✨ 更生动' }).click();
  await expect(appGroup.getByText(/AI 润色 的建议/)).toBeVisible();
  await appGroup.getByRole('button', { name: '接受', exact: true }).click();
  await expect(appearance).toHaveValue(/琥珀色眼睛，黑发及肩，说话时总是先停顿半拍。/);

  // 历史：回到手写版本
  await appGroup.getByText(/^历史 \d+$/).click();
  await expect(appGroup.getByText('当前')).toBeVisible();
  await appGroup.getByRole('button', { name: '回到这一版' }).last().click();
  await expect(appearance).toHaveValue('我写的：琥珀色眼睛');

  // 不注入
  await portrait.getByLabel('说话方式 写作时注入').selectOption('never');
  await expect(portrait.getByLabel('说话方式 写作时注入')).toHaveValue('never');

  // 分段模板：AI 建议"种族"，加入并保存
  await page.getByRole('button', { name: '☰ 分段模板' }).click();
  await page.getByRole('button', { name: '✨ AI 建议本世界的分段' }).click();
  const sug = page.getByRole('list', { name: 'AI 建议的分段' });
  await expect(sug.getByText('种族', { exact: true })).toBeVisible();
  await sug.getByRole('button', { name: '加入' }).click();
  await shot(page, 'portrait-02-template');
  await page.getByRole('button', { name: '保存模板' }).click();
  await page.keyboard.press('Escape');
  await expect(portrait.getByRole('group', { name: '分段 种族' })).toBeVisible();

  // 导出角色卡 PNG，能被重新解析
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    portrait.getByRole('button', { name: '⇩ 导出角色卡 PNG' }).click(),
  ]);
  const bytes = readFileSync(await download.path());
  const card = parseStFile('x.png', new Uint8Array(bytes));
  expect(card.kind).toBe('card');
  expect((card.entries[0]!.source_meta as { description: string }).description).toContain(
    '【外貌】我写的：琥珀色眼睛',
  );
  await shot(page, 'portrait-03-final');
});
