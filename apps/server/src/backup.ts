import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { Db } from './db/index.ts';
import { HttpError, newId, now } from './db/util.ts';
import { imagesDir, type Repos } from './repo/index.ts';
import { readZip, writeZip, type ZipEntry } from './zip.ts';

/**
 * 项目完整备份 / 恢复（FR-15）。
 *
 * 导出：顺着外键找出属于这个项目的所有表和行（projects → 故事线、章节、版本、对话、设定、
 * 人物、故事图……），写进 backup.json；参考图片放进 images/；另附每章正文的 Markdown，
 * 解压后直接能读。
 *
 * 恢复：总是恢复成一个新项目。所有 ID 换成新的（ULID 全局唯一，所以对每个文本单元格里出现的
 * 旧 ID 做替换即可，JSON 字段里的引用也一起换掉），因此同一个备份可以在同一个数据库里恢复多次。
 */

const FORMAT = 'story-writer-backup';
const ULID = /[0-9A-HJKMNP-TV-Z]{26}/g;

interface Plan {
  table: string;
  /** 选出本项目行的 WHERE 子句（参数都是项目 ID） */
  where: string;
}

/** 按外键关系算出每张表怎么筛出本项目的行；顺序即父表在前 */
export function planTables(db: DatabaseSync): Plan[] {
  const tables = (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[]
  ).map((r) => r.name);
  const fks = new Map<string, { from: string; table: string; to: string; notnull: boolean }[]>();
  for (const t of tables) {
    const cols = new Map(
      (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string; notnull: number }[]).map(
        (c) => [c.name, !!c.notnull],
      ),
    );
    fks.set(
      t,
      (
        db.prepare(`PRAGMA foreign_key_list(${t})`).all() as {
          from: string;
          table: string;
          to: string | null;
        }[]
      ).map((f) => ({
        from: f.from,
        table: f.table,
        to: f.to ?? 'id',
        notnull: cols.get(f.from) ?? false,
      })),
    );
  }

  const plans: Plan[] = [{ table: 'projects', where: 'id = ?' }];
  const where = new Map([['projects', 'id = ?']]);
  for (let changed = true; changed;) {
    changed = false;
    for (const t of tables) {
      if (where.has(t)) continue;
      const cands = (fks.get(t) ?? []).filter((f) => where.has(f.table));
      if (!cands.length) continue;
      // 优先 project_id，其次必填的外键（可空的外键，比如"来自哪条消息"，不能用来判断归属）
      const f = cands.find((c) => c.from === 'project_id') ?? cands.find((c) => c.notnull) ?? null;
      if (!f) continue;
      const w =
        f.table === 'projects'
          ? `${f.from} = ?`
          : `${f.from} IN (SELECT ${f.to} FROM ${f.table} WHERE ${where.get(f.table)})`;
      where.set(t, w);
      plans.push({ table: t, where: w });
      changed = true;
    }
  }
  // 上下文快照没有外键，只被消息引用
  if (where.has('messages') && tables.includes('context_snapshots'))
    plans.push({
      table: 'context_snapshots',
      where: `id IN (SELECT context_snapshot_id FROM messages WHERE ${where.get('messages')})`,
    });
  return plans;
}

const params = (w: string, id: string) => Array<string>(w.split('?').length - 1).fill(id);

type Row = Record<string, SQLInputValue>;

interface BackupFile {
  format: typeof FORMAT;
  version: 1;
  schema: number;
  exported_at: string;
  project_id: string;
  title: string;
  tables: Record<string, Row[]>;
  images: string[];
}

