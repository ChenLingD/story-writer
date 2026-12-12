import type { DatabaseSync } from 'node:sqlite';
import type { MessageDTO, ProposalDTO, ProposalItem } from '@sw/shared';
import { normalizeBibleType, proposalItemSchema } from '@sw/shared';
import { HttpError, newId, notFound, now, parseJson } from '../db/util.ts';
import type { BibleRepo } from './bible.ts';

interface ProposalRow {
  id: string;
  project_id: string;
  message_id: string | null;
  op: ProposalDTO['op'];
  kind: string;
  target_id: string | null;
  payload: string;
  reason: string;
  status: ProposalDTO['status'];
  created_at: string;
}

const BIBLE_FIELDS = [
  'type',
  'name',
  'keys',
  'secondary_keys',
  'content',
  'constant',
  'priority',
  'enabled',
  'notes',
] as const;

const asList = (v: unknown): string[] | undefined =>
  Array.isArray(v)
    ? v.map(String).filter(Boolean)
    : typeof v === 'string' && v
      ? v
          .split(/[,，、]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

/** 把模型给的 data 整理成设定条目字段（只保留认识的字段） */
/** 代词和泛称做关键词会让条目在几乎每段正文里都命中，直接去掉 */
const GENERIC_KEYS = new Set(
  '她 他 它 我 你 您 他们 她们 它们 我们 你们 自己 人 公司 部门 房间 家 这里 那里'.split(' '),
);

function bibleData(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of BIBLE_FIELDS) if (data[f] !== undefined) out[f] = data[f];
  if (out.type !== undefined) out.type = normalizeBibleType(out.type);
  if (out.keys !== undefined)
    out.keys = (asList(out.keys) ?? []).filter((k) => !GENERIC_KEYS.has(k.trim()));
  if (out.secondary_keys !== undefined) out.secondary_keys = asList(out.secondary_keys) ?? [];
  if (typeof out.content !== 'string' && out.content !== undefined)
    out.content = JSON.stringify(out.content);
  if (out.name !== undefined) out.name = String(out.name).trim();
  return out;
}

/**
 * 提议（PRD FR-5）：模型以 sw:proposals 提出变更，用户逐条接受 / 修改 / 拒绝。
 * 接受前不会写入任何设定。
 */
export class ProposalRepo {
  constructor(
    private db: DatabaseSync,
    private bible: BibleRepo,
  ) {}

  private insert(
    p: Omit<ProposalRow, 'id' | 'status' | 'created_at' | 'payload'> & { payload: object },
  ): string {
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO proposals (id, project_id, message_id, op, kind, target_id, payload, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        id,
        p.project_id,
        p.message_id,
        p.op,
        p.kind,
        p.target_id,
        JSON.stringify(p.payload),
        p.reason,
        now(),
      );
    return id;
  }

  /** 解析 sw:proposals 块的值并入库；返回创建的数量 */
  createFromBlock(projectId: string, messageId: string, value: unknown): number {
    const items = (Array.isArray(value) ? value : [value])
      .map((v) => proposalItemSchema.safeParse(v))
      .filter((r) => r.success)
      .map((r) => r.data as ProposalItem)
      .map((it) => {
        // 括号漏写修复后，reason 可能落进了 data 里
        if (!it.reason && typeof it.data.reason === 'string') {
          const { reason, ...data } = it.data;
          return { ...it, reason: reason as string, data };
        }
        return it;
      });
    let n = 0;
    for (const it of items) {
      if (it.kind === 'bible' || it.kind === 'setting' || it.kind === 'character') {
        const data = bibleData(it.data);
        if (it.kind === 'character' && !data.type) data.type = 'character';
        const targetName = it.targetName ?? (typeof data.name === 'string' ? data.name : '');
        const target = targetName ? this.bible.findByName(projectId, targetName) : null;
        let op = it.op;
        if (op === 'add' && target) op = 'update';
        if (op === 'update' && !target) op = 'add';
        if (op === 'delete' && !target) continue;
        if (op === 'add') {
          if (!data.name) continue;
          if (!data.keys || !(data.keys as string[]).length) data.keys = [data.name];
        }
        this.insert({
          project_id: projectId,
          message_id: messageId,
          op,
          kind: 'bible',
          target_id: target?.id ?? null,
          payload: data,
          reason: it.reason,
        });
      } else {
        // 其他种类（大纲、伏笔……）在后续里程碑支持自动应用；先保存下来给用户看
        this.insert({
          project_id: projectId,
          message_id: messageId,
          op: it.op,
          kind: it.kind,
          target_id: null,
          payload: it.data,
          reason: it.reason,
        });
      }
      n++;
    }
    return n;
  }

