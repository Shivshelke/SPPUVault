# 🧠 SPPUVault — SPPU PYQ Portal & Study Guides

A complete Previous Year Question Papers (PYQ), SGPA Calculator, and Study Guides portal for Savitribai Phule Pune University (SPPU) Engineering students (FE, SE, TE, BE — 2019, 2024 & 2025 Pattern).

## 🌐 Live Portal & Free Resources

- **Live Website:** [https://sppupyq.live](https://sppupyq.live/)
- **SPPU PYQ Drive (2024 / 2025 / 2019 Pattern):** [sppupyq.live/sppu-pyq-drive-2024-pattern](https://sppupyq.live/sppu-pyq-drive-2024-pattern)
- **SPPU SGPA & CGPA Calculator:** [sppupyq.live/sgpa-calculator](https://sppupyq.live/sgpa-calculator)
- **All SPPU Study Guides:** [sppupyq.live/articles](https://sppupyq.live/articles)
  - [SPPU 2024 & 2025 Pattern Passing Rules & Credit System](https://sppupyq.live/guides/sppu-2024-2025-pattern-passing-rules)
  - [SPPU SGPA & CGPA to Percentage Conversion Guide](https://sppupyq.live/guides/sppu-sgpa-cgpa-percentage-conversion-guide)
  - [FE Engineering Mathematics 1 & 2 Formula Guide](https://sppupyq.live/guides/fe-engineering-mathematics-1-2-formula-guide)
  - [FE Basic Electrical Engineering (BEE) Study Guide](https://sppupyq.live/guides/fe-basic-electrical-engineering-bee-guide)
  - [SE Data Structures and Algorithms (DSA) Exam Guide](https://sppupyq.live/guides/se-data-structures-dsa-exam-guide)
  - [SE Digital Electronics & Logic Design (DELD) Study Guide](https://sppupyq.live/guides/se-deld-digital-electronics-study-guide)

---

## Local development

Use Node.js 24 and run these commands from the project root.

```sh
npm ci
cp .env.example .env
```

Set MONGODB_URI to a development database and configure JWT_SECRET and the admin credentials in .env. Configure Cloudinary, Firebase, email, AI and payment credentials only for the integrations you use. Keep credentials out of Git.

```sh
npm run build
npm test
npm start
```

Open http://localhost:3000. Use npm run dev for automatic restarts. Missing database settings trigger static backups for the homepage, Drive and sitemap. Other database requests return HTTP 503. Backup pages do not guarantee PDF downloads during an outage.

## Architecture and releases

- server.js registers Express routes. routes/ handles APIs, accounts, payments and administration. models/ and utils/db.js use the MongoDB driver.
- worker.js adapts Express to Cloudflare Workers. wrangler.jsonc configures public assets and domains. Configure production secrets on the deployment platform.
- public/ contains frontend assets. Edit public/sgpa-calculator.html, public/js/calculator.js and public/css/calculator.css for calculator changes.
- Run npm run build after editing assets. Commit the regenerated Worker templates in utils/staticFiles.js, calculator index and public/sw.js. GitHub Actions checks reproducibility and runs the tests.
- Run individual maintenance utilities from the project root with node scripts/filename.js. These are legacy, manual tools. Review their database targets and dependencies first. Some permanently delete data.
- After deployment, check the sitemap, paper search, a download and calculator in production. Review Worker logs for database errors and exceptions.

## Study tools and operations

- Open /study for local bookmarks, recent previews, an exam date, new paper and banner notices, timed self-assessment and score scaling. Notification polling requires an open page and permission. It does not fetch university results.
- ZIP export accepts up to 10 unlocked saved PDFs, 40 MB combined. Hosts that block browser access or serve HTML need individual downloads. The PDF reader processes the first 20 pages per file locally. It has no OCR. Review the text before counting. Use one question per line, e.g. `Unit 2: Explain a queue [5 marks]`. Percentages refer only to tagged marks.
- AI review uses the existing active Premium flag and GEMINI_API_KEY. It sends the supplied text to Gemini only after an explicit action. The limit is 20 requests per student per UTC day. Premium sessions skip the portal ad loader. Pack types are single marketplace products containing a prepared resource. No recurring charges or automatic price changes are configured.
- In the admin dashboard, review filename suggestions and duplicates before batch upload. Counts reflect active homepage tabs over five minutes, download requests and unmatched alphabetic searches over 30 days. They do not verify completed downloads or unique individuals. The monitor workflow lists suspected broken paper IDs in its logs.
- The public health workflow checks the live site every six hours. The daily run samples up to 30 direct links. Optional Search Console inspection requires the GSC_CREDENTIALS secret with read access to the property and GSC_SITE variable if using a domain property. Configure GitHub Actions failure notifications for the operators.
- Backups are off until configured. Set repository variables BACKUP_BUCKET, BACKUP_REGION and AGE_RECIPIENT (public recipient only), secrets BACKUP_MONGODB_URI (read-only, database specified), BACKUP_ACCESS_KEY and BACKUP_SECRET_KEY (write-only private S3 prefix). Set ENABLE_BACKUPS to true after confirming network access. Keep the age identity offline. Verify a manual backup by decrypting and restoring into an isolated test database. Configure storage retention separately. The database archive does not include provider-hosted PDFs.

## Catalog accuracy

The homepage lists populated engineering collections. A file called FE-2024-Oct-2025-6581-Maths.pdf belongs to the 2024 syllabus and October 2025 exam session. Session pages use the FE/SE/TE/BE, syllabus, month and exam year sequence in filenames. Other filenames stay in their syllabus collection. Empty syllabus pages are excluded from indexing. In Admin → Files, verify the cover page before changing a pattern. No automatic relabeling runs against production.

The admin health panel can verify Gemini model access without generating content. Set GEMINI_STUDY_MODEL to a supported model ID if the default is unavailable. This check does not test paid generation or quota.
