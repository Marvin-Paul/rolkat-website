// Persistent storage for site content, enquiries, jobs, applications, CVs and
// admin logins. Uses Postgres when DATABASE_URL is set (required on Vercel, whose disk is
// read-only) and JSON files under data/ otherwise (local development).
const { createHash } = require("node:crypto");
const { mkdir, readFile, rename, unlink, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { getPool, isConfigured, query } = require("./database");

const dataDir = path.join(__dirname, "..", "data");
const contentFile = process.env.ROLKAT_CONTENT_FILE || path.join(dataDir, "site-data.json");
const privateFile = process.env.ROLKAT_PRIVATE_DATA_FILE || path.join(dataDir, "private-data.json");
const jobsFile = process.env.ROLKAT_JOBS_DATA_FILE || path.join(dataDir, "job-applications.json");
const uploadsDir = process.env.ROLKAT_JOB_UPLOADS_DIR || path.join(dataDir, "job-uploads");
const SESSION_MS = 12 * 60 * 60 * 1000;

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(value, null, 2), "utf8");
  await rename(temporary, file);
}

function safeFileName(name) {
  const value = String(name || "");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) throw new Error("Invalid private file name.");
  return value;
}

// --- JSON files -----------------------------------------------------------

// Read-modify-write steps run one at a time so simultaneous requests cannot drop records.
let queue = Promise.resolve();
function exclusive(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

const fileFor = (kind) => (kind === "submissions" ? privateFile : jobsFile);

function editRecords(kind, edit) {
  return exclusive(async () => {
    const file = fileFor(kind);
    const data = await readJson(file, {});
    const records = Array.isArray(data[kind]) ? data[kind] : [];
    const { records: next, result } = edit(records);
    if (next) await writeJson(file, { ...data, [kind]: next });
    return result;
  });
}

const fileSessions = new Map();

const fileStore = {
  async contentOverrides() {
    return {};
  },
  saveContent: (section, value) =>
    exclusive(async () => writeJson(contentFile, { ...(await readJson(contentFile, {})), [section]: value })),
  async list(kind) {
    const records = (await readJson(fileFor(kind), {}))[kind];
    return Array.isArray(records) ? records : [];
  },
  insert: (kind, record) =>
    editRecords(kind, (records) =>
      records.some((item) => item.id === record.id)
        ? { result: false }
        : { records: [...records, record], result: true }),
  update: (kind, id, patch) =>
    editRecords(kind, (records) => {
      const current = records.find((item) => item.id === id);
      if (!current) return { result: null };
      const next = { ...current, ...patch, id };
      return { records: records.map((item) => (item.id === id ? next : item)), result: next };
    }),
  remove: (kind, id) => editRecords(kind, (records) => ({ records: records.filter((item) => item.id !== id) })),
  async putFile(name, buffer) {
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, safeFileName(name)), buffer, { flag: "wx" });
  },
  async getFile(name) {
    try {
      return await readFile(path.join(uploadsDir, safeFileName(name)));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  },
  async removeFile(name) {
    try {
      await unlink(path.join(uploadsDir, safeFileName(name)));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  },
  async getPasswordHash() {
    return (await readJson(privateFile, {})).adminPasswordHash || null;
  },
  setPasswordHash: (adminPasswordHash) =>
    exclusive(async () => writeJson(privateFile, { ...(await readJson(privateFile, {})), adminPasswordHash })),
  async addSession(token) {
    fileSessions.set(hashToken(token), Date.now() + SESSION_MS);
  },
  async hasSession(token) {
    return (fileSessions.get(hashToken(token)) || 0) > Date.now();
  },
};

// --- Postgres --------------------------------------------------------------

const setValue = (name, body) =>
  query("INSERT INTO site_values (name, body) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET body = EXCLUDED.body, updated_at = now()", [name, body]);

const postgresStore = {
  async contentOverrides() {
    const rows = await query("SELECT name, body FROM site_values WHERE name LIKE 'content:%'");
    return Object.fromEntries(rows.map((row) => [row.name.slice("content:".length), JSON.parse(row.body)]));
  },
  saveContent: (section, value) => setValue(`content:${section}`, JSON.stringify(value)),
  async list(kind) {
    const rows = await query("SELECT body FROM site_records WHERE kind = $1 ORDER BY seq", [kind]);
    return rows.map((row) => JSON.parse(row.body));
  },
  async insert(kind, record) {
    const rows = await query(
      "INSERT INTO site_records (kind, id, body) VALUES ($1, $2, $3) ON CONFLICT (kind, id) DO NOTHING RETURNING id",
      [kind, record.id, JSON.stringify(record)]
    );
    return rows.length > 0;
  },
  async update(kind, id, patch) {
    const connection = await (await getPool()).connect();
    try {
      await connection.query("BEGIN");
      const { rows } = await connection.query("SELECT body FROM site_records WHERE kind = $1 AND id = $2 FOR UPDATE", [kind, id]);
      const next = rows.length ? { ...JSON.parse(rows[0].body), ...patch, id } : null;
      if (next) {
        await connection.query("UPDATE site_records SET body = $1 WHERE kind = $2 AND id = $3", [JSON.stringify(next), kind, id]);
      }
      await connection.query("COMMIT");
      return next;
    } catch (error) {
      await connection.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  },
  remove: (kind, id) => query("DELETE FROM site_records WHERE kind = $1 AND id = $2", [kind, id]),
  putFile: (name, buffer) => query("INSERT INTO private_files (name, data) VALUES ($1, $2)", [safeFileName(name), buffer]),
  async getFile(name) {
    const rows = await query("SELECT data FROM private_files WHERE name = $1", [safeFileName(name)]);
    return rows.length ? rows[0].data : null;
  },
  removeFile: (name) => query("DELETE FROM private_files WHERE name = $1", [safeFileName(name)]),
  async getPasswordHash() {
    const rows = await query("SELECT body FROM site_values WHERE name = 'admin-password-hash'");
    return rows.length ? rows[0].body : null;
  },
  setPasswordHash: (hash) => setValue("admin-password-hash", hash),
  async addSession(token) {
    await query("DELETE FROM admin_sessions WHERE expires_at <= $1", [Date.now()]);
    await query("INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)", [hashToken(token), Date.now() + SESSION_MS]);
  },
  async hasSession(token) {
    const rows = await query("SELECT 1 FROM admin_sessions WHERE token_hash = $1 AND expires_at > $2", [hashToken(token), Date.now()]);
    return rows.length > 0;
  },
};

const store = () => (isConfigured() ? postgresStore : fileStore);

// Sections edited in the admin portal replace the matching section of site-data.json.
async function loadContent() {
  const bundled = await readJson(contentFile);
  return { ...bundled, ...(await store().contentOverrides()) };
}

// For public pages: if the database is down, show the content shipped with the site.
async function loadPublicContent() {
  try {
    return await loadContent();
  } catch (error) {
    console.error("Could not load saved content; using bundled content:", error.message);
    return readJson(contentFile);
  }
}

module.exports = { loadContent, loadPublicContent };
for (const name of Object.keys(fileStore)) {
  if (name !== "contentOverrides") module.exports[name] = (...args) => store()[name](...args);
}
