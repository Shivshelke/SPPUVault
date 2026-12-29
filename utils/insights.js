const { getDb } = require('./db');
const File = require('../models/File');
const day = () => new Date().toISOString().slice(0, 10);

async function record(kind, label = '') {
  try {
    const db = await getDb();
    const date = day();
    await db.collection('portal_counts').updateOne(
      { _id: [date, kind, label].join(':') },
      { $inc: { count: 1 }, $set: { date, kind, label, updated: new Date() } },
      { upsert: true });
  } catch (error) { console.warn('Metric unavailable', error.name); }
}

function cleanQuery(value) {
  const text = String(value).trim().toLowerCase();
  return /^[\p{L}\p{M} +&.-]{3,48}$/u.test(text) ? text : '';
}

async function overview(req, res) {
  res.set('Cache-Control', 'private, no-store');
  try {
    const db = await getDb();
    const counts = db.collection('portal_counts');
    const top = kind => counts.aggregate([
      { $match: { kind, date: { $gte: new Date(Date.now()-29*86400000).toISOString().slice(0,10) } } },
      { $group: { _id: '$label', total: { $sum: '$count' } } },
      { $sort: { total: -1 } }, { $limit: 10 }
    ]).toArray();
    const [papers, downloads, misses, active] = await Promise.all([
      File.find({contentType:'regular'}, 'subject originalName branch year size pattern url').lean(),
      top('download'), top('miss'),
      db.collection('portal_activity').countDocuments({seen:{$gt:new Date(Date.now()-300000)}})
    ]);
    const names = new Map(), seen = new Set(), duplicates = [];
    for (const paper of papers) {
      const id = String(paper._id);
      names.set(id, paper.originalName || paper.subject);
      const key = [paper.year,paper.branch,paper.pattern,paper.subject,paper.originalName,paper.size].join('|').toLowerCase();
      if (seen.has(key) || (paper.url && seen.has(paper.url))) duplicates.push(names.get(id));
      seen.add(key);
      if (paper.url) seen.add(paper.url);
    }
    res.json({active, misses, duplicates, downloads:downloads.map(d=>({...d,_id:names.get(d._id)||'Removed paper'}))});
  } catch { res.status(503).json({error:'Metrics unavailable'}); }
}
module.exports = { record, cleanQuery, overview };
