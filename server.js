const { primary, subjectFilter } = require('./utils/subjects');
/**
 * SPPUVault — Main Server (MongoDB + Cloudinary)
 */
require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const jwtSessionMiddleware = require('./middleware/jwtSession');
const { connectDB, ObjectId } = require('./utils/db');
const { getStaticFile } = require('./utils/staticFiles');
const { BSC_NOTICE, getBscProgram, getLiveBscPrograms, evaluateBscLaunchGate } = require('./utils/bscConfig');
const path = require('path');
const BASE_DIR = typeof __dirname !== 'undefined' ? __dirname : (process.cwd ? process.cwd() : '');
const helmet = require('helmet');
const rateLimit = require('./utils/rateLimiter');
const mongoSanitize = require('express-mongo-sanitize');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Connect MongoDB (Native Driver) ───────────────────────────────────────────
if (typeof require !== 'undefined' && require.main === module) {
  connectDB().catch(err => console.error('[MongoDB Error]', err));
}

// Middleware to ensure DB is connected for database-reliant routes
const fallback = require('./utils/publicFallback');
const {examFilter} = require('./utils/catalogFacts');
const renderCatalog = require('./utils/renderCatalog');
const { catalogLinks, examYear, pageSize, archivePath } = require('./utils/catalog');
const ensureDbConnected = async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('Database connection failed in route middleware:', err);
    if (req.method === 'GET' && fallback.supports(req.originalUrl.split('?')[0])) {
      return fallback.send(req, res);
    }
    res.set('Retry-After', '10').status(503).json({ error: 'Database connection failed.' });
  }
};

// ── Middleware ────────────────────────────────────────────────────────────────
app.set('trust proxy', 1);

// Security headers
app.use(helmet({ 
  contentSecurityPolicy: false,
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));

// Prevent NoSQL Injection
app.use(mongoSanitize());

// Global API rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // limit each IP to 500 requests per windowMs
  message: { error: 'Too many requests from this IP, please try again after 15 minutes' }
});
// Catalog JSON supports rendering but should never become a search result.
app.get(['/api/config', '/api/files', '/api/marketplace/products', '/api/marketplace/product/:id', '/api/marketplace/related'], (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex');
  next();
});
app.use('/api', globalLimiter);
// Webhook must be parsed as raw body for signature verification
app.use('/api/payment/webhook', express.raw({ type: 'application/json' }));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(jwtSessionMiddleware);

// Canonical Domain Redirect: www.sppupyq.live and workers.dev -> sppupyq.live (excluding /api/*)
app.use((req, res, next) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  if (host.startsWith('www.sppupyq.live')) {
    return res.redirect(301, `https://sppupyq.live${req.originalUrl}`);
  }
  if (host.includes('workers.dev') && !req.path.startsWith('/api/')) {
    return res.redirect(301, `https://sppupyq.live${req.originalUrl}`);
  }
  if (host.includes('workers.dev') || host.includes('vercel.app')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});

// ── SEO Directory & Dynamic Injections Helper ─────────────────────────────────
const fs = require('fs');

function getSiteBaseUrl(req) {
  if (req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.get('host');
    if (host && !host.includes('localhost') && !host.includes('127.0.0.1') && !host.includes('workers.dev')) {
      return `${proto}://${host}`;
    }
  }
  return process.env.APP_URL || 'https://sppupyq.live';
}

