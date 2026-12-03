/**
 * @jest-environment node
 */
// The MySQL half runs when TEST_MYSQL_PORT points at a disposable server with a rolkat_test database.
const { copyFile, mkdtemp, readFile, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const bundledContent = path.join(__dirname, "..", "data", "site-data.json");
const backends = [["JSON files", false]];
if (process.env.TEST_MYSQL_PORT) backends.push(["MySQL with no writable files", true]);

describe.each(backends)("storage using %s", (_name, useMysql) => {
  const originalEnv = { ...process.env };
  let directory;
  let servers;

  // Each instance has its own memory, like separate serverless instances.
  async function startInstance() {
    jest.resetModules();
    const { createPreviewServer } = require("../server");
    const { closeMediaDb, getPool } = require("../lib/media-db");
    const server = createPreviewServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push({ server, closeMediaDb });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const send = (url, method = "GET", body, token) =>
      fetch(origin + url, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && JSON.stringify(body),
      });
    return { send, getPool };
  }

  const enquiry = (name) => ({ name, email: "a@example.com", subject: "Loans", message: "Hello" });
  const login = async (instance, password) =>
    (await instance.send("/api/admin/login", "POST", { username: "admin", password })).json();

  beforeEach(async () => {
    servers = [];
    directory = await mkdtemp(path.join(os.tmpdir(), "rolkat-storage-"));
    process.env.ADMIN_PASSWORD = "first-password";
    const contentFile = path.join(directory, "site-data.json");
    await copyFile(bundledContent, contentFile);
    process.env.ROLKAT_CONTENT_FILE = contentFile;
    // /dev/null/... can never be created, so any stray file write fails the MySQL run.
    const writable = useMysql ? "/dev/null" : directory;
    process.env.ROLKAT_PRIVATE_DATA_FILE = path.join(writable, "private.json");
    process.env.ROLKAT_JOBS_DATA_FILE = path.join(writable, "jobs.json");
    process.env.ROLKAT_JOB_UPLOADS_DIR = path.join(writable, "cvs");
    if (useMysql) {
      Object.assign(process.env, {
        MYSQL_HOST: "127.0.0.1",
        MYSQL_PORT: process.env.TEST_MYSQL_PORT,
        MYSQL_USER: "root",
        MYSQL_PASSWORD: process.env.TEST_MYSQL_PASSWORD || "",
        MYSQL_DATABASE: "rolkat_test",
      });
      const { getPool } = await startInstance();
      const pool = await getPool();
      await pool.query("DROP TABLE IF EXISTS site_values, site_records, private_files, admin_sessions");
    }
  });

  afterEach(async () => {
    for (const { server, closeMediaDb } of servers) {
      await new Promise((resolve) => server.close(resolve));
      await closeMediaDb();
    }
    process.env = { ...originalEnv };
    await rm(directory, { recursive: true, force: true });
  });

  test("keeps every simultaneous enquiry and lets the admin manage them", async () => {
    const site = await startInstance();
    const names = Array.from({ length: 12 }, (_, i) => `Person ${i}`);
    const replies = await Promise.all(names.map((name) => site.send("/api/contact", "POST", enquiry(name))));
    expect(replies.map((reply) => reply.status)).toEqual(names.map(() => 200));

    const { token } = await login(site, "first-password");
    const read = async () => (await (await site.send("/api/admin/data", "GET", null, token)).json()).submissions;
    const saved = await read();
    expect(saved.map((item) => item.name).sort()).toEqual([...names].sort());

    const url = `/api/admin/submissions/${saved[0].id}`;
    expect((await site.send(url, "PUT", { status: "Read" }, token)).status).toBe(200);
    expect((await read())[0]).toMatchObject({ name: saved[0].name, status: "Read" });
    expect((await site.send(url, "DELETE", null, token)).status).toBe(200);
    expect(await read()).toHaveLength(names.length - 1);
    expect((await site.send(url, "PUT", { status: "Read" }, token)).status).toBe(404);
  });

  test("saves admin edits and password changes without exposing credentials", async () => {
    const site = await startInstance();
    expect((await login(site, "rolkat2026")).token).toBeUndefined();
    const { token } = await login(site, "first-password");
    expect((await site.send("/api/admin/team", "POST", { name: "New Person" }, token)).status).toBe(201);
    const settings = { tagline: "Changed", adminPassword: "second-password" };
    expect((await site.send("/api/admin/settings", "PUT", settings, token)).status).toBe(200);

    const text = await (await site.send("/api/content")).text();
    const content = JSON.parse(text);
    expect(content.settings.tagline).toBe("Changed");
    expect(content.settings.siteName).toBeTruthy();
    expect(content.team.at(-1).name).toBe("New Person");
    expect(text).not.toMatch(/adminPassword|adminUsername|second-password/);
    expect(await (await site.send("/api/admin/data", "GET", null, token)).text()).not.toContain("second-password");

    expect((await login(site, "first-password")).token).toBeUndefined();
    expect((await login(site, "second-password")).token).toBeTruthy();
  });

  test("refuses admin login when no password has been configured", async () => {
    delete process.env.ADMIN_PASSWORD;
    const site = await startInstance();
    const reply = await site.send("/api/admin/login", "POST", { username: "admin", password: "" });
    expect(reply.status).toBe(503);
  });

  if (useMysql) {
    test("shares logins, jobs and CVs between instances and leaves files alone", async () => {
      const first = await startInstance();
      const second = await startInstance();
      const { token } = await login(first, "first-password");
      const { job } = await (await first.send("/api/admin/jobs", "POST", {
        title: "Officer", department: "Finance", location: "Kampala", job_type: "Full-time", status: "open",
        deadline: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), description: "Help.",
      }, token)).json();
      const pdf = Buffer.from("%PDF-1.4 private CV");
      const applied = await second.send("/api/applications", "POST", {
        job_id: job.id, applicant_name: "Ada", email: "ada@example.com", phone: "+256700000000",
        resume: { name: "cv.pdf", type: "application/pdf", size: pdf.length, content: pdf.toString("base64") },
      });
      expect(applied.status).toBe(201);

      const { applications } = await (await second.send("/api/admin/jobs", "GET", null, token)).json();
      const resumeUrl = `/api/admin/applications/${applications[0].id}/resume`;
      const resume = await first.send(resumeUrl, "GET", null, token);
      expect(Buffer.from(await resume.arrayBuffer())).toEqual(pdf);

      expect((await second.send(`/api/admin/jobs/${job.id}`, "DELETE", null, token)).status).toBe(200);
      const pool = await first.getPool();
      expect((await pool.query("SELECT name FROM private_files"))[0]).toHaveLength(0);
      expect((await pool.query("SELECT id FROM site_records"))[0]).toHaveLength(0);
      expect(await readFile(process.env.ROLKAT_CONTENT_FILE)).toEqual(await readFile(bundledContent));
    });

    test("keeps public pages up and reports the failure when the database is down", async () => {
      process.env.MYSQL_PORT = "1";
      jest.spyOn(console, "error").mockImplementation(() => {});
      const site = await startInstance();
      expect((await site.send("/")).status).toBe(200);
      expect((await site.send("/careers")).status).toBe(200);
      const reply = await site.send("/api/contact", "POST", enquiry("Ada"));
      expect(reply.status).toBe(500);
      expect((await reply.json()).error).toMatch(/call or WhatsApp/);
      console.error.mockRestore();
    });
  }
});
