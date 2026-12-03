(() => {
  const statuses = ["new", "reviewed", "shortlisted", "rejected"];
  let jobs = [];
  let applications = [];
  let selectedJobId = "";

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);

  async function request(url, options = {}) {
    const token = sessionStorage.getItem("rolkat_admin_token") || localStorage.getItem("rolkat_admin_token");
    const headers = { Authorization: `Bearer ${token}`, ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    const response = await fetch(url, { ...options, headers });
    const result = response.headers.get("content-type")?.includes("application/json") ? await response.json() : null;
    if (!response.ok) throw new Error(result?.error || "Could not complete the job board request.");
    return { response, result };
  }

  function showError(error) {
    if (typeof showToast === "function") showToast(error.message, "error");
  }

  function renderJobs() {
    const body = document.getElementById("jobs-list");
    const filter = document.getElementById("job-applicant-filter");
    if (!body || !filter) return;
    body.innerHTML = jobs.length ? jobs.map((job) => `<tr>
      <td><a href="/careers/${encodeURIComponent(job.slug || job.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(job.title)}</a></td>
      <td>${escapeHtml(job.department)}</td><td>${escapeHtml(job.location)}</td><td>${escapeHtml(job.job_type)}</td>
      <td>${escapeHtml(job.status)}${job.deadline && job.deadline < new Date().toISOString().slice(0, 10) ? " (expired)" : ""}</td>
      <td>${Number(job.applicant_count) || 0}</td>
      <td class="job-admin-row-actions"><button class="btn btn-secondary btn-sm" data-job-edit="${escapeHtml(job.id)}">Edit</button>
      <button class="btn btn-secondary btn-sm" data-job-toggle="${escapeHtml(job.id)}">${job.status === "open" ? "Close" : "Reopen"}</button>
      <button class="btn btn-danger btn-sm" data-job-delete="${escapeHtml(job.id)}">Delete</button></td></tr>`).join("")
      : '<tr><td colspan="7">No jobs yet. Create your first vacancy above.</td></tr>';
    filter.innerHTML = `<option value="">All jobs</option>${jobs.map((job) => `<option value="${escapeHtml(job.id)}">${escapeHtml(job.title)}</option>`).join("")}`;
    filter.value = selectedJobId;
  }

  function renderApplicants() {
    const body = document.getElementById("job-applicants-list");
    if (!body) return;
    const filtered = selectedJobId ? applications.filter((application) => application.job_id === selectedJobId) : applications;
    const newCount = applications.filter((application) => application.status === "new").length;
    const badge = document.getElementById("badge-jobs");
    if (badge) badge.textContent = newCount ? String(newCount) : "";
    const title = document.getElementById("job-applicants-title");
    if (title) title.textContent = `Applicants${selectedJobId ? `: ${jobs.find((job) => job.id === selectedJobId)?.title || ""}` : ""}`;
    body.innerHTML = filtered.length ? filtered.map((application) => `<tr>
      <td>${escapeHtml(new Date(application.applied_at).toLocaleString())}</td>
      <td>${escapeHtml(application.applicant_name)}</td>
      <td><a href="mailto:${escapeHtml(application.email)}">${escapeHtml(application.email)}</a><br>${escapeHtml(application.phone)}</td>
      <td><button class="btn btn-secondary btn-sm" data-resume="${escapeHtml(application.id)}"><i data-lucide="download"></i> ${escapeHtml(application.resume_name)}</button></td>
      <td>${application.portfolio_url ? `<a href="${escapeHtml(application.portfolio_url)}" target="_blank" rel="noopener noreferrer">Portfolio</a><br>` : ""}${escapeHtml(application.cover_letter)}</td>
      <td><select data-application-status="${escapeHtml(application.id)}">${statuses.map((status) => `<option value="${status}" ${status === application.status ? "selected" : ""}>${status}</option>`).join("")}</select></td>
      <td><button class="btn btn-primary btn-sm" data-application-save="${escapeHtml(application.id)}">Save</button>
      <button class="btn btn-danger btn-sm" data-application-delete="${escapeHtml(application.id)}">Delete</button></td></tr>`).join("")
      : '<tr><td colspan="7">No applications received yet.</td></tr>';
    if (window.lucide?.createIcons) window.lucide.createIcons();
  }

  function render() {
    renderJobs();
    renderApplicants();
  }

  async function load() {
    try {
      const { result } = await request("/api/admin/jobs");
      jobs = result.jobs || [];
      applications = result.applications || [];
      if (selectedJobId && !jobs.some((job) => job.id === selectedJobId)) selectedJobId = "";
      render();
    } catch (error) {
      showError(error);
    }
  }

  function resetForm() {
    document.getElementById("job-form").reset();
    document.getElementById("job-id").value = "";
    document.getElementById("job-save").textContent = "Save job";
    document.getElementById("job-cancel-edit").hidden = true;
  }

  async function submitJob(event) {
    event.preventDefault();
    const id = document.getElementById("job-id").value;
    const job = {
      title: document.getElementById("job-title").value.trim(),
      department: document.getElementById("job-department").value.trim(),
      location: document.getElementById("job-location").value.trim(),
      job_type: document.getElementById("job-type").value,
      salary_range: document.getElementById("job-salary").value.trim(),
      deadline: document.getElementById("job-deadline").value,
      status: document.getElementById("job-status").value,
      summary: document.getElementById("job-summary").value.trim(),
      description: document.getElementById("job-description").value.trim(),
      requirements: document.getElementById("job-requirements").value.trim(),
    };
    try {
      await request(id ? `/api/admin/jobs/${encodeURIComponent(id)}` : "/api/admin/jobs", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(job),
      });
      resetForm();
      await load();
      if (typeof showToast === "function") showToast("Job saved.", "success");
    } catch (error) {
      showError(error);
    }
  }

  function editJob(id) {
    const job = jobs.find((item) => item.id === id);
    if (!job) return;
    document.getElementById("job-id").value = job.id;
    document.getElementById("job-title").value = job.title;
    document.getElementById("job-department").value = job.department;
    document.getElementById("job-location").value = job.location;
    document.getElementById("job-type").value = job.job_type;
    document.getElementById("job-salary").value = job.salary_range || "";
    document.getElementById("job-deadline").value = job.deadline || "";
    document.getElementById("job-status").value = job.status;
    document.getElementById("job-summary").value = job.summary || "";
    document.getElementById("job-description").value = job.description;
    document.getElementById("job-requirements").value = job.requirements || "";
    document.getElementById("job-save").textContent = "Update job";
    document.getElementById("job-cancel-edit").hidden = false;
    document.getElementById("job-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function downloadFile(url, filename) {
    const { response } = await request(url);
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("job-form")?.addEventListener("submit", submitJob);
    document.getElementById("job-cancel-edit")?.addEventListener("click", resetForm);
    document.getElementById("job-applicant-filter")?.addEventListener("change", (event) => {
      selectedJobId = event.target.value;
      renderApplicants();
    });
    document.getElementById("jobs-export")?.addEventListener("click", () => {
      downloadFile("/api/admin/applications.csv", "rolkat-job-applicants.csv").catch(showError);
    });
    document.getElementById("tab-jobs")?.addEventListener("click", async (event) => {
      const edit = event.target.closest("[data-job-edit]");
      const toggle = event.target.closest("[data-job-toggle]");
      const remove = event.target.closest("[data-job-delete]");
      const resume = event.target.closest("[data-resume]");
      const saveApplication = event.target.closest("[data-application-save]");
      const deleteApplication = event.target.closest("[data-application-delete]");
      try {
        if (edit) editJob(edit.dataset.jobEdit);
        if (toggle) {
          const job = jobs.find((item) => item.id === toggle.dataset.jobToggle);
          if (job) {
            await request(`/api/admin/jobs/${encodeURIComponent(job.id)}`, {
              method: "PUT",
              body: JSON.stringify({ ...job, status: job.status === "open" ? "closed" : "open" }),
            });
            await load();
          }
        }
        if (remove && window.confirm("Delete this job and all its applications?")) {
          await request(`/api/admin/jobs/${encodeURIComponent(remove.dataset.jobDelete)}`, { method: "DELETE" });
          await load();
        }
        if (resume) {
          const application = applications.find((item) => item.id === resume.dataset.resume);
          if (application) await downloadFile(`/api/admin/applications/${encodeURIComponent(application.id)}/resume`, application.resume_name);
        }
        if (saveApplication) {
          const status = document.querySelector(`[data-application-status="${CSS.escape(saveApplication.dataset.applicationSave)}"]`)?.value;
          await request(`/api/admin/applications/${encodeURIComponent(saveApplication.dataset.applicationSave)}`, {
            method: "PUT", body: JSON.stringify({ status }),
          });
          await load();
        }
        if (deleteApplication && window.confirm("Delete this application and CV?")) {
          await request(`/api/admin/applications/${encodeURIComponent(deleteApplication.dataset.applicationDelete)}`, { method: "DELETE" });
          await load();
        }
      } catch (error) {
        showError(error);
      }
    });
  });

  window.RolkatJobsAdmin = { load };
})();
