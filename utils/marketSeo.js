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

// Catalog spellings are scoped to the audited SE branch. Never alias DS and DSA globally.
const subjectAliases = new Map([
  ['Electronics & Telecommunication', 'Electronics Circuits', 'Electronics Circuit'],
  ['Artificial Intelligence and Machine Learning', 'Foundations of Artificial Intelligence', 'Foundation of Artificial Intelligence'],
  ['Electronics and Computer Engineering', 'Statistical Data Analysis and Visualisation', 'Statistical Data Analysis and Visualization'],
  ['Electronics and Computer Engineering', 'Analog and Digital Electronic Circuits', 'Analog and Digital Electronics Circuits'],
  ...['Automobile Engineering', 'Mechanical Engineering', 'Artificial Intelligence and Machine Learning']
    .map(branch => [branch, 'Universal Human Values and Professional Ethics', 'Universal Human Values'])
].map(([branch, from, to]) => [normalize(branch) + ':' + normalize(from), to]));

function displayMaterial(p) {
  // Verified against Q1 of 6581-2406 (60 marks) and 6582-236, respectively.
  if (p.contentType === 'solved' && p.year === 'first' && p.title === 'Basic Electronics Engineering' &&
      String(p._id) === '6b00b7c665f5171db598ff69') {
    return {...p, title: p.title + ' – Solved Paper (Oct 2025, 60 Marks)'};
  }
  if (p.contentType === 'solved' && p.year === 'second' && p.branch === 'Computer Engineering' &&
      String(p._id) === '6b015a7ba57c6fed38868986' && p.title === 'Data Structures and Algorithms – Solved Paper (Nov 2025)') {
    return {...p, subject: 'Data Structures'};
  }
  const title = p.title?.replace(/^Universal Human ValuesUniversal Human Values/i, 'Universal Human Values');
  return title === p.title ? p : {...p, title};
}

function productSubject(p) {
  // Older records have no subject, or merge both FE mathematics courses.
  const name = (p.title || '').split(/\s*[-–—]\s*(?:solved paper|important questions|most probable questions|handwritten notes)\b/i)[0]
    .replace(/\s+[- ]*final$/i,'').trim();
  if (normalize(p.subject) === 'engineering mathematics' && /^engineering mathematics i{1,3}$/.test(normalize(name))) return name;
  const subject = p.subject || name;
  if (p.year !== 'second') return subject;
  if (['Power System Engineering', 'Thermal Engineering'].includes(subject) &&
      normalize(name) === normalize(subject + '-I')) return name;
  return subjectAliases.get(normalize(p.branch) + ':' + normalize(subject)) || subject;
}

function related(products, files, {year,branch,subject,pattern}, limit = 4) {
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
  return selected.concat(...groups.values()).slice(0,limit).map(publicProduct);
}
function subjectMaterials(products, files, course) {
  const links = new Map();
  const gatedTitles = new Set();
  const microKey = title => normalize(title).replace(/\bmicro\b/g, '').replace(/\s+/g, ' ').trim();
  for (const f of files) {
    if (String(f.pattern) !== course.pattern || f.year !== course.year ||
        (course.year !== 'first' && normalize(f.branch) !== normalize(course.branch)) ||
        normalize(f.subject) !== normalize(course.subject)) continue;
    if (f.downloadGate?.enabled) {
      // Preserve the original unlock action. Do not expose a gated destination.
      if (/\bmicro\b/i.test(f.originalName)) gatedTitles.add(microKey(f.originalName));
      continue;
    }
    if (!f.url) continue;
    try {
      const url = new URL(f.url, 'https://sppupyq.live');
      if (url.origin === 'https://sppupyq.live' && /^\/product(?:\.html)?\/?$/i.test(url.pathname)) {
        links.set(String(f._id), url.searchParams.get('id'));
      }
    } catch { /* Unrecognized links remain regular file cards. */ }
  }
  const editions = new Map();
  for (const p of related(products.map(displayMaterial), files, course, Infinity)) {
    const title = normalize(p.title);
    const edition = p.contentType === 'micro' ? title.replace(/\s+final(?= (?:most probable|important) questions|$)/i, '') : title;
    const key = p.contentType + ':' + edition;
    const previous = editions.get(key);
    const linkedFileIds = previous?.linkedFileIds || [];
    for (const [fileId, id] of links) {
      if (id === p._id || id === p.slug) linkedFileIds.push(fileId);
    }
    if (!previous || title !== edition) editions.set(key, {...p, linkedFileIds});
  }
  return [...editions.values()].filter(p =>
    p.contentType !== 'micro' || !gatedTitles.has(microKey(p.title))
  ).map(p => ({
    ...p, inlineEligible: ['micro','imp'].includes(p.contentType) &&
      !/\b(notes?|solutions?|solved)\b/i.test(p.title)
  }));
}
module.exports = { publicProduct, related, subjectMaterials, years };
