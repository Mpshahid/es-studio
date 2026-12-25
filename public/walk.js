// Walk around ES Studio yourself, like in a game: keyboard and mouse, or a thumb pad on a phone.
import * as THREE from 'three';
import * as office3d from './office3d.js';
import { STAGES, stageIndex } from './data.js';

const F = 3.6, LEVEL = ['Ground floor', 'First floor', 'Second floor'], EYE = 1.62, CELL = .1, X0 = -24, Z0 = -8, W = 480, H = 322, R = .23; // R: how much room you need
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(pointer: coarse)');
const me = { x: .2, z: 19, y: 0, floor: 0, flight: null, jump: 0, vy: 0, yaw: 0, pitch: 0, inLift: false }, down = new Set(), pad = { x: 0, y: 0, id: null };
let kit = null, on = false, map = null, calling = false, going = null, near = null, bob = 0, drag = null, exit = () => {}, open = () => {}, shown = '';

/* ---------- where you can walk: worked out from the real walls and furniture ---------- */
function build() {
  const skip = new Set(); kit.movers().forEach(o => o.traverse(c => skip.add(c))); const g = [0, 1, 2].map(() => new Uint8Array(W * H)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  const mesh = (o, m, outside) => { const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count;
    for (let i = 0; i + 2 < n; i += 3) { a.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m); b.fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(m); c.fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(m);
      const lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y); for (let f = 0; f < (outside ? 1 : 3); f++) { const y0 = f * F + .3, y1 = f * F + 1.7; if (hi < y0 || lo > y1) continue;
        const k = Math.max(1, Math.ceil(Math.sqrt(Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a))) / .07));
        for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) { const p1 = u / k, p2 = v / k, p0 = 1 - p1 - p2, y = a.y * p0 + b.y * p1 + c.y * p2; if (y < y0 || y > y1) continue; const cx = Math.floor((a.x * p0 + b.x * p1 + c.x * p2 - X0) / CELL), cz = Math.floor((a.z * p0 + b.z * p1 + c.z * p2 - Z0) / CELL); if (cx >= 0 && cz >= 0 && cx < W && cz < H) g[f][cz * W + cx] = 1; } } } };
  const all = (root, outside) => { root.updateMatrixWorld(true); root.traverse(o => { if (!o.isMesh || !o.visible || skip.has(o) || !o.geometry.attributes.position) return; if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, I); mesh(o, M.multiplyMatrices(o.matrixWorld, I), outside); } else mesh(o, o.matrixWorld, outside); }); };
  all(kit.scene, false); if (kit.yard()) all(kit.yard(), true); return g;
}
const solid = (x, z, f) => { const r = Math.ceil(R / CELL), cx = Math.floor((x - X0) / CELL), cz = Math.floor((z - Z0) / CELL); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.hypot(i, j) * CELL > R) continue; const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= W || b >= H || map[f][b * W + a]) return true; } return false; };
const laneUp = x => x > -15.62 && x < -14.5, laneDown = x => x > -16.95 && x < -15.8;
const slope = (x, z, k) => k * F + (z < -2.2 ? 1.8 : x > -15.7 ? (.6 - z) / 2.8 * 1.8 : 1.8 + (z + 2.2) / 2.8 * 1.8);
const liftHere = () => Math.abs(kit.lift.y - me.floor * F) < .02 && kit.lift.door > .85;
function free(x, z) { // may you stand here?
  if (me.flight !== null) { if (z > .6) return x > -15.7 ? laneUp(x) : laneDown(x); if (z < -3.05 || x < -16.95 || x > -14.5) return false; return z < -2.25 || (me.x > -15.7) === (x > -15.7); }
  if (me.inLift) return x < 16.3 && z > -.2 && z < .8 && (x > 15.05 || (liftHere() && Math.abs(z - .3) < .62));
  if (x > 14.2 && x < 16.6 && z > -1 && z < 1.6 && Math.abs(z - .3) < .62) return liftHere();
  if (x < -14.4 && x > -17.3 && z < .6) return me.z >= .6 && ((laneUp(x) && me.floor < 2) || (laneDown(x) && me.floor > 0));
  if (me.floor === 0 ? z > 22.1 || z < -6.6 || Math.abs(x) > 23.3 || (Math.abs(x) > 17.2 && z < 1.8) : z > 1.25 || Math.abs(x) > 17.2) return false;
  return !solid(x, z, me.floor);
}
function move(dx, dz) {
  for (const [ax, az] of [[dx, 0], [0, dz]]) { let x = me.x + ax, z = me.z + az; if (!(ax || az)) continue;
    if (!free(x, z)) { // slides round a corner when there is room right beside it
      if (Math.abs(ax || az) < Math.abs(ax ? dz : dx)) continue; let ok = false; for (let n = 1; n <= 9 && !ok; n++) for (const k of [-1, 1]) { const o = n * .05 * k, nx = ax ? x : x + o, nz = ax ? z + o : z; if (free(nx, nz)) { const s = Math.min(.05, Math.abs(ax || az)) * k; x = ax ? me.x : me.x + s; z = ax ? me.z + s : me.z; ok = free(x, z); break; } } if (!ok) continue; }
    if (me.flight === null && !me.inLift && x < -14.4 && x > -17.3 && z < .6) me.flight = laneUp(x) ? me.floor : me.floor - 1;
    me.x = x; me.z = z; if (me.flight !== null && z > .6) { me.floor = me.flight + (x > -15.7 ? 0 : 1); me.flight = null; }
    if (!me.inLift && x > 14.9) me.inLift = true; else if (me.inLift && x < 14.5) me.inLift = false; }
}

