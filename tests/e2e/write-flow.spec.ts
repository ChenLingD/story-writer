import { expect, test } from '@playwright/test';
import { setupMock } from './helpers.ts';

const shot = (name: string) => ({ path: `tests/e2e/.results/screens/${name}.png` });

test('说"可以写了吗" → 确认条 → 正文写到右边，并且写够字数', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  const create = page.getByRole('dialog');
  await create.getByPlaceholder('例如：雨夜旧宅').fill('写作流程');
  await create.getByLabel('打算写多长').selectOption('short');
  await page.screenshot(shot('flow-00-new-project'));
  await create.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);

  // 每一页顶部说明这页是做什么的，可以收起
  await expect(page.getByText('这是什么：')).toBeVisible();
  await page.getByRole('tab', { name: '大纲' }).click();
  await expect(page.getByText(/整本书的骨架/)).toBeVisible();

  // 和 AI 商量篇幅 → 采用
  await input.fill('我想写个中篇，你觉得多长合适？');
  await input.press('Enter');
  await page.getByRole('button', { name: '采用', exact: true }).click();
  await expect(page.getByText(/✓ 已采用/)).toBeVisible();
  await expect(page.getByLabel('每章字数')).toHaveValue('3000');
  await page.screenshot(shot('flow-01-length'));

  // 单位写清楚，换成英文单词时档位跟着换
  const length = page.getByRole('region', { name: '篇幅' });
  await expect(length.getByText('已写 0 中文字（0%）')).toBeVisible();
  await length.getByLabel('长度单位').selectOption('en');
  await expect(length.getByText('已写 0 英文单词（0%）')).toBeVisible();
  await expect(page.getByLabel('每章字数')).toHaveValue('2500');
  await length.getByLabel('长度单位').selectOption('zh');
  await expect(page.getByLabel('每章字数')).toHaveValue('3000');

  // 还没有章节也能直接说"写第一章"
  await input.fill('那第一章可以写了吗');
  await input.press('Enter');
  const card = page.getByRole('region', { name: '写正文' });
  await expect(card.getByText('新建第1章并开始写')).toBeVisible();
  await card.getByLabel('这一章写多长').selectOption('2000');
  await page.screenshot(shot('flow-02-write-card'));
  await card.getByRole('button', { name: '✍ 直接写正文' }).click();
  await expect(page.getByLabel('章节正文')).toContainText('雨还没有停', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: '✔ 标记定稿' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByLabel('本章目标字数')).toHaveValue('2000');
  await expect
    .poll(
      async () => {
        const id = await page.evaluate(() => localStorage.getItem('sw.projectId'));
        const r = await page.request.get(`/api/projects/${id}/chapters`);
        return ((await r.json()) as { word_count: number }[])[0]!.word_count;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(1600);
  await page.screenshot(shot('flow-03-written'));

  // 确认条里写明这句话还没发出去；取消时原话放回输入框，不会丢
  await input.fill('写第一章');
  await input.press('Enter');
  await expect(card.getByText('你的这句话还没发给 AI')).toBeVisible();
  await expect(card.getByText('写第一章', { exact: true })).toBeVisible();
  // 卡片弹出来把聊天区挤矮了，最后的回复仍然看得到
  await expect(page.getByText('✎ 已写入').last()).toBeInViewport();
  await page.screenshot(shot('flow-05-not-sent'));
  await card.getByRole('button', { name: '取消' }).click();
  await expect(card).toBeHidden();
  await expect(input).toHaveValue('写第一章');

  // 当聊天发送：按普通消息发送
  await input.press('Enter');
  await card.getByRole('button', { name: '💬 不写正文，当聊天发送' }).click();
  await expect(card).toBeHidden();
  await expect(page.getByText(/我理解你的想法：「写第一章」/)).toBeVisible();

  // 指引：告诉作者想做的事在哪里，并能直接跳过去
  await page.getByRole('button', { name: '❓ 怎么用' }).click();
  const guide = page.getByRole('dialog', { name: '怎么用 Story Writer' });
  await expect(guide).toBeVisible();
  await page.screenshot(shot('flow-04-guide'));
  await page.keyboard.press('Escape');
});

