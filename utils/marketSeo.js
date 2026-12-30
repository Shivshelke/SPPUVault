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
const normalize = s => String(s || '').trim().toLowerCase().replace(/\s+/g,' ');
function related(products, files, {year,branch,subject,pattern}) {
  const matches = item => item.year === year && normalize(item.subject) === normalize(subject) &&
    (year === 'first' || normalize(item.branch) === normalize(branch));
  return products.filter(p => {
    if (!p.isPublished || p.contentType !== 'solved' || !matches(p)) return false;
    const session = p.title.match(/\b([a-z]{3} 20\d\d)\b/i)?.[1];
    if (!session) return false;
    const patterns = new Set(files.filter(f => matches(f) && normalize(examSession(f)) === normalize(session))
      .map(f => String(f.pattern)));
    return patterns.size === 1 && patterns.has(pattern) && (!p.pattern || String(p.pattern) === pattern);
  }).slice(0,4).map(publicProduct);
}
module.exports = { publicProduct, related, years };
