// The city around the office. It is built completely in code: streets, houses, shops, trees, traffic that keeps
// to the lights, people on the pavements and a train. It needs no 3D files.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PLOT = [39, -.36, 44]; // moves the city so that its empty plot lies under the office
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const lin = c => new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace), tint = (g, c) => { const C = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const plain = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const block = (w, h, d, x, y, z, c) => tint(plain(new THREE.BoxGeometry(w, h, d).translate(x, y, z)), c), join = l => mergeGeometries(l.map(plain));

// Windows that are lit or dark, worked out from the position on the facade.
function litWindows(m, share, w, h, power) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 cw = vec4(transformed, 1.); vec3 cn = normal;
      #ifdef USE_INSTANCING
        cw = instanceMatrix * cw; cn = cn / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)); cn = mat3(instanceMatrix) * cn;
      #endif
      vW = (modelMatrix * cw).xyz; vWN = inverseTransformDirection(normalMatrix * cn, viewMatrix);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN; float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 an = abs(vWN); if (an.y < .7 * (an.x + an.z)) { float side = step(an.x, an.z); vec2 q = vec2(mix(vW.z, vW.x, side) / ${w.toFixed(2)}, (vW.y + 1.) / ${h.toFixed(2)}); ${PANE}
        vec3 cell = vec3(floor(q), side * 7. + floor(mix(vW.x, vW.z, side) / 9.)); float r = hh(cell), t = hh(cell + 17.);
        float room = .45 + .55 * hh(cell + 5.), blind = step(f.y, 1.15 - .75 * hh(cell + 9.) * step(.5, hh(cell + 3.))); pane *= mix(.4, 1., blind) * (.72 + .4 * f.y) * (1. - .8 * smoothstep(.012 + e.x, .012, abs(f.x - .5)));
        totalEmissiveRadiance += step(r, ${share.toFixed(2)}) * pane * mix(vec3(1., .66, .32), vec3(.62, .8, 1.), step(.72, t)) * room * ${power.toFixed(2)}; }`);
  }; m.customProgramCacheKey = () => `lit${share}${w}${h}${power}`; return m;
}
const instanced = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return o; };
const UP = new THREE.Vector3(0, 1, 0), mx = new THREE.Matrix4(), qt = new THREE.Quaternion(), ps = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const set = (o, i, x, y, z, ry, s = one) => o.setMatrixAt(i, mx.compose(ps.set(x, y, z), qt.setFromAxisAngle(UP, ry), s));

/* ---------- traffic ---------- */
const CYCLE = 46, light = t => { t %= CYCLE; return t < 17 ? 'x' : t < 20 ? '' : t < 31 ? 'z' : t < 34 ? '' : t < 43.5 ? 'walk' : ''; };
const LANES = [...[-16.9, -13.9, -10.9, -7.9].map(c => ({ axis: 'x', c, dir: 1, stop: -20 })), ...[-3.9, -.9, 2.1, 5.1].map(c => ({ axis: 'x', c, dir: -1, stop: 16 })), ...[.5, 3.5].map(c => ({ axis: 'z', c, dir: 1, stop: -29 })), ...[-3.5, -6.5].map(c => ({ axis: 'z', c, dir: -1, stop: 15.5 }))];
const ENDS = { x: [-136, 212], z: [-140, 128] };
function profile(pts, w, c, bevel = .06) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 }).translate(0, 0, -w / 2 + bevel); g.rotateY(-Math.PI / 2); return tint(plain(g), c); } // drawn from the side, front towards +z
const wheels = (l, r, w) => [-1, 1].flatMap(a => [-1, 1].flatMap(b => [tint(plain(new THREE.CylinderGeometry(r, r, .24, 16).rotateZ(Math.PI / 2).translate(a * (w / 2 - .1), r, b * l)), '#0b0c0f'), tint(plain(new THREE.CylinderGeometry(r * .58, r * .58, .26, 10).rotateZ(Math.PI / 2).translate(a * (w / 2 - .1), r, b * l)), '#8a9099')]));
const lamps = (L, w, y) => join([-1, 1].flatMap(k => [block(.34, .15, .06, k * (w / 2 - .27), y, L / 2 + .02, '#fff6df'), block(.34, .13, .06, k * (w / 2 - .25), y + .1, -L / 2 - .02, '#ff2a1c')]));
const KINDS = {
  sedan: { L: 4.5, body: () => join([profile([[-2.2, .32], [2.2, .32], [2.22, .62], [2.05, .78], [1.1, .92], [-1.55, .98], [-2.2, .92]], 1.74, '#fff'), profile([[1, .94], [.35, 1.36], [-1, 1.4], [-1.75, .98]], 1.5, '#10151d', .04), profile([[.3, 1.38], [-.95, 1.42], [-.95, 1.45], [.25, 1.41]], 1.36, '#fff', .03), ...wheels(1.36, .33, 1.76)]), lamp: () => lamps(4.4, 1.74, .68), n: 40, colors: ['#e8eaee', '#c9ced6', '#15181f', '#2a3140', '#8d1f22', '#1c3d6e', '#f0b323', '#f2f3f5', '#3c4a3e'] },
  van: { L: 4.2, body: () => join([profile([[-2, .34], [2, .34], [2.04, .85], [1.85, 1.08], [-2.04, 1.08]], 1.7, '#fff'), profile([[1.8, 1.06], [1.3, 1.78], [-1.98, 1.8], [-2, 1.06]], 1.62, '#141a24', .04), block(1.5, .06, 3.1, 0, 1.86, -.35, '#fff'), ...wheels(1.3, .32, 1.72)]), lamp: () => lamps(4.1, 1.7, .8), n: 18, colors: ['#f1f2f4', '#b9c2cc', '#6c8a99', '#d9d2c0', '#23272f'] },
  bus: { L: 10.6, body: () => join([block(2.45, 1.05, 10.5, 0, .9, 0, '#fff'), block(2.42, 1.15, 10.45, 0, 1.98, 0, '#1b2636'), block(2.45, .5, 10.5, 0, 2.8, 0, '#fff'), ...wheels(3.3, .48, 2.5)]), lamp: () => join([lamps(10.5, 2.45, .85), block(1.7, .3, .05, 0, 2.8, 5.28, '#ffb648'), ...[-1, 1].map(k => block(.03, .7, 8.8, k * 1.222, 2, -.3, '#7a623c'))]), n: 7, colors: ['#3f9b52', '#e5e1d3', '#c4523a'] },
};
function traffic(group) {
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,205,.75)'); r.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const cars = [], paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .25, envMapIntensity: 2 }), lampM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  for (const K of Object.values(KINDS)) { K.a = instanced(K.body(), paint, K.n); K.b = instanced(K.lamp(), lampM, K.n); group.add(K.a, K.b); for (let i = 0; i < K.n; i++) { K.a.setColorAt(i, new THREE.Color(pick(K.colors))); cars.push({ K, i, len: K.L, lane: null, s: 0, v: 8 + rnd() * 4, top: (K.L > 8 ? 9 : 10.5) + rnd() * 3 }); } }
  cars.sort(() => rnd() - .5); cars.forEach((c, i) => { c.lane = c.len > 8 ? LANES[[1, 4][i % 2]] : LANES[i % LANES.length]; (c.lane.cars ??= []).push(c); });
  for (const l of LANES) { const [a, b] = ENDS[l.axis]; l.len = b - a; l.stopS = l.dir > 0 ? l.stop - a : b - l.stop; (l.cars ??= []).forEach((c, i, all) => c.s = (i + .15 + rnd() * .5) / all.length * l.len); }
  const beam = instanced(new THREE.PlaneGeometry(2.6, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending }), cars.length); group.add(beam);
  const show = () => { cars.forEach((c, n) => { const l = c.lane, [a, b] = ENDS[l.axis], p = l.dir > 0 ? a + c.s : b - c.s, x = l.axis === 'x' ? p : l.c, z = l.axis === 'x' ? l.c : p, ry = l.axis === 'x' ? (l.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : l.dir > 0 ? 0 : Math.PI; set(c.K.a, c.i, x, .02, z, ry); set(c.K.b, c.i, x, .02, z, ry); const f = c.len / 2 + 3.1; set(beam, n, x + Math.sin(ry) * f, .07, z + Math.cos(ry) * f, ry); }); beam.instanceMatrix.needsUpdate = true; for (const K of Object.values(KINDS)) K.a.instanceMatrix.needsUpdate = K.b.instanceMatrix.needsUpdate = true; };
  show();
  return { glowTex, cars, tick(dt, t) { const go = light(t); for (const l of LANES) { l.cars.sort((a, b) => a.s - b.s); l.cars.forEach((c, i) => {
    const next = l.cars[(i + 1) % l.cars.length]; let gap = l.cars.length > 1 ? (next.s - c.s + l.len) % l.len - (next.len + c.len) / 2 : 999, ahead = next.v; const line = l.stopS - c.s - c.len / 2;
    if (go !== l.axis && line > -.5 && line < gap && (line > c.v * c.v / 14 || c.v < 1)) { gap = line; ahead = 0; }
    const safe = Math.max(0, gap - 2.2), want = Math.min(c.top, ahead * .35 + Math.sqrt(8 * safe)); c.v += Math.max(-8 * dt, Math.min(2.6 * dt, want - c.v)); if (gap < 1) c.v = 0; c.v = Math.max(0, c.v); }); l.cars.forEach(c => c.s = (c.s + c.v * dt) % l.len); } show(); } };
}

/* ---------- people on foot ---------- */
function crowd(group, n) {
  const shirt = instanced(join([tint(plain(new THREE.CapsuleGeometry(.17, .36, 3, 10).scale(1.15, 1, .75).translate(0, 1.14, 0)), '#fff'), ...[-1, 1].map(k => tint(plain(new THREE.CapsuleGeometry(.05, .42, 2, 6).translate(k * .25, 1.08, 0)), '#dcdcdc'))]), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  const head = instanced(join([tint(plain(new THREE.SphereGeometry(.105, 12, 9).scale(.9, 1.15, 1).translate(0, 1.6, 0)), '#c99a76'), tint(plain(new THREE.SphereGeometry(.115, 12, 8, 0, 7, 0, 1.7).scale(.95, 1.12, 1.05).translate(0, 1.625, -.015)), '#1d1613')]), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  const legG = new THREE.CapsuleGeometry(.07, .68, 2, 7).translate(0, -.41, 0), legs = [0, 1].map(() => instanced(legG, new THREE.MeshLambertMaterial({ color: '#20293b' }), n)); group.add(shirt, head, ...legs);
  // corners of the big crossing [x, z, half width, half depth], and what stands in the way there [x, z, radius]
  const C = [[-12.7, -20.2, 1.6, .8], [13.4, -21, 2.4, 1.3], [13.2, 9.7, 2.6, 1.3], [-14.6, 9.7, 2.2, 1.3]], POSTS = [[8, -20.6, 1], [-10.3, -21.6, .8], [-17.6, -22.6, 2.8], [8, 9.2, 1], [-10.3, 9.2, .8], [-21.6, -5.9, .9], [17.8, -5.9, .9]], spot = i => { const [x, z, w, d] = C[i]; return [x + (rnd() * 2 - 1) * w, z + (rnd() * 2 - 1) * d]; }, ped = [], cols = ['#d9dde4', '#2b3444', '#8c3b3b', '#c9a45c', '#4a6d8c', '#59724f', '#1b1f27', '#a7637e'];
  for (let i = 0; i < n; i++) { shirt.setColorAt(i, new THREE.Color(pick(cols))); const o = { v: 1.1 + rnd() * .5, ph: rnd() * 6, ry: 0, go: 0 };
    if (i < n * .4) { o.at = i % 4; [o.x, o.z] = spot(o.at); o.cross = true; o.to = null; }
    else { const s = i % 4, r = rnd(), back = rnd() < .5, z = (s % 2 ? 8.4 : -20.25) + (back ? .45 : 0); o.a = s < 2 ? [-136, z] : [19, z]; o.b = s < 2 ? [-21, z] : [s === 3 ? 98 : 92, z]; if (back) [o.a, o.b] = [o.b, o.a]; o.turn = back; o.x = o.a[0] + (o.b[0] - o.a[0]) * r; o.z = o.a[1]; } ped.push(o); }
  const e = new THREE.Euler(), q2 = new THREE.Quaternion(), hip = new THREE.Vector3();
  const step = (dt, t) => { const walk = light(t) === 'walk'; ped.forEach((o, i) => { let tx, tz;
      if (o.cross) { if (!o.to && walk && t % CYCLE < 36) { o.at = (o.at + 1 + Math.floor(rnd() * 3)) % 4; o.to = spot(o.at); o.wait = rnd() * 1.2; } if (o.wait > 0) o.wait -= dt; else if (o.to) [tx, tz] = o.to; } else [tx, tz] = o.b;
      const v = o.cross ? 3.1 : o.v; let mv = 0; if (tx !== undefined) { const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz); if (d < .2) { if (o.cross) o.to = null; else { const z = o.z + (o.turn ? -.45 : .45); o.turn = !o.turn; [o.a, o.b] = [[o.b[0], z], [o.a[0], z]]; } } else { mv = 1; o.x += dx / d * v * dt; o.z += dz / d * v * dt; o.ry = Math.atan2(dx, dz); for (const [x, z, r] of POSTS) { const ex = o.x - x, ez = o.z - z, e = Math.hypot(ex, ez) || .01; if (e < r) { o.x = x + ex / e * r - ez / e * .02; o.z = z + ez / e * r + ex / e * .02; } } } }
      o.go += (mv - o.go) * Math.min(1, dt * 6); o.ph += dt * (5 + v * 1.8) * o.go; const y = .2 + Math.abs(Math.cos(o.ph)) * .03 * o.go; set(shirt, i, o.x, y, o.z, o.ry); set(head, i, o.x, y, o.z, o.ry);
      legs.forEach((l, k) => { qt.setFromAxisAngle(UP, o.ry); q2.setFromEuler(e.set(Math.sin(o.ph + k * Math.PI) * .5 * o.go, 0, 0)); hip.set(k ? .08 : -.08, .9, 0).applyQuaternion(qt); l.setMatrixAt(i, mx.compose(ps.set(o.x + hip.x, y + hip.y, o.z + hip.z), qt.multiply(q2), one)); }); });
    for (const m of [shirt, head, ...legs]) m.instanceMatrix.needsUpdate = true; };
  step(0, 0); return step;
}
/* ---------- the streets and houses. Everything is built here in code, so the city needs no 3D files ---------- */
// The two roads cross at [-1.8, -5.9]. Each block of land is [x0, x1, z0, z1], in city metres.
const LAND = [[-150, -10, -150, -18.8], [6.4, 228, -150, -18.8], [-150, -10, 7, 140], [6.4, 228, 7, 140]], WX = 2.6, WY = 3.3, OFFICE = [-66, -13.5, -66, -18], PARK = [-86, -8, 6, 140];
const snapX = x => Math.round((x + PLOT[0]) / WX) * WX - PLOT[0], snapZ = z => Math.round((z + PLOT[2]) / WX) * WX - PLOT[2], railZ = x => 52.5 - (x + 113) * 32.9 / 223;
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const grain = (base, spread, tile) => { const t = canvasTex(256, 256, g => { g.fillStyle = base; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${(rnd() * spread).toFixed(3)})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); } if (tile) { g.strokeStyle = 'rgba(20,24,34,.35)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); } } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const flat = (w, d, x, y, z, size) => { const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / size, uv.getY(i) * d / size); return g.translate(x, y, z); };

// Walls with rows of windows: dark glass by day, some of them lit.
const PANE = 'vec2 f = fract(q), e = clamp(fwidth(q) * .8, vec2(.004), vec2(.2)); float pane = smoothstep(.09 - e.x, .09 + e.x, f.x) * smoothstep(.91 + e.x, .91 - e.x, f.x) * smoothstep(.2 - e.y, .2 + e.y, f.y) * smoothstep(.86 + e.y, .86 - e.y, f.y);';
function facade(w, share, power) {
  const m = litWindows(new THREE.MeshLambertMaterial({ vertexColors: true }), share, w, WY, power), lit = m.onBeforeCompile;
  m.onBeforeCompile = s => { lit(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { vec3 an = abs(vWN); if (an.y < .7 * (an.x + an.z)) { vec2 q = vec2(mix(vW.z, vW.x, step(an.x, an.z)) / ${w.toFixed(2)}, (vW.y + 1.) / ${WY.toFixed(2)}); ${PANE} float bar = smoothstep(.012 + e.x, .012, abs(f.x - .5)); pane *= 1. - .75 * bar; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .04, .085) + .05 * f.y * vec3(.3, .5, 1.), pane); } }`); };
  m.customProgramCacheKey = () => `facade${w}${share}${power}`; return m;
}

