// Keep revision files out of exam totals without removing them from the catalog.
const revision = /\b(?:important questions micro|revision notes|micro notes)\b|^micro\s*[•—–-]/i;
const isRevision = f => revision.test(f.originalName || '');
const examFilter = {contentType:'regular', originalName:{$not:revision}};

function subjectFacts(files, year) {
  const start = ['first','second','third','fourth'].indexOf(year) * 2 + 1;
  const semesters = new Set(), codes = new Set();
  for (const file of files) {
    const raw = String(file.semester || '').trim() ||
      /\bsem(?:ester)?\s*[-:]?\s*([1-8]|[IV]+)\b/i.exec(file.originalName || '')?.[1];
    const value = raw?.toUpperCase().replace(/^SEM(?:ESTER)?[ -]*/, '');
    const sem = /^[1-8]$/.test(value) ? Number(value) : ['','I','II','III','IV','V','VI','VII','VIII'].indexOf(value);
    if (sem === start || sem === start + 1) semesters.add(sem);
    const code = String(file.subjectCode || '').trim();
    if (/^[a-z\d][a-z\d-]{2,29}$/i.test(code) && /\d/.test(code) && !/^\d{4}-\d{2,4}$/.test(code)) codes.add(code.toUpperCase());
  }
  return [semesters.size === 1 && 'Semester ' + [...semesters][0],
    codes.size === 1 && 'Subject code ' + [...codes][0]].filter(Boolean);
}
module.exports = {isRevision, examFilter, subjectFacts};
