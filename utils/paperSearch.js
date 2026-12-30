const subjects = {
  dsa: /data\s*structures?\b|\bdsa\b/i,
  dbms: /data\s*base\s*management|\bdbms\b/i,
  oop: /object[ -]*oriented\s*programming|\boops?\b/i,
  toc: /theory\s+of\s+computation|\btoc\b/i,
  cn: /computer\s+networks?\b|\bcn\b/i
};
const years = {fe:'first',se:'second',te:'third',be:'fourth'};
function paperSearch(input) {
  const term = input.trim();
  const year = term.match(/^(fe|se|te|be)\s+(.+)$/i);
  if (year) return [{year:years[year[1].toLowerCase()]}, ...paperSearch(year[2])];
  const math = term.match(/^m([123])$/i);
  const alias = math
    ? new RegExp('(?:math(?:ematics|s)?[ .–—-]*(?:'+math[1]+'|'+ 'I'.repeat(Number(math[1])) +')|\\bm'+math[1]+')\\b','i')
    : Object.hasOwn(subjects,term.toLowerCase()) && subjects[term.toLowerCase()];
  const literal = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const r = alias || literal;
  const fields = [{originalName:r},{subject:r}];
  if (!alias) fields.push({branch:literal});
  return [{$or:fields}];
}
module.exports = paperSearch;
