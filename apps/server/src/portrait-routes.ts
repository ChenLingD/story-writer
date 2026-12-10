import type { Hono } from 'hono';
import type { BibleType, CharacterImageDTO } from '@sw/shared';
import {
  bibleTypeSchema,
  imageLabelSchema,
  imageUpdateSchema,
  sectionUpdateSchema,
  toStCharacterCard,
} from '@sw/shared';
import { HttpError } from './db/util.ts';
import {
  describePortrait,
  polishPortrait,
  splitPortrait,
  suggestTemplate,
  visionStatus,
} from './harness/portrait.ts';
import type { Repos } from './repo/index.ts';

/** 人物画像（FR-18）相关接口 */
export function registerPortraitRoutes(app: Hono, repos: Repos) {
  const { projects, bible, portrait } = repos;
  const base = '/api/projects/:id/bible/:eid';
  const ids = (c: { req: { param: (k: string) => string } }) => {
    const id = c.req.param('id');
    projects.get(id);
    return { id, eid: c.req.param('eid') };
  };

  app.get('/api/vision-status', (c) => c.json(visionStatus(repos)));

  // ---------- 分段模板 ----------
  app.get('/api/projects/:id/templates/:type', (c) => {
    projects.get(c.req.param('id'));
    const type = bibleTypeSchema.parse(c.req.param('type')) as BibleType;
    return c.json(portrait.template(c.req.param('id'), type));
  });
  app.put('/api/projects/:id/templates/:type', async (c) => {
    projects.get(c.req.param('id'));
    const type = bibleTypeSchema.parse(c.req.param('type')) as BibleType;
    return c.json(portrait.setTemplate(c.req.param('id'), type, await c.req.json()));
  });

  app.post('/api/projects/:id/templates/:type/suggest', async (c) => {
    projects.get(c.req.param('id'));
    const type = bibleTypeSchema.parse(c.req.param('type')) as BibleType;
    return c.json(await suggestTemplate(repos, c.req.param('id'), type, c.req.raw.signal));
  });

  // ---------- 画像与分段 ----------
  app.get(`${base}/portrait`, (c) => {
    const { id, eid } = ids(c);
    return c.json(portrait.portrait(id, eid));
  });
  app.post(`${base}/sections`, async (c) => {
    const { id, eid } = ids(c);
    const { label } = (await c.req.json()) as { label?: string };
    return c.json(portrait.addCustomSection(id, eid, String(label ?? '')), 201);
  });
  app.put(`${base}/sections/:key`, async (c) => {
    const { id, eid } = ids(c);
    const patch = sectionUpdateSchema.parse(await c.req.json());
    return c.json(portrait.updateSection(id, eid, c.req.param('key'), patch));
  });
  app.delete(`${base}/sections/:key`, (c) => {
    const { id, eid } = ids(c);
    return c.json(portrait.removeSection(id, eid, c.req.param('key')));
  });
  app.post(`${base}/sections/:key/accept`, async (c) => {
    const { id, eid } = ids(c);
    const body = (await c.req.json().catch(() => ({}))) as { content?: string };
    return c.json(portrait.acceptPending(id, eid, c.req.param('key'), body.content));
  });
  app.post(`${base}/sections/:key/reject`, (c) => {
    const { id, eid } = ids(c);
    return c.json(portrait.rejectPending(id, eid, c.req.param('key')));
  });
  app.get(`${base}/sections/:key/revisions`, (c) => {
    const { id, eid } = ids(c);
    return c.json(portrait.revisions(id, eid, c.req.param('key')));
  });
  app.post(`${base}/sections/:key/restore`, async (c) => {
    const { id, eid } = ids(c);
    const { revision_id } = (await c.req.json()) as { revision_id: string };
    return c.json(portrait.restore(id, eid, c.req.param('key'), revision_id));
  });

  // ---------- AI ----------
  app.post(`${base}/describe`, async (c) => {
    const { id, eid } = ids(c);
    const body = await c.req.json().catch(() => ({}));
    return c.json(await describePortrait(repos, id, eid, body, c.req.raw.signal));
  });
  app.post(`${base}/polish`, async (c) => {
    const { id, eid } = ids(c);
    return c.json(await polishPortrait(repos, id, eid, await c.req.json(), c.req.raw.signal));
  });
  app.post(`${base}/split`, async (c) => {
    const { id, eid } = ids(c);
    return c.json(await splitPortrait(repos, id, eid, c.req.raw.signal));
  });

  // ---------- 照片 ----------
  app.post(`${base}/images`, async (c) => {
    const { id, eid } = ids(c);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) throw new HttpError(400, '没有收到图片');
    const num = (v: unknown) => (typeof v === 'string' && v ? Number(v) || null : null);
    const label = imageLabelSchema.safeParse(form.label);
    const img = portrait.addImage(id, eid, {
      bytes: new Uint8Array(await file.arrayBuffer()),
      mime: file.type,
      width: num(form.width),
      height: num(form.height),
      label: label.success ? label.data : undefined,
    });
    projects.touch(id);
    return c.json(img, 201);
  });
  app.put('/api/projects/:id/images/:iid', async (c) => {
    projects.get(c.req.param('id'));
    const patch = imageUpdateSchema.parse(await c.req.json()) as Partial<CharacterImageDTO>;
    return c.json(portrait.updateImage(c.req.param('id'), c.req.param('iid'), patch));
  });
  app.delete('/api/projects/:id/images/:iid', (c) => {
    projects.get(c.req.param('id'));
    portrait.deleteImage(c.req.param('id'), c.req.param('iid'));
    return c.body(null, 204);
  });
  /** 图片只在本机读取；文件名是内容哈希，可以长时间缓存 */
  app.get('/api/images/:iid', (c) => {
    const { bytes, mime } = portrait.readImage(c.req.param('iid'));
    c.header('Content-Type', mime);
    c.header('Cache-Control', 'private, max-age=86400');
    return c.body(new Uint8Array(bytes));
  });

  // ---------- ST 角色卡导出（PNG 在前端合成） ----------
  app.get(`${base}/card`, (c) => {
    const { id, eid } = ids(c);
    const entry = bible.get(id, eid);
    const sections = portrait
      .sections(id, entry)
      .filter((s) => !s.hidden && s.content.trim())
      .map((s) => ({ key: s.key, label: s.label, content: s.content }));
    if (entry.content.trim())
      sections.push({ key: '_other', label: '其他', content: entry.content });
    const avatar = portrait.images(id, eid).find((i) => i.label === 'face') ?? null;
    return c.json({ card: toStCharacterCard(entry, sections), avatar_url: avatar?.url ?? null });
  });
}
