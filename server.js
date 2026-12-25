// Serves the dashboard on this PC only, and keeps the API keys. Keys go in, but are never sent back to the browser.
import { createServer } from 'node:http';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFileSync, createReadStream, statSync, renameSync } from 'node:fs';
import { createLive } from './live.js';
import { THUMBS, VIDEOS } from './assets.js';
import { API as BUFFER } from './buffer.js';

const root = fileURLToPath(new URL('./public', import.meta.url));
const three = fileURLToPath(new URL('./node_modules/three', import.meta.url));
const keyFile = fileURLToPath(new URL('./keys.local.json', import.meta.url)); // outside the served folders, and in .gitignore
const placeFile = fileURLToPath(new URL('./settings.local.json', import.meta.url)); // the city you chose for the weather
const port = Number(process.env.PORT) || 4780, hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
// This program has no window of its own, so problems are also written to studio.log.
const logFile = fileURLToPath(new URL('./studio.log', import.meta.url)), shout = console.error;
console.error = (...a) => { shout(...a); try { if ((statSync(logFile, { throwIfNoEntry: false })?.size ?? 0) > 1e6) renameSync(logFile, logFile + '.old'); appendFileSync(logFile, `${new Date().toISOString()} ${a.map(x => x?.stack || String(x)).join(' ')}\n`); } catch {} };
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

