/**
 * utils/indexNow.js — Instant search engine ping via IndexNow (Bing, ChatGPT Search, Yandex, etc.)
 */
const INDEXNOW_KEY = process.env.INDEXNOW_KEY || 'sppu2025vaultindexnowkey8842109a';

async function pingIndexNow(urls, baseUrl = 'https://sppupyq.live') {
  try {
    const cleanBase = (baseUrl || process.env.APP_URL || 'https://sppupyq.live').replace(/\/$/, '');
    const host = new URL(cleanBase).host;
    const urlList = (Array.isArray(urls) ? urls : [urls])
      .filter(Boolean)
      .map(u => (u.startsWith('http') ? u : `${cleanBase}${u.startsWith('/') ? u : '/' + u}`));

    if (!urlList.length) return { skipped: true };

    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key: INDEXNOW_KEY,
        keyLocation: `${cleanBase}/${INDEXNOW_KEY}.txt`,
        urlList
      })
    });
    console.log(`[IndexNow] Pinged ${urlList.length} URL(s) -> HTTP ${res.status}`);
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.warn('[IndexNow Warning]:', err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = {
  INDEXNOW_KEY,
  pingIndexNow
};
