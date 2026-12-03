const { createServer } = require("node:http");
const { pages, renderPage } = require("./page-renderer");
const { mkdir, readFile, unlink, writeFile } = require("node:fs/promises");
const { existsSync } = require("node:fs");
const path = require("node:path");
const { loadEnvFile } = require("./lib/load-env");
const {
  isConfigured: isMediaDbConfigured,
  ensureSchema: ensureMediaSchema,
  getMedia,
  upsertMedia,
  listMedia,
} = require("./lib/media-db");

loadEnvFile(path.join(__dirname, ".env"));
const { randomBytes, randomUUID } = require("node:crypto");
const { APPLICATION_STATUSES, DOCX_MIME, MAX_RESUME_BYTES, isPublicJob, validateApplication, validateJob } = require("./job-board");

const root = path.join(__dirname, "wp-content", "themes", "rolkat");
const projectRoot = __dirname;
const dataFilePath = path.join(__dirname, "data", "site-data.json");
const MEDIA_UPLOAD_LIMIT = 20 * 1024 * 1024;

function documentExists(fileName) {
  return (
    existsSync(path.join(projectRoot, "public", "documents", fileName)) ||
    existsSync(path.join(projectRoot, fileName))
  );
}
const jobsDataFilePath = process.env.ROLKAT_JOBS_DATA_FILE || path.join(__dirname, "data", "job-applications.json");
const jobUploadsDir = process.env.ROLKAT_JOB_UPLOADS_DIR || path.join(__dirname, "data", "job-uploads");
const maxRequestBytes = 32 * 1024 * 1024;
const maxApplicationRequestBytes = Math.ceil(MAX_RESUME_BYTES * 4 / 3) + 128 * 1024;

// Helper: load JSON data from disk
async function loadData() {
  try {
    const raw = await readFile(dataFilePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error("Failed to read site-data.json:", err);
    return {
      settings: {},
      services: [],
      properties: [],
      team: [],
      submissions: [],
    };
  }
}

// Helper: save JSON data to disk
async function saveData(data) {
  await writeFile(dataFilePath, JSON.stringify(data, null, 2), "utf-8");
}

async function loadJobsData() {
  try {
    const raw = await readFile(jobsDataFilePath, "utf-8");
    const data = JSON.parse(raw);
    return {
      jobs: Array.isArray(data.jobs) ? data.jobs : [],
      applications: Array.isArray(data.applications) ? data.applications : [],
    };
  } catch (error) {
    if (error.code === "ENOENT") return { jobs: [], applications: [] };
    throw error;
  }
}

async function saveJobsData(data) {
  await mkdir(path.dirname(jobsDataFilePath), { recursive: true });
  await writeFile(jobsDataFilePath, JSON.stringify(data, null, 2), "utf-8");
}

async function removePrivateResume(key) {
  if (!key) return;
  const fileName = path.basename(key);
  const uploadRoot = path.resolve(jobUploadsDir);
  const filePath = path.resolve(uploadRoot, fileName);
  if (fileName !== key || !filePath.startsWith(uploadRoot + path.sep)) {
    throw Object.assign(new Error("Invalid private CV storage path."), { statusCode: 500 });
  }
  try {
    await unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

// Helper: parse JSON request body
function parseJsonBody(req, byteLimit = maxRequestBytes) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > byteLimit) {
        tooLarge = true;
        body = "";
        return;
      }
      if (!tooLarge) body += chunk;
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error(`Request is too large. The limit is ${Math.ceil(byteLimit / (1024 * 1024))} MB.`), { statusCode: 413 }));
        return;
      }
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function parseBinaryBody(req, limit = MEDIA_UPLOAD_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function extensionForMime(mimeType) {
  const map = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/svg+xml": ".svg",
  };
  return map[String(mimeType || "").toLowerCase()] || ".bin";
}