  /**
   * 对话中提议的正文修改（M4，sw:revision 块）：每处局部修改一张卡片；整章改写一张卡片。
   * 返回创建的数量。原文找不到的修改仍然创建（卡片上会提示），由作者决定。
   */
  createChapterEdits(
    projectId: string,
    messageId: string,
    chapterId: string,
    value: unknown,
  ): number {
    if (!value || typeof value !== 'object') return 0;
    const v = value as Record<string, unknown>;
    const s = (x: unknown) => (typeof x === 'string' ? x : '');
    if (s(v.rewrite).trim()) {
      this.insert({
        project_id: projectId,
        message_id: messageId,
        op: 'update',
        kind: 'chapter_edit',
        target_id: chapterId,
        payload: { chapter_id: chapterId, rewrite: s(v.rewrite).trim(), note: s(v.note) },
        reason: s(v.note),
      });
      return 1;
    }
    let n = 0;
    for (const e of Array.isArray(v.edits) ? v.edits : []) {
      if (!e || typeof e !== 'object') continue;
      const ed = e as Record<string, unknown>;
      const quote = s(ed.quote)
        .trim()
        .replace(/^\[第\d+段\]\s*/, '');
      if (!quote || s(ed.replacement) === quote) continue;
      this.insert({
        project_id: projectId,
        message_id: messageId,
        op: 'update',
        kind: 'chapter_edit',
        target_id: chapterId,
        payload: { chapter_id: chapterId, quote, replacement: s(ed.replacement), note: s(ed.note) },
        reason: s(ed.note),
      });
      n++;
    }
    return n;
  }

  /** 某条消息里还没处理的正文修改 */
  pendingEdits(projectId: string, messageId: string): ProposalDTO[] {
    return this.listPending(projectId).filter(
      (p) => p.kind === 'chapter_edit' && p.message_id === messageId,
    );
  }

  /** 定稿建议卡片（FR-7：chat 中表达"可以写下一章了"） */
  createFinalizeSuggestion(
    projectId: string,
    messageId: string,
    chapterId: string,
    chapterLabel: string,
  ) {
    this.insert({
      project_id: projectId,
      message_id: messageId,
      op: 'update',
      kind: 'chapter_final',
      target_id: chapterId,
      payload: { chapter_label: chapterLabel },
      reason: '',
    });
  }

  /** "改好了"：前文有还没检查的修改时，提议检查对后文的影响（FR-9a） */
  createImpactSuggestion(
    projectId: string,
    messageId: string,
    chapterId: string,
    chapterLabel: string,
  ) {
    this.insert({
      project_id: projectId,
      message_id: messageId,
      op: 'update',
      kind: 'impact_check',
      target_id: chapterId,
      payload: { chapter_label: chapterLabel },
      reason: '',
    });
  }

  /**
   * 模型认为某个待定问题已经有结论：作者确认后才关闭。
   * 同一问题已有待确认的结论提议时不再重复创建。
   */
  createAgendaResolve(
    projectId: string,
    messageId: string,
    item: { id: string; ref_no: number; title: string },
    resolution: string,
  ): boolean {
    const dup = this.db
      .prepare(
        `SELECT 1 FROM proposals WHERE project_id=? AND kind='agenda' AND target_id=? AND status='pending'`,
      )
      .get(projectId, item.id);
    if (dup) return false;
    this.insert({
      project_id: projectId,
      message_id: messageId,
      op: 'update',
      kind: 'agenda',
      target_id: item.id,
      payload: { ref_no: item.ref_no, title: item.title, resolution },
      reason: '',
    });
    return true;
  }

