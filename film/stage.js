// Draws a film: one plan (film.json) in, one exact picture for every frame out. Nothing here depends on the clock, so a frame always looks the same.
import * as THREE from 'three';
import { makePost } from './post.js';
import { V3, D2R, clamp01, lerp, sstep, easeIO, build, place, initLibrary, PLACES } from './kit.js';
import { loadAsset } from '/library/lib/assetlib.js';

const Q = new URLSearchParams(location.search), F = await (await fetch('/take/' + Q.get('film'))).json(), CFG = { width: F.width, height: F.height, fps: F.fps }, TALL = F.height > F.width, SCALE = parseFloat(Q.get('scale') || '1');
const out = document.getElementById('out'), g = out.getContext('2d'), glc = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(1); renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.localClippingEnabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, F.width / F.height, .01, 260), post = makePost(renderer, scene, camera, CFG), P = post.P;
post.setSize(SCALE); const [W, H] = post.size(); out.width = W; out.height = H; const S = W / F.width; // everything drawn on top is laid out for the full size
for (const w of [500, 600, 700, 800]) { const f = new FontFace('Montserrat', `url(/font/montserrat-latin-${w}-normal.woff2)`, { weight: String(w) }); try { document.fonts.add(await f.load()); } catch {} }
const image = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }), LOGO = await image('/maps/mark.png'), BRAND = await fetch('/maps/brand.json').then(r => r.json()).then(d => String(d.name || ''), () => '');
await initLibrary('/library/');

// ---------- one shot at a time ----------
let now = null, busy = false; THREE.DefaultLoadingManager.onStart = () => { busy = true; }; THREE.DefaultLoadingManager.onLoad = () => { busy = false; };
const settle = async () => { for (let i = 0; i < 600; i++) { if (!busy) { await new Promise(r => setTimeout(r, 30)); if (!busy) return; } await new Promise(r => setTimeout(r, 50)); } }; // every texture must be there before the first picture
const places = new Map(), corner = new THREE.Vector3(), STILL = Q.has('still');
async function getPlace(name, time) { const k = name + '/' + time; if (!places.has(k)) places.set(k, await place(name, time, renderer, scene)); return places.get(k); }
async function load(i) {
  if (now?.i === i) return; if (now) { scene.remove(now.place.group, now.root); } const shot = F.shots[i], pl = await getPlace(shot.place, shot.time), root = new THREE.Group(), made = new Map(); scene.add(pl.group, root);
  scene.environment = pl.env; scene.background = pl.back || null; scene.backgroundBlurriness = pl.backBlur || 0; scene.backgroundIntensity = pl.backK || 1; scene.environmentIntensity = pl.envK;
  root.position.copy(pl.spot); let top = 0; const T = shot.surface === 'table' && !pl.space ? PLACES[shot.place].table || 'WoodenTable_01' : '';
  if (T) { const t = await loadAsset(T), b = new THREE.Box3().setFromObject(t); t.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); root.add(t); top = b.max.y - b.min.y; }
  const world = new THREE.Group(); world.position.y = top; root.add(world);
  for (const o of shot.objects) { const m = await build(o, { still: STILL, logo: LOGO, name: BRAND }); m.userData.o = o; if (!pl.space) m.traverse(x => { if (x.isMesh && x.material.isMeshStandardMaterial) { x.material.envMap = pl.env; x.material.envMapIntensity = Math.max(pl.envK, shot.time === 'night' ? .4 : .85); } }); world.add(m); made.set(o.id, m); }
  now = { i, shot, place: pl, root, world, made, len: shot.t1 - shot.t0, labels: null, exposure: 1 };
  light(); pose(own(0)); now.a = frame(shot.camera, 0); pose(own(1)); now.b = frame(shot.camera, 1); if (shot.second) { pose(own(0)); now.a2 = frame({ ...shot.camera, ...shot.second }, 0); pose(own(1)); now.b2 = frame({ ...shot.camera, ...shot.second }, 1); }
  clear(top, T); place2d(); await settle(); await measure();
}

