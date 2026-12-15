import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BibleEntryDTO,
  BranchDTO,
  ChapterDTO,
  ConversationDTO,
  FinalizeResultDTO,
  MapCommentDTO,
  MapCompareDTO,
  ProjectDTO,
  StoryEdgeDTO,
  StoryMapDTO,
  StoryNodeDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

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

describe('M3.5 故事图', () => {
  let app: App;
  let base: string;
  let sm: string;
  let ch1: ChapterDTO;
  let ch2: ChapterDTO;
  let linxia: BibleEntryDTO;

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    base = `/api/projects/${project.id}`;
    sm = `${base}/storymap`;
    ch1 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    ch2 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '阁楼' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, {
      content: '雨还没有停。林夏站在旧宅门口。\n\n阁楼传来一声响动。',
    });
    linxia = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林夏',
      keys: ['林夏'],
    });
  });

  const map = () => call<StoryMapDTO>(app, 'GET', sm);

  it('手动增删改节点和连线，保存位置', async () => {
    const a = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '回到旧宅',
      chapter_id: ch1.id,
      character_ids: [linxia.id],
    });
    const b = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '发现铁盒',
      chapter_id: ch2.id,
    });
    const e = await call<StoryEdgeDTO>(app, 'POST', `${sm}/edges`, {
      from_node_id: a.id,
      to_node_id: b.id,
      kind: 'cause',
    });
    await call(app, 'PUT', `${sm}/edges/${e.id}`, { label: '因为回来才发现' });
    await call(app, 'PUT', `${sm}/nodes/${b.id}`, { description: '在阁楼找到铁盒', importance: 3 });
    await call(app, 'PUT', `${sm}/layout/narrative`, {
      positions: [{ node_id: a.id, x: 10, y: 20 }],
    });
    let m = await map();
    expect(m.nodes.map((n) => n.title)).toEqual(['回到旧宅', '发现铁盒']);
    expect(m.edges[0]).toMatchObject({ kind: 'cause', label: '因为回来才发现' });
    expect(m.layouts.narrative[a.id]).toEqual({ x: 10, y: 20, pinned: true });
    expect(m.layouts.story_time[a.id]).toBeUndefined();
    await expect(
      call(app, 'POST', `${sm}/edges`, { from_node_id: a.id, to_node_id: a.id }),
    ).rejects.toThrow(/同一个节点/);

    await call(app, 'DELETE', `${sm}/nodes/${a.id}`);
    m = await map();
    expect(m.nodes).toHaveLength(1);
    expect(m.edges).toHaveLength(0); // 连线随节点删除
    await call(app, 'DELETE', `${sm}/layout/narrative`);
  });

  it('定稿时 AI 提取事件作为建议；同一版本不重复提取；可以全部接受', async () => {
    const r = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    expect(r.map).toEqual({ nodes: 2, edges: 1 });
    let m = await map();
    expect(m.nodes.map((n) => [n.title, n.status, n.kind])).toEqual([
      ['雨夜回到旧宅', 'proposed', 'event'],
      ['阁楼的响动', 'proposed', 'foreshadow'],
    ]);
    const ev = m.nodes[0]!;
    expect(ev.anchor).toEqual({ quote: '雨还没有停。林夏站在' });
    expect(ev.character_ids).toEqual([linxia.id]);
    expect(ev.chapter_id).toBe(ch1.id);
    expect(m.unextracted_chapter_ids).toEqual([]);

    // 再定稿一次，正文没变 → 不重复
    const r2 = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    expect(r2.map).toEqual({ nodes: 0, edges: 0 });

    // 拒绝一个，接受其余
    await call(app, 'POST', `${sm}/nodes/${m.nodes[1]!.id}/reject`);
    m = await call<StoryMapDTO>(app, 'POST', `${sm}/accept-all`);
    expect(m.nodes.map((n) => n.status)).toEqual(['active']);
    expect(m.edges).toHaveLength(0);
  });

  it('按批注修订：修改建议待确认，接受后生效、批注变为已解决', async () => {
    const n = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '哥哥失踪',
      chapter_id: ch1.id,
    });
    await expect(call(app, 'POST', `${sm}/revise`)).rejects.toThrow(/批注/);
    await call(app, 'POST', `${sm}/comments`, {
      target_kind: 'node',
      target_id: n.id,
      text: '这件事应该发生在十年前',
    });
    expect((await map()).nodes[0]!.open_comments).toBe(1);
    const r = await call<{ updates: number }>(app, 'POST', `${sm}/revise`);
    expect(r.updates).toBe(1);
    let node = (await map()).nodes[0]!;
    expect(node.pending).toMatchObject({
      story_time: '十年前',
      note: '我理解作者想把它挪到十年前。',
    });
    expect(node.story_time).toBe('');

    node = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes/${n.id}/pending/accept`);
    expect(node).toMatchObject({
      story_time: '十年前',
      description: '按批注改过的描述。',
      pending: null,
    });
    const comments = await call<MapCommentDTO[]>(app, 'GET', `${sm}/comments/${n.id}`);
    expect(comments.map((c) => c.resolved)).toEqual([true]);
    expect(node.open_comments).toBe(0);
  });

  it('fork 后各改各的，对比只标出差异', async () => {
    const a = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '回到旧宅',
      chapter_id: ch1.id,
    });
    const b = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '发现铁盒',
      chapter_id: ch2.id,
    });
    await call(app, 'POST', `${sm}/nodes`, { title: '哥哥来信', chapter_id: ch2.id });
    await call(app, 'POST', `${sm}/edges`, { from_node_id: a.id, to_node_id: b.id });
    const branches = await call<BranchDTO[]>(app, 'POST', `${base}/branches`, {
      name: 'IF线',
      chapter_id: ch2.id,
    });
    const main = branches[0]!;

    let m = await map();
    expect(m.nodes).toHaveLength(3);
    expect(m.edges).toHaveLength(1);
    expect(m.fork).toEqual({ parent_name: '主线', chapter_id: ch2.id, chapter_title: '阁楼' });
    const [na, nb, nc] = m.nodes;
    await call(app, 'PUT', `${sm}/nodes/${nb!.id}`, { title: '铁盒是空的' });
    await call(app, 'DELETE', `${sm}/nodes/${nc!.id}`);
    const added = await call<StoryNodeDTO>(app, 'POST', `${sm}/nodes`, {
      title: '哥哥活着',
      chapter_id: ch2.id,
    });

    const cmp = await call<MapCompareDTO>(app, 'GET', `${sm}/compare?with=${main.id}`);
    expect(cmp.with_branch.name).toBe('主线');
    expect(cmp.added).toEqual([added.id]);
    expect(cmp.changed).toEqual([{ id: nb!.id, before: { title: '发现铁盒', description: '' } }]);
    expect(cmp.removed.map((n) => n.title)).toEqual(['哥哥来信']);
    expect(na!.id).not.toBe(a.id);

    // 主线没被影响
    await call(app, 'POST', `${base}/branches/${main.id}/switch`);
    m = await map();
    expect(m.nodes.map((n) => n.title)).toEqual(['回到旧宅', '发现铁盒', '哥哥来信']);
    expect(m.fork).toBeNull();
  });

  it.each(['beats', 'write', 'revise'])(
    '%s 时注入本章事件和未回收的伏笔，不含没加入的建议',
    async (mode) => {
      await call(app, 'POST', `${sm}/nodes`, {
        title: '阁楼的响动',
        kind: 'foreshadow',
        description: '来源不明',
        chapter_id: ch1.id,
      });
      await call(app, 'POST', `${sm}/nodes`, { title: '找到铁盒', chapter_id: ch2.id });
      await call(app, 'PUT', `${base}/chapters/${ch2.id}/content`, { content: '铁盒在阁楼里。' });
      // 第 1 章定稿后的 AI 建议没有加入，不应该出现
      await call(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
      const conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
      const res = await app.request(`${base}/turns`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conversation_id: conv.id,
          mode,
          chapter_id: ch2.id,
          ...(mode === 'write' ? { write_action: 'direct' } : {}),
          input: '继续',
        }),
      });
      const ev = (await res.text())
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
      const done = ev.at(-1) as Extract<TurnEvent, { type: 'done' }>;
      const snap = await call<{ segments: { kind: string; content: string }[] }>(
        app,
        'GET',
        `/api/messages/${done.message.id}/context`,
      );
      const seg = snap.segments.find((s) => s.kind === 'storymap')!;
      expect(seg.content).toContain('本章已有事件：\n- 找到铁盒');
      expect(seg.content).toContain('阁楼的响动（第1章埋下）');
      expect(seg.content.match(/阁楼的响动/g)).toHaveLength(1);
    },
  );

  it('提取后正文又改过：标为过时；重新提取换掉没加入的建议，保留已加入的', async () => {
    await call(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    let m = await map();
    expect(m.stale_chapter_ids).toEqual([]);
    const kept = m.nodes[0]!.id;
    const dropped = m.nodes[1]!.id;
    await call(app, 'POST', `${sm}/nodes/${kept}/accept`);
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, {
      content: '雨还没有停。林夏站在旧宅门口。\n\n阁楼传来两声响动。',
    });
    m = await map();
    expect(m.stale_chapter_ids).toEqual([ch1.id]);
    await call(app, 'POST', `${sm}/extract`, { chapter_ids: m.stale_chapter_ids });
    m = await map();
    expect(m.stale_chapter_ids).toEqual([]);
    expect(m.nodes.some((n) => n.id === kept)).toBe(true);
    expect(m.nodes.some((n) => n.id === dropped)).toBe(false);
  });
});
