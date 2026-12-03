const JOB_TYPES = ["Full-time", "Part-time", "Contract", "Internship"];
const JOB_STATUSES = ["open", "closed", "draft"];
const APPLICATION_STATUSES = ["new", "reviewed", "shortlisted", "rejected"];
// CVs are sent as base64, which must fit within Vercel's 4.5 MB request limit.
const MAX_RESUME_BYTES = 3 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function hasDocxArchiveEntries(file) {
  const endSignature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const directorySignature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  let end = file.lastIndexOf(endSignature);
  while (end >= 0) {
    if (end + 22 <= file.length && end + 22 + file.readUInt16LE(end + 20) === file.length) break;
    end = file.lastIndexOf(endSignature, end - 1);
  }
  if (end < 0) return false;

  const entries = file.readUInt16LE(end + 10);
  const directorySize = file.readUInt32LE(end + 12);
  const directoryOffset = file.readUInt32LE(end + 16);
  const directoryEnd = directoryOffset + directorySize;
  if (directoryEnd > end) return false;

  const names = new Set();
  let offset = directoryOffset;
  for (let index = 0; index < entries; index += 1) {
    if (offset + 46 > directoryEnd || !file.subarray(offset, offset + 4).equals(directorySignature)) return false;
    const nameLength = file.readUInt16LE(offset + 28);
    const extraLength = file.readUInt16LE(offset + 30);
    const commentLength = file.readUInt16LE(offset + 32);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > directoryEnd) return false;
    names.add(file.subarray(offset + 46, offset + 46 + nameLength).toString("utf8"));
    offset = entryEnd;
  }
  return offset === directoryEnd && names.has("[Content_Types].xml") && names.has("word/document.xml");
}

function isPublicJob(job, today = new Date().toISOString().slice(0, 10)) {
  return job.status === "open" && (!job.deadline || job.deadline >= today);
}

function validateJob(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("Job data must be an object."), { statusCode: 400 });
  }
  const job = {
    title: String(input.title || "").trim(),
    department: String(input.department || "").trim(),
    location: String(input.location || "").trim(),
    job_type: String(input.job_type || ""),
    salary_range: String(input.salary_range || "").trim(),
    description: String(input.description || "").trim(),
    requirements: String(input.requirements || "").trim(),
    summary: String(input.summary || "").trim(),
    status: String(input.status || "open"),
    deadline: String(input.deadline || "").trim(),
  };
  if (!job.title || !job.department || !job.location || !job.description) {
    throw Object.assign(new Error("Title, department, location, and description are required."), { statusCode: 400 });
  }
  if (!JOB_TYPES.includes(job.job_type)) {
    throw Object.assign(new Error("Choose a valid job type."), { statusCode: 400 });
  }
  if (!JOB_STATUSES.includes(job.status)) {
    throw Object.assign(new Error("Choose a valid job status."), { statusCode: 400 });
  }
  if (job.deadline) {
    const parsedDate = new Date(`${job.deadline}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(job.deadline) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== job.deadline) {
      throw Object.assign(new Error("Enter a valid application deadline."), { statusCode: 400 });
    }
  }
  if (job.salary_range.length > 190 || job.title.length > 190 || job.department.length > 190 || job.location.length > 190) {
    throw Object.assign(new Error("Job title and details must be shorter than 190 characters."), { statusCode: 400 });
  }
  return job;
}

function validateApplication(input, job, today = new Date().toISOString().slice(0, 10)) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("Application data must be an object."), { statusCode: 400 });
  }
  if (!job || !isPublicJob(job, today)) {
    throw Object.assign(new Error("This job is no longer accepting applications."), { statusCode: 404 });
  }
  const applicant = {
    applicant_name: String(input.applicant_name || "").trim(),
    email: String(input.email || "").trim(),
    phone: String(input.phone || "").trim(),
    cover_letter: String(input.cover_letter || "").trim(),
    portfolio_url: String(input.portfolio_url || "").trim(),
  };
  if (!applicant.applicant_name || applicant.applicant_name.length > 190
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicant.email) || applicant.email.length > 190
    || !applicant.phone || applicant.phone.length > 60
    || applicant.cover_letter.length > 20000 || applicant.portfolio_url.length > 2048) {
    throw Object.assign(new Error("Enter your name, a valid email address, and phone number."), { statusCode: 400 });
  }
  if (applicant.portfolio_url) {
    try {
      const url = new URL(applicant.portfolio_url);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("invalid protocol");
    } catch {
      throw Object.assign(new Error("Enter a valid portfolio URL."), { statusCode: 400 });
    }
  }
  const resume = input.resume;
  if (!resume || typeof resume.content !== "string" || !resume.name) {
    throw Object.assign(new Error("Please attach your CV (PDF or DOCX, up to 3 MB)."), { statusCode: 400 });
  }
  const extension = String(resume.name).split(".").pop().toLowerCase();
  if (!["pdf", "docx"].includes(extension)) {
    throw Object.assign(new Error("Please upload a PDF or DOCX file."), { statusCode: 400 });
  }
  if (resume.size < 1 || resume.size > MAX_RESUME_BYTES) {
    throw Object.assign(new Error("CV files must be no larger than 3 MB."), { statusCode: 400 });
  }
  if ((extension === "pdf" && resume.type !== "application/pdf")
    || (extension === "docx" && resume.type !== DOCX_MIME)) {
    throw Object.assign(new Error("The CV file type does not match its extension."), { statusCode: 400 });
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(resume.content)) {
    throw Object.assign(new Error("The uploaded CV is not valid base64 data."), { statusCode: 400 });
  }
  const file = Buffer.from(resume.content, "base64");
  if (file.length !== resume.size || file.length > MAX_RESUME_BYTES || file.length < 1) {
    throw Object.assign(new Error("The uploaded CV size could not be verified."), { statusCode: 400 });
  }
  const validSignature = extension === "pdf"
    ? file.subarray(0, 5).toString("ascii") === "%PDF-"
    : file.subarray(0, 2).toString("ascii") === "PK";
  if (!validSignature) {
    throw Object.assign(new Error("The CV file contents are not a valid PDF or DOCX file."), { statusCode: 400 });
  }
  if (extension === "docx" && !hasDocxArchiveEntries(file)) {
    throw Object.assign(new Error("The DOCX file is not a valid Word document."), { statusCode: 400 });
  }
  return { ...applicant, resume: { extension, name: String(resume.name).replace(/[\\/]/g, "").slice(0, 255), file } };
}

module.exports = {
  APPLICATION_STATUSES,
  DOCX_MIME,
  JOB_STATUSES,
  JOB_TYPES,
  MAX_RESUME_BYTES,
  isPublicJob,
  hasDocxArchiveEntries,
  validateApplication,
  validateJob,
};
