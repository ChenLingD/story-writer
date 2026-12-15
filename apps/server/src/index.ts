import path from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db/index.ts';
import { createRepos } from './repo/index.ts';

const db = openDb(path.join(config.dataDir, 'story.db'));
createRepos(db).conversations.recoverInterrupted();
const app = createApp(db);

serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) => {
  console.log(
    `[server] http://${info.address}:${info.port}  db=${db.path} schema=v${db.schemaVersion}`,
  );
});
