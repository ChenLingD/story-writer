import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BibleEntryDTO,
  BranchDTO,
  ChapterDTO,
  CharacterDetailDTO,
  CharacterRelationDTO,
  CharactersOverviewDTO,
  ClassifyResultDTO,
  ConversationDTO,
  FinalizeResultDTO,
  ProjectDTO,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';
import { createRepos } from './repo/index.ts';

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

describe('M3.6 人物管理', () => {
  let app: App;
  let db: ReturnType<typeof openDb>;
  let projectId: string;
  let base: string;
  let cp: string;
  let ch1: ChapterDTO;
  let ch2: ChapterDTO;
  let linxia: BibleEntryDTO;
  let linyuan: BibleEntryDTO;

  beforeEach(async () => {
    db = openDb(':memory:');
    app = createApp(db);
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    projectId = project.id;
    base = `/api/projects/${project.id}`;
    cp = `${base}/characters`;
    ch1 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '归来' });
    ch2 = await call<ChapterDTO>(app, 'POST', `${base}/chapters`, { title: '阁楼' });
    await call(app, 'PUT', `${base}/chapters/${ch1.id}/content`, {
      content: '雨还没有停。林夏站在旧宅门口。周婶撑伞出来，说林远还是没有消息。林夏推门进去。',
    });
    await call(app, 'PUT', `${base}/chapters/${ch2.id}/content`, {
      content: '夏夏爬上阁楼，找到了林远留下的纸条。',
    });
    linxia = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林夏',
      keys: ['林夏'],
    });
    linyuan = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林远',
      keys: ['林远'],
    });
  });

  const overview = () => call<CharactersOverviewDTO>(app, 'GET', cp);
  const detail = (id: string) => call<CharacterDetailDTO>(app, 'GET', `${cp}/${id}/detail`);

  it('定稿时跟踪人物：经历、状态、出场直接记录；关系和新人物作为建议；可以整批撤销', async () => {
    let ov = await overview();
    expect(ov.untracked_chapter_ids).toEqual([]);
    expect(ov.state_fields.map((f) => f.label)).toContain('所在位置');

    const r = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    expect(r.characters).toMatchObject({ characters: 2, events: 1, states: 2, proposals: 2 });

    const d = await detail(linxia.id);
    expect(d.events.map((e) => e.content)).toEqual(['林夏回到旧宅，发现有人来过。']);
    expect(d.events[0]!.anchor).toEqual({ quote: '雨还没有停。林夏站在' });
    expect(d.summary.state).toEqual({
      location: { value: '旧宅阁楼', chapter_id: ch1.id },
      health: { value: '轻伤', chapter_id: ch1.id },
    });
    expect(d.appearances).toEqual([{ chapter_id: ch1.id, mention_count: 2 }]);
    expect((await detail(linyuan.id)).appearances).toEqual([
      { chapter_id: ch1.id, mention_count: 1 },
    ]);

    ov = await overview();
    expect(ov.relations).toMatchObject([{ type: 'family', label: '兄妹', status: 'proposed' }]);
    expect(ov.suggestions).toMatchObject([
      { kind: 'new', payload: { name: '周婶', aliases: ['周阿姨'] } },
    ]);
    expect(ov.batches[0]!.summary).toMatchObject({
      characters: ['林夏', '林远'],
      events: 1,
      states: 2,
    });

    // 正文没变再定稿：不重复
    const again = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    expect(again.characters).toMatchObject({ skipped: true });

    // 接受关系和新人物
    await call(app, 'POST', `${cp}/relations/${ov.relations[0]!.id}/accept`);
    const { entry_id } = await call<{ entry_id: string }>(
      app,
      'POST',
      `${cp}/suggestions/${ov.suggestions[0]!.id}/accept`,
    );
    const zhou = await detail(entry_id);
    expect(zhou.summary).toMatchObject({
      name: '周婶',
      aliases: [{ alias: '周阿姨' }],
      appearance_count: 1,
    });
    ov = await overview();
    expect(ov.relations[0]!.status).toBe('active');
    expect(ov.suggestions).toEqual([]);

    // 撤销整批：经历、状态删掉；已接受的关系保留
    await call(app, 'POST', `${cp}/batches/${ov.batches[0]!.id}/undo`);
    expect((await detail(linxia.id)).events).toEqual([]);
    expect((await detail(linxia.id)).summary.state).toEqual({});
    ov = await overview();
    expect(ov.relations).toHaveLength(1);
    expect(ov.batches[0]!.undone).toBe(true);
    expect(ov.untracked_chapter_ids).toEqual([ch1.id]);
  });

  it('设置为需确认时，经历和状态先作为建议', async () => {
    await call(app, 'PUT', `${cp}/settings`, {
      events_need_confirm: true,
      states_need_confirm: true,
    });
    const r = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    expect(r.characters).toMatchObject({ events: 1, states: 2, proposals: 5 });
    const ov = await overview();
    expect(ov.pending).toEqual({ events: 1, states: 2 });
    let d = await detail(linxia.id);
    expect(d.summary.state).toEqual({}); // 待确认的不算当前状态
    await call(app, 'POST', `${cp}/states/${d.states[0]!.id}/accept`);
    await call(app, 'POST', `${cp}/events/${d.events[0]!.id}/accept`);
    d = await detail(linxia.id);
    expect(d.summary.state).toEqual({ location: { value: '旧宅阁楼', chapter_id: ch1.id } });
    expect(d.events[0]!.status).toBe('active');
  });

  it('AI 建议分类：维度、标签、别名、状态字段、合并重复人物；全部接受后生效', async () => {
    const gege = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '哥哥',
      keys: ['哥哥'],
      content: '三个月前失踪',
    });
    const r = await call<ClassifyResultDTO>(app, 'POST', `${cp}/classify`);
    expect(r).toMatchObject({ dimensions: 1, tags: 4, aliases: 1, state_fields: 1, merges: 1 });
    let ov = await overview();
    const dim = ov.dimensions[0]!;
    expect(dim).toMatchObject({ name: '阵营', status: 'proposed', origin: 'world' });
    expect(dim.values.map((v) => v.value)).toEqual(['林家', '外人']);
    expect(dim.values[0]!.color).toMatch(/^#/);
    const xia = ov.characters.find((c) => c.id === linxia.id)!;
    expect(xia.aliases.map((a) => a.alias)).toEqual(['夏夏']);
    expect(xia.tags.map((t) => [t.value, t.status])).toEqual([
      ['林家', 'proposed'],
      ['主角', 'proposed'],
    ]);

    ov = await call<CharactersOverviewDTO>(app, 'POST', `${cp}/classify/accept-all`);
    expect(ov.dimensions[0]!.status).toBe('active');
    expect(ov.state_fields.find((f) => f.label === '掌握的线索')!.status).toBe('active');
    expect(ov.characters.flatMap((c) => c.tags).every((t) => t.status === 'active')).toBe(true);

    // 手动改标签：同一维度只保留一个值
    await call(app, 'POST', `${cp}/tags`, {
      entry_id: linxia.id,
      dimension_id: dim.id,
      value: '外人',
    });
    ov = await overview();
    expect(ov.characters.find((c) => c.id === linxia.id)!.tags.map((t) => t.value)).toEqual([
      '主角',
      '外人',
    ]);

    // 合并："哥哥"并进林远
    const merge = ov.suggestions.find((s) => s.kind === 'merge')!;
    expect(merge.payload).toMatchObject({ keep_name: '林远', drop_name: '哥哥' });
    await call(app, 'POST', `${cp}/suggestions/${merge.id}/accept`);
    ov = await overview();
    expect(ov.characters.map((c) => c.name)).toEqual(['林夏', '林远']);
    const yuan = await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`);
    expect(yuan.find((e) => e.id === linyuan.id)).toMatchObject({
      keys: ['林远', '哥哥'],
      content: '三个月前失踪',
    });
    expect(ov.characters.find((c) => c.id === linyuan.id)!.aliases.map((a) => a.alias)).toEqual([
      '哥哥',
    ]);
    expect(yuan.some((e) => e.id === gege.id)).toBe(false);
  });

  it('关系随章节变化：接受"关系变化"后旧关系在那一章结束；"关系结束"只给旧关系设结束章', async () => {
    const old = await call<CharacterRelationDTO>(app, 'POST', `${cp}/relations`, {
      from_entry_id: linxia.id,
      to_entry_id: linyuan.id,
      type: 'friend',
      label: '挚友',
    });
    // AI 提议：第 2 章起变成敌对
    const repo = createRepos(db).characters;
    const change = repo.createRelation(
      projectId,
      {
        from_entry_id: linxia.id,
        to_entry_id: linyuan.id,
        type: 'enemy',
        since_chapter_id: ch2.id,
      },
      { source: 'ai', status: 'proposed', replaces_id: old.id },
    );
    expect(repo.relationsAt(projectId, 2).map((r) => r.type)).toEqual(['friend']);
    await call(app, 'POST', `${cp}/relations/${change.id}/accept`);
    let ov = await overview();
    expect(
      ov.relations.map((r) => [r.type, r.since_chapter_id, r.until_chapter_id, r.status]),
    ).toEqual([
      ['friend', null, ch2.id, 'active'],
      ['enemy', ch2.id, null, 'active'],
    ]);
    expect(repo.relationsAt(projectId, 1).map((r) => r.type)).toEqual(['friend']);
    expect(repo.relationsAt(projectId, 2).map((r) => r.type)).toEqual(['enemy']);

    // AI 提议：敌对在第 2 章结束
    const end = repo.createRelation(
      projectId,
      {
        from_entry_id: linxia.id,
        to_entry_id: linyuan.id,
        type: 'enemy',
        until_chapter_id: ch2.id,
      },
      { source: 'ai', status: 'proposed', replaces_id: change.id },
    );
    await call(app, 'POST', `${cp}/relations/${end.id}/accept`);
    ov = await overview();
    expect(ov.relations).toHaveLength(2);
    expect(ov.relations[1]!.until_chapter_id).toBe(ch2.id);

    await expect(
      call(app, 'POST', `${cp}/relations`, { from_entry_id: linxia.id, to_entry_id: linxia.id }),
    ).rejects.toThrow(/同一个人/);
  });

  it('写下一章时注入人物截至上一章的状态；别名也能命中；已死人物再出场会被指出', async () => {
    await call(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    await call(app, 'POST', `${cp}/${linxia.id}/aliases`, { alias: '夏夏', kind: 'nickname' });
    // 手动把林夏第 1 章的健康改成死亡
    const d = await detail(linxia.id);
    const health = d.states.find((s) => s.field_key === 'health')!;
    await call(app, 'PUT', `${cp}/states/${health.id}`, { value: '死亡' });

    const conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    const res = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        conversation_id: conv.id,
        mode: 'beats',
        chapter_id: ch2.id,
        input: '夏夏上阁楼',
      }),
    });
    const ev = (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
    const done = ev.at(-1) as Extract<TurnEvent, { type: 'done' }>;
    const snap = await call<{ segments: { kind: string; label: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${done.message.id}/context`,
    );
    const seg = snap.segments.find((s) => s.label.includes('设定 · 林夏'))!;
    expect(seg.label).toContain('含当前状态');
    expect(seg.content).toContain('当前状态（截至第1章）：所在位置：旧宅阁楼；生死 / 健康：死亡');
    expect(seg.content).toContain('第1章：林夏回到旧宅，发现有人来过。');

    const r = await call<FinalizeResultDTO>(app, 'POST', `${base}/chapters/${ch2.id}/finalize`);
    expect(r.characters!.conflicts).toEqual([
      { entry_id: linxia.id, name: '林夏', issue: '林夏在前文已经死亡，但本章仍在行动', quote: '' },
    ]);
  }, 20_000);

  it('分出故事线后人物状态和关系各自独立', async () => {
    await call(app, 'POST', `${base}/chapters/${ch1.id}/finalize`);
    let ov = await overview();
    await call(app, 'POST', `${cp}/relations/${ov.relations[0]!.id}/accept`);
    const branches = await call<BranchDTO[]>(app, 'POST', `${base}/branches`, { name: 'IF线' });
    const main = branches.find((b) => !b.current)!;
    ov = await overview();
    expect(ov.relations).toHaveLength(1);
    const d = await detail(linxia.id);
    expect(d.events).toHaveLength(1);
    // 新线上删掉关系、改状态
    await call(app, 'DELETE', `${cp}/relations/${ov.relations[0]!.id}`);
    await call(app, 'PUT', `${cp}/states/${d.states[0]!.id}`, { value: '外地' });
    expect((await overview()).relations).toEqual([]);

    await call(app, 'POST', `${base}/branches/${main.id}/switch`);
    ov = await overview();
    expect(ov.relations).toHaveLength(1);
    expect((await detail(linxia.id)).summary.state.location!.value).toBe('旧宅阁楼');
  });
});
