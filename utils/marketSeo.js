const { examSession } = require('./catalog');
const years = {first:'FE',second:'SE',third:'TE',fourth:'BE'};
const fields = ['title','description','subject','branch','year','semester','contentType','price',
  'originalPrice','discountPrice','isFeatured','isPinned','isBestSeller','createdAt'];
function publicProduct(p) {
  const result = {_id:String(p._id), slug:/^[\w-]+$/.test(p.slug || '') ? p.slug : String(p._id)};
  for (const key of fields) {
    const value = p[key];
    if (typeof value === 'string') result[key] = value.replace(/https?:\/\/\S+/gi,'');
    else if (typeof value === 'boolean' || typeof value === 'number' || value instanceof Date) result[key] = value;
  }
  result.thumbnailUrl = result.previewUrl = '/api/marketplace/preview/' + result._id;
  const context = [years[result.year] || result.year,result.branch].filter(Boolean).join(' ');
  result.seoTitle = [result.title, 'SPPU '+context, 'SPPUVault'].join(' | ');
  result.seoDescription = result.title + ' for SPPU ' + context + '. ' +
    (result.description || 'Preview this study material.').slice(0,95);
  return result;
}
const {primary} = require('./subjects');
const normalize = s => String(s || '').toLowerCase().replace(/[-–—\s]+/g,' ').trim();
const types = ['solved','notes','micro','imp','pyq','subject-pack','revision'];

function productSubject(p) {
  // Older records have no subject, or merge both FE mathematics courses.
  const name = (p.title || '').split(/\s*[-–—]\s*(?:solved paper|important questions|most probable questions|handwritten notes)\b/i)[0]
    .replace(/\s+[- ]*final$/i,'').trim();
  if (normalize(p.subject) === 'engineering mathematics' && /^engineering mathematics i{1,3}$/.test(normalize(name))) return name;
  return p.subject || name;
}

function related(products, files, {year,branch,subject,pattern}) {
  const key = name => normalize(primary(year,branch,name));
  const inCourse = item => item.year === year && (year === 'first' || normalize(item.branch) === normalize(branch));
  const papers = files.filter(f => inCourse(f) && key(f.subject) === key(subject));
  if (!papers.some(f => String(f.pattern) === pattern)) return [];
  const groups = new Map(types.map(type => [type,[]]));
  const seen = new Set();
  for (const p of products) {
    if (!p.isPublished || !groups.has(p.contentType) || !inCourse(p) || key(productSubject(p)) !== key(subject)) continue;
    const labels = [...(p.title + ' ' + (p.description || '')).matchAll(/\b(20\d\d)\s+pattern\b/ig)].map(m=>m[1]);
    if (p.pattern) labels.push(String(p.pattern).replace(/\s+pattern$/i,''));
    if (labels.some(label => label !== pattern)) continue;
    const session = p.title.match(/\b([a-z]{3})[a-z]*\s+(20\d\d)\b/i);
    let evidence = papers;
    if (p.contentType === 'solved' && session) {
      evidence = papers.filter(f => normalize(examSession(f)) === normalize(session[1]+' '+session[2]));
    } else if (p.contentType === 'solved' && !labels.length) continue;
    if (!evidence.some(f => String(f.pattern) === pattern)) continue;
    if (!labels.length && new Set(evidence.map(f=>String(f.pattern))).size !== 1) continue;
    const id = String(p._id);
    if (seen.has(id)) continue;
    seen.add(id);
    groups.get(p.contentType).push(p);
  }
  // One of each kind first, then fill remaining places with other editions.
  const selected = [];
  for (const group of groups.values()) if (group.length) selected.push(group.shift());
  return selected.concat(...groups.values()).slice(0,4).map(publicProduct);
}
// Subject grids only promote question collections. Keep other marketplace surfaces unchanged.
function inlineMaterials(products, files, course) {
  const eligible = products.filter(p => ['micro', 'imp'].includes(p.contentType) &&
    !/\b(notes?|solutions?|solved)\b/i.test(p.title));
  const links = new Map();
  for (const f of files) {
    if (!f.url || f.downloadGate?.enabled || String(f.pattern) !== course.pattern) continue;
    try {
      const url = new URL(f.url, 'https://sppupyq.live');
      if (url.origin === 'https://sppupyq.live' && url.pathname === '/product') {
        links.set(String(f._id), url.searchParams.get('id'));
      }
    } catch { /* Unrecognized links remain regular file cards. */ }
  }
  const editions = new Map();
  for (const p of related(eligible, files, course)) {
    const key = normalize(p.title.replace(/\s*[-–—]\s*final\s*$/i, ''));
    const previous = editions.get(key);
    const linkedFileIds = previous?.linkedFileIds || [];
    for (const [fileId, id] of links) {
      if (id === p._id || id === p.slug) linkedFileIds.push(fileId);
    }
    if (!previous || /[-–—]\s*final\s*$/i.test(p.title)) editions.set(key, {...p, linkedFileIds});
  }
  return [...editions.values()];
}
module.exports = { publicProduct, related, inlineMaterials, years };