function escapeText(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const { slugify, getSeoUrl } = require('./utils/catalog');

// Only cache resolved public names, never a DB connection or another Worker's promise.
const nameLists = new Map();
async function catalogNames(field, filter) {
  const key = JSON.stringify([field, filter]);
  const hit = nameLists.get(key);
  if (hit && hit.until > Date.now()) return hit.items;
  const values = await require('./models/File').distinct(field, { ...filter, contentType: 'regular' });
  const items = values.filter(Boolean);
  if (nameLists.size >= 256) nameLists.delete(nameLists.keys().next().value);
  nameLists.set(key, { items, until: Date.now() + 90000 });
  return items;
}

async function resolveBranchAndSubject(year, branchSlug, subjectSlug) {
  const filter = { year };
  if (branchSlug && year !== 'first') {
    const branches = await catalogNames('branch', filter);
    const short = branchSlug.replace(/-engineering$/, '');
    filter.branch = branches.find(b => slugify(b) === branchSlug) ||
      branches.find(b => slugify(b).replace(/-engineering$/, '') === short);
    if (!filter.branch) return null;
  }
  if (!subjectSlug) return { resolvedBranch: filter.branch };
  const subjects = await catalogNames('subject', filter);
  const matched = subjects.find(s => slugify(s) === subjectSlug.toLowerCase());
  const canonicalNames = [...new Set(subjects.map(s => primary(year, filter.branch, s)))];
  const resolvedSubject = matched ? primary(year, filter.branch, matched)
    : canonicalNames.find(s => slugify(s) === subjectSlug.toLowerCase());
  if (!resolvedSubject) return null;
  const related = canonicalNames.filter(s => slugify(s) && slugify(s) !== slugify(resolvedSubject))
    .sort().slice(0, 5).map(name => ({name, path: getSeoUrl(year, filter.branch, name)}));
  return { resolvedBranch: filter.branch, resolvedSubject, related };
}

let cachedSeoDirectory = null;
let lastSeoDirTime = 0;

async function generateSeoDirectory() {
  if (cachedSeoDirectory && (Date.now() - lastSeoDirTime < 1000 * 60 * 10)) {
    return cachedSeoDirectory;
  }

  try {
    const File = require('./models/File');
    const allCombinations = await File.aggregate([
      {$match:{contentType:'regular',year:{$in:['first','second','third','fourth']}}},
      {$group:{_id:{year:'$year',branch:'$branch'}}}
    ]);

    const directoryHtml = renderDirectory(allCombinations);
    cachedSeoDirectory = directoryHtml;
    lastSeoDirTime = Date.now();
    return directoryHtml;
  } catch (dirErr) {
    console.error('Directory generation error:', dirErr);
    return '';
  }
}

// ── IndexNow Key Verification & AI Markdown Content Negotiation ───────────────
const { INDEXNOW_KEY } = require('./utils/indexNow');
app.get(`/${INDEXNOW_KEY}.txt`, (req, res) => {
  res.type('text/plain').send(INDEXNOW_KEY);
});

app.use((req, res, next) => {
  if (
    req.method === 'GET' &&
    req.headers.accept &&
    req.headers.accept.includes('text/markdown') &&
    !req.path.startsWith('/api/') &&
    !req.path.startsWith('/admin/') &&
    !req.path.startsWith('/student/')
  ) {
    const base = getSiteBaseUrl(req);
    const md = `# SPPUVault — Savitribai Phule Pune University (SPPU) Engineering PYQs & Notes

> Free, organized portal for SPPU Previous Year Question Papers by syllabus and exam session (Insem & Endsem), Handwritten Notes, Solved Micros, and SGPA Calculator.

- **Current URL:** ${base}${req.originalUrl}
- **Homepage & Browser:** ${base}/
- **Complete PYQ Drive:** ${base}/sppu-pyq-drive-2024-pattern
- **SGPA & CGPA Calculator:** ${base}/sgpa-calculator
- **Marketplace (Topper Notes & Micros):** ${base}/marketplace
- **Study Guides & Passing Rules:** ${base}/articles
- **Full AI Directory:** ${base}/llms.txt
`;
    res.setHeader('Vary', 'Accept');
    return res.status(200).type('text/markdown; charset=utf-8').send(md);
  }
  next();
});

// ── Root SEO Route ────────────────────────────────────────────────────────────
function renderDirectory(allCombinations) {
    const grouped = {};
    for (const { _id: { year, branch } } of allCombinations) {
      if (!grouped[year]) grouped[year] = {
        label: year.charAt(0).toUpperCase() + year.slice(1) + ' Year',
        branches: new Set()
      };
      if (year === 'first' || branch) grouped[year].branches.add(year === 'first' ? 'FE' : branch);
    }

    let directoryHtml = `
<div class="seo-directory-section" style="margin-top: 5rem; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 4rem;">
  <details class="directory-section-collapse" style="background: rgba(255, 255, 255, 0.02); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 16px;">
    <summary style="padding: 1.5rem; font-size: 1.2rem; font-weight: 600; cursor: pointer; color: var(--accent); display: flex; justify-content: space-between; align-items: center; user-select: none; list-style: none;">
      <span style="font-family: 'Syne', sans-serif; font-size: 1.5rem; font-weight: 700;">View SPPU PYQ Catalog Directory</span>
      <span style="font-size: 1.2rem;">▼</span>
    </summary>
    <div style="padding: 0 1.5rem 1.5rem 1.5rem;">
      <p style="color: var(--text-secondary); text-align: left; font-size: 0.95rem; margin-top: 0.5rem; margin-bottom: 2rem; opacity: 0.8; line-height: 1.5;">
        Quickly navigate to Savitribai Phule Pune University previous year question papers by choosing your branch and subject catalog.
      </p>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem;">
`;

    const yearOrder = ['first', 'second', 'third', 'fourth'];
    yearOrder.forEach(yearKey => {
      const yearVal = grouped[yearKey];
      if (!yearVal || yearKey === 'first') return; // FE already has a year card and no branch choices.

      directoryHtml += `
    <div style="background: rgba(255, 255, 255, 0.01); border: 1px solid rgba(255, 255, 255, 0.04); border-radius: 16px; padding: 1.8rem; backdrop-filter: blur(10px); display: flex; flex-direction: column;" class="directory-card">
      <h3 style="font-family: 'Syne', sans-serif; font-size: 1.25rem; font-weight: 700; color: var(--accent); margin-top: 0; margin-bottom: 1.2rem; border-bottom: 2px solid rgba(99, 102, 241, 0.2); padding-bottom: 0.5rem;">${yearVal.label}</h3>
      <div style="display: flex; flex-direction: column; gap: 1.2rem; flex-grow: 1;">
`;

      for (const branch of [...yearVal.branches].sort()) {
        directoryHtml += `<a class="directory-branch-link" style="color:var(--accent);font-weight:600" href="${getSeoUrl(yearKey, branch, null)}">📁 SPPU ${escapeText(branch)}</a>`;
      }

      directoryHtml += `
      </div>
    </div>
`;
    });

    directoryHtml += `
      </div>
    </div>
  </details>
</div>
`;
    return directoryHtml;
}

// Public counts, exam sessions and branch names only. Replaced after the first successful refresh.
const seed = require('./utils/homeSeed.json');
const initialHome = {
  ...seed,
  links: seed.sessions.map(y => `<a href="/exams/${y}">${y} exams</a>`).join(' '),
  directory: renderDirectory(Object.entries(seed.branches).flatMap(([year, names]) =>
    names.map(branch => ({_id:{year,branch}}))))
};

async function readHome() {
  await connectDB();
  const File = require('./models/File');
  const [allFiles,directory] = await Promise.all([
    File.aggregate([
          {$match:examFilter},
          {$group:{_id:{year:'$year',pattern:'$pattern',session:{$cond:[{$regexMatch:{input:{$ifNull:['$originalName','']},regex:/^(FE|SE|TE|BE)[-_ ](2019|2024|2025)[-_ ][A-Za-z]{3}[-_ ]20[0-9]{2}/}},{$substrCP:['$originalName',12,4]},null]}},originalName:{$first:'$originalName'},count:{$sum:1}}},
          {$project:{year:'$_id.year',pattern:'$_id.pattern',originalName:1,count:1}}
        ]),
    generateSeoDirectory()
  ]);
  if (!directory || !allFiles.length) throw new Error('Incomplete catalog');
  const counts = {first:0,second:0,third:0,fourth:0};
  for (const f of allFiles) if (Object.hasOwn(counts,f.year)) counts[f.year]+=f.count;
  return {counts, directory, links:catalogLinks(allFiles,false),
    total:allFiles.reduce((sum,f)=>sum+f.count,0)};
}

function renderHome(base, {total, counts, links, directory}) {
    let html = getStaticFile('index.html').replace('<!-- catalog-links -->',links);
    html = html.replace(
        /<span class="stat-num" id="statTotal"><span class="skeleton"[^>]*><\/span><\/span>/,
        `<span class="stat-num" id="statTotal">${total}</span>`
      );
      ['first', 'second', 'third', 'fourth'].forEach(yr => {
        const re = new RegExp(`<div class="year-count" id="count-${yr}">[\\s\\S]*?<\\/div>`);
        html = html.replace(re, `<div class="year-count" id="count-${yr}">${counts[yr]} papers</div>`);
      });
    html = html.replace('<div id="seo-links-directory"></div>', directory);
    html = html.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
    html = html.replace(/https:\/\/sppuvault\.com/g, base);
    return html;
}

let snapshot = initialHome;
let nextUpdate = 0;
app.refreshHome = async () => {
  lastSeoDirTime = 0;
  snapshot = await readHome();
  return renderHome('https://sppupyq.live', snapshot);
};

app.get('/', (req,res) => {
  if (!process.env.MONGODB_URI) return fallback.send(req, res);
  res.setHeader('Cache-Control','public, max-age=60, s-maxage=300');
  res.type('html').send(renderHome(getSiteBaseUrl(req), snapshot));
  // Workers schedule their own isolated background job through waitUntil.
  if (!app.locals.edge && Date.now() >= nextUpdate) {
    nextUpdate = Date.now()+300000;
    setImmediate(() => app.refreshHome().catch(() => { nextUpdate = Date.now()+30000; }));
  }
});

// ── SGPA Calculator & B.Sc. Program Layer Routes ─────────────────────────────
app.get('/sgpa-calculator', (req, res) => {
  res.type('html').send(getStaticFile('sgpa-calculator.html'));
});

app.get('/bsc', (req, res) => {
  res.type('html').send(getStaticFile('bsc.html'));
});

// Resolve old B.Sc. CS links by branch and actual term, including cross-term syllabi.
app.get(/^\/bsc_cs-year-(fy|sy)-b-sc-cs-engineering(?:\/([a-z0-9-]+))?\/?$/i, ensureDbConnected, async (req, res, next) => {
  const program = getBscProgram('computer-science');
  if (program?.status !== 'live') return next();
  const year = req.params[0].toLowerCase();
  const subject = req.params[1]?.toLowerCase();
  const parent = '/bsc/computer-science/' + year;
  if (!subject) return res.redirect(301, parent);
  try {
    const config = program.years[year];
    const docs = await require('./models/File').find({
      year: program.yearKey, branch: config.branch, pattern: '2024', contentType: 'regular'
    }, 'subject semester').lean();
    const terms = new Set(docs.filter(f => slugify(f.subject) === subject).map(f => String(f.semester)));
    if (!terms.size) return res.status(404).send(getStaticFile('404.html'));
    if (terms.size > 1) return res.redirect(301, parent);
    const term = terms.has('any') ? 'any' :
      Object.keys(config.semesters).find(key => terms.has(config.semesters[key].semValue));
    if (!term) return res.status(404).send(getStaticFile('404.html'));
    return res.redirect(301, parent + '/' + term + '/' + subject);
  } catch (error) {
    return res.status(503).send('Catalog temporarily unavailable');
  }
});

// Gate non-live program URLs (Coming Soon & draft bsc_* routes, e.g. /bsc_aiml-year-..., /bca, /bcom, /bba, /mba, /bpharm)
app.get(/^\/(?:bsc_(?:it|ds|cyber|aiml|regular|cs)-year-[^/]+(?:\/.*)?|(?:bca|bcom|bba|mba|bpharm)(?:\/.*)?)$/i, (req, res) => {
  const base = getSiteBaseUrl(req);
  const p = req.path.toLowerCase();
  const seg = p.split('/').filter(Boolean)[0] || 'program';
  const label = seg.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  let html = getStaticFile('index.html');
  html = html.replace(/<meta name="robots"[^>]*>/gi, '<meta name="robots" content="noindex, follow">');
  html = html.replace(/<title>[^<]+<\/title>/i, `<title>${label} — Coming Soon | SPPUVault</title>`);
  html = html.replace(/<link rel="canonical"\s+href="[^"]+"/gi, `<link rel="canonical" href="${base}${req.path}"`);
  html = html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, `<h1>${label} — Coming Soon</h1>`);
  return res.status(200).type('text/html').send(html);
});

