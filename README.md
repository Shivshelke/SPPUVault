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
