import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  BibleEntryDTO,
  BibleType,
  CharacterImageDTO,
  PortraitDTO,
  SectionDTO,
  SectionRevisionDTO,
  SectionUpdate,
  TemplateSection,
} from '@sw/shared';
import { keyMatches, sectionTemplateSchema } from '@sw/shared';
import { HttpError, newId, notFound, now, parseJson } from '../db/util.ts';
import type { BibleRepo } from './bible.ts';

/** 默认分段模板：人物有六段；其他类型默认不分段（用整段内容），作者可以在模板里加 */
export const DEFAULT_TEMPLATES: Partial<Record<BibleType, TemplateSection[]>> = {
  character: [
    s('appearance', '外貌', '脸、眼睛、发型、肤色、年龄感等看得见的特征'),
    s('body', '体态与穿着', '身材、姿态、习惯动作、常穿的衣服'),
    s('speech', '说话方式', '语气、用词习惯、口头禅、说话节奏'),
    s('personality', '性格', '性格特点、价值观、矛盾之处'),
    s('background', '背景', '出身、经历、现在的处境'),
    s('relations', '人际关系', '和其他人物的关系'),
  ],
};
function s(key: string, label: string, hint: string): TemplateSection {
  return { key, label, hint, inject: 'always', keywords: [], origin: 'default' };
}

/** 照片标签默认用来描述哪些分段（作者可以按张改） */
export const LABEL_SECTIONS: Record<CharacterImageDTO['label'], string[]> = {
  face: ['appearance'],
  full_body: ['body', 'appearance'],
  hands: ['appearance'],
  feet: ['appearance'],
  outfit: ['body'],
  hair: ['appearance'],
  custom: [],
};
export const IMAGE_LABEL_TEXT: Record<CharacterImageDTO['label'], string> = {
  face: '头像',
  full_body: '全身',
  hands: '手部',
  feet: '脚部',
  outfit: '服装',
  hair: '发型',
  custom: '自定义',
};

interface SectionRow {
  id: string;
  entry_id: string;
  key: string;
  label: string;
  content: string;
  order_index: number;
  custom: number;
  hidden: number;
  inject: SectionDTO['inject'];
  current_revision_id: string | null;
  pending_content: string | null;
  pending_source: string | null;
  pending_instruction: string | null;
  pending_note: string | null;
  pending_model: string | null;
  updated_at: string;
}

interface ImageRow {
  id: string;
  entry_id: string;
  file_name: string;
  mime: string;
  width: number | null;
  height: number | null;
  label: CharacterImageDTO['label'];
  custom_label: string;
  note: string;
  target_section_keys: string;
  order_index: number;
  created_at: string;
}

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
/** 连续手动编辑在这个时间内合并为一次修订，避免修订爆炸 */
const MANUAL_MERGE_MS = 10 * 60 * 1000;

/**
 * 人物画像（FR-18）：分段模板 + 条目分段 + 修订 + 参考照片。
 * 分段行在第一次写入时才创建；模板分段在条目里可以隐藏，条目也可以有自己的分段。
 */
export class PortraitRepo {
  constructor(
    private db: DatabaseSync,
    private bible: BibleRepo,
    private imagesDir: string,
  ) {}

  // ---------- 模板 ----------
  template(projectId: string, type: BibleType): TemplateSection[] {
    const r = this.db
      .prepare('SELECT sections FROM section_templates WHERE project_id=? AND entry_type=?')
      .get(projectId, type) as { sections: string } | undefined;
    if (!r) return DEFAULT_TEMPLATES[type] ?? [];
    return sectionTemplateSchema.catch([]).parse(parseJson(r.sections, []));
  }

  setTemplate(projectId: string, type: BibleType, input: unknown): TemplateSection[] {
    const sections = sectionTemplateSchema.parse(input);
    const keys = sections.map((x) => x.key);
    if (new Set(keys).size !== keys.length) throw new HttpError(422, '分段键不能重复');
    this.db
      .prepare(
        `INSERT INTO section_templates (project_id, entry_type, sections, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(project_id, entry_type) DO UPDATE SET sections=excluded.sections, updated_at=excluded.updated_at`,
      )
      .run(projectId, type, JSON.stringify(sections), now());
    return sections;
  }

