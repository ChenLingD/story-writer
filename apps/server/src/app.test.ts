import { describe, expect, it } from 'vitest';
import type { HealthResponse } from '@sw/shared';
import { createApp } from './app.ts';
import { migrate, openDb } from './db/index.ts';

describe('server app', () => {
  it('reports health with migrated schema', async () => {
    const db = openDb(':memory:');
    const res = await createApp(db).request('/api/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthResponse;
    expect(body).toMatchObject({ ok: true, name: 'story-writer' });
    expect(body.db.schemaVersion).toBeGreaterThanOrEqual(1);
  });

  it('migrations are idempotent', () => {
    const db = openDb(':memory:');
    expect(migrate(db.sqlite)).toBe(db.schemaVersion);
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_settings'")
      .all();
    expect(tables).toHaveLength(1);
  });
});
