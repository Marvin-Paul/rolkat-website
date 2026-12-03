const pages = {
  "/loans": { title: "Loans", sections: ["service-loans", "services", "loan-calculator", "loan-process"] },
  "/property-management": { title: "Property Management", sections: ["service-property-management", "services"] },
  "/real-estate": { title: "Real Estate", sections: ["service-real-estate", "services", "properties"] },
  "/administration": { title: "Administration", sections: ["team-full-page"] },
  "/careers": { title: "Job Opportunities", sections: [] },
};

const destinations = {
  "service-loans": "/loans",
  "service-property-management": "/property-management",
  "service-real-estate": "/real-estate",
  "loan-calculator": "/loans#loan-calculator",
  "loan-process": "/loans#loan-process",
  properties: "/real-estate#properties",
  team: "/administration",
  "team-full-page": "/administration",
  services: "/#pillars",
  home: "/",
};

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);
}

function isOpenJob(job, today = new Date().toISOString().slice(0, 10)) {
  return job.status === "open" && (!job.deadline || job.deadline >= today);
}

function renderJobCard(job) {
  const slug = encodeURIComponent(job.slug || job.id);
  const summary = escapeHtml(job.summary || job.description || "");
  const salary = job.salary_range ? `<li>${escapeHtml(job.salary_range)}</li>` : "";
  const deadline = job.deadline ? `<span>Apply by ${escapeHtml(job.deadline)}</span>` : "";
  return `<article class="job-card" data-job-card data-department="${escapeHtml(job.department)}" data-location="${escapeHtml(job.location)}" data-job-type="${escapeHtml(job.job_type)}" data-search="${escapeHtml(`${job.title || ""} ${job.department || ""} ${job.location || ""}`.toLowerCase())}">
    <p class="eyebrow">${escapeHtml(job.department)}</p><h2><a href="/careers/${slug}">${escapeHtml(job.title)}</a></h2>
    <p>${summary}</p><ul class="job-meta-list"><li><i data-lucide="briefcase" aria-hidden="true"></i>${escapeHtml(job.job_type)}</li>
    <li><i data-lucide="map-pin" aria-hidden="true"></i>${escapeHtml(job.location)}</li>${salary}</ul>
    <div class="job-card-footer">${deadline}<a class="text-link" href="/careers/${slug}">View role <i data-lucide="arrow-right" aria-hidden="true"></i></a></div>
  </article>`;
}