function streets(city) {
  const ground = (geos, tex, extra) => { const o = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex, ...extra })); city.add(o); return o; };
  ground([flat(378, 25.8, 39, 0, -5.9, 7), flat(16.4, 131.2, -1.8, 0, -84.4, 7), flat(16.4, 133, -1.8, 0, 73.5, 7)], grain('#3a3f4b', .13), { emissive: '#0c1019' });
  ground(LAND.map(([a, b, c, d]) => flat(b - a, d - c, (a + b) / 2, .2, (c + d) / 2, 3)), grain('#7b8190', .1, true));
  const curb = []; for (const [a, b, c, d] of LAND) for (const [w, l, x, z] of [[b - a, .3, (a + b) / 2, c < -100 ? d : c], [.3, d - c, a < -100 ? b : a, (c + d) / 2]]) curb.push(block(w, .24, l, x, .1, z, '#a4a9b5'));
  city.add(new THREE.Mesh(join(curb), new THREE.MeshLambertMaterial({ vertexColors: true })));
  // paint: lane lines, stop lines and four crossings
  const P = [], line = (w, d, x, z, c = '#e4e7ee') => P.push(tint(plain(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, .025, z)), c));
  for (const [a, b] of [[-148, -21], [17, 226]]) { for (const z of [-6.05, -5.75]) line(b - a, .12, (a + b) / 2, z, '#e6b94a'); for (const z of [-18.3, 6.5]) line(b - a, .12, (a + b) / 2, z); for (const z of [-15.4, -12.4, -9.4, -2.4, .6, 3.6]) for (let x = a + 2; x < b - 2; x += 8) line(3.4, .13, x + 1.7, z); }
  for (const [a, b] of [[-148, -30], [16.5, 138]]) { for (const x of [-1.65, -1.35]) line(.12, b - a, x, (a + b) / 2, '#e6b94a'); for (const x of [-5, 2]) for (let z = a + 2; z < b - 2; z += 8) line(.13, 3.4, x, z + 1.7); }
  line(.45, 12.2, -20.2, -12.4); line(.45, 12.2, 16.2, .6); line(7, .45, 2, -29.2); line(7, .45, -5, 15.7);
  for (let z = -17.9; z < 6.4; z += 1.1) { line(3.6, .55, -16.6, z); line(3.6, .55, 12.4, z); } for (let x = -9.3; x < 6; x += 1.1) { line(.55, 3.6, x, -24.6); line(.55, 3.6, x, 11.6); }
  city.add(new THREE.Mesh(mergeGeometries(P), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#2b2f3a', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
}

// Traffic lights at the four corners. They follow the same clock as the cars.
function signals(city) {
  const metal = [], own = { x: [[], []], z: [[], []], walk: [[], []] }, L = [];
  for (const [x, z, axis, k] of [[-10.6, -20.9, 'x', 1], [7, 8.9, 'x', -1], [7, -20.9, 'z', 1], [-10.6, 8.9, 'z', -1]]) {
    metal.push(block(.16, 6, .16, x, 3.2, z, '#2a3142')); const arm = axis === 'x' ? [x, z + k * 3.4, .12, 6.8] : [x - k * 3.2, z, 6.4, .12]; metal.push(block(arm[2], .12, arm[3], arm[0], 6, arm[1], '#2a3142'), block(...(axis === 'x' ? [.3, .5, 1.5] : [1.5, .5, .3]), ...(axis === 'x' ? [x, 5.8, z + k * 5.6] : [x - k * 5.2, 5.8, z]), '#11151e'), block(.34, .75, .34, x, 2.6, z, '#11151e'));
    const lamp = (i, list) => { const g = plain(new THREE.CylinderGeometry(.15, .15, .06, 16)); if (axis === 'x') g.rotateZ(Math.PI / 2).translate(x - k * .17, 5.8, z + k * 5.6 + (i ? .45 : -.45)); else g.rotateX(Math.PI / 2).translate(x - k * 5.2 + (i ? .45 : -.45), 5.8, z - k * .17); list.push(g); }; lamp(0, own[axis][0]); lamp(1, own[axis][1]);
    for (const i of [0, 1]) own.walk[i].push(plain(new THREE.BoxGeometry(.36, .26, .36).translate(x, i ? 2.4 : 2.76, z)));
  }
  city.add(new THREE.Mesh(join(metal), new THREE.MeshLambertMaterial({ vertexColors: true })));
  for (const [id, pair] of Object.entries(own)) pair.forEach((g, go) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false }); city.add(new THREE.Mesh(mergeGeometries(g), m)); L.push({ id, go, m }); });
  return t => { const on = light(t); for (const l of L) l.m.color.set((on === l.id) === !!l.go ? (l.go ? '#3dff9a' : '#ff4637') : '#1a1f2a'); };
}

