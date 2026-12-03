(() => {
  const allowedExtensions = new Set(["pdf", "docx"]);
  const maxFileBytes = 5 * 1024 * 1024;
  const allowedMimeTypes = new Set([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]);

  function validateResume(file, limit = maxFileBytes) {
    if (!file) return "Please attach your CV.";
    const extension = String(file.name || "").split(".").pop().toLowerCase();
    if (!allowedExtensions.has(extension)) return "Please upload a PDF or DOCX file.";
    if (file.type && !allowedMimeTypes.has(file.type)) return "The selected file type does not match PDF or DOCX.";
    if (!Number.isFinite(file.size) || file.size < 1 || file.size > limit) return `CV files must be no larger than ${Math.floor(limit / (1024 * 1024))} MB.`;
    return "";
  }

  function validateApplication(values, file) {
    const name = String(values.applicant_name || "").trim();
    const email = String(values.email || "").trim();
    const phone = String(values.phone || "").trim();
    if (!name) return "Enter your full name.";
    if (name.length > 190) return "Your name must be 190 characters or fewer.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) return "Enter a valid email address.";
    if (!phone || phone.length > 60) return "Enter a valid phone number.";
    if (String(values.rolkat_application_trap || "").trim()) return "This form could not be verified. Refresh the page and try again.";
    if (String(values.cover_letter || "").length > 20000 || String(values.portfolio_url || "").length > 2048) return "Your cover letter or portfolio link is too long.";
    return validateResume(file);
  }

  function filterJobs(jobs, filters = {}) {
    const search = String(filters.search || "").trim().toLowerCase();
    return jobs.filter((job) => {
      const searchable = `${job.title || ""} ${job.department || ""} ${job.location || ""}`.toLowerCase();
      return (!search || searchable.includes(search))
        && (!filters.department || job.department === filters.department)
        && (!filters.location || job.location === filters.location)
        && (!filters.job_type || job.job_type === filters.job_type);
    });
  }

  function buildApplicationPayload(values, file) {
    return {
      job_id: String(values.job_id || ""),
      applicant_name: String(values.applicant_name || "").trim(),
      email: String(values.email || "").trim(),
      phone: String(values.phone || "").trim(),
      resume: file,
      cover_letter: String(values.cover_letter || "").trim(),
      portfolio_url: String(values.portfolio_url || "").trim(),
      rolkat_application_trap: String(values.rolkat_application_trap || ""),
    };
  }

  function readFileAsArrayBuffer(file) {
    if (typeof file.arrayBuffer === "function") return file.arrayBuffer();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("Could not read the CV file."));
      reader.readAsArrayBuffer(file);
    });
  }

  async function submitApplication(apiUrl, payload, options = {}) {
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const apiPath = new URL(apiUrl, typeof window !== "undefined" ? window.location.href : "http://localhost").pathname;
    if (apiPath === "/api/applications") {
      const file = payload.resume;
      const bytes = new Uint8Array(await readFileAsArrayBuffer(file));
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const jsonPayload = {
        ...payload,
        resume: {
          name: file.name,
          type: file.type,
          size: file.size,
          content: btoa(binary),
        },
      };
      const response = await fetchImpl(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jsonPayload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || result.error || "Your application could not be submitted.");
      return result;
    }
    const formData = new FormData();
    Object.entries(payload).forEach(([key, value]) => {
      if (value !== null && value !== undefined) formData.append(key, value);
    });
    const headers = {};
    if (options.nonce) headers["X-WP-Nonce"] = options.nonce;
    const response = await fetchImpl(apiUrl, { method: "POST", headers, body: formData });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || result.error || "Your application could not be submitted.");
    return result;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { validateResume, validateApplication, filterJobs, buildApplicationPayload, submitApplication };
  }
  if (typeof window !== "undefined") {
    window.RolkatJobs = { validateResume, validateApplication, filterJobs, buildApplicationPayload, submitApplication };
  }

  if (typeof document === "undefined") return;
  const cards = [...document.querySelectorAll("[data-job-card]")];
  if (cards.length) {
    const jobs = cards.map((card) => ({
      element: card,
      title: card.querySelector("h2")?.textContent || "",
      department: card.dataset.department || "",
      location: card.dataset.location || "",
      job_type: card.dataset.jobType || "",
      searchText: card.dataset.search || "",
    }));
    const filters = document.querySelector("[data-jobs-filters]");
    const count = document.querySelector("[data-job-count]");
    const empty = document.querySelector("[data-jobs-empty]");
    const fillFilterOptions = (key) => {
      const select = filters?.querySelector(`[data-job-filter="${key}"]`);
      if (!select) return;
      const options = [...new Set(jobs.map((job) => job[key]).filter(Boolean))].sort();
      options.forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
      });
    };
    fillFilterOptions("department");
    fillFilterOptions("location");
    const applyFilters = () => {
      const matches = filterJobs(jobs, {
        search: filters?.querySelector("[data-job-search]")?.value || "",
        department: filters?.querySelector('[data-job-filter="department"]')?.value || "",
        location: filters?.querySelector('[data-job-filter="location"]')?.value || "",
        job_type: filters?.querySelector('[data-job-filter="job_type"]')?.value || "",
      });
      jobs.forEach((job) => { job.element.hidden = !matches.includes(job); });
      if (count) count.textContent = `${matches.length} ${matches.length === 1 ? "position" : "positions"}`;
      if (empty) empty.hidden = matches.length > 0;
    };
    filters?.addEventListener("input", applyFilters);
    filters?.addEventListener("change", applyFilters);
    applyFilters();
  }

  const form = document.querySelector("[data-job-application]");
  if (form) {
    const fileInput = form.querySelector('input[type="file"]');
    const fileLabel = form.querySelector("[data-resume-name]");
    const message = form.querySelector("[data-form-message]");
    const submit = form.querySelector("[data-submit-application]");
    const showMessage = (text, isError = false) => {
      if (!message) return;
      message.textContent = text;
      message.classList.toggle("is-error", isError);
      message.classList.toggle("is-success", !isError);
    };
    fileInput?.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const error = validateResume(file, window.rolkatJobs?.maxFileBytes || maxFileBytes);
      if (error) {
        fileInput.value = "";
        if (fileLabel) fileLabel.textContent = error;
        showMessage(error, true);
      } else if (fileLabel) {
        fileLabel.textContent = file.name;
        showMessage("");
      }
    });
    const dropZone = fileInput?.closest(".job-resume-drop");
    dropZone?.addEventListener("dragover", (event) => {
      event.preventDefault();
      dropZone.classList.add("is-dragging");
    });
    dropZone?.addEventListener("dragleave", () => dropZone.classList.remove("is-dragging"));
    dropZone?.addEventListener("drop", (event) => {
      event.preventDefault();
      dropZone.classList.remove("is-dragging");
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      const transfer = new DataTransfer();
      transfer.items.add(file);
      fileInput.files = transfer.files;
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      const file = fileInput?.files?.[0];
      const error = validateApplication(values, file);
      if (error) {
        showMessage(error, true);
        return;
      }
      if (!window.RolkatJobs || !window.rolkatJobs?.apiUrl) {
        showMessage("The application service is unavailable. Please try again later.", true);
        return;
      }
      submit.disabled = true;
      submit.textContent = "Submitting…";
      showMessage("");
      try {
        const payload = buildApplicationPayload(values, file);
        const result = await submitApplication(window.rolkatJobs.apiUrl, payload, {
          nonce: window.rolkatJobs.nonce,
        });
        showMessage(result.message || "Your application has been submitted.", false);
        form.reset();
        if (fileLabel) fileLabel.textContent = "Choose or drop your CV";
      } catch (submitError) {
        showMessage(submitError.message || "Your application could not be submitted.", true);
      } finally {
        submit.disabled = false;
        submit.textContent = "Submit application";
      }
    });
  }

  if (window.lucide?.createIcons) window.lucide.createIcons();
})();