// Furniture that stands where the plan puts its own things, or between the camera and the subject, is taken away for this shot.
const FIXED = /^(wall|floor|ceiling|skirt|band|cframe|cpanel|cgrid|door|window|outside|rug|sky)/;
function clear(top, table) {
  const pl = now.place; let R = pl.room; while (R && R.children.length === 1) R = R.children[0]; const things = (R ? R.children.filter(c => !FIXED.test(c.name)) : pl.group.children.filter(c => c.name && !FIXED.test(c.name) && !c.isLight)), own = new THREE.Box3(); if (table) own.setFromObject(now.root); for (const u of [0, 1]) { pose(u); for (const m of now.made.values()) if (!m.userData.sky) own.union(m.userData.bounds.clone().applyMatrix4(m.matrixWorld)); } if (!own.isEmpty()) own.expandByScalar(.04);
  const ray = new THREE.Ray(), hit = V3(), views = [now.a, now.b, now.a2, now.b2].filter(Boolean); for (const c of things) { c.visible = true; const b = c.userData.box ??= new THREE.Box3().setFromObject(c); if (b.isEmpty()) continue; let off = !own.isEmpty() && own.intersectsBox(b); const near = b.clone().expandByScalar(.12); for (const v of views) { if (off) break; if (near.containsPoint(v.p)) off = true; for (let i = 0; i < 27 && !off; i++) { const s = own.isEmpty() ? V3() : own.getSize(V3()).multiplyScalar(.5), o = V3((i % 3 - 1) * s.x, ((i / 3 | 0) % 3 - 1) * s.y, ((i / 9 | 0) - 1) * s.z).add(v.l), d = o.distanceTo(v.p); ray.origin.copy(v.p); ray.direction.copy(o).sub(v.p).normalize(); if (ray.intersectBox(near, hit) && hit.distanceTo(v.p) < d * .97) off = true; } } c.visible = !off; }
}

// A shot that was split keeps the camera path of the whole. own: from the whole to this half. along: back again
const own = u => now.shot.path ? (u * now.shot.whole - now.shot.before) / now.len : u, along = u => now.shot.path ? (u * now.len + now.shot.before) / now.shot.whole : u;

// ---------- where everything is at one moment ----------
const base = o => ({ p: [...o.at], r: [...o.turn], k: 1, a: o.hidden ? 0 : 1 });
function pose(u) {
  const t = u * now.len, { shot, made } = now;
  for (const [id, m] of made) {
    const o = m.userData.o, s = base(o); let ring = null;
    for (const v of shot.moves) if (v.id === id) { const k = easeIO((t - v.at) / Math.max(.2, v.for)); if (v.do === 'show') s.a = Math.max(o.hidden ? 0 : s.a, k); else if (v.do === 'hide') s.a *= 1 - k; else if (v.do === 'move') s.p = s.p.map((x, i) => lerp(x, v.to[i], k)); else if (v.do === 'turn') s.r = s.r.map((x, i) => x + v.to[i] * k); else if (v.do === 'spin') s.r = s.r.map((x, i) => x + v.to[i] * Math.max(0, t - v.at)); else if (v.do === 'grow') s.k *= lerp(1, Math.max(.01, v.to[0]), k); else if (v.do === 'circle') ring = (ring || 0) + v.to[1] * D2R * k + 0; }
    if (ring !== null) { const v = shot.moves.find(v => v.id === id && v.do === 'circle'), [x, y, z] = s.p, c = made.get(v.around)?.userData.o.at || [0, 0, 0], a = Math.atan2(z - c[2], x - c[0]) - ring, R = Math.hypot(x - c[0], z - c[2]); s.p = [c[0] + Math.cos(a) * R, y, c[2] + Math.sin(a) * R]; }
    m.position.set(...s.p); m.rotation.set(...s.r.map(d => d * D2R)); m.visible = s.a > .004; m.scale.setScalar(Math.max(.0001, s.k * (s.a < 1 ? .001 + .999 * s.a : 1))); m.userData.shown = s.a; const more = shot.before || 0; m.userData.tick?.(t + more, shot.whole ? (t + more) / shot.whole : u);
  }
  scene.updateMatrixWorld(true); for (const m of made.values()) if (m.userData.cut) m.userData.cut.set(V3(0, 0, -1), 0).applyMatrix4(m.matrixWorld);
}
function boxOf(ids) { // the world box of the named objects at full size, or of everything that is not the sky
  const b = new THREE.Box3(), all = [...now.made.values()], pick = ids.map(i => now.made.get(i)).filter(Boolean), use = (pick.length ? pick : all).filter(m => !m.userData.sky); for (const m of use) { const k = m.scale.x; m.scale.setScalar(1); m.updateMatrixWorld(true); b.union(m.userData.bounds.clone().applyMatrix4(m.matrixWorld)); m.scale.setScalar(k); m.updateMatrixWorld(true); }
  if (b.isEmpty()) b.set(V3(-.3, 0, -.3), V3(.3, .6, .3)).translate(now.root.position); return b;
}

