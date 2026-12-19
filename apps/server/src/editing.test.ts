import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BeatPlanDTO,
  BranchDTO,
  ChapterCommentDTO,
  ChapterDTO,
  ChapterVersionDTO,
  CommentRevisionDTO,
  ConversationDTO,
  ProjectDTO,
  ProposalDTO,
  SelectionEditDTO,
  TurnEvent,
} from '@sw/shared';
import { applyEdits, locateQuote, looksLikeChapterEdit } from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

type App = ReturnType<typeof createApp>;
type Done = Extract<TurnEvent, { type: 'done' }>;

async function call<T>(app: App, method: string, path: string, body?: unknown): Promise<T> {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

describe('正文定位与修改', () => {
  const text = '雨还没有停。\n\n林夏站在旧宅门口，伸手摸向门框上方。\n\n门开了。';
  it('逐字、忽略空白引号、头尾框定三级定位', () => {
    expect(locateQuote(text, '门开了。')).toEqual({
      start: text.indexOf('门开了'),
      end: text.length,
    });
    const loose = locateQuote('他说：“走吧。”然后离开。', '他说："走吧。"');
    expect(loose).toEqual({ start: 0, end: 8 });
    // 中间被改了几个字
    const fuzzy = locateQuote(text, '林夏站在老宅门口，伸手摸向门框上方。');
    expect(text.slice(fuzzy!.start, fuzzy!.end)).toBe('林夏站在旧宅门口，伸手摸向门框上方。');
    expect(locateQuote(text, '完全不存在的一句话')).toBeNull();
  });
  it('依次应用多处修改；找不到的跳过', () => {
    const r = applyEdits(text, [
      { quote: '雨还没有停。', replacement: '雨停了。' },
      { quote: '不存在', replacement: 'x' },
      { quote: '门开了。', replacement: '门没有锁。' },
    ]);
    expect(r.applied).toEqual([true, false, true]);
    expect(r.text).toBe('雨停了。\n\n林夏站在旧宅门口，伸手摸向门框上方。\n\n门没有锁。');
  });
  it('识别"修改正文"类的对话', () => {
    expect(looksLikeChapterEdit('把第二段改成第一人称')).toBe(true);
    expect(looksLikeChapterEdit('结尾写得太拖了，精简一下')).toBe(true);
    expect(looksLikeChapterEdit('林夏的哥哥后来怎么样了？')).toBe(false);
    expect(looksLikeChapterEdit('你觉得这一章怎么样')).toBe(false);
    // 还在商量，不是命令
    expect(looksLikeChapterEdit('我觉得开头太慢了，想改成从争吵开始')).toBe(false);
    expect(looksLikeChapterEdit('我觉得开头太慢了，帮我精简一下开头')).toBe(true);
  });
});

describe('M4 编辑交互', () => {
  let app: App;
  let base: string;
  let conv: ConversationDTO;
  let ch: ChapterDTO;
  const TEXT = '雨还没有停。\n\n林夏站在旧宅门口，伸手摸向门框上方。\n\n门开了。';

  const turn = async (body: object) => {
    const res = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conv.id, chapter_id: ch.id, ...body }),
    });
    const ev = (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
    const err = ev.find((e) => e.type === 'error');
    if (!res.ok || err) throw new Error(JSON.stringify(err ?? ev));
    return ev.at(-1) as Done;
  };
  const content = () =>
    call<ChapterVersionDTO>(app, 'GET', `${base}/chapters/${ch.id}/content`).then((v) => v.content);

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    base = `/api/projects/${project.id}`;
    conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    ch = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    await call(app, 'PUT', `${base}/chapters/${ch.id}/content`, { content: TEXT });
  });

  it('选区改写：精简 / 扩写 / 自定义（需要写要求）/ 再调整', async () => {
    const url = `${base}/chapters/${ch.id}/rewrite-selection`;
    const quote = '林夏站在旧宅门口，伸手摸向门框上方。';
    const r = await call<SelectionEditDTO>(app, 'POST', url, { quote, action: 'condense' });
    expect(r.replacement).toBe(quote.slice(0, Math.ceil(quote.length / 2)));
    expect(r.understanding).toContain('精简');
    const ex = await call<SelectionEditDTO>(app, 'POST', url, { quote, action: 'expand' });
    expect(ex.replacement.startsWith(quote)).toBe(true);
    await expect(call(app, 'POST', url, { quote, action: 'custom' })).rejects.toThrow(/想怎么改/);
    const again = await call<SelectionEditDTO>(app, 'POST', url, {
      quote,
      action: 'custom',
      instruction: '更冷一点',
      previous: r.replacement,
    });
    expect(again.replacement).toContain('（再改）');
  });

  it('批注：增改删；按批注修订只处理未解决的；问题类批注不改正文', async () => {
    const url = `${base}/chapters/${ch.id}/comments`;
    const a = await call<ChapterCommentDTO>(app, 'POST', url, {
      quote: '门开了。',
      text: '太突然',
    });
    const b = await call<ChapterCommentDTO>(app, 'POST', url, {
      quote: '雨还没有停。',
      text: '为什么下雨？',
    });
    const c = await call<ChapterCommentDTO>(app, 'POST', url, { quote: '林夏', text: '旧的' });
    await call(app, 'PUT', `${base}/comments/${c.id}`, { resolved: true, resolution: '手动处理' });
    await expect(call(app, 'POST', url, { quote: '', text: 'x' })).rejects.toThrow(/选中/);

    const r = await call<CommentRevisionDTO>(app, 'POST', `${url}/revise`, { text: TEXT });
    expect(r.items).toEqual([
      {
        comment_id: a.id,
        understanding: '按批注"太突然"修改这句。',
        quote: '门开了。',
        replacement: '门开了。（已按批注修改）',
      },
      {
        comment_id: b.id,
        understanding: expect.stringContaining('不需要改正文'),
        quote: '',
        replacement: '',
      },
    ]);
    await call(app, 'DELETE', `${base}/comments/${b.id}`);
    const list = await call<ChapterCommentDTO[]>(app, 'GET', url);
    expect(list.map((x) => [x.text, x.resolved])).toEqual([
      ['太突然', false],
      ['旧的', true],
    ]);
  });

  it('对话里修改正文：局部修改成为卡片，应用后存成修订版本；整章改写一次应用', async () => {
    const done = await turn({ mode: 'revise', input: '把第二段改得紧凑一点' });
    expect(done.message.content).toContain('我理解你想改第2段');
    const edits = done.message.proposals!.filter((p) => p.kind === 'chapter_edit');
    expect(edits).toHaveLength(1);
    expect(edits[0]!.payload).toMatchObject({ quote: '林夏站在旧宅门口，伸手摸向门框上方。' });

    // 上下文里有编号的完整正文
    const snap = await call<{ segments: { label: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${done.message.id}/context`,
    );
    expect(snap.segments.find((s) => s.label.includes('段落已编号'))!.content).toContain(
      '[第2段] 林夏站在旧宅门口',
    );

    const r = await call<{ version: ChapterVersionDTO; proposal: ProposalDTO }>(
      app,
      'POST',
      `${base}/proposals/${edits[0]!.id}/accept`,
    );
    expect(r.version.source).toBe('revise');
    expect(r.proposal.status).toBe('accepted');
    expect(await content()).toContain('林夏站在旧宅门口，伸手摸向门框上方，一刻也没有停。');
    await expect(call(app, 'POST', `${base}/proposals/${edits[0]!.id}/apply-edit`)).rejects.toThrow(
      /处理过/,
    );

    const whole = await turn({ mode: 'revise', input: '整章改成第一人称' });
    const res = await call<{ applied: string[] }>(
      app,
      'POST',
      `${base}/messages/${whole.message.id}/apply-edits`,
    );
    expect(res.applied).toHaveLength(1);
    expect(await content()).toContain('我站在旧宅门口');

    // 原文已经不在了：应用失败，正文不动
    const stale = await turn({ mode: 'revise', input: '把第三段改紧凑' });
    await call(app, 'PUT', `${base}/chapters/${ch.id}/content`, { content: '全新的内容。' });
    await expect(
      call(app, 'POST', `${base}/messages/${stale.message.id}/apply-edits`),
    ).rejects.toThrow(/找不到/);
    expect(await content()).toBe('全新的内容。');
  });

  it('逐节拍写作：一次写一个节拍并接在后面；写完后不再写；可以撤回上一段', async () => {
    await call(app, 'PUT', `${base}/chapters/${ch.id}/content`, { content: '' });
    await call(app, 'PUT', `${base}/chapters/${ch.id}`, { pace: 'beat_by_beat' });
    await expect(turn({ mode: 'write' })).rejects.toThrow(/确认本章节拍/);
    await call(app, 'PUT', `${base}/chapters/${ch.id}/beats`, {
      beats: [{ text: '回到旧宅' }, { text: '推门' }],
      confirmed: true,
    });
    await turn({ mode: 'write' });
    await turn({ mode: 'write' });
    expect(await content()).toBe(
      '这是第1个节拍的正文。林夏把手按在门上，停了一会儿。\n\n这是第2个节拍的正文。林夏把手按在门上，停了一会儿。',
    );
    let plan = await call<BeatPlanDTO>(app, 'GET', `${base}/chapters/${ch.id}/beats`);
    expect(plan.progress).toBe(2);
    await expect(turn({ mode: 'write' })).rejects.toThrow(/都写完了/);

    const undo = await call<{ beats: BeatPlanDTO }>(
      app,
      'POST',
      `${base}/chapters/${ch.id}/undo-segment`,
    );
    expect(undo.beats.progress).toBe(1);
    expect(await content()).toBe('这是第1个节拍的正文。林夏把手按在门上，停了一会儿。');
    plan = await call<BeatPlanDTO>(app, 'GET', `${base}/chapters/${ch.id}/beats`);
    expect(plan.progress).toBe(1);
  });

  it('共写接龙接一段；续写不受写作节奏限制；撤回只对 AI 接写有效', async () => {
    await call(app, 'PUT', `${base}/chapters/${ch.id}`, { pace: 'cowrite' });
    await turn({ mode: 'write' });
    expect(await content()).toBe(`${TEXT}\n\n门后传来一声咳嗽，很轻，像是怕吵醒谁。`);

    await call(app, 'PUT', `${base}/chapters/${ch.id}`, { pace: 'planned' });
    await turn({ mode: 'write', write_action: 'continue' });
    expect(await content()).toMatch(/像是怕吵醒谁。\n\n雨还没有停。/);

    await call(app, 'PUT', `${base}/chapters/${ch.id}/content`, { content: '手写的。' });
    await expect(call(app, 'POST', `${base}/chapters/${ch.id}/undo-segment`)).rejects.toThrow(
      /没有可撤回/,
    );
  });

  it('撤销 / 重做：移动版本指针，不新建版本；撤销后再写就不能重做；逐节拍进度跟着变', async () => {
    const url = `${base}/chapters/${ch.id}`;
    type Steps = { undo: { note: string } | null; redo: { note: string } | null };
    await call(app, 'PUT', `${url}/content`, { content: 'A' });
    await call(app, 'PUT', `${url}/content`, { content: 'B', source: 'revise', note: '精简' });
    await call(app, 'PUT', `${url}/content`, { content: 'C', source: 'revise', note: '扩写' });
    const versions = async () => (await call<unknown[]>(app, 'GET', `${url}/versions`)).length;
    const n = await versions();

    let st = await call<Steps>(app, 'GET', `${url}/steps`);
    expect(st.undo?.note).toBe('扩写');
    expect(st.redo).toBeNull();
    const u = await call<{ step: { note: string }; steps: Steps }>(app, 'POST', `${url}/undo`);
    expect(u.step.note).toBe('扩写');
    expect(await content()).toBe('B');
    await call(app, 'POST', `${url}/undo`);
    expect(await content()).toBe('A');
    st = await call<Steps>(app, 'GET', `${url}/steps`);
    expect(st.redo?.note).toBe('精简');
    await call(app, 'POST', `${url}/redo`);
    expect(await content()).toBe('B');
    expect(await versions()).toBe(n);

    // 撤销后手动改：新建版本（不覆盖被撤销前的历史），重做栈清空
    await call(app, 'POST', `${url}/undo`);
    await call(app, 'PUT', `${url}/content`, { content: 'A2' });
    expect(await versions()).toBe(n + 1);
    st = await call<Steps>(app, 'GET', `${url}/steps`);
    expect(st.redo).toBeNull();
    await expect(call(app, 'POST', `${url}/redo`)).rejects.toThrow(/没有可重做/);

    // 逐节拍：撤销一个节拍进度减一，重做加回来
    await call(app, 'PUT', `${url}/content`, { content: '' });
    await call(app, 'PUT', url, { pace: 'beat_by_beat' });
    await call(app, 'PUT', `${url}/beats`, {
      beats: [{ text: '回到旧宅' }, { text: '推门' }],
      confirmed: true,
    });
    await turn({ mode: 'write' });
    await turn({ mode: 'write' });
    await call(app, 'POST', `${url}/undo`);
    expect((await call<BeatPlanDTO>(app, 'GET', `${url}/beats`)).progress).toBe(1);
    await call(app, 'POST', `${url}/redo`);
    expect((await call<BeatPlanDTO>(app, 'GET', `${url}/beats`)).progress).toBe(2);
    expect(await content()).toMatch(/第2个节拍/);
  });

  it('分出故事线时批注跟着复制，之后各自独立', async () => {
    const url = `${base}/chapters/${ch.id}/comments`;
    const a = await call<ChapterCommentDTO>(app, 'POST', url, {
      quote: '门开了。',
      text: '太突然',
    });
    const branches = await call<BranchDTO[]>(app, 'POST', `${base}/branches`, { name: 'IF线' });
    const main = branches.find((b) => !b.current)!;
    const copied = await call<ChapterCommentDTO[]>(app, 'GET', url);
    expect(copied.map((c) => c.text)).toEqual(['太突然']);
    expect(copied[0]!.id).not.toBe(a.id);
    await call(app, 'DELETE', `${base}/comments/${copied[0]!.id}`);
    await call(app, 'POST', `${base}/branches/${main.id}/switch`);
    expect(await call<ChapterCommentDTO[]>(app, 'GET', url)).toHaveLength(1);
  });
});
