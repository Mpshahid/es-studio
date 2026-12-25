// The real editor. The AI turns the collected scenes into a shot plan (a small paid step). It only fills in a fixed form, it never writes code.
// Everything after that is free and runs on this PC: a still of every shot, the sound, and the video.
import { spawn, execFile } from 'node:child_process';
import { constants, setPriority } from 'node:os';
import { createInterface } from 'node:readline';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean } from './scout.js';
import { styleText } from './style.js';
import { library } from './assets.js';
import { LIBRARY, PYTHON, VIDEOS } from './paths.js';

const RENDER = fileURLToPath(new URL('./film/render.mjs', import.meta.url));
export const PLACES = ['living_room', 'kitchen', 'bedroom', 'office', 'laboratory', 'hospital_room', 'workshop', 'garden', 'street', 'field', 'space'], TIMES = ['day', 'evening', 'night'];
export const KINDS = ['model', 'box', 'cylinder', 'pipe', 'cone', 'sphere', 'ring', 'tube', 'gear', 'spring', 'arrow', 'panel', 'brand', 'chart', 'picture', 'flow', 'waves', 'glow', 'earth', 'moon', 'sun', 'rock', 'comet', 'dust_stream', 'orbit', 'meteors'];
export const MATERIALS = ['', 'steel', 'dark_steel', 'brass', 'copper', 'gold', 'aluminium', 'plastic', 'dark_plastic', 'rubber', 'paper', 'ceramic', 'circuit_board', 'silicon', 'stone', 'skin', 'water', 'oil', 'wood', 'brick', 'concrete', 'leather', 'metal_plate', 'asphalt', 'marble', 'fabric', 'glass', 'glow'];
const DO = ['show', 'hide', 'move', 'turn', 'spin', 'grow', 'circle'], FORMATS = ['long', 'reel'];

const text = { type: 'string' }, num = { type: 'number' }, int = { type: 'integer' }, one = list => ({ type: 'string', enum: list }), list = items => ({ type: 'array', items }), object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const SCHEMA = object({ shots: list(object({
  format: one(['reel', 'long']), scene: int, starts: text, place: one(PLACES), time: one(TIMES), surface: one(['table', 'floor', 'air']),
  objects: list(object({ id: text, kind: one(KINDS), model: text, material: one(MATERIALS), color: text, size: list(num), at: list(num), turn: list(num), text, points: list(list(num)), series: list(object({ name: text, color: text, points: list(list(num)) })), cut: { type: 'boolean' }, hidden: { type: 'boolean' } })),
  moves: list(object({ id: text, do: one(DO), when: text, seconds: num, to: list(num), around: text })),
  camera: object({ focus: list(text), focus2: list(text), side: num, up: num, fill: num, side2: num, up2: num, fill2: num }),
  labels: list(object({ id: text, text, when: text })), title: object({ text, when: text }), counter: object({ text, from: num, to: num, when: text, seconds: num }), note: text,
  split: object({ name: text, name2: text, side: num, up: num, fill: num }),
})) });

