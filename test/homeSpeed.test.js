const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../worker.js'),'utf8');

test('home serves immediately, refreshes publicly and keeps query and admin boundaries', async () => {
  let cached, resolve, reads = 0;
  const jobs = [];
  const ctx = {waitUntil:job=>jobs.push(job)};
  const caches = {default:{
    match: async key=>key.url.endsWith('/?home=summary-v1') && cached?.clone(),
    put: async (key,page)=>{cached=page;}
  }};
  const app = {refreshHome:()=>new Promise(done=>{resolve=done;})};
  const nodeHandler = {fetch:async () => {
    reads++;
    return new Response('seed',{headers:{'Cache-Control':'public','etag':'old'}});
  }};
  const worker = vm.runInNewContext(
    source.slice(source.indexOf('const CACHEABLE_PREFIXES')).replace('export default','const worker =')+'\nworker',
    {caches,nodeHandler,URL,Request,Response,Headers,console,app,db:{withBackgroundDb:fn=>fn()}});
  const visit = (path,opts) => worker.fetch(new Request('https://sppupyq.live'+path,opts),{},ctx);
  assert.equal(await (await visit('/')).text(),'seed');
  resolve('updated');
  await Promise.all(jobs);
  assert.equal(cached.headers.has('etag'),false);
  assert.equal(await (await visit('/?utm_source=t&fbclid=x')).text(),'updated');
  assert.equal(reads,1);
  await visit('/?subject=math');
  await visit('/',{headers:{authorization:'test'}});
  assert.equal(reads,3);
  await visit('/admin/upload',{method:'POST'});
  await jobs[1];
  resolve('after upload');
  await Promise.all(jobs);
  assert.equal(await (await visit('/')).text(),'after upload');
  cached.headers.set('x-home-refresh','0');
  app.refreshHome = async()=>{throw new Error('database offline')};
  assert.equal(await (await visit('/')).text(),'after upload');
  await Promise.all(jobs);
  assert.equal(await cached.clone().text(),'after upload');
});