// Each test only lists what the key may use, which costs nothing.
const SERVICES = {
  anthropic: key => ['https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }],
  gemini: key => ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': key }],
  openai: key => ['https://api.openai.com/v1/models', { Authorization: `Bearer ${key}` }],
  youtube: key => ['https://www.googleapis.com/youtube/v3/videoCategories?part=snippet&regionCode=US', { 'x-goog-api-key': key }],
  buffer: key => [BUFFER, { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, '{"query":"query { account { organizations { id } } }"}'],
};
async function readKeys() { try { return JSON.parse(await readFile(keyFile, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } }
async function saveKeys(keys) { await writeFile(keyFile + '.tmp', JSON.stringify(keys, null, 2), { mode: 0o600 }); await rename(keyFile + '.tmp', keyFile); }
const status = keys => Object.fromEntries(Object.keys(SERVICES).map(id => [id, { saved: !!keys[id], works: keys[id]?.works ?? null }]));
let queue = Promise.resolve(); // one change at a time, so two saves cannot overwrite each other
const change = fn => (queue = queue.catch(() => {}).then(fn));

// Weather from Open-Meteo, which needs no key. It is only asked once you have chosen a city, and only gets that city.
let place, sky = null, skyAt = 0;
const ask = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('Weather service answered ' + r.status); return r.json(); };
async function weather() {
  if (place === undefined) try { place = JSON.parse(await readFile(placeFile, 'utf8')).place || null; } catch { place = null; }
  if (!place) return {}; if (sky && Date.now() - skyAt < 15 * 60e3) return sky;
  try { const d = await ask(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,wind_speed_10m,is_day&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`); sky = { city: place.city, temp: d.current.temperature_2m, code: d.current.weather_code, wind: d.current.wind_speed_10m, day: !!d.current.is_day, high: d.daily.temperature_2m_max[0], low: d.daily.temperature_2m_min[0] }; skyAt = Date.now(); return sky; }
  catch { return { city: place.city }; }
}
async function choosePlace(name) {
  if (!name) place = null; else { const d = await ask(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(name)}`), r = d.results?.[0]; if (!r) return { error: 'That city was not found. Check the spelling.' }; place = { city: [r.name, r.country].filter(Boolean).join(', '), lat: +r.latitude.toFixed(2), lon: +r.longitude.toFixed(2) }; }
  sky = null; await writeFile(placeFile, JSON.stringify({ place })); return weather();
}

// The Live office: real agents work here in the background, also when no page is open.
const sdk = () => import('@anthropic-ai/sdk').then(m => m.default, () => null);
const live = createLive({ file: fileURLToPath(new URL('./live.local.json', import.meta.url)), getKeys: readKeys, getSdk: sdk, openaiBase: process.env.ES_OPENAI_BASE });
async function watchLive(req, res) { // sends the whole state now and after every change, to every open page
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' }); let wait = null;
  const send = async () => { wait = null; try { const d = await live.state(); if (!res.destroyed) res.write(`data: ${JSON.stringify(d)}\n\n`); } catch (e) { console.error('Live:', e.message); } }, soon = () => { wait ??= setTimeout(send, 60); };
  live.bus.on('change', soon); const beat = setInterval(() => res.write(': here\n\n'), 20000); res.on('close', () => { clearInterval(beat); clearTimeout(wait); live.bus.off('change', soon); }); await send();
}
async function quit() { await live.close(); setTimeout(() => process.exit(0), 200); }

async function api(req, res, path) {
  const send = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  if (!['/api/keys', '/api/weather', '/api/live', '/api/live/watch', '/api/film', '/api/film/look', '/api/quit'].includes(path)) return send(404, { error: 'Not found' });
  if (req.method === 'GET' && path === '/api/live/watch') return watchLive(req, res);
  if (req.method === 'GET' && path === '/api/live') return send(200, await live.state());
  if (req.method === 'GET' && path === '/api/quit') return send(405, { error: 'Not allowed' });
  if (req.method === 'GET') return send(200, path === '/api/weather' ? await weather() : status(await readKeys()));
  // Only this page may change settings, not another website open in the same browser.
  if (req.method !== 'POST' || !hosts.has((req.headers.origin || '').replace(/^http:\/\//, '')) || !/^application\/json/.test(req.headers['content-type'] || '')) return send(403, { error: 'Not allowed' });
  let raw = ''; for await (const part of req) { raw += part; if (raw.length > (path === '/api/live' || path.startsWith('/api/film') ? 90000 : 4000)) return send(413, { error: 'Too long' }); }
  let body; try { body = JSON.parse(raw); } catch { return send(400, { error: 'Not readable' }); }
  if (path === '/api/quit') { send(200, { ok: true }); return quit(); }
  if (path.startsWith('/api/film')) { const gone = new AbortController(); res.on('close', () => { if (!res.writableEnded) gone.abort(); }); return send(...await live.edits(path, body, gone.signal)); }
  if (path === '/api/live') { const [code, error, why] = await live.act(body); return send(code, error ? { error, code: why } : { ok: true }); }
  if (path === '/api/weather') { try { return send(200, await choosePlace(String(body?.city ?? '').trim().slice(0, 80))); } catch { return send(200, { error: 'The weather service could not be reached. Try again later.' }); } }
  const { id, action, key } = body || {}; if (!Object.hasOwn(SERVICES, id)) return send(400, { error: 'Unknown service' });
  if (action === 'save') { const k = String(key ?? '').trim(); if (!/^[\x21-\x7e]{16,400}$/.test(k)) return send(400, { error: 'That does not look like a key. Copy the whole key, without spaces.' }); return send(200, await change(async () => { const all = await readKeys(); all[id] = { key: k, works: null }; await saveKeys(all); live.refresh(); return status(all); })); }
  if (action === 'remove') return send(200, await change(async () => { const all = await readKeys(); delete all[id]; await saveKeys(all); live.refresh(); return status(all); }));
  if (action === 'test') {
    const now = (await readKeys())[id]; if (!now) return send(400, { error: 'Save a key first.' }); let works = null, error = '';
    try { const [url, headers, ask] = SERVICES[id](now.key), r = await fetch(url, { headers, signal: AbortSignal.timeout(12000), ...(ask ? { method: 'POST', body: ask } : {}) }); works = r.ok ? !ask || !(await r.json()).errors : [400, 401, 403].includes(r.status) ? false : null; if (works !== true) error = works === false ? 'The service did not accept this key.' : `The service answered with error ${r.status}. Try again later.`; } catch { error = 'The service could not be reached. Check the internet connection.'; }
    const all = await change(async () => { const a = await readKeys(); if (a[id]?.key === now.key) { a[id].works = works; await saveKeys(a); } return a; }); return send(200, { ...status(all), error });
  }
  send(400, { error: 'Unknown action' });
}

createServer(async (req, res) => {
  try {
    if (!hosts.has(req.headers.host)) return res.writeHead(403).end('Not allowed'); // stops other sites pointing their own name at this PC
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.startsWith('/api/')) return await api(req, res, path);
    const [, first] = path.split('/'), base = { three, videos: VIDEOS, library: THUMBS }[first] || root; // videos: what the agents made. library: small pictures of your 3D models
    const file = normalize(join(base, path === '/' ? 'index.html' : base === root ? path : path.slice(first.length + 1)));
    if (!file.startsWith(base + sep)) throw new Error('outside the served folders');
    if (base === VIDEOS && !/\.(wav|jpg|png|mp4)$/.test(file)) throw new Error('not for the page');
    if (extname(file) === '.mp4') { // a video can be large, so it is sent piece by piece
      const size = statSync(file).size, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), a = m ? Number(m[1]) : 0, b = Math.min(m?.[2] ? Number(m[2]) : size - 1, size - 1); if (a > b) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) }); return createReadStream(file, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
    }
    const body = await readFile(file), part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // sound players ask for a part, to jump to a moment
    if (part) { const a = Number(part[1]), b = Math.min(part[2] ? Number(part[2]) : body.length - 1, body.length - 1); if (a > b) return res.writeHead(416, { 'Content-Range': `bytes */${body.length}` }).end(); return res.writeHead(206, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Range': `bytes ${a}-${b}/${body.length}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }).end(body.subarray(a, b + 1)); }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }).end(body);
  } catch (e) {
    if (res.headersSent) return res.end();
    const api = req.url.startsWith('/api/'); if (api) console.error('Settings:', e.message);
    res.writeHead(api ? 500 : 404, { 'Content-Type': api ? 'application/json' : 'text/plain' }).end(api ? '{"error":"The settings file could not be read or saved."}' : 'Not found');
  }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'ES Studio is already running.' : e); process.exit(1); }).listen(port, '127.0.0.1', () => console.log(`ES Studio: http://localhost:${port}`));