const NAMES = ['NOVA', 'ORBIT', 'MIRA', 'KITE & CO', 'LUMEN', 'PIXEL', 'HARBOR', 'ATLAS', 'JUNO', 'CEDAR'], SHOPS = ['Bakery', 'Books', 'Noodles', 'Flowers', 'Coffee', 'Pharmacy', 'Records', 'Tea house', 'Bikes', 'Camera', 'Grocery', 'Pizza'], NEON = ['#ff4f7b', '#3fa9ff', '#ffb52e', '#38d996', '#b07bff', '#ff7a3a'];
function houses(city, small) {
  const wall = [], tower = [], glass = [], trim = [], glow = [], signs = [], taken = [];
  const WALLS = ['#8c93a3', '#a39a8c', '#7d6a62', '#6d7688', '#b3aca0', '#8a5f52', '#5f6b80', '#9aa3ad'], hits = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
  const low = (x, z) => z > 0 && x > -112 && x < 60; // so that no house stands in front of the camera
  const free = f => !hits(f, OFFICE) && !hits(f, PARK) && !taken.some(t => hits(f, t)) && !(f[1] > -140 && f[0] < 150 && f[3] > railZ(Math.min(150, f[1])) - 4.5 && f[2] < railZ(Math.max(-140, f[0])) + 4.5);
  const box = (list, f, y0, y1, c, grow = 0) => list.push(block(f[1] - f[0] + grow * 2, y1 - y0, f[3] - f[2] + grow * 2, (f[0] + f[1]) / 2, (y0 + y1) / 2, (f[2] + f[3]) / 2, c));
  // face: which side looks at the street (0 +z, 1 -z, 2 +x, 3 -x)
  function shopfront(f, face, c) {
    const along = face < 2 ? 0 : 1, a = f[along ? 2 : 0], b = f[along ? 3 : 1], edge = f[[3, 2, 1, 0][face]], out = face === 0 || face === 2 ? 1 : -1, n = Math.max(1, Math.round((b - a) / 6.5)), w = (b - a) / n, put = (list, u, y, o, l, h, t, col) => list.push(along ? block(t, h, l, edge + out * o, y, u, col) : block(l, h, t, u, y, edge + out * o, col));
    for (let i = 0; i < n; i++) { const u = a + (i + .5) * w, neon = pick(NEON), warm = pick(['#ffd9a0', '#ffe9c8', '#dfeeff']); put(glow, u, 1.75, .03, w - 1.1, 2.4, .08, warm); for (let k = 0; k < 4; k++) put(trim, u - (w - 1.1) / 2 + k * (w - 1.1) / 3, 1.75, .08, .09, 2.5, .08, '#1c212c'); put(trim, u, .5, .1, w - .9, .5, .1, '#232936'); for (let k = 0; k < 5; k++) put(trim, u - w * .36 + k * w * .18, .95 + rnd() * .2, .09, w * .1, .5 + rnd() * .5, .06, pick(['#6b4a38', '#3c5a78', '#7a3f4a', '#4b6a4c'])); if (rnd() < .6) put(trim, u, 3.12, .55, w - .9, .1, 1.1, neon); signs.push({ text: pick(SHOPS), color: neon, u, y: 3.68, edge: edge + out * .14, along, out, w: Math.min(w - 1.2, 4.6), h: .82 }); }
  }
  function house(x, z, w, d, floors, face, main) {
    if (low(x, z)) floors = Math.min(floors, 5);
    const x0 = snapX(x - w / 2), x1 = Math.max(x0 + WX * 3, snapX(x + w / 2)), z0 = snapZ(z - d / 2), z1 = Math.max(z0 + WX * 3, snapZ(z + d / 2)), f = [x0, x1, z0, z1]; if (!free([x0 - .4, x1 + .4, z0 - .4, z1 + .4])) return false; taken.push(f);
    const base = 4.45, top = base + floors * WY, c = pick(WALLS), kind = floors > 13 ? 2 : rnd() < .35 ? 1 : 0, list = kind === 2 ? glass : kind ? tower : wall, cc = kind === 2 ? pick(['#26344d', '#1f3a4c', '#33405c']) : c;
    box(trim, f, .2, base, '#4a5162'); let r = f, y = top;
    if (floors > 8 && rnd() < .75) { const s = WX * (rnd() < .5 ? 1 : 2), h1 = base + Math.round(floors * (.45 + rnd() * .3)) * WY; box(list, f, base, h1, cc); box(trim, f, h1, h1 + .5, '#5d6576', .12); if (x1 - x0 > s * 2 + 6 && z1 - z0 > s * 2 + 6) r = [x0 + s, x1 - s, z0 + s, z1 - s]; box(list, r, h1 + .5, top, cc); } else box(list, f, base, top, cc);
    box(trim, r, top, top + .7, kind === 2 ? '#2b3447' : '#6a7182', .14); if (kind < 2) for (let k = 3; k < floors; k += 4) box(trim, floors > 8 ? r : f, base + k * WY - .1, base + k * WY + .16, '#767d8d', .1);
    const cx = (r[0] + r[1]) / 2, cz = (r[2] + r[3]) / 2, rw = r[1] - r[0], rd = r[3] - r[2]; y = top + .7; trim.push(block(rw * .35, 2.4, rd * .35, cx + rw * .16, y + 1.2, cz - rd * .14, '#555d6e')); for (let k = 0; k < 3; k++) trim.push(block(1.5, 1.1, 1.2, r[0] + 1.6 + k * 2.2, y + .55, r[3] - 1.6, '#8b93a2'));
    if (rnd() < .3) trim.push(plainTank(cx - rw * .25, y, cz - rd * .2)); if (floors > 15) { trim.push(block(.18, 9, .18, cx + rw * .16, y + 6.5, cz - rd * .14, '#3a4354')); glow.push(block(.4, .4, .4, cx + rw * .16, y + 11, cz - rd * .14, '#ff5a45')); }
    if (main) { shopfront(f, face, c); if (floors > 4 && rnd() < .55) { const along = face < 2 ? 0 : 1, out = face === 0 || face === 2 ? 1 : -1; signs.push({ text: pick(NAMES), color: pick(NEON), u: along ? cz : cx, y: y + 1.5, edge: r[[3, 2, 1, 0][face]] + out * .1, along, out, w: Math.min(along ? rd - 1 : rw - 1, 11), h: 2.6, big: true }); } }
    return true;
  }
  const plainTank = (x, y, z) => tint(plain(new THREE.CylinderGeometry(1.2, 1.2, 2.2, 14).translate(x, y + 1.6, z)), '#7b6a5a');
  const tall = main => { const r = rnd(); return main ? 4 + Math.floor(r * r * 17) : 5 + Math.floor(r * 13); };
  // first the houses along the two roads, then the ones behind them
  const alongX = (z, face, x0, x1) => { for (let x = x0; x < x1;) { const w = 11 + rnd() * 11, d = 13 + rnd() * 5; house(x + w / 2, face ? z + d / 2 : z - d / 2, w, d, tall(true), face, true); x += w + 1.4; } }, alongZ = (x, face, z0, z1) => { for (let z = z0; z < z1;) { const d = 11 + rnd() * 10, w = 13 + rnd() * 5; house(face === 2 ? x - w / 2 : x + w / 2, z + d / 2, w, d, tall(true), face, true); z += d + 1.4; } };
  alongX(-23.8, 0, -149, -65); alongX(-23.8, 0, 18.5, 214); alongX(12.2, 1, -149, -20); alongX(12.2, 1, 18.5, 214); alongZ(-14.6, 2, -146, -58); alongZ(11.4, 3, -146, -44); alongZ(-14.6, 2, 32, 126); alongZ(11.4, 3, 32, 126);
  const step = small ? 27 : 22; for (let x = -138; x < 222; x += step) for (const [a, b] of [[-140, -44], [36, 134]]) for (let z = a; z < b; z += step) house(x + rnd() * 3, z + rnd() * 3, 14 + rnd() * 5, 14 + rnd() * 5, tall(false), 0, false);
  const add = (g, m) => { if (!g.length) return; const o = new THREE.Mesh(join(g), m); o.matrixAutoUpdate = false; city.add(o); return o; };
  add(wall, facade(WX, .4, .9)); add(tower, facade(WX * 2, .34, .8)); add(trim, new THREE.MeshLambertMaterial({ vertexColors: true })); add(glow, new THREE.MeshBasicMaterial({ vertexColors: true }));
  add(glass, litWindows(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .5, envMapIntensity: 1.5 }), .42, WX, WY, 1.05));
  // one picture holds all the signs
  const cols = 8, rows = Math.ceil(signs.length / cols), tex = canvasTex(2048, Math.min(4096, rows * 64), (g, W, H) => { const cw = W / cols, ch = H / rows; g.textAlign = 'center'; g.textBaseline = 'middle'; signs.forEach((s, i) => { const x = i % cols * cw, y = Math.floor(i / cols) * ch; g.fillStyle = s.big ? '#0c111d' : s.color; g.fillRect(x, y, cw, ch); g.fillStyle = s.big ? s.color : '#ffffff'; g.font = `800 ${ch * (s.big ? .74 : .6)}px Inter, "Segoe UI", sans-serif`; g.fillText(s.text, x + cw / 2, y + ch * .54, cw * .88); }); });
  const S = signs.map((s, i) => { const g = new THREE.PlaneGeometry(s.w, s.h), uv = g.attributes.uv, c = i % cols, r = Math.floor(i / cols); for (let k = 0; k < 4; k++) uv.setXY(k, (c + .004 + uv.getX(k) * .992) / cols, 1 - (r + .01 + (1 - uv.getY(k)) * .98) / rows); g.rotateY(s.along ? s.out * Math.PI / 2 : s.out > 0 ? 0 : Math.PI); return g.translate(s.along ? s.edge : s.u, s.y, s.along ? s.u : s.edge); });
  if (S.length) city.add(new THREE.Mesh(mergeGeometries(S), new THREE.MeshBasicMaterial({ map: tex })));
}