function renderCareersContent(pathname, allJobs = []) {
  const isDetail = pathname !== "/careers";
  const slug = isDetail ? decodeURIComponent(pathname.replace(/^\/careers\//, "")) : "";
  const jobs = (Array.isArray(allJobs) ? allJobs : []).filter((job) => isOpenJob(job));
  if (isDetail) {
    const job = jobs.find((item) => String(item.slug || item.id) === slug);
    if (!job) {
      return `<main id="main-content"><section class="section"><div class="container"><h1>Position not found</h1><p>This position is no longer available.</p><a class="button" href="/careers">View job opportunities</a></div></section></main>`;
    }
    return `<main id="main-content"><header class="page-hero"><div class="container"><p class="eyebrow"><a href="/careers">Job Opportunities</a> / ${escapeHtml(job.department)}</p><span class="section-title-accent" aria-hidden="true"></span><h1>${escapeHtml(job.title)}</h1>
      <ul class="job-meta-list"><li><i data-lucide="briefcase" aria-hidden="true"></i>${escapeHtml(job.job_type)}</li><li><i data-lucide="map-pin" aria-hidden="true"></i>${escapeHtml(job.location)}</li>${job.salary_range ? `<li>${escapeHtml(job.salary_range)}</li>` : ""}</ul>
      ${job.deadline ? `<p>Apply by ${escapeHtml(job.deadline)}</p>` : ""}</div></header>
      <section class="section"><div class="container job-detail-layout"><article class="job-description page-content"><h2>About the role</h2><p>${escapeHtml(job.description).replace(/\n/g, "<br>")}</p>${job.requirements ? `<h2>Requirements</h2><p>${escapeHtml(job.requirements).replace(/\n/g, "<br>")}</p>` : ""}</article>
      <aside class="job-application-panel"><h2>Apply for this role</h2><p>Complete the form below. Your CV must be PDF or DOCX and no larger than 3 MB.</p>
      <form class="job-application-form" data-job-application enctype="multipart/form-data"><input type="hidden" name="job_id" value="${escapeHtml(job.id)}">
      <div class="field"><label for="applicant-name">Full name *</label><input id="applicant-name" name="applicant_name" autocomplete="name" required maxlength="190"></div>
      <div class="field"><label for="applicant-email">Email address *</label><input id="applicant-email" name="email" type="email" autocomplete="email" required maxlength="190"></div>
      <div class="field"><label for="applicant-phone">Phone number *</label><input id="applicant-phone" name="phone" type="tel" autocomplete="tel" required maxlength="60"></div>
      <div class="field"><label for="applicant-resume">CV (PDF or DOCX, max 3 MB) *</label><label class="job-resume-drop" for="applicant-resume"><i data-lucide="upload" aria-hidden="true"></i><span data-resume-name>Choose or drop your CV</span><input id="applicant-resume" name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required></label></div>
      <div class="field"><label for="applicant-cover-letter">Cover letter (optional)</label><textarea id="applicant-cover-letter" name="cover_letter" rows="5" maxlength="20000"></textarea></div>
      <div class="field"><label for="applicant-portfolio">Portfolio URL (optional)</label><input id="applicant-portfolio" name="portfolio_url" type="url" maxlength="2048"></div>
      <div class="jobs-honeypot" aria-hidden="true"><label for="rolkat-application-trap">Leave this field empty</label><input id="rolkat-application-trap" name="rolkat_application_trap" tabindex="-1" autocomplete="new-password"></div>
      <button class="button" type="submit" data-submit-application>Submit application</button><p class="job-form-message" data-form-message role="status" aria-live="polite"></p></form></aside></div></section></main>`;
  }
  const cards = jobs.map(renderJobCard).join("");
  return `<main id="main-content"><header class="page-hero"><div class="container"><p class="eyebrow">Join our team</p><span class="section-title-accent" aria-hidden="true"></span><h1>Job Opportunities at ROLKAT</h1><p class="lead">Explore current opportunities and help us serve communities across Uganda.</p></div></header>
    <section class="section"><div class="container"><div class="jobs-toolbar" data-jobs-filters><label class="jobs-search"><i data-lucide="search" aria-hidden="true"></i><span class="screen-reader-text">Search jobs</span><input type="search" data-job-search placeholder="Search title, team, or location"></label>
    <label><span class="screen-reader-text">Filter by department</span><select data-job-filter="department"><option value="">All departments</option></select></label>
    <label><span class="screen-reader-text">Filter by location</span><select data-job-filter="location"><option value="">All locations</option></select></label>
    <label><span class="screen-reader-text">Filter by job type</span><select data-job-filter="job_type"><option value="">All job types</option>${["Full-time", "Part-time", "Contract", "Internship"].map((type) => `<option>${type}</option>`).join("")}</select></label></div>
    <p class="jobs-result-count" data-job-count aria-live="polite"></p><div class="jobs-grid" data-job-results>${cards || '<p class="empty-state">There are no open positions right now. Please check back soon.</p>'}</div><p class="empty-state jobs-no-results" data-jobs-empty hidden>No jobs match those filters.</p></div></section></main>`;
}

function renderPage(template, pathname, images = {}, allJobs = []) {
  const page = pages[pathname] || (pathname.startsWith("/careers/") ? { title: "Job Opportunities", sections: [] } : undefined);
  const sections = new Map();
  // The shared preview template has top-level, non-nested sections.
  for (const match of template.matchAll(/<section\b[^>]*\bid="([^"]+)"[^>]*>[\s\S]*?<\/section>/g)) {
    sections.set(match[1], match[0]);
  }
  const independent = new Set(["service-loans", "service-property-management", "service-real-estate", "team-full-page"]);
  let html = template;
  if (page && pathname.startsWith("/careers")) {
    html = html.replace(/<main\b[^>]*>[\s\S]*?<\/main>/, renderCareersContent(pathname, allJobs));
    html = html.replace(/<title>[\s\S]*?<\/title>/, `${pathname === "/careers" ? "Job Opportunities" : "Job details"} | ROLKAT Financial`);
    html = html.replace('<body>', `<body data-page="careers">`);
    html = html.replace('href="assets/js/site.js"', 'href="assets/js/site.js"');
  } else if (page) {
    const content = page.sections.map((id) => sections.get(id) || "").join("\n");
    html = html.replace(/(<main\b[^>]*>)[\s\S]*?(<\/main>)/, `$1${content}$2`);
    html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${page.title} | ROLKAT Financial</title>`);
    html = html.replace('<body>', `<body data-page="${pathname.slice(1)}">`);
    html = html.replace(/hidden-section/g, "");
    html = html.replace(/(<section\b[^>]*>[\s\S]*?)<h2>([\s\S]*?)<\/h2>/, "$1<h1>$2</h1>");
  } else {
    html = html.replace(/<section\b[^>]*\bid="([^"]+)"[^>]*>[\s\S]*?<\/section>/g, (section, id) => independent.has(id) ? "" : section);
  }
  html = html.replace(/(href|src)="(style\.css|assets\/[^\"]+)"/g, '$1="/$2"');
  html = html.replace(/href="#([^"]+)"/g, (link, id) => {
    if (id === "main-content") return link;
    if (!page && ["services", "properties", "loan-calculator", "loan-process"].includes(id)) return link;
    const destination = destinations[id];
    if (destination) return `href="${destination}"`;
    return page ? `href="/#${id}"` : link;
  });
  if (page) html = html.replace(/<article class="service-card">[\s\S]*?<\/article>/g, "");
  if (!page) {
    const escapeAttribute = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    html = html.replace(/(id="hero-slide-(\d)"[^>]*><img\b[^>]*src=")([^"]+)(")/g, (match, prefix, index, source, suffix) => {
      const configured = images[`heroSlide${Number(index) + 1}`];
      return prefix + (configured ? escapeAttribute(configured) : source) + suffix;
    });
    const firstImage = html.match(/id="hero-slide-0"[^>]*><img\b[^>]*src="([^"]+)"/);
    if (firstImage) html = html.replace("</head>", `<link rel="preload" as="image" href="${firstImage[1]}" fetchpriority="high">\n</head>`);
  }
  return html;
}

module.exports = { pages, renderPage };
