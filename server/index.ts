import { buildServerApp } from './app';
import { loadServerConfig } from './config';
import { openDatabase } from './db';

async function main(): Promise<void> {
  const config = loadServerConfig(process.env);
  const db = openDatabase(config.sqliteDbPath);
  const app = await buildServerApp({ config, db });

  const shutdown = async () => {
    try {
      await app.close();
    } finally {
      db.close();
      process.exit(0);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : 'Fatal startup error';
  console.error(`[dotV Mails server] ${msg}`);
  process.exit(1);
});