test('输入框里有没写完的话时点"整理成大纲"：先问，不会自己发走', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: '+ 新建项目' }).click();
  await page.getByPlaceholder('例如：雨夜旧宅').fill('没写完');
  await page.getByRole('button', { name: '创建' }).click();
  const input = page.getByPlaceholder(/和 AI 聊聊你的故事/);
  const list = page.getByTestId('chat-list');
  const ask = page.getByRole('region', { name: '输入框里还有没发的话' });
  const outline = page.getByRole('button', { name: '▶ 整理成大纲' });
  const idle = () => expect(page.getByLabel('回复进度')).toBeHidden();

  await input.fill('主角是守塔人');
  await input.press('Enter');
  await expect(list.getByText(/我理解你的想法/)).toBeVisible();
  await idle();

  // 取消：什么都不发生
  await input.fill('还有一点没想好，就是');
  await outline.click();
  await expect(ask).toBeVisible();
  await page.screenshot(shot('flow-06-ask-draft'));
  await ask.getByRole('button', { name: '取消' }).click();
  await expect(ask).toBeHidden();
  await expect(list.locator('[data-message]')).toHaveCount(2);

  // 不带：照常整理大纲，没写完的话留着，也没有发给 AI
  await outline.click();
  await ask.getByRole('button', { name: '不带，留在输入框' }).click();
  await expect(list.locator('[data-message]')).toHaveCount(4);
  await idle();
  await expect(input).toHaveValue('还有一点没想好，就是');
  await expect(list.getByText('还有一点没想好')).toHaveCount(0);

  // 菜单也一样；带上：作为要求一起发
  await page.getByRole('button', { name: '更多操作 ▾' }).click();
  await page.getByRole('menuitem', { name: /整理 \/ 更新大纲/ }).click();
  await ask.getByRole('button', { name: '带上，一起发' }).click();
  await expect(list.getByText('还有一点没想好，就是', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('');
});

test('自己的模板：从例子新建 → 更多操作里使用', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  const pr = (await (
    await page.request.post('/api/projects', { data: { title: '模板测试' } })
  ).json()) as { id: string };
  await page.request.post(`/api/projects/${pr.id}/chapters`, { data: { title: '归来' } });
  await page.evaluate((id) => localStorage.setItem('sw.projectId', id), pr.id);
  await page.reload();

  await page.getByRole('button', { name: '更多操作 ▾' }).click();
  await page.getByRole('menuitem', { name: '+ 添加自己的模板…' }).click();
  await expect(page.getByText('三步加一个模板')).toBeVisible();
  await page.screenshot(shot('tpl-01-guide'));
  await page.getByRole('button', { name: '用这个例子' }).nth(1).click();
  await page.getByLabel('模板名称').fill('挑毛病 e2e');
  await page.getByLabel('哪些项目能用').selectOption({ label: '只有当前项目' });
  await page.screenshot(shot('tpl-02-form'));
  await page.getByRole('button', { name: '预览' }).click();
  await expect(page.getByText(/读第1章《归来》/)).toBeVisible();
  await page.getByRole('button', { name: '保存模板' }).click();
  await expect(page.getByText(/✓ 已保存/)).toBeVisible();

  // 内置模板排版后阅读
  await page
    .getByRole('navigation', { name: '模板列表' })
    .getByRole('button', { name: '规划节拍' })
    .click();
  await expect(page.getByText('让 AI 规划一章的节拍时。')).toBeVisible();
  await page.screenshot(shot('tpl-03-builtin'));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '更多操作 ▾' }).click();
  await page.screenshot(shot('tpl-04-menu'));
  await page.getByRole('menuitem', { name: /挑毛病 e2e/ }).click();
  await expect(page.getByText('按「挑毛病 e2e」来做。', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '📋 本次发送内容' }).last().click();
  await expect(page.getByText(/挑剔的读者/).first()).toBeAttached();
});

