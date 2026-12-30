// Temporary, expiring one-shot migration. Only precomputed exact payloads
// with private random nonces are accepted. No arbitrary database operations.
const {createHash} = require('node:crypto');
const {getDb,ObjectId} = require('./db');
const digests = require('./importDigests.json');
const {request} = require('./r2');
module.exports = async (req,res)=>{
  res.set('Cache-Control','no-store');
  if(req.hostname!=='sppupyq.live' || Date.now()>Date.parse('2026-12-30T16:00:00Z') ||
     !Buffer.isBuffer(req.body)) return res.sendStatus(404);
  const batch=digests.indexOf(createHash('sha256').update(req.body).digest('hex'));
  if(batch<0) return res.sendStatus(404);
  let step='configuration';
  try {
    const missing=['R2_ACCOUNT_ID','R2_SHARED_ACCESS_KEY_ID','R2_SHARED_SECRET_ACCESS_KEY',
      'R2_LIVE_ACCESS_KEY_ID','R2_LIVE_SECRET_ACCESS_KEY'].filter(k=>!process.env[k]);
    if(missing.some(k=>!k.startsWith('R2_LIVE_'))) return res.json({missing});
    const {rows}=JSON.parse(req.body);
    if(batch){
      step='R2 check';
      const {ref,file}=rows[0];
      const pdf=await request(true,ref.key,{method:'GET',headers:{range:'bytes=0-4','if-match':'"'+ref.etag+'"'}});
      if(pdf.status!==206 || !pdf.headers.get('content-range')?.endsWith('/'+file.size) ||
         await pdf.text()!=='%PDF-') return res.json({step,status:pdf.status});
      if(req.query.probe==='1') return res.json({probe:true,missing});
    }
    step='connect';
    const db=await getDb(),files=db.collection('files'),refs=db.collection('approvedLibrary');
    const backup='filesBackupBeforeR2201912';
    if(!batch){
      step='snapshot';
      if(await files.countDocuments({contentType:'regular'})!==613) return res.json({step:'catalog changed'});
      const total=await files.countDocuments();
      await files.aggregate([{$merge:{into:backup,on:'_id',whenMatched:'keepExisting',whenNotMatched:'insert'}}]).toArray();
      if(await db.collection(backup).countDocuments()!==total) return res.json({step});
      step='indexes';
      await refs.createIndex({key:1},{unique:true});
      await files.createIndex({contentType:1,pattern:1,year:1,branch:1,subject:1});
      return res.json({backup:total,missing});
    }
    if(!await db.collection(backup).findOne({}, {projection:{_id:1}})) return res.sendStatus(409);
    const ids=rows.map(r=>new ObjectId(r.ref._id));
    step='references';
    await refs.bulkWrite(rows.map(({ref},i)=>({updateOne:{
      filter:{_id:ids[i],key:ref.key},update:{$setOnInsert:{key:ref.key,etag:ref.etag,batch}},upsert:true
    }})));
    step='listings';
    await files.bulkWrite(rows.map(({file},i)=>({updateOne:{
      filter:{_id:ids[i],storageProvider:'shared-r2'},
      update:{$setOnInsert:{...file,_id:ids[i],uploadDate:new Date(file.uploadDate)}},upsert:true
    }})));
    res.json({batch,count:await files.countDocuments({_id:{$in:ids}})});
  } catch(e){res.status(503).json({step,code:e.code||e.name,reason:['configured','redirect','network','fetch','header','crypto','URL','request','socket','stream','memory','Buffer','subrequest'].filter(word=>e.message.includes(word))});}
};
