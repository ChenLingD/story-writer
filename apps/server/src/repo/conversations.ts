import type { DatabaseSync } from 'node:sqlite';
import type { ConversationDTO, MessageDTO, WorkMode } from '@sw/shared';
import { newId, notFound, now, parseJson } from '../db/util.ts';

interface MessageRow {
  id: string;
  conversation_id: string;
  parent_id: string | null;
  role: MessageDTO['role'];
  mode: WorkMode;
  content: string;
  parsed: string | null;
  target: string | null;
  model: string | null;
  status: MessageDTO['status'];
  created_at: string;
}

export class ConversationRepo {
  constructor(private db: DatabaseSync) {}

  forProject(projectId: string, branchId: string): string {
    const r = this.db
      .prepare(
        'SELECT id FROM conversations WHERE project_id = ? AND branch_id = ? ORDER BY created_at LIMIT 1',
      )
      .get(projectId, branchId) as { id: string } | undefined;
    if (r) return r.id;
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO conversations (id, project_id, branch_id, title, created_at) VALUES (?, ?, ?, '主对话', ?)`,
      )
      .run(id, projectId, branchId, now());
    return id;
  }

  /**
   * 新故事线的对话：复制当前对话正在看的那条路径（不复制其他分支），
   * 让新线上继续聊时还记得之前讨论过什么。
   */
  copyActivePath(fromConversationId: string, projectId: string, branchId: string): string {
    const from = this.convRow(fromConversationId);
    const path = this.pathTo(from.active_leaf_id);
    const convId = newId();
    this.db
      .prepare(
        `INSERT INTO conversations (id, project_id, branch_id, title, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(convId, projectId, branchId, from.title, now());
    let parent: string | null = null;
    for (const m of path) {
      const id = newId();
      this.db
        .prepare(
          `INSERT INTO messages (id, conversation_id, parent_id, role, mode, content, parsed, target, context_snapshot_id, model, token_usage, status, created_at)
           SELECT ?, ?, ?, role, mode, content, parsed, target, context_snapshot_id, model, token_usage, status, created_at
           FROM messages WHERE id = ?`,
        )
        .run(id, convId, parent, m.id);
      parent = id;
    }
    this.setActiveLeaf(convId, parent);
    return convId;
  }

  private convRow(id: string) {
    const r = this.db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as
      { id: string; project_id: string; title: string; active_leaf_id: string | null } | undefined;
    return r ?? notFound('对话');
  }

  projectOf(conversationId: string): string {
    return this.convRow(conversationId).project_id;
  }

  private msgRow(id: string): MessageRow {
    const r = this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as
      MessageRow | undefined;
    return r ?? notFound('消息');
  }

  private siblings(m: MessageRow): string[] {
    const rows = (
      m.parent_id
        ? this.db
            .prepare(
              'SELECT id FROM messages WHERE conversation_id = ? AND parent_id = ? ORDER BY created_at, id',
            )
            .all(m.conversation_id, m.parent_id)
        : this.db
            .prepare(
              'SELECT id FROM messages WHERE conversation_id = ? AND parent_id IS NULL ORDER BY created_at, id',
            )
            .all(m.conversation_id)
    ) as { id: string }[];
    return rows.map((r) => r.id);
  }

  toDTO(m: MessageRow): MessageDTO {
    return {
      id: m.id,
      parent_id: m.parent_id,
      role: m.role,
      mode: m.mode,
      content: m.content,
      parsed: parseJson(m.parsed, null),
      target: parseJson(m.target, null),
      model: m.model,
      status: m.status,
      created_at: m.created_at,
      sibling_ids: this.siblings(m),
    };
  }

  message(id: string): MessageDTO {
    return this.toDTO(this.msgRow(id));
  }

  /** 从根到 leaf 的路径 */
  pathTo(leafId: string | null): MessageRow[] {
    const path: MessageRow[] = [];
    let cur = leafId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const m = this.msgRow(cur);
      path.unshift(m);
      cur = m.parent_id;
    }
    return path;
  }

  get(id: string): ConversationDTO {
    const c = this.convRow(id);
    return {
      id: c.id,
      title: c.title,
      active_leaf_id: c.active_leaf_id,
      path: this.pathTo(c.active_leaf_id).map((m) => this.toDTO(m)),
    };
  }