// The railway on its bridge. The train comes out of one station hall and goes into the other.
function train(group) {
  const turn = Math.atan2(32.9, 223), at = x => [x, railZ(x)], A = -128, B = 138, len = Math.hypot(B - A, railZ(B) - railZ(A)), [mx0, mz] = at((A + B) / 2), bridge = new THREE.Group(); bridge.position.set(mx0, 0, mz); bridge.rotation.y = turn;
  const parts = [block(len, .9, 5.2, 0, 8.9, 0, '#7d8493'), block(len, .9, .2, 0, 9.7, 2.5, '#99a0ae'), block(len, .9, .2, 0, 9.7, -2.5, '#99a0ae'), block(len, .12, .12, 0, 9.42, .75, '#c3c9d2'), block(len, .12, .12, 0, 9.42, -.75, '#c3c9d2')]; for (let u = -len / 2 + 8; u < len / 2; u += 15) { const x = mx0 + u * Math.cos(turn); if (x > -12 && x < 8) continue; parts.push(block(1.5, 8.4, 1.9, u, 4.3, 0, '#6b7281'), block(2, .8, 4.6, u, 8.2, 0, '#6b7281')); }
  for (const k of [-1, 1]) { const u = k * (len / 2 - 10); parts.push(block(26, 1, 12, u, 15, 0, '#59627a'), block(26, 6, .5, u, 11.8, 5.7, '#8d94a5'), block(26, 6, .5, u, 11.8, -5.7, '#8d94a5'), block(26, 8.6, 12, u, 4.4, 0, '#6d7688'), block(.5, 6, 12, u + k * 12.8, 11.8, 0, '#8d94a5')); }
  bridge.add(new THREE.Mesh(join(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))); group.add(bridge);
  const body = new THREE.MeshLambertMaterial({ vertexColors: true }), lit = new THREE.MeshBasicMaterial({ vertexColors: true }), gb = join([block(19, 2.5, 2.8, 0, 1.75, 0, '#dfe4ea'), block(19.05, .3, 2.84, 0, .95, 0, '#2f8fd8'), block(18.6, .5, 2.4, 0, .3, 0, '#22262e'), block(18.6, .2, 2.4, 0, 3.1, 0, '#aab2bd')]), gw = join(Array.from({ length: 6 }, (_, k) => block(2.3, .85, 2.86, -7.5 + k * 3, 2.05, 0, '#ffe2a6')));
  const cars = Array.from({ length: 5 }, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(gb, body), new THREE.Mesh(gw, lit)); g.position.y = 9.4; bridge.add(g); return g; }), end = len / 2 - 11;
  return t => { const u = -end + (t % 40) / 13 * (end * 2 + 80); cars.forEach((c, i) => { const p = u - i * 19.6; c.visible = p > -end - 1 && p < end + 1; c.position.x = p; }); };
}

