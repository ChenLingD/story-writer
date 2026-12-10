import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BibleEntryDTO,
  CharacterImageDTO,
  ConversationDTO,
  PortraitDTO,
  PortraitTaskResultDTO,
  ProjectDTO,
  SectionRevisionDTO,
  TemplateSection,
  TurnEvent,
} from '@sw/shared';
import { createApp } from './app.ts';
import { openDb } from './db/index.ts';

type App = ReturnType<typeof createApp>;
type Done = Extract<TurnEvent, { type: 'done' }>;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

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

async function upload(app: App, path: string, label: string): Promise<CharacterImageDTO> {
  const form = new FormData();
  form.append('file', new File([TINY_PNG], 'a.png', { type: 'image/png' }));
  form.append('label', label);
  const res = await app.request(path, { method: 'POST', body: form });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as CharacterImageDTO;
}

describe('人物画像（mock 模型）', () => {
  let app: App;
  let project: ProjectDTO;
  let base: string;
  let entry: BibleEntryDTO;
  let eb: string;
  let providerId: string;

  beforeEach(async () => {
    app = createApp(openDb(':memory:'));
    providerId = (
      await call<{ id: string }>(app, 'POST', '/api/providers', {
        name: 'Mock',
        base_url: 'mock://local',
        default_model: 'mock-writer',
      })
    ).id;
    project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    base = `/api/projects/${project.id}`;
    entry = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林夏',
      keys: ['林夏'],
      content: '',
    });
    eb = `${base}/bible/${entry.id}`;
  });

  it('人物有默认六个分段；分段可编辑，连续手改合并为一次修订', async () => {
    const p = await call<PortraitDTO>(app, 'GET', `${eb}/portrait`);
    expect(p.sections.map((s) => s.label)).toEqual([
      '外貌',
      '体态与穿着',
      '说话方式',
      '性格',
      '背景',
      '人际关系',
    ]);
    await call(app, 'PUT', `${eb}/sections/personality`, { content: '冷静' });
    const p2 = await call<PortraitDTO>(app, 'PUT', `${eb}/sections/personality`, {
      content: '冷静、寡言',
    });
    const sec = p2.sections.find((s) => s.key === 'personality')!;
    expect(sec.content).toBe('冷静、寡言');
    expect(sec.revision_count).toBe(1);
  });

  it('没有视觉模型时 AI 描述不可用；测试图片输入后可用', async () => {
    await upload(app, `${eb}/images`, 'face');
    const vs = await call<{ available: boolean; reason: string }>(app, 'GET', '/api/vision-status');
    expect(vs.available).toBe(false);
    await expect(call(app, 'POST', `${eb}/describe`, {})).rejects.toThrow(/422/);

    await call(app, 'POST', `/api/providers/${providerId}/test`, { vision: true });
    expect((await call<{ available: boolean }>(app, 'GET', '/api/vision-status')).available).toBe(
      true,
    );
  });

  it('AI 描述：空分段直接写入，已有手写内容的分段变成待确认，接受后进入修订历史', async () => {
    await call(app, 'POST', `/api/providers/${providerId}/test`, { vision: true });
    const img = await upload(app, `${eb}/images`, 'full_body');
    expect(img.target_section_keys).toEqual(['body', 'appearance']);
    await call(app, 'PUT', `${eb}/sections/appearance`, { content: '我写的：琥珀色眼睛' });

    const r = await call<PortraitTaskResultDTO>(app, 'POST', `${eb}/describe`, {});
    expect(r.filled).toEqual(['body']);
    expect(r.pending).toEqual(['appearance']);
    const app1 = r.portrait.sections.find((s) => s.key === 'appearance')!;
    expect(app1.content).toBe('我写的：琥珀色眼睛');
    expect(app1.pending?.content).toContain('琥珀色');

    // 在 diff 上改过再接受
    const p = await call<PortraitDTO>(app, 'POST', `${eb}/sections/appearance/accept`, {
      content: '琥珀色眼睛，黑发及肩',
    });
    const s = p.sections.find((x) => x.key === 'appearance')!;
    expect(s.content).toBe('琥珀色眼睛，黑发及肩');
    expect(s.pending).toBeNull();
    const revs = await call<SectionRevisionDTO[]>(
      app,
      'GET',
      `${eb}/sections/appearance/revisions`,
    );
    expect(revs.map((x) => x.source)).toEqual(['ai_describe', 'manual']);
    expect(revs[0]!.current).toBe(true);

    // 回退到手写版本
    const back = await call<PortraitDTO>(app, 'POST', `${eb}/sections/appearance/restore`, {
      revision_id: revs[1]!.id,
    });
    expect(back.sections.find((x) => x.key === 'appearance')!.content).toBe('我写的：琥珀色眼睛');
  });

  it('Polish 一律待确认、保留原文；拒绝后内容不变', async () => {
    await call(app, 'PUT', `${eb}/sections/speech`, { content: '说话很慢。' });
    const r = await call<PortraitTaskResultDTO>(app, 'POST', `${eb}/polish`, {
      section_keys: ['speech'],
      preset: 'vivid',
    });
    expect(r.pending).toEqual(['speech']);
    const sec = r.portrait.sections.find((s) => s.key === 'speech')!;
    expect(sec.content).toBe('说话很慢。');
    expect(sec.pending!.content).toContain('说话很慢');
    expect(sec.pending!.note).toContain('我理解');
    expect(sec.pending!.model).toBe('mock-writer');
    const p = await call<PortraitDTO>(app, 'POST', `${eb}/sections/speech/reject`);
    expect(p.sections.find((s) => s.key === 'speech')!.pending).toBeNull();
    await expect(
      call(app, 'POST', `${eb}/polish`, { section_keys: ['body'], preset: 'polish' }),
    ).rejects.toThrow(/还没有内容/);
  });

  it('写作时按分段注入，"不注入"的分段不出现', async () => {
    await call(app, 'PUT', `${eb}/sections/appearance`, { content: '琥珀色眼睛' });
    await call(app, 'PUT', `${eb}/sections/personality`, { content: '冷静' });
    await call(app, 'PUT', `${eb}/sections/personality`, { inject: 'never' });
    const conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    const res = await app.request(`${base}/turns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conv.id, mode: 'brainstorm', input: '林夏回家了' }),
    });
    const ev = (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as TurnEvent);
    const done = ev.at(-1) as Done;
    const snap = await call<{ segments: { kind: string; label: string; content: string }[] }>(
      app,
      'GET',
      `/api/messages/${done.message.id}/context`,
    );
    const seg = snap.segments.find((s) => s.kind === 'bible')!;
    expect(seg.label).toContain('分段：外貌（未注入：性格）');
    expect(seg.content).toContain('【外貌】琥珀色眼睛');
    expect(seg.content).not.toContain('冷静');
  });

  it('模板：可以改；AI 建议世界特有分段（不直接写入）', async () => {
    const tpl = await call<TemplateSection[]>(app, 'GET', `${base}/templates/character`);
    await call(app, 'PUT', `${base}/templates/character`, [
      ...tpl,
      { key: 'hands', label: '手部', inject: 'on_keyword', keywords: ['手'] },
    ]);
    const p = await call<PortraitDTO>(app, 'GET', `${eb}/portrait`);
    expect(p.sections.at(-1)).toMatchObject({ label: '手部', effective_inject: 'on_keyword' });
    await expect(call(app, 'PUT', `${base}/templates/character`, [tpl[0], tpl[0]])).rejects.toThrow(
      /不能重复/,
    );

    const sug = await call<{ key: string; label: string }[]>(
      app,
      'POST',
      `${base}/templates/character/suggest`,
    );
    expect(sug).toMatchObject([{ key: 'race', label: '种族' }]);
    expect(
      (await call<TemplateSection[]>(app, 'GET', `${base}/templates/character`)).some(
        (s) => s.key === 'race',
      ),
    ).toBe(false);
  });

  it('导入角色卡：性格/场景进分段，卡面成为头像；导出角色卡带回分段', async () => {
    const r = await call<{ created: number }>(app, 'POST', `${base}/bible/import`, {
      entries: [
        {
          type: 'character',
          name: '艾琳',
          keys: ['艾琳'],
          content: '银发精灵\n\n【性格】冷静',
          source: 'st_card',
          source_meta: {
            description: '{{char}}是银发精灵',
            personality: '冷静',
            scenario: '',
            first_mes: '你好',
          },
        },
      ],
      avatar: { data_base64: TINY_PNG.toString('base64'), mime: 'image/png' },
    });
    expect(r.created).toBe(1);
    const list = await call<BibleEntryDTO[]>(app, 'GET', `${base}/bible`);
    const e = list.find((x) => x.name === '艾琳')!;
    const p = await call<PortraitDTO>(app, 'GET', `${base}/bible/${e.id}/portrait`);
    expect(p.legacy_content).toBe('艾琳是银发精灵');
    expect(p.sections.find((s) => s.key === 'personality')!.content).toBe('冷静');
    expect(p.images).toHaveLength(1);
    expect(p.images[0]!.label).toBe('face');
    const img = await app.request(p.images[0]!.url);
    expect(img.headers.get('content-type')).toBe('image/png');

    // AI 拆分整段内容
    const split = await call<PortraitTaskResultDTO>(app, 'POST', `${base}/bible/${e.id}/split`);
    expect(split.pending).toEqual(['personality']); // 性格已有内容 → 待确认
    expect(split.portrait.legacy_content).toBe('');

    const card = await call<{ card: { data: Record<string, unknown> }; avatar_url: string }>(
      app,
      'GET',
      `${base}/bible/${e.id}/card`,
    );
    expect(card.card.data.personality).toBe('冷静');
    expect(card.card.data.first_mes).toBe('你好');
    expect(card.avatar_url).toBe(p.images[0]!.url);
  });

  it('照片：换标签会跟着换对应分段，删除后文件不再可读', async () => {
    const img = await upload(app, `${eb}/images`, 'face');
    const up = await call<CharacterImageDTO>(app, 'PUT', `${base}/images/${img.id}`, {
      label: 'outfit',
      note: '只看衣服',
    });
    expect(up.target_section_keys).toEqual(['body']);
    await call(app, 'DELETE', `${base}/images/${img.id}`);
    expect((await app.request(img.url)).status).toBe(404);
  });
});