// ---------- the camera ----------
const FOV = TALL ? 40 : 30, LIFT = TALL ? .055 : .03; // LIFT: the subject sits a little above the middle, clear of the captions
function frame(c, end) { // finds the distance at which the whole subject fills the wanted share of the picture
  const ids = end && c.focus2.length ? c.focus2 : c.focus, side = (end ? c.side2 : c.side) * D2R, up = (end ? c.up2 : c.up) * D2R, fill = end ? c.fill2 : c.fill, sky = !ids.some(i => now.made.has(i) && !now.made.get(i).userData.sky) && [...now.made.values()].some(m => m.userData.sky);
  if (sky) { const o = now.root.position; return { p: V3(o.x + 1.5, 1.5, o.z + 6), l: V3(o.x + Math.sin(side) * -30, 1.5 + Math.tan(Math.max(4, Math.abs(end ? c.up2 : c.up)) * D2R) * 30, o.z - 24), f: TALL ? 58 : 44, near: .1 }; }
  const b = boxOf(ids), mid = b.getCenter(V3()), size = b.getSize(V3()), r = Math.max(size.length() / 2, .002), dir = V3(Math.sin(side) * Math.cos(up), Math.sin(up), Math.cos(side) * Math.cos(up)); let f = FOV;
  const fit = (d, fov) => { camera.up.set(0, 1, 0); if (Math.abs(up) > 1.5) camera.up.set(-Math.sin(side), 0, -Math.cos(side)); camera.position.copy(mid).addScaledVector(dir, d); camera.lookAt(mid); camera.updateMatrixWorld(true); const ty = Math.tan(fov * D2R / 2), tx = ty * F.width / F.height; let w = 0, h = 0; for (let i = 0; i < 8; i++) { corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(camera.matrixWorldInverse); const z = Math.max(1e-5, -corner.z); w = Math.max(w, Math.abs(corner.x) / z / tx); h = Math.max(h, Math.abs(corner.y) / z / ty); if (corner.z > -1e-4) return 99; } return Math.max(w / fill, h / (TALL ? .56 : .66)); };
  let lo = r * .2, hi = r * 60; for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); fit(m, f) > 1 ? lo = m : hi = m; } let d = hi;
  if (now.place.bounds) { const B = now.place.bounds; for (let k = 0; k < 60; k++) { corner.copy(mid).addScaledVector(dir, d); if (corner.x > B.min.x + .2 && corner.x < B.max.x - .2 && corner.z > B.min.z + .2 && corner.z < B.max.z - .2 && corner.y < B.max.y - .15) break; d *= .96; } while (f < 68 && fit(d, f) > 1) f += 2; } // inside a room the camera cannot go through a wall
  const p = mid.clone().addScaledVector(dir, d); if (!now.place.space && p.y < .12) p.y = .12; return { p, l: mid, f, near: Math.max(.004, Math.min(.2, d * .04)), d };
}
function aim(A, B, u, fast) { const e = u * .4 + easeIO(u) * .6, pa = A.p.clone().sub(A.l), pb = B.p.clone().sub(B.l), la = pa.length(), lb = pb.length(), l = A.l.clone().lerp(B.l, e), turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(pa.clone().normalize(), pb.clone().normalize()), e), v = pa.normalize().applyQuaternion(turn).multiplyScalar(la * (lb / la) ** e); // turns round the subject instead of cutting through it
  camera.position.copy(l).add(v); camera.up.set(0, 1, 0); if (Math.abs(v.y) / v.length() > .996) camera.up.set(0, 0, -1); camera.lookAt(l); camera.fov = lerp(A.f, B.f, e); camera.near = Math.min(A.near, B.near); camera.far = now.place.bounds ? 60 : 900; camera.aspect = F.width / F.height; camera.setViewOffset(W, H, 0, fast ? 0 : H * LIFT, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); P.focus = v.length(); }

