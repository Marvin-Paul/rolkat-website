/**
 * @jest-environment jsdom
 */
const {
  buildApplicationPayload,
  filterJobs,
  submitApplication,
  validateApplication,
  validateResume,
} = require("../wp-content/themes/rolkat/assets/js/jobs.js");
const { buildHierarchyRows, getPositionTier, groupTeamByPosition } = require("../wp-content/themes/rolkat/assets/js/hierarchy.js");
const { isPublicJob, validateApplication: validateJobApplication } = require("../job-board");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { renderPage } = require("../page-renderer");

describe("job application form validation", () => {
  test("accepts supported file extensions and rejects mismatched types and oversized files", () => {
    expect(validateResume({ name: "resume.PDF", type: "application/pdf", size: 20 })).toBe("");
    expect(validateResume({
      name: "resume.docx",
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 20,
    })).toBe("");
    expect(validateResume({ name: "resume.exe", type: "application/pdf", size: 20 })).toMatch(/PDF or DOCX/);
    expect(validateResume({ name: "resume.pdf", type: "text/plain", size: 20 })).toMatch(/does not match/);
    expect(validateResume({ name: "resume.pdf", type: "application/pdf", size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });

  test("validates required candidate fields before creating an application payload", () => {
    const candidate = { applicant_name: " Ada ", email: "ada@example.com", phone: "+256 700 000 000", job_id: "job-1" };
    const file = { name: "cv.pdf", type: "application/pdf", size: 100 };
    expect(validateApplication({ ...candidate, email: "bad" }, file)).toMatch(/valid email/);
    expect(validateApplication(candidate, file)).toBe("");
    expect(validateApplication({ ...candidate, rolkat_application_trap: "autofilled" }, file)).toMatch(/could not be verified/);
    expect(buildApplicationPayload(candidate, file)).toMatchObject({
      job_id: "job-1",
      applicant_name: "Ada",
      email: "ada@example.com",
      resume: file,
      rolkat_application_trap: "",
    });
  });
});

describe("job list filters", () => {
  const jobs = [
    { title: "Credit Officer", department: "Finance", location: "Kampala", job_type: "Full-time" },
    { title: "Property Manager", department: "Property", location: "Entebbe", job_type: "Contract" },
  ];

  test("combines search, department, location, and type filters", () => {
    expect(filterJobs(jobs, { search: "credit", department: "Finance", location: "Kampala", job_type: "Full-time" })).toEqual([jobs[0]]);
    expect(filterJobs(jobs, { department: "Finance", job_type: "Contract" })).toEqual([]);
  });
});

describe("position-based administration hierarchy", () => {
  test("groups members by position and moves them when their title changes", () => {
    const team = [
      { id: "ceo", role: "Chief Executive Officer" },
      { id: "credit-manager", role: "Credit Manager" },
      { id: "immy", role: "General Manager" },
      { id: "assistant", role: "Assistant Credit Manager and Administrator" },
      { id: "musa", role: "Recovery Manager" },
    ];

    expect(groupTeamByPosition(team).map(({ tier, members }) => [tier, members.map(({ id }) => id)])).toEqual([
      ["executive", ["ceo"]],
      ["manager", ["credit-manager", "immy", "musa"]],
      ["support", ["assistant"]],
    ]);

    team.find(({ id }) => id === "musa").role = "Loans Officer";
    expect(getPositionTier(team.find(({ id }) => id === "musa"))).toBe("support");
    expect(groupTeamByPosition(team).find(({ tier }) => tier === "support").members.map(({ id }) => id)).toEqual(["assistant", "musa"]);
  });

  test("places direct-reporting managers below the General Manager", () => {
    const team = [
      { id: "ceo", role: "Chief Executive Officer" },
      { id: "general-manager", role: "General Manager", reportsTo: "ceo" },
      { id: "credit-manager", role: "Credit Manager", reportsTo: "general-manager" },
      { id: "boda-manager", role: "Boda Boda Manager", reportsTo: "general-manager" },
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `staff-${index + 1}`,
        role: "Loans Officer",
        rank: index + 1,
      })),
    ];

    expect(buildHierarchyRows(team).map(({ tier, members }) => [tier, members.map(({ id }) => id)])).toEqual([
      ["executive", ["ceo"]],
      ["reports", ["general-manager"]],
      ["reports", ["credit-manager", "boda-manager"]],
      ["support", ["staff-1", "staff-2", "staff-3", "staff-4"]],
      ["support", ["staff-5", "staff-6", "staff-7", "staff-8"]],
    ]);
  });
});

describe("public listing availability", () => {
  test("excludes closed and expired jobs while retaining open jobs without a deadline", () => {
    expect(isPublicJob({ status: "open", deadline: "2026-01-01" }, "2026-01-01")).toBe(true);
    expect(isPublicJob({ status: "open", deadline: "" }, "2026-01-01")).toBe(true);
    expect(isPublicJob({ status: "closed" }, "2026-01-01")).toBe(false);
    expect(isPublicJob({ status: "open", deadline: "2025-12-31" }, "2026-01-01")).toBe(false);
  });
});

describe("job opportunities navigation", () => {
  test("places the renamed link inside the Company dropdown", () => {
    const template = readFileSync(path.join(__dirname, "../wp-content/themes/rolkat/preview.html"), "utf8");
    const html = renderPage(template, "/");
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const companyDropdown = [...parsed.querySelectorAll(".nav-item-dropdown")].find((item) => {
      return item.querySelector(":scope > a")?.textContent.includes("Company");
    });

    expect(companyDropdown).toBeTruthy();
    const jobsLink = companyDropdown.querySelector('a[href="/careers"]');
    expect(jobsLink?.textContent).toContain("Job Opportunities");
    expect(jobsLink.closest(".nav-item-dropdown")).toBe(companyDropdown);
  });
});

describe("server-side application file checks", () => {
  test("rejects a ZIP-shaped file that is not a DOCX archive", () => {
    expect(() => validateJobApplication({
      applicant_name: "Ada",
      email: "ada@example.com",
      phone: "123",
      resume: {
        name: "resume.docx",
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size: 4,
        content: Buffer.from("PKxx").toString("base64"),
      },
    }, { id: "job-1", status: "open" })).toThrow("valid Word document");
  });
});

describe("application API request payload", () => {
  test("sends a multipart request with the WordPress REST nonce", async () => {
    const file = new File(["%PDF-1.4 sample"], "resume.pdf", { type: "application/pdf" });
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, message: "Received" }),
    });
    const result = await submitApplication("/wp-json/rolkat/v1/applications", {
      job_id: "job-1",
      applicant_name: "Ada",
      email: "ada@example.com",
      resume: file,
    }, { fetchImpl, nonce: "wp-nonce" });
    expect(result.success).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith("/wp-json/rolkat/v1/applications", expect.objectContaining({
      method: "POST",
      headers: { "X-WP-Nonce": "wp-nonce" },
      body: expect.any(FormData),
    }));
    expect(fetchImpl.mock.calls[0][1].body.get("resume").name).toBe("resume.pdf");
  });

  test("encodes the selected CV as JSON for the Node preview API and surfaces HTTP errors", async () => {
    const file = new File(["%PDF-1.4 sample"], "resume.pdf", { type: "application/pdf" });
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Job closed" }),
    });
    await expect(submitApplication("/api/applications", { resume: file }, { fetchImpl })).rejects.toThrow("Job closed");
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.resume).toMatchObject({ name: "resume.pdf", type: "application/pdf" });
    expect(Buffer.from(body.resume.content, "base64").toString()).toBe("%PDF-1.4 sample");
  });
});