// Two shapes of tree, made of lumps of leaves.
function trees() {
  return [0, 1].map(kind => { const parts = []; for (let i = 0; i < 15; i++) { const a = i * 2.4, r = i ? .75 + rnd() * .55 : 0, y = 3.3 + rnd() * 2 + (i ? 0 : .7), g = new THREE.SphereGeometry(.95 + rnd() * .5, 14, 10), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const s = 1 + .13 * Math.sin(p.getX(k) * 5.1 + p.getY(k) * 6.3 + i) * Math.cos(p.getZ(k) * 5.6 - i) + .05 * Math.sin(p.getX(k) * 17 + i) * Math.sin(p.getY(k) * 15) * Math.cos(p.getZ(k) * 16); p.setXYZ(k, p.getX(k) * s, p.getY(k) * s * .82, p.getZ(k) * s); } g.translate(Math.cos(a) * r * 1.2, y, Math.sin(a) * r * 1.2); g.computeVertexNormals(); parts.push(tint(plain(g), new THREE.Color().setHSL(.29 + rnd() * .05, .42, kind ? .3 + (y - 3) * .03 : .24 + (y - 3) * .03))); }
    return { leaf: mergeGeometries(parts), trunk: mergeGeometries([plain(new THREE.CylinderGeometry(.11, .19, 3.6, 8).translate(0, 1.8, 0)), plain(new THREE.CylinderGeometry(.05, .09, 1.5, 6).rotateZ(.7).translate(-.45, 3.2, 0)), plain(new THREE.CylinderGeometry(.05, .09, 1.5, 6).rotateX(.7).translate(0, 3.2, .45))]) }; });
}

