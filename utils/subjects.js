// Explicitly audited engineering names only. A code alone is not unique.
const groups = new Map();
const key = (year, branch, subject) => JSON.stringify([year, branch, subject]).toLowerCase();
for (const [year, branch, ...names] of require('./subjectAliases.json')) {
  for (const name of names) groups.set(key(year,branch,name), names);
}

function namesFor(year, branch, subject) {
  if (!subject || !branch || !year || !subject.endsWith(')')) return [subject];
  return groups.get(key(year, branch, subject)) || [subject];
}

function primary(year, branch, subject) {
  return namesFor(year, branch, subject)[0];
}

function subjectFilter(year, branch, subject) {
  const names = namesFor(year, branch, subject);
  if (names.length > 1) return { $in: names };
  return new RegExp('^' + subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
}
module.exports = { primary, subjectFilter };
