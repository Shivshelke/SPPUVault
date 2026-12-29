const { getStaticFile } = require('./staticFiles');
const drive = '/sppu-pyq-drive-2024-pattern';
const pages = ['/', drive, '/articles', '/sgpa-calculator', '/about', '/contact', '/bsc'];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(path => `  <url><loc>https://sppupyq.live${path}</loc></url>`).join('\n')}
</urlset>`;

function lookup(path) {
  if (path === '/sitemap.xml') return { type: 'application/xml; charset=utf-8', body: sitemap };
  if (path !== '/' && path !== drive) return null;
  return { type: 'text/html; charset=utf-8', body: getStaticFile(path === '/' ? 'index.html' : drive.slice(1) + '.html') };
}

function send(req, res) {
  const backup = lookup(req.path.replace(/\/$/, '') || '/');
  if (!backup) return res.sendStatus(503);
  return res.set('Cache-Control', 'no-store').type(backup.type).send(backup.body);
}
const supports = path => ["/", drive, "/sitemap.xml"].includes(path.replace(/\/$/, "") || "/");
module.exports = { lookup, send, supports };