test('自己的模板：AI 润色 → 重新生成 → 撤销 / 重做 → 失败提示 → 保存后仍能撤销', async ({
  page,
}) => {
  await page.goto('/');
  await setupMock(page);
  await page.getByRole('button', { name: /设置/ }).first().click();
  await page.getByRole('button', { name: '提示词模板' }).click();
  await page.getByRole('button', { name: '+ 新建模板' }).click();
  const box = page.getByLabel('模板内容');
  const polish = page.getByRole('button', { name: '✨ AI 润色' });
  await expect(polish).toBeDisabled();
  await page.getByLabel('模板名称').fill(`润色 ${Date.now()}`);
  await box.fill('悬疑一点');
  await polish.click();
  await expect(box).toHaveValue(/用动作写紧张/);
  await expect(page.getByTestId('polish-result')).toContainText('作者想让悬念更强');
  await page.getByRole('button', { name: '看改动' }).click();
  await page.screenshot(shot('tpl-05-polish'));

  await page.getByRole('button', { name: '🔄 重新生成' }).click();
  await expect(box).toHaveValue(/没回答的问题/);
  await box.focus();
  await page.keyboard.press('Control+z');
  await expect(box).toHaveValue(/用动作写紧张/);
  await page.keyboard.press('Control+z');
  await expect(box).toHaveValue('悬疑一点');
  await page.keyboard.press('Control+y');
  await expect(box).toHaveValue(/用动作写紧张/);
  await page.getByRole('button', { name: '↷ 重做' }).click();
  await expect(box).toHaveValue(/没回答的问题/);

  await page.getByRole('button', { name: '保存模板' }).click();
  await expect(page.getByText(/✓ 已保存/)).toBeVisible();
  await page.getByRole('button', { name: '↶ 撤销' }).click();
  await expect(box).toHaveValue(/用动作写紧张/);

  // 失败：写明原因，内容不变，可以再点。再新建时是空白的，不带刚才的内容
  await page.getByRole('button', { name: '+ 新建模板' }).click();
  await expect(box).toHaveValue('');
  await box.fill('模拟失败');
  await polish.click();
  await expect(page.getByRole('alert')).toContainText('润色没成功，内容没有变。');
  await expect(box).toHaveValue('模拟失败');
  await expect(polish).toBeEnabled();
  await page.screenshot(shot('tpl-06-polish-error'));
  await page.route('**/api/templates/polish', (r) => r.abort());
  await polish.click();
  await expect(page.getByRole('alert')).toContainText('连不上 Story Writer 的后端');
});

test('模型用下拉框选；导入导出有步骤说明；每个页面都能切换语言', async ({ page }) => {
  await page.goto('/');
  await setupMock(page);
  const pr = (await (
    await page.request.post('/api/projects', { data: { title: '入口测试' } })
  ).json()) as { id: string };
  await page.evaluate((id) => localStorage.setItem('sw.projectId', id), pr.id);
  await page.reload();

  await page.getByRole('button', { name: '⚙ 设置' }).click();
  await page.getByRole('button', { name: '编辑', exact: true }).first().click();
  const model = page.getByLabel('默认模型');
  await expect(model).toHaveJSProperty('tagName', 'SELECT');
  await model.selectOption('mock-vision');
  await page.screenshot(shot('model-picker'));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /📦 导入 \/ 导出/ }).click();
  await page.getByRole('menuitem', { name: '📚 导入世界书 / 角色卡…' }).click();
  await expect(page.getByText('文件在哪里找？')).toBeVisible();
  await page.screenshot(shot('st-import'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /📦 导入 \/ 导出/ }).click();
  await page.getByRole('menuitem', { name: '📚 导出世界书到 SillyTavern…' }).click();
  await expect(page.getByText('3. 导入刚下载的文件')).toBeVisible();
  await page.screenshot(shot('st-export'));
  await page.keyboard.press('Escape');

  for (const [enter, name] of [
    [/故事图/, 'map'],
    [/👥 人物/, 'characters'],
  ] as const) {
    await page.getByRole('button', { name: enter }).first().click();
    await expect(page.getByRole('button', { name: 'EN', exact: true })).toBeVisible();
    await page.screenshot(shot(`toggle-${name}`));
    // 会记住停在哪一页，清掉才回到写作页
    await page.evaluate((id) => localStorage.removeItem(`sw.place.${id}`), pr.id);
    await page.reload();
  }
});
