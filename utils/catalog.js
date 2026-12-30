const { primary } = require('./subjects');
function slugify(text) {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getSeoUrl(year, branch, subject) {
  if (subject) subject = primary(year, branch, subject);
  const urlYear = year === 'fourth' ? 'final' : year;
  let newUrl = '/';

  if (year === 'first' || (branch && branch.toLowerCase() === 'fe')) {
    newUrl = `/${urlYear}-year-fe-engineering`;
    if (subject) {
      newUrl += `/${slugify(subject)}`;
    } else if (branch && branch.toLowerCase() !== 'fe') {
      newUrl += `/${slugify(branch)}`;
    }
  } else {
    newUrl = `/${urlYear}-year`;
    if (branch) {
      let branchSlug = slugify(branch);
      if (!branchSlug.endsWith('-engineering') && branchSlug !== 'fe') {
        branchSlug += '-engineering';
      }
      newUrl += `-${branchSlug}`;
    } else {
      newUrl += '-engineering';
    }
    if (subject) {
      newUrl += `/${slugify(subject)}`;
    }
  }
  return newUrl;
}

const patterns = ['2019','2024','2025'];
const years = ['first','second','third','fourth'];
// Require a month and the exam session in the archive naming convention.
// The first year in SE-2024-Nov-2025-... is the syllabus, not the sitting.
const session = /^(?:FE|SE|TE|BE)[-_ ](?:2019|2024|2025)[-_ ](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-_ ](20\d{2})(?=[-_ ])/i;
function examSession(file) {
  const match = session.exec(file.originalName || '');
  return file.session || (match && match[1] + ' ' + match[2]);
}
function examYear(file) {
  return session.exec(file.originalName || '')?.[2];
}
function catalogLinks(files, includePatterns = true) {
  const tags = new Set(), sessions = new Set();
  for (const file of files) {
    if (!years.includes(file.year)) continue;
    tags.add(file.pattern ?? '2024');
    const date = examYear(file);
    if (date) sessions.add(date);
  }
  return [
    ...patterns.filter(p=>includePatterns && tags.has(p)).map(p=>`<a href="/papers/${p}">${p} pattern</a>`),
    ...[...sessions].sort().reverse().map(y=>`<a href="/exams/${y}">${y} exams</a>`)
  ].join(' ');
}
const pageSize = 60;
function archivePath(path, page) {
  return page > 1 ? path + '?page=' + page : path;
}
module.exports={slugify,getSeoUrl,pageSize,archivePath,patterns,years,examYear,examSession,catalogLinks};
