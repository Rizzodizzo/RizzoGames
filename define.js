/* ======================================================================
   RIZZO GAMES: word definitions, for the word games (Rizzle, Word Weave).
     Define.show(word)     a pop-up with the word's meanings
     Define.link(word, t)  a tappable word (t: the text to show, default the word in capitals)
   Any element with class "rz-def" and a data-word opens the pop-up when tapped.
   Meanings come from the Free Dictionary API (dictionaryapi.dev), with Wiktionary for the words it
   doesn't know. Only the word itself is sent. Each answer is kept on this device, so a word looked
   up once opens straight away next time, even offline.
   The pop-up takes the page's own colours (--panel, --ink, --muted, --accent) when it has them.
   ====================================================================== */
(() => {
  const KEY = 'rz-define-cache', MAX = 400;
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const remember = (w, v) => {
    cache[w] = v;
    const ks = Object.keys(cache); if (ks.length > MAX) ks.slice(0, ks.length - MAX).forEach(k => delete cache[k]);
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
  };
  // Wiktionary's definitions come as HTML: read just the text, in an inert document (nothing in it loads or runs)
  const strip = h => (new DOMParser().parseFromString(String(h), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
  const timed = (url, ms = 7000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, {signal: c.signal}).finally(() => clearTimeout(t)); };

  // {word, phonetic, senses: [{pos, text, example}]}, or null when neither source knows the word
  async function lookup(word) {
    const w = String(word).toLowerCase().trim();
    if (w in cache) return cache[w];
    let reached = false;
    try {
      const r = await timed('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w));
      reached = true;
      if (r.ok) {
        const data = await r.json(), senses = [];
        for (const e of data) for (const m of e.meanings || []) for (const d of (m.definitions || []).slice(0, 2)) senses.push({pos: m.partOfSpeech, text: d.definition, example: d.example || ''});
        if (senses.length) { const v = {word: w, phonetic: (data.find(e => e.phonetic) || {}).phonetic || '', senses: senses.slice(0, 5)}; remember(w, v); return v; }
      }
    } catch {}
    try {
      const r = await timed('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(w));
      reached = true;
      if (r.ok) {
        const data = await r.json(), senses = [];
        for (const m of data.en || []) for (const d of (m.definitions || []).slice(0, 2)) { const t = strip(d.definition || ''); if (t) senses.push({pos: (m.partOfSpeech || '').toLowerCase(), text: t, example: d.examples && d.examples[0] ? strip(d.examples[0]) : ''}); }
        if (senses.length) { const v = {word: w, phonetic: '', senses: senses.slice(0, 5)}; remember(w, v); return v; }
      }
    } catch {}
    if (!reached) throw new Error('offline');
    remember(w, null);
    return null;
  }

  /* ---------- the pop-up ---------- */
  const css = document.createElement('style');
  css.textContent = `
.rz-def-cover{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;padding:16px;background:rgba(10,12,24,.5);animation:rzdf .18s}
@media (min-width:600px){.rz-def-cover{align-items:center}}
@keyframes rzdf{from{opacity:0}}
.rz-def-card{position:relative;width:min(440px,100%);max-height:75vh;overflow-y:auto;padding:20px 20px 18px;border-radius:22px;background:var(--panel,#fff);color:var(--ink,#1d2433);
  box-shadow:0 18px 40px rgba(0,0,0,.3);font-family:Nunito,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;animation:rzdp .25s cubic-bezier(.2,.8,.2,1);text-align:left}
@keyframes rzdp{from{transform:translateY(16px);opacity:0}}
.rz-def-card h3{margin:0 40px 2px 0;font-size:1.5rem;font-weight:900;letter-spacing:.02em;text-transform:uppercase}
.rz-def-card .ph{color:var(--muted,#6b7280);font-weight:700;font-size:.92rem}
.rz-def-card ol{margin:12px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}
.rz-def-card li{font-weight:700;line-height:1.4;font-size:.98rem}
.rz-def-card li i{display:inline-block;margin-right:6px;padding:1px 8px;border-radius:99px;background:color-mix(in srgb,var(--accent,#2f5bd3) 14%,transparent);color:var(--accent,#2f5bd3);font-style:normal;font-weight:900;font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;vertical-align:1px}
.rz-def-card li q{display:block;margin-top:3px;color:var(--muted,#6b7280);font-weight:600;font-style:italic}
.rz-def-card .msg{margin:12px 0 0;color:var(--muted,#6b7280);font-weight:700;line-height:1.4}
.rz-def-card .src{margin:14px 0 0;color:var(--muted,#6b7280);font-size:.72rem;font-weight:700}
.rz-def-card .x{position:absolute;top:14px;right:14px;width:34px;height:34px;border:0;border-radius:50%;background:color-mix(in srgb,var(--ink,#1d2433) 9%,transparent);color:inherit;font:900 18px/1 system-ui;cursor:pointer}
.rz-def{all:unset;cursor:pointer;color:inherit;font:inherit;text-decoration:underline dotted;text-decoration-thickness:2px;text-underline-offset:3px;-webkit-tap-highlight-color:transparent}
.rz-def:focus-visible{outline:2px solid var(--accent,#2f5bd3);outline-offset:2px;border-radius:3px}
.rz-def-btn{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:6px 2px;color:var(--accent,#2f5bd3);font:inherit;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent}
.rz-def-btn svg{width:18px;height:18px}`;
  document.head.appendChild(css);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  let open = null;
  function close() { if (open) { open.remove(); open = null; } }
  async function show(word) {
    close();
    const w = String(word).toLowerCase().trim();
    const cover = document.createElement('div');
    cover.className = 'rz-def-cover';
    cover.innerHTML = `<div class="rz-def-card" role="dialog" aria-label="Meaning of ${esc(w)}"><button class="x" aria-label="Close">×</button><h3>${esc(w)}</h3><p class="msg">Looking it up…</p></div>`;
    cover.addEventListener('click', e => { if (e.target === cover || e.target.closest('.x')) close(); });
    document.body.appendChild(cover); open = cover;
    const card = cover.firstElementChild;
    try {
      const d = await lookup(w);
      if (open !== cover) return;
      card.innerHTML = `<button class="x" aria-label="Close">×</button><h3>${esc(w)}</h3>` + (d
        ? `${d.phonetic ? `<div class="ph">${esc(d.phonetic)}</div>` : ''}<ol>${d.senses.map(s => `<li>${s.pos ? `<i>${esc(s.pos)}</i>` : ''}${esc(s.text)}${s.example ? `<q>${esc(s.example)}</q>` : ''}</li>`).join('')}</ol>`
        : `<p class="msg">No definition found for this one. It's in the game's word list, but the dictionaries don't have it.</p>`);
    } catch {
      if (open !== cover) return;
      card.innerHTML = `<button class="x" aria-label="Close">×</button><h3>${esc(w)}</h3><p class="msg">Meanings need the internet. Try again once you're back online.</p>`;
    }
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.stopImmediatePropagation(); close(); } }, true);
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.rz-def[data-word], .rz-def-btn[data-word]'); if (b) { e.preventDefault(); e.stopPropagation(); show(b.dataset.word); } }, true);
  const link = (word, text) => `<button type="button" class="rz-def" data-word="${esc(String(word).toLowerCase())}" aria-label="Meaning of ${esc(word)}">${esc(text ?? String(word).toUpperCase())}</button>`;
  const BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V5.5M8 7h8M8 11h6"/></svg>';
  const button = (word, text) => `<button type="button" class="rz-def-btn" data-word="${esc(String(word).toLowerCase())}">${BOOK}${esc(text || 'What does it mean?')}</button>`;
  window.Define = {show, lookup, link, button, close};
})();