const SYSTEM = `You are the video editor of a small studio that makes educational videos with realistic 3D animation. You get finished scripts with a plan for every scene and the exact length of every line. You turn them into shots by filling in a form. A program on the studio's PC then builds and films exactly what you wrote, so you must think in real sizes and positions. You cannot see the result, so keep every shot simple, clear and physically correct.

Each shot shows one idea with one camera move. Normally one shot covers one scene. Split a scene into two shots only when it is longer than about seven seconds or shows two different things: the second shot's "starts" is then the exact word of the narration at which the cut happens. For the first shot of a scene, "starts" is empty. No shot may be shorter than 2.6 seconds. Cover every scene, in order.

THE SPACE. Metres. x is right, y is up, z comes towards the camera. The point 0,0,0 is the middle of the table top (surface "table"), the ground (surface "floor"), or the middle of space (surface "air", with place "space"). In space you choose your own scale: keep everything between 0.2 and 30 units.
Tables are about 1.8 wide and 0.65 deep, so things on a table should be 0.1 to 0.6 in size and stand within 0.7 of the middle. Things on the floor are 0.5 to 5 in size.
Places already look furnished. Do not rebuild the room. time is day, evening or night. In space it does not matter.

OBJECTS, with at = position, turn = degrees around x, y, z, and what the three numbers of size mean. Most stand on at with their underside. Use 0 for numbers that do not apply.
- model: a ready-made model from the list you are given. Its id goes in "model". size = [longest side, or 0 for its real size, 0, 0]. Prefer these for everyday things. Its front faces the camera
- box [width, height, depth], cylinder [diameter, height, 0], cone [diameter, height, 0], sphere [width, height, depth] centred on at, ring [diameter, thickness, 0] lying flat and centred on at, pipe [diameter, height, wall thickness]
- tube: a round rod or cable through points. size = [thickness, 0, 0]
- gear [diameter, thickness, number of teeth], standing upright and facing the camera, centred on at. It turns around z. Two gears mesh when their distance is the sum of their radii, and they spin in opposite directions
- spring [diameter, height, number of turns], arrow [length, width, 0] starting at at and pointing up: turn it with "turn" (z -90 points right, z 90 left, z 180 down)
- panel [width, height, 0]: a sign with "text". brand [width, height, 0]: the studio's own name plate, about three times as wide as high
- chart [width, height, 0]: a screen that draws one or two curves. text = its title. series = name, colour and points from [0,0] to [1,1], x is time or size, y is the value. The curve is drawn during the shot. At least 0.5 wide on a table
- picture [largest width, largest height, 0]: a framed real photograph from the pictures of this scene. "model" is its file name
- flow [bead size, number of beads, speed]: bright beads running along points, for current, light, water, air or data. waves [diameter, number of rings, speed]: rings spreading out flat from at. glow [size, 0, 0]: a soft light
- earth, moon, sun [diameter, 0, 0], rock and comet [width, height, depth], all centred on at. The tail of a comet points to the right until you turn it
- orbit [length, width, 0]: a thin line around at, lying flat. dust_stream [length, width, thickness]: a long oval river of dust. at is one end of its long axis where its focus lies, and it reaches far to the right. Turn it to tilt it. With width 0 it is a straight river through at, from left to right
- meteors [how many in ten seconds, spread in degrees, 0]: shooting stars in the night sky. Only outdoors at night, with the camera focus on the meteors
material gives the surface. color is a hex colour such as #FFC94A, or empty for the natural one. points are lists of three numbers, relative to at. cut true slices the object open and takes away its front half, so you can see what stands inside: use it on shells, pipes, boxes and housings, and put the inner parts inside as separate objects. Do not cut a model that is only a solid thing. hidden true means it is not there until a "show" move.
Build a machine from five to fourteen parts that really touch each other. Check every position: a part of height h standing on another one starts at that one's top. Nothing may float, overlap by accident, or stand in front of the subject.

MOVES. when = a word the narrator says in this shot, at which it starts, or empty for the beginning. seconds = how long it takes.
- show, hide. move: to = the new position. turn: to = degrees to add. spin: to = degrees per second, it keeps going. grow: to = [factor, 0, 0]. circle: runs around the object named in "around", to = [0, degrees, 0]
Something meaningful moves in every shot, and it moves the way it really does.

CAMERA. focus = the ids that must fill the picture, or empty for all of them. The program finds the distance by itself. fill = the share of the picture's width they take, normally 0.55 to 0.75. side = degrees around the subject, 0 is the front, positive is from the right. up = degrees from above: 5 to 20 for objects, 25 to 60 to look onto a system, 89 straight from above. side2, up2, fill2 and focus2 are the end of the shot: change one of them a little for a slow move, for example side -12 to 10, or fill 0.5 to 0.7. focus2 empty keeps the same subject. Never go below 0 degrees. Indoors, stay between -40 and 40 degrees.

WORDS ON THE PICTURE. The spoken words are shown by themselves, so never repeat them. labels: at most two, each names one object in one to three words. title: at most five words, only for a date, a number or a term the viewer must keep, otherwise empty. counter: a number that runs, with {n} where it stands, such as "{n} km per second", otherwise text is empty. note: "Not to scale" and the like wherever sizes or speeds are not true, otherwise empty.
split: shows the same moment from a second side in the other half of the picture. name and name2 say what each half shows, such as "From above" and "From Earth". Use it at most twice in a video. Without it, leave the names empty.

Keep the light and place the same from one shot to the next when the story allows it. Never show something the script does not support. Do not use a real company's name. A reel is upright, a long video is wide.`;