async function persistDataUrlImage(dataUrl, preferredName) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    return dataUrl;
  }
  if (!isMediaDbConfigured()) {
    throw new Error("MySQL media storage is not configured on this host.");
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) throw new Error("Invalid image data URL");
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  const base = String(preferredName || `upload-${Date.now()}`)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const mediaPath = base.includes(".") ? base : `${base}${extensionForMime(mimeType)}`;
  const saved = await upsertMedia({ mediaPath, mimeType, buffer });
  return saved.url;
}

async function maybePersistImageField(value, preferredName) {
  if (typeof value !== "string" || !value.startsWith("data:image/")) return value;
  return persistDataUrlImage(value, preferredName);
}

// Helper: send JSON response
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(JSON.stringify(payload));
}

// Simple in-memory session tokens
const activeSessions = new Set();

function isAuthorized(req) {
  const authHeader = req.headers["authorization"] || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  return activeSessions.has(token);
}

const MIME_BY_EXT = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".pdf", "application/pdf"],
]);

function mimeFor(p) {
  const ext = path.extname(p).toLowerCase();
  return MIME_BY_EXT.get(ext) || "application/octet-stream";
}

// Routes mapping for static files
const staticRoutes = new Map([
  ["/", ["preview.html", "text/html; charset=utf-8"]],
  ["/preview.html", ["preview.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/assets/css/jobs.css", ["assets/css/jobs.css", "text/css; charset=utf-8"]],
  ["/assets/js/site.js", ["assets/js/site.js", "text/javascript; charset=utf-8"]],
  ["/assets/js/jobs.js", ["assets/js/jobs.js", "text/javascript; charset=utf-8"]],
  ["/assets/js/lucide.min.js", ["assets/js/lucide.min.js", "text/javascript; charset=utf-8"]],
  ["/assets/js/lottie.min.js", ["assets/js/lottie.min.js", "text/javascript; charset=utf-8"]],
  ["/assets/lottie/finance-growth.json", ["assets/lottie/finance-growth.json", "application/json; charset=utf-8"]],
  ["/assets/lottie/property-care.json", ["assets/lottie/property-care.json", "application/json; charset=utf-8"]],
  ["/assets/lottie/verified-location.json", ["assets/lottie/verified-location.json", "application/json; charset=utf-8"]],
  ["/admin", ["admin/index.html", "text/html; charset=utf-8"]],
  ["/admin/", ["admin/index.html", "text/html; charset=utf-8"]],
  ["/admin/index.html", ["admin/index.html", "text/html; charset=utf-8"]],
  ["/admin/admin.css", ["admin/admin.css", "text/css; charset=utf-8"]],
  ["/admin/admin.js", ["admin/admin.js", "text/javascript; charset=utf-8"]],
  ["/admin/lucide.min.js", ["admin/lucide.min.js", "text/javascript; charset=utf-8"]],
]);

async function handleRequest(request, response) {
  const urlObj = new URL(request.url || "/", "http://127.0.0.1");
  // Vercel rewrites land on /api; restore the original path from ?__pathname=
  const rewrittenPath = urlObj.searchParams.get("__pathname");
  const pathname = rewrittenPath || urlObj.pathname;
  const method = request.method.toUpperCase();

  // CORS preflight
  if (method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    response.end();
    return;
  }

  // --- API Endpoints ---

  // 1. Public Content: GET /api/content
  if (pathname === "/api/content" && method === "GET") {
    const data = await loadData();
    const publicSettings = { ...data.settings };
    delete publicSettings.adminPassword; // hide credentials

    // List known available public documents (PDFs in project root)
    const knownDocs = [
      { slug: "admin-hierarchy", label: "Administration Hierarchy", file: "Rolkat_Administration_Hierarchy.pdf" },
      { slug: "company-profile", label: "Company Profile (Detailed)", file: "Rolkat_Company_Profile_Detailed.pdf" },
      { slug: "website-srs", label: "Website Specification (SRS)", file: "Rolkat_Website_SRS.pdf" },
      { slug: "project-proposal", label: "Dynamic Website Proposal", file: "Mariz_Proposal_Rolkat_Financial_Services_Dynamic_Website (1).pdf" },
    ];
    const documents = knownDocs
      .filter((d) => documentExists(d.file))
      .map((d) => ({ ...d, url: `/documents/${encodeURIComponent(d.file)}` }));

    sendJson(response, 200, {
      settings: publicSettings,
      images: data.images || {},
      services: data.services || [],
      properties: data.properties || [],
      team: data.team || [],
      documents,
    });
    return;
  }

  if (pathname === "/api/jobs" && method === "GET") {
    const data = await loadJobsData();
    sendJson(response, 200, { jobs: data.jobs.filter((job) => isPublicJob(job)).map(({ id, slug, title, department, location, job_type, salary_range, description, requirements, summary, deadline }) => ({
      id, slug, title, department, location, job_type, salary_range, description, requirements, summary, deadline,
    })) });
    return;
  }

  if (pathname === "/api/applications" && method === "POST") {
    try {
      const body = await parseJsonBody(request, maxApplicationRequestBytes);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "Application data must be a JSON object." });
        return;
      }
      if (body.rolkat_application_trap || body.company_website) {
        sendJson(response, 400, { error: "This form could not be verified. Refresh the page and try again." });
        return;
      }
      const data = await loadJobsData();
      const job = data.jobs.find((item) => item.id === String(body.job_id) || item.slug === String(body.job_id));
      const applicant = validateApplication(body, job);
      const id = randomUUID();
      const fileName = `${id}.${applicant.resume.extension}`;
      await mkdir(jobUploadsDir, { recursive: true });
      await writeFile(path.join(jobUploadsDir, fileName), applicant.resume.file, { flag: "wx" });
      const application = {
        id,
        job_id: job.id,
        applicant_name: applicant.applicant_name,
        email: applicant.email,
        phone: applicant.phone,
        resume_name: applicant.resume.name,
        resume_key: fileName,
        cover_letter: applicant.cover_letter,
        portfolio_url: applicant.portfolio_url,
        status: "new",
        applied_at: new Date().toISOString(),
      };
      data.applications.push(application);
      try {
        await saveJobsData(data);
      } catch (error) {
        try {
          await removePrivateResume(fileName);
        } catch (cleanupError) {
          console.error("Could not remove a CV after application storage failed:", cleanupError);
        }
        throw error;
      }
      sendJson(response, 201, {
        success: true,
        message: "Thanks for applying. Your application has been recorded.",
      });
    } catch (error) {
      sendJson(response, error.statusCode || 500, { error: error.message || "Could not save your application." });
    }
    return;
  }

  // 2. Public Contact Enquiry: POST /api/contact
  if (pathname === "/api/contact" && method === "POST") {
    try {
      const body = await parseJsonBody(request);
      if (body.honeypot) {
        // Silently drop bot spam
        sendJson(response, 200, { success: true, message: "Enquiry received." });
        return;
      }
      if (!body.name || !body.email || !body.subject || !body.message) {
        sendJson(response, 400, { error: "Please fill in all required fields (Name, Email, Subject, Message)." });
        return;
      }

      const data = await loadData();
      if (!Array.isArray(data.submissions)) data.submissions = [];

      const newSubmission = {
        id: "sub-" + Date.now(),
        date: new Date().toISOString(),
        name: String(body.name).trim(),
        email: String(body.email).trim(),
        phone: String(body.phone || "").trim(),
        subject: String(body.subject || "").trim(),
        service: String(body.service || body.subject || "").trim(),
        message: String(body.message).trim(),
        status: "New",
      };

      data.submissions.push(newSubmission);
      await saveData(data);

      sendJson(response, 200, {
        success: true,
        message: "Thank you for reaching out! Our team will contact you shortly.",
      });
    } catch (err) {
      sendJson(response, err.statusCode || 500, { error: err.message });
    }
    return;
  }

  // 3. Admin Authentication: POST /api/admin/login
  if (pathname === "/api/admin/login" && method === "POST") {
    try {
      const { username, password } = await parseJsonBody(request);
      const data = await loadData();
      const cfg = data.settings || {};

      const expectedUser = cfg.adminUsername || "admin";
      const expectedPass = cfg.adminPassword || "rolkat2026";

      if (username === expectedUser && password === expectedPass) {
        const token = randomBytes(32).toString("hex");
        activeSessions.add(token);
        sendJson(response, 200, { success: true, token });
      } else {
        sendJson(response, 401, { error: "Invalid username or password." });
      }
    } catch (err) {
      sendJson(response, err.statusCode || 500, { error: err.message });
    }
    return;
  }

  // Admin Protected Routes
  if (pathname.startsWith("/api/admin/")) {
    if (!isAuthorized(request)) {
      sendJson(response, 401, { error: "Unauthorized access. Please log in." });
      return;
    }

    const data = await loadData();

    // GET /api/admin/data
    if (pathname === "/api/admin/data" && method === "GET") {
      if (!data.images) data.images = {};

      // Attach known documents list (same as public content API)
      const knownDocs = [
        { slug: "admin-hierarchy", label: "Administration Hierarchy", file: "Rolkat_Administration_Hierarchy.pdf" },
        { slug: "company-profile", label: "Company Profile (Detailed)", file: "Rolkat_Company_Profile_Detailed.pdf" },
        { slug: "website-srs", label: "Website Specification (SRS)", file: "Rolkat_Website_SRS.pdf" },
        { slug: "project-proposal", label: "Dynamic Website Proposal", file: "Mariz_Proposal_Rolkat_Financial_Services_Dynamic_Website (1).pdf" },
      ];
      const documents = knownDocs
        .filter((d) => documentExists(d.file))
        .map((d) => ({ ...d, url: `/documents/${encodeURIComponent(d.file)}` }));

      sendJson(response, 200, { ...data, documents });
      return;
    }

    if (pathname === "/api/admin/jobs" && method === "GET") {
      const jobsData = await loadJobsData();
      const jobs = jobsData.jobs.map((job) => ({
        ...job,
        applicant_count: jobsData.applications.filter((application) => application.job_id === job.id).length,
      }));
      sendJson(response, 200, { jobs, applications: jobsData.applications.map(({ resume_key, ...application }) => application) });
      return;
    }

    if (pathname === "/api/admin/jobs" && method === "POST") {
      try {
        const jobsData = await loadJobsData();
        const job = validateJob(await parseJsonBody(request));
        job.id = randomUUID();
        job.slug = `${job.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${job.id.slice(0, 8)}`;
        job.created_at = new Date().toISOString();
        jobsData.jobs.push(job);
        await saveJobsData(jobsData);
        sendJson(response, 201, { success: true, job });
      } catch (error) {
        sendJson(response, error.statusCode || 500, { error: error.message });
      }
      return;
    }

    const adminJobMatch = pathname.match(/^\/api\/admin\/jobs\/([^/]+)$/);
    if (adminJobMatch) {
      const id = adminJobMatch[1];
      const jobsData = await loadJobsData();
      const index = jobsData.jobs.findIndex((job) => job.id === id);
      if (index < 0) {
        sendJson(response, 404, { error: "Job not found." });
        return;
      }
      if (method === "PUT") {
        try {
          const updated = validateJob(await parseJsonBody(request));
          jobsData.jobs[index] = { ...jobsData.jobs[index], ...updated, id };
          await saveJobsData(jobsData);
          sendJson(response, 200, { success: true, job: jobsData.jobs[index] });
        } catch (error) {
          sendJson(response, error.statusCode || 500, { error: error.message });
        }
        return;
      }
      if (method === "DELETE") {
        const removedApplications = jobsData.applications.filter((application) => application.job_id === id);
        for (const application of removedApplications) await removePrivateResume(application.resume_key);
        jobsData.jobs.splice(index, 1);
        jobsData.applications = jobsData.applications.filter((application) => application.job_id !== id);
        await saveJobsData(jobsData);
        sendJson(response, 200, { success: true });
        return;
      }
    }

    if (pathname === "/api/admin/applications.csv" && method === "GET") {
      const jobsData = await loadJobsData();
      const rows = [["Applied at", "Job", "Name", "Email", "Phone", "Status", "Portfolio", "Cover letter"]];
      const jobTitle = new Map(jobsData.jobs.map((job) => [job.id, job.title]));
      for (const item of jobsData.applications) {
        rows.push([item.applied_at, jobTitle.get(item.job_id) || "", item.applicant_name, item.email, item.phone, item.status, item.portfolio_url || "", item.cover_letter || ""]);
      }
      const csv = rows.map((row) => row.map((value) => {
        const text = String(value).replace(/^[\s]*[=+\-@]/, (prefix) => `'${prefix}`);
        return `"${text.replace(/"/g, '""')}"`;
      }).join(",")).join("\r\n");
      response.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="rolkat-job-applicants.csv"',
        "Cache-Control": "no-store",
      });
      response.end(csv);
      return;
    }

    const adminApplicationMatch = pathname.match(/^\/api\/admin\/applications\/([^/]+)(?:\/resume)?$/);
    if (adminApplicationMatch) {
      const id = adminApplicationMatch[1];
      const jobsData = await loadJobsData();
      const application = jobsData.applications.find((item) => item.id === id);
      if (!application) {
        sendJson(response, 404, { error: "Application not found." });
        return;
      }
      if (pathname.endsWith("/resume") && method === "GET") {
        try {
          const key = path.basename(application.resume_key || "");
          if (!key || key !== application.resume_key) throw new Error("Invalid resume key");
          const filePath = path.resolve(jobUploadsDir, key);
          if (!filePath.startsWith(path.resolve(jobUploadsDir) + path.sep)) throw new Error("Invalid resume path");
          const file = await readFile(filePath);
          const extension = path.extname(key).toLowerCase();
          const contentType = extension === ".pdf" ? "application/pdf" : DOCX_MIME;
          response.writeHead(200, {
            "Content-Type": contentType,
            "Content-Disposition": `attachment; filename="${path.basename(application.resume_name).replace(/["\\]/g, "")}"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          response.end(file);
        } catch (error) {
          sendJson(response, 404, { error: "Resume file not found." });
        }
        return;
      }
      if (method === "PUT") {
        const body = await parseJsonBody(request);
        if (!APPLICATION_STATUSES.includes(body.status)) {
          sendJson(response, 400, { error: "Choose a valid application status." });
          return;
        }
        application.status = body.status;
        await saveJobsData(jobsData);
        sendJson(response, 200, { success: true });
        return;
      }
      if (method === "DELETE") {
        await removePrivateResume(application.resume_key);
        jobsData.applications = jobsData.applications.filter((item) => item.id !== id);
        await saveJobsData(jobsData);
        sendJson(response, 200, { success: true });
        return;
      }
    }

    // PUT /api/admin/settings
    if (pathname === "/api/admin/settings" && method === "PUT") {
      try {
        const newSettings = await parseJsonBody(request);
        const currentPass = data.settings.adminPassword || "rolkat2026";
        data.settings = {
          ...data.settings,
          ...newSettings,
          adminPassword: newSettings.adminPassword || currentPass,
        };
        await saveData(data);
        sendJson(response, 200, { success: true });
      } catch (err) {
        sendJson(response, err.statusCode || 500, { error: err.message });
      }
      return;
    }

    // GET /api/admin/media — list media stored in MySQL
    if (pathname === "/api/admin/media" && method === "GET") {
      try {
        if (!isMediaDbConfigured()) {
          sendJson(response, 200, { items: [], configured: false });
          return;
        }
        await ensureMediaSchema();
        const items = await listMedia();
        sendJson(response, 200, { items, configured: true });
      } catch (err) {
        sendJson(response, 500, { error: err.message });
      }
      return;
    }

    // POST /api/admin/media — upload binary image into MySQL
    if (pathname === "/api/admin/media" && method === "POST") {
      try {
        if (!isMediaDbConfigured()) {
          sendJson(response, 503, { error: "MySQL media storage is not configured." });
          return;
        }
        const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
        const key = url.searchParams.get("key") || "upload";
        const filenameParam = url.searchParams.get("filename") || "";
        const mimeType = request.headers["content-type"] || "application/octet-stream";
        if (!String(mimeType).startsWith("image/")) {
          sendJson(response, 400, { error: "Only image uploads are allowed." });
          return;
        }
        const buffer = await parseBinaryBody(request);
        if (!buffer.length) {
          sendJson(response, 400, { error: "Empty upload body." });
          return;
        }
        const safeFromName = filenameParam
          ? path.basename(filenameParam).replace(/[^A-Za-z0-9._-]+/g, "-")
          : "";
        const fallback = `${key}-${Date.now()}${extensionForMime(mimeType)}`;
        const mediaPath = safeFromName || fallback;
        const saved = await upsertMedia({ mediaPath, mimeType, buffer });
        sendJson(response, 201, { success: true, ...saved });
      } catch (err) {
        sendJson(response, 500, { error: err.message });
      }
      return;
    }

    // PUT /api/admin/images — save the whole images map (heroSlide1..3, aboutSplitPanel, ctaBanner, etc.)
    if (pathname === "/api/admin/images" && method === "PUT") {
      try {
        const payload = await parseJsonBody(request, MEDIA_UPLOAD_LIMIT * 1.4);
        if (!data.images) data.images = {};
        const nextImages = {
          ...data.images,
          ...payload,
        };
        for (const [key, value] of Object.entries(nextImages)) {
          if (value === null || value === undefined) {
            nextImages[key] = "";
            continue;
          }
          nextImages[key] = await maybePersistImageField(value, key);
        }
        data.images = nextImages;
        await saveData(data);
        sendJson(response, 200, { success: true, images: data.images });
      } catch (err) {
        sendJson(response, err.statusCode || 500, { error: err.message });
      }
      return;
    }

    // CRUD: Properties
    if (pathname === "/api/admin/properties" && method === "POST") {
      try {
        const item = await parseJsonBody(request, MEDIA_UPLOAD_LIMIT * 1.4);
        item.id = "prop-" + Date.now();
        if (item.image) {
          item.image = await maybePersistImageField(item.image, item.id);
        }
        if (!Array.isArray(data.properties)) data.properties = [];
        data.properties.push(item);
        await saveData(data);
        sendJson(response, 201, { success: true, item });
      } catch (err) {
        sendJson(response, err.statusCode || 500, { error: err.message });
      }
      return;
    }

    const propMatch = pathname.match(/^\/api\/admin\/properties\/([^/]+)$/);
    if (propMatch) {
      const id = propMatch[1];
      if (method === "PUT") {
        const body = await parseJsonBody(request, MEDIA_UPLOAD_LIMIT * 1.4);
        const idx = (data.properties || []).findIndex((p) => p.id === id);
        if (idx !== -1) {
          if (body.image) {
            body.image = await maybePersistImageField(body.image, id);
          }
          data.properties[idx] = { ...data.properties[idx], ...body, id };
          await saveData(data);
          sendJson(response, 200, { success: true });
        } else {
          sendJson(response, 404, { error: "Property not found" });
        }
        return;
      }
      if (method === "DELETE") {
        data.properties = (data.properties || []).filter((p) => p.id !== id);
        await saveData(data);
        sendJson(response, 200, { success: true });
        return;
      }
    }

    // CRUD: Services
    if (pathname === "/api/admin/services" && method === "POST") {
      try {
        const item = await parseJsonBody(request);
        item.id = "srv-" + Date.now();
        if (!Array.isArray(data.services)) data.services = [];
        data.services.push(item);
        await saveData(data);
        sendJson(response, 201, { success: true, item });
      } catch (err) {
        sendJson(response, err.statusCode || 500, { error: err.message });
      }
      return;
    }

    const srvMatch = pathname.match(/^\/api\/admin\/services\/([^/]+)$/);
    if (srvMatch) {
      const id = srvMatch[1];
      if (method === "PUT") {
        const body = await parseJsonBody(request);
        const idx = (data.services || []).findIndex((s) => s.id === id);
        if (idx !== -1) {
          data.services[idx] = { ...data.services[idx], ...body, id };
          await saveData(data);
          sendJson(response, 200, { success: true });
        } else {
          sendJson(response, 404, { error: "Service not found" });
        }
        return;
      }
      if (method === "DELETE") {
        data.services = (data.services || []).filter((s) => s.id !== id);
        await saveData(data);
        sendJson(response, 200, { success: true });
        return;
      }
    }

    // CRUD: Team
    if (pathname === "/api/admin/team" && method === "POST") {
      try {
        const item = await parseJsonBody(request, MEDIA_UPLOAD_LIMIT * 1.4);
        item.id = "team-" + Date.now();
        if (item.image) {
          item.image = await maybePersistImageField(item.image, item.id);
        }
        if (!Array.isArray(data.team)) data.team = [];
        data.team.push(item);
        await saveData(data);
        sendJson(response, 201, { success: true, item });
      } catch (err) {
        sendJson(response, err.statusCode || 500, { error: err.message });
      }
      return;
    }

    const teamMatch = pathname.match(/^\/api\/admin\/team\/([^/]+)$/);
    if (teamMatch) {
      const id = teamMatch[1];
      if (method === "PUT") {
        const body = await parseJsonBody(request, MEDIA_UPLOAD_LIMIT * 1.4);
        const idx = (data.team || []).findIndex((t) => t.id === id);
        if (idx !== -1) {
          if (body.image) {
            body.image = await maybePersistImageField(body.image, id);
          }
          data.team[idx] = { ...data.team[idx], ...body, id };
          await saveData(data);
          sendJson(response, 200, { success: true });
        } else {
          sendJson(response, 404, { error: "Team member not found" });
        }
        return;
      }
      if (method === "DELETE") {
        data.team = (data.team || []).filter((t) => t.id !== id);
        await saveData(data);
        sendJson(response, 200, { success: true });
        return;
      }
    }

    // Submissions: Update / Delete
    const subMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)$/);
    if (subMatch) {
      const id = subMatch[1];
      if (method === "PUT") {
        const body = await parseJsonBody(request);
        const idx = (data.submissions || []).findIndex((s) => s.id === id);
        if (idx !== -1) {
          data.submissions[idx] = { ...data.submissions[idx], ...body, id };
          await saveData(data);
          sendJson(response, 200, { success: true });
        } else {
          sendJson(response, 404, { error: "Enquiry not found" });
        }
        return;
      }
      if (method === "DELETE") {
        data.submissions = (data.submissions || []).filter((s) => s.id !== id);
        await saveData(data);
        sendJson(response, 200, { success: true });
        return;
      }
    }
  }

  // --- Static Files ---
  // Predefined static routes (high-priority)
  const pagePath = pathname.replace(/\/$/, "") || "/";
  const isCareersRoute = pagePath === "/careers" || /^\/careers\/[^/]+$/.test(pagePath);
  const route = (pages[pagePath] || isCareersRoute) ? ["preview.html", "text/html; charset=utf-8"] : staticRoutes.get(pathname);
  if (route) {
    try {
      const file = await readFile(path.join(root, route[0]));
      let body = file;
      if (route[0] === "preview.html") {
        const data = await loadData();
        const jobsData = await loadJobsData();
        body = renderPage(file.toString("utf8"), pagePath, data.images, jobsData.jobs);
        if (pagePath.startsWith("/careers")) {
          body = body.replace("</head>", '<link rel="stylesheet" href="/assets/css/jobs.css">\n</head>');
          body = body.replace("</head>", '<script>window.rolkatJobs={apiUrl:"/api/applications",maxFileBytes:5242880};</script>\n</head>');
        }
      }
      response.writeHead(200, {
        "Content-Type": route[1],
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(body);
      return;
    } catch (error) {
      console.error(`Failed to serve ${route[0]}:`, error);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("File could not be loaded");
      return;
    }
  }

  // Media images from MySQL (preferred) with filesystem fallback
  if (pathname.startsWith("/assets/images/")) {
    const normalized = path.normalize(pathname).replace(/\\/g, "/");
    if (normalized.startsWith("/assets/images/")) {
      const mediaPath = normalized.slice("/assets/images/".length);
      try {
        if (isMediaDbConfigured()) {
          const media = await getMedia(mediaPath);
          if (media) {
            response.writeHead(200, {
              "Content-Type": media.mimeType || mimeFor(mediaPath),
              "Cache-Control": "public, max-age=86400",
              "X-Content-Type-Options": "nosniff",
              "X-Rolkat-Media": "mysql",
            });
            response.end(media.data);
            return;
          }
        }
      } catch (err) {
        console.error("Media DB lookup failed:", err.message);
      }
    }
  }

  // Dynamic static assets (images, SVG, etc. under /assets/)
  if (pathname.startsWith("/assets/") || pathname.startsWith("/admin/")) {
    // Prevent path traversal
    const normalized = path.normalize(pathname).replace(/\\/g, "/").replace(/^(\.\.(\/|\\|$))+/, "");
    if (normalized.startsWith("/assets/") || normalized.startsWith("/admin/")) {
      try {
        const filePath = path.join(root, normalized.slice(1));
        const body = await readFile(filePath);
        response.writeHead(200, {
          "Content-Type": mimeFor(filePath),
          "Cache-Control": normalized.startsWith("/assets/images/")
            ? "public, max-age=86400"
            : "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        response.end(body);
        return;
      } catch (_err) {
        // fall through to 404
      }
    }
  }

  // Public Documents (PDFs from project root) — /documents/<filename.pdf>
  if (pathname.startsWith("/documents/")) {
    // Normalize and always convert to forward slashes (works on Windows too)
    const normalized = path.normalize(pathname).replace(/\\/g, "/").replace(/^(\.\.(\/|\\|$))+/, "");
    if (normalized.startsWith("/documents/")) {
      const fileName = decodeURIComponent(normalized.slice("/documents/".length));
      // Only allow PDF files
      if (path.extname(fileName).toLowerCase() === ".pdf") {
        const candidates = [
          path.join(projectRoot, "public", "documents", fileName),
          path.join(projectRoot, fileName),
        ];
        try {
          const filePath = candidates.find((candidate) => existsSync(candidate));
          if (filePath) {
            const body = await readFile(filePath);
            response.writeHead(200, {
              "Content-Type": mimeFor(filePath),
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
              "Content-Disposition": `inline; filename="${path.basename(fileName)}"`,
            });
            response.end(body);
            return;
          }
        } catch (_err) {
          // fall through to 404
        }
      }
    }
  }

  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not found");
}

function createPreviewServer() {
  return createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Request failed:", error);
    if (!response.headersSent) {
      sendJson(response, error.statusCode || 500, { error: error.message || "Could not complete the request." });
    } else {
      response.end();
    }
  });
  });
}

// Vercel imports handleRequest through api/index.js; Passenger loads this file without running it as main.
if (require.main === module || typeof PhusionPassenger !== "undefined") {
  const server = createPreviewServer();
  const hostname = process.env.HOSTNAME || (process.env.PORT ? "localhost" : "127.0.0.1");
  const port = Number(process.env.PORT) || 5173;
  server.listen(port, hostname, () => {
    console.log(`ROLKAT website running at http://${hostname}:${port}`);
    console.log(`ROLKAT Admin Portal running at http://${hostname}:${port}/admin`);
  });
}

module.exports = { createPreviewServer, handleRequest, loadJobsData, saveJobsData };