/* ---------- every frame ---------- */
function tick(dt, time) {
  if (!on) return; const L = kit.lift, key = (...k) => k.some(x => down.has(x)) ? 1 : 0; let f = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') - pad.y, s = key('KeyD') - key('KeyA') + pad.x; me.yaw += (key('ArrowLeft') - key('ArrowRight')) * dt * 1.9;
  const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; } const v = (key('ShiftLeft', 'ShiftRight') ? 5.2 : 2.7) * (me.flight !== null ? .7 : 1) * dt, sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), x = me.x, z = me.z;
  if (len > .05) for (let i = 0, n = Math.ceil(v / .08); i < n; i++) move((-sin * f + cos * s) * v / n, (-cos * f - sin * s) * v / n);
  // the lift: it comes when nobody else is using it, and waits while you step in
  if (going !== null && me.inLift) { L.owner = me; L.want = going * F; if (Math.abs(L.y - L.want) < .01) { me.floor = going; if (L.door > .95) going = null; } }
  else if (calling || me.inLift) { if (!L.owner || L.owner === me) { L.owner = me; L.want = me.floor * F; } if (!me.inLift && (me.x < 11.5 || me.flight !== null)) calling = false; }
  if (!calling && !me.inLift && L.owner === me && me.x < 14.1) L.owner = null;
  me.y = me.inLift ? L.y : me.flight !== null ? slope(me.x, me.z, me.flight) : me.floor * F;
  if (me.vy || me.jump) { me.vy -= 11 * dt; me.jump = Math.max(0, me.jump + me.vy * dt); if (!me.jump) me.vy = 0; }
  const pace = Math.hypot(me.x - x, me.z - z) / Math.max(dt, .001); bob += pace * dt * 3.6; const cam = kit.camera, tall = me.y + me.jump + EYE + (calm.matches ? 0 : Math.sin(bob) * .022 * Math.min(1, pace / 2));
  cam.position.set(me.x, cam.position.distanceTo(cam.position.clone().setY(tall)) > 1 ? tall : cam.position.y + (tall - cam.position.y) * Math.min(1, dt * 18), me.z); cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  // what is close enough to use
  near = null; let best = 2.7; if (me.flight === null && !me.inLift) { if (me.x > 12.2 && me.x < 14.4 && Math.abs(me.z - .3) < 1.3) near = { lift: true }; else for (const st of STAGES) { const [sx, sz, sy] = office3d.SPOTS[st.id]; if (Math.abs(sy - me.y) > .5) continue; const p = st.gate ? null : kit.personAt(st.id), d = p ? Math.hypot(p.eyes.x - me.x, p.eyes.z - me.z) : Math.hypot(sx - me.x, sz - me.z); if (d < best) { best = d; near = { id: st.id, gate: st.gate }; } } }
  panel();
}
function act() { if (!near) return; if (near.lift) { calling = true; return; } const id = near.id; end(); open(id); }
function where() { if (me.inLift) return 'Lift'; if (me.flight !== null) return 'Stairs'; if (me.z > 1.6) return 'Garden'; return LEVEL[me.floor]; }
function panel() {
  const say = me.inLift ? (going !== null ? `Going to the ${LEVEL[going].toLowerCase()}` : 'Choose a floor') : near?.lift ? (liftHere() ? 'The lift is here. Walk in.' : calling ? 'The lift is on its way' : '') : ''; const name = near?.id && STAGES[stageIndex(near.id)].name;
  const html = `<p class="w-at">${where()}</p>${say ? `<p class="w-say">${say}</p>` : ''}${me.inLift && going === null ? LEVEL.map((l, i) => `<button data-act="walkFloor" data-id="${i}" ${i === me.floor ? 'disabled' : ''}><kbd>${i}</kbd>${l}</button>`).join('') : ''}${near?.lift && !calling && !liftHere() ? '<button class="main" data-act="walkUse"><kbd>E</kbd>Call the lift</button>' : ''}${near?.id ? `<button class="main" data-act="walkUse"><kbd>E</kbd>${near.gate ? 'Open your desk' : `See the ${name.toLowerCase()}’s screen`}</button>` : ''}<button class="leave" data-act="walkLeave">Stop walking</button>`;
  if (html !== shown) { shown = html; $('walkbar').innerHTML = html; }
}

