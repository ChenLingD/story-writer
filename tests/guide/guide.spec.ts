import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { DIR, shot } from './shots.ts';

const DRAFT = `第一章 归来
林夏的哥哥还活着，在外地打工。

第二章 来客
哥哥推门进来，说了一句话。

雨停了。

第三章 灯
她有一双蓝眼睛。`;

/**
 * 使用说明截图（docs/guide.md）。npm run docs:screens 重新生成 docs/images/guide/*.png。
 * 用离线演示模型（Mock），AI 的回复是固定的示例文字。
 */
test('使用说明截图', async ({ page }) => {
  // 旧图等全部截完再清理：中途失败时不能把说明里的图弄丢
  const startedAt = Date.now();
  mkdirSync(DIR, { recursive: true });
  await page.goto('/');

  // ---------- 配置模型 ----------
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: '离线测试（Mock）' })).toBeVisible();
  await dlg.getByRole('button', { name: 'DeepSeek', exact: true }).click();
  await shot(page, '01-settings-provider', [
    { at: dlg.getByRole('button', { name: 'DeepSeek', exact: true }), n: 1 },
    { at: dlg.getByLabel(/API Key/i), n: 2 },
    { at: dlg.getByRole('button', { name: '测试连接' }), n: 3 },
    { at: dlg.getByRole('button', { name: '保存', exact: true }), n: 4 },
  ]);
  await dlg.getByRole('button', { name: '离线测试（Mock）' }).click();
  await dlg.getByRole('button', { name: '保存', exact: true }).click();
  await page.keyboard.press('Escape');

  // ---------- 新建项目 ----------
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('雨夜旧宅');
  await shot(page, '02-new-project');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《雨夜旧宅》')).toBeVisible();
  await expect(page.getByText('从这里开始')).toBeVisible();
  await shot(page, '03-empty-project');

  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const aside = page.locator('aside');
  const steps = page.getByRole('list', { name: '写作进度' });

  // ---------- 构思与待办 ----------
  await input.fill('主角就是林夏吧');
  await input.press('Enter');
  await expect(page.getByText('✔ 可以定下：Q2 主角')).toBeVisible();
  await shot(page, '04-brainstorm', [
    { at: steps, n: 1 },
    { at: page.getByText('📝 登记了 1 个待定问题：'), n: 2 },
    { at: page.getByRole('button', { name: '就这么定' }), n: 3 },
    { at: page.getByRole('tab', { name: /待办/ }), n: 4 },
  ]);
  await page.getByRole('button', { name: '就这么定' }).click();
  await expect(page.getByText('✓ 已定下，记入待办历史')).toBeVisible();
  await page.getByRole('tab', { name: /待办/ }).click();
  const q1 = page.getByRole('listitem', { name: 'Q1 核心设定' });
  await q1.getByRole('button', { name: '定下来' }).click();
  await page.getByRole('textbox', { name: 'Q1 的结论' }).fill('雨夜旧宅里藏着家族秘密。');
  await page.getByRole('button', { name: '保存结论' }).click();
  await expect(q1.getByText('雨夜旧宅里藏着家族秘密。')).toBeVisible();
  await shot(page, '05-agenda', [
    { at: q1, n: 1 },
    {
      at: page
        .getByRole('listitem', { name: 'Q3 核心冲突' })
        .getByRole('button', { name: '定下来' }),
      n: 2,
    },
    {
      at: page.getByRole('listitem', { name: 'Q3 核心冲突' }).getByRole('button', { name: '跳过' }),
      n: 3,
    },
  ]);

  // ---------- 篇幅 ----------
  await input.fill('我想写个中篇，你觉得多长合适？');
  await input.press('Enter');
  await page.getByRole('button', { name: '采用', exact: true }).click();
  await expect(page.getByText(/✓ 已采用/)).toBeVisible();
  await page.getByRole('tab', { name: '大纲' }).click();
  await shot(page, '40-length');
  // 示例正文很短，之后的截图不限字数
  await page.getByRole('button', { name: '不限字数' }).click();

  // ---------- 大纲 ----------
  await page.getByRole('button', { name: '▶ 整理成大纲' }).click();
  const apply = page.getByRole('button', { name: '应用并创建章节' });
  await expect(apply).toBeVisible({ timeout: 15_000 });
  await shot(page, '06-outline-card', [{ at: apply, n: 1 }]);
  await apply.click();
  await expect(page.getByText('✓ 已应用大纲并创建章节')).toBeVisible();
  await page.getByRole('tab', { name: '大纲' }).click();
  await shot(page, '07-outline-tab', [{ at: aside, n: 1 }]);

  // ---------- 怎么用 / 写正文确认条 ----------
  await page.getByRole('button', { name: '❓ 怎么用' }).click();
  await shot(page, '41-help');
  await page.keyboard.press('Escape');
  await aside.getByText('归来').click();
  await input.fill('那第一章可以写了吗');
  await input.press('Enter');
  const writeCard = page.getByRole('region', { name: '写正文' });
  await expect(writeCard).toBeVisible();
  await shot(page, '42-write-card', [{ at: writeCard, n: 1 }]);
  await writeCard.getByRole('button', { name: '取消' }).click();

  // ---------- 节拍与写作 ----------
  await page.getByRole('button', { name: '▶ 规划第1章节拍' }).click();
  await page.getByRole('button', { name: /采用这组节拍/ }).click();
  await expect(page.getByText('未确认')).toBeVisible();
  await shot(page, '08-beats', [
    { at: page.getByLabel('节奏'), n: 1 },
    { at: page.getByRole('button', { name: '确认并开始写作' }), n: 2 },
  ]);
  await page.getByRole('button', { name: '确认并开始写作' }).click();
  const body = page.getByLabel('章节正文');
  await expect(body).toContainText('雨还没有停', { timeout: 15_000 });
  await page.waitForTimeout(500);
  await shot(page, '09-layout', [
    { at: page.getByText('《雨夜旧宅》'), n: 1, box: false },
    { at: aside, n: 2 },
    { at: steps, n: 3 },
    { at: page.getByText(/AI · 写作/).last(), n: 4, box: false },
    { at: input, n: 5 },
    { at: page.getByRole('tablist'), n: 6 },
    { at: body, n: 7, box: false },
  ]);

  // ---------- 本次发送内容 ----------
  await page.getByRole('button', { name: '📋 本次发送内容' }).last().click();
  await expect(page.getByText('合计约')).toBeVisible();
  await shot(page, '10-context');
  await page.keyboard.press('Escape');

  // ---------- 定稿 ----------
  await input.fill('这章就这样吧，可以写下一章了');
  await input.press('Enter');
  await expect(page.getByText('第1章《归来》还没有定稿')).toBeVisible();
  await page.getByRole('button', { name: '定稿并生成摘要' }).click();
  await expect(page.getByText('✓ 已定稿，摘要已更新')).toBeVisible({ timeout: 15_000 });
  await page.getByText('▸ 本章摘要').click();
  await shot(page, '11-finalize', [
    { at: page.getByText('✓ 已定稿，摘要已更新'), n: 1 },
    {
      at: page
        .getByText('▾ 本章摘要')
        .or(page.getByText(/模拟摘要/))
        .first(),
      n: 2,
    },
  ]);

  // ---------- 设定集 ----------
  await page.getByRole('tab', { name: '设定集' }).click();
  await page.getByRole('button', { name: '⇪ 导入世界书/角色卡' }).click();
  await page.getByLabel('选择文件').setInputFiles({
    name: '旧宅世界书.json',
    mimeType: 'application/json',
    buffer: readFileSync('tests/fixtures/st-worldbook.json'),
  });
  await expect(page.getByRole('button', { name: /导入 \d+ 个条目/ })).toBeVisible();
  await shot(page, '12-st-import');
  await page.getByRole('button', { name: /导入 \d+ 个条目/ }).click();
  await page.keyboard.press('Escape');
  const list = page.getByRole('list', { name: '设定条目' });
  await list.getByRole('button', { name: /旧宅/ }).click();
  await shot(page, '13-bible', [{ at: list, n: 1 }]);

  // 对话中的设定提议
  await input.fill('加一个人物：林夏的哥哥');
  await input.press('Enter');
  await expect(page.getByText('＋ 新设定：👤 林舟')).toBeVisible();
  await shot(page, '14-proposal', [
    { at: page.getByRole('button', { name: '接受', exact: true }), n: 1 },
    { at: page.getByRole('button', { name: '修改后接受' }), n: 2 },
  ]);
  await page.getByRole('button', { name: '接受', exact: true }).click();

  // 风格卡
  await page.getByRole('tab', { name: '风格卡' }).click();
  await page.getByRole('textbox', { name: /^文风/ }).fill('冷峻克制，短句为主');
  await page.getByRole('textbox', { name: /^禁用词句/ }).fill('不禁、仿佛');
  await page.getByRole('button', { name: '保存风格卡' }).click();
  await shot(page, '15-style');

  // ---------- 修改正文 ----------
  await page.getByRole('tab', { name: '正文' }).click();
  await expect(body).toContainText('雨还没有停');
  await body.getByText(/林夏站在旧宅门口/).click({ clickCount: 3 });
  const toolbar = page.getByRole('toolbar', { name: '选中文字的操作' });
  await expect(toolbar).toBeVisible();
  await shot(page, '16-selection-toolbar', [{ at: toolbar, n: 1 }]);
  await toolbar.getByRole('button', { name: '➖ 精简' }).click();
  const card = page.getByRole('dialog', { name: '➖ 精简' });
  await expect(card.getByText(/🤔/)).toBeVisible({ timeout: 15_000 });
  await shot(page, '17-selection-result', [
    { at: card.getByText(/🤔/), n: 1 },
    { at: card.getByRole('button', { name: '接受' }), n: 2 },
  ]);
  await card.getByRole('button', { name: '接受' }).click();
  await expect(card).toHaveCount(0);

  // 批注 → 按批注修订
  await body.getByText(/门开了。/).click({ clickCount: 3 });
  await toolbar.getByRole('button', { name: '💬 批注' }).click();
  await page.getByLabel('批注内容').fill('太平淡了，加一点不安');
  await page.getByRole('button', { name: '添加', exact: true }).click();
  const panel = page.getByTestId('comments-panel');
  await panel.getByRole('button', { name: /✨ 按批注修订/ }).click();
  await expect(panel.getByRole('button', { name: '接受修改' })).toBeVisible({ timeout: 15_000 });
  await shot(page, '18-comments', [
    { at: body.locator('.sw-comment'), n: 1 },
    { at: panel.getByTestId('comment-item'), n: 2 },
    { at: panel.getByRole('button', { name: '接受修改' }), n: 3 },
  ]);
  await panel.getByRole('button', { name: '接受修改' }).click();
  await expect(panel.getByRole('button', { name: '接受修改' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeVisible();

  // 对话里改正文
  await input.fill('把第一段改得紧凑一点');
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeEnabled();
  await input.press('Enter');
  await expect(page.getByText('✏️ 修改正文')).toBeVisible({ timeout: 15_000 });
  await shot(page, '19-chat-edit', [
    { at: page.getByText('✏️ 修改正文'), n: 1 },
    { at: page.getByRole('button', { name: '应用到正文' }), n: 2 },
  ]);
  await page.getByRole('button', { name: '应用到正文' }).click();
  await expect(page.getByText('✓ 已应用到正文')).toBeVisible();

  // 共写接龙
  await page.getByLabel('节奏').selectOption('cowrite');
  const bar = page.getByTestId('segment-bar');
  await bar.getByRole('button', { name: '🤝 AI 接一段' }).click();
  await expect(bar.getByRole('button', { name: '↶ 撤回 AI 这一段' })).toBeVisible({
    timeout: 15_000,
  });
  await shot(page, '20-cowrite', [
    { at: page.getByLabel('节奏'), n: 1 },
    { at: bar, n: 2 },
  ]);

  // 撤销 / 重做
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  const banner = page.getByTestId('step-banner');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: '看改动' }).click();
  await shot(page, '21-undo', [
    { at: page.getByRole('button', { name: '撤销', exact: true }), n: 1 },
    { at: page.getByRole('button', { name: '重做', exact: true }), n: 2 },
    { at: banner, n: 3 },
  ]);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await page.getByLabel('节奏').selectOption('planned');

  // 版本历史
  await page.getByRole('button', { name: /历史/ }).first().click();
  const versions = page.getByRole('list', { name: '版本列表' });
  await expect(versions).toBeVisible();
  await versions.getByRole('checkbox').nth(2).check();
  await expect(page.getByRole('region', { name: '版本对比' })).toBeVisible();
  await shot(page, '22-history');
  await page.keyboard.press('Escape');
  await page.mouse.click(10, 400);

  // ---------- 故事线 ----------
  await page.getByRole('button', { name: /🌿 主线/ }).click();
  await page.getByRole('button', { name: '＋ 从这里分出新故事线' }).click();
  await page.getByLabel('新故事线名称').fill('林夏没有回来');
  await shot(page, '23-branch-new');
  await page.getByRole('button', { name: '分出并切换' }).click();
  await expect(page.getByRole('button', { name: /🌿 林夏没有回来/ })).toBeVisible();
  await page.getByRole('button', { name: /🌿 林夏没有回来/ }).click();
  await shot(page, '24-branch-menu', [{ at: page.getByRole('menu', { name: '故事线' }), n: 1 }]);
  await page
    .getByRole('menu', { name: '故事线' })
    .getByRole('menuitemradio', { name: /^主线/ })
    .click();

  // ================= 示例二：故事图与人物 =================
  await page.getByRole('button', { name: '返回项目列表' }).click();
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('旧宅来客');
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page.getByText('《旧宅来客》')).toBeVisible();
  const projects = (await (await page.request.get('/api/projects')).json()) as {
    id: string;
    title: string;
  }[];
  const pid = projects.find((p) => p.title === '旧宅来客')!.id;
  for (const [name, content] of [
    ['林夏', '28 岁，回旧宅寻找失踪十年的哥哥。'],
    ['林远', '林夏的哥哥，十年前失踪。'],
  ])
    await page.request.post(`/api/projects/${pid}/bible`, {
      data: { type: 'character', name, keys: [name], content },
    });
  const ch = (await (
    await page.request.post(`/api/projects/${pid}/chapters`, { data: { title: '归来' } })
  ).json()) as { id: string };
  await page.request.put(`/api/projects/${pid}/chapters/${ch.id}/content`, {
    data: {
      content:
        '雨还没有停。林夏站在旧宅门口。\n\n周婶撑伞出来，说林远还是没有消息。\n\n阁楼传来一声响动。',
    },
  });
  await page.reload();
  await aside.getByText('归来').click();
  await page.getByRole('button', { name: '✔ 标记定稿' }).click();
  await expect(page.getByText(/AI 从这一章找出了/)).toBeVisible({ timeout: 15_000 });
  await shot(page, '25-finalize-notice', [{ at: page.getByText(/AI 从这一章找出了/), n: 1 }]);

  // 故事图
  await page.getByRole('button', { name: '🗺 故事图' }).click();
  await expect(page.getByLabel(/^节点 /).first()).toBeVisible();
  await shot(page, '26-storymap-suggest', [
    {
      at: page
        .getByLabel(/^节点 /)
        .first()
        .getByRole('button', { name: '✓ 加入' }),
      n: 1,
    },
    { at: page.getByText(/条 AI 建议/), n: 2 },
  ]);
  await page.getByRole('button', { name: '全部加入' }).click();
  await page
    .getByRole('button', { name: '关闭图例' })
    .or(page.getByLabel('关闭图例'))
    .first()
    .click()
    .catch(() => {});
  const ev = page.getByLabel(/^节点 /).first();
  await ev.click();
  const detail = page.getByRole('complementary', { name: '节点详情' });
  await expect(detail).toBeVisible();
  await shot(page, '27-storymap', [
    { at: page.getByText('叙述顺序', { exact: true }), n: 1 },
    { at: detail, n: 2 },
    { at: detail.getByRole('button', { name: '↗ 跳到原文' }), n: 3 },
  ]);
  await page.getByRole('button', { name: '← 返回写作' }).click();

  // 人物
  await page.getByRole('button', { name: '👥 人物' }).click();
  const inbox = page.getByTestId('character-inbox');
  await expect(inbox.getByLabel('新人物名字')).toHaveValue('周婶');
  await shot(page, '28-characters-inbox', [{ at: inbox, n: 1 }]);
  await inbox.getByRole('button', { name: '加入设定集' }).click();
  await inbox.getByRole('button', { name: '接受' }).click();
  await page.getByRole('button', { name: '✨ AI 建议分类' }).click();
  await inbox.getByRole('button', { name: '全部接受' }).click();
  await expect(page.getByRole('heading', { name: /林家/ })).toBeVisible();
  await page
    .getByTestId('character-card')
    .filter({ has: page.getByText('林夏', { exact: true }) })
    .click();
  await expect(page.getByTestId('character-detail')).toBeVisible();
  await shot(page, '29-characters', [
    { at: page.getByRole('button', { name: '分类', exact: true }), n: 1 },
    { at: page.getByTestId('character-detail'), n: 2 },
  ]);
  await page.getByTestId('character-detail').getByRole('button', { name: '关闭详情' }).click();
  await page.getByRole('button', { name: '关系', exact: true }).click();
  await expect(page.getByTestId('relation-graph').getByText('兄妹')).toBeVisible();
  await shot(page, '30-relations');
  await page.getByRole('button', { name: '← 返回写作' }).click();

  // ================= 示例三：导入草稿、修改影响、导出 =================
  await page.getByRole('button', { name: '返回项目列表' }).click();
  await shot(page, '31-home', [
    { at: page.getByRole('button', { name: '📄 从草稿新建' }), n: 1 },
    { at: page.getByRole('button', { name: '🗄 从备份恢复' }), n: 2 },
  ]);
  await page.getByRole('button', { name: '📄 从草稿新建' }).click();
  const dialog = page.getByRole('dialog', { name: '从草稿新建项目' });
  await dialog.getByLabel('选择草稿文件').setInputFiles({
    name: '雨停之后.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(DRAFT, 'utf8'),
  });
  await expect(dialog.getByTestId('draft-summary')).toContainText('将导入 3 章');
  await shot(page, '32-draft-import', [
    { at: dialog.getByLabel('切分规则'), n: 1 },
    { at: dialog.getByTestId('draft-summary'), n: 2 },
  ]);
  await dialog.getByRole('button', { name: '导入 3 章' }).click();
  await expect(page.getByText('《雨停之后》')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/我的理解/)).toBeVisible({ timeout: 15_000 });
  await shot(page, '33-draft-understanding', [{ at: page.getByText(/我的理解/), n: 1 }]);

  // 修改影响
  await aside.getByText('归来').click();
  await body.getByText('林夏的哥哥还活着，在外地打工。').click();
  await page.keyboard.press('End');
  await page.keyboard.type('后来哥哥死了。');
  await expect(aside.getByLabel('有修改未检查')).toBeVisible({ timeout: 10_000 });
  await shot(page, '34-impact-unchecked', [
    { at: aside.getByLabel('有修改未检查'), n: 1 },
    { at: page.getByTestId('chapter-hints'), n: 2 },
  ]);
  await page.getByTestId('chapter-hints').getByRole('button', { name: '🔍 检查影响' }).click();
  await expect(page.getByRole('button', { name: '去看冲突' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '去看冲突' }).click();
  const conflict = page.getByTestId('conflict');
  await conflict.getByRole('button', { name: '改前文' }).click();
  await conflict.getByRole('button', { name: '✨ 让 AI 给出改法' }).click();
  await expect(conflict.getByLabel('改成', { exact: true })).toBeVisible();
  await shot(page, '35-impact-conflict', [
    { at: aside.getByRole('button', { name: '⚠1' }), n: 1 },
    { at: conflict.getByRole('button', { name: '改后文' }), n: 2 },
    { at: conflict.getByRole('button', { name: '改前文' }), n: 3 },
    { at: conflict.getByRole('button', { name: '在后续圆回来' }), n: 4 },
    { at: conflict.getByRole('button', { name: '保留' }), n: 5 },
    { at: page.getByRole('button', { name: /↶ 撤回这次修改/ }), n: 6 },
  ]);
  await conflict.getByRole('button', { name: '在后续圆回来' }).click();
  await page.getByLabel('怎么圆回来').fill('第三章交代：那天来的是双胞胎弟弟');
  await page.getByRole('button', { name: '采纳，记为待圆事项' }).click();
  await aside.getByText('灯').click();
  await expect(page.getByTestId('chapter-hints')).toBeVisible();

  // 一致性检查
  await page.getByRole('button', { name: '🔍 一致性' }).click();
  await expect(page.getByText(/一致性检查发现 1 处/)).toBeVisible({ timeout: 15_000 });
  await shot(page, '36-consistency', [
    { at: page.getByRole('button', { name: '🔍 一致性' }), n: 1 },
    { at: page.getByTestId('chapter-hints'), n: 2 },
    { at: page.getByTestId('comments-panel'), n: 3 },
  ]);

  // 导入 / 导出菜单
  await page.getByRole('button', { name: '📦 导入 / 导出' }).click();
  await shot(page, '37-io-menu', [{ at: page.getByRole('menu'), n: 1 }]);
  await page.keyboard.press('Escape');

  // 设置：任务路由、提示词
  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '任务路由' }).click();
  await shot(page, '38-routes');
  await page.getByRole('button', { name: '提示词模板' }).click();
  await shot(page, '39-prompts');
  await page.keyboard.press('Escape');

  // 英文界面（README.en.md 用）：回到示例一，切到 EN
  await page.getByRole('button', { name: '返回项目列表' }).click();
  await page.getByText('雨夜旧宅', { exact: true }).click();
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('button', { name: '⚙ Settings' })).toBeVisible();
  if (!(await aside.isVisible())) await page.getByRole('button', { name: '📑 Chapters' }).click();
  await aside.getByText('归来').click();
  await expect(page.getByLabel('Chapter text')).toContainText('雨还没有停');
  await page.waitForTimeout(500);
  await shot(page, 'en-layout');

  for (const f of readdirSync(DIR))
    if (statSync(`${DIR}/${f}`).mtimeMs < startedAt - 1000) rmSync(`${DIR}/${f}`);
});
