import type { DatabaseSync } from 'node:sqlite';
import type {
  AgendaEventDTO,
  AgendaItemDTO,
  AgendaStage,
  AgendaUpdate,
  MessageDTO,
  StageReadiness,
} from '@sw/shared';
import { agendaBlockSchema } from '@sw/shared';
import { newId, notFound, now, runTx } from '../db/util.ts';

interface AgendaRow {
  id: string;
  project_id: string;
  ref_no: number;
  stage: AgendaStage;
  checklist_key: string | null;
  required: number;
  title: string;
  detail: string;
  status: AgendaItemDTO['status'];
  resolution: string;
  source: AgendaItemDTO['source'];
  created_message_id: string | null;
  resolved_message_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

/** 构思阶段的必备项：都定下来（或作者选择跳过）就可以整理大纲 */
export const BRAINSTORM_CHECKLIST: { key: string; title: string; detail: string }[] = [
  {
    key: 'premise',
    title: '核心设定',
    detail: '故事的前提是什么：世界、关键规则、"如果……会怎样"。',
  },
  { key: 'protagonist', title: '主角', detail: '主角是谁，想要什么，缺什么。' },
  { key: 'conflict', title: '核心冲突', detail: '主要矛盾是什么，阻力或对手来自哪里。' },
  { key: 'tone', title: '类型与基调', detail: '什么类型的故事，希望读者读完是什么感受。' },
  { key: 'ending', title: '结局方向', detail: '大致往哪里收：可以只是一个倾向。' },
];

/** 已关闭（决定或跳过）的项不再"待定" */
const isClosed = (s: AgendaItemDTO['status']) => s !== 'open';

/**
 * 待办：harness 维护的"未定问题"清单。
 * 不依赖对话上下文记忆：未决问题和已定结论每次都注入上下文；
 * 模型通过 sw:agenda 登记新问题（直接加入）或提议结论（作者确认后才关闭）。
 */
export class AgendaRepo {
  constructor(private db: DatabaseSync) {}

  private toDTO(r: AgendaRow): AgendaItemDTO {
    return { ...r, required: !!r.required };
  }

  private nextRef(projectId: string): number {
    const r = this.db
      .prepare('SELECT COALESCE(MAX(ref_no), 0) AS n FROM agenda_items WHERE project_id = ?')
      .get(projectId) as { n: number };
    return r.n + 1;
  }

