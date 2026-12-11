import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type DatabaseInstance = Database.Database;

export interface Migration {
  version: number;
  name: string;
  up: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    up: `
      -- Connected Gmail accounts (one row per Google account)
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT 'bg-acct-violet',
        notifications_enabled INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'connected'
          CHECK (status IN ('connected', 'session_expired', 'error')),
        access_token_enc BLOB NOT NULL,
        refresh_token_enc BLOB NOT NULL,
        token_expires_at TEXT NOT NULL,
        scopes TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      -- Synchronized Gmail message metadata (Phase 2+; never holds local star/read)
      CREATE TABLE IF NOT EXISTS messages (
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        sender_name TEXT NOT NULL DEFAULT '',
        sender_email TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        snippet TEXT NOT NULL DEFAULT '',
        internal_date TEXT NOT NULL,
        labels TEXT NOT NULL DEFAULT '[]',
        category TEXT NOT NULL DEFAULT 'Primary',
        is_important INTEGER NOT NULL DEFAULT 0,
        otp TEXT,
        auth_link_label TEXT,
        auth_link_url TEXT,
        body_text TEXT,
        attachments TEXT NOT NULL DEFAULT '[]',
        synced_at TEXT NOT NULL,
        PRIMARY KEY (account_id, id)
      );

      CREATE INDEX IF NOT EXISTS idx_messages_account_date
        ON messages(account_id, internal_date DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_otp
        ON messages(otp) WHERE otp IS NOT NULL;

      -- Local-only message preferences (composite PK: account_id, message_id).
      -- Strictly independent from synchronized Gmail metadata so Gmail sync
      -- never overwrites local read/unread or starred state.
      CREATE TABLE IF NOT EXISTS message_local_state (
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        message_id TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        is_starred INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (account_id, message_id)
      );

      CREATE INDEX IF NOT EXISTS idx_message_local_starred
        ON message_local_state(account_id, is_starred)
        WHERE is_starred = 1;

      -- Per-account synchronization cursor state
      CREATE TABLE IF NOT EXISTS sync_state (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        history_id TEXT,
        last_synced_at TEXT,
        last_error TEXT
      );

      -- Application sessions (hashed token ID; supports non-destructive auto-lock)
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        csrf_token_hash TEXT NOT NULL,
        is_locked INTEGER NOT NULL DEFAULT 0,
        locked_reason TEXT,
        remember_session INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
        ON sessions(expires_at);

      -- Single-use OAuth 2.0 state + PKCE verifiers (separated by intent)
      CREATE TABLE IF NOT EXISTS oauth_states (
        state_hash TEXT PRIMARY KEY,
        intent TEXT NOT NULL
          CHECK (intent IN ('login', 'connect_account', 'reconnect_account', 'unlock')),
        code_verifier TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        session_id TEXT,
        target_account_id TEXT,
        account_label TEXT,
        account_color TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at
        ON oauth_states(expires_at);

      -- Single-owner application settings
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
];

export function openDatabase(sqliteDbPath: string): DatabaseInstance {
  if (sqliteDbPath !== ':memory:') {
    const dir = path.dirname(sqliteDbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(sqliteDbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');

  runMigrations(db);
  return db;
}

export function runMigrations(db: DatabaseInstance): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const applyTx = db.transaction(() => {
      db.exec(migration.up);
      insertMigration.run(
        migration.version,
        migration.name,
        new Date().toISOString()
      );
    });
    applyTx();
  }
}
