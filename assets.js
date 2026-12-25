// The real asset collector. The AI plans every scene (a small paid step). Everything after that is free:
// the narration is recorded on this PC, pictures come from Wikimedia Commons, and 3D models from your own library.
import { spawn } from 'node:child_process';
import { constants, setPriority } from 'node:os';
import { createInterface } from 'node:readline';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean } from './scout.js';
import { styleText } from './style.js';
import { LIBRARY, PYTHON, VOICES, VIDEOS, hasVoice } from './paths.js';

const text = { type: 'string' }, list = items => ({ type: 'array', items }), object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const SCHEMA = object({ scenes: list(object({ format: { type: 'string', enum: ['reel', 'long'] }, scene: { type: 'integer' }, build: text, labels: list(text), pictures: list(text), models: list(text) })) });
const FORMATS = ['long', 'reel'];

const SYSTEM = `You are the asset collector of a small studio that makes educational videos with realistic 3D animation for YouTube and Instagram. You get finished scripts. For every scene you decide what has to be on screen, so that the editor can build it without guessing.

For each scene give:
- format and scene: the script and the scene number you were given
- build: what the editor builds, in at most three sentences: the main object, the real place it sits in, what moves, and what the camera does. One idea and one camera move per scene. Bright and easy to read on a phone. A reel is upright, a long video is wide
- labels: the few short words or numbers shown on screen, at most three, and only what the narrator says or what names a part. Leave it empty if the picture explains itself
- pictures: up to two searches for Wikimedia Commons, only where a real photograph, scan or map shows the viewer something an animation cannot, or where the editor needs one as reference for a real thing. Use two to four plain English words that would appear in the file's title. Leave it empty if the scene needs none. Ask for at most ten searches in a whole script, so choose the scenes where they matter most
- models: the exact ids from the studio's own 3D library that really fit the scene. Leave it empty if none fits. Never invent an id

Keep neighbouring scenes in the same place where the story allows it, so the video feels like one world. Do not change the script.`;

const prompt = q => `Topic: ${q.title}

${q.scripts.map(s => `Script for the ${s.format === 'long' ? 'long video' : 'reel'} (format "${s.format}"), “${s.title}”:\n${s.scenes.map((c, i) => `Scene ${i + 1}\nNarrator: ${c.say}\nOn screen: ${c.show}`).join('\n\n')}`).join('\n\n')}

The studio's 3D library:
${q.library.length ? q.library.map(m => `- ${m.id} (${[m.kind, m.category, ...m.tags].filter(Boolean).join(', ')})`).join('\n') : 'It is empty.'}${styleText(q.style)}${q.rules.length ? `\n\nInstructions from the studio owner:\n${q.rules.map(r => `- ${r.avoid ? 'Avoid: ' : ''}${r.text}`).join('\n')}` : ''}`;

function read(json, q) { // one plan for every scene of the scripts, whatever the AI sent back. Throws if a script has no usable plan
  const got = JSON.parse(json).scenes, ids = new Map(q.library.map(m => [m.id.toLowerCase(), m.id])), rows = (x, n) => (Array.isArray(x) ? x : []).map(t => clean(t, 80)).filter(Boolean).slice(0, n);
  return q.scripts.flatMap(s => {
    const mine = got.filter(g => g.format === s.format); if (!mine.some(g => clean(g.build, 700))) throw new Error(`no plan for the ${s.format} script`);
    let left = 10; const few = l => { const k = l.slice(0, left); left -= k.length; return k; };
    return s.scenes.map((c, i) => { const g = mine.find(g => g.scene === i + 1) || {}; return { format: s.format, scene: i + 1, build: clean(g.build, 700) || c.show, labels: rows(g.labels, 3), pictures: few(rows(g.pictures, 2)), models: [...new Set(rows(g.models, 6).map(m => ids.get(m.toLowerCase())).filter(Boolean))] }; });
  });
}
export const ASSETS = { who: 'Asset collector', in: 'the asset collector', name: 'assets', system: SYSTEM, schema: SCHEMA, prompt, read, searches: 0, max: 32000, shorter: 'Trying again usually works.', check: 'Check your instructions for the asset collector.', none: 'The asset collector came back without a plan. Try again.' };