const size = d => (d || []).map(x => +x.toFixed(2)).join(' x ');
const prompt = q => `Topic: ${q.title}

${q.scripts.map(s => `The ${s.format === 'long' ? 'long video, wide' : 'reel, upright'} (format "${s.format}"):\n${s.scenes.map((c, i) => `Scene ${i + 1}, ${c.seconds.toFixed(1)} seconds\nNarrator: ${c.say || '(silent)'}\nPlan: ${c.build || c.show}${c.labels.length ? `\nWished labels: ${c.labels.join(' | ')}` : ''}${c.models.length ? `\nWished models: ${c.models.join(', ')}` : ''}${c.pictures.length ? `\nPictures: ${c.pictures.map(p => `${p.file} (${p.title})`).join(' | ')}` : ''}`).join('\n\n')}`).join('\n\n')}

Ready-made models, with width x depth x height in metres:
${q.library.map(m => `${m.id} ${size(m.dims)}`).join('\n') || 'none'}${styleText(q.style)}${q.rules.length ? `\n\nInstructions from the studio owner:\n${q.rules.map(r => `- ${r.avoid ? 'Avoid: ' : ''}${r.text}`).join('\n')}` : ''}${q.fix ? `\n\nThe stills of your first plan were shown to the studio owner, who wants changes. This is your plan so far:\n${JSON.stringify(q.fix.shots)}\n\nWhat the owner says:\n${q.fix.remarks.map(r => `- ${r.format === 'long' ? 'Long video' : 'Reel'}, shot ${r.shot}: ${r.text}`).join('\n')}\n\nSend back every shot of the scenes these remarks belong to, complete and corrected, and no other scenes.` : ''}`;

// ---------- the plan, made safe ----------
const n = (x, lo, hi, d = 0) => Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d, three = (x, lo, hi) => [0, 1, 2].map(i => n(x?.[i], lo, hi)), hex = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '', rows = (x, k) => (Array.isArray(x) ? x : []).slice(0, k), id = x => clean(x, 40).toLowerCase();
const LEAST = { gear: [.004, .001, 6], chart: [.1, .1, 0], picture: [.1, .1, 0], panel: [.05, .02, 0], brand: [.05, .02, 0], orbit: [.05, .05, 0], dust_stream: [.2, 0, .02], meteors: [1, 10, 0], spring: [.002, .002, 2], flow: [.001, 4, -5] }, FREE_SIZE = new Set(['model', 'flow']);
function shotOf(g, scene, q) { // one shot from the AI, with every value checked
  const objects = [], ids = new Set(), place = PLACES.includes(g.place) ? g.place : 'workshop', time = TIMES.includes(g.time) ? g.time : 'day';
  for (const o of rows(g.objects, 24)) {
    const me = id(o.id); if (!me || ids.has(me) || !KINDS.includes(o.kind)) continue; let model = ''; const least = LEAST[o.kind] || [.001, 0, 0], s = three(o.size, -5, 400).map((x, i) => Math.max(x, o.kind === 'model' ? 0 : least[i]));
    if (o.kind === 'model') { model = q.shelf.get(clean(o.model, 80).toLowerCase()); if (!model) continue; if (s[0] && s[0] < .01) s[0] = 0; }
    if (o.kind === 'picture') { const want = clean(o.model, 200).split('/').pop(), p = scene.pictures.find(p => p.file.split('/').pop() === want) || scene.pictures[0]; if (!p) continue; model = p.file; }
    if (o.kind === 'meteors' && (place === 'space' || time !== 'night')) continue;
    if (!FREE_SIZE.has(o.kind) && ['box', 'cylinder', 'cone', 'pipe', 'spring'].includes(o.kind) && !s[1]) s[1] = s[0]; if (o.kind === 'box' && !s[2]) s[2] = s[0]; if (o.kind === 'gear') s[2] = Math.min(80, Math.round(s[2])); if (o.kind === 'flow') s[1] = Math.min(80, s[1]); if (o.kind === 'waves') s[1] = Math.min(12, s[1]);
    const points = rows(o.points, 24).filter(p => p?.length >= 3).map(p => three(p, -200, 200)).filter((p, i, a) => !i || Math.hypot(...p.map((x, k) => x - a[i - 1][k])) > 1e-4), series = rows(o.series, 2).map(s => ({ name: clean(s.name, 60), color: hex(s.color), points: rows(s.points, 40).filter(p => p?.length >= 2).map(p => [n(p[0], 0, 1), n(p[1], 0, 1)]).sort((a, b) => a[0] - b[0]) })).filter(s => s.points.length > 1);
    if (['tube', 'flow'].includes(o.kind) && points.length < 2 || o.kind === 'chart' && !series.length) continue;
    ids.add(me); objects.push({ id: me, kind: o.kind, model, material: MATERIALS.includes(o.material) ? o.material : '', color: hex(o.color), size: s, at: three(o.at, -200, 200), turn: three(o.turn, -3600, 3600), text: clean(o.text, 120), points, series, cut: o.cut === true, hidden: o.hidden === true });
  }
  if (!objects.length) return null; const word = x => clean(x, 60), c = g.camera || {}, known = x => rows(x, 12).map(id).filter(i => ids.has(i)), sky = objects.some(o => o.kind === 'meteors'), inside = !['garden', 'street', 'field', 'space'].includes(place), side = x => n(x, inside ? -50 : -180, inside ? 50 : 180), up = x => n(x, 0, 89);
  const shown = new Set(rows(g.moves, 40).filter(m => m.do === 'show').map(m => id(m.id))); for (const o of objects) if (o.hidden && !shown.has(o.id)) o.hidden = false; // something that never appears would be missing
  const t = clean(g.counter?.text, 40), split = clean(g.split?.name, 30) && clean(g.split?.name2, 30);
  return { starts: word(g.starts), place, time, surface: place === 'space' ? 'air' : g.surface === 'table' ? 'table' : 'floor', objects,
    moves: rows(g.moves, 40).filter(m => ids.has(id(m.id)) && DO.includes(m.do)).map(m => ({ id: id(m.id), do: m.do, when: word(m.when), for: n(m.seconds, .2, 30, 1), to: three(m.to, -3600, 3600), around: ids.has(id(m.around)) ? id(m.around) : '' })),
    camera: { focus: known(c.focus), focus2: known(c.focus2), side: side(c.side), side2: side(c.side2), up: up(c.up), up2: up(c.up2), fill: n(c.fill, .25, .95, .65) || .65, fill2: n(c.fill2, .25, .95, .65) || .65 },
    labels: rows(g.labels, 2).filter(l => ids.has(id(l.id)) && clean(l.text, 28)).map(l => ({ id: id(l.id), text: clean(l.text, 28), when: word(l.when) })), title: { text: clean(g.title?.text, 40), when: word(g.title?.when) }, counter: t.includes('{n}') ? { text: t, from: n(g.counter.from, -1e12, 1e12), to: n(g.counter.to, -1e12, 1e12), when: word(g.counter.when), for: n(g.counter.seconds, .4, 20, 2) } : null, note: clean(g.note, 60),
    split: split && !sky ? { name: clean(g.split.name, 30), name2: split, side: side(g.split.side), up: up(g.split.up), fill: n(g.split.fill, .25, .95, .65) || .65 } : null };
}
function read(json, q) { // the shots of every scene, by format. Throws if too much is missing to make a video
  const got = JSON.parse(json).shots, all = []; q.shelf = new Map(q.library.map(m => [m.id.toLowerCase(), m.id]));
  for (const s of q.scripts) { let missing = 0, asked = 0;
    s.scenes.forEach((c, i) => { const mine = got.filter(g => g.format === s.format && g.scene === i + 1); if (q.fix && !mine.length) return; asked++; const shots = mine.slice(0, 3).map(g => shotOf(g, c, q)).filter(Boolean); if (!shots.length) { missing++; if (!q.fix) all.push({ format: s.format, scene: i + 1, shots: [] }); return; } shots[0].starts = ''; all.push({ format: s.format, scene: i + 1, shots }); });
    if (!q.fix && missing > asked / 5) throw new Error(`${missing} of ${asked} scenes have no usable shot`); }
  return all;
}
export const EDIT = { who: 'Editor', in: 'the editor', name: 'shots', system: SYSTEM, schema: SCHEMA, prompt, read, searches: 0, max: 100000, shorter: 'Trying again usually works.', check: 'Check your instructions for the editor.', none: 'The editor came back without a plan. Try again.' };

