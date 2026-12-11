import { buildServerApp } from './app';
import { loadServerConfig } from './config';
import { openDatabase } from './db';

async function main(): Promise<void> {
  const config = loadServerConfig(process.env);
  const db = openDatabase(config.sqliteDbPath);
  let app: Awaited<ReturnType<typeof buildServerApp>>;
  try { app = await buildServerApp({ config, db }); }
  catch (error) { db.close(); throw error; }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try { await app.close(); db.close(); }
    catch { console.error('[dotV Mails server] Shutdown failed.'); process.exitCode = 1; }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try { await app.listen({ host: config.host, port: config.port }); }
  catch (error) { await app.close(); db.close(); throw error; }
}

main().catch(() => {
  // Exception messages may contain URLs or credentials; do not print them.
  console.error('[dotV Mails server] Startup failed; verify configuration and storage permissions.');
  process.exit(1);
});