  // ---------- 分段 ----------
  private rows(entryId: string): SectionRow[] {
    return this.db
      .prepare('SELECT * FROM bible_sections WHERE entry_id=? ORDER BY order_index, key')
      .all(entryId) as unknown as SectionRow[];
  }

  private revisionCount(sectionId: string): number {
    return (
      this.db
        .prepare('SELECT COUNT(*) AS n FROM section_revisions WHERE section_id=?')
        .get(sectionId) as { n: number }
    ).n;
  }

  /** 模板与条目分段合并后的完整分段列表（含隐藏的，界面决定怎么显示） */
  sections(projectId: string, entry: BibleEntryDTO): SectionDTO[] {
    const tpl = this.template(projectId, entry.type);
    const rows = new Map(this.rows(entry.id).map((r) => [r.key, r]));
    const out: SectionDTO[] = [];
    tpl.forEach((t, i) => {
      const r = rows.get(t.key);
      rows.delete(t.key);
      out.push(this.toDTO(r, { ...t, order: i }));
    });
    for (const r of rows.values()) {
      if (!r.custom) continue; // 模板里删掉的分段：保留数据但不显示
      out.push(
        this.toDTO(r, {
          key: r.key,
          label: r.label,
          hint: '',
          inject: 'always',
          keywords: [],
          origin: 'user',
          order: 1000 + r.order_index,
        }),
      );
    }
    return out;
  }

  private toDTO(r: SectionRow | undefined, t: TemplateSection & { order: number }): SectionDTO {
    const inject = r?.inject ?? 'inherit';
    return {
      key: t.key,
      label: r?.custom ? r.label : t.label,
      hint: t.hint,
      content: r?.content ?? '',
      order_index: t.order,
      custom: !!r?.custom,
      hidden: !!r?.hidden,
      inject,
      effective_inject: inject === 'inherit' ? t.inject : inject,
      keywords: t.keywords,
      pending:
        r?.pending_content != null
          ? {
              content: r.pending_content,
              source: r.pending_source ?? '',
              instruction: r.pending_instruction ?? '',
              note: r.pending_note ?? '',
              model: r.pending_model ?? null,
            }
          : null,
      revision_count: r ? this.revisionCount(r.id) : 0,
      updated_at: r?.updated_at ?? null,
    };
  }

  portrait(projectId: string, entryId: string): PortraitDTO {
    const entry = this.bible.get(projectId, entryId);
    return {
      entry_id: entryId,
      sections: this.sections(projectId, entry),
      images: this.images(projectId, entryId),
      legacy_content: entry.content,
    };
  }

  /** 拿到（必要时创建）分段行；key 必须在模板里或是条目自己的分段 */
  private ensureRow(projectId: string, entryId: string, key: string): SectionRow {
    const entry = this.bible.get(projectId, entryId);
    const existing = this.db
      .prepare('SELECT * FROM bible_sections WHERE entry_id=? AND key=?')
      .get(entryId, key) as SectionRow | undefined;
    if (existing) return existing;
    const tpl = this.template(projectId, entry.type);
    const i = tpl.findIndex((t) => t.key === key);
    if (i < 0) notFound('分段');
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO bible_sections (id, entry_id, key, label, order_index, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, entryId, key, tpl[i]!.label, i, now());
    return this.db
      .prepare('SELECT * FROM bible_sections WHERE id=?')
      .get(id) as unknown as SectionRow;
  }

  private addRevision(
    row: SectionRow,
    content: string,
    source: SectionRevisionDTO['source'],
    opts: { instruction?: string; model?: string | null } = {},
  ) {
    const t = now();
    // 连续手动编辑合并到上一条手动修订
    if (source === 'manual' && row.current_revision_id) {
      const cur = this.db
        .prepare('SELECT source, created_at FROM section_revisions WHERE id=?')
        .get(row.current_revision_id) as { source: string; created_at: string } | undefined;
      if (cur?.source === 'manual' && Date.now() - Date.parse(cur.created_at) < MANUAL_MERGE_MS) {
        this.db
          .prepare('UPDATE section_revisions SET content=? WHERE id=?')
          .run(content, row.current_revision_id);
        this.db
          .prepare('UPDATE bible_sections SET content=?, updated_at=? WHERE id=?')
          .run(content, t, row.id);
        return;
      }
    }
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO section_revisions (id, section_id, parent_revision_id, content, source, instruction, model, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        row.id,
        row.current_revision_id,
        content,
        source,
        opts.instruction ?? '',
        opts.model ?? null,
        t,
      );
    this.db
      .prepare(
        'UPDATE bible_sections SET content=?, current_revision_id=?, updated_at=? WHERE id=?',
      )
      .run(content, id, t, row.id);
  }