// ---------- from the plan to a film ----------
const plain = w => String(w).toLowerCase().replace(/[^a-z0-9']/g, ''), CUT = 2.6, LEAST_CUT = 1;
export function film(format, plan, words, spoken, scripts) { // exact times for everything, taken from the recorded voice
  const tall = format === 'reel', shots = [], end = spoken.at(-1).e + 1.3, at = (i, w) => { const p = plain(clean(w, 60).split(' ')[0]); return p && words[i]?.find(x => plain(x[0]) === p)?.[1]; };
  const from = i => i ? Math.max(0, spoken[i].s - .12) : 0;
  spoken.forEach((c, i) => {
    const mine = (plan.find(p => p.format === format && p.scene === i + 1)?.shots || []).map((s, k) => ({ ...s, u: s.u || `${i + 1}.${k + 1}` })).filter(s => !s.gone), a = from(i), b = i + 1 < spoken.length ? from(i + 1) : end; let t = a, put = 0;
    if (!mine.length) { if (shots.length) shots.at(-1).t1 = b; return; } // no picture of its own: the last one stays
    const starts = [a]; for (const s of mine.slice(1)) { const x = at(i, s.starts); starts.push(s.from ?? (x === undefined ? null : x - .08)); } const own = mine.filter((s, k) => { const x = k ? starts[k] : a; if (x === null || k && s.from === undefined && (x - t < CUT || b - x < CUT)) return false; t = x; s.t0 = x; put++; return true; });
    own.forEach((s, k) => shots.push({ ...s, scene: i + 1, t1: k + 1 < own.length ? own[k + 1].t0 : b }));
  });
  if (!shots.length) throw new Error('no shots'); shots[0].t0 = 0; const hand = s => s?.from !== undefined || !!s?.since;
  if (shots.some(hand) || plan.some(p => p.format === format && p.shots.some(s => s.gone))) { // cuts you moved yourself. No shot gets shorter than a second
    shots.forEach((s, i) => { if (i && s.from !== undefined) { const nx = shots[i + 1]; s.t0 = Math.max(shots[i - 1].t0 + LEAST_CUT, Math.min(s.from, (nx ? nx.from ?? nx.t0 : end) - LEAST_CUT)); } }); for (let i = 1; i < shots.length; i++) shots[i].t0 = Math.max(shots[i].t0, shots[i - 1].t0 + LEAST_CUT); for (let i = shots.length - 1; i > 0; i--) shots[i].t0 = Math.min(shots[i].t0, (shots[i + 1]?.t0 ?? end) - LEAST_CUT); shots[0].t0 = 0; shots.forEach((s, i) => { s.t1 = shots[i + 1]?.t0 ?? end; }); }
  for (let i = shots.length - 1; i > 0; i--) if (shots[i].t1 - shots[i].t0 < CUT && shots.length > 1 && !hand(shots[i]) && !hand(shots[i + 1])) { shots[i - 1].t1 = shots[i].t1; shots.splice(i, 1); } // a very short line shares the picture before it
  if (shots.length > 1 && shots[0].t1 - shots[0].t0 < CUT && !hand(shots[1])) { shots[1].t0 = 0; shots.shift(); }
  const captions = [], most = tall ? 2 : 4, room = tall ? 17 : 34; words.forEach((w, i) => { let c = [], k0 = 0; const mine = plan.find(p => p.format === format && p.scene === i + 1)?.words || {}; const flush = next => { if (c.length) { const w = c.map((x, j) => [mine[k0 + j] ?? x[0].replace(/[.,;:](?!\d)/g, ''), x[1]]).filter(x => x[0]); captions.push({ s: Math.max(0, c[0][1] - .05), e: next, w, scene: i + 1, i: k0, n: c.length }); } k0 += c.length; c = []; }; w.forEach((x, k) => { if (c.length && (c.length >= most || [...c, x].map(y => y[0]).join(' ').length > room || /[.,;:?!]$/.test(c.at(-1)[0]))) flush(x[1] - .05); c.push(x); if (k === w.length - 1) flush(spoken[i].e + .15); }); });
  const bells = [], out = shots.map(s => { const chain = shots.filter(x => x === s || x.since && x.since === (s.since || s.u) || x.u === s.since), t00 = Math.min(...chain.map(x => x.t0)), whole = Math.max(...chain.map(x => x.t1)) - t00, split = chain.length > 1; // a shot that was split goes on where its first half stopped
    const when = w => { const i = s.scene - 1, t = w && at(i, w); if (split) return t === undefined || t === '' || t < t00 || t > t00 + whole - .3 ? t00 - s.t0 : t - s.t0; return t === undefined || t === '' || t < s.t0 ? 0 : t > s.t1 - .3 ? hand(s) || hand(shots[shots.indexOf(s) + 1]) ? Math.max(0, s.t1 - s.t0 - 1) : 0 : t - s.t0; }; const c = { u: s.u, titleWhen: s.title.when, quiet: !!s.quiet, ...(split ? { before: +(s.t0 - t00).toFixed(3), whole: +whole.toFixed(3) } : {}), place: s.place, time: s.time, surface: s.surface, scene: s.scene, say: scripts.scenes[s.scene - 1]?.say || '', t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), objects: s.objects, moves: s.moves.map(m => ({ ...m, at: when(m.when) })), camera: split && s.path || s.camera, ...(split && s.path ? { path: true, view: s.camera } : {}), labels: s.labels.map(l => ({ ...l, at: Math.max(0, when(l.when)) + .15 })), title: s.title.text, titleAt: Math.max(0, when(s.title.when)) + .1, note: s.note, counter: s.counter && { ...s.counter, at: Math.max(0, when(s.counter.when)) + .3 }, name: s.split?.name || '', second: s.split && { name: s.split.name2, side: s.split.side, side2: s.split.side, up: s.split.up, up2: s.split.up, fill: s.split.fill, fill2: s.split.fill } }; if (s.quiet) return c; if (c.title) bells.push(+(c.t0 + c.titleAt).toFixed(2)); else if (c.counter) bells.push(+(c.t0 + c.counter.at).toFixed(2)); return c; });
  return { format, width: tall ? 1080 : 1920, height: tall ? 1920 : 1080, fps: 30, duration: +end.toFixed(3), shots: out, captions, bells };
}

// ---------- your own changes on the timeline ----------
// ops: what you did, in order. They are applied to a copy of the plan, so the page can undo them. No AI is involved.
export function change(plan, ops) {
  const P = structuredClone(plan), word = x => clean(x, 60); for (const p of P) p.shots.forEach((s, k) => { s.u ||= `${p.scene}.${k + 1}`; });
  for (const o of rows(ops, 400)) {
    if (!o || !FORMATS.includes(o.f)) continue; if (o.op === 'words') { let p = P.find(p => p.format === o.f && p.scene === o.scene); if (!Number.isInteger(o.scene) || o.scene < 1 || o.scene > 60 || !Number.isInteger(o.i) || o.i < 0 || o.i > 400 || !Number.isInteger(o.n) || o.n < 1 || o.n > 8) continue; if (!p) P.push(p = { format: o.f, scene: o.scene, shots: [] }); const w = clean(o.text, 120).split(' '), put = p.words = { ...p.words }; for (let k = 0; k < o.n; k++) put[o.i + k] = k === o.n - 1 ? w.slice(k).join(' ') : w[k] || ''; continue; }
    const p = P.find(p => p.format === o.f && p.shots.some(s => s.u === o.u)), k = p?.shots.findIndex(s => s.u === o.u), s = p?.shots[k]; if (!s) continue;
    if (o.op === 'cut' && Number.isFinite(o.at)) s.from = +n(o.at, 0, 7200).toFixed(3);
    else if (o.op === 'gone') { if (P.some(q => q.format === o.f && q.shots.some(x => x !== s && !x.gone))) s.gone = true; } // the shot before it stays longer. One always remains
    else if (o.op === 'split' && Number.isFinite(o.at) && o.share > 0 && o.share < 1) { const b = structuredClone(s), c = s.camera, m = x => +(c[x] + (c[x + '2'] - c[x]) * o.share).toFixed(3); if (!s.path && !s.since && !p.shots.some(x => x.since === s.u)) s.path = b.path = structuredClone(c); let u = s.u + 'b'; while (P.some(q => q.format === o.f && q.shots.some(x => x.u === u))) u += 'b'; Object.assign(b, { u, from: +n(o.at, 0, 7200).toFixed(3), since: s.since || s.u, title: { text: '', when: '' }, counter: null }); for (const x of ['side', 'up', 'fill']) b.camera[x] = c[x + '2'] = m(x); if (c.focus2.length) { b.camera.focus = [...c.focus2]; c.focus2 = []; } p.shots.splice(k + 1, 0, b); }
    else if (o.op === 'set' && o.set && typeof o.set === 'object') { const e = o.set, inside = !['garden', 'street', 'field', 'space'].includes(s.place), has = x => Object.hasOwn(e, x);
      if (has('title')) s.title.text = clean(e.title, 40); if (has('titleWhen')) s.title.when = word(e.titleWhen); if (has('note')) s.note = clean(e.note, 60); if (has('quiet')) s.quiet = e.quiet === true;
      if (has('labels')) s.labels = rows(e.labels, 2).filter(l => s.objects.some(x => x.id === l?.id) && clean(l.text, 28)).map(l => ({ id: l.id, text: clean(l.text, 28), when: word(l.when) }));
      if (has('counter')) { const c = e.counter, t = clean(c?.text, 40); s.counter = t.includes('{n}') ? { text: t, from: n(c.from, -1e12, 1e12), to: n(c.to, -1e12, 1e12), when: word(c.when), for: n(c.for, .4, 20, 2) } : null; }
      if (has('time') && TIMES.includes(e.time) && s.place !== 'space' && !s.objects.some(x => x.kind === 'meteors')) s.time = e.time;
      if (e.camera && typeof e.camera === 'object') delete s.path; if (e.camera && typeof e.camera === 'object') for (const [x, lo, hi] of [['side', inside ? -50 : -180, inside ? 50 : 180], ['up', 0, 89], ['fill', .25, .95]]) for (const y of [x, x + '2']) if (Number.isFinite(e.camera[y])) s.camera[y] = n(e.camera[y], lo, hi); }
  }
  return P;
}
const scenesOf = async (dir, f) => JSON.parse(await readFile(join(VIDEOS, dir, f, 'words.json'), 'utf8')), byFormat = scripts => [...scripts].sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format));
export async function timeline({ dir, plan, scripts, voice }, ops) { // everything the page needs to draw the timeline with your changes
  const next = change(plan, ops), out = [];
  for (const s of byFormat(scripts)) { const words = await scenesOf(dir, s.format), sp = voice.scripts.find(x => x.format === s.format).scenes, was = film(s.format, plan, words, sp, s), f = film(s.format, next, words, sp, s);
    out.push({ format: s.format, duration: f.duration, width: f.width, height: f.height, was: was.shots.map(x => x.u), bells: f.bells, words, captions: f.captions, scenes: s.scenes.map((c, i) => ({ say: c.say, s: sp[i].s, e: sp[i].e })), shots: f.shots.map(x => ({ u: x.u, scene: x.scene, t0: x.t0, t1: x.t1, say: x.say, place: x.place, time: x.time, sky: x.objects.some(o => o.kind === 'meteors'), objects: x.objects.map(o => o.id), title: x.title, titleWhen: x.titleWhen, titleAt: x.titleAt, note: x.note, labels: x.labels, counter: x.counter, camera: x.view || x.camera, split: !!x.second, quiet: x.quiet })) }); }
  return out;
}
export async function peek({ dir, plan, scripts, voice }, ops, format, u, signal) { // the start, the middle and the end of one shot, with your changes
  const s = scripts.find(x => x.format === format); if (!s) throw new Error('shot'); const f = film(format, change(plan, ops), await scenesOf(dir, format), voice.scripts.find(x => x.format === format).scenes, s), i = f.shots.findIndex(x => x.u === u); if (i < 0) throw new Error('shot');
  const take = join(VIDEOS, dir), out = `${format}/peek`, got = []; await writeFile(join(take, format, 'peek.json'), JSON.stringify(f));
  await program(process.execPath, [RENDER], { take, film: `${format}/peek.json`, mode: 'stills', scale: .4, only: [i], ats: [.02, .5, .98], out }, signal, m => { if (m.type === 'still' && !m.error) got.push(`/videos/${dir}/${m.file}?t=${Date.now()}`); }); if (!got.length) throw new Error('film'); return got;
}

