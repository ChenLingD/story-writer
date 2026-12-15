import type { DatabaseSync } from 'node:sqlite';
import type { CustomTemplateDTO, WorkMode } from '@sw/shared';
import { customTemplateInputSchema } from '@sw/shared';
import { newId, notFound, now, presentOnly } from '../db/util.ts';

type Row = Omit<CustomTemplateDTO, 'enabled'> & { enabled: number };
const toDTO = (r: Row): CustomTemplateDTO => ({ ...r, enabled: r.enabled === 1 });

/** 作者自己写的模板：内容作为附加要求接在对应任务的指令后面 */
export class TemplateRepo {
  constructor(private db: DatabaseSync) {}

  list(): CustomTemplateDTO[] {
    return (
      this.db
        .prepare('SELECT * FROM custom_templates ORDER BY created_at')
        .all() as unknown as Row[]
    ).map(toDTO);
  }

  get(id: string): CustomTemplateDTO {
    const r = this.db.prepare('SELECT * FROM custom_templates WHERE id = ?').get(id) as
      Row | undefined;
    return r ? toDTO(r) : notFound('模板');
  }

  create(input: unknown): CustomTemplateDTO {
    const t = customTemplateInputSchema.parse(input);
    const id = newId();
    const at = now();
    this.db
      .prepare(
        `INSERT INTO custom_templates (id, project_id, name, mode, usage, content, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, t.project_id, t.name, t.mode, t.usage, t.content, t.enabled ? 1 : 0, at, at);
    return this.get(id);
  }

  update(id: string, input: unknown): CustomTemplateDTO {
    const cur = this.get(id);
    const t = { ...cur, ...presentOnly(customTemplateInputSchema.partial().parse(input), input) };
    this.db
      .prepare(
        'UPDATE custom_templates SET project_id=?, name=?, mode=?, usage=?, content=?, enabled=?, updated_at=? WHERE id=?',
      )
      .run(t.project_id, t.name, t.mode, t.usage, t.content, t.enabled ? 1 : 0, now(), id);
    return this.get(id);
  }

  delete(id: string) {
    this.db.prepare('DELETE FROM custom_templates WHERE id = ?').run(id);
  }

  /** 这一步要带上的模板：自动附加的 + 这次点的那个按钮模板 */
  forTurn(projectId: string, mode: WorkMode, pickedId?: string | null): CustomTemplateDTO[] {
    return this.list().filter(
      (t) =>
        t.enabled &&
        t.mode === mode &&
        (!t.project_id || t.project_id === projectId) &&
        (t.usage === 'always' || t.id === pickedId),
    );
  }
}