// ---------- light ----------
const POINT = new THREE.PointLight(0xfff4e2, 0, 0, 0), SPACE = new THREE.DirectionalLight(0xfffaf0, 0), HERO = new THREE.SpotLight(0xfff3e2, 0, 0, .5, .9, 2); HERO.castShadow = true; HERO.shadow.mapSize.set(2048, 2048); HERO.shadow.bias = -.0004; scene.add(POINT, SPACE, SPACE.target, HERO, HERO.target);
function light() {
  const { shot, place: pl } = now; POINT.intensity = SPACE.intensity = HERO.intensity = 0; P.ao = pl.space ? 0 : .8; P.aoR = .12; P.k = 0;
  if (pl.space) { const sun = [...now.made.values()].find(m => m.userData.sun); if (sun) { POINT.position.fromArray(sun.userData.o.at); POINT.intensity = 4.4; } else { SPACE.position.set(Math.sin((shot.camera.side - 48) * D2R) * 30, 13, Math.cos((shot.camera.side - 48) * D2R) * 30); SPACE.intensity = 3.9; } }
  else if (pl.key) { const b = boxOf([]), c = b.getCenter(V3()), r = Math.min(pl.indoor ? 2.6 : 16, Math.max(.45, b.getSize(V3()).length() * 1.1)), k = pl.key, d = k.userData.d ??= k.position.clone().normalize(); k.target.position.copy(c); k.position.copy(c).addScaledVector(d, pl.indoor ? 6 : 34); Object.assign(k.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: .2, far: pl.indoor ? 14 : 80 }); k.shadow.normalBias = r * .0022; k.shadow.camera.updateProjectionMatrix(); P.aoR = Math.min(.3, r * .08); if (r < 1.6) P.k = 5.5 * S;
    if (now.a && !now.sky) { const v = now.a.p.clone().sub(now.a.l), D = Math.min(2.2, Math.max(.9, r * 2.4)), a = Math.atan2(v.x, v.z) - .75; HERO.position.set(c.x + Math.sin(a) * D * .75, c.y + D * .75, c.z + Math.cos(a) * D * .75); HERO.target.position.copy(c); HERO.angle = Math.min(pl.indoor ? .75 : 1.1, Math.atan(r * (pl.indoor ? 1.5 : 3.4) / D)); HERO.penumbra = pl.indoor ? .9 : 1; HERO.intensity = (pl.indoor ? shot.time === 'night' ? 5 : 11 : shot.time === 'night' ? 4 : 0) * D * D; HERO.shadow.normalBias = r * .003; HERO.shadow.camera.near = .1; } }
  for (const m of now.made.values()) if (m.userData.air) { const u = m.userData.air.material.uniforms.uS.value; m.updateMatrixWorld(true); if (POINT.intensity) u.copy(POINT.position).sub(m.getWorldPosition(V3())).normalize(); else u.copy(SPACE.position).normalize(); }
}
const probe = Object.assign(document.createElement('canvas'), { width: 48, height: 48 }), pg = probe.getContext('2d', { willReadFrequently: true });
function mean() { pg.drawImage(glc, 0, 0, 48, 48); const d = pg.getImageData(0, 0, 48, 48).data; let n = 0; let all = 0; for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const i = (y * 48 + x) * 4, w = Math.abs(x - 24) < 14 && Math.abs(y - 21) < 11 ? 3 : 1; n += w * (d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722); all += w; } return n / all; } // the middle of the picture counts three times
async function measure() { // one exposure for the whole shot, aimed at your usual brightness, so nothing flickers
  const night = now.shot.time === 'night', aimAt = now.place.space ? 44 : night ? 52 : 88; pose(own(.55)); light(); aim(now.a, now.b, .55); for (let i = 0; i < 4; i++) { P.exposure = now.exposure; draw3d(); const m = mean(); if (Math.abs(m - aimAt) < 3) break; now.exposure = Math.max(.16, Math.min(now.place.space ? 2.1 : 2.6, now.exposure * (aimAt / Math.max(4, m)) ** 1.1)); }
}
function draw3d() { const sky = now.place.group.getObjectByName('sky'); if (sky) sky.position.copy(camera.position); for (const m of now.made.values()) if (m.userData.sky) m.position.copy(camera.position); for (const m of [...now.made.values(), now.place.group]) m.traverse(o => { if (o.isPoints) o.material.uniforms.uH.value = H; }); post.renderFrame(); }