// ---------- the free work on this PC ----------
function program(cmd, args, input, signal, onLine) { // runs beside everything else at a low priority. Stops when you press Stop
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); let err = '', last = null; const kill = () => { if (process.platform === 'win32') execFile('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }, () => {}); else p.kill(); }; // with everything it started itself
    if (signal.aborted) kill(); signal.addEventListener('abort', kill, { once: true }); try { setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
    p.stdin.on('error', () => {}); p.stdin.end(JSON.stringify(input)); p.stderr.on('data', d => { err = (err + d).slice(-4000); }); createInterface({ input: p.stdout }).on('line', l => { try { last = JSON.parse(l); } catch { return; } onLine(last); });
    p.on('error', no); p.on('close', code => { signal.removeEventListener('abort', kill); if (signal.aborted) no(signal.reason); else if (code === 0 && last?.type === 'done') ok(last); else { console.error('Editor:', code, err); no(new Error(last?.error === 'nobrowser' ? 'nobrowser' : 'film')); } });
  });
}
const running = () => new Promise(ok => process.platform === 'win32' ? execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 4e6 }, (e, out) => ok(e ? '' : out)) : ok(''));
export async function heavy() { // another render on this PC? The editor waits for it, because two at once slow both down
  if (process.env.ES_FREE) return ''; const list = await running(); if (/"blender\.exe"/i.test(list)) return 'Blender'; if (/"chrome-headless-shell\.exe"|"ffmpeg\.exe"/i.test(list)) return 'another video render'; return '';
}
const wait = (ms, signal) => new Promise((ok, no) => { if (signal.aborted) return no(signal.reason); const stop = () => { clearTimeout(t); no(signal.reason); }, t = setTimeout(() => { signal.removeEventListener('abort', stop); ok(); }, ms); signal.addEventListener('abort', stop, { once: true }); });
async function quiet(send, signal) { for (let who; who = await heavy();) { send({ type: 'waiting', who }); await wait(15000, signal); } }

