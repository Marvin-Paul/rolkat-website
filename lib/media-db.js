const mysql = require("mysql2/promise");

let pool = null;
let schemaReady = false;

function env(name, fallback = "") {
  return (process.env[name] || fallback).trim();
}

function isConfigured() {
  return Boolean(env("MYSQL_HOST") && env("MYSQL_USER") && env("MYSQL_DATABASE"));
}

async function getPool() {
  if (!isConfigured()) return null;
  if (pool) return pool;
  pool = mysql.createPool({
    host: env("MYSQL_HOST", "localhost"),
    port: Number(env("MYSQL_PORT", "3306")),
    user: env("MYSQL_USER"),
    password: env("MYSQL_PASSWORD"),
    database: env("MYSQL_DATABASE"),
    waitForConnections: true,
    connectionLimit: 4,
    enableKeepAlive: true,
    connectTimeout: 5000,
    ...(env("MYSQL_SSL") === "true" ? { ssl: {} } : {}),
  });
  return pool;
}

async function ensureSchema() {
  if (schemaReady) return;
  const db = await getPool();
  if (!db) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS media (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      path VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NOT NULL,
      byte_size INT UNSIGNED NOT NULL,
      data LONGBLOB NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_media_path (path)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  schemaReady = true;
}

function normalizeMediaPath(rawPath) {
  const cleaned = String(rawPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^assets\/images\//, "");
  if (
    !cleaned ||
    cleaned.includes("..") ||
    cleaned.startsWith("/") ||
    !/^[A-Za-z0-9._/-]+$/.test(cleaned)
  ) {
    throw new Error("Invalid media path");
  }
  return cleaned;
}

async function upsertMedia({ mediaPath, mimeType, buffer }) {
  const db = await getPool();
  if (!db) throw new Error("MySQL is not configured");
  await ensureSchema();
  const pathKey = normalizeMediaPath(mediaPath);
  await db.query(
    `INSERT INTO media (path, mime_type, byte_size, data)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       mime_type = VALUES(mime_type),
       byte_size = VALUES(byte_size),
       data = VALUES(data)`,
    [pathKey, mimeType || "application/octet-stream", buffer.length, buffer]
  );
  return {
    path: pathKey,
    url: `/assets/images/${pathKey}`,
    mimeType: mimeType || "application/octet-stream",
    size: buffer.length,
  };
}

async function getMedia(mediaPath) {
  const db = await getPool();
  if (!db) return null;
  await ensureSchema();
  const pathKey = normalizeMediaPath(mediaPath);
  const [rows] = await db.query(
    "SELECT path, mime_type, byte_size, data FROM media WHERE path = ? LIMIT 1",
    [pathKey]
  );
  if (!rows.length) return null;
  const row = rows[0];
  return {
    path: row.path,
    mimeType: row.mime_type,
    size: row.byte_size,
    data: row.data,
  };
}

async function listMedia() {
  const db = await getPool();
  if (!db) return [];
  await ensureSchema();
  const [rows] = await db.query(
    "SELECT path, mime_type, byte_size, updated_at FROM media ORDER BY path ASC"
  );
  return rows.map((row) => ({
    path: row.path,
    url: `/assets/images/${row.path}`,
    mimeType: row.mime_type,
    size: row.byte_size,
    updatedAt: row.updated_at,
  }));
}

async function deleteMedia(mediaPath) {
  const db = await getPool();
  if (!db) throw new Error("MySQL is not configured");
  await ensureSchema();
  const pathKey = normalizeMediaPath(mediaPath);
  await db.query("DELETE FROM media WHERE path = ?", [pathKey]);
}

async function closeMediaDb() {
  if (!pool) return;
  await pool.end();
  pool = null;
  schemaReady = false;
}

module.exports = {
  isConfigured,
  getPool,
  ensureSchema,
  upsertMedia,
  getMedia,
  listMedia,
  deleteMedia,
  closeMediaDb,
  normalizeMediaPath,
};