export const THUMBS = join(LIBRARY, 'thumbs');
export { VIDEOS };
export async function library() { try { return JSON.parse(await readFile(join(LIBRARY, 'catalog.json'), 'utf8')).assets.map(a => ({ id: a.id, kind: a.kind, category: a.category, tags: a.tags || [], glb: a.glb || '', thumb: a.thumb || '', licence: a.licence || '', credit: a.credit || '', must: !!a.credit_required })); } catch (e) { console.error('3D library:', e.message); return []; } }

const wait = (ms, signal) => new Promise((ok, no) => { if (signal.aborted) return no(signal.reason); const stop = () => { clearTimeout(t); no(signal.reason); }, t = setTimeout(() => { signal.removeEventListener('abort', stop); ok(); }, ms); signal.addEventListener('abort', stop, { once: true }); });

function record(scripts, out, send, signal) { // speaks and times the narration with voice.py
  return new Promise((ok, no) => {
    if (!hasVoice()) return no(new Error('novoice'));
    const p = spawn(PYTHON, ['-X', 'utf8', fileURLToPath(new URL('./voice.py', import.meta.url))], { windowsHide: true, signal, stdio: ['pipe', 'pipe', 'pipe'] }); let result = null, err = '';
    try { setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch {} // so the PC stays usable
    p.stdin.on('error', () => {}); p.stdin.end(JSON.stringify({ out, models: VOICES, scripts: scripts.map(s => ({ format: s.format, scenes: s.scenes.map(c => c.say) })) }));
    p.stderr.on('data', d => { err = (err + d).slice(-3000); });
    const lines = createInterface({ input: p.stdout }); lines.on('line', l => { let m; try { m = JSON.parse(l); } catch { return; } if (m.type === 'done') result = m; else send(m); });
    p.on('error', no); p.on('close', code => { if (signal.aborted) no(signal.reason); else if (code === 0 && result) ok(result); else { console.error('Narration:', code, err); no(new Error('voice')); } });
  });
}

const COMMONS = process.env.ES_COMMONS_BASE || 'https://commons.wikimedia.org', FILES = process.env.ES_COMMONS_BASE ? [process.env.ES_COMMONS_BASE + '/'] : ['https://upload.wikimedia.org/', 'https://thumb.wikimedia.org/'], AGENT = { 'User-Agent': 'ESStudio/1.0 (educational video tool)' }, PAUSE = Number(process.env.ES_PAUSE) || 1000;
const FREE = /^(cc0|public domain|cc by(-sa)? \d)/i, plain = h => clean(String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&quot;/g, "'").replace(/&nbsp;/g, ' '), 120);
async function polite(url, signal) { // waits and tries again when Wikimedia is busy
  for (let turn = 0; ; turn++) {
    let r, busy = true;
    try { r = await fetch(url, { headers: AGENT, signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) }); busy = r.status === 429 || r.status >= 500; } catch (e) { if (signal.aborted) throw e; }
    if (r?.ok && /json/.test(r.headers.get('content-type') || '')) { const d = await r.json(); if (!d.error) return d; busy = /busy|ratelimit|maxlag|timeout/.test(d.error.code); if (!busy) throw new Error('Wikimedia: ' + d.error.code); }
    else if (r?.ok) return r;
    if (!busy || turn >= 3) throw new Error(r?.ok ? "Wikimedia stayed too busy" : `Wikimedia answered ${r?.status ?? "nothing"}`); await wait(PAUSE * [3, 10, 30][turn], signal);
  }
}
async function pictures(query, want, taken, folder, name, signal) { // downloads free pictures only, each with its maker, licence and page
  const d = await polite(`${COMMONS}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrnamespace: 6, gsrsearch: `${query} filetype:bitmap`, gsrlimit: 20, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: 1920 })}`, signal), out = [];
  for (const p of Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index)) {
    if (out.length >= want) break; const i = p.imageinfo?.[0], m = i?.extmetadata || {}, licence = plain(m.LicenseShortName?.value), url = i?.thumburl || i?.url || '';
    if (taken.has(p.title) || !FREE.test(licence) || /\b(nc|nd)\b/i.test(licence) || !['image/jpeg', 'image/png'].includes(i.mime) || i.width < 1000 || !FILES.some(f => url.startsWith(f))) continue;
    try {
      const r = await polite(url, signal), type = r.headers?.get('content-type') || ''; if (!/^image\/(jpeg|png)/.test(type)) continue; const body = Buffer.from(await r.arrayBuffer()); if (!body.length || body.length > 25e6) continue;
      const file = `${name}-${out.length + 1}.${/png/.test(type) ? 'png' : 'jpg'}`; await writeFile(join(folder, file), body); taken.add(p.title);
      out.push({ file: `pictures/${file}`, title: clean(p.title.replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' '), 120), licence, author: plain(m.Artist?.value) || 'Unknown', page: /^https:\/\//.test(i.descriptionurl || '') ? i.descriptionurl : '' });
    } catch (e) { if (signal.aborted) throw e; console.error('Picture:', e.message); }
    await wait(PAUSE, signal);
  }
  return out;
}