export async function measured() { try { return JSON.parse(await readFile(join(LIBRARY, 'catalog.json'), 'utf8')).assets.filter(a => a.glb && !['rooms', 'sets', 'buildings', 'building-parts'].includes(a.category)).map(a => ({ id: a.id, dims: a.dims_m })); } catch (e) { console.error('3D library:', e.message); return []; } }
export const scenesFor = v => v.research.scripts.map(s => { const sp = v.assets.voice.scripts.find(x => x.format === s.format); return { format: s.format, title: s.title, scenes: s.scenes.map((c, i) => { const a = v.assets.scenes.find(x => x.format === s.format && x.scene === i + 1) || {}, me = sp?.scenes[i]; return { say: c.say, show: c.show, build: a.build || '', labels: a.labels || [], models: (a.models || []).map(m => m.id), pictures: (a.found || []).map(p => ({ file: p.file, title: p.title })), seconds: me ? me.e - me.s + .35 : 4 }; }) }; });

async function credit(take, films) { // the models the editor really used can differ from the collected ones, so their credits are added to the same file
  const shots = films.flatMap(f => f.shots), used = new Set(shots.flatMap(s => s.objects.filter(o => o.kind === 'model').map(o => o.model))), kinds = new Set(shots.flatMap(s => s.objects.map(o => o.kind))); if (shots.some(s => s.place === 'street')) used.add('set_street');
  const lines = [...new Set((await library()).filter(m => m.must && used.has(m.id)).map(m => m.credit || `${m.id}, ${m.licence}`)), ...(kinds.has('earth') || kinds.has('moon') ? ['Maps of the Earth and the Moon: NASA'] : [])], file = join(take, 'CREDITS.txt'), mark = '\n\nIn the 3D scenes of the video:';
  const base = (await readFile(file, 'utf8').catch(() => '')).split(mark)[0]; await writeFile(file, base + (lines.length ? mark + '\n' + lines.join('\n') : ''));
}
export async function stills({ dir, plan, scripts, voice, cut, only }, send, signal) { // writes the film files and a still of every shot
  const take = join(VIDEOS, dir), out = [], formats = [...scripts].sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format)), films = [];
  for (const s of formats) { const words = JSON.parse(await readFile(join(take, s.format, 'words.json'), 'utf8')), f = film(s.format, plan, words, voice.scripts.find(x => x.format === s.format).scenes, s); await writeFile(join(take, s.format, `film-${cut}.json`), JSON.stringify(f)); films.push(f); }
  await quiet(send, signal); const total = films.reduce((n, f) => n + f.shots.length, 0); send({ type: 'stills', n: 0, of: total }); let k = 0;
  for (const f of films) { await program(process.execPath, [RENDER], { take, film: `${f.format}/film-${cut}.json`, mode: 'stills', scale: .5, out: `${f.format}/stills-${cut}` }, signal, m => { if (m.type !== 'still') return; const s = f.shots[m.shot]; out.push({ format: f.format, shot: m.shot + 1, scene: s.scene, at: s.t0, src: m.error ? '' : `/videos/${dir}/${m.file}`, seconds: +(s.t1 - s.t0).toFixed(1), say: s.say, light: m.light }); send({ type: 'stills', n: ++k, of: total, last: out.at(-1) }); }); }
  if (out.filter(s => s.src).length < out.length * .8) throw new Error('film'); await credit(take, films);
  return { stills: out, cut, seconds: Object.fromEntries(films.map(f => [f.format, Math.round(f.duration)])), models: [...new Set(films.flatMap(f => f.shots.flatMap(s => s.objects.filter(o => o.kind === 'model').map(o => o.model))))], places: [...new Set(films.flatMap(f => f.shots.map(s => s.place)))] };
}
export async function render({ dir, formats, cut, draft }, send, signal) { // the sound, then every frame. A draft is half as large and about four times as fast
  const take = join(VIDEOS, dir), done = {}; await quiet(send, signal);
  for (const f of [...formats].sort((a, b) => FORMATS.indexOf(a) - FORMATS.indexOf(b))) {
    const d = JSON.parse(await readFile(join(take, f, `film-${cut}.json`), 'utf8')); send({ type: 'sound', format: f }); await rm(join(take, f, 'now.jpg'), { force: true }); await program(PYTHON, ['-X', 'utf8', fileURLToPath(new URL('./sound.py', import.meta.url))], { voice: join(take, f, 'voice.wav'), out: join(take, f, 'sound.wav'), seconds: d.duration, bells: d.bells }, signal, () => {});
    const name = draft ? `${f}/draft-${cut}.mp4` : `${f}/video-${cut}.mp4`, r = await program(process.execPath, [RENDER], { take, film: `${f}/film-${cut}.json`, mode: 'video', scale: draft ? .5 : 1, out: name, sound: `${f}/sound.wav` }, signal, m => { if (m.type === 'frame') send({ type: 'frame', format: f, n: m.n, of: m.of, ms: m.ms, shot: m.shot + 1, shots: d.shots.length, look: `/videos/${dir}/${f}/now.jpg` }); });
    done[f] = { src: `/videos/${dir}/${name}`, seconds: Math.round(d.duration), took: r.seconds };
  }
  return done;
}
