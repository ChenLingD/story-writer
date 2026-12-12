import type { Hono } from 'hono';
import { exportBackup, restoreBackup } from './backup.ts';
import type { Db } from './db/index.ts';
import { HttpError } from './db/util.ts';
import { extractFromDraft, importDraft } from './harness/draft.ts';
import type { Repos } from './repo/index.ts';

/** 下载文件名（中文用 RFC 5987 编码） */
function attachment(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function safeName(s: string) {
  return (
    s
      .replace(/[\\/:*?"<>|\s]+/g, ' ')
      .trim()
      .slice(0, 60) || '未命名'
  );
}

/** 正文导出成阅读用格式：MD 每章一个二级标题；TXT 段首两个全角空格，章节之间空行 */
export function formatBook(
  title: string,
  chapters: { no: number; title: string; content: string }[],
  format: 'md' | 'txt',
  withBookTitle: boolean,
): string {
  const head = (c: { no: number; title: string }) => `第${c.no}章${c.title ? ` ${c.title}` : ''}`;
  const paras = (t: string) =>
    t
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  if (format === 'md') {
    const body = chapters
      .map((c) => `## ${head(c)}\n\n${paras(c.content).join('\n\n')}`)
      .join('\n\n');
    return `${withBookTitle ? `# ${title}\n\n` : ''}${body}\n`;
  }
  const body = chapters
    .map(
      (c) =>
        `${head(c)}\n\n${paras(c.content)
          .map((p) => `\u3000\u3000${p}`)
          .join('\n')}`,
    )
    .join('\n\n\n');
  return `${withBookTitle ? `${title}\n\n\n` : ''}${body}\n`;
}

/** 导入导出（M5）：草稿导入、AI 整理、正文导出、项目备份 / 恢复 */
export function registerIoRoutes(app: Hono, db: Db, repos: Repos) {
  const { projects } = repos;

  app.post('/api/projects/:id/import-draft', async (c) =>
    c.json(importDraft(repos, c.req.param('id'), await c.req.json())),
  );
  app.post('/api/projects/:id/import-draft/extract', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      chapter_ids?: string[];
      file_name?: string;
    };
    return c.json(await extractFromDraft(repos, c.req.param('id'), body, c.req.raw.signal));
  });

  // 导出正文：?format=md|txt&chapter_id=（不带 chapter_id 就是全书，当前故事线）
  app.get('/api/projects/:id/export', (c) => {
    const pid = c.req.param('id');
    const format = c.req.query('format') === 'txt' ? 'txt' : 'md';
    const only = c.req.query('chapter_id');
    const project = projects.get(pid);
    const all = projects.chapters(pid).map((ch, i) => ({
      id: ch.id,
      no: i + 1,
      title: ch.title,
      content: projects.headVersion(pid, ch.id)?.content ?? '',
    }));
    const list = only ? all.filter((x) => x.id === only) : all;
    if (only && !list.length) throw new HttpError(404, '章节不存在');
    const text = formatBook(project.title, list, format, !only);
    const name = only
      ? `${safeName(project.title)}-第${list[0]!.no}章${list[0]!.title ? ` ${safeName(list[0]!.title)}` : ''}.${format}`
      : `${safeName(project.title)}.${format}`;
    return new Response(text, {
      headers: {
        'Content-Type': `${format === 'md' ? 'text/markdown' : 'text/plain'}; charset=utf-8`,
        'Content-Disposition': attachment(name),
      },
    });
  });

  app.get('/api/projects/:id/backup', (c) => {
    const { file, name } = exportBackup(db, repos, c.req.param('id'));
    return new Response(new Uint8Array(file), {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': attachment(name) },
    });
  });
  // 请求体就是 zip 文件本身
  app.post('/api/backup/restore', async (c) => {
    const buf = Buffer.from(await c.req.arrayBuffer());
    if (!buf.length) throw new HttpError(422, '请选择备份文件');
    return c.json(restoreBackup(db, buf));
  });
}
