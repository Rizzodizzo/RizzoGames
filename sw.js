/* Rizzo Games service worker: one worker for the launcher and every game.
   - Every page (index.html, sudoku.html, ethereal-equus.html, ...) opens instantly from the saved copy, and
     GitHub is checked for a newer one at the same time. If there is one, the page is told, and games.js
     reloads into it (on the game's menu, so it never interrupts play). The very first visit uses the internet.
   - You never need to edit this file when you add a game or update one. The launcher tells it which game
     files exist, and it saves each one for offline play.
   - Games can ask "is there a newer version of me?" (Sudoku's update checks do this) and get an answer
     about their own page. */

const SCOPE = self.registration.scope;
const CACHE = 'rizzo-games:' + SCOPE;
const OLD_CACHES = ['sudoku-app:' + SCOPE];           // left behind by the old Sudoku-only worker
const SHELL = ['index.html', 'manifest.webmanifest', 'games.js', 'themes.js', 'cards.js', 'icon-192.png', 'icon-180.png', 'icon-512.png'];
// the Google Fonts every page uses, saved separately so they work offline too
const FONT_CACHE = 'rizzo-fonts:' + SCOPE;
const FONT_CSS = 'https://fonts.googleapis.com/', FONT_FILES = 'https://fonts.gstatic.com/';
// give up on the network after this long, so a weak signal with no data never leaves a blank screen
const slow = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
// pages that have a newer version waiting, but no open window has been told yet
const pending = new Set();

// One cache key per page: "/" and "/index.html" are the same page, and ?query / #hash are ignored
const pageKey = url => {
  const u = new URL(url, SCOPE);
  u.search = ''; u.hash = '';
  if (u.href === SCOPE || u.href.endsWith('/')) u.pathname += 'index.html';
  return u.href;
};
const isHtml = req => req.mode === 'navigate' || /\.html$/.test(new URL(req.url).pathname) || new URL(req.url).pathname.endsWith('/');

async function save(urls) {
  const cache = await caches.open(CACHE);
  await Promise.all(urls.map(u => {
    const key = /\.html$/.test(u) ? pageKey(u) : new URL(u, SCOPE).href;
    return fetch(new Request(key, {cache: 'no-cache'})).then(r => r.ok && cache.put(key, r)).catch(() => {});
  }));
}

self.addEventListener('install', e => {
  e.waitUntil(save(SHELL));
  self.skipWaiting();                        // take over straight away, no "close all tabs" needed
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (OLD_CACHES.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Fetch the newest copy of a page, save it, and say whether it differs from the saved copy
async function refreshPage(key) {
  const res = await fetch(key, {cache: 'no-cache'});
  if (!res.ok) throw new Error('bad response');
  const cache = await caches.open(CACHE);
  const old = await cache.match(key);
  const [now, before] = await Promise.all([res.clone().text(), old ? old.text() : null]);
  await cache.put(key, res.clone());
  return {res, changed: before !== null && before !== now};
}

// Tell the open windows showing this page that a newer version arrived
async function tellPages(key) {
  let told = 0;
  for (const c of await self.clients.matchAll({type: 'window', includeUncontrolled: true}))
    if (pageKey(c.url) === key) { c.postMessage({type: 'updated'}); told++; }
  if (told) pending.delete(key); else pending.add(key);   // nobody listening yet: say so at the next check
}

// The saved copy straight away (so switching games is instant), with a fresh copy fetched in the background
async function servePage(e) {
  const key = pageKey(e.request.url);
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  const net = refreshPage(key);
  if (saved) {
    const later = net.then(x => x.changed && tellPages(key)).catch(() => {});
    try { e.waitUntil(later); } catch {}
    return saved;
  }
  // first visit: nothing saved yet. If the network fails, show the launcher if that's saved, or a page that says what to do
  try { return (await slow(net, 12000)).res; } catch {
    net.catch(() => {});
    return (await cache.match(pageKey(SCOPE))) || offlinePage();
  }
}
function offlinePage() {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rizzo Games</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef3fc;color:#1d2433;font:700 17px/1.45 system-ui,-apple-system,sans-serif;text-align:center;padding:24px}
b{display:block;font-size:24px;margin-bottom:8px}button{margin-top:18px;padding:12px 22px;border:0;border-radius:14px;background:#2f5bd3;color:#fff;font:800 16px system-ui,-apple-system,sans-serif}</style>
<div><b>You're offline</b>This game hasn't been saved on this device yet.<br>Open Rizzo Games once with the internet on, and every game is saved for offline play.<br><button onclick="location.reload()">Try again</button></div>`,
    {headers: {'Content-Type': 'text/html; charset=utf-8'}});
}

// Fonts: the saved copy if there is one; otherwise fetch and save it. Offline with nothing saved,
// the stylesheet comes back empty straight away, so the page still draws (in the device's own font).
async function serveFont(req) {
  const cache = await caches.open(FONT_CACHE);
  const saved = await cache.match(req.url);
  if (saved) return saved;
  try {
    const r = await slow(fetch(req), 4000);
    if (r.ok || r.type === 'opaque') cache.put(req.url, r.clone()).catch(() => {});
    return r;
  } catch {
    if (req.url.startsWith(FONT_CSS)) return new Response('', {headers: {'Content-Type': 'text/css'}});
    return Response.error();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method === 'GET' && (req.url.startsWith(FONT_CSS) || req.url.startsWith(FONT_FILES))) { e.respondWith(serveFont(req)); return; }
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;
  if (isHtml(req)) { e.respondWith(servePage(e)); return; }
  // icons, manifest, games.js etc.: saved copy straight away, refreshed in the background
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(req, {ignoreSearch: true});
    const net = fetch(req, {cache: 'no-cache'}).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
    if (saved) { try { e.waitUntil(net.catch(() => {})); } catch {} return saved; }
    return slow(net, 12000);
  }));
});

self.addEventListener('message', e => {
  const d = e.data || {};
  // The launcher lists every game file, so they can all be played offline
  if (d.type === 'warm' && Array.isArray(d.urls)) {
    e.waitUntil(save(d.urls.filter(u => typeof u === 'string')));
    return;
  }
  // A game asks "is there something newer than me?"
  // Replies {type: 'checked', status: 'updated' | 'same' | 'offline', modified: <when the file was last committed>}
  if (d.type === 'check') {
    const key = pageKey((e.source && e.source.url) || SCOPE);
    const reply = msg => (e.ports && e.ports[0] ? e.ports[0] : e.source).postMessage({type: 'checked', ...msg});
    e.waitUntil(refreshPage(key)
      .then(x => {
        const newer = x.changed || pending.has(key);   // also counts a newer copy found while the page was opening
        pending.delete(key);
        reply({status: newer ? 'updated' : 'same', modified: x.res.headers.get('last-modified')});
      })
      .catch(() => reply({status: 'offline'})));
  }
});
