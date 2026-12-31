const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const render = require('../utils/drive');

test('public pages survive missing database and API reports unavailability', async t => {
  process.env.MONGODB_URI = '';
  const server = require('../server').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await require('node:events').once(server, 'listening');
  const get = path => fetch('http://127.0.0.1:' + server.address().port + path);
  for (const path of ['/', '/sppu-pyq-drive-2024-pattern']) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(await response.text(), /<h1/);
  }
  const unavailable = await get('/sitemap.xml');
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.equal((await get('/api/config')).status, 503);
});

test('drive preserves subject links and gated downloads', () => {
  const paper = { year:'first', subject:'A & B', _id:'123', originalName:'sample.pdf' };
  const html = render([paper, {...paper, _id:'456', downloadGate:{enabled:true,type:'link'}}], () => '/subject');
  assert.match(html, /A &amp; B/);
  assert.match(html, /api\/download\/123/);
  assert.doesNotMatch(html, /api\/download\/456/);
  assert.match(html, /Open &amp; Download/);
});

test('calculator clears invalid results and recovers', () => {
  const field = value => ({value, valueAsNumber:Number(value), validity:{valid:true}});
  const fields = {prevCredits:field('100'), prevCgpa:field('15')};
  fields.prevCgpa.validity.valid = false;
  const row = {'.sub-grade':field('A'), '.sub-credits':field('3'), '.sub-marks':field('')};
  const document = {
    addEventListener(){},
    querySelectorAll: () => [{querySelector:key => row[key], classList:{toggle(){}}}],
    getElementById: id => fields[id] ||= {style:{}}
  };
  const run = () => vm.runInNewContext(fs.readFileSync('public/js/calculator.js','utf8')+'\ncalculateSGPA()', {document});
  run();
  assert.equal(fields.resOverallCgpa.textContent, '—');
  fields.prevCgpa = field('8');
  run();
  assert.equal(fields.resOverallCgpa.textContent, '8.00');
  row['.sub-credits'].validity.valid = false;
  run();
  assert.equal(fields.resSgpa.textContent, '—');
});

test('concurrent database calls share one connection per Worker request', async t => {
  const db = require('../utils/db');
  const { MongoClient } = require('mongodb');
  const { EventEmitter } = require('node:events');
  const original = process.env.MONGODB_URI;
  t.after(() => {
    if (original === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = original;
  });
  process.env.MONGODB_URI = 'mongodb://localhost/test';
  const connect = t.mock.method(MongoClient.prototype, 'connect', async function () { return this; });
  const close = t.mock.method(MongoClient.prototype, 'close', async () => {});
  function request() {
    const response = new EventEmitter();
    return new Promise((resolve, reject) => db.withRequestDb({}, response, () => {
      Promise.all([db.getDb(), db.getDb()]).then(results => {
        response.emit('finish');
        response.emit('close');
        resolve(results);
      }, reject);
    }));
  }
  const [a,b] = await Promise.all([request(), request()]);
  assert.equal(a[0], a[1]);
  assert.notEqual(a[0], b[0]);
  assert.equal(connect.mock.callCount(), 2);
  assert.equal(close.mock.callCount(), 2);
});

test('Google can render public catalogs without crawling payment or download handlers', async t => {
  const server = require('../server').listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await require('node:events').once(server,'listening');
  const get = path => fetch('http://127.0.0.1:' + server.address().port + path);
  const robots = await (await get('/robots.txt')).text();
  const group = robots.split('User-agent: Googlebot\n')[1].split('\n\n')[0];
  assert.match(group,/Disallow: \/api\//);
  assert.match(group,/Disallow: \/admin\//);
  assert.deepEqual(group.split('\n').filter(line => line.startsWith('Allow: ')),
    ['Allow: /','Allow: /api/marketplace/preview/', 'Allow: /api/marketplace/products$',
     'Allow: /api/marketplace/product/', 'Allow: /api/config$', 'Allow: /api/files?year=']);
  for (const path of ['/api/config','/api/files?year=first']) {
    assert.equal((await get(path)).headers.get('x-robots-tag'),'noindex');
  }
  const fallback = require('../utils/publicFallback').lookup('/sppu-pyq-drive-2024-pattern');
  assert.doesNotMatch(fallback.body,/\/api\/download\//);
  assert.match(fallback.body,/href="\/second-year-engineering"/);
  const html = render([{year:'first',subject:'Math',_id:'123',originalName:'Math.pdf'}],()=>'/math');
  assert.match(html,/href="\/api\/download\/123" rel="nofollow"/);
  assert.match(html,/href="\/math"/);
});