  /** 所有待确认的提议（汇总到待办） */
  listPending(projectId: string): ProposalDTO[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM proposals WHERE project_id=? AND status='pending' ORDER BY created_at, id`,
      )
      .all(projectId) as unknown as ProposalRow[];
    return rows.map((r) => this.toDTO(r));
  }

  get(projectId: string, id: string): ProposalDTO {
    const r = this.db
      .prepare('SELECT * FROM proposals WHERE id = ? AND project_id = ?')
      .get(id, projectId) as ProposalRow | undefined;
    return r ? this.toDTO(r) : notFound('提议');
  }

  private toDTO(r: ProposalRow): ProposalDTO {
    let target = null;
    if (r.kind === 'bible' && r.target_id) {
      try {
        target = this.bible.get(r.project_id, r.target_id);
      } catch {
        target = null;
      }
    }
    return {
      id: r.id,
      message_id: r.message_id,
      op: r.op,
      kind: r.kind,
      target_id: r.target_id,
      payload: parseJson<Record<string, unknown>>(r.payload, {}),
      reason: r.reason,
      status: r.status,
      target,
      created_at: r.created_at,
    };
  }

  /** 给消息附上提议（用于对话渲染） */
  attach<T extends MessageDTO>(messages: T[]): T[] {
    const ids = messages.map((m) => m.id);
    if (!ids.length) return messages;
    const rows = this.db
      .prepare(
        `SELECT * FROM proposals WHERE message_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at, id`,
      )
      .all(...ids) as unknown as ProposalRow[];
    const by = new Map<string, ProposalDTO[]>();
    for (const r of rows) {
      const list = by.get(r.message_id!) ?? [];
      list.push(this.toDTO(r));
      by.set(r.message_id!, list);
    }
    return messages.map((m) => (by.has(m.id) ? { ...m, proposals: by.get(m.id) } : m));
  }

  setPayload(id: string, payload: object) {
    this.db.prepare('UPDATE proposals SET payload=? WHERE id=?').run(JSON.stringify(payload), id);
  }

  setStatus(id: string, status: ProposalDTO['status']) {
    this.db
      .prepare('UPDATE proposals SET status=?, resolved_at=? WHERE id=?')
      .run(status, now(), id);
  }

  /** 接受：可传入用户修改后的 payload。chapter_final 由调用方处理（需要调用模型）。 */
  acceptBible(projectId: string, id: string, override?: Record<string, unknown>): ProposalDTO {
    const p = this.get(projectId, id);
    if (p.status !== 'pending') throw new HttpError(409, '这条提议已经处理过了');
    if (p.kind !== 'bible') throw new HttpError(422, `暂不支持自动应用「${p.kind}」类提议`);
    const data = override ? bibleData(override) : p.payload;
    if (p.op === 'add') {
      const created = this.bible.create(projectId, { ...data, source: 'ai' });
      // 记下新条目，方便卡片上"查看"
      this.db.prepare('UPDATE proposals SET target_id=? WHERE id=?').run(created.id, id);
    } else if (p.op === 'update') {
      if (!p.target_id || !p.target) throw new HttpError(409, '要修改的条目已不存在');
      this.bible.update(projectId, p.target_id, data);
    } else {
      if (p.target_id && p.target) this.bible.delete(projectId, p.target_id);
    }
    if (override)
      this.db.prepare('UPDATE proposals SET payload=? WHERE id=?').run(JSON.stringify(data), id);
    this.setStatus(id, 'accepted');
    return this.get(projectId, id);
  }

  /** 同一章节的其他待处理定稿建议一并标记（避免重复卡片） */
  resolveFinalizeFor(projectId: string, chapterId: string, status: ProposalDTO['status']) {
    this.db
      .prepare(
        `UPDATE proposals SET status=?, resolved_at=? WHERE project_id=? AND kind='chapter_final' AND target_id=? AND status='pending'`,
      )
      .run(status, now(), projectId, chapterId);
  }
}
