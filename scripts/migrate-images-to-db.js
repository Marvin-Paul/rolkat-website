#!/usr/bin/env node
/**
 * Upload all theme images into the Namecheap MySQL media table.
 * Run on the hosting box (or any host that can reach the DB):
 *   node scripts/migrate-images-to-db.js
 */
const { readdir, readFile, stat } = require("node:fs/promises");
const path = require("node:path");
const { loadEnvFile } = require("../lib/load-env");
const {
  isConfigured,
  ensureSchema,
  upsertMedia,
  listMedia,
  closeMediaDb,
} = require("../lib/media-db");

const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function collectFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(full, base)));
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!MIME_BY_EXT[ext]) continue;
    const relative = path.relative(base, full).replace(/\\/g, "/");
    files.push({ full, relative, ext });
  }
  return files;
}

async function main() {
  loadEnvFile(path.join(__dirname, "..", ".env"));
  if (!isConfigured()) {
    console.error("MySQL is not configured. Set MYSQL_* in .env first.");
    process.exit(1);
  }

  await ensureSchema();
  const imagesRoot = path.join(
    __dirname,
    "..",
    "wp-content",
    "themes",
    "rolkat",
    "assets",
    "images"
  );
  const files = await collectFiles(imagesRoot);
  console.log(`Found ${files.length} image file(s) under assets/images`);

  let uploaded = 0;
  for (const file of files) {
    const info = await stat(file.full);
    const buffer = await readFile(file.full);
    const mimeType = MIME_BY_EXT[file.ext] || "application/octet-stream";
    const result = await upsertMedia({
      mediaPath: file.relative,
      mimeType,
      buffer,
    });
    uploaded += 1;
    console.log(
      `[${uploaded}/${files.length}] ${result.path} (${Math.round(info.size / 1024)} KB)`
    );
  }

  const listed = await listMedia();
  const totalBytes = listed.reduce((sum, row) => sum + Number(row.size || 0), 0);
  console.log(
    `Done. ${listed.length} media row(s), ${Math.round(totalBytes / 1024 / 1024)} MB in MySQL.`
  );
  await closeMediaDb();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await closeMediaDb();
  } catch (_e) {
    // ignore
  }
  process.exit(1);
});
