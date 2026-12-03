# ROLKAT WordPress theme

Custom WordPress theme for **ROLKAT Financial Services SMC Ltd**, built to the Phase 1 SRS: public pages, property listings, team, contact form with spam protection, and admin-editable content.

## What is included

| Area | Delivery |
|---|---|
| Pages | Home, About, Services (3 lines), Team, Contact, Privacy |
| Content types | Services, Properties, Team, Enquiries (private) |
| Contact | Name, email, phone, subject, message · honeypot · email + saved enquiry · CSV export |
| Properties | Photo, title, price, location, status (Available / Sold / Rented), type filters |
| Job opportunities | `job_listing` posts, public open-role archive/detail pages, client-side filters, private CV applications and applicant review |
| Applicant privacy | Applications stored in a dedicated database table; PDF/DOCX CVs (5 MB max) are stored outside the web root and require an administrator to download |
| Contact extras | Click-to-call, WhatsApp float, working hours, Google Maps embed, social links |
| Brand defaults | Company profile phone, email, address and tagline |

## Install on WordPress

1. Copy the `rolkat` folder into `wp-content/themes/`.
2. Activate **Rolkat Financial Services** under **Appearance → Themes**.
3. On activation the theme creates **About**, **Contact**, **Privacy Policy** and a **Home** page (if missing). Assign **Settings → Reading → Your homepage displays** to the Home page.
4. Set **Appearance → Menus → Primary navigation** (or use the built-in fallback menu).
5. Edit contact details under **Appearance → Customize → ROLKAT contact details** and social URLs under **ROLKAT social links**.
6. Add **Services** (set business line), **Properties** (status + type), and **Team** (job title).
7. Configure SMTP/`wp_mail` so contact enquiries deliver reliably.
8. Install an SEO plugin if you need advanced sitemap/Search Console controls (basic meta descriptions are built in).
9. Recommended plugins: security/firewall, caching, backup.

## Job opportunities and applicant tracking

1. In WordPress Admin, open **Jobs → Add a job**. Do not use the local preview dashboard for live vacancies; its jobs are stored separately and do not sync to WordPress.
2. Enter the job title, department, location, job type, and full description. Add requirements, salary, and deadline as needed.
3. In **Job details**, set **Listing status** to **Open**. In the WordPress **Publish** panel, set the post status to **Published** and click **Publish** (or **Update** for an existing job). Leave the deadline blank or set it to today or a future date. Draft, closed, private, and expired jobs are not shown publicly and cannot receive applications.
4. Visit `/careers/` in a logged-out browser and open the role to confirm the public detail and application form. If `/careers/` returns a 404, open **Settings → Permalinks** and click **Save Changes** once. If the archive loads but is empty, check that the job is Published, its listing status is Open, its deadline has not passed, and any page cache has been cleared.
5. Applicants open the role from `/careers/`, complete the required name, email, and phone fields, attach a PDF or DOCX CV no larger than 5 MB, then submit. Use a staging site and test candidate for test applications rather than creating fake applications on the live site.
6. Review received applications under **Jobs → Applicants**. Update each candidate's status there; administrators can download CVs and export applicants to CSV.
7. Configure WordPress mail delivery (preferably SMTP). Applicants receive a confirmation email and the configured company/admin address receives a notification. Check SMTP delivery separately if applications are saved but emails do not arrive.
8. CVs are checked server-side and stored outside `ABSPATH` by default at its parent directory in `rolkat-private-applications`. Set `ROLKAT_PRIVATE_UPLOAD_DIR` in `wp-config.php` to an absolute, writable directory outside the public web root if needed. Back up this directory securely alongside the database.
9. Publish a privacy notice explaining applicant-data retention and access. Delete applications when no longer needed; deleting an application also removes its CV.

## Local preview (without WordPress)

This workspace includes a Node preview for design and admin training before hosting is ready:

```bash
npm install
npm run dev
```

- Public site: http://127.0.0.1:5173  
- Admin: http://127.0.0.1:5173/admin (user `admin`; set `ADMIN_PASSWORD` in `.env` first, see `.env.example`)  
- Without `DATABASE_URL`, content is stored in `data/site-data.json` and enquiries in the ignored `data/private-data.json`.
- With `DATABASE_URL` (a Postgres database, required on Vercel), enquiries, jobs, applications, CVs, admin logins and admin edits are stored in Postgres. Once a section (settings, images, services, properties or team) is edited in the admin portal, the database copy replaces that section of `site-data.json`.
- `npm run import:enquiries -- old-site-data.json` copies enquiries from an older `site-data.json`.
- Preview job and applicant data is stored in the ignored `data/job-applications.json`; private CV files go in ignored `data/job-uploads/`.
- Visit http://127.0.0.1:5173/careers to preview job listings and application forms. Manage test jobs/applicants at **Admin → Preview Jobs & Applicants**. Preview jobs and applications are stored locally, are not synchronized with WordPress, and do **not** send email. Review live-site applications through **WordPress Admin → Jobs → Applicants** and publish live vacancies through **WordPress Admin → Jobs**.
- Run `npm test` for Jest form/filter/API tests and the existing Node renderer tests.

The admin password can be changed in the admin **Site Settings** tab.

## Admin handover checklist

- [ ] Strong passwords for all WordPress users  
- [ ] SSL / HTTPS enforced on hosting  
- [ ] Weekly backups confirmed  
- [ ] Contact form test (email + Enquiries list)  
- [ ] WhatsApp and phone links tested on mobile  
- [ ] Sample properties / team / services published or cleared  
- [ ] Privacy policy reviewed with client  

## Phase 2 (out of scope here)

Online loan applications with uploads, client portal, payments / mobile money, advanced search, multi-language.