async function renderLiveBscProgram(req, res, programSlug, yearSlug, semSlug, subjectSlug) {
  const program = getBscProgram(programSlug);
  const base = getSiteBaseUrl(req);
  if (!program) return res.status(404).send(getStaticFile('404.html'));
  if (program.status !== 'live') {
    const label = (program && program.name) || programSlug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    let html = getStaticFile('bsc-computer-science.html') || getStaticFile('bsc.html') || getStaticFile('index.html');
    html = html.replace(/<meta name="robots"[^>]*>/gi, '<meta name="robots" content="noindex, follow">');
    if (!/name="robots"/i.test(html)) {
      html = html.replace('</head>', '  <meta name="robots" content="noindex, follow">\n</head>');
    }
    html = html.replace(/<title>[^<]+<\/title>/i, `<title>${label} — Coming Soon | SPPUVault</title>`);
    html = html.replace(/<link rel="canonical"\s+href="[^"]+"/gi, `<link rel="canonical" href="${base}${req.path}"`);
    return res.status(200).type('text/html').send(html);
  }

  let html = getStaticFile('bsc-computer-science.html');
  const yearCfg = yearSlug ? program.years?.[yearSlug.toLowerCase()] : null;
  if (yearSlug && !yearCfg) {
    return res.status(404).type('text/html').send(getStaticFile('404.html') || '<!DOCTYPE html><html><body><h1>404 Not Found</h1></body></html>');
  }
  const branchName = yearCfg ? yearCfg.branch : '';
  const semCfg = semSlug === 'any' && subjectSlug ? { semValue: 'any' } :
    (yearCfg && semSlug) ? yearCfg.semesters?.[semSlug.toLowerCase()] : null;

  // Enforce 2024 Pattern only server-side for B.Sc. programs
  const query = { year: program.yearKey, contentType: 'regular', pattern: '2024' };
  if (semSlug && !semCfg) return res.status(404).send(getStaticFile('404.html'));

  // Launch criteria apply to the full program, before narrowing to a semester.
  let allProgramFiles;
  try {
    allProgramFiles = await require('./models/File').find(query).sort({ uploadDate: -1 }).lean();
  } catch (err) {
    console.error('renderLiveBscProgram error:', err);
    return res.status(503).send('Catalog temporarily unavailable');
  }
  const gate = evaluateBscLaunchGate(program, allProgramFiles);
  let subjectName = '';
  const matchedFiles = allProgramFiles.filter(f =>
    (!branchName || f.branch === branchName) &&
    (!semCfg || String(f.semester) === semCfg.semValue) &&
    (!subjectSlug || slugify(f.subject) === subjectSlug.toLowerCase()));
  if (yearSlug && !matchedFiles.length) return res.status(404).send(getStaticFile('404.html'));
  if (subjectSlug) subjectName = matchedFiles[0].subject;
  if (!gate.eligible || semSlug === 'any') {
    html = html.replace('<meta name="robots" content="index, follow">', '<meta name="robots" content="noindex, follow">');
  }

  const label = [subjectName, branchName || program.name, semCfg?.label].filter(Boolean).join(' — ');
  const subjectDesc = (subjectName && program.subjectDescriptions?.[subjectName]) ||
    `Download verified SPPU ${label} (2024 Pattern) previous year question papers in PDF format without login. ${BSC_NOTICE}`;
  const canonicalPath = subjectSlug
    ? `/bsc/${program.slug}/${yearSlug}/${semSlug || 'sem-1'}/${subjectSlug}`
    : (yearSlug ? `/bsc/${program.slug}/${yearSlug}${semSlug ? '/' + semSlug : ''}` : `/bsc/${program.slug}`);

  if (req.path !== canonicalPath.toLowerCase()) return res.redirect(301, canonicalPath.toLowerCase());
  const pageTitle = label + ' Question Papers (2024 Pattern) | SPPUVault';
  const pageUrl = base + canonicalPath;
  html = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, (_, json) => {
    const schema = JSON.parse(json);
    Object.assign(schema['@graph'][0], { name: pageTitle, url: pageUrl, description: subjectDesc });
    return `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`;
  }).replace(/(<meta property="og:(title|description|url)" content=")[^"]*"/g,
    (_, prefix, key) => prefix + escapeText({ title: pageTitle, description: subjectDesc, url: pageUrl }[key]) + '"');
  const ssrEsc = s => String(s || '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  const ssrCards = matchedFiles.length
    ? matchedFiles.map(f => `
        <div class="file-card" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.05rem;display:flex;flex-direction:column;justify-content:space-between;gap:0.7rem;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
              <span style="font-size:0.72rem;font-weight:700;padding:3px 8px;border-radius:6px;background:var(--accent-subtle);color:var(--accent-text);">${ssrEsc(f.subject || branchName)}</span>
              <span style="font-size:0.72rem;color:var(--muted);">2024 Pattern${f.semester ? ' · Sem ' + ssrEsc(f.semester) : ''}</span>
            </div>
            <div style="font-weight:700;color:var(--text);font-size:0.93rem;line-height:1.4;word-break:break-word;">${ssrEsc(f.originalName || f.subject)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <a href="/api/view/${f._id}" target="_blank" rel="noopener" class="btn-ghost small" style="flex:1;text-align:center;text-decoration:none;">👁 Preview</a>
            <a href="/api/download/${f._id}" rel="nofollow" class="btn-primary small" style="flex:1;text-align:center;text-decoration:none;">⬇ Download</a>
          </div>
        </div>`).join('')
    : '';

  if (subjectName) html = html.replace(/(<h1 id="bcsPageHeading">).*?(<span)/, `$1SPPU ${ssrEsc(subjectName)} $2`);
  html = html
    .replace(/<title>.*?<\/title>/is, `<title>${ssrEsc(label)} Question Papers (2024 Pattern) | SPPUVault</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/i, `<meta name="description" content="${ssrEsc(subjectDesc)}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${base}${canonicalPath}" />`)
    .replace('<div id="bscSsrContext"></div>', `<div id="bscSsrContext" style="margin-bottom:1rem;color:var(--text-secondary);font-size:0.94rem;">${ssrEsc(subjectDesc)}</div>`)
    .replace('<!--SSR_PAPERS-->', ssrCards);

  return res.type('html').send(html);
}

app.get(['/bsc/:programSlug', '/bsc/:programSlug/:yearSlug', '/bsc/:programSlug/:yearSlug/:semSlug', '/bsc/:programSlug/:yearSlug/:semSlug/:subjectSlug'], ensureDbConnected, async (req, res) => {
  const { programSlug, yearSlug, semSlug, subjectSlug } = req.params;
  return renderLiveBscProgram(req, res, programSlug, yearSlug, semSlug, subjectSlug);
});

app.get(['/bsc-computer-science', '/bsc-computer-science/:branchSlug', '/bsc-computer-science/:branchSlug/:subjectSlug'], ensureDbConnected, async (req, res) => {
  const { branchSlug, subjectSlug } = req.params;
  const yrMap = { 'fy-bsc-cs': 'fy', 'sy-bsc-cs': 'sy', 'ty-bsc-cs': 'ty' };
  const semMap = { 'fy-bsc-cs': 'sem-1', 'sy-bsc-cs': 'sem-3', 'ty-bsc-cs': 'sem-5' };
  const ySlug = branchSlug ? (yrMap[branchSlug.toLowerCase()] || 'fy') : null;
  const sSlug = branchSlug ? (semMap[branchSlug.toLowerCase()] || 'sem-1') : null;
  return renderLiveBscProgram(req, res, 'computer-science', ySlug, sSlug, subjectSlug);
});

const {publicProduct} = require('./utils/marketSeo');
app.get(['/marketplace','/marketplace.html'], ensureDbConnected, async (req,res) => {
  try {
    const rows = await require('./models/Product').find({isPublished:true},'slug title year branch price').lean();
    const links = rows.map(p => '<a class="product-card" style="padding:1rem" href="/product?id=' +
      encodeURIComponent(p.slug || p._id) + '">' + escapeText(publicProduct(p).seoTitle) + '</a>').join('');
    res.type('html').send(getStaticFile('marketplace.html').replace(/(id="productGrid">)[\s\S]*?<\/main>/,
      (_,open) => open + links + '</main>'));
  } catch { res.sendStatus(503); }
});

// ── Product SEO Route ─────────────────────────────────────────────────────────
app.get(['/product', '/product.html'], ensureDbConnected, async (req, res, next) => {
  const productId = req.query.id;
  if (!productId || typeof productId !== 'string') {
    return res.status(404).send(getStaticFile('404.html'));
  }

  try {
    const Product = require('./models/Product');
    let p;
    if (ObjectId.isValid(productId)) {
      p = await Product.findById(productId);
    }
    if (!p) {
      p = await Product.findOne({ slug: productId });
    }
    if (!p || !p.isPublished) return res.status(404).send(getStaticFile('404.html'));
    p = publicProduct(p);
    const path = '/product?id=' + encodeURIComponent(p.slug || p._id);
    const base = getSiteBaseUrl(req);
    const prodUrl = base + path;
    const prodDesc = p.seoDescription;
    const prodImage = base + p.thumbnailUrl;
    const prodPrice = p.price || 0;
    const prodTitle = p.seoTitle;
    let html = getStaticFile('product.html');

    const productSchema = {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": p.title,
      "description": prodDesc,
      "image": prodImage,
      "category": p.contentType || "Study Material",
      "offers": {
        "@type": "Offer",
        "url": prodUrl,
        "priceCurrency": "INR",
        "price": prodPrice.toString(),
        "availability": "https://schema.org/InStock",
        "seller": {
          "@type": "Organization",
          "name": "SPPUVault"
        }
      }
    };

    const meta = { description: prodDesc, 'og:description': prodDesc, 'og:title': prodTitle,
      'og:image': prodImage, 'og:url': prodUrl };
    const fields = { pTitle: p.title, pDesc: p.description || p.title, pPrice: '₹' + prodPrice,
      pCategory: (p.contentType || 'Material').toUpperCase(), pBranch: p.branch || 'Any',
      pSem: 'Semester ' + (p.semester || 'Any') };
    html = html
      .replace(/<title>[^<]+<\/title>/, () => '<title>' + escapeText(prodTitle) + '</title>')
      .replace(/<link rel="canonical"[^>]*>/, () => '<link rel="canonical" href="' + escapeText(prodUrl) + '" />')
      .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*"/g,
        (tag, prefix, key) => Object.hasOwn(meta, key) ? prefix + escapeText(meta[key]) + '"' : tag)
      .replace(/(<[^>]+ id="(pTitle|pDesc|pPrice|pCategory|pBranch|pSem)"[^>]*>)[^<]*/g,
        (_, prefix, id) => prefix + escapeText(fields[id]))
      .replace('</head>', () => '<script id="product-schema-jsonld" type="application/ld+json">' +
        JSON.stringify(productSchema).replace(/</g, '\\u003c') + '</script></head>');
    res.type('html').send(html);
  } catch (err) {
    console.error('SEO Product Error:', err);
    res.status(503).send('Product temporarily unavailable');
  }
});

// ── Complete SPPU PYQ Drive 2024 Pattern Route ────────────────────────────────
app.get('/exams/:session(20[0-9]{2})', ensureDbConnected, require('./routes/patterns'));
app.get('/papers/:pattern(2019|2024|2025)', ensureDbConnected, require('./routes/patterns'));
app.get('/sppu-pyq-drive-2024-pattern', ensureDbConnected, async (req, res) => {
  try {
    const base = getSiteBaseUrl(req);
    const File = require('./models/File');
    let html = getStaticFile('sppu-pyq-drive-2024-pattern.html');

    const files = await File.find({ contentType: 'regular', pattern:{$ne:'2019'} })
      .sort({ isPinned: -1, uploadDate: -1 })
      .lean();

    const sectionsHtml = require('./utils/drive')(files, getSeoUrl);

    html = html.replace(
      /<div class="stat-pill">📚 Total Papers: <span>[^<]*<\/span><\/div>/,
      `<div class="stat-pill">📚 Total Papers: <span>${files.length}</span></div>`
    );

    const startMarker = '<div id="driveSectionsWrapper">';
    const endMarker = '<div class="drive-cta-box">';
    const startIdx = html.indexOf(startMarker);
    const endIdx = html.indexOf(endMarker);
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      html = html.slice(0, startIdx + startMarker.length) + '\n' + sectionsHtml + '\n    </div>\n\n    ' + html.slice(endIdx);
    }

    const directoryHtml = await generateSeoDirectory();
    html = html.replace('<div id="seo-links-directory"></div>', directoryHtml);
    html = html.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
    html = html.replace(/https:\/\/sppuvault\.com/g, base);
    if (!String(req.headers.host || '').includes('workers.dev')) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    }
    res.type('html').send(html);
  } catch (err) {
    console.error('PYQ Drive render error:', err);
    fallback.send(req, res);
  }
});


// ── Dynamic LLMs.txt for AI Crawlers (Both Domains Supported) ────────────────
app.get('/llms.txt', (req, res) => {
  try {
    const base = getSiteBaseUrl(req);
    let content = getStaticFile('llms.txt');
    content = content.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
    res.type('text/plain; charset=utf-8').send(content);
  } catch (e) {
    res.type('text/plain; charset=utf-8').send(getStaticFile('llms.txt'));
  }
});

app.get('/llms-full.txt', (req, res) => {
  try {
    const base = getSiteBaseUrl(req);
    let content = getStaticFile('llms-full.txt');
    content = content.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
    res.type('text/plain; charset=utf-8').send(content);
  } catch (e) {
    res.type('text/plain; charset=utf-8').send(getStaticFile('llms-full.txt'));
  }
});

// ── Dynamic Domain Middleware for Static HTML Files ───────────────────────────
app.use((req, res, next) => {
  if (req.method === 'GET' && (req.path.endsWith('.html') || req.path === '/index.html')) {
    const filePath = req.path.replace(/^\//, '');
    const fullPath = path.join(BASE_DIR, 'public', filePath);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      try {
        const base = getSiteBaseUrl(req);
        let content = fs.readFileSync(fullPath, 'utf8');
        content = content.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
        res.type('text/html; charset=utf-8');
        return res.send(content);
      } catch (e) {
        return next();
      }
    }
  }
  next();
});

// ── Static files ──────────────────────────────────────────────────────────────
// Only immutable files with a new filename on every revision.
app.use('/assets/versioned', express.static(path.join(BASE_DIR, 'public/assets/versioned'), {
  maxAge: '1y', immutable: true, index: false
}));
app.use(express.static(path.join(BASE_DIR, 'public'), { extensions: ['html'] }));

// ── SEO Files ─────────────────────────────────────────────────────────────────
app.get('/robots.txt', (req, res) => {
  const base = getSiteBaseUrl(req);
  res.type('text/plain');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.send(`User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

# Google uses the most specific group. Keep transactions and downloads blocked.
User-agent: Googlebot
Allow: /
Disallow: /admin/
Disallow: /api/
Allow: /api/marketplace/preview/
Allow: /api/marketplace/products$
Allow: /api/marketplace/product/
Allow: /api/config$
Allow: /api/files?year=

# Dedicated crawler groups do not inherit the wildcard rules.
User-agent: GPTBot
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: ChatGPT-User
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: Google-Extended
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: ClaudeBot
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: Claude-User
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: Claude-SearchBot
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: PerplexityBot
Allow: /
Disallow: /admin/
Disallow: /api/
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: CCBot
Disallow: /

Sitemap: ${base}/sitemap.xml`);
});

// ── Google AdSense ads.txt ────────────────────────────────────────────────────
app.get('/ads.txt', (req, res) => {
  res.type('text/plain');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.send('google.com, pub-6906861946957043, DIRECT, f08c47fec0942fa0');
});

app.get('/sitemap.xml', ensureDbConnected, async (req, res) => {
  try {
    const base = getSiteBaseUrl(req);
    const File = require('./models/File');
    // Never publish an incomplete cursor as a successful sitemap.
    async function inventory(model, filter, fields) {
      const [rows, count] = await Promise.all([
        model.find(filter, fields).lean(), model.countDocuments(filter)
      ]);
      if (rows.length !== count) throw new Error('Sitemap inventory changed during generation');
      return rows;
    }
    const urlsMap = new Map(); // url -> { lastmod, priority }
    const addUrl = (u, priority = '0.7', lastmod = null) => {
      u = u.replace('/second-year-aiml-engineering/data-structures-algoriths', '/second-year-aiml-engineering/data-structures-algorithms');
      const previous = urlsMap.get(u);
      if (!previous || (lastmod && lastmod > (previous.lastmod || ''))) {
        urlsMap.set(u, { priority: previous?.priority || priority, lastmod });
      }
    };

    addUrl(`${base}/`, '1.0');
    addUrl(`${base}/articles`, '0.8');
    for (const slug of ['study','revision-hi','revision-mr']) addUrl(`${base}/${slug}`, '0.7');
    for (const page of ['privacy-policy','terms','disclaimer']) addUrl(base+'/'+page, '0.3');
    addUrl(`${base}/about`, '0.6');
    addUrl(`${base}/contact`, '0.6');
    addUrl(`${base}/sgpa-calculator`, '0.8');
    addUrl(`${base}/sppu-previous-year-question-paper-2024-pattern`, '0.8');
    addUrl(`${base}/sppu-pyq-drive-2024-pattern`, '0.9');
    addUrl(`${base}/sppu-dsa-question-paper-2024-pattern`, '0.8');
    addUrl(`${base}/deld-subject-in-engineering`, '0.8');
    addUrl(`${base}/sppu-m2-pyq`, '0.8');
    addUrl(`${base}/bsc`, '0.8');
    for (const prog of getLiveBscPrograms()) {
      const papers = await inventory(File, { year: prog.yearKey, contentType: 'regular', pattern: '2024' }, 'branch semester subject uploadDate');
      if (!evaluateBscLaunchGate(prog, papers).eligible) continue;
      addUrl(`${base}/bsc/${prog.slug}`, '0.8');
      for (const paper of papers) {
        const year = Object.entries(prog.years).find(([, y]) => y.branch === paper.branch);
        const sem = year && Object.entries(year[1].semesters).find(([, s]) => s.semValue === String(paper.semester));
        const subject = slugify(paper.subject);
        if (!sem || !subject) continue;
        const lm = paper.uploadDate ? new Date(paper.uploadDate).toISOString().slice(0, 10) : null;
        addUrl(`${base}/bsc/${prog.slug}/${year[0]}/${sem[0]}/${subject}`, '0.7', lm);
      }
    }
    [
      'sppu-2024-2025-pattern-passing-rules',
      'fe-engineering-mathematics-1-2-formula-guide',
      'se-data-structures-dsa-exam-guide',
      'se-deld-digital-electronics-study-guide',
      'fe-basic-electrical-engineering-bee-guide',
      'sppu-sgpa-cgpa-percentage-conversion-guide',
      'sppu-bsc-cs-2024-pattern-guide',
      'sppu-bsc-cs-fy-sy-exam-marks-guide'
    ].forEach(gSlug => addUrl(`${base}/guides/${gSlug}`, '0.7'));

    // Add Year & Branch catalog pages (skip empty subject shells to save crawl budget)
    const yearOrder = ['first', 'second', 'third', 'fourth'];
    // Populate Engineering Subject URLs only where actual files exist in DB (with real lastmod from uploadDate)
    const files = await inventory(File, { contentType: 'regular', year: { $in: yearOrder } }, 'year branch subject uploadDate pattern originalName');
    if (!files.length) throw new Error('Empty engineering inventory');
    const archiveCounts = new Map();
    const addArchive = (path, lm) => {
      const count = (archiveCounts.get(path) || 0) + 1;
      archiveCounts.set(path, count);
      addUrl(base + path, '0.8', lm);
      if (count > pageSize && (count - 1) % pageSize === 0) {
        addUrl(base + archivePath(path, Math.ceil(count / pageSize)), '0.6');
      }
    };
    files.forEach(f => {
      const lm = f.uploadDate ? new Date(f.uploadDate).toISOString().split('T')[0] : null;
      const session = examYear(f);
      if (session) addArchive('/exams/'+session, lm);
      const pattern = f.pattern || '2024';
      if (['2019','2024','2025'].includes(pattern)) addArchive('/papers/'+pattern, lm);
      if (f.year) {
        addUrl(`${base}${getSeoUrl(f.year, null, null)}`, '0.8', lm);
        if (f.year === 'first') {
          if (f.subject) {
            addUrl(`${base}${getSeoUrl('first', 'FE', f.subject)}`, '0.7', lm);
          }
        } else if (f.branch) {
          addUrl(`${base}${getSeoUrl(f.year, f.branch, null)}`, '0.8', lm);
          if (f.subject) {
            addUrl(`${base}${getSeoUrl(f.year, f.branch, f.subject)}`, '0.7', lm);
          }
        }
      }
    });

    addUrl(base + '/marketplace', '0.7');
    // Populate published Marketplace Products into sitemap
    {
      const Product = require('./models/Product');
      const marketplaceProducts = await inventory(Product, { isPublished: true }, '_id slug updatedAt createdAt');
      marketplaceProducts.forEach(prod => {
        const prodIdentifier = publicProduct(prod).slug;
        if (prodIdentifier) {
          const dt = prod.updatedAt || prod.createdAt;
          const lm = dt ? new Date(dt).toISOString().split('T')[0] : null;
          addUrl(`${base}/product?id=${encodeURIComponent(prodIdentifier)}`, '0.5', lm);
        }
      });
    }

    const cleanedEntries = Array.from(urlsMap.entries());

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${cleanedEntries.map(([url, meta]) => `  <url>
    <loc>${url.replace(/&/g, '&amp;')}</loc>${meta.lastmod ? `\n    <lastmod>${meta.lastmod}</lastmod>` : ''}
    <priority>${meta.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

    res.header('Content-Type', 'text/xml');
    res.header('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600');
    res.send(sitemap.trim());
  } catch (err) {
    console.error('Sitemap generation error:', err);
    return fallback.send(req, res);
  }
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/auth', require('./routes/auth'));
app.use('/api', ensureDbConnected, require('./routes/api'));
app.use('/admin', ensureDbConnected, (req,res,next) => {
  if (!app.locals.edge && /^(POST|DELETE|PUT)$/.test(req.method) &&
      /^\/(upload|files\/[^/]+(?:\/(pattern|library))?)\/?$/.test(req.path)) {
    res.once('finish', () => {
      if (res.statusCode < 300) app.refreshHome().catch(() => { nextUpdate = 0; });
    });
  }
  next();
}, require('./routes/admin'));
app.use('/student', ensureDbConnected, require('./routes/student'));
app.use('/api/marketplace', ensureDbConnected, require('./routes/marketplace'));
app.use('/api/payment', ensureDbConnected, require('./routes/payment'));



// ── 301 Redirect for legacy Catalog URLs ──────────────────────────────────────
app.get('/catalog/:year/:branch?/:subject?', (req, res) => {
  const { year, branch, subject } = req.params;
  const newUrl = getSeoUrl(year, branch, subject);
  return res.redirect(301, newUrl);
});

// ── 301 Redirects for typo slugs, short aliases, and bogus pattern URLs ───────
app.get(/^\/(third|final)-year-instrumentation-engineering\/?$/, (req, res) => {
  res.redirect(301, '/' + req.params[0] + '-year-instrumentation-and-control-engineering');
});
app.get('/second-year-mechanical-engineering/universal-human-values-and-professional-ethics', (req, res) => {
  res.redirect(301, '/second-year-mechanical-engineering/universal-human-values');
});
app.get('/second-year-aiml-engineering/data-structures-algoriths', (req, res) => {
  return res.redirect(301, '/second-year-aiml-engineering/data-structures-algorithms');
});
app.get(['/sppu-2025-pattern','/sppu-pyq-2025-pattern','/sppu-question-paper-2025-pattern'], (req,res)=>res.redirect(302,'/papers/2025'));
app.get(['/sppu-question-paper-2019-pattern','/sppu-pyq-2019-pattern'], (req,res)=>res.redirect(301,'/papers/2019'));
app.get('/deld', (req, res) => {
  return res.redirect(301, '/second-year-computer-engineering/digital-electronics-and-logic-design');
});
app.get('/m2', (req, res) => {
  return res.redirect(301, '/first-year-fe-engineering/engineering-mathematics-ii');
});
app.get('/dsa', (req, res) => {
  return res.redirect(301, '/second-year-computer-engineering/data-structures-and-algorithms');
});


// ── Catalog SEO Dynamic Meta Injection ────────────────────────────────────────
app.get('/:yearSlug/:subjectSlug?', ensureDbConnected, async (req, res, next) => {
  try {
    console.log('[Catalog] 1. Request params:', req.params);
    const base = getSiteBaseUrl(req);
    const { yearSlug, subjectSlug } = req.params;
    

    // Regex to match the new SEO-friendly year slugs e.g., first-year-fe-engineering
    const match = yearSlug.match(/^(first|second|third|fourth|final)-year-(.+)$/);
    if (!match) {
      return next(); // Not a catalog route, pass to the next handler
    }
    
    let year = match[1];
    if (year === 'final') year = 'fourth';
    
    let branchSlug = match[2];
    if (branchSlug === 'fe-engineering') {
      branchSlug = 'fe';
    } else if (branchSlug === 'engineering') {
      branchSlug = null; // Bare year page
    }

    const route = await resolveBranchAndSubject(year, branchSlug, subjectSlug);
    if (!route) return res.status(404).send(getStaticFile('404.html'));
    const { resolvedBranch, resolvedSubject, related } = route;
    console.log('[Catalog] 2. Resolved branch/subject:', resolvedBranch, resolvedSubject);

    const formattedYear = year.charAt(0).toUpperCase() + year.slice(1);
    const formattedBranch = year === 'first' ? 'FE' : resolvedBranch;
    const formattedSubject = resolvedSubject;
    const canonicalPath = getSeoUrl(year, formattedBranch, formattedSubject);
    if ((year === 'first' && branchSlug && branchSlug !== 'fe') ||
        (year !== 'first' && (branchSlug === 'fe' || (subjectSlug && !branchSlug)))) {
      return res.status(404).send(getStaticFile('404.html'));
    }

    // Construct Breadcrumbs
    const breadcrumbList = [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": `${base}/`
      }
    ];

    if (year) {
      breadcrumbList.push({
        "@type": "ListItem",
        "position": 2,
        "name": `${formattedYear} Year`,
        "item": `${base}${getSeoUrl(year, null, null)}`
      });
    }

    if (branchSlug && year !== 'first') {
      breadcrumbList.push({
        "@type": "ListItem",
        "position": 3,
        "name": formattedBranch,
        "item": `${base}${getSeoUrl(year, branchSlug, null)}`
      });
    }

    if (subjectSlug) {
      const pos = breadcrumbList.length + 1;
      const urlPath = `${base}${getSeoUrl(year, branchSlug || 'FE', subjectSlug)}`;
      breadcrumbList.push({
        "@type": "ListItem",
        "position": pos,
        "name": formattedSubject,
        "item": urlPath
      });
    }

    const breadcrumbSchema = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": breadcrumbList
    };

    // Query files from DB
    let files = [];
    try {
      const File = require('./models/File');
      const query = { contentType: 'regular' };
      if (year) query.year = year;
      if (year !== 'first' && formattedBranch) {
        query.branch = new RegExp(`^${formattedBranch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      }
      if (subjectSlug && formattedSubject) {
        query.subject = subjectFilter(year, formattedBranch, formattedSubject);
      }

      const fields = subjectSlug ? 'year branch subject semester subjectCode pattern session originalName examType downloadGate.enabled' : 'branch subject pattern originalName';
      files = await File.find(query, fields).sort({ isPinned: -1, uploadDate: -1 }).lean();
      console.log('[Catalog] 3. Files fetched:', files.length);
    } catch (dbErr) {
      console.error('[Catalog] Failed to fetch files:', dbErr);
      return res.status(503).send('Catalog temporarily unavailable');
    }
    if (!files.length) return res.status(404).send(getStaticFile('404.html'));
    if (req.path !== canonicalPath) return res.redirect(301, canonicalPath);

    // Only published public metadata, matched with the same rules as the client API.
    let materials = [];
    if (formattedBranch) {
      try {
        const Product = require('./models/Product');
        const filter = {isPublished: true, year, branch: formattedBranch};
        if (!formattedSubject) {
          materials = await Product.find(filter, 'slug title').lean();
        } else {
          if (year === 'first') delete filter.branch;
          const products = await Product.find(filter,
            'title slug description year branch pattern subject contentType price isPublished').sort({createdAt:-1}).lean();
          const {subjectMaterials: match} = require('./utils/marketSeo');
          const patterns = new Set(files.map(f => String(f.pattern)));
          materials = [...patterns].flatMap(pattern => match(products, files, {
            year, branch: formattedBranch, subject: formattedSubject, pattern
          }));
        }
      } catch (err) {
        console.warn('Related materials unavailable', err.message);
      }
    }
    for (const file of files) file.subject = primary(year, file.branch, file.subject);
    const html = renderCatalog({
      materials, related,
      template: getStaticFile('index.html'), files, base, canonicalPath, breadcrumbSchema,
      year, branch: formattedBranch, subject: formattedSubject, getSeoUrl, escapeText
    });

    console.log('[Catalog] 4. Sending generated HTML, length:', html.length);
    if (!String(req.headers.host || '').includes('workers.dev')) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
    }
    res.type('html').send(html);
  } catch (err) {
    console.error('[Catalog] Render failed:', err);
    res.status(503).send('Catalog temporarily unavailable');
  }
});

// ── Catch-all Programmatic SEO Route ──────────────────────────────────────────
app.get('*', ensureDbConnected, async (req, res) => {
  try {
    const base = getSiteBaseUrl(req);
    const urlPath = req.path.substring(1).replace(/\/$/, '').toLowerCase();
    const File = require('./models/File');
    
    // Only published landing pages should generate indexable keyword pages.
    const published = ['sppu-previous-year-question-paper-2024-pattern', 'sppu-dsa-question-paper-2024-pattern',
      'deld-subject-in-engineering', 'sppu-m2-pyq'];
    if (published.includes(urlPath)) {
      if (req.path !== '/' + urlPath) return res.redirect(301, '/' + urlPath);
      let html = getStaticFile('index.html');
      html = html.replace(/https:\/\/sppupyq\.vercel\.app/g, base);
    html = html.replace(/https:\/\/sppuvault\.com/g, base);
      
      let title = '';
      let description = '';
      let searchKeyword = '';
      let customHeading = '';
      let extraCrawlerHtml = '';

      // ── Task 1: CTR Fix for "sppu previous year question paper 2024 pattern"
      if (urlPath === 'sppu-previous-year-question-paper-2024-pattern') {
        title = 'SPPU Previous Year Question Paper 2024 Pattern | SPPUVault';
        description = 'Download SPPU previous year question paper 2024 pattern PDFs for free. Insem and endsem papers for Computer, IT, Mechanical, Civil, and E&TC engineering.';
        searchKeyword = 'SPPU Previous Year Question Paper 2024 Pattern';
        customHeading = 'SPPU Previous Year Question Paper 2024 Pattern';
      }
      // ── Task 2: DSA Page ("sppu dsa question paper 2024 pattern")
      else if (urlPath.includes('dsa') || (urlPath.includes('data-structures') && urlPath.includes('2024'))) {
        title = 'Data Structures and Algorithms (DSA) – SPPU PYQ 2024 Pattern | SPPUVault';
        description = 'Download SPPU Data Structures and Algorithms (DSA) question papers for 2024 Pattern in PDF format. Free Insem & Endsem previous year question papers with solutions.';
        searchKeyword = 'SPPU Data Structures and Algorithms (DSA) 2024 Pattern';
        customHeading = 'SPPU Data Structures and Algorithms (DSA) <span class="accent">PYQs</span>';

        const dsaFiles = await File.find({
          pattern: '2024',
          contentType: 'regular',
          $or: [
            { subject: /data structures/i },
            { originalName: /dsa|data structure/i }
          ]
        }).sort({ uploadDate: -1 }).lean();

        if (dsaFiles.length > 0) {
          extraCrawlerHtml = `
          <div class="dsa-table-wrap" style="margin: 1.5rem 0; overflow-x: auto;">
            <h4 style="color: var(--accent); margin-bottom: 0.75rem; font-size: 1.1rem;">Available DSA Papers by Year &amp; Session (Real Database Papers)</h4>
            <table class="papers-table" style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.9rem; border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.02);">
              <thead>
                <tr style="background: rgba(99,102,241,0.15); border-bottom: 1px solid rgba(255,255,255,0.1);">
                  <th style="padding: 10px 14px; color: var(--accent);">Pattern</th>
                  <th style="padding: 10px 14px; color: var(--accent);">Branch</th>
                  <th style="padding: 10px 14px; color: var(--accent);">Exam Session / Year</th>
                  <th style="padding: 10px 14px; color: var(--accent);">Official Paper Name</th>
                  <th style="padding: 10px 14px; color: var(--accent); text-align: center;">Download</th>
                </tr>
              </thead>
              <tbody>
                ${dsaFiles.map(f => {
                  const pat = f.pattern === '2019' ? '2019 Pattern (legacy)' : f.pattern === '2025' ? '2025 Pattern' : '2024 Pattern';
                  const session = examYear(f) || 'Session unconfirmed';
                  return `
                  <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                    <td style="padding: 10px 14px;"><span style="color:#10b981; font-weight:600;">${pat}</span></td>
                    <td style="padding: 10px 14px;">${f.branch || 'Computer Engineering'}</td>
                    <td style="padding: 10px 14px;">${session}</td>
                    <td style="padding: 10px 14px; font-family: monospace; font-size: 0.85rem;">${f.originalName || f.subject}</td>
                    <td style="padding: 10px 14px; text-align: center;">
                      <a href="/api/download/${f._id}" rel="nofollow" style="color:var(--accent); font-weight:600; text-decoration:none;">⬇ Download PDF</a>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`;
        }
      }
      // ── Task 3: DELD ("deld subject in engineering", "deld subject")
      else if (urlPath.includes('deld') || urlPath.includes('digital-electronics-and-logic-design')) {
        title = 'Digital Electronics & Logic Design (DELD) – SPPU PYQ 2024 Pattern | SPPUVault';
        description = 'Download SPPU Digital Electronics & Logic Design (DELD) question papers for engineering students. Free Insem & Endsem 2024 pattern PYQ PDFs for Computer & AIML.';
        searchKeyword = 'Digital Electronics & Logic Design (DELD)';
        customHeading = 'SPPU Digital Electronics & Logic Design (DELD) <span class="accent">PYQs</span>';

        const deldFiles = await File.find({
          pattern: '2024',
          contentType: 'regular',
          $or: [
            { subject: /deld|digital electronics/i },
            { originalName: /deld|digital electronics/i }
          ]
        }).sort({ uploadDate: -1 }).lean();

        if (deldFiles.length > 0) {
          extraCrawlerHtml = `
          <div style="margin: 1.5rem 0;">
            <h4 style="color: var(--accent); margin-bottom: 0.75rem;">Official SPPU DELD Exam Papers:</h4>
            <ul>
              ${deldFiles.map(f => `
                <li>
                  <a href="/api/download/${f._id}" rel="nofollow">${f.originalName || f.subject}</a>
                  <span>Subject: ${f.subject} | Pattern: ${f.pattern || '2024'} | Branch: ${f.branch || 'Computer Engineering'}</span>
                </li>
              `).join('')}
            </ul>
          </div>`;
        }
      }
      // ── Task 3: M2 ("sppu m2 pyq", "m2 pyq")
      else if (urlPath.includes('m2') || urlPath.includes('engineering-mathematics-2') || urlPath.includes('engineering-mathematics-ii')) {
        title = 'Engineering Mathematics II (M2) – SPPU PYQ 2024 Pattern | SPPUVault';
        description = 'Download SPPU Engineering Mathematics II (M2) previous year question papers (PYQs) for 2024 Pattern. Free Insem and Endsem FE PDF downloads on SPPUVault.';
        searchKeyword = 'SPPU Engineering Mathematics II (M2)';
        customHeading = 'SPPU Engineering Mathematics II (M2) <span class="accent">PYQs</span>';

        const m2Files = await File.find({
          pattern: '2024',
          contentType: 'regular',
          year: 'first',
          $or: [
            { subject: /mathematics.*(?:ii|2)|m2/i },
            { originalName: /math.*2|m2/i }
          ]
        }).sort({ uploadDate: -1 }).lean();

        if (m2Files.length > 0) {
          extraCrawlerHtml = `
          <div style="margin: 1.5rem 0;">
            <h4 style="color: var(--accent); margin-bottom: 0.75rem;">Official SPPU Engineering Mathematics II (M2) Papers:</h4>
            <ul>
              ${m2Files.map(f => `
                <li>
                  <a href="/api/download/${f._id}" rel="nofollow">${f.originalName || f.subject}</a>
                  <span>Subject: ${f.subject} | Pattern: 2024 Pattern | First Year (FE)</span>
                </li>
              `).join('')}
            </ul>
          </div>`;
        }
      }
      // Replace Meta Tags dynamically
      html = html.replace(/<title>[^<]+<\/title>/g, `<title>${title}</title>`);
      html = html.replace(/<meta name="title" content="[^"]+"/g, `<meta name="title" content="${title}"`);
      html = html.replace(/<meta name="description"\s+content="[^"]+"/gi, `<meta name="description" content="${description}"`);
      html = html.replace(/<meta property="og:title"\s+content="[^"]+"/gi, `<meta property="og:title" content="${title}"`);
      html = html.replace(/<meta property="og:description"\s+content="[^"]+"/gi, `<meta property="og:description" content="${description}"`);
      html = html.replace(/<meta (?:name|property)="twitter:title"\s+content="[^"]+"/gi, `<meta name="twitter:title" content="${title}"`);
      html = html.replace(/<meta (?:name|property)="twitter:description"\s+content="[^"]+"/gi, `<meta name="twitter:description" content="${description}"`);
      html = html.replace(/<link rel="canonical"\s+href="[^"]+"/gi, `<link rel="canonical" href="${base}${req.path}"`);

      // Dynamic Hero Header replacement
      const headingToUse = customHeading || searchKeyword;
      html = html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, `<h1 style="font-size: clamp(2rem, 5vw, 3.8rem); font-family: 'DM Sans', sans-serif; letter-spacing: -0.03em; font-weight: 800; line-height: 1.1; background: linear-gradient(135deg, var(--text) 0%, var(--accent) 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; display: inline-block; padding-bottom: 0.1em; margin-bottom: 1rem; text-align: center;">${headingToUse}</h1>`);
      html = html.replace(/<p class="hero-sub">[\s\S]*?<\/p>/i, `<p class="hero-sub">${description}</p>`);

      // Inject dynamic crawler text block (Mobile Optimized)
      const crawlerContent = `
  <div id="seo-crawler-content" class="seo-crawler-container" style="margin-top: clamp(2rem, 5vw, 3rem); background: rgba(255, 255, 255, 0.02); padding: clamp(1.2rem, 5vw, 2rem); border-radius: 12px; border: 1px solid rgba(255,255,255,0.05); width: 100%; box-sizing: border-box;">
    <h2 style="color: var(--accent); margin-bottom: 1rem; font-size: clamp(1.3rem, 4vw, 1.8rem); line-height: 1.3;">${searchKeyword} Download Free</h2>
    <p style="color: var(--text-secondary); line-height: 1.6; margin-bottom: 1.5rem; font-size: clamp(0.9rem, 3vw, 1rem);">We provide the largest collection of SPPU resources. If you are looking for <strong>${searchKeyword}</strong>, you are at the right place. Access the best study materials, insem/endsem papers, syllabus patterns (2019/2024), and solutions exclusively on SPPUVault.</p>
    ${extraCrawlerHtml}
    <div style="display: flex; flex-wrap: wrap; gap: 1rem; margin-top: 1rem;">
      <a href="/#catalog" class="btn primary" style="display: flex; justify-content: center; align-items: center; text-align: center; flex: 1 1 auto; min-width: 200px;">Browse Full SPPU Catalog</a>
      <a href="/sppu-pyq-drive-2024-pattern" class="btn secondary" style="display: flex; justify-content: center; align-items: center; text-align: center; flex: 1 1 auto; min-width: 200px;">Complete 2024 PYQ Drive</a>
    </div>
  </div>
`;
      html = html.replace('<div id="seo-crawler-content" class="seo-crawler-container"></div>', crawlerContent);

      // Also inject directory links at bottom to ensure crawling continues deeply
      try {
        const directoryHtml = await generateSeoDirectory();
        html = html.replace('<div id="seo-links-directory"></div>', directoryHtml);
      } catch(e) {}

      if (!String(req.headers.host || '').includes('workers.dev')) {
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
      }
      return res.send(html);
    }

    // ── Default fallback for any unmatched routes: Real 404 (Eliminates Soft-404)
    if (req.path.match(/\.(png|jpg|jpeg|gif|webp|svg|ico|css|js|json|xml|txt|pdf|map|woff2?|ttf)$/i) || req.path.startsWith('/.well-known/')) {
      return res.status(404).type('text/plain').send('404 Not Found');
    }

    if (req.accepts('json') && !req.accepts('html')) {
      return res.status(404).json({ error: 'Route not found' });
    }

    return res.status(404).type('text/html').send(getStaticFile('404.html') || '<!DOCTYPE html><html><body><h1>404 Not Found</h1></body></html>');
  } catch (err) {
    console.error('Catch-all SEO generation error:', err);
    return res.status(500).type('text/html').send(getStaticFile('404.html') || '<!DOCTYPE html><html><body><h1>500 Server Error</h1></body></html>');
  }
});

// ── Local dev server ──────────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n🧠 SPPUVault running at http://localhost:${PORT}`);
  });
}

// ── Export for Vercel serverless ──────────────────────────────────────────────
module.exports = app;