// ---------- words on the picture ----------
const FONT = 'Montserrat, "Segoe UI", sans-serif', K = TALL ? 1 : .86, font = (size, w = 700) => { g.font = `${w} ${size * S}px ${FONT}`; }, SAFE = TALL ? { x: 44, top: 150, low: 1490 } : { x: 60, top: 56, low: 900 };
const wide = (t, size) => { font(size); return g.measureText(t).width / S + 44; };
function chip(t, x, y, size, a = 1, col = '#fff') { if (a <= 0) return; font(size); const w = wide(t, size), h = size * 1.66; g.globalAlpha = a; g.fillStyle = 'rgba(12,18,30,.86)'; g.beginPath(); g.roundRect(x * S, y * S, w * S, h * S, 14 * S); g.fill(); g.fillStyle = col; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, (x + 22) * S, (y + h / 2 + 2) * S); g.globalAlpha = 1; }
const spot = v => { const q = v.clone().project(camera); return [(q.x * .5 + .5) * F.width, (-q.y * .5 + .5) * F.height, q.z > 1 ? 9 : Math.max(Math.abs(q.x), Math.abs(q.y))]; };
const tip = m => { const b = m.userData.bounds, o = m.userData.o, v = o.points?.length > 1 && ['tube', 'flow'].includes(o.kind) ? V3(...o.points[o.points.length >> 1]) : o.cut ? V3(b.max.x * .97, lerp(b.min.y, b.max.y, .3), 0): ['dust_stream', 'orbit'].includes(o.kind) && o.size[1] ? V3(b.min.x * .5 + b.max.x * .5, 0, b.max.z) : b.getCenter(V3()); return m.localToWorld(v); };
function boxOn(m) { const b = m.userData.bounds; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < 8; i++) { const [x, y] = spot(m.localToWorld(V3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; }
const over = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function place2d() { // finds one quiet place for every label, and keeps it there for the whole shot
  const { shot, made } = now, size = 38 * K, h = size * 1.66, taken = []; if (shot.title) { const w = wide(shot.title, 50 * K); taken.push([F.width / 2 - w / 2, SAFE.top, F.width / 2 + w / 2, SAFE.top + 90]); } if (shot.counter) taken.push([F.width / 2 - 260, SAFE.top + 100, F.width / 2 + 260, SAFE.top + 220]); taken.push([F.width - 150, 40, F.width, 170]); if (shot.note) taken.push([SAFE.x, SAFE.low - 60, F.width - SAFE.x, SAFE.low]);
  const moments = [.12, .5, .9].map(u => { pose(u); aim(now.a, now.b, along(u)); return new Map([...made].map(([id, m]) => [id, { at: spot(tip(m)), box: m.userData.sky ? null : boxOn(m) }])); });
  now.labels = shot.labels.filter(l => made.has(l.id)).slice(0, 3).map(l => {
    const w = wide(l.text, size), pts = moments.map(m => m.get(l.id).at), ax = pts.reduce((n, p) => n + p[0], 0) / 3, ay = pts.reduce((n, p) => n + p[1], 0) / 3; let best = null;
    for (let y = SAFE.top; y <= SAFE.low - h; y += 24) for (let x = SAFE.x; x <= F.width - SAFE.x - w; x += 40) { const r = [x, y, x + w, y + h], near = Math.hypot(x + w / 2 - ax, y + h / 2 - ay); let cost = Math.abs(near - 230) + (near < 120 ? 900 : 0); for (const t of taken) cost += over([r[0] - 16, r[1] - 16, r[2] + 16, r[3] + 16], t) * .5; for (const m of moments) for (const { box, at } of m.values()) { if (box && (box[2] - box[0]) * (box[3] - box[1]) < F.width * F.height * .5) cost += over(r, box) * .012; if (at[0] > r[0] - 20 && at[0] < r[2] + 20 && at[1] > r[1] - 20 && at[1] < r[3] + 20) cost += 400; } if (!best || cost < best.cost) best = { cost, x, y }; }
    taken.push([best.x, best.y, best.x + w, best.y + h]); return { ...l, ...best, w, h, size };
  });
}
function overlay(u, t) {
  const { shot, made } = now, sec = u * now.len;
  for (const l of now.labels) { const m = made.get(l.id), [x, y, o] = spot(tip(m)), a = sstep(l.at, l.at + .3, sec + (STILL ? 9 : 0)) * (1 - sstep(.9, 1, o)) * (m.userData.shown > .5 ? 1 : 0); if (a <= 0) continue; const ax = Math.max(l.x + 26, Math.min(l.x + l.w - 26, x)), ay = l.y < y ? l.y + l.h : l.y; g.globalAlpha = a; g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 3.2 * S * K; g.beginPath(); g.moveTo(ax * S, ay * S); g.lineTo(x * S, y * S); g.stroke(); g.beginPath(); g.arc(x * S, y * S, 7.5 * S * K, 0, 7); g.fill(); chip(l.text, l.x, l.y, l.size, a); }
  if (shot.title) { const z = 50 * K; chip(shot.title, (F.width - wide(shot.title, z)) / 2, SAFE.top, z, STILL ? 1 : sstep(shot.titleAt, shot.titleAt + .3, sec), '#ffd24a'); }
  if (shot.counter) { const c = shot.counter, k = STILL ? 1 : easeIO((sec - c.at) / Math.max(.4, c.for)), n = lerp(c.from, c.to, k), s = c.text.replace('{n}', Math.abs(c.to) < 10 && c.to % 1 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US')), z = 58 * K; chip(s, (F.width - wide(s, z)) / 2, SAFE.top + (shot.title ? 104 : 0), z, STILL ? 1 : sstep(c.at - .3, c.at, sec), '#ffd24a'); }
  if (shot.note) chip(shot.note, SAFE.x, SAFE.low - 52, 28 * K, .92);
  const c = F.captions.find(c => t >= c.s && t < c.e); if (c && !Q.has('nocap')) { const z = TALL ? 60 : 46, y = TALL ? 1604 : 990; font(z, 800); const gap = z * .28 * S, ws = c.w.map(w => g.measureText(w[0]).width); let x = (W - ws.reduce((a, b) => a + b, 0) - gap * (ws.length - 1)) / 2; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = z * .16 * S; g.strokeStyle = 'rgba(0,0,0,.66)'; const on = c.w.findLastIndex(w => t >= w[1]); c.w.forEach((w, i) => { g.strokeText(w[0], x, y * S); g.fillStyle = i === Math.max(0, on) ? '#ffd24a' : '#fff'; g.fillText(w[0], x, y * S); x += ws[i] + gap; }); }
  if (LOGO) { const z = (TALL ? 74 : 62) * S; g.globalAlpha = .85; g.drawImage(LOGO, W - z - 44 * S, (TALL ? 60 : 40) * S, z, z); g.globalAlpha = 1; }
}
function draw(t) {
  const { shot } = now, u = clamp01((t - shot.t0) / now.len); pose(u); light(); P.exposure = now.exposure; P.time = t;
  if (shot.second) { // the same moment from two sides
    const half = TALL ? [W, Math.round(H / 2)] : [Math.round(W / 2), H]; [[now.a, now.b, 0, shot.name], [now.a2, now.b2, 1, shot.second.name]].forEach(([a, b, k, name]) => { aim(a, b, along(u), true); draw3d(); const [w, h] = half; g.drawImage(glc, (W - w) / 2, (H - h) / 2, w, h, TALL ? 0 : k * w, TALL ? k * h : 0, w, h); }); g.fillStyle = '#e8edf5'; TALL ? g.fillRect(0, half[1] - 5 * S, W, 10 * S) : g.fillRect(half[0] - 5 * S, 0, 10 * S, H);
    const keep = now.labels, title = shot.title; now.labels = []; shot.title = ''; overlay(u, t); now.labels = keep; shot.title = title; chip(shot.name, 40, TALL ? 60 : 40, 40 * K, 1, '#ffd24a'); TALL ? chip(shot.second.name, 40, 990, 40, 1, '#ffd24a') : chip(shot.second.name, 1000, 40, 40 * K, 1, '#ffd24a'); return u;
  }
  aim(now.a, now.b, along(u)); draw3d(); g.drawImage(glc, 0, 0, W, H); overlay(u, t); return u;
}

let tail = Promise.resolve();
window.__shot = i => (tail = tail.then(() => load(i)).then(() => ({ textures: renderer.info.memory.textures, exposure: +now.exposure.toFixed(2) })));
window.__frame = (i, q = .95) => { draw(i / F.fps); return out.toDataURL('image/jpeg', q); };
window.__light = () => { pg.drawImage(out, 0, 0, 48, 48); const d = pg.getImageData(0, 0, 48, 48).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722; return Math.round(n / 2304); };
window.__dbg = { THREE, scene, camera, renderer, now: () => now, places }; window.__ready = true;
if (!Q.has('render')) { const t = parseFloat(Q.get('t') || '0'), i = Math.max(0, F.shots.findIndex(s => t < s.t1)); await window.__shot(i); draw(t); }