// Collects everything for one video into its own folder. Never removes older files. send gets every real step.
export async function collect({ id, take, scripts, plan, by }, send, signal) {
  const dir = `${id}/take-${take}`, folder = join(VIDEOS, dir), shots = join(folder, 'pictures'); await mkdir(shots, { recursive: true });
  const voice = await record([...scripts].sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format)), folder, send, signal);
  const shelf = new Map((await library()).map(m => [m.id, m])), taken = new Set(), total = plan.reduce((n, s) => n + s.pictures.length, 0), scenes = []; let done = 0, failed = 0;
  send({ type: 'pictures', n: 0, of: total });
  for (const s of plan) {
    const found = [];
    for (const [k, q] of s.pictures.entries()) {
      send({ type: 'looking', query: q, scene: s.scene }); let got = [];
      try { got = await pictures(q, s.pictures.length > 1 ? 1 : 2, taken, shots, `${s.format}-${String(s.scene).padStart(2, '0')}-${k + 1}`, signal); } catch (e) { if (signal.aborted) throw e; failed++; console.error('Picture search:', e.message); }
      found.push(...got); send({ type: 'pictures', n: ++done, of: total, got: got.map(p => ({ src: `/videos/${dir}/${p.file}`, title: p.title })), query: q });
    }
    scenes.push({ ...s, found, models: s.models.map(m => shelf.get(m)).filter(Boolean).map(m => ({ id: m.id, glb: m.glb, thumb: m.thumb.replace(/^thumbs\//, ''), licence: m.licence, credit: m.credit, must: m.must })) });
  }
  const credits = [...scenes.flatMap(s => s.found.map(p => `“${p.title}” by ${p.author}, ${p.licence}, ${p.page}`)), ...new Set(scenes.flatMap(s => s.models.filter(m => m.must).map(m => m.credit || `${m.id}, ${m.licence}`)))];
  const all = { id, dir, at: Date.now(), by, voice, scenes, credits, failed };
  await writeFile(join(folder, 'assets.json'), JSON.stringify({ ...all, library: LIBRARY.replaceAll('\\', '/'), scripts }, null, 1)); await writeFile(join(folder, 'CREDITS.txt'), ['Pictures from Wikimedia Commons and models that need a credit:', ...credits, '', 'Narration: Kokoro, an AI voice. Mark the video as altered or synthetic content.'].join('\n'));
  return all;
}