  private event(
    itemId: string,
    action: AgendaEventDTO['action'],
    note = '',
    messageId: string | null = null,
  ) {
    this.db
      .prepare(
        'INSERT INTO agenda_events (id, item_id, action, note, message_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(newId(), itemId, action, note, messageId, now());
  }

  private insert(
    projectId: string,
    f: {
      title: string;
      detail?: string;
      stage?: AgendaStage;
      checklist_key?: string | null;
      required?: boolean;
      source: AgendaItemDTO['source'];
      message_id?: string | null;
    },
  ): AgendaItemDTO {
    const id = newId();
    const t = now();
    this.db
      .prepare(
        `INSERT INTO agenda_items (id, project_id, ref_no, stage, checklist_key, required, title, detail,
          source, created_message_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        projectId,
        this.nextRef(projectId),
        f.stage ?? 'brainstorm',
        f.checklist_key ?? null,
        f.required ? 1 : 0,
        f.title,
        f.detail ?? '',
        f.source,
        f.message_id ?? null,
        t,
        t,
      );
    this.event(id, 'created', '', f.message_id ?? null);
    return this.get(projectId, id);
  }

  /** 第一次访问时补上构思必备项（老项目也适用）。必备项只能跳过，不能删除，所以不会被重复补。 */
  ensureDefaults(projectId: string) {
    const has = this.db
      .prepare(`SELECT 1 FROM agenda_items WHERE project_id = ? AND source = 'default' LIMIT 1`)
      .get(projectId);
    if (has) return;
    runTx(this.db, () => {
      for (const c of BRAINSTORM_CHECKLIST)
        this.insert(projectId, {
          title: c.title,
          detail: c.detail,
          checklist_key: c.key,
          required: true,
          source: 'default',
        });
    });
  }

  list(projectId: string): AgendaItemDTO[] {
    this.ensureDefaults(projectId);
    const rows = this.db
      .prepare('SELECT * FROM agenda_items WHERE project_id = ? ORDER BY ref_no')
      .all(projectId) as unknown as AgendaRow[];
    return rows.map((r) => this.toDTO(r));
  }

  get(projectId: string, id: string): AgendaItemDTO {
    const r = this.db
      .prepare('SELECT * FROM agenda_items WHERE id = ? AND project_id = ?')
      .get(id, projectId) as AgendaRow | undefined;
    return r ? this.toDTO(r) : notFound('待办');
  }

  byRef(projectId: string, refNo: number): AgendaItemDTO | null {
    const r = this.db
      .prepare('SELECT * FROM agenda_items WHERE project_id = ? AND ref_no = ?')
      .get(projectId, refNo) as AgendaRow | undefined;
    return r ? this.toDTO(r) : null;
  }

  create(
    projectId: string,
    input: { title: string; detail?: string; stage?: AgendaStage },
    source: AgendaItemDTO['source'] = 'manual',
    messageId: string | null = null,
  ): AgendaItemDTO {
    this.ensureDefaults(projectId);
    return this.insert(projectId, { ...input, source, message_id: messageId });
  }

  /** 修改；状态变化记入历史（决定 / 跳过 / 重新打开），文字修改记为 edited */
  update(
    projectId: string,
    id: string,
    patch: AgendaUpdate,
    messageId: string | null = null,
  ): AgendaItemDTO {
    const cur = this.get(projectId, id);
    const next = {
      title: patch.title ?? cur.title,
      detail: patch.detail ?? cur.detail,
      status: patch.status ?? cur.status,
      resolution: patch.resolution ?? cur.resolution,
    };
    const statusChanged = next.status !== cur.status;
    const t = now();
    let resolvedAt = cur.resolved_at;
    let resolvedMsg = cur.resolved_message_id;
    if (statusChanged) {
      resolvedAt = isClosed(next.status) ? t : null;
      resolvedMsg = isClosed(next.status) ? messageId : null;
    }
    this.db
      .prepare(
        `UPDATE agenda_items SET title=?, detail=?, status=?, resolution=?, resolved_at=?,
          resolved_message_id=?, updated_at=? WHERE id=?`,
      )
      .run(next.title, next.detail, next.status, next.resolution, resolvedAt, resolvedMsg, t, id);
    if (statusChanged) {
      const action =
        next.status === 'decided' ? 'decided' : next.status === 'dropped' ? 'dropped' : 'reopened';
      this.event(id, action, next.status === 'decided' ? next.resolution : '', messageId);
    } else if (
      next.title !== cur.title ||
      next.detail !== cur.detail ||
      next.resolution !== cur.resolution
    ) {
      this.event(
        id,
        'edited',
        next.resolution !== cur.resolution ? next.resolution : '',
        messageId,
      );
    }
    return this.get(projectId, id);
  }

  /** 普通问题可以删除；必备项只能跳过 */
  delete(projectId: string, id: string) {
    const cur = this.get(projectId, id);
    if (cur.source === 'default') {
      this.update(projectId, id, { status: 'dropped' });
      return;
    }
    this.db.prepare('DELETE FROM agenda_items WHERE id = ?').run(id);
  }

  events(projectId: string, id: string): AgendaEventDTO[] {
    this.get(projectId, id);
    return this.db
      .prepare('SELECT * FROM agenda_events WHERE item_id = ? ORDER BY created_at, id')
      .all(id) as unknown as AgendaEventDTO[];
  }

  readiness(projectId: string, items = this.list(projectId)): { brainstorm: StageReadiness } {
    const req = items.filter((i) => i.required && i.stage === 'brainstorm');
    const done = req.filter((i) => isClosed(i.status)).length;
    return {
      brainstorm: { done, total: req.length, ready: req.length > 0 && done === req.length },
    };
  }

  /**
   * 处理模型的 sw:agenda 块：新问题直接登记（同名的未决问题不重复）；
   * 结论返回给调用方变成待确认提议（只针对仍未决的项）。
   */
  applyBlock(
    projectId: string,
    messageId: string,
    value: unknown,
  ): { resolves: { item: AgendaItemDTO; resolution: string }[] } {
    const parsed = agendaBlockSchema.safeParse(value);
    if (!parsed.success) return { resolves: [] };
    const items = this.list(projectId);
    const openTitles = new Set(items.filter((i) => i.status === 'open').map((i) => i.title));
    for (const a of parsed.data.add.slice(0, 5)) {
      if (openTitles.has(a.title)) continue;
      openTitles.add(a.title);
      this.insert(projectId, {
        title: a.title,
        detail: a.detail,
        source: 'ai',
        message_id: messageId,
      });
    }
    const resolves: { item: AgendaItemDTO; resolution: string }[] = [];
    for (const r of parsed.data.resolve) {
      const item = Number.isFinite(r.ref) ? this.byRef(projectId, r.ref) : null;
      if (item && item.status === 'open') resolves.push({ item, resolution: r.resolution });
    }
    return { resolves };
  }

  /** 给消息附上它新登记的问题（用于对话渲染） */
  attach<T extends MessageDTO>(messages: T[]): T[] {
    const ids = messages.map((m) => m.id);
    if (!ids.length) return messages;
    const rows = this.db
      .prepare(
        `SELECT id, ref_no, title, created_message_id FROM agenda_items
         WHERE created_message_id IN (${ids.map(() => '?').join(',')}) ORDER BY ref_no`,
      )
      .all(...ids) as unknown as {
      id: string;
      ref_no: number;
      title: string;
      created_message_id: string;
    }[];
    const by = new Map<string, { id: string; ref_no: number; title: string }[]>();
    for (const r of rows) {
      const list = by.get(r.created_message_id) ?? [];
      list.push({ id: r.id, ref_no: r.ref_no, title: r.title });
      by.set(r.created_message_id, list);
    }
    return messages.map((m) => (by.has(m.id) ? { ...m, agenda_added: by.get(m.id) } : m));
  }
}
