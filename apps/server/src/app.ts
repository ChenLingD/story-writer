import { Hono } from 'hono';
import type { HealthResponse } from '@sw/shared';
import type { Db } from './db/index.ts';
import { config } from './config.ts';

export function createApp(db: Db) {
  const app = new Hono();

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: err.message }, 500);
  });

  app.get('/api/health', (c) =>
    c.json<HealthResponse>({
      ok: true,
      name: 'story-writer',
      version: config.version,
      db: { path: db.path, schemaVersion: db.schemaVersion },
    }),
  );

  return app;
}
