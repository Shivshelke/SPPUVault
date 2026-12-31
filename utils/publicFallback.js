const { getStaticFile } = require('./staticFiles');
const drive = '/sppu-pyq-drive-2024-pattern';
function lookup(path) {

  if (path !== '/' && path !== drive) return null;
  return { type: 'text/html; charset=utf-8', body: getStaticFile(path === '/' ? 'index.html' : drive.slice(1) + '.html') };
}

function send(req, res) {
  const backup = lookup(req.path.replace(/\/$/, '') || '/');
  if (!backup) return res.set({'Cache-Control':'no-store','Retry-After':'60'}).sendStatus(503);
  return res.set('Cache-Control', 'no-store').type(backup.type).send(backup.body);
}
const supports = path => ["/", drive, "/sitemap.xml"].includes(path.replace(/\/$/, "") || "/");
module.exports = { lookup, send, supports };