  updateSection(projectId: string, entryId: string, key: string, patch: SectionUpdate) {
    const row = this.ensureRow(projectId, entryId, key);
    if (patch.content !== undefined && patch.content !== row.content)
      this.addRevision(row, patch.content, 'manual');
    const sets: string[] = [];
    const vals: (string | number)[] = [];
    if (patch.label !== undefined && row.custom) {
      sets.push('label=?');
      vals.push(patch.label);
    }
    if (patch.hidden !== undefined) {
      sets.push('hidden=?');
      vals.push(patch.hidden ? 1 : 0);
    }
    if (patch.inject !== undefined) {
      sets.push('inject=?');
      vals.push(patch.inject);
    }
    if (patch.order_index !== undefined) {
      sets.push('order_index=?');
      vals.push(patch.order_index);
    }
    if (sets.length)
      this.db
        .prepare(`UPDATE bible_sections SET ${sets.join(', ')}, updated_at=? WHERE id=?`)
        .run(...vals, now(), row.id);
    return this.portrait(projectId, entryId);
  }

  addCustomSection(projectId: string, entryId: string, label: string): PortraitDTO {
    this.bible.get(projectId, entryId);
    const key = `c_${newId().slice(-8).toLowerCase()}`;
    const max = this.db
      .prepare('SELECT COALESCE(MAX(order_index), 0) AS n FROM bible_sections WHERE entry_id=?')
      .get(entryId) as { n: number };
    this.db
      .prepare(
        `INSERT INTO bible_sections (id, entry_id, key, label, order_index, custom, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(newId(), entryId, key, label.trim() || '新分段', max.n + 1, now());
    return this.portrait(projectId, entryId);
  }

  /** 条目自己的分段：删除；模板分段：在这个条目里隐藏 */
  removeSection(projectId: string, entryId: string, key: string): PortraitDTO {
    const row = this.ensureRow(projectId, entryId, key);
    if (row.custom) this.db.prepare('DELETE FROM bible_sections WHERE id=?').run(row.id);
    else this.db.prepare('UPDATE bible_sections SET hidden=1 WHERE id=?').run(row.id);
    return this.portrait(projectId, entryId);
  }

  /**
   * 写入 AI 结果：原本为空的分段直接写入（产生修订），有内容的作为待确认结果。
   * forcePending=true（Polish）时一律待确认。
   */
  applyAi(
    projectId: string,
    entryId: string,
    results: Record<string, string>,
    source: 'ai_describe' | 'ai_polish' | 'ai_split',
    opts: {
      instruction?: string;
      model?: string;
      forcePending?: boolean;
      notes?: Record<string, string>;
    },
  ): { filled: string[]; pending: string[] } {
    const filled: string[] = [];
    const pending: string[] = [];
    const entry = this.bible.get(projectId, entryId);
    const known = new Set(this.sections(projectId, entry).map((x) => x.key));
    for (const [key, raw] of Object.entries(results)) {
      const content = String(raw ?? '').trim();
      if (!content || !known.has(key)) continue;
      const row = this.ensureRow(projectId, entryId, key);
      if (!opts.forcePending && !row.content.trim()) {
        this.addRevision(row, content, source, {
          instruction: opts.instruction,
          model: opts.model,
        });
        this.clearPending(row.id);
        filled.push(key);
      } else {
        this.db
          .prepare(
            'UPDATE bible_sections SET pending_content=?, pending_source=?, pending_instruction=?, pending_note=?, pending_model=?, updated_at=? WHERE id=?',
          )
          .run(
            content,
            source,
            opts.instruction ?? '',
            opts.notes?.[key] ?? null,
            opts.model ?? null,
            now(),
            row.id,
          );
        pending.push(key);
      }
    }
    return { filled, pending };
  }

  private clearPending(sectionId: string) {
    this.db
      .prepare(
        'UPDATE bible_sections SET pending_content=NULL, pending_source=NULL, pending_instruction=NULL, pending_note=NULL, pending_model=NULL WHERE id=?',
      )
      .run(sectionId);
  }

  /** 接受待确认结果（可以先在 diff 上改过） */
  acceptPending(projectId: string, entryId: string, key: string, edited?: string): PortraitDTO {
    const row = this.ensureRow(projectId, entryId, key);
    if (row.pending_content == null) throw new HttpError(409, '这个分段没有待确认的内容');
    const source = (row.pending_source ?? 'ai_polish') as SectionRevisionDTO['source'];
    this.addRevision(row, edited ?? row.pending_content, source, {
      instruction: row.pending_instruction ?? '',
      model: row.pending_model,
    });
    this.clearPending(row.id);
    return this.portrait(projectId, entryId);
  }

  rejectPending(projectId: string, entryId: string, key: string): PortraitDTO {
    const row = this.ensureRow(projectId, entryId, key);
    this.clearPending(row.id);
    return this.portrait(projectId, entryId);
  }

  revisions(projectId: string, entryId: string, key: string): SectionRevisionDTO[] {
    const row = this.ensureRow(projectId, entryId, key);
    const rows = this.db
      .prepare(
        'SELECT * FROM section_revisions WHERE section_id=? ORDER BY created_at DESC, id DESC',
      )
      .all(row.id) as unknown as Omit<SectionRevisionDTO, 'current'>[];
    return rows.map((r) => ({ ...r, current: r.id === row.current_revision_id }));
  }

  restore(projectId: string, entryId: string, key: string, revisionId: string): PortraitDTO {
    const row = this.ensureRow(projectId, entryId, key);
    const rev = this.db
      .prepare('SELECT content FROM section_revisions WHERE id=? AND section_id=?')
      .get(revisionId, row.id) as { content: string } | undefined;
    if (!rev) notFound('修订');
    this.addRevision(row, rev.content, 'restore');
    return this.portrait(projectId, entryId);
  }

  /** 导入时直接写入分段（如角色卡的 personality / scenario） */
  importSections(projectId: string, entryId: string, values: Record<string, string>) {
    for (const [key, content] of Object.entries(values)) {
      if (!content.trim()) continue;
      try {
        this.addRevision(this.ensureRow(projectId, entryId, key), content.trim(), 'import');
      } catch {
        /* 模板里没有这个分段：跳过 */
      }
    }
  }

  // ---------- 照片 ----------
  private imageDTO(r: ImageRow): CharacterImageDTO {
    return {
      id: r.id,
      entry_id: r.entry_id,
      mime: r.mime,
      width: r.width,
      height: r.height,
      label: r.label,
      custom_label: r.custom_label,
      note: r.note,
      target_section_keys: parseJson<string[]>(r.target_section_keys, []),
      order_index: r.order_index,
      url: `/api/images/${r.id}`,
    };
  }

  images(projectId: string, entryId: string): CharacterImageDTO[] {
    this.bible.get(projectId, entryId);
    return (
      this.db
        .prepare('SELECT * FROM character_images WHERE entry_id=? ORDER BY order_index, created_at')
        .all(entryId) as unknown as ImageRow[]
    ).map((r) => this.imageDTO(r));
  }

  addImage(
    projectId: string,
    entryId: string,
    file: {
      bytes: Uint8Array;
      mime: string;
      width?: number | null;
      height?: number | null;
      label?: CharacterImageDTO['label'];
    },
  ): CharacterImageDTO {
    this.bible.get(projectId, entryId);
    const ext = MIME_EXT[file.mime];
    if (!ext) throw new HttpError(422, '只支持 PNG、JPEG、WebP、GIF 图片');
    if (file.bytes.length > 20 * 1024 * 1024) throw new HttpError(422, '图片太大（超过 20MB）');
    const hash = crypto.createHash('sha256').update(file.bytes).digest('hex');
    const rel = path.join(projectId, `${hash}.${ext}`);
    const abs = path.join(this.imagesDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (!fs.existsSync(abs)) fs.writeFileSync(abs, file.bytes);
    const label = file.label ?? 'face';
    const max = this.db
      .prepare('SELECT COALESCE(MAX(order_index), -1) AS n FROM character_images WHERE entry_id=?')
      .get(entryId) as { n: number };
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO character_images (id, entry_id, file_name, mime, width, height, label, target_section_keys, order_index, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        entryId,
        rel,
        file.mime,
        file.width ?? null,
        file.height ?? null,
        label,
        JSON.stringify(LABEL_SECTIONS[label]),
        max.n + 1,
        now(),
      );
    return this.image(id);
  }

  image(id: string): CharacterImageDTO {
    const r = this.db.prepare('SELECT * FROM character_images WHERE id=?').get(id) as
      ImageRow | undefined;
    return r ? this.imageDTO(r) : notFound('图片');
  }

  updateImage(
    projectId: string,
    id: string,
    patch: Partial<
      Pick<
        CharacterImageDTO,
        'label' | 'custom_label' | 'note' | 'target_section_keys' | 'order_index'
      >
    >,
  ): CharacterImageDTO {
    const cur = this.image(id);
    this.bible.get(projectId, cur.entry_id);
    // 换标签且没手动指定分段时，跟着换默认对应关系
    const targets =
      patch.target_section_keys ??
      (patch.label && patch.label !== cur.label ? LABEL_SECTIONS[patch.label] : undefined) ??
      cur.target_section_keys;
    this.db
      .prepare(
        'UPDATE character_images SET label=?, custom_label=?, note=?, target_section_keys=?, order_index=? WHERE id=?',
      )
      .run(
        patch.label ?? cur.label,
        patch.custom_label ?? cur.custom_label,
        patch.note ?? cur.note,
        JSON.stringify(targets),
        patch.order_index ?? cur.order_index,
        id,
      );
    return this.image(id);
  }

  deleteImage(projectId: string, id: string) {
    const r = this.db.prepare('SELECT * FROM character_images WHERE id=?').get(id) as
      ImageRow | undefined;
    if (!r) notFound('图片');
    this.bible.get(projectId, r.entry_id);
    this.db.prepare('DELETE FROM character_images WHERE id=?').run(id);
    // 同一文件没有其他引用时删除
    const other = this.db
      .prepare('SELECT 1 FROM character_images WHERE file_name=? LIMIT 1')
      .get(r.file_name);
    if (!other) fs.rmSync(path.join(this.imagesDir, r.file_name), { force: true });
  }

  /** 读取图片字节（只在本地读，发送给模型时才转 base64） */
  readImage(id: string): { bytes: Buffer; mime: string; row: CharacterImageDTO } {
    const r = this.db.prepare('SELECT * FROM character_images WHERE id=?').get(id) as
      ImageRow | undefined;
    if (!r) notFound('图片');
    const abs = path.join(this.imagesDir, r.file_name);
    if (!fs.existsSync(abs)) notFound('图片文件');
    return { bytes: fs.readFileSync(abs), mime: r.mime, row: this.imageDTO(r) };
  }

  // ---------- 上下文 ----------
  /**
   * 条目发给模型的文字：有分段内容时按分段拼接（遵守注入设置），否则用整段内容。
   * on_keyword 分段需要扫描文本里出现它自己的关键词。
   */
  compose(
    projectId: string,
    entry: BibleEntryDTO,
    scanText: string,
  ): { text: string; used: string[]; skipped: string[] } {
    const sections = this.sections(projectId, entry).filter((x) => !x.hidden && x.content.trim());
    if (!sections.length) return { text: entry.content.trim(), used: [], skipped: [] };
    const used: string[] = [];
    const skipped: string[] = [];
    const parts: string[] = [];
    for (const x of sections) {
      const on =
        x.effective_inject === 'always' ||
        (x.effective_inject === 'on_keyword' && x.keywords.some((k) => keyMatches(k, scanText)));
      if (!on) {
        skipped.push(x.label);
        continue;
      }
      used.push(x.label);
      parts.push(`【${x.label}】${x.content.trim()}`);
    }
    if (entry.content.trim()) parts.push(`【其他】${entry.content.trim()}`);
    return { text: parts.join('\n'), used, skipped };
  }
}
