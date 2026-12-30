const test = require('node:test');
const assert = require('node:assert/strict');
const {Writable} = require('node:stream');
const {ObjectId} = require('mongodb');
const db = require('../utils/db');

test('PDF storage keeps live writes separate and requires approved library entries',async t=>{
  const account = 'a'.repeat(32);
  const env = { R2_ACCOUNT_ID:account, R2_LIVE_ACCESS_KEY_ID:'live', R2_LIVE_SECRET_ACCESS_KEY:'test',
    R2_SHARED_ACCESS_KEY_ID:'read', R2_SHARED_SECRET_ACCESS_KEY:'test' };
  const oldEnv = process.env;
  process.env = {...oldEnv,...env};
  t.after(()=>{process.env=oldEnv;});
  const _id = new ObjectId();
  const key = 'paper-'+crypto.randomUUID();
  let approved = false;
  t.mock.method(db,'getDb',async()=>({collection(name){
    assert.equal(name,'approvedLibrary');
    return {findOne:async query=>approved && query._id.equals(_id) ? {key,etag:'abc'} : null};
  }}));
  const calls=[];
  const pdf = Buffer.from('%PDF-test');
  t.mock.method(global,'fetch',async req=>{
    calls.push(req);
    if (req.method==='PUT') return new Response(null,{status:200});
    return new Response(pdf.subarray(0,5),{status:206,headers:{'content-range':'bytes 0-4/9'}});
  });
  const r2 = require('../utils/r2');
  const saved=await r2.upload({buffer:pdf});
  assert.equal(calls[0].url,`https://${account}.r2.cloudflarestorage.com/sppupyq-live/${saved._id}.pdf`);
  assert.equal(calls[0].headers.get('if-none-match'),'*');
  assert.match(calls[0].headers.get('authorization'),/Credential=live\//);
  const file={_id,storageProvider:'shared-r2',originalName:'sample.pdf'};
  const req={headers:{range:'bytes=0-4'}};
  const chunks=[];
  const res=new Writable({write(data,enc,cb){chunks.push(data);cb();}});
  res.status=n=>{res.code=n;return res;};
  res.sendStatus=n=>{res.code=n;};
  res.set=()=>res;
  await r2.serve(req,res,file,false);
  assert.equal(res.code,404);
  assert.equal(calls.length,1);
  approved=true;
  await r2.serve(req,res,file,false);
  assert.equal(res.code,206);
  assert.equal(Buffer.concat(chunks).toString(),'%PDF-');
  assert.equal(calls[1].method,'GET');
  assert.equal(calls[1].url,`https://${account}.r2.cloudflarestorage.com/sppupyq-library/${key}`);
  assert.match(calls[1].headers.get('authorization'),/Credential=read\//);
  assert.equal(calls[1].headers.get('range'),'bytes=0-4');
  assert.equal(calls[1].headers.get('if-match'),'"abc"');
});