/* ---------- keyboard, mouse and touch ---------- */
const USED = /^(Key[WASDE]|Arrow|Shift|Space|Digit[0-2]|Numpad[0-2])/, locked = () => document.pointerLockElement === document.body;
const hear = {
  keydown: e => { if (e.code === 'Escape') return end(); if (!USED.test(e.code) || e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Space' && e.target.closest?.('button')) e.target.blur(); e.preventDefault(); down.add(e.code); if (e.repeat) return; $('walkhelp').classList.add('seen'); if (e.code === 'KeyE') act(); if (e.code === 'Space' && !me.jump && !me.inLift) me.vy = 3.6; const n = /(Digit|Numpad)([0-2])/.exec(e.code); if (n) floor(+n[2]); },
  keyup: e => down.delete(e.code), blur: () => { down.clear(); drag = null; },
  pointerdown: e => { if (e.target.closest('#walkbar')) return; if (e.target.closest('#walkpad')) { pad.id = e.pointerId; return hear.pointermove(e); } if (e.pointerType === 'mouse' && !locked()) { try { const p = document.body.requestPointerLock(); p?.catch?.(() => {}); } catch {} } drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; },
  pointermove: e => { if (e.pointerId === pad.id) { const b = $('walkpad').getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1, n = Math.max(1, Math.hypot(x, y)); pad.x = x / n; pad.y = y / n; $('walkpad').firstElementChild.style.transform = `translate(${pad.x * 34}px,${pad.y * 34}px)`; return; }
    let dx = 0, dy = 0; if (locked()) { dx = e.movementX; dy = e.movementY; } else if (drag?.id === e.pointerId) { dx = e.clientX - drag.x; dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; } else return; if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return; const k = e.pointerType === 'touch' ? .005 : .0024; me.yaw -= dx * k; me.pitch = Math.max(-1.3, Math.min(1.3, me.pitch - dy * k)); },
  pointerup: e => { if (e.pointerId === pad.id) { pad.id = null; pad.x = pad.y = 0; $('walkpad').firstElementChild.style.transform = ''; } drag = null; },
}; hear.pointercancel = hear.pointerup;
function floor(n) { if (me.inLift && going === null && n !== me.floor) going = n; }

export function start(done, opens) {
  if (on) return; on = true; exit = done; open = opens; document.body.classList.add('touring', 'walking'); $('walk').hidden = false; $('walkhelp').classList.remove('seen'); $('walkhelp').textContent = touch.matches ? 'Move with the pad. Drag anywhere else to look around.' : 'W A S D to walk, mouse to look, Shift to run, Space to jump. Click once to use the mouse freely, Esc to let it go.'; shown = '';
  kit = office3d.beginTour(tick); map ??= build(); if (me.inLift) { me.inLift = false; me.x = 13.5; me.z = .4; } calling = false; going = null; kit.camera.position.set(me.x, me.y + EYE, me.z); for (const k in hear) addEventListener(k, hear[k], k === 'keydown' ? { passive: false } : undefined); document.activeElement?.blur?.();
}
export function end() {
  if (!on) return; on = false; down.clear(); pad.x = pad.y = 0; if (locked()) document.exitPointerLock(); if (kit.lift.owner === me) kit.lift.owner = null; for (const k in hear) removeEventListener(k, hear[k]); $('walk').hidden = true; document.body.classList.remove('touring', 'walking'); office3d.endTour(); exit();
}
export const acts = { walkUse: act, walkFloor: n => floor(Number(n)), walkLeave: end };
export const debug = { me, down, solid, free, map: () => map, near: () => near, state: () => ({ x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +me.y.toFixed(2), floor: me.floor, flight: me.flight, inLift: me.inLift, calling, going, near }) };
