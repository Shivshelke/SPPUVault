// Default is a read-only reconciliation. Writes are limited to isolated localhost.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { MongoClient, ObjectId } = require('mongodb');
const years = {SE:'second', TE:'third', BE:'fourth'};
const fingerprint = '0cacbd7f3f57805af5f5f63c53962c81dd628196b19a394703c72de649d9b1eb';
const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
const identity = p => [p.year,p.branch,p.subject,p.session,p.exam_type].map(normalize).join('|');
const code = p => identity({...p, subject:p.subject_code});

async function run(db) {
  const bytes = fs.readFileSync(process.argv[2]);
  if (createHash('sha256').update(bytes).digest('hex') !== fingerprint) throw Error('Unreviewed manifest');
  const {papers} = JSON.parse(bytes);
  for (const p of papers) {
    if (p.year === 'SE' && p.branch === 'Artificial Intelligence & Data Science') {
      p.branch = 'Artificial Intelligence and Data Science';
    }
    if (p.year !== 'SE' && p.branch === 'Artificial Intelligence and Machine Learning') p.branch='AIML';
  }
  const write = process.argv.includes('--apply-local');
  const files = db.collection('files');
  const refs = db.collection('approvedLibrary');
  const existing = await files.find({contentType:'regular'}, {projection:{
    originalName:1,year:1,branch:1,subject:1,session:1,examType:1,pattern:1,etag:1,r2Key:1
  }}).toArray();
  const prior = await refs.find({}).toArray();
  const pending = new Map(prior.filter(r=>r.pending).map(r=>[r.key,r._id]));
  const known = new Set(prior.filter(r=>!r.pending).map(r=>r.key));
  const names = new Set(), matches = new Set(), hashes = new Set();
  for (const f of existing) {
    if (f.r2Key) known.add(f.r2Key);
    if (f.etag) hashes.add(f.etag);
    names.add(normalize(f.originalName));
    if (String(f.pattern).startsWith('2019')) matches.add(identity({...f,exam_type:f.examType || 'endsem'}));
  }
  const counts = new Map();
  for (const p of papers) if (p.subject_code) counts.set(code(p),(counts.get(code(p)) || 0)+1);
  const review = [], candidates = [], byYear = {}, branchCounts = {};
  let skipped = 0;
  for (const p of papers) {
    const year = years[p.year];
    if (!year || p.pattern !== '2019 Pattern' || !p.subject.trim() || p.exam_type !== 'endsem') throw Error('Invalid mapping');
    const reason = p.review_required ? 'Question text in subject' :
      p.subject_code && counts.get(code(p))>1 ? 'Conflicting subject code' : '';
    if (reason) {
      review.push({reason,id:p.source_paper_id,year:p.year,branch:p.branch,subject:p.subject,session:p.session});
      continue;
    }
    const originalName = [p.year,'2019',p.session.replace(' ','-'),p.branch,p.subject,p.exam_type].join('-')+'.pdf';
    const match = identity({...p,year});
    if (known.has(p.r2_key) || hashes.has(p.etag) || names.has(normalize(originalName)) || matches.has(match)) {
      skipped++;
      continue;
    }
    known.add(p.r2_key);
    matches.add(match);
    const _id = pending.get(p.r2_key) || new ObjectId();
    const ref = {_id,key:p.r2_key,etag:p.etag};
    const file = {_id,originalName,year,branch:p.branch,subject:p.subject,subjectCode:p.subject_code,
      session:p.session,examType:p.exam_type,semester:null,pattern:'2019',size:p.size_bytes,
      contentType:'regular',storageProvider:'shared-r2',url:'/api/view/'+_id,
      uploadDate:new Date(),isPinned:false,downloadGate:{enabled:false,type:'none'}};
    candidates.push({ref,file});
    byYear[p.year]=(byYear[p.year]||0)+1;
    const branches = branchCounts[p.branch] ||= {};
    branches[p.year]=(branches[p.year]||0)+1;
  }
  if (process.env.REVIEW_REPORT) fs.writeFileSync(process.env.REVIEW_REPORT, JSON.stringify({byYear,branchCounts,review},null,2));
  console.log({write,candidates:candidates.length,skipped,review:review.length,byYear});
  if (!write || !candidates.length) return;
  await refs.createIndex({key:1},{unique:true});
  await files.createIndex({contentType:1,pattern:1,year:1,branch:1,subject:1});
  for (let i=0;i<candidates.length;i+=250) {
    const batch = candidates.slice(i,i+250);
    await refs.bulkWrite(batch.map(({ref})=>({updateOne:{
      filter:{_id:ref._id,key:ref.key},update:{$setOnInsert:{...ref,pending:true}},upsert:true
    }})));
    await files.bulkWrite(batch.map(({file})=>({updateOne:{
      filter:{_id:file._id},update:{$setOnInsert:file},upsert:true
    }})));
    await refs.updateMany({_id:{$in:batch.map(c=>c.ref._id)}},{$unset:{pending:''}});
  }
}
const client = new MongoClient('mongodb://127.0.0.1:27119/vault_combined?directConnection=true');
run(client.db()).catch(e=>{console.error(e); process.exitCode=1;}).finally(()=>client.close());