// A park across the road from the office, so the view of the office stays open.
function park(city) {
  const [x0, x1, , z1] = PARK, z0 = 10.8, cx = (x0 + x1) / 2, lam = (color, more) => new THREE.MeshLambertMaterial({ color, ...more }), add = (g, m) => { const o = new THREE.Mesh(g, m); city.add(o); return o; }, w = x1 - x0 - 4, d = z1 - z0;
  add(flat(w, d, cx, .26, z0 + d / 2, 9), lam('#ffffff', { map: grain('#3d6f3c', .16) })); const paths = [flat(4, d, -39, .29, z0 + d / 2, 3), flat(w, 3, cx, .285, 30, 3), flat(w, 3, cx, .285, 62, 3)]; add(mergeGeometries(paths), lam('#c9c3b4', { map: grain('#a29c8e', .1) }));
  const ring = new THREE.RingGeometry(8.4, 9.6, 56).rotateX(-Math.PI / 2).scale(1.25, 1, .8).translate(-62, .31, 21), pond = new THREE.CircleGeometry(8.5, 56).rotateX(-Math.PI / 2).scale(1.25, 1, .8).translate(-62, .3, 21); add(ring, lam('#8f8b80')); add(pond, new THREE.MeshStandardMaterial({ color: '#2a6f98', emissive: '#12405f', emissiveIntensity: .6, roughness: .08, metalness: .3 }));
  // a ball court and three small stalls
  add(new THREE.PlaneGeometry(15, 9).rotateX(-Math.PI / 2).translate(-19, .3, 21), lam('#a5523f')); const L = []; for (const k of [-1, 1]) L.push(block(14, .02, .12, -19, .32, 21 + k * 4, '#fff'), block(.12, .02, 8, -19 + k * 7, .32, 21, '#fff'), block(.1, 2.6, .1, -19 + k * 7.4, 1.6, 21, '#2a3142'), block(.08, .9, 1.4, -19 + k * 7.2, 2.7, 21, '#f2f4f8')); L.push(block(.12, .02, 8, -19, .32, 21, '#fff'));
  for (const [x, c] of [[-50, '#ff7a3a'], [-45.6, '#3fa9ff'], [-32.6, '#ffb52e'], [-28.2, '#38d996']]) { L.push(block(3, 1, 1.4, x, .8, 33.6, '#8a6a4c'), block(3.4, .12, 2.6, x, 2.7, 33.8, c)); for (const a of [-1, 1]) for (const b of [-1, 1]) L.push(block(.07, 2.5, .07, x + a * 1.5, 1.45, 33.8 + b * 1.1, '#2a3142')); }
  for (const z of [15, 24, 38, 50]) for (const k of [-1, 1]) { const x = -39 + k * 3; L.push(block(.5, .08, 1.8, x, .72, z, '#9a6b3f'), block(.08, .5, 1.8, x + k * .24, 1, z, '#9a6b3f'), block(.4, .45, .08, x, .45, z - .7, '#23272f'), block(.4, .45, .08, x, .45, z + .7, '#23272f')); }
  add(join(L), lam('#ffffff', { vertexColors: true }));
  const spots = []; for (let i = 0; i < 400 && spots.length < 64; i++) { const x = x0 + 5 + rnd() * (w - 6), z = 13 + rnd() * 112; if (Math.abs(x + 39) < 4.6 || Math.abs(z - 30) < 6 || Math.abs(z - 62) < 3 || Math.abs(z - railZ(x)) < 6 || (Math.abs(x + 62) < 13 && Math.abs(z - 21) < 9.4) || (Math.abs(x + 19) < 9.5 && Math.abs(z - 21) < 6.5) || spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 5.5)) continue; spots.push([x, z, .7 + rnd() * .5]); } return spots;
}

