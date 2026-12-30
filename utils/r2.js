const { AwsClient } = require('aws4fetch');
const { ObjectId } = require('mongodb');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { getDb } = require('./db');

async function request(shared, key, options) {
  if (shared && options.method !== 'GET') throw Error('Read-only library');
  const prefix = shared ? 'R2_SHARED_' : 'R2_LIVE_';
  const accessKeyId = process.env[prefix+'ACCESS_KEY_ID']?.trim();
  const secretAccessKey = process.env[prefix+'SECRET_ACCESS_KEY']?.trim();
  const account = process.env.R2_ACCOUNT_ID?.trim();
  if (!accessKeyId || !secretAccessKey || !/^[a-f0-9]{32}$/.test(account || '')) {
    throw Error('R2 is not configured');
  }
  const client = new AwsClient({accessKeyId, secretAccessKey, service:'s3', region:'auto', retries:1});
  const bucket = shared ? 'sppupyq-library' : 'sppupyq-live';
  return client.fetch(`https://${account}.r2.cloudflarestorage.com/${bucket}/${key}`, {...options,redirect:'manual'});
}

async function upload(file) {
  const _id = new ObjectId();
  const response = await request(false, _id+'.pdf', {
    method:'PUT', body:file.buffer, headers:{'content-type':'application/pdf','if-none-match':'*'}
  });
  if (!response.ok) throw Error('R2 upload failed');
  return { _id, storageProvider:'r2', storedName:_id+'.pdf', url:'/api/view/'+_id };
}

async function serve(req, res, file, download) {
  const shared = file.storageProvider === 'shared-r2';
  const headers = {};
  if (req.headers.range) {
    if (!/^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range)) return res.sendStatus(416);
    headers.range = req.headers.range;
  }
  let key = file._id+'.pdf';
  if (shared) {
    const ref = await (await getDb()).collection('approvedLibrary').findOne({_id:new ObjectId(String(file._id))});
    if (!ref || !/^paper-[a-f0-9-]{36}$/.test(ref.key)) return res.sendStatus(404);
    key = ref.key;
    headers['if-match'] = '"'+ref.etag+'"';
  }
  const response = await request(shared,key,{method:'GET',headers});
  if (![200,206,416,404].includes(response.status)) return res.sendStatus(502);
  if (response.headers.has('content-range')) res.set('Content-Range',response.headers.get('content-range'));
  if (!response.ok) return res.status(response.status).end();
  res.status(response.status).set({'Cache-Control':'private, no-store','Accept-Ranges':'bytes','Content-Type':'application/pdf'});
  if (response.headers.has('content-length')) res.set('Content-Length',response.headers.get('content-length'));
  const name = file.originalName.replace(/\.pdf$/i,'').replace(/[^A-Za-z0-9._-]/g,'_');
  res.set('Content-Disposition',(download?'attachment':'inline')+'; filename="'+name+'.pdf"');
  await pipeline(Readable.fromWeb(response.body),res);
}
module.exports = { upload, serve, request };