  activeLeaf(id: string): string | null {
    return this.convRow(id).active_leaf_id;
  }

  setActiveLeaf(conversationId: string, messageId: string | null) {
    this.db
      .prepare('UPDATE conversations SET active_leaf_id=? WHERE id=?')
      .run(messageId, conversationId);
  }

  /** 切换到某条消息所在的分支：沿最新的子消息一路走到叶子 */
  switchTo(conversationId: string, messageId: string): ConversationDTO {
    const m = this.msgRow(messageId);
    if (m.conversation_id !== conversationId) notFound('消息');
    let leaf = m.id;
    for (;;) {
      const child = this.db
        .prepare(
          'SELECT id FROM messages WHERE parent_id = ? ORDER BY created_at DESC, id DESC LIMIT 1',
        )
        .get(leaf) as { id: string } | undefined;
      if (!child) break;
      leaf = child.id;
    }
    this.setActiveLeaf(conversationId, leaf);
    return this.get(conversationId);
  }

  insert(m: {
    conversation_id: string;
    parent_id: string | null;
    role: MessageDTO['role'];
    mode: WorkMode;
    content: string;
    target?: object | null;
    model?: string | null;
    status?: MessageDTO['status'];
  }): string {
    const id = newId();
    this.db
      .prepare(
        `INSERT INTO messages (id, conversation_id, parent_id, role, mode, content, target, model, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        m.conversation_id,
        m.parent_id,
        m.role,
        m.mode,
        m.content,
        m.target ? JSON.stringify(m.target) : null,
        m.model ?? null,
        m.status ?? 'done',
        now(),
      );
    return id;
  }

  finish(
    id: string,
    fields: {
      content: string;
      parsed?: object | null;
      status: MessageDTO['status'];
      context_snapshot_id?: string | null;
      token_usage?: object | null;
    },
  ) {
    this.db
      .prepare(
        'UPDATE messages SET content=?, parsed=?, status=?, context_snapshot_id=?, token_usage=? WHERE id=?',
      )
      .run(
        fields.content,
        fields.parsed ? JSON.stringify(fields.parsed) : null,
        fields.status,
        fields.context_snapshot_id ?? null,
        fields.token_usage ? JSON.stringify(fields.token_usage) : null,
        id,
      );
  }

  /** 服务启动时：上次没写完就中断的回复不可能再继续，标成失败并写明原因 */
  recoverInterrupted(): number {
    const error =
      '生成到一半时，Story Writer 的服务重启或关闭了，这次回复没有完成。点“重新生成”再试一次。';
    return Number(
      this.db
        .prepare(`UPDATE messages SET status='error', parsed=? WHERE status='streaming'`)
        .run(JSON.stringify({ text: '', blocks: [], error })).changes,
    );
  }

  projectOfMessage(messageId: string): string {
    return this.projectOf(this.msgRow(messageId).conversation_id);
  }

  /** 用新版解析器重新解析后更新（不改内容和状态） */
  setParsed(id: string, parsed: object | null) {
    this.db
      .prepare('UPDATE messages SET parsed=? WHERE id=?')
      .run(parsed ? JSON.stringify(parsed) : null, id);
  }

  saveSnapshot(segments: object[], totalTokens: number): string {
    const id = newId();
    this.db
      .prepare(
        'INSERT INTO context_snapshots (id, segments, total_tokens, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(id, JSON.stringify(segments), totalTokens, now());
    return id;
  }

  snapshot(id: string) {
    const r = this.db.prepare('SELECT * FROM context_snapshots WHERE id = ?').get(id) as
      { segments: string; total_tokens: number } | undefined;
    if (!r) notFound('上下文快照');
    return { segments: parseJson(r.segments, []), total_tokens: r.total_tokens };
  }

  snapshotIdOf(messageId: string): string | null {
    const r = this.db
      .prepare('SELECT context_snapshot_id FROM messages WHERE id=?')
      .get(messageId) as { context_snapshot_id: string | null } | undefined;
    return r?.context_snapshot_id ?? null;
  }
}
