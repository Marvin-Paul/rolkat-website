const { query } = require("./database");

function normalizeMediaPath(rawPath) {
  const cleaned = String(rawPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^assets\/images\//, "");
  if (!cleaned || cleaned.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(cleaned)) {
    throw new Error("Invalid media path");
  }
  return cleaned;
}

async function upsertMedia({ mediaPath, mimeType, buffer }) {
  const path = normalizeMediaPath(mediaPath);
  const type = mimeType || "application/octet-stream";
  await query(
    `INSERT INTO media (path, mime_type, data) VALUES ($1, $2, $3)
     ON CONFLICT (path) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data, updated_at = now()`,
    [path, type, buffer]
  );
  return { path, url: `/assets/images/${path}`, mimeType: type, size: buffer.length };
}

async function getMedia(mediaPath) {
  const [row] = await query("SELECT path, mime_type, data FROM media WHERE path = $1", [normalizeMediaPath(mediaPath)]);
  return row ? { path: row.path, mimeType: row.mime_type, size: row.data.length, data: row.data } : null;
}

async function listMedia() {
  const rows = await query("SELECT path, mime_type, length(data) AS size, updated_at FROM media ORDER BY path");
  return rows.map((row) => ({
    path: row.path,
    url: `/assets/images/${row.path}`,
    mimeType: row.mime_type,
    size: row.size,
    updatedAt: row.updated_at,
  }));
}

module.exports = { getMedia, listMedia, upsertMedia };
