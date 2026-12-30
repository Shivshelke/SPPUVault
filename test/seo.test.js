const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../utils/db');
const File = require('../models/File');
const { once } = require('node:events');

test('catalog and sitemap share the same published papers', async t => {
  const branch = 'Information Technology';
  const ai = {year:'third', branch, subject:'Artificial Intelligence', pattern:'2019', session:'Apr 2024'};
  const bsc = {year:'bsc_cs', branch:'SY B.Sc. CS', semester:'3', subject:'Software Engineering', pattern:'2024'};
  const docs = [ai, {...ai, subject:'A & B <Test>', pattern:'2024'}, bsc,
    ...Array.from({length:19}, () => ({...bsc, branch:'FY B.Sc. CS', semester:'2'}))]
    .map((f,i) => ({...f, _id:i, contentType:'regular'}));
  t.mock.method(db,'connectDB',async()=>{});
  t.mock.method(require('../models/CategoryConfig'),'findOne',async()=>null);
  t.mock.method(require('../models/Product'),'find',()=>({lean:async()=>[]}));
  t.mock.method(File,'distinct',async key=>docs.map(f=>f[key]));
  t.mock.method(File,'find',q=>({
    sort(){return this;},
    async lean(){return docs.filter(f=>Object.entries(q).every(([k,v])=>
      v instanceof RegExp ? v.test(f[k]) : v.$in ? v.$in.includes(f[k]) : f[k]===v));}
  }));
  const server = require('../server').listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const get = path=>fetch('http://127.0.0.1:'+server.address().port+path);
  const path = '/third-year-information-technology-engineering/artificial-intelligence';
  const old = '/second-year-mechanical-engineering/universal-human-values-and-professional-ethics';
  const redirect = await fetch('http://127.0.0.1:'+server.address().port+old, {redirect:'manual'});
  assert.equal(redirect.status,301);
  assert.equal(redirect.headers.get('location'),'/second-year-mechanical-engineering/universal-human-values');
  const html = await (await get(path)).text();
  assert.equal(html.split('id="seo-crawler-content"').length,2);
  assert.match(html,/1 exam paper\. Apr 2024/);
  docs.push({...ai, contentType:'regular', _id:77, originalName:'Important Questions Micro', downloadGate:{enabled:true}});
  const mixed = await (await get(path)).text();
  assert.match(mixed,/1 exam paper and 1 revision resource/);
  assert.doesNotMatch(mixed,/api\/download\/77/);
  docs.pop();
  assert.match(html, /<title>Artificial Intelligence — TE Information Technology .*2019 Pattern<\/title>/);
  assert.ok(html.includes('rel="canonical" href="https://sppupyq.live'+path+'"'));
  assert.match(html,/<h1>.*2019 Pattern/);
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  assert.equal((html.match(/FAQPage/g)||[]).length,1);
  assert.doesNotMatch(JSON.stringify(graph), /2024 Pattern/);
  assert.equal(graph[0].itemListElement.at(-1).item,'https://sppupyq.live'+path);
  assert.equal((await get(path+'-missing')).status,404);
  const branchHtml = await (await get(path.split('/artificial')[0])).text();
  assert.match(branchHtml,/2019 &amp; 2024 Pattern/);
  assert.match(branchHtml,/A &amp; B &lt;Test&gt;/);
  const subject = '/bsc/computer-science/sy/sem-3/software-engineering';
  assert.equal((await get(subject.replace('sem-3','sem-2'))).status,404);
  const sitemap = async()=> (await get('/sitemap.xml')).text();
  const xml = await sitemap();
  assert.ok(xml.includes(subject) && xml.includes(path));
  assert.match(await (await get(subject)).text(),/name="robots" content="index, follow"/);
  docs.pop();
  assert.ok(!(await sitemap()).includes(subject));
  assert.match(await (await get(subject)).text(),/name="robots" content="noindex, follow"/);
});
