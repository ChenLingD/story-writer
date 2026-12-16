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

/** 同时等作者回答的 AI 提问最多这么多；再多的先收到"写到时再定" */
const MAX_OPEN_ASKS = 3;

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
  {
    key: 'mainline',
    title: '主线走向',
    detail: '从开头到结局，中间经过哪几次大的转折。一两句话串起来就行。',
  },
];

/** 已关闭（决定或跳过）的项不再"待定" */
const isClosed = (s: AgendaItemDTO['status']) => s !== 'open';

/** 比较问题是否同名：忽略括号里的补充、标点和空格 */
const titleKey = (t: string) =>
  t
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/[\p{P}\s]/gu, '')
    .toLowerCase() || t;

/**
 * 待办：harness 维护的"未定问题"清单。
 * 不依赖对话上下文记忆：未决问题和已定结论每次都注入上下文；
 * 模型通过 sw:agenda 登记新问题，或关闭作者在对话里已经答过的问题（直接生效，可撤销）。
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
      stage: cur.required ? cur.stage : (patch.stage ?? cur.stage),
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
        `UPDATE agenda_items SET title=?, detail=?, stage=?, status=?, resolution=?, resolved_at=?,
          resolved_message_id=?, updated_at=? WHERE id=?`,
      )
      .run(
        next.title,
        next.detail,
        next.stage,
        next.status,
        next.resolution,
        resolvedAt,
        resolvedMsg,
        t,
        id,
      );
    if (statusChanged) {
      const action =
        next.status === 'decided' ? 'decided' : next.status === 'dropped' ? 'dropped' : 'reopened';
      this.event(id, action, isClosed(next.status) ? (patch.resolution ?? '') : '', messageId);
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
   * 处理模型的 sw:agenda 块：
   * - resolve / drop：直接关闭仍未决的项，记下是哪条消息关的（作者可撤销）。已关闭的项不动，
   *   免得模型换个说法覆盖作者自己写的结论。
   * - add：直接登记；和已有问题同名的不再登记，包括已经答过、已经搁置的。
   *   细节（level=detail），以及超过上限的问题，收到"写到时再定"（stage=writing），不催作者现在答。
   */
  applyBlock(projectId: string, messageId: string, value: unknown) {
    const parsed = agendaBlockSchema.safeParse(value);
    if (!parsed.success) return;
    const items = this.list(projectId);
    const known = new Set(items.map((i) => titleKey(i.title)));
    runTx(this.db, () => {
      const open = new Map(items.filter((i) => i.status === 'open').map((i) => [i.id, i]));
      const take = (r: { ref: number[]; title: string }) => {
        const hit = [...open.values()].filter((i) =>
          r.ref.length
            ? r.ref.includes(i.ref_no)
            : !!r.title && titleKey(i.title) === titleKey(r.title),
        );
        for (const i of hit) open.delete(i.id);
        return hit;
      };
      for (const r of parsed.data.resolve)
        for (const i of take(r))
          this.update(projectId, i.id, { status: 'decided', resolution: r.resolution }, messageId);
      for (const r of parsed.data.drop)
        for (const i of take(r))
          this.update(projectId, i.id, { status: 'dropped', resolution: r.reason }, messageId);
      let asking = [...open.values()].filter(
        (i) => i.source === 'ai' && i.stage !== 'writing',
      ).length;
      for (const a of parsed.data.add.slice(0, 5)) {
        const key = titleKey(a.title);
        if (known.has(key)) continue;
        known.add(key);
        const now = a.level === 'frame' && asking < MAX_OPEN_ASKS;
        if (now) asking++;
        this.insert(projectId, {
          title: a.title,
          detail: a.detail,
          stage: now ? 'brainstorm' : 'writing',
          source: 'ai',
          message_id: messageId,
        });
      }
    });
  }

  /** 给消息附上它登记和关闭的问题（用于对话渲染） */
  attach<T extends MessageDTO>(messages: T[]): T[] {
    const ids = messages.map((m) => m.id);
    if (!ids.length) return messages;
    const rows = this.db
      .prepare(
        `SELECT id, ref_no, title, stage, created_message_id FROM agenda_items
         WHERE created_message_id IN (${ids.map(() => '?').join(',')}) ORDER BY ref_no`,
      )
      .all(...ids) as unknown as {
      id: string;
      ref_no: number;
      title: string;
      stage: AgendaStage;
      created_message_id: string;
    }[];
    const by = new Map<string, NonNullable<MessageDTO['agenda_added']>>();
    for (const r of rows) {
      const list = by.get(r.created_message_id) ?? [];
      list.push({ id: r.id, ref_no: r.ref_no, title: r.title, later: r.stage === 'writing' });
      by.set(r.created_message_id, list);
    }
    // 旧消息里由作者点卡片确认的结论，已经有卡片显示，不再重复
    const closedRows = this.db
      .prepare(
        `SELECT id, ref_no, title, status, resolution, resolved_message_id AS mid FROM agenda_items a
         WHERE resolved_message_id IN (${ids.map(() => '?').join(',')}) AND status != 'open'
           AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.kind = 'agenda'
             AND p.target_id = a.id AND p.message_id = a.resolved_message_id)
         ORDER BY ref_no`,
      )
      .all(...ids) as unknown as (NonNullable<MessageDTO['agenda_closed']>[number] & {
      mid: string;
    })[];
    const closed = new Map<string, NonNullable<MessageDTO['agenda_closed']>>();
    for (const { mid, ...r } of closedRows) closed.set(mid, [...(closed.get(mid) ?? []), r]);
    return messages.map((m) =>
      by.has(m.id) || closed.has(m.id)
        ? { ...m, agenda_added: by.get(m.id), agenda_closed: closed.get(m.id) }
        : m,
    );
  }
}
