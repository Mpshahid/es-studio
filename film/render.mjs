// Makes the pictures and the video on this PC. Runs as its own program, so a heavy job never slows the office down.
// Gets one job as JSON on stdin: { take, film, mode: 'stills' | 'video', scale, out, sound }. Prints one JSON object per line as it goes.
import http from 'node:http';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { LIBRARY } from '../paths.js';

let raw = ''; for await (const c of process.stdin) raw += c; const job = JSON.parse(raw), say = m => process.stdout.write(JSON.stringify(m) + '\n');
const HERE = dirname(fileURLToPath(import.meta.url)), MODULES = join(HERE, '../node_modules'), film = JSON.parse(readFileSync(join(job.take, job.film), 'utf8'));


// Only these folders can be read, and only by this page.
const ROOTS = { film: HERE, maps: join(HERE, 'maps'), take: job.take, library: LIBRARY, three: join(MODULES, 'three-film'), font: join(MODULES, '@fontsource/montserrat/files') };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => { const [, top, ...rest] = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/'), root = Object.hasOwn(ROOTS, top) ? ROOTS[top] : null, f = root && normalize(join(root, rest.join('/'))); if (!f || !f.startsWith(normalize(root) + sep) || !existsSync(f) || statSync(f).isDirectory()) return res.writeHead(404).end(); res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=3600' }); createReadStream(f).pipe(res); });
await new Promise(r => server.listen(0, '127.0.0.1', r));

const BROWSERS = join(process.env.LOCALAPPDATA || '', 'ms-playwright'), found = existsSync(BROWSERS) ? readdirSync(BROWSERS).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => b.slice(9) - a.slice(9)).map(n => join(BROWSERS, n, 'chrome-win64/chrome.exe')) : [];
const exe = [process.env.R3D_BROWSER, ...found, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && existsSync(p)); if (!exe) { say({ type: 'error', error: 'nobrowser' }); process.exit(1); }
let browser, page, ff; const leave = async code => { try { ff?.kill(); } catch {} try { await browser?.close(); } catch {} server.close(); process.exit(code); };
process.on('disconnect', () => leave(1)); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => leave(1));

let broken = null;
async function open() { // a fresh page gives all graphics memory back
  if (page) await page.close(); page = await browser.newPage(); broken = null; page.on('console', m => { const t = m.text(); if (/error/i.test(m.type()) && !/404/.test(t)) console.error('[page]', t); }); page.on('pageerror', e => { console.error('[page error]', e.stack || e.message); broken ??= e.message; });
  await page.goto(`http://127.0.0.1:${server.address().port}/film/stage.html?render=1&film=${encodeURIComponent(job.film)}&scale=${job.scale}${job.mode === 'stills' ? '&still=1' : ''}`, { waitUntil: 'load', timeout: 120000 });
  for (const t0 = Date.now(); !await page.evaluate(() => window.__ready === true); await new Promise(r => setTimeout(r, 200))) if (broken || Date.now() - t0 > 180000) throw new Error('stage: ' + (broken || 'too slow'));
}
const enter = async i => { const m = await page.evaluate(i => window.__shot(i), i); if (broken) throw new Error('shot ' + (i + 1) + ': ' + broken); return m; }, grab = async (i, q) => Buffer.from((await page.evaluate((i, q) => window.__frame(i, q), i, q)).split(',')[1], 'base64');
try {
  browser = await puppeteer.launch({ executablePath: exe, headless: true, protocolTimeout: 600000, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1200,1000'] });
  await open(); const n = film.shots.length; let last = {};
  if (job.mode === 'stills') {
    mkdirSync(join(job.take, job.out), { recursive: true }); const only = job.only || film.shots.map((_, i) => i); let k = 0;
    const ats = job.ats || [job.at ?? .62]; for (const i of only) for (const [q, a] of ats.entries()) { if (last.textures > 260) await open(); let light = 0, error = ''; const s = film.shots[i], file = `${job.out}/shot-${String(i + 1).padStart(2, '0')}${job.ats ? `-${q + 1}` : ''}.jpg`; try { if (!q) last = await enter(i); writeFileSync(join(job.take, file), await grab(Math.round((s.t0 + (s.t1 - s.t0) * a) * film.fps), .9)); light = await page.evaluate(() => window.__light()); } catch (e) { error = e.message; console.error(e); await open(); } say({ type: 'still', n: ++k, of: only.length * ats.length, shot: i, file, light, error }); }
    say({ type: 'done' });
  } else {
    const target = join(job.take, job.out), part = target.replace(/\.mp4$/, '.part.mp4'), frames = Math.round(film.duration * film.fps); mkdirSync(dirname(target), { recursive: true });
    ff = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(film.fps), '-c:v', 'mjpeg', '-i', '-', ...(job.sound ? ['-i', join(job.take, job.sound)] : []), '-c:v', 'libx264', '-preset', job.scale < 1 ? 'veryfast' : 'medium', '-crf', job.scale < 1 ? '24' : '18', '-maxrate', '16M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', '-r', String(film.fps), ...(job.sound ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []), '-movflags', '+faststart', part], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }); let err = ''; ff.stderr.on('data', d => { err = (err + d).slice(-2000); }); ff.stdin.on('error', () => {}); const ended = new Promise((ok, no) => { ff.on('error', no); ff.on('close', c => c === 0 ? ok() : no(new Error('ffmpeg: ' + err))); }); ended.catch(() => {});
    let shot = -1, told = 0; const t0 = Date.now();
    for (let i = 0; i < frames; i++) { const s = film.shots.findIndex(s => i / film.fps < s.t1 - 1e-6), at = s < 0 ? n - 1 : s; if (at !== shot) { if (last.textures > 260) { await open(); } last = await enter(at); shot = at; } if (!ff.stdin.write(await grab(i, .95))) await Promise.race([new Promise(r => ff.stdin.once('drain', r)), ended]); if (Date.now() - told > 1000) { told = Date.now(); say({ type: 'frame', n: i + 1, of: frames, shot, ms: Math.round((Date.now() - t0) / (i + 1)) }); } if (i % 150 === 0 && i) writeFileSync(join(job.take, dirname(job.out), 'now.jpg'), await grab(i, .8)); }
    ff.stdin.end(); await ended; if (existsSync(target)) rmSync(target); renameSync(part, target); say({ type: 'done', seconds: Math.round((Date.now() - t0) / 1000) });
  }
  await leave(0);
} catch (e) { console.error(e); say({ type: 'error', error: e.message }); await leave(1); }
