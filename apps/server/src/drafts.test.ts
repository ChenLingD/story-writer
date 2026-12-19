import { beforeEach, describe, expect, it } from 'vitest';
import type { ChapterDraftDTO, ChapterDTO, ChapterVersionDTO, ProjectDTO } from '@sw/shared';
import { createApp } from './app.ts';
import { openDb, type Db } from './db/index.ts';

type App = ReturnType<typeof createApp>;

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

describe('同一章的多稿', () => {
  let db: Db;
  let app: App;
  let ch: string;
  let base: string;
  let conv: string;

  beforeEach(async () => {
    db = openDb(':memory:');
    app = createApp(db);
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const p = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '灯塔来信' });
    base = `/api/projects/${p.id}`;
    const c = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '第一封信' });
    ch = `${base}/chapters/${c.id}`;
    conv = (await call<{ id: string }>(app, 'GET', `${base}/conversation`)).id;
  });

  const put = (content: string, source?: string) =>
    call<ChapterVersionDTO>(app, 'PUT', `${ch}/content`, { content, source });
  const text = async () => (await call<{ content: string }>(app, 'GET', `${ch}/content`)).content;
  const drafts = () => call<ChapterDraftDTO[]>(app, 'GET', `${ch}/drafts`);
  const read = async (d: ChapterDraftDTO) =>
    (await call<ChapterVersionDTO>(app, 'GET', `${ch}/versions/${d.version_id}`)).content;

  it('整章重写是新的一稿；之后的手改和小修算在同一稿里，换回来时是改过的样子', async () => {
    await put('信在桌上。', 'chat');
    await put('信在桌上。老陈拆开了它。');
    await put('信在桌上。老陈拆开它。', 'revise');
    expect(await drafts()).toMatchObject([{ no: 1, current: true }]);

    await put('灯灭了一下，又亮起来。', 'chat');
    await put('灯灭了一下，又亮了。');
    let list = await drafts();
    expect(list.map((d) => [d.no, d.current])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(await read(list[0]!)).toBe('信在桌上。老陈拆开它。');

    // 换回第1稿，再改几个字：第2稿不受影响，也不会多出第3稿
    await call(app, 'POST', `${ch}/drafts/${list[0]!.id}/use`);
    expect(await text()).toBe('信在桌上。老陈拆开它。');
    await put('信在桌上。老陈没有拆。');
    list = await drafts();
    expect(list.map((d) => d.current)).toEqual([true, false]);
    expect(await read(list[0]!)).toBe('信在桌上。老陈没有拆。');
    expect(await read(list[1]!)).toBe('灯灭了一下，又亮了。');
  });

  it('接着写的还是同一稿；撤销、重做跨过两稿时都不丢', async () => {
    await put('信在桌上。', 'chat');
    await put('信在桌上。\n\n他坐下来。', 'chat');
    expect(await drafts()).toHaveLength(1);
    await put('风很大。', 'chat');
    await call(app, 'POST', `${ch}/undo`);
    let list = await drafts();
    expect(list.map((d) => d.current)).toEqual([true, false]);
    expect(await read(list[1]!)).toBe('风很大。');
    await call(app, 'POST', `${ch}/redo`);
    list = await drafts();
    expect(list.map((d) => d.current)).toEqual([false, true]);
    expect(await read(list[0]!)).toBe('信在桌上。\n\n他坐下来。');
  });

  it('复制成新的一稿接着改；起名字；恢复历史版本归回原来那稿', async () => {
    const first = await put('信在桌上。', 'chat');
    await call(app, 'POST', `${ch}/drafts`);
    await put('信在床下。');
    let list = await drafts();
    expect(list).toHaveLength(2);
    expect(await read(list[0]!)).toBe('信在桌上。');
    expect(await read(list[1]!)).toBe('信在床下。');
    list = await call<ChapterDraftDTO[]>(app, 'PUT', `${ch}/drafts/${list[1]!.id}`, {
      name: '藏起来的信',
    });
    expect(list[1]!.name).toBe('藏起来的信');
    await call(app, 'POST', `${ch}/versions/${first.id}/restore`);
    expect((await drafts()).map((d) => d.current)).toEqual([true, false]);
  });

  it('AI 重写：记下作者的要求，把上一稿发给 AI', async () => {
    const write = async (input: string, mode = 'write') => {
      const r = await app.request(`${base}/turns`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conversation_id: conv,
          mode,
          write_action: 'direct',
          input,
          chapter_id: ch.split('/').pop(),
        }),
      });
      await r.text();
    };
    await put('老陈把信压在灯下。', 'chat');
    await write('换成第一人称');
    const list = await drafts();
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ request: '换成第一人称', current: true });
    expect(await read(list[0]!)).toBe('老陈把信压在灯下。');
    const snap = db.sqlite
      .prepare('SELECT segments FROM context_snapshots ORDER BY rowid DESC LIMIT 1')
      .get() as { segments: string };
    expect(snap.segments).toContain('第1章上一稿');
    expect(snap.segments).toContain('老陈把信压在灯下。');

    // 只说"换个写法"：不给全文，只让 AI 避开上一稿的开头和结尾
    await write('再写一版，换个写法');
    const loose = db.sqlite
      .prepare('SELECT segments FROM context_snapshots ORDER BY rowid DESC LIMIT 1')
      .get() as { segments: string };
    expect(loose.segments).toContain('第1章上一稿的开头和结尾');

    // 先聊了怎么改：重写时给全文，按聊的来；聊天时 AI 也看得到这一章
    const last = () =>
      (
        db.sqlite
          .prepare('SELECT segments FROM context_snapshots ORDER BY rowid DESC LIMIT 1')
          .get() as { segments: string }
      ).segments;
    await write('开头太慢，我想从争吵开始', 'brainstorm');
    expect(last()).toContain('第1章现有正文');
    await write('重写吧');
    expect(last()).toContain('按聊定的重写整章');
    expect(last()).toContain('我想从争吵开始');
  });

  it('升级前写的版本（没有归稿）第一次打开时自动归好', async () => {
    await put('信在桌上。', 'chat');
    await put('信在桌子上。');
    await put('灯灭了。', 'chat');
    await put('灯又灭了。');
    db.sqlite.exec('UPDATE chapter_versions SET draft_id = NULL; DELETE FROM chapter_drafts;');
    const list = await drafts();
    expect(list.map((d) => [d.no, d.current])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(await read(list[0]!)).toBe('信在桌子上。');
    expect(await read(list[1]!)).toBe('灯又灭了。');
  });
});
