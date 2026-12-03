// Persistent storage for site content, enquiries, jobs, applications, CVs and
// admin logins. Uses MySQL when MYSQL_* is set (required on Vercel, whose disk is
// read-only) and JSON files under data/ otherwise (local development).
const { createHash } = require("node:crypto");
const { mkdir, readFile, rename, unlink, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { getPool, isConfigured } = require("./media-db");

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

// --- MySQL ----------------------------------------------------------------

const TABLES = [
  `CREATE TABLE IF NOT EXISTS site_values (
    name VARCHAR(64) NOT NULL PRIMARY KEY,
    body LONGTEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS site_records (
    seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    kind VARCHAR(32) NOT NULL,
    id VARCHAR(64) NOT NULL,
    body LONGTEXT NOT NULL,
    UNIQUE KEY uq_kind_id (kind, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS private_files (
    name VARCHAR(128) NOT NULL PRIMARY KEY,
    data LONGBLOB NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    expires_at BIGINT UNSIGNED NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

let schema = null;
async function database() {
  const pool = await getPool();
  if (!schema) {
    schema = (async () => {
      for (const statement of TABLES) await pool.query(statement);
    })();
    schema.catch(() => {
      schema = null;
    });
  }
  await schema;
  return pool;
}

async function query(sql, values) {
  const [rows] = await (await database()).query(sql, values);
  return rows;
}

const setValue = (name, body) =>
  query("INSERT INTO site_values (name, body) VALUES (?, ?) ON DUPLICATE KEY UPDATE body = VALUES(body)", [name, body]);

const mysqlStore = {
  async contentOverrides() {
    const rows = await query("SELECT name, body FROM site_values WHERE name LIKE 'content:%'");
    return Object.fromEntries(rows.map((row) => [row.name.slice("content:".length), JSON.parse(row.body)]));
  },
  saveContent: (section, value) => setValue(`content:${section}`, JSON.stringify(value)),
  async list(kind) {
    const rows = await query("SELECT body FROM site_records WHERE kind = ? ORDER BY seq", [kind]);
    return rows.map((row) => JSON.parse(row.body));
  },
  async insert(kind, record) {
    try {
      await query("INSERT INTO site_records (kind, id, body) VALUES (?, ?, ?)", [kind, record.id, JSON.stringify(record)]);
      return true;
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return false;
      throw error;
    }
  },
  async update(kind, id, patch) {
    const connection = await (await database()).getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query("SELECT body FROM site_records WHERE kind = ? AND id = ? FOR UPDATE", [kind, id]);
      const next = rows.length ? { ...JSON.parse(rows[0].body), ...patch, id } : null;
      if (next) {
        await connection.query("UPDATE site_records SET body = ? WHERE kind = ? AND id = ?", [JSON.stringify(next), kind, id]);
      }
      await connection.commit();
      return next;
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  },
  remove: (kind, id) => query("DELETE FROM site_records WHERE kind = ? AND id = ?", [kind, id]),
  putFile: (name, buffer) => query("INSERT INTO private_files (name, data) VALUES (?, ?)", [safeFileName(name), buffer]),
  async getFile(name) {
    const rows = await query("SELECT data FROM private_files WHERE name = ?", [safeFileName(name)]);
    return rows.length ? rows[0].data : null;
  },
  removeFile: (name) => query("DELETE FROM private_files WHERE name = ?", [safeFileName(name)]),
  async getPasswordHash() {
    const rows = await query("SELECT body FROM site_values WHERE name = 'admin-password-hash'");
    return rows.length ? rows[0].body : null;
  },
  setPasswordHash: (hash) => setValue("admin-password-hash", hash),
  async addSession(token) {
    await query("DELETE FROM admin_sessions WHERE expires_at <= ?", [Date.now()]);
    await query("INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)", [hashToken(token), Date.now() + SESSION_MS]);
  },
  async hasSession(token) {
    const rows = await query("SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?", [hashToken(token), Date.now()]);
    return rows.length > 0;
  },
};

const store = () => (isConfigured() ? mysqlStore : fileStore);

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