/* ---------- the garden between the office and the road (in the office's own coordinates) ---------- */
function garden(glowTex) {
  const g = new THREE.Group(), lam = (c, more) => new THREE.MeshLambertMaterial({ color: c, ...more }), add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; }, tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#3f7a3f'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { x.fillStyle = `hsl(${100 + rnd() * 30} ${35 + rnd() * 20}% ${22 + rnd() * 22}%)`; x.fillRect(rnd() * 256, rnd() * 256, 1.5, 4); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(18, 8); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })();
  add(new THREE.BoxGeometry(49, .1, 20.4), lam('#ffffff', { map: tex }), 0, -.18, 13.2); const stone = lam('#b9b3a6'), edge = lam('#8d8a84');
  add(new THREE.BoxGeometry(4.2, .06, 21), stone, .2, -.13, 13.6); add(new THREE.CylinderGeometry(5, 5, .06, 56), stone, .2, -.128, 12.5); for (const x of [-10.5, 10.9]) add(new THREE.BoxGeometry(17, .05, 1.5), stone, x, -.13, 12.5);
  // fountain
  add(new THREE.CylinderGeometry(2.15, 2.25, .55, 48, 1, true), edge, .2, .15, 12.5); add(new THREE.TorusGeometry(2.14, .12, 10, 48).rotateX(Math.PI / 2), stone, .2, .43, 12.5); const water = new THREE.MeshStandardMaterial({ color: '#2f86b8', emissive: '#1b6fa8', emissiveIntensity: .7, roughness: .08, metalness: .2 }); add(new THREE.CircleGeometry(2.1, 48).rotateX(-Math.PI / 2), water, .2, .33, 12.5); add(new THREE.CylinderGeometry(.13, .3, 1.1, 16), stone, .2, .7, 12.5); add(new THREE.CylinderGeometry(.85, .3, .2, 32), stone, .2, 1.2, 12.5);
  const N = 420, drops = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), seeds = Array.from({ length: N }, () => [rnd() * 6.283, rnd(), .75 + rnd() * .5]); drops.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const spray = new THREE.Points(drops, new THREE.PointsMaterial({ color: '#cfeeff', size: .06, transparent: true, opacity: .8, depthWrite: false })); spray.position.set(.2, 1.3, 12.5); spray.frustumCulled = false; g.add(spray);
  // hedges by the road, flower beds along the path
  const hedge = lam('#2f6136'), hedges = []; for (const [w, d, x, z] of [[21.5, .8, -13.2, 22.7], [21.5, .8, 13.6, 22.7], [.8, 17, -24, 14], [.8, 17, 24, 14]]) hedges.push(new THREE.BoxGeometry(w, .85, d, Math.ceil(w * 2), 2, Math.ceil(d * 2)).translate(x, .28, z)); const H = join(hedges), hp = H.attributes.position; for (let i = 0; i < hp.count; i++) { const k = Math.sin(hp.getX(i) * 12.9 + hp.getY(i) * 78 + hp.getZ(i) * 37.7) * .06; hp.setXYZ(i, hp.getX(i) + k, hp.getY(i) + k, hp.getZ(i) - k); } H.computeVertexNormals(); add(H, hedge);
  const F = [], soil = lam('#3a2a20'); for (const k of [-1, 1]) for (const [z, d] of [[5.4, 3.2], [19.6, 3.2]]) { add(new THREE.BoxGeometry(1.2, .14, d), soil, .2 + k * 3, -.1, z); for (let i = 0; i < 46; i++) F.push([.2 + k * 3 + (rnd() - .5), z + (rnd() - .5) * (d - .2)]); } for (const x of [-10, 10.4]) { add(new THREE.CylinderGeometry(1.7, 1.7, .14, 32), soil, x, -.1, 7.6); for (let i = 0; i < 60; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 1.55; F.push([x + Math.cos(a) * r, 7.6 + Math.sin(a) * r]); } }
  const bloom = instanced(new THREE.IcosahedronGeometry(.085, 0).translate(0, .36, 0), lam('#ffffff', { emissive: '#1c1420' }), F.length), stem = instanced(new THREE.ConeGeometry(.09, .34, 5).translate(0, .15, 0), lam('#3c7a40'), F.length); F.forEach(([x, z], i) => { const k = .8 + rnd() * .6; for (const o of [bloom, stem]) set(o, i, x, -.05, z, i, new THREE.Vector3(k, k, k)); bloom.setColorAt(i, new THREE.Color(pick(['#ff7fae', '#ffffff', '#c58bff', '#ff5d6c', '#ffc2dc']))); }); g.add(stem, bloom);
  const wood = lam('#9a6b3f'), iron = lam('#23272f'); for (const [x, z, r] of [[-4.3, 10, .9], [4.7, 10, -.9], [-4.3, 15, 2.2], [4.7, 15, -2.2]]) { const b = new THREE.Group(); b.add(new THREE.Mesh(join([block(1.7, .06, .45, 0, .45, 0, '#fff'), block(1.7, .4, .05, 0, .78, -.24, '#fff')]), wood), new THREE.Mesh(join([block(.06, .45, .42, -.7, .22, 0, '#fff'), block(.06, .45, .42, .7, .22, 0, '#fff')]), iron)); b.position.set(x, -.1, z); b.rotation.y = r; g.add(b); }
  const P = []; for (const z of [4.6, 8, 17, 21]) P.push([-2.2, z], [2.6, z]); for (const x of [-17, -8, 8.4, 17.4]) P.push([x, 11.4]); const post = instanced(new THREE.CylinderGeometry(.05, .06, .75, 10).translate(0, .37, 0), iron, P.length), cap = instanced(new THREE.CylinderGeometry(.075, .075, .14, 12).translate(0, .8, 0), new THREE.MeshBasicMaterial({ color: '#ffe0a8', toneMapped: false }), P.length), pool = instanced(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: .42, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffc985' }), P.length); P.forEach(([x, z], i) => { set(post, i, x, -.12, z, 0); set(cap, i, x, -.12, z, 0); set(pool, i, x, -.06, z, 0); }); g.add(post, cap, pool);
  return { group: g, tick(t) { for (let i = 0; i < N; i++) { const [a, o, v] = seeds[i], u = (t * .62 + o) % 1, up = i % 3 === 0, r = up ? u * .7 * v : .8 + u * .55, y = up ? u * 3.6 * v - u * u * 3.6 * v : -u * u * .95; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = y; pos[i * 3 + 2] = Math.sin(a) * r; } drops.attributes.position.needsUpdate = true; } };
}

