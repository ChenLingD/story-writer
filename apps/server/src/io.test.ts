import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BibleEntryDTO,
  ChapterDTO,
  ChapterVersionDTO,
  CharacterImageDTO,
  ConversationDTO,
  DraftImportDTO,
  MessageDTO,
  ProjectDTO,
} from '@sw/shared';
import { splitDraft, tidyParagraphs } from '@sw/shared';
import { createApp } from './app.ts';
import { planTables } from './backup.ts';
import { openDb, type Db } from './db/index.ts';
import { readZip, writeZip } from './zip.ts';

type App = ReturnType<typeof createApp>;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function call<T>(app: App, method: string, url: string, body?: unknown): Promise<T> {
  const res = await app.request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

const DRAFT = `雨夜旧宅
作者：某人

第一章 归来
\u3000\u3000雨还没有停。
\u3000\u3000林夏站在旧宅门口。

第二章
\u3000\u3000门开了。

第三章：灯
\u3000\u3000屋里有一盏灯。`;

describe('草稿切分', () => {
  it('自动识别"第X章"，标题去掉编号，前言单独返回，整理段落', () => {
    const r = splitDraft(DRAFT);
    expect(r.rule).toBe('chapter');
    expect(r.chapters.map((c) => c.title)).toEqual(['归来', '', '灯']);
    expect(r.chapters[0]!.content).toBe('雨还没有停。\n\n林夏站在旧宅门口。');
    expect(r.preface).toBe('雨夜旧宅\n\n作者：某人');
  });
  it('Markdown 标题、自定义规则、不切分；规则无效时报错', () => {
    const md = '# 一\n正文一\n\n## 二\n正文二\n### 小节\n还是二';
    const r = splitDraft(md);
    expect(r.rule).toBe('markdown');
    expect(r.chapters.map((c) => c.title)).toEqual(['一', '二']);
    expect(r.chapters[1]!.content).toBe('正文二\n\n### 小节\n\n还是二');

    const custom = splitDraft('==上==\na\n==下==\nb', 'regex', '^==(.+)==$');
    expect(custom.chapters).toEqual([
      { title: '上', content: 'a' },
      { title: '下', content: 'b' },
    ]);
    expect(splitDraft('a\nb', 'auto').rule).toBe('none');
    expect(splitDraft('a', 'regex', '(').error).toMatch(/不是有效/);
    expect(splitDraft('a\nb', 'chapter').error).toMatch(/没有找到/);
    expect(splitDraft('楔子\n开头\n第1章 起\n正文').chapters.map((c) => c.title)).toEqual([
      '楔子',
      '起',
    ]);
  });
  it('段落整理：单行分段、空行分段、全角缩进都统一成空一行', () => {
    expect(tidyParagraphs('﻿\u3000\u3000一\r\n\u3000\u3000二\n\n\n三  ')).toBe('一\n\n二\n\n三');
  });
});

describe('zip', () => {
  it('写出再读回，中文文件名和压缩 / 不压缩的内容都一致', () => {
    const big = Buffer.from('林夏'.repeat(2000));
    const zip = writeZip([
      { name: '正文/第1章.md', data: big },
      { name: 'a.bin', data: Buffer.from([1, 2, 3]) },
    ]);
    const files = readZip(zip);
    expect(files.get('正文/第1章.md')!.equals(big)).toBe(true);
    expect([...files.get('a.bin')!]).toEqual([1, 2, 3]);
    expect(() => readZip(Buffer.from('not a zip at all, definitely not'))).toThrow(/zip/);
  });
});

describe('导入导出与备份（mock 模型）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-io-'));
  let db: Db;
  let app: App;
  let base: string;
  let pid: string;
  const opened: Db[] = [];
  afterAll(() => {
    for (const d of opened) d.sqlite.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const newApp = (name: string) => {
    const d = openDb(path.join(tmp, name, 'story.db'));
    opened.push(d);
    return { db: d, app: createApp(d) };
  };

  beforeEach(async () => {
    ({ db, app } = newApp(`a${Math.random().toString(36).slice(2)}`));
    await call(app, 'POST', '/api/providers', {
      name: 'Mock',
      base_url: 'mock://local',
      default_model: 'mock-writer',
    });
    const project = await call<ProjectDTO>(app, 'POST', '/api/projects', { title: '雨夜旧宅' });
    pid = project.id;
    base = `/api/projects/${pid}`;
  });

  const importDraft = () =>
    call<DraftImportDTO>(app, 'POST', `${base}/import-draft`, {
      file_name: '雨夜旧宅.txt',
      chapters: splitDraft(DRAFT).chapters,
    });

  it('导入草稿：追加章节，版本来源是"导入"；AI 通读后在对话里给出理解和人物 / 地点提议', async () => {
    await call(app, 'POST', `${base}/chapters`, { title: '已有的一章' });
    const r = await importDraft();
    expect(r.chapters.map((c) => c.title)).toEqual(['归来', '', '灯']);
    const chapters = await call<ChapterDTO[]>(app, 'GET', `${base}/chapters`);
    expect(chapters.map((c) => c.title)).toEqual(['已有的一章', '归来', '', '灯']);
    const v = await call<ChapterVersionDTO>(
      app,
      'GET',
      `${base}/chapters/${r.chapters[0]!.id}/content`,
    );
    expect(v.source).toBe('import');
    expect(v.note).toBe('导入自 雨夜旧宅.txt');
    expect(chapters[1]!.status).toBe('draft');

    const msg = await call<MessageDTO>(app, 'POST', `${base}/import-draft/extract`, {
      chapter_ids: r.chapters.map((c) => c.id),
      file_name: '雨夜旧宅.txt',
    });
    expect(msg.content).toContain('我的理解');
    expect(msg.content).toContain('共 3 章');
    expect(msg.proposals!.map((p) => p.payload.name)).toEqual(['林夏', '旧宅']);
    const conv = await call<ConversationDTO>(app, 'GET', `${base}/conversation`);
    expect(conv.path.at(-1)!.id).toBe(msg.id);
    expect(conv.path.at(-2)!.content).toContain('导入了草稿《雨夜旧宅.txt》');

    await expect(call(app, 'POST', `${base}/import-draft`, { chapters: [] })).rejects.toThrow(
      /没有可导入/,
    );
  });

  it('导出全书 / 单章 MD、TXT', async () => {
    const r = await importDraft();
    const md = await app.request(`${base}/export?format=md`);
    expect(md.headers.get('content-disposition')).toContain(encodeURIComponent('雨夜旧宅.md'));
    expect(await md.text()).toBe(
      '# 雨夜旧宅\n\n## 第1章 归来\n\n雨还没有停。\n\n林夏站在旧宅门口。\n\n## 第2章\n\n门开了。\n\n## 第3章 灯\n\n屋里有一盏灯。\n',
    );
    const txt = await (
      await app.request(`${base}/export?format=txt&chapter_id=${r.chapters[0]!.id}`)
    ).text();
    expect(txt).toBe('第1章 归来\n\n\u3000\u3000雨还没有停。\n\u3000\u3000林夏站在旧宅门口。\n');
  });

  it('备份后在另一个数据库恢复：每张表行数一致，ID 全部换新，图片、对话、设定、故事线都在', async () => {
    const r = await importDraft();
    await call(app, 'POST', `${base}/import-draft/extract`, {});
    const entry = await call<BibleEntryDTO>(app, 'POST', `${base}/bible`, {
      type: 'character',
      name: '林夏',
      content: '主角',
    });
    const form = new FormData();
    form.append('file', new File([TINY_PNG], 'a.png', { type: 'image/png' }));
    form.append('label', 'face');
    const up = await app.request(`${base}/bible/${entry.id}/images`, {
      method: 'POST',
      body: form,
    });
    expect(up.ok).toBe(true);
    await call(app, 'POST', `${base}/chapters/${r.chapters[0]!.id}/comments`, {
      quote: '雨还没有停。',
      text: '再阴冷一点',
    });
    await call(app, 'POST', `${base}/branches`, { name: '另一条线' });

    const res = await app.request(`${base}/backup`);
    expect(res.headers.get('content-type')).toBe('application/zip');
    const zip = Buffer.from(await res.arrayBuffer());
    const files = readZip(zip);
    expect([...files.keys()]).toContain('正文/001 归来.md');
    const backup = JSON.parse(files.get('backup.json')!.toString()) as {
      tables: Record<string, unknown[]>;
    };
    expect(backup.tables.provider_profiles).toBeUndefined();
    expect(JSON.stringify(backup)).not.toContain('api_key');

    // 恢复到一个全新的数据库
    const other = newApp('b');
    const restored = (await (
      await other.app.request('/api/backup/restore', { method: 'POST', body: zip })
    ).json()) as { project_id: string; title: string };
    expect(restored.title).toBe('雨夜旧宅');
    expect(restored.project_id).not.toBe(pid);

    const count = (d: Db, id: string) =>
      Object.fromEntries(
        planTables(d.sqlite).map((p) => [
          p.table,
          (
            d.sqlite
              .prepare(`SELECT COUNT(*) AS n FROM ${p.table} WHERE ${p.where}`)
              .get(...Array<string>(p.where.split('?').length - 1).fill(id)) as { n: number }
          ).n,
        ]),
      );
    const before = count(db, pid);
    expect(before.chapter_versions).toBeGreaterThan(0);
    expect(before.messages).toBeGreaterThan(0);
    expect(count(other.db, restored.project_id)).toEqual(before);

    const nb = `/api/projects/${restored.project_id}`;
    const chapters = await call<ChapterDTO[]>(other.app, 'GET', `${nb}/chapters`);
    expect(chapters.map((c) => c.title)).toEqual(['归来', '', '灯']);
    expect(chapters.every((c) => !r.chapters.some((x) => x.id === c.id))).toBe(true);
    const v = await call<ChapterVersionDTO>(
      other.app,
      'GET',
      `${nb}/chapters/${chapters[0]!.id}/content`,
    );
    expect(v.content).toBe('雨还没有停。\n\n林夏站在旧宅门口。');
    const conv = await call<ConversationDTO>(other.app, 'GET', `${nb}/conversation`);
    expect(conv.path.at(-1)!.content).toContain('我的理解');
    const people = await call<BibleEntryDTO[]>(other.app, 'GET', `${nb}/bible`);
    const lin = people.find((e) => e.name === '林夏')!;
    const imgs = await call<{ images: CharacterImageDTO[] }>(
      other.app,
      'GET',
      `${nb}/bible/${lin.id}/portrait`,
    );
    const img = await other.app.request(imgs.images[0]!.url);
    expect(Buffer.from(await img.arrayBuffer()).equals(TINY_PNG)).toBe(true);

    // 同一个数据库里再恢复一次：名字加后缀，互不影响
    const again = (await (
      await app.request('/api/backup/restore', { method: 'POST', body: zip })
    ).json()) as { project_id: string; title: string };
    expect(again.title).toMatch(/^雨夜旧宅（恢复 /);
    expect(count(db, again.project_id)).toEqual(before);

    const bad = await other.app.request('/api/backup/restore', {
      method: 'POST',
      body: Buffer.from('hello'),
    });
    expect(bad.status).toBe(422);
  });
});
