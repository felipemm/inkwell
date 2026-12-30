// Database lifecycle and schema migrations. This is the only module that owns
// the SQLite connection, schema versioning, and FTS capability detection.

import { Database } from "bun:sqlite";

const APP_DIR = import.meta.dir;

type Migration = {
  version: number;
  up: (conn: Database) => void;
};

function columns(conn: Database, table: string): Set<string> {
  const rows = conn.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return new Set(rows.map((row) => row.name));
}

function addColumn(conn: Database, table: string, column: string, definition: string): void {
  if (!columns(conn, table).has(column)) {
    conn.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

const migrations: Migration[] = [
  {
    version: 1,
    up(conn) {
      // Existing installations may only have the original posts columns.
      conn.run(`
        CREATE TABLE IF NOT EXISTS posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT,
          content TEXT,
          status TEXT DEFAULT 'draft',
          target_word_count INTEGER DEFAULT 0,
          publish_at TEXT,
          created_at TEXT,
          updated_at TEXT
        )
      `);
      addColumn(conn, "posts", "target_word_count", "INTEGER DEFAULT 0");
      addColumn(conn, "posts", "publish_at", "TEXT");

      // `revisions` is retained for databases and clients created before the
      // canonical `post_revisions` table. New writes always use post_revisions.
      conn.run(`CREATE TABLE IF NOT EXISTS revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        title TEXT,
        content TEXT,
        word_count INTEGER DEFAULT 0,
        reason TEXT,
        created_at TEXT
      )`);
      conn.run("CREATE INDEX IF NOT EXISTS idx_revisions_post ON revisions(post_id, id DESC)");

      conn.run(`CREATE TABLE IF NOT EXISTS post_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        title TEXT,
        content TEXT,
        created_at TEXT,
        word_count INTEGER DEFAULT 0
      )`);
      conn.run(
        "CREATE INDEX IF NOT EXISTS idx_post_revisions_post ON post_revisions(post_id, id DESC)",
      );

      // Preserve history from databases written by the legacy table. The
      // null-safe NOT EXISTS keeps this copy idempotent if both tables already
      // contain the same snapshot.
      conn.run(`INSERT INTO post_revisions (post_id, title, content, created_at, word_count)
        SELECT r.post_id, r.title, r.content, r.created_at, r.word_count
        FROM revisions r
        WHERE NOT EXISTS (
          SELECT 1 FROM post_revisions p
          WHERE p.post_id IS r.post_id
            AND p.title IS r.title
            AND p.content IS r.content
            AND p.created_at IS r.created_at
            AND p.word_count IS r.word_count
        )`);
    },
  },
  {
    version: 2,
    up(conn) {
      addColumn(conn, "post_revisions", "reason", "TEXT DEFAULT 'edit'");
      conn.run("UPDATE post_revisions SET reason = 'edit' WHERE reason IS NULL OR reason = ''");

      // Migration 1 copied legacy rows before the canonical table had a reason
      // column. Recover matching legacy reasons; unmatched snapshots are edits.
      conn.run(`UPDATE post_revisions
        SET reason = COALESCE((
          SELECT r.reason FROM revisions r
          WHERE r.post_id = post_revisions.post_id
            AND r.title IS post_revisions.title
            AND r.content IS post_revisions.content
            AND r.created_at IS post_revisions.created_at
            AND r.word_count IS post_revisions.word_count
          ORDER BY r.id DESC LIMIT 1
        ), 'edit')
        WHERE reason = 'edit'`);
    },
  },
];

const DATABASE_VERSION = migrations.at(-1)?.version ?? 0;

let connection: Database | null = null;
let ftsAvailable = false;

function migrate(conn: Database): void {
  const row = conn.query("PRAGMA user_version").get() as { user_version: number };
  let version = row.user_version;

  for (const migration of migrations) {
    if (migration.version <= version) continue;
    const apply = conn.transaction(() => {
      migration.up(conn);
      conn.run(`PRAGMA user_version = ${migration.version}`);
    });
    apply();
    version = migration.version;
  }

  if (version > DATABASE_VERSION) {
    throw new Error(`database version ${version} is newer than supported version ${DATABASE_VERSION}`);
  }
}

function initializeSearch(conn: Database): void {
  try {
    conn.run("CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(title, content)");
    ftsAvailable = true;
  } catch {
    // FTS5 is a connection/build capability, not a schema migration. Search
    // falls back to LIKE whenever this SQLite build does not support it.
    ftsAvailable = false;
    return;
  }

  // Idempotent backfill: existing rows are indexed once; later opens are no-ops.
  conn.run(
    "INSERT INTO posts_fts(rowid, title, content) SELECT id, title, content FROM posts WHERE id NOT IN (SELECT rowid FROM posts_fts)",
  );
  conn.run(`CREATE TRIGGER IF NOT EXISTS posts_ai AFTER INSERT ON posts BEGIN
    INSERT INTO posts_fts(rowid, title, content) VALUES (new.id, new.title, new.content);
  END`);
  conn.run(`CREATE TRIGGER IF NOT EXISTS posts_ad AFTER DELETE ON posts BEGIN
    DELETE FROM posts_fts WHERE rowid = old.id;
  END`);
  conn.run(`CREATE TRIGGER IF NOT EXISTS posts_au AFTER UPDATE ON posts BEGIN
    DELETE FROM posts_fts WHERE rowid = old.id;
    INSERT INTO posts_fts(rowid, title, content) VALUES (new.id, new.title, new.content);
  END`);
}

/** Opened lazily so INKWELL_DB can be set by a test before the first request. */
export function db(): Database {
  if (connection) return connection;

  const path = process.env.INKWELL_DB || `${APP_DIR}/inkwell.db`;
  const conn = new Database(path, { create: true });
  try {
    migrate(conn);
    initializeSearch(conn);
  } catch (error) {
    conn.close();
    throw error;
  }
  connection = conn;
  return connection;
}

export function hasFts(): boolean {
  db(); // Decide capability before callers branch on it.
  return ftsAvailable;
}

export function closeDb(): void {
  connection?.close();
  connection = null;
  ftsAvailable = false;
}
