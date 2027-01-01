/**
 * worker.js — Cloudflare Worker Entrypoint with Edge Cache for Public SEO Routes
 * Bridges Express into Cloudflare Workers via node:http and httpServerHandler.
 */
import { createServer } from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import app from './server.js';

import db from './utils/db.js';
import fallback from './utils/publicFallback.js';

const server = createServer((req, res) => db.withRequestDb(req, res, () => app(req, res)));
server.listen(8080);

const nodeHandler = httpServerHandler(server);

const CACHEABLE_PREFIXES = [
  '/first-year',
  '/second-year',
  '/third-year',
  '/final-year',
  '/sppu-',
  '/deld-',
  '/guides/'
];
const CACHEABLE_EXACT = new Set([
  '/',
  '/robots.txt',
  '/ads.txt',
  '/sitemap.xml',
  '/articles',
  '/sgpa-calculator'
]);

function isCacheablePublicSeoRequest(request, url) {
  if (request.method !== 'GET') return false;
  if (url.hostname !== 'sppupyq.live') return false;
  if (request.headers.has('authorization') || request.headers.has('range')) return false;
  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/markdown')) return false;
  const p = url.pathname;
  // Keep archive pages distinct and bypass all arbitrary query variants.
  if (/^\/(?:papers|exams)\/20\d{2}$/.test(p)) {
    return !url.search || /^\?page=(?:[2-9]|[1-9]\d{1,2}|1000)$/.test(url.search);
  }
  if (url.search) return false;
  return CACHEABLE_EXACT.has(p) || CACHEABLE_PREFIXES.some(pref => p.startsWith(pref));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!isCacheablePublicSeoRequest(request, url) || typeof caches === 'undefined' || !caches.default) {
      return nodeHandler.fetch(request, env, ctx);
    }

    // Invalidate the previous day-long robots cache on rollout.
    const cacheUrl = new URL(url);
    if (['/robots.txt','/sitemap.xml','/'].includes(url.pathname) || CACHEABLE_PREFIXES.some(p=>url.pathname.startsWith(p)))
      cacheUrl.searchParams.set('rules', 'catalog-v4');
    if (url.pathname === '/') cacheUrl.searchParams.set('assets', 'webp-woff2-v1');
    const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
    const cached = await caches.default.match(cacheKey).catch(() => null);
    if (cached) {
      return cached;
    }

    // A separate, longer-lived edge copy is only used on upstream failures.
    const sitemap = url.pathname === '/sitemap.xml';
    const lastGood = new Request(url.origin + '/sitemap.xml?backup=catalog-v4');
    const recover = async () => {
      const copy = await caches.default.match(lastGood).catch(() => null);
      return new Response(copy ? copy.body : 'Sitemap temporarily unavailable', {
        status: copy ? 200 : 503,
        headers: copy ? {'Content-Type':'application/xml', 'Cache-Control':'no-store'}
          : {'Retry-After':'60','Cache-Control':'no-store'}
      });
    };
    let response;
    try {
      response = await nodeHandler.fetch(request, env, ctx);
    } catch (error) {
      if (sitemap) return recover();
      const backup = fallback.lookup(url.pathname);
      if (!backup) throw error;
      console.error('Public route failed', url.pathname, error.name);
      return new Response(backup.body, { headers: {
        'Content-Type': backup.type, 'Cache-Control': 'no-store'
      } });
    }
    if (sitemap && response.status >= 500) return recover();
    if (response && response.status === 200) {
      const cc = response.headers.get('cache-control') || '';
      if (cc.includes('public') && !response.headers.has('set-cookie') && !/private|no-store/i.test(cc)) {
        if (sitemap && /xml/i.test(response.headers.get('content-type') || '')) {
          const copy = new Response(response.clone().body, {headers:{
            'Content-Type':'application/xml','Cache-Control':'public, max-age=86400'
          }});
          ctx.waitUntil(caches.default.put(lastGood, copy).catch(err => console.warn('Sitemap backup unavailable', err.name)));
        }
        ctx.waitUntil(caches.default.put(cacheKey, response.clone()).catch(err => console.warn('Cache write failed', err.name)));
      }
    }
    return response;
  }
};
