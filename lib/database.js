const { Pool } = require("pg");

const TABLES = `
  SELECT pg_advisory_xact_lock(726551);
  CREATE TABLE IF NOT EXISTS site_values (
    name TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS site_records (
    seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    body TEXT NOT NULL,
    UNIQUE (kind, id)
  );
  CREATE TABLE IF NOT EXISTS private_files (
    name TEXT PRIMARY KEY,
    data BYTEA NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS media (
    path TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL,
    data BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
`;

let pool = null;
let schema = null;

const isConfigured = () => Boolean((process.env.DATABASE_URL || "").trim());

async function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL.trim(),
      max: 4,
      // Long enough for a free-tier database to wake from idle.
      connectionTimeoutMillis: 20000,
      idleTimeoutMillis: 10000,
    });
    // The database closes idle connections; the pool replaces them on the next query.
    pool.on("error", (error) => console.error("Idle database connection closed:", error.message));
  }
  if (!schema) {
    // Sent as one query, so it runs as one transaction and the lock covers every table.
    schema = pool.query(TABLES);
    schema.catch(() => {
      schema = null;
    });
  }
  await schema;
  return pool;
}

async function query(sql, values) {
  return (await (await getPool()).query(sql, values)).rows;
}

async function closeDatabase() {
  const current = pool;
  pool = null;
  schema = null;
  if (current) await current.end();
}

module.exports = { closeDatabase, getPool, isConfigured, query };