export async function buildCity(scene, small) {
  const city = new THREE.Group(); city.position.set(...PLOT); streets(city); houses(city, small); const lamps = signals(city);
  // trees: on the pavements, and a small park around the office
  const spots = park(city); for (let x = -106; x < 200; x += 13) for (const z of [-21.1, 9.7]) if (!(x > -62 && x < 18) && !(x > 140 && x < 170)) spots.push([x + rnd() * 2, z, .8 + rnd() * .3]); for (let z = 34; z < 104; z += 14) spots.push([-11.6, z, .9], [8.2, z, .9]); for (let z = -100; z < -56; z += 13) spots.push([8, z, .9]);
  for (let x = -62; x < -15; x += 6.5) spots.push([x + rnd() * 2, -61 + rnd() * 3, .9 + rnd() * .3]);
  for (let i = 0; i < 6; i++) spots.push([-61.8 + rnd(), -48 + i * 5, .8 + rnd() * .3], [-16.4 + rnd() * .8, -48 + i * 4.6, .75 + rnd() * .3]);
  const move0 = traffic(city), T = trees(), bark = new THREE.MeshLambertMaterial({ color: '#54402f' }); const plant = (spots, leafM, into, y) => T.forEach((tree, k) => { const own = spots.filter((_, i) => i % 2 === k); for (const [g, m] of [[tree.leaf, leafM], [tree.trunk, bark]]) { const o = instanced(g, m, own.length); own.forEach(([x, z, s], i) => set(o, i, x, y, z, i * 2.4, new THREE.Vector3(s, s * (.92 + (i % 5) * .05), s))); into.add(o); } }); plant(spots, new THREE.MeshLambertMaterial({ vertexColors: true }), city, .2);
  const yard = garden(move0.glowTex); plant([[-9.5, 19, .5], [9.9, 19, .52], [-15.5, 13.5, .56], [15.9, 13.5, .54], [-20, 19.5, .6], [20.4, 19.5, .58]], new THREE.MeshLambertMaterial({ color: '#f3a9c4', emissive: '#3a1626' }), yard.group, -.14); scene.add(yard.group);
  // street lamps with a pool of light under each
  const move = move0, L = []; for (let x = -118; x < 206; x += 17) for (const [z, k] of [[-18.95, 1], [7.3, -1]]) if (Math.abs(x + 1.8) > 14 && !(x > -60 && x < -18 && k > 0) && Math.abs(x - 155) > 9) L.push([x, z, k > 0 ? 0 : Math.PI]); for (let z = 30; z < 124; z += 17) L.push([-10.2, z, Math.PI / 2], [6.6, z, -Math.PI / 2]); for (let z = -45; z > -138; z -= 17) L.push([-10.2, z, Math.PI / 2], [6.6, z, -Math.PI / 2]);
  const pole = instanced(join([tint(new THREE.CylinderGeometry(.06, .09, 6.4, 8).translate(0, 3.2, 0), '#2a3142'), block(.09, .08, 1.7, 0, 6.4, .8, '#2a3142')]), new THREE.MeshLambertMaterial({ vertexColors: true }), L.length), bulb = instanced(new THREE.BoxGeometry(.26, .06, .8).translate(0, 6.33, 1.35), new THREE.MeshBasicMaterial({ color: '#ffe3b0', toneMapped: false }), L.length), pool = instanced(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(0, .24, 1.6), new THREE.MeshBasicMaterial({ map: move.glowTex, transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffc985' }), L.length); L.forEach(([x, z, r], i) => { for (const o of [pole, bulb, pool]) set(o, i, x, .15, z, r); }); city.add(pole, bulb, pool);
  // the rest of the town, far away
  const far = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#1a2136' })); far.position.set(38, -.55, 0); city.add(far);
  const N = 420, ring = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), litWindows(new THREE.MeshLambertMaterial({ color: '#2a3452' }), .3, 3.2, 3.6, .75), N); for (let i = 0; i < N; i++) { let x, z; do { x = 38 + (rnd() - .5) * 1000; z = -6 + (rnd() - .5) * 900; } while (x > -150 && x < 228 && z > -150 && z < 140); x = Math.round(x / 34) * 34 + rnd() * 6; z = Math.round(z / 34) * 34 + rnd() * 6; const h = 12 + rnd() ** 3 * 95; set(ring, i, x, -.5, z, 0, new THREE.Vector3(16 + rnd() * 11, h, 16 + rnd() * 11)); } city.add(ring);
  { const tower = new THREE.Group(), red = new THREE.MeshBasicMaterial({ color: '#ff7a3a', wireframe: true }), core = new THREE.MeshBasicMaterial({ color: '#ffb067' }); let y = 0; for (const [a, b, h, s] of [[24, 13, 34, 5], [13, 7, 34, 6], [7, 3.4, 40, 8], [3.4, 1.4, 34, 9]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(b, a, h, 4, s, true), red); m.position.y = y + h / 2; tower.add(m); y += h; } for (const [h, w] of [[70, 17], [110, 8]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4, w), core); m.position.y = h; tower.add(m); } const mast = new THREE.Mesh(new THREE.CylinderGeometry(.3, .8, 24, 6), core); mast.position.y = y + 12; tower.add(mast); tower.position.set(-190, 0, -230); tower.rotation.y = .5; city.add(tower); }
  const people = crowd(city, small ? 36 : 90), rail = train(city); scene.add(city); let clock = 30; for (let i = 0; i < 240; i++) move.tick(.1, clock += .1);
  return { group: city, yard: yard.group, cars: move.cars, tick(dt) { clock += dt; move.tick(dt, clock); people(dt, clock); rail(clock); lamps(clock); yard.tick(clock); } };
}