function safeName(s: string) {
  return (
    s
      .replace(/[\\/:*?"<>|\s]+/g, ' ')
      .trim()
      .slice(0, 40) || '未命名'
  );
}

export function exportBackup(
  db: Db,
  repos: Repos,
  projectId: string,
): { file: Buffer; name: string } {
  const project = repos.projects.get(projectId);
  const tables: Record<string, Row[]> = {};
  for (const p of planTables(db.sqlite)) {
    tables[p.table] = db.sqlite
      .prepare(`SELECT * FROM ${p.table} WHERE ${p.where}`)
      .all(...params(p.where, projectId)) as Row[];
  }

  const entries: ZipEntry[] = [];
  // 参考图片
  const dir = imagesDir(db);
  const images: string[] = [];
  for (const r of tables.character_images ?? []) {
    const rel = String(r.file_name).replace(/\\/g, '/');
    const abs = path.join(dir, rel);
    if (fs.existsSync(abs) && !images.includes(rel)) {
      images.push(rel);
      entries.push({ name: `images/${rel}`, data: fs.readFileSync(abs) });
    }
  }

  const backup: BackupFile = {
    format: FORMAT,
    version: 1,
    schema: db.schemaVersion,
    exported_at: now(),
    project_id: projectId,
    title: project.title,
    tables,
    images,
  };
  entries.unshift({ name: 'backup.json', data: Buffer.from(JSON.stringify(backup), 'utf8') });

  // 方便直接阅读的正文（当前故事线）
  repos.projects.chapters(projectId).forEach((c, i) => {
    const text = repos.projects.headVersion(projectId, c.id)?.content ?? '';
    const no = String(i + 1).padStart(3, '0');
    entries.push({
      name: `正文/${no} ${safeName(c.title || '未命名')}.md`,
      data: Buffer.from(`# 第${i + 1}章 ${c.title}\n\n${text}\n`, 'utf8'),
    });
  });
  entries.push({
    name: '说明.txt',
    data: Buffer.from(
      `《${project.title}》的 Story Writer 项目备份（${backup.exported_at}）。\n` +
        '在 Story Writer 的项目列表点"从备份恢复"，选这个 zip 即可恢复（恢复为一个新项目）。\n' +
        '"正文"文件夹里是当前故事线各章正文，可以直接阅读。\n',
      'utf8',
    ),
  });

  const date = backup.exported_at.slice(0, 10);
  return { file: writeZip(entries), name: `${safeName(project.title)}-备份-${date}.zip` };
}

export function restoreBackup(db: Db, zip: Buffer): { project_id: string; title: string } {
  let files: Map<string, Buffer>;
  try {
    files = readZip(zip);
  } catch (e) {
    throw new HttpError(422, `读不了这个文件：${e instanceof Error ? e.message : String(e)}`);
  }
  const json = files.get('backup.json');
  if (!json) throw new HttpError(422, '这不是 Story Writer 的项目备份（缺少 backup.json）');
  let b: BackupFile;
  try {
    b = JSON.parse(json.toString('utf8')) as BackupFile;
  } catch {
    throw new HttpError(422, '备份文件损坏（backup.json 不是有效的 JSON）');
  }
  if (b.format !== FORMAT || !b.tables?.projects?.length)
    throw new HttpError(422, '这不是 Story Writer 的项目备份');
  if (b.schema > db.schemaVersion)
    throw new HttpError(422, '这个备份来自更新版本的 Story Writer，请先更新程序再恢复');

  // 旧 ID → 新 ID
  const map = new Map<string, string>();
  for (const rows of Object.values(b.tables))
    for (const r of rows) {
      const id = r.id;
      if (typeof id === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id) && !map.has(id))
        map.set(id, newId());
    }
  const remap = (v: SQLInputValue): SQLInputValue =>
    typeof v === 'string' ? v.replace(ULID, (m) => map.get(m) ?? m) : v;

  const sqlite = db.sqlite;
  const newPid = map.get(b.project_id)!;
  // 同名项目已存在时加后缀，免得分不清
  const exists = sqlite.prepare('SELECT 1 FROM projects WHERE title = ?').get(b.title);
  const title = exists ? `${b.title}（恢复 ${now().slice(0, 10)}）` : b.title;

  const order = planTables(sqlite).map((p) => p.table);
  const known = (t: string) =>
    new Set(
      (sqlite.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name),
    );

  sqlite.exec('BEGIN');
  try {
    sqlite.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of order) {
      const rows = b.tables[t];
      if (!rows?.length) continue;
      const cols = known(t);
      for (const r of rows) {
        const keys = Object.keys(r).filter((k) => cols.has(k));
        const vals = keys.map((k) => remap(r[k]!));
        if (t === 'projects') vals[keys.indexOf('title')] = title;
        sqlite
          .prepare(
            `INSERT INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          )
          .run(...vals);
      }
    }
    sqlite.exec('COMMIT');
  } catch (e) {
    sqlite.exec('ROLLBACK');
    throw new HttpError(422, `恢复失败：${e instanceof Error ? e.message : String(e)}`);
  }

  // 图片：文件夹名是项目 ID，跟着换
  const dir = imagesDir(db);
  for (const rel of b.images ?? []) {
    const data = files.get(`images/${rel}`);
    if (!data) continue;
    const abs = path.join(dir, String(remap(rel)));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (!fs.existsSync(abs)) fs.writeFileSync(abs, data);
  }
  return { project_id: newPid, title };
}
