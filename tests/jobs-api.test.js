/**
 * @jest-environment node
 */
const { mkdtemp, readFile, readdir, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

describe("Node preview job board API", () => {
  let temporaryDirectory;
  let server;
  let origin;
  let adminHeaders;

  beforeAll(async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "rolkat-jobs-"));
    process.env.ROLKAT_JOBS_DATA_FILE = path.join(temporaryDirectory, "jobs-data.json");
    process.env.ROLKAT_JOB_UPLOADS_DIR = path.join(temporaryDirectory, "private-cvs");
    process.env.ADMIN_PASSWORD = "test-admin-password";
    process.env.ROLKAT_PRIVATE_DATA_FILE = path.join(temporaryDirectory, "private-data.json");
    jest.resetModules();
    const { createPreviewServer } = require("../server");
    server = createPreviewServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    const credentials = JSON.parse(await readFile(path.join(__dirname, "..", "data", "site-data.json"), "utf8")).settings;
    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: credentials.adminUsername, password: process.env.ADMIN_PASSWORD }),
    });
    const session = await login.json();
    expect(login.status).toBe(200);
    adminHeaders = { Authorization: `Bearer ${session.token}` };
  });

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    delete process.env.ROLKAT_JOBS_DATA_FILE;
    delete process.env.ROLKAT_JOB_UPLOADS_DIR;
    delete process.env.ROLKAT_PRIVATE_DATA_FILE;
    delete process.env.ADMIN_PASSWORD;
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  });

  test("protects management routes and completes job, application, private CV, status, and export flows", async () => {
    const unauthorized = await fetch(`${origin}/api/admin/jobs`);
    expect(unauthorized.status).toBe(401);

    const createdResponse = await fetch(`${origin}/api/admin/jobs`, {
      method: "POST",
      headers: { ...adminHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Credit Officer",
        department: "Finance",
        location: "Kampala",
        job_type: "Full-time",
        status: "open",
        deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        description: "Support clients.",
      }),
    });
    expect(createdResponse.status).toBe(201);
    const { job } = await createdResponse.json();
    const publicJobs = await (await fetch(`${origin}/api/jobs`)).json();
    expect(publicJobs.jobs).toHaveLength(1);
    expect(publicJobs.jobs[0].title).toBe(job.title);
    const publicListing = await (await fetch(`${origin}/careers`)).text();
    expect(publicListing).toContain(job.title);
    const publicPage = await fetch(`${origin}/careers/${job.slug}`);
    expect(publicPage.status).toBe(200);
    const publicHtml = await publicPage.text();
    expect(publicHtml).toContain("Apply for this role");
    expect(publicHtml).toContain('apiUrl:"/api/applications"');

    const pdf = Buffer.from("%PDF-1.4 private CV");
    const applicationResponse = await fetch(`${origin}/api/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: job.id,
        applicant_name: "Ada Candidate",
        email: "ada@example.com",
        phone: "+256700000000",
        resume: { name: "candidate.pdf", type: "application/pdf", size: pdf.length, content: pdf.toString("base64") },
      }),
    });
    expect(applicationResponse.status).toBe(201);
    const { success } = await applicationResponse.json();
    expect(success).toBe(true);
    const adminResponse = await fetch(`${origin}/api/admin/jobs`, { headers: adminHeaders });
    const adminData = await adminResponse.json();
    expect(adminData.jobs[0].applicant_count).toBe(1);
    const application = adminData.applications[0];
    expect(application.resume_key).toBeUndefined();

    expect((await fetch(`${origin}/api/admin/applications/${application.id}/resume`)).status).toBe(401);
    const resumeResponse = await fetch(`${origin}/api/admin/applications/${application.id}/resume`, { headers: adminHeaders });
    expect(resumeResponse.status).toBe(200);
    expect(Buffer.from(await resumeResponse.arrayBuffer()).toString()).toBe(pdf.toString());

    const statusResponse = await fetch(`${origin}/api/admin/applications/${application.id}`, {
      method: "PUT",
      headers: { ...adminHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "shortlisted" }),
    });
    expect(statusResponse.status).toBe(200);
    expect((await (await fetch(`${origin}/api/admin/applications.csv`, { headers: adminHeaders })).text())).toContain("Ada Candidate");

    const savedData = JSON.parse(await readFile(process.env.ROLKAT_JOBS_DATA_FILE, "utf8"));
    expect(savedData.applications[0].status).toBe("shortlisted");
    const invalidResume = await fetch(`${origin}/api/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: job.id,
        applicant_name: "Bad File",
        email: "bad@example.com",
        phone: "123",
        resume: { name: "fake.pdf", type: "application/pdf", size: 4, content: Buffer.from("nope").toString("base64") },
      }),
    });
    expect(invalidResume.status).toBe(400);
    expect((await fetch(`${origin}/api/admin/applications.csv`, { headers: adminHeaders })).status).toBe(200);

    for (const field of ["rolkat_application_trap", "company_website"]) {
      const spam = await fetch(`${origin}/api/applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: "filled by bot" }),
      });
      expect(spam.status).toBe(400);
      expect((await (await fetch(`${origin}/api/admin/jobs`, { headers: adminHeaders })).json()).applications).toHaveLength(1);
    }

    const closeJob = await fetch(`${origin}/api/admin/jobs/${job.id}`, {
      method: "PUT",
      headers: { ...adminHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ ...job, status: "closed" }),
    });
    expect(closeJob.status).toBe(200);
    expect((await (await fetch(`${origin}/api/jobs`)).json()).jobs).toHaveLength(0);

    const deleteApplication = await fetch(`${origin}/api/admin/applications/${application.id}`, {
      method: "DELETE", headers: adminHeaders,
    });
    expect(deleteApplication.status).toBe(200);
    expect(await readdir(process.env.ROLKAT_JOB_UPLOADS_DIR)).toHaveLength(0);
    const deleteJob = await fetch(`${origin}/api/admin/jobs/${job.id}`, {
      method: "DELETE", headers: adminHeaders,
    });
    expect(deleteJob.status).toBe(200);
  });
});
