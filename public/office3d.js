// The ES Studio building: lobby and cafeteria on the ground, two working floors above.
// Staff carry each video between rooms, take the lift between floors and the stairs back up.
import { published, counted } from './details-analyse.js';
import { buildWeather } from './weather3d.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STAGES, FLOW, CONNECTIONS, ASSETS, stageIndex } from './data.js';
import { office } from './engine.js';
import { COLORS, tile } from './icons.js';
import { buildCity } from './city.js';
import * as pages from './desk.js';
import { paint as paintClock } from './clock.js';

const F1 = 3.6, F2 = 7.2, ROOF = 10.8, FRONT = 1.4, LANE = .35; // floor heights, front edge, walking line
export const SPOTS = { // [x, z, floor height]. Upstairs runs left to right, downstairs right to left.
  scout: [-10.5, -4.2, F2], topicGate: [-7, -1.05, F2], research: [-3.5, -4.2, F2], assets: [3.5, -4.2, F2], edit: [10.5, -4.2, F2],
  review: [10.5, -4.2, F1], videoGate: [7, -1.05, F1], publish: [3.5, -4.2, F1], analyse: [-3.5, -4.2, F1], manage: [-10.5, -4.2, F1], tech: [10.5, -4.2, 0],
};
const W = 6.7, D = 5, AGENTS = STAGES.filter(s => !s.gate);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Tall, narrow and very short windows show the room beside a panel instead of the page inside the 3D monitor. Same rule as in styles.css.
export const compact = matchMedia('(max-aspect-ratio:1/1),(max-width:760px),(max-height:520px)');

/* ---------- materials ---------- */
function canvasTex(w, h, paint, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const speckle = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${a * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } };
const planks = canvasTex(1024, 1024, (g, w, h) => { for (let r = 0; r < 8; r++) for (let c = -1; c < 3; c++) { const x = c * 400 + (r % 3) * 133, y = r * 128, l = 58 + rnd() * 9; g.fillStyle = `hsl(${29 + rnd() * 5} 38% ${l}%)`; g.fillRect(x, y, 398, 126);
  for (let i = 0; i < 16; i++) { g.strokeStyle = `hsla(26 40% ${l - 16}% / ${.12 + rnd() * .2})`; g.beginPath(); const yy = y + rnd() * 126; g.moveTo(x, yy); g.bezierCurveTo(x + 130, yy + rnd() * 10 - 5, x + 260, yy + rnd() * 10 - 5, x + 398, yy); g.stroke(); } } }, 7, 1);
const wood = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#B98A5E'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(92,55,25,${.08 + rnd() * .16})`; g.lineWidth = 1 + rnd() * 2; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + rnd() * 22 - 11, 340, y + rnd() * 22 - 11, w, y); g.stroke(); } });
const carpet = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#ddd'; g.fillRect(0, 0, w, h); speckle(g, w, h, 26000, .3); g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256); g.strokeRect(256, 256, 256, 256); }, 4, 3);
const M = {}, std = (color, roughness = .6, metalness = 0, more = {}) => lit(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more }));
// Room lamps. A real point light is worked out in full for every pixel, 12 times over; this adds the same soft light for a fraction of the time.
const LAMPS = 12, lampAt = { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) }, lampRgb = { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) }, lamps = [];
function lit(m) {
  m.onBeforeCompile = p => { p.uniforms.lampAt = lampAt; p.uniforms.lampRgb = lampRgb;
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampP;').replace('#include <project_vertex>', '#include <project_vertex>\nvLampP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLampP; uniform vec4 lampAt[${LAMPS}]; uniform vec3 lampRgb[${LAMPS}];`).replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      { vec3 wn = inverseTransformDirection(normal, viewMatrix); for (int i = 0; i < ${LAMPS}; i++) { vec3 d = lampAt[i].xyz - vLampP; float q = dot(d, d), c = lampAt[i].w; if (q < c * c) { float r = sqrt(q), w = 1. - pow(r / c, 4.); irradiance += lampRgb[i] * max(dot(wn, d) / r, 0.) * w * w / max(pow(r, 1.6), .01); } } }`); };
  m.customProgramCacheKey = () => 'lamps'; return m;
}
function lamp(color, intensity, range, x, y, z) { const l = { c: new THREE.Color(color), intensity, i: lamps.length }; if (l.i >= LAMPS) throw new Error('Raise LAMPS'); lampAt.value[l.i].set(x, y, z, range); lamps.push(l); return l; }
const mat = (color, roughness = .6, metalness = 0) => M[`${color}|${roughness}|${metalness}`] ??= std(color, roughness, metalness);
const OAK = std('#fff', .5, 0, { map: wood }), STEEL = mat('#B9C0CA', .28, .9), BLACK = mat('#1B1E25', .42, .2), WHITE = mat('#F3F5F8', .45), CHAIR = mat('#2A303C', .8), LEAF = mat('#3D7F45', .7), LEAF2 = mat('#5B9B50', .7), POT = mat('#E9E4DC', .5), PAPER = mat('#FBFBF8', .9);
const GLASS = new THREE.MeshStandardMaterial({ color: '#CFE6F5', roughness: .04, metalness: .1, transparent: true, opacity: .16, depthWrite: false });

/* ---------- static builder: everything that never moves is merged by material ---------- */
const bag = new Map(); let mtx = new THREE.Matrix4();
function put(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)).applyMatrix4(mtx);
  (bag.get(material) ?? bag.set(material, []).get(material)).push(g);
}
function at(x, y, z, ry, fn) { const old = mtx; mtx = old.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(); mtx = old; }
const boxGeo = (w, h, d, r = .018) => Math.min(w, h, d) > .065 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, Math.min(w, h, d) / 2.2)) : new THREE.BoxGeometry(w, h, d);
const box = (w, h, d, m, x, y, z, r, ry = 0) => put(boxGeo(w, h, d, r), m, x, y + h / 2, z, 0, ry); // y is the underside
const cyl = (r1, r2, h, m, x, y, z, n = 20) => put(new THREE.CylinderGeometry(r1, r2, h, n), m, x, y + h / 2, z);
const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => put(new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz), m, x, y, z);
function limb(a, b, r, m, r2 = r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), len = dir.length();
  const g = new THREE.CylinderGeometry(r2, r, len, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = A.clone().add(B).multiplyScalar(.5);
  put(g, m, mid.x, mid.y, mid.z); ball(r, m, ...a); ball(r2, m, ...b);
}
function flush(parent) { for (const [m, list] of bag) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = m !== GLASS; mesh.receiveShadow = true; parent.add(mesh); list.forEach(g => g.dispose()); } bag.clear(); }
function moving(fn) { // build a separate object that can be animated
  const saved = new Map(bag), old = mtx; bag.clear(); mtx = new THREE.Matrix4(); fn(); const g = new THREE.Group(); flush(g); mtx = old; saved.forEach((v, k) => bag.set(k, v)); return g;
}

/* ---------- furniture ---------- */
function plant(x, z, s = 1) { at(x, 0, z, rnd() * 6, () => { cyl(.17 * s, .13 * s, .34 * s, POT, 0, 0, 0); cyl(.15 * s, .15 * s, .02, mat('#4A3627', 1), 0, .33 * s, 0);
  for (let i = 0; i < 15; i++) { const a = i * 2.4, r = (.1 + (i % 4) * .075) * s, h = (.62 + (i % 5) * .15) * s; limb([0, .33 * s, 0], [Math.cos(a) * r, h, Math.sin(a) * r], .007 * s, LEAF); put(new THREE.SphereGeometry(.11 * s, 10, 8).scale(.55, .12, 1.35), i % 2 ? LEAF : LEAF2, Math.cos(a) * r * 1.35, h, Math.sin(a) * r * 1.35, .5, -a + Math.PI / 2, 0); } }); }
function chair(tint = CHAIR) { box(.5, .09, .48, tint, 0, .42, .02, .04); put(boxGeo(.46, .56, .07, .035), tint, 0, .86, .29, .12); box(.06, .3, .04, BLACK, 0, .45, .28); cyl(.028, .028, .3, STEEL, 0, .13, .02);
  for (const s of [-1, 1]) { box(.05, .03, .28, BLACK, s * .28, .64, .03); box(.03, .2, .04, BLACK, s * .28, .45, .1); }
  for (let i = 0; i < 5; i++) { const a = i * 1.2566, x = Math.sin(a) * .28, z = .02 + Math.cos(a) * .28; limb([0, .13, .02], [x, .08, z], .02, STEEL); ball(.035, BLACK, x, .037, z); } }
const books = (x, y, z, w, depth = .2) => { const cs = ['#B4413C', '#2E5F9E', '#E0A33A', '#3E7D62', '#6A4A8C', '#D9D2C3', '#1F2D44', '#C96F3B']; for (let u = 0; u < w - .03;) { const t = .025 + rnd() * .035, h = .2 + rnd() * .1; box(t, h, depth * (.8 + rnd() * .2), mat(cs[Math.floor(rnd() * 8)], .75), x + u + t / 2, y, z, .004); u += t + .002; if (rnd() < .07) u += .1; } };
function shelf(x, z, w, h, rows, fill, ry = 0, wd = OAK) { at(x, 0, z, ry, () => { for (const s of [-1, 1]) box(.04, h, .34, wd, s * w / 2, 0, 0); box(w, h, .02, wd, 0, 0, -.16); for (let i = 0; i <= rows; i++) { const y = .06 + i * (h - .1) / rows; box(w, .035, .34, wd, 0, y, 0); if (i < rows) fill(i, y + .036, (h - .1) / rows); } }); }
const mug = (x, y, z, c) => { cyl(.038, .034, .09, mat(c, .35), x, y, z); put(new THREE.TorusGeometry(.025, .007, 8, 14), mat(c, .35), x + .045, y + .045, z); };
function sofa(c) { const m = mat(c, .9); box(1.9, .22, .8, m, 0, .14, 0, .07); box(1.9, .5, .2, m, 0, .28, -.34, .08); for (const s of [-1, 1]) { box(.2, .4, .8, m, s * .95, .14, 0, .08); box(.84, .14, .62, m, s * .43, .34, .06, .06); box(.05, .14, .05, OAK, s * .85, 0, .3); box(.05, .14, .05, OAK, s * .85, 0, -.3); } put(boxGeo(.38, .38, .12, .06), mat('#F2B63D', .9), -.6, .62, -.14, -.3, .2); }
function lampDesk(x, z) { cyl(.07, .08, .02, BLACK, x, .76, z); limb([x, .78, z], [x + .05, 1.05, z - .08], .008, BLACK); limb([x + .05, 1.05, z - .08], [x - .1, 1.2, z + .08], .008, BLACK); put(new THREE.ConeGeometry(.07, .1, 18, 1, true), std('#1B1E25', .4, .2, { side: 2 }), x - .12, 1.17, z + .1); }

// Workstation: the person sits at the origin facing -z, desk in front.
function desk(accent, screens = 1) {
  box(1.8, .04, .78, OAK, 0, .72, -.74, .012); for (const s of [-1, 1]) { box(.05, .7, .05, STEEL, s * .82, .02, -.43); box(.05, .7, .05, STEEL, s * .82, .02, -1.05); box(.06, .025, .74, STEEL, s * .82, 0, -.74); }
  box(1.5, .3, .02, mat(accent, .7), 0, .38, -1.06); at(.6, 0, -.72, 0, () => { box(.4, .56, .52, WHITE, 0, .04, 0); for (let i = 0; i < 3; i++) { box(.36, .16, .012, mat('#E1E5EB', .5), 0, .07 + i * .175, .262); box(.12, .012, .02, STEEL, 0, .19 + i * .175, .272); } });
  box(.44, .016, .14, mat('#E8EBF0', .5), 0, .762, -.5); for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++) box(.026, .008, .024, mat('#FFFFFF', .6), -.192 + c * .032, .777, -.547 + r * .031);
  ball(.03, WHITE, .32, .772, -.48, .9, .55, 1.3); box(.24, .004, .2, BLACK, .34, .76, -.48); mug(-.62, .76, -.6, accent); box(.21, .012, .29, PAPER, -.46, .76, -.52, 0, .25); box(.21, .01, .29, PAPER, -.44, .772, -.53, 0, .1); limb([-.4, .79, -.6], [-.34, .79, -.46], .005, mat('#2B62C9', .4)); box(.075, .01, .15, BLACK, .56, .76, -.5, .01, -.2);
  for (let i = 0; i < screens; i++) { const x = screens === 1 ? 0 : i ? .37 : -.37, ry = screens === 1 ? 0 : i ? -.22 : .22; at(x, 0, -.88, ry, () => { box(screens === 1 ? .86 : .7, .45, .035, BLACK, 0, .93, 0, .012); box(.05, .24, .03, STEEL, 0, .77, -.03); box(.24, .012, .17, STEEL, 0, .76, -.02); }); }
  lampDesk(-.78, -.92);
}

/* ---------- people ---------- */
const LOOK = { h1: ['#6E452D', '#120E0C', '#2E8C80', 'bun'], h2: ['#EBC2A2', '#4A2F1C', '#2E8C80', 'short'], h3: ['#DDAE88', '#2B1B14', '#B8386F', 'short'], h4: ['#F0CDB2', '#7E4E28', '#B8386F', 'long'], h5: ['#8A5638', '#17110E', '#D9822B', 'short'], h6: ['#C58A63', '#261B16', '#D9822B', 'long'], scout: ['#C58A63', '#2B1B14', '#2E8C80', 'short'], research: ['#8A5638', '#17110E', '#B8386F', 'long'], assets: ['#EBC2A2', '#7E4E28', '#D9822B', 'bun'], edit: ['#A8714B', '#1C1512', '#3566C8', 'short'], review: ['#F0CDB2', '#A9ADB6', '#6B4FA8', 'long'], publish: ['#6E452D', '#120E0C', '#C24A3C', 'short'], analyse: ['#DDAE88', '#3E281A', '#2F7D5A', 'bun'], manage: ['#B97F56', '#261B16', '#34435F', 'short'], tech: ['#9C6B48', '#1A1310', '#1583A8', 'bun'],
  guide: ['#D8A27A', '#2A1812', '#2FA39A', 'long'], c0: ['#D9A47C', '#3A2417', '#E9EDF3', 'short'], c1: ['#7A4B30', '#15100D', '#3E8E9B', 'long'], c2: ['#F0C9A8', '#8A5A2E', '#4C5C86', 'bun'], c3: ['#A66E48', '#1D1410', '#B9803B', 'short'], c4: ['#C98F68', '#4A2A18', '#7C8B5A', 'long'], barista: ['#8F5B3C', '#1A120E', '#23262E', 'bun'], desk: ['#E6B893', '#5B3520', '#27365C', 'long'] };
function headOf(id, skin, hair) { const style = LOOK[id][3]; return moving(() => {
    ball(.1, skin, 0, .13, 0, .88, 1.14, .98); ball(.072, skin, 0, .068, -.021, .86, .74, .9); for (const s of [-1, 1]) { ball(.022, skin, s * .088, .12, .01, .5, 1, .8); ball(.0125, WHITE, s * .034, .143, -.088); ball(.0075, BLACK, s * .034, .143, -.098); box(.032, .006, .01, hair, s * .034, .165, -.093); } ball(.015, skin, 0, .112, -.1, .8, 1.2, 1); put(new THREE.TorusGeometry(.021, .0034, 6, 14, Math.PI * .7).rotateZ(Math.PI * .15), mat('#9B4F47', .6), 0, .099, -.0875, Math.PI + .12);
    put(new THREE.SphereGeometry(.109, 24, 16, 0, Math.PI * 2, 0, Math.PI * .56).scale(.93, 1.14, 1.02), hair, 0, .143, .012, .5); if (style === 'long') { ball(.1, hair, 0, .07, .055, .95, 1.45, .55); } if (style === 'bun') ball(.052, hair, 0, .225, .085);
    if (id === 'review' || id === 'manage') for (const s of [-1, 1]) put(new THREE.TorusGeometry(.023, .003, 6, 18), BLACK, s * .034, .142, -.1);
    if (id === 'edit') { put(new THREE.TorusGeometry(.115, .011, 8, 24, Math.PI), BLACK, 0, .13, .01); for (const s of [-1, 1]) cyl(.036, .036, .03, BLACK, s * .108, .1, .01); }
  }); }
// Office clothes: a tailored jacket over a shirt with a tie, or over a blouse
const SUIT = { h1: '#24585F', h2: '#3A4466', h3: '#4A3040', h4: '#5C2F45', h5: '#5A4632', h6: '#6B4A2A', 'scout': '#26385C', 'research': '#6E2C49', 'assets': '#8A5A2B', 'edit': '#2C3E68', 'review': '#4A3B75', 'publish': '#3A3F4A', 'analyse': '#25584A', 'manage': '#1D2536', 'tech': '#1F5468', 'guide': '#1E2C4F', 'c0': '#4A5263', 'c1': '#24585F', 'c2': '#3A4466', 'c3': '#5A4632', 'c4': '#4E5A38', 'desk': '#27365C'};
const BODY = [[0, 0], [.15, .01], [.158, .1], [.148, .2], [.168, .34], [.185, .44], [.15, .52], [.062, .565]];
function patch(m, lo, hi, left, right, off) { // a piece of cloth on the chest; left and right give the angle at each height
  const geo = new THREE.PlaneGeometry(1, 1, 10, 16), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const k = P.getY(i) + .5, y = lo + (hi - lo) * k, a = left(k) + (right(k) - left(k)) * (P.getX(i) + .5), n = BODY.findIndex(q => q[1] >= y), [r0, y0] = BODY[n - 1], [r1, y1] = BODY[n], r = r0 + (r1 - r0) * (y - y0) / (y1 - y0) + off; P.setXYZ(i, Math.sin(-a) * r * 1.08, y, -Math.cos(a) * r * .68); } geo.computeVertexNormals(); put(geo, m, 0, 0, 0);
}
function outfit(id, accent) {
  if (!SUIT[id]) return; const cloth = new THREE.Color(SUIT[id]), lapel = mat('#' + cloth.clone().offsetHSL(0, 0, .055).getHexString(), .7), tie = LOOK[id][3] === 'short', shirt = mat(tie ? '#F3F5F9' : ['#FBF6EE', '#E9EFFA', '#F8E9E6'][id.length % 3], .8), V = k => .035 + k * .62;
  patch(shirt, .15, .545, k => -V(k), V, .004); for (const s of [-1, 1]) patch(lapel, .15, .53, k => s > 0 ? V(k) - .02 : -V(k) - .13 - k * .16, k => s > 0 ? V(k) + .13 + k * .16 : -V(k) + .02, .008);
  if (tie) { const m = mat(accent, .55); patch(m, .17, .5, k => -.1 + k * .045, k => .1 - k * .045, .009); box(.036, .034, .022, m, 0, .5, -.088, .008); } else ball(.0065, mat('#E8D9A8', .25, .8), 0, .47, -.108);
  for (const s of [-1, 1]) put(boxGeo(.07, .022, .016, .006), shirt, s * .034, .545, -.062, s * .35); for (const y of [.09, .13]) ball(.0085, BLACK, .012, y, -.112); patch(mat(tie ? '#F3F5F9' : accent, .7), .345, .372, () => -.86, () => -.62, .008);
}
// A standing person with jointed legs. carry: holds a film case with a screen on it.
function walker(id, carry) {
  const [skinC, hairC, shirtC] = LOOK[id], skin = mat(skinC, .62), hair = mat(hairC, .75), shirt = mat(SUIT[id] || shirtC, SUIT[id] ? .78 : .88), jeans = mat(SUIT[id] && LOOK[id][3] === 'short' ? SUIT[id] : '#1E222C', .85), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const legs = [-1, 1].map(k => { const hip = moving(() => limb([0, 0, 0], [0, -.42, 0], .08, jeans, .06)); hip.position.set(k * .09, .9, 0); const knee = moving(() => { limb([0, 0, 0], [0, -.4, 0], .058, jeans, .045); box(.1, .08, .26, mat('#17140F', .35), 0, -.48, -.05, .035); }); knee.position.y = -.42; hip.add(knee); body.add(hip); return { hip, knee }; });
  const top = moving(() => { put(new THREE.LatheGeometry([[0, -.06], [.15, -.05], [.158, .1], [.146, .2], [.168, .34], [.185, .44], [.15, .52], [.062, .565], [0, .57]].map(q => new THREE.Vector2(...q)), 28).scale(1.08, 1, .68), shirt, 0, 0, 0); cyl(.046, .052, .12, skin, 0, .53, -.01);
    outfit(id, shirtC); if (SUIT[id]) put(new THREE.LatheGeometry([[.182, -.15], [.176, -.06], [.153, .03]].map(q => new THREE.Vector2(...q)), 28).scale(1.08, 1, .72), shirt, 0, 0, 0); if (id === 'guide') { box(.055, .075, .006, PAPER, .06, .2, -.122, .002); box(.055, .018, .007, mat('#2F7BF0', .5), .06, .257, -.122, .002); } if (id === 'barista') box(.28, .42, .02, mat('#A9703F', .9), 0, -.08, -.115, .01); }); top.position.y = .9; body.add(top);
  const head = headOf(id, skin, hair); head.position.y = .6; top.add(head);
  const arms = [-1, 1].map(k => { const a = moving(() => { if (carry) { limb([0, 0, 0], [k * .03, -.24, -.05], .052, shirt, .044); limb([k * .03, -.24, -.05], [-k * .02, -.2, -.29], .04, shirt, .032); ball(.036, skin, -k * .025, -.2, -.32); } else { limb([0, 0, 0], [k * .03, -.25, .02], .052, shirt, .044); limb([k * .03, -.25, .02], [k * .03, -.48, -.05], .04, shirt, .032); ball(.038, skin, k * .03, -.52, -.06, .8, 1.2, .9); } }); a.position.set(k * .2, .45, 0); top.add(a); return a; });
  return { root, body, top, head, arms, legs, phase: Math.random() * 6 };
}
function stride(w, amount, dt) { // amount 0 stands still, 1 walks
  w.phase += dt * 8.200 * amount; w.amt = (w.amt ?? 0) + (Math.min(1, amount) - (w.amt ?? 0)) * Math.min(1, dt * 8); const a = w.amt;
  w.legs.forEach((l, i) => { const p = w.phase + i * Math.PI; l.hip.rotation.x = Math.sin(p) * .52 * a; l.knee.rotation.x = -Math.max(0, Math.cos(p)) * .85 * a; }); w.body.position.y = Math.abs(Math.cos(w.phase)) * .035 * a; w.top.rotation.x = -.05 * a;
  if (!w.carry) w.arms.forEach((m, i) => { m.rotation.x = -Math.sin(w.phase + i * Math.PI) * .5 * a; });
}
function person(id) {
  const [skinC, hairC, shirtC] = LOOK[id], skin = mat(skinC, .62), hair = mat(hairC, .75), shirt = mat(SUIT[id] || shirtC, SUIT[id] ? .78 : .88), jeans = mat(SUIT[id] && LOOK[id][3] === 'short' ? SUIT[id] : '#1E222C', .85), root = new THREE.Group();
  root.add(moving(chair)); const legs = [-1, 1].map(k => { const hip = moving(() => limb([0, 0, 0], [0, -.42, 0], .082, jeans, .062)), knee = moving(() => { limb([0, 0, 0], [0, -.4, 0], .06, jeans, .045); box(.1, .08, .26, mat('#17140F', .35), 0, -.48, -.05, .035); }); knee.position.y = -.42; hip.add(knee); hip.position.x = k * .1; root.add(hip); return { hip, knee }; });
  const top = moving(() => {
    const prof = [[0, 0], [.15, .01], [.158, .1], [.148, .2], [.168, .34], [.185, .44], [.15, .52], [.062, .565], [0, .57]].map(p => new THREE.Vector2(...p));
    put(new THREE.LatheGeometry(prof, 28).scale(1.08, 1, .68), shirt, 0, 0, 0); cyl(.046, .052, .12, skin, 0, .53, -.01); outfit(id, shirtC);
    for (const s of [-1, 1]) limb([s * .195, .46, 0], [s * .245, .22, -.09], .055, shirt, .045);
  }); top.position.y = .54; root.add(top);
  const head = headOf(id, skin, hair); head.position.y = .6; top.add(head);
  const arms = [-1, 1].map(s => { const a = moving(() => { limb([0, 0, 0], [-s * .1, .015, -.28], .038, shirt, .03); ball(.036, skin, -s * .108, .012, -.32, .85, .55, 1.25); for (let f = 0; f < 4; f++) limb([-s * .108 + (f - 1.5) * .016, .01, -.34], [-s * .108 + (f - 1.5) * .018, -.004, -.385], .0075, skin); }); a.position.set(s * .245, .22, -.09); top.add(a); return a; });
  const hem = SUIT[id] ? moving(() => put(new THREE.LatheGeometry([[.182, -.15], [.176, -.06], [.153, .03]].map(q => new THREE.Vector2(...q)), 28).scale(1.08, 1, .72), shirt, 0, 0, 0)) : null; if (hem) top.add(hem);
  const pose = up => { // 0 sits, 1 stands. The feet stay where they are, so the body comes forward out of the chair.
    const a = (1 - up) * Math.PI / 2, long = 1 + .17 * (1 - up), y = .48 * long + .42 * Math.cos(a), z = -.38 + .42 * Math.sin(a); legs.forEach(({ hip, knee }) => { hip.position.y = y; hip.position.z = z; hip.rotation.x = a; knee.rotation.x = -a; knee.scale.y = long; }); top.position.set(0, y - .02 * (1 - up), z - .04 * (1 - up)); if (hem) { hem.visible = up > .35; hem.scale.y = Math.max(.05, (up - .35) / .65); }
  }; pose(0); return { root, top, head, arms, pose };
}

/* ---------- live screens ---------- */
const screens = {};
function makeScreen(id) { const c = document.createElement('canvas'); c.width = 768; c.height = 432; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return screens[id] = { c, t, m: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }) }; }
const FONT = '-apple-system,BlinkMacSystemFont,Inter,sans-serif';
const fit = (g, s, w) => { let n = s.length, out = s; while (n > 3 && g.measureText(out).width > w) out = s.slice(0, --n).trimEnd() + '…'; return out; };
const paint = (s, time) => { const { c, t } = screens[s.id]; pages.draw(c, s.id, time); t.needsUpdate = true; };

/* ---------- scene ---------- */
let dragging = false, el, renderer, scene, camera, controls, sun, onPick, fly = null, mode = 'home', focusId = null, followId = null, seen = true, last = 0, screenT = 0;
const rooms = {}, gates = {}, carts = {}, hits = [], labels = {}, spinners = [], bars3d = [], leds = [];
const panel = (id, w, h, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screens[id].m); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); return m; };

const town = new THREE.Scene();
let city = null, clock = null, weather = null, air = null;
export const airState = () => air?.state();
export function setWeather(w) { weather = w; air?.set(w, !saving); if (clock) clock.last = -1; }
const lift = { x: 15.75, y: F2, door: 0, owner: null }, extras = [];
const CONCRETE = mat('#C9CED6', .9), WALL = mat('#F1F2F4', .88), DARK = mat('#2A3142', .6, .3), STONE = mat('#8B93A3', .9);
const ceilingM = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#FFF1DA', emissiveIntensity: 1.500 });
const signTex = (text, w, h, size, bg, fg, sub) => canvasTex(w, h, g => { if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.font = `800 ${size}px ${FONT}`; g.fillText(text, w / 2, h * (sub ? .48 : .5) + size * .35); if (sub) { g.font = `500 ${size * .34}px ${FONT}`; g.fillText(sub, w / 2, h * .82); } });
const sign = (t, w, h, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); };
const cafeChair = (x, z, ry, c = '#D9822B') => at(x, 0, z, ry, () => { box(.42, .05, .42, mat(c, .6), 0, .44, 0, .03); put(boxGeo(.42, .4, .05, .02), mat(c, .6), 0, .72, .2, .12); for (const a of [-1, 1]) for (const b of [-1, 1]) limb([a * .17, .44, b * .17], [a * .2, 0, b * .2], .013, BLACK); });
const roundTable = (x, z) => { cyl(.42, .42, .035, OAK, x, .72, z, 36); cyl(.035, .035, .72, BLACK, x, 0, z); cyl(.26, .28, .025, BLACK, x, 0, z, 28); };
const seated = (id, x, y, z, ry) => { const p = person(id); p.root.position.set(x, y, z); p.root.rotation.y = ry; scene.add(p.root); extras.push({ p, seat: true, n: extras.length }); };
const standing = (id, x, y, z, ry) => { // id: who the tour guide can talk to
  const p = walker(id, false); p.root.position.set(x, y, z); p.root.rotation.y = ry; scene.add(p.root); extras.push({ p, id, n: extras.length }); };
const strolling = (id, y, pts, speed) => { const p = walker(id, false); p.root.position.set(pts[0][0], y, pts[0][1]); scene.add(p.root); extras.push({ p, pts, y, speed, i: 1, rest: 0, n: extras.length }); };

function shell() {
  const X = 14.35, floorM = std('#fff', .42, 0, { map: planks }); planks.repeat.set(9, 2.600);
  // floors: a slab, oak on top, a lit edge at the front
  for (const y of [0, F1, F2]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(X * 2, 8.2), y ? floorM : std('#C9CDD4', .22, .05, { map: canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#EDEFF2'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, .12); g.strokeStyle = '#B7BDC7'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }, 24, 7) })); o.rotation.x = -Math.PI / 2; o.position.set(0, y + .004, -2.75); o.receiveShadow = true; scene.add(o); }
  for (const y of [F1, F2, ROOF]) { box(X * 2, .28, 8.3, CONCRETE, 0, y - .29, -2.75, .02); box(X * 2 + 5.6, .3, .1, DARK, 0, y - .3, FRONT + .04, .02); for (let i = 0; i < 8; i++) { const p = new THREE.Mesh(boxGeo(1.300, .03, .16, .01), ceilingM); p.position.set(-12.2 + i * 3.480, y - .31, .2); scene.add(p); }
    box(2.750, .28, 3.5, CONCRETE, -15.75, y - .29, -5.15, .02); box(2.750, .28, .85, CONCRETE, -15.75, y - .29, .98, .02); if (y === ROOF) { box(2.750, .28, 4.6, CONCRETE, -15.75, y - .29, -1.5, .02); box(2.9, .28, 8.3, CONCRETE, 15.75, y - .29, -2.75, .02); } }
  // outer walls with windows at the back and sides
  for (const y of [0, F1, F2]) { box(X * 2 + 5.8, 3.32, .2, WALL, 0, y, -6.95, .01); for (const x of [-17.2, 17.2]) { box(.2, 3.32, 3.2, WALL, x, y, -5.3, .01); box(.2, .95, 5, WALL, x, y, -1.15, .01); box(.05, 2.35, 5, GLASS, x, y + .95, -1.15); for (const z of [-3.6, -1.95, -.3, 1.300]) box(.12, 2.37, .07, DARK, x, y + .95, z); }
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.7), new THREE.MeshBasicMaterial({ color: ['#F6D9A0', '#8FB4DE', '#F2CE8C'][i % 3] })); m.position.set(-14 + i * 3.5, y + 1.8, -7.07); m.rotation.y = Math.PI; scene.add(m); }
    if (y) { box(X * 2 + 5.6, .95, .025, GLASS, 0, y + .05, FRONT - .02); box(X * 2 + 5.6, .045, .06, STEEL, 0, y + 1, FRONT - .02, .01); for (let i = 0; i < 15; i++) box(.035, 1, .035, STEEL, -16.8 + i * 2.4, y, FRONT - .02); } }
  // glass walls between rooms
  for (const y of [F1, F2]) for (const x of [-14.2, -7, 0, 7, 14.2]) { box(.03, 2.6, 4.9, GLASS, x, y + .05, -4.25); for (const h of [0, 2.65]) box(.05, .05, 4.95, BLACK, x, y + h, -4.25); for (const z of [-1.8, -3.4, -5]) box(.05, 2.65, .05, BLACK, x, y, z); }
  // columns on the front line
  for (const y of [0, F1, F2]) for (const x of [-14.35, 14.35]) box(.2, 3.32, .2, CONCRETE, x, y, 1.270, .02); // beside the railing, so the way to the stairs stays wide
  // stairs: two flights and a landing on every floor
  for (const y of [0, F1]) { for (let i = 0; i < 12; i++) { const h = (i + 1) * .15; box(1.200, .06, .27, OAK, -15.05, y + h - .06, .47 - i * .235, .01); box(1.200, .06, .27, OAK, -16.4, y + 1.8 + h - .06, -2.1 + i * .235, .01); } box(2.65, .12, 1.150, CONCRETE, -15.72, y + 1.68, -2.8, .02);
    for (const [x, a, b, h0] of [[-14.45, .55, -2.2, 0], [-15.72, .55, -2.2, 0], [-15.76, -2.2, .55, 1.8], [-17.02, -2.2, .55, 1.8]]) { limb([x, y + h0 + .95, a], [x, y + h0 + 2.75, b], .022, STEEL); limb([x, y + h0 + .05, a], [x, y + h0 + 1.750, b], .035, DARK); for (let i = 0; i < 5; i++) { const t = i / 4, z = a + (b - a) * t; limb([x, y + h0 + 1.8 * t, z], [x, y + h0 + .95 + 1.8 * t, z], .01, STEEL); } } }
  // lift shaft: steel frame and glass
  for (const x of [14.75, 16.8]) for (const z of [-.75, 1.350]) box(.09, ROOF + 1, .09, STEEL, x, 0, z, .01); for (const y of [0, F1, F2, ROOF]) { box(2.1, .1, .1, STEEL, 15.78, y - .1, 1.350); box(2.1, .1, .1, STEEL, 15.78, y - .1, -.75); } box(.03, ROOF, 2.05, GLASS, 16.8, 0, .3); box(2, ROOF, .03, GLASS, 15.78, 0, 1.350); box(2.750, ROOF, .15, CONCRETE, 15.75, 0, -.95, .01);
  for (const y of [0, F1, F2]) { box(.05, .3, .16, BLACK, 14.6, y + 1.1, -.72); ball(.03, std('#4C95FF', .3, 0, { emissive: '#4C95FF', emissiveIntensity: 2 }), 14.56, y + 1.300, -.72); sign(signTex(y === 0 ? 'G' : y === F1 ? '1' : '2', 128, 128, 90, '#141B2D', '#fff'), .4, .4, 15.75, y + 2.95, 1.390); }
  const cabin = moving(() => { box(1.850, .08, 1.850, DARK, 0, -.06, .3, .01); box(1.850, .1, 1.850, STEEL, 0, 2.45, .3, .01); box(1.850, 2.45, .04, STEEL, 0, 0, -.6); for (const z of [-.55, 1.150]) box(.05, 2.45, .05, STEEL, .88, 0, z); limb([-.7, 1, -.5], [.7, 1, -.5], .018, STEEL); }); scene.add(cabin);
  const glow = new THREE.Mesh(boxGeo(1.300, .02, 1.300, .008), ceilingM); glow.position.set(0, 2.44, .3); cabin.add(glow); lift.cabin = cabin;
  lift.doors = [F2, F1, 0].map(y => [-1, 1].map(k => { const d = new THREE.Mesh(boxGeo(.045, 2.35, .92, .01), std('#A9B4C4', .3, .8)); d.position.set(14.72, y + 1.18, .3 + k * .47); scene.add(d); return { d, k, y }; }));
  // roof: sign, plant room, solar panels, garden
  at(0, ROOF, 0, 0, () => { for (const z of [FRONT, -6.95]) box(34.6, .55, .16, WALL, 0, 0, z, .01); for (const x of [-17.2, 17.2]) box(.16, .55, 8.3, WALL, x, 0, -2.75, .01); box(3, 1.900, 3, WALL, 15.4, 0, -4.8, .02); for (let i = 0; i < 3; i++) { box(1.200, .9, 1, mat('#AEB6C2', .5, .5), 9 + i * 1.500, 0, -5.4, .03); put(new THREE.CylinderGeometry(.38, .38, .06, 24), DARK, 9 + i * 1.500, .92, -5.4); }
    for (let i = 0; i < 5; i++) { put(boxGeo(1.700, .05, 1.100, .01), std('#1A2C5E', .2, .5), -12.5 + i * 2, .62, -4.8, .45); box(.05, .5, .05, STEEL, -12.5 + i * 2, 0, -5.1); } for (const x of [-3.7, 3.7]) box(.1, 1.500, .1, STEEL, x, 0, .6); box(8.4, .1, .1, STEEL, 0, .55, .55); });
  sign(signTex('ES Studio', 1536, 320, 250, null, '#FFFFFF'), 8.200, 1.700, 0, ROOF + 1.500, .72);

  ground();
  // the pavement in front; the city itself is in city.js
  box(44, .1, 5, mat('#7F8797', .95), 0, -.14, 1.200, .02); box(35, .12, 9, STONE, 0, -.13, -2.75, .02);
  // the big clock beside the entrance, readable from both sides
  { const c = document.createElement('canvas'); c.width = 640; c.height = 1200; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; clock = { c, tex, last: -1 }; at(3.9, 0, 2.900, 0, () => { box(2.1, .22, .7, STONE, 0, -.1, 0, .04); box(1.94, 3.5, .3, DARK, 0, .1, 0, .06); });
    for (const k of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.800, 3.375), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); m.position.set(3.9, 1.850, 2.900 + k * .156); m.rotation.y = k > 0 ? 0 : Math.PI; scene.add(m); } const hit = new THREE.Mesh(new THREE.BoxGeometry(2, 3.6, .5), new THREE.MeshBasicMaterial()); hit.position.set(3.9, 1.8, 2.900); hit.visible = false; hit.userData.id = 'clock'; scene.add(hit); hits.push(hit); }
  for (const x of [-12, 12]) at(x, 0, 4.400, 0, () => { cyl(.05, .07, 3.6, DARK, 0, -.1, 0); limb([0, 3.5, 0], [0, 3.65, -.7], .035, DARK); ball(.13, std('#fff', .5, 0, { emissive: '#FFD9A0', emissiveIntensity: 3 }), 0, 3.6, -.75, 1.500, .5, 1); });
}

function ground() { // reception in the middle, cafeteria on the left, meeting room on the right
  for (const [x, c, i] of [[-9.4, '#FFDDB0', 16], [-1, '#FFEFD9', 13], [4.8, '#FFEFD9', 9]]) { lamp(c, i, 11, x, 2.8, -2); }
  box(6, 3.2, .06, mat('#22304F', .8), .2, 0, -6.8); sign(signTex('ES Studio', 1024, 320, 170, null, '#fff', 'Ideas in. Videos out.'), 4.200, 1.300, .2, 2.1, -6.74);
  at(.2, 0, -4.8, 0, () => { box(3.2, 1.05, .7, OAK, 0, 0, 0, .04); box(3.4, .06, .85, WHITE, 0, 1.05, 0, .02); box(3, .04, .02, std('#fff', .4, 0, { emissive: '#7FB4FF', emissiveIntensity: 1.500 }), 0, .15, .36); box(.55, .34, .03, BLACK, -.6, 1.2, -.1, .01); box(.06, .1, .06, STEEL, -.6, 1.1, -.12); mug(.5, 1.11, .1, '#E0A33A'); }); standing('desk', .3, 0, -5.55, Math.PI);
  box(4.400, .015, 3, mat('#5C6E97', .98), .2, .004, -1.900, .003); at(1.700, 0, -1.900, -Math.PI / 2, () => sofa('#5E7AA6')); for (const k of [-.7, .7]) box(.05, .9, .35, BLACK, -1.500, 0, -1.900 + k); board(o => scene.add(o), 1.900, 1.070, -1.500, 1.400, -1.900, () => office.results[0]?.id, (g, w, h) => { const r = office.results[0]; g.fillStyle = '#1B3F8F'; g.fillRect(0, 0, w, h); line(g, 'Latest video', 36, 70, 32, '#BBD6FF'); line(g, r?.title || '', 36, 150, 42, '#fff', w - 72, 800); line(g, r ? `${(r.yt + r.ig).toLocaleString('en')} views` : '', 36, 220, 34, '#fff'); g.fillStyle = '#ffffff40'; g.fillRect(36, h - 60, w - 72, 12); g.fillStyle = '#fff'; g.fillRect(36, h - 60, (w - 72) * .6, 12); }, Math.PI / 2);
  for (const k of [-1, 1]) { box(.05, 2.7, .08, DARK, k * 1.500 + .2, 0, FRONT); box(.5, .95, .16, STEEL, k * .9 + .2, 0, .5, .03); } box(3.1, .12, .1, DARK, .2, 2.7, FRONT); box(2.4, .012, 1, mat('#2C3448', 1), .2, .004, 2.300, .003);
  // cafeteria
  const tile2 = mat('#E9DFD0', .5); box(9.6, 3.2, .05, mat('#39584E', .85), -9.2, 0, -6.82); box(9.6, 1.200, .03, tile2, -9.2, .95, -6.78); sign(signTex('Cafeteria', 768, 192, 118, null, '#FFF1D6'), 2.400, .6, -12.4, 2.75, -6.77);
  at(-9, 0, -5.6, 0, () => { box(6.4, .98, .75, mat('#5B4636', .7), 0, 0, 0, .03); box(6.6, .06, .9, WHITE, 0, .98, 0, .02); box(6.4, .92, .55, WHITE, 0, 0, -.93, .02); box(6.4, .04, .6, OAK, 0, .92, -.93, .01); for (let i = 0; i < 20; i++) box(.035, .85, .02, OAK, -3.1 + i * .325, .06, .385);
    at(-2.2, .96, -.93, 0, () => { box(.75, .42, .45, STEEL, 0, 0, 0, .03); box(.7, .1, .4, BLACK, 0, .44, 0, .02); for (const k of [-.18, .18]) { cyl(.03, .03, .08, BLACK, k, .2, .24); limb([k, .22, .26], [k, .2, .4], .012, BLACK); } for (let i = 0; i < 5; i++) mug(-.26 + i * .12, .54, 0, '#FFFFFF'); }); at(-1.3, .96, -.93, 0, () => { box(.22, .36, .24, BLACK, 0, 0, 0, .02); put(new THREE.CylinderGeometry(.12, .06, .2, 18), GLASS, 0, .46, 0); });
    at(.6, 1.04, 0, 0, () => { box(1.500, .03, .5, OAK, 0, 0, 0); box(1.500, .34, .02, GLASS, 0, .03, .24); box(1.500, .02, .5, GLASS, 0, .37, 0); for (let i = 0; i < 6; i++) i % 2 ? put(new THREE.TorusGeometry(.065, .032, 10, 20), mat(['#D98A4B', '#8A4E2C', '#E9A0B8'][i % 3], .6), -.6 + i * .24, .065, 0, Math.PI / 2) : ball(.075, mat('#C98A4A', .7), -.6 + i * .24, .075, 0, 1.300, .7, .9); }); at(2.3, 1.04, 0, 0, () => { box(.36, .26, .05, BLACK, 0, .06, 0, .01); box(.2, .05, .2, BLACK, 0, 0, 0); }); put(new THREE.SphereGeometry(.2, 20, 10, 0, 7, 1.500, 1.600), WHITE, -.7, 1.25, 0); ['#D9362B', '#F2B63D', '#7DB24A', '#E98F2C'].forEach((c, i) => ball(.065, mat(c, .4), -.76 + (i % 2) * .12, 1.200 + (i > 1 ? .06 : 0), (i % 3 - 1) * .06));
    for (const y of [1.750, 2.200]) { box(3, .04, .28, OAK, .9, y, -1.080); for (let i = 0; i < 11; i++) i % 3 === 0 ? cyl(.055, .055, .22, mat(['#C24A3C', '#E0A33A', '#3E7D62'][i % 3 + (i > 5 ? 1 : 0)], .5), -.45 + i * .27, y + .04, -1.080) : mug(-.45 + i * .27, y + .04, -1.080, i % 2 ? '#FFFFFF' : '#E98F4C'); } });
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.050), new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(760, 420, g => { g.fillStyle = '#1C2320'; g.fillRect(0, 0, 760, 420); g.fillStyle = '#FFE3B0'; g.font = `700 54px ${FONT}`; g.fillText('Today', 40, 76); g.font = `500 38px ${FONT}`; ['Lentil soup', 'Chicken wrap', 'Falafel bowl', 'Flat white', 'Mint lemonade'].forEach((t, i) => { g.fillStyle = '#fff'; g.fillText(t, 40, 146 + i * 56); }); }) })); menu.position.set(-11.2, 2.250, -6.74); scene.add(menu); standing('barista', -10.6, 0, -6.05, Math.PI);
  at(-13.7, 0, -4.4, Math.PI / 2, () => { box(1, 1.950, .8, mat('#B8323A', .4), 0, 0, 0, .04); box(.68, 1.400, .02, std('#0F1420', .15, 0, { emissive: '#6C86B8', emissiveIntensity: .5 }), -.1, .42, .4); for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) cyl(.045, .045, .16, mat(['#E0A33A', '#3E7D62', '#4C8DFF', '#F0609A'][(r + c) % 4], .4), -.36 + c * .13, .5 + r * .33, .4, 10); }); at(-13.75, 0, -5.9, Math.PI / 2, () => { box(.85, 1.900, .75, STEEL, 0, 0, 0, .04); box(.03, .6, .04, BLACK, .3, .9, .39); });
  [[-12.2, -2.6], [-9.4, -2], [-6.600, -2.7], [-11, -.2], [-7.6, -.1]].forEach(([x, z], i) => { roundTable(x, z); for (let k = 0; k < 3; k++) { const a = i + k * 2.094; if (!((i === 1 && k === 0) || (i === 2 && k === 1) || (i === 0 && k === 2))) cafeChair(x + Math.sin(a) * .78, z + Math.cos(a) * .78, a, i % 2 ? '#3E8E9B' : '#D9822B'); } mug(x + .12, .755, z, i % 2 ? '#FFFFFF' : '#E98F4C'); if (i % 2 === 0) cyl(.13, .1, .02, WHITE, x - .12, .755, z + .1); cyl(.004, .004, .9, BLACK, x, 2.42, z); put(new THREE.ConeGeometry(.22, .2, 24, 1, true), std('#E0A33A', .4, .2, { side: 2, emissive: '#FFB860', emissiveIntensity: .5 }), x, 2.35, z); });
  seated('c3', -9.4 + Math.sin(1) * .85, 0, -2 + Math.cos(1) * .85, 1); { const a = 2 + 2.094; seated('c4', -6.600 + Math.sin(a) * .85, 0, -2.7 + Math.cos(a) * .85, a); } { const a = 4.188; seated('c1', -12.2 + Math.sin(a) * .85, 0, -2.6 + Math.cos(a) * .85, a); }
  box(.06, 1, 4.400, OAK, -4.300, 0, -4.400, .02); for (let i = 0; i < 9; i++) ball(.2, i % 2 ? LEAF : LEAF2, -4.300, 1.080, -6.400 + i * .5, .8, .9, 1);
  // the technician's control room has glass walls; the filming set stands beside it
  for (const x of [7, 14.2]) { box(.03, 2.7, 4.9, GLASS, x, .05, -4.250); for (const h of [0, 2.75]) box(.05, .05, 4.95, BLACK, x, h, -4.250); for (const z of [-1.8, -3.4, -5]) box(.05, 2.75, .05, BLACK, x, 0, z); }
  at(5.200, 0, -5.200, 0, () => { box(2, 1.900, .04, PAPER, 0, .3, -.75, .01); box(1.100, .7, .7, WHITE, 0, 0, -.2, .02); put(new THREE.CylinderGeometry(.3, .3, .05, 40), BLACK, 0, .73, -.2); }); const prop = moving(() => { box(.34, .03, .22, BLACK, 0, 0, 0, .01); box(.13, .02, .13, STEEL, 0, .03, 0); for (let i = 0; i < 5; i++) box(.04, .012, .02, mat('#E0A33A', .3, .8), -.12 + i * .06, .03, .08); cyl(.03, .03, .05, mat('#4C95FF', .3), .12, .03, -.05); }); prop.position.set(5.200, .770, -5.400); prop.scale.setScalar(1.300); scene.add(prop); spinners.push([prop, .5]);
  at(4, 0, -4.700, .7, softbox); at(6.400, 0, -4.700, -.7, softbox); at(5.500, 0, -3.700, Math.PI + .25, camera3); sign(signTex('Filming set', 640, 128, 84, null, '#22304F'), 1.300, .26, 5.200, 2.05, -5.920);
  // a third number means: stop here for a moment. The routes go round the plant wall, the tables and the gates.
  strolling('c0', 0, [[-3.300, -.2], [-3.300, -1.400], [-5.050, -1.500], [-5.050, -4.400], [-9, -4.500, 1], [-5.050, -4.400], [-5.050, -1.500], [-3.300, -1.300], [-2.4, -.2], [3.900, -.3, 1]], 1.150);
  strolling('c2', 0, [[3.9, .97], [12.6, 1.1], [13.2, -.8, 1], [12, 1.2], [5, .97], [-2.7, .97], [-3.4, 1.2], [-13.3, 1.2, 1], [-3.4, 1.2], [-2.7, .97]], 1.050);
}

/* ---------- wall boards: each one shows real numbers from the office ---------- */
const boards = [];
function board(add, w, h, x, y, z, key, paint, ry = 0) {
  const c = document.createElement('canvas'); c.width = 640; c.height = Math.round(640 * h / w); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const g = new THREE.Group(), back = new THREE.Mesh(boxGeo(w + .07, h + .07, .05, .015), BLACK), f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); f.position.z = .028; back.castShadow = true; g.add(back, f); g.position.set(x, y, z); g.rotation.y = ry; add(g); boards.push({ c, t, key, paint, was: null });
}
const real = f => Object.assign(f, { real: true }); // boards that show real things in Live as well
function paintBoards() { for (const b of boards) { const k = office.live + String(b.key()); if (k === b.was) continue; b.was = k; const g = b.c.getContext('2d'); g.fillStyle = '#121A2E'; g.fillRect(0, 0, b.c.width, b.c.height); g.textAlign = 'left'; if (office.live && !b.paint.real) line(g, 'Nothing real yet', 30, b.c.height / 2, 44, '#7F8EB2', b.c.width - 60, 600); else b.paint(g, b.c.width, b.c.height); b.t.needsUpdate = true; } }
const line = (g, t, x, y, size, color, max = 600, weight = 600) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; let k = String(t); for (let n = k.length; n > 1 && g.measureText(k).width > max; n--) k = String(t).slice(0, n - 1).trimEnd() + '…'; g.fillText(k, x, y); };
const viewRows = () => [...published().flatMap(v => counted(v).map(p => [p.site, p.nums.views, v.title])), ...office.others.map(o => [o.site, o.nums.views, o.title])].slice(0, 7).map(([s, n, t]) => [s === 'instagram' ? '#F0609A' : '#FF6B68', `${n.toLocaleString('en')}  ${t}`]);
const rows = (title, list, empty = 'Nothing yet') => (g, w, h) => { line(g, title, 30, 62, 40, '#fff', w - 60, 700); const l = list(); if (!l.length) return line(g, empty, 30, 130, 30, '#9FB0D4', w - 60, 500); const step = Math.min(66, (h - 100) / l.length); l.forEach(([mark, text], i) => { const y = 100 + i * step; g.fillStyle = mark; g.beginPath(); g.roundRect(30, y + 6, 26, 26, 8); g.fill(); line(g, text, 74, y + 30, 28, '#E3EAFB', w - 104, 500); }); };
const OKC = '#52D88A', NOW = '#4C95FF', TODO = '#46536E', BADC = '#FF8583', inWork = id => office.current(id) || office.lastDone[id];
const stands = (list, y) => list.forEach(([x, z, w, h, c, a = 0]) => at(x, y, z, a, () => { box(.12, .015, .1, STEEL, 0, 0, 0); box(.02, h * .4, .02, STEEL, 0, 0, -.03); put(boxGeo(w, h, .016, .008), BLACK, 0, h / 2 + .03, 0, -.12); put(new THREE.PlaneGeometry(w * .9, h * .92), std(c, .4, 0, { emissive: c, emissiveIntensity: .8 }), 0, h / 2 + .031, .0105, -.12); }));
const bench = (w, d, m = OAK) => { box(w, .04, d, m, 0, .74, 0, .012); for (const a of [-1, 1]) for (const b of [-1, 1]) box(.045, .74, .045, STEEL, a * (w / 2 - .06), 0, b * (d / 2 - .06)); };
const tripod = (h = 1.1) => { for (let i = 0; i < 3; i++) { const a = i * 2.1; limb([0, h, 0], [Math.sin(a) * .36, 0, Math.cos(a) * .36], .014, BLACK); } };
const camera3 = () => { tripod(); box(.2, .15, .14, BLACK, 0, 1.12, 0, .02); put(new THREE.CylinderGeometry(.05, .055, .15, 20), BLACK, 0, 1.2, .13, Math.PI / 2); box(.13, .09, .02, mat('#4C95FF', .4), .16, 1.17, -.03); };
const softbox = () => { tripod(1.650); put(new THREE.CylinderGeometry(.36, .1, .26, 4), BLACK, 0, 1.8, 0, Math.PI / 2, 0, 0); put(new THREE.PlaneGeometry(.5, .5), std('#fff', .5, 0, { emissive: '#FFF3DC', emissiveIntensity: 1.600 }), 0, 1.8, .135, 0, 0, 0); };

const rack = (add, x, z, a) => { at(x, 0, z, a, () => { box(.72, 2, .8, BLACK, 0, 0, 0, .02); for (let i = 0; i < 12; i++) { box(.62, .12, .03, mat('#343C4C', .4, .5), 0, .1 + i * .155, .4); box(.2, .03, .01, mat('#10141D', .6), -.16, .145 + i * .155, .418); } }); for (let i = 0; i < 24; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(.013, 8, 6), new THREE.MeshBasicMaterial({ color: i % 5 ? '#4CFF8F' : '#5AB8FF' })), lx = .14 + (i % 2) * .06; l.position.set(x + lx * Math.cos(a) + .425 * Math.sin(a), .16 + Math.floor(i / 2) * .155, z - lx * Math.sin(a) + .425 * Math.cos(a)); add(l); leds.push(l); } };
const FURNISH = {
  tech(add) { board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => office.fixes.map(f => f.time + f.title).join() + office.problems.map(p => p.title), rows('Repairs', () => [...office.problems.map(p => [p.need ? '#FFC400' : BADC, p.title]), ...office.fixes.map(f => [OKC, f.title])].slice(0, 6)));
    rack(add, 2.300, -2.050, 0); rack(add, 3.040, -2.050, 0); box(1.500, .05, .3, STEEL, 2.670, 2.350, -2.300); for (let i = 0; i < 7; i++) limb([2.100 + i * .19, 2.340, -2.250], [2.050 + i * .2, 2.010, -2.100], .012, mat(['#4C95FF', '#F2B63D', '#52D88A', '#FF6B68'][i % 4], .6));
    at(2.350, 0, .55, -.4, () => { bench(1.500, .7); box(.34, .02, .24, STEEL, -.42, .78, .05, .004); put(boxGeo(.34, .22, .012), STEEL, -.42, .9, -.09, -.25); box(.3, .05, .2, BLACK, .1, .78, -.08, .01); for (const k of [-.1, .1]) cyl(.008, .008, .2, BLACK, .1 + k, .82, -.16); for (let i = 0; i < 4; i++) ball(.007, std('#4CFF8F', .4, 0, { emissive: '#4CFF8F', emissiveIntensity: 2 }), .02 + i * .04, .806, .024); for (let i = 0; i < 3; i++) limb([.45 + i * .07, .79, .16], [.45 + i * .07, .79, -.02], .009, i % 2 ? mat('#FF6B68', .5) : mat('#F2B63D', .5), .005); put(new THREE.TorusGeometry(.09, .014, 8, 28), mat('#4C95FF', .6), .55, .8, -.18, Math.PI / 2); box(.4, .24, .24, mat('#C24A3C', .5), -.4, .02, 0, .02); }); },
  scout(add) {
    board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => office.videos.map(v => v.id + v.stage).join() + office.results.length, real(rows('Topic board', () => [...office.videos].reverse().map(v => [v.stage === 'scout' ? NOW : v.stage === 'topicGate' ? '#FFC400' : OKC, v.title]))));
    for (const [x, name, c] of [[2.3, 'YouTube', '#FF4B4B'], [2.95, 'Instagram', '#D9538C']]) board(add, .56, 1.100, x, 1.850, -2.540, () => office.categories.map(k => k.name + k.level).join(), (g, w, h) => { line(g, name, 50, 120, 84, c, 540, 800); line(g, 'Searches rising', 50, 200, 52, '#9FB0D4', 540, 500); office.categories.filter(k => k.level).slice(0, 5).forEach((k, i) => { const y = 300 + i * 180; line(g, k.name, 50, y, 58, '#fff', 540); g.fillStyle = '#2A3553'; g.fillRect(50, y + 30, 540, 34); g.fillStyle = c; g.fillRect(50, y + 30, 540 * (.45 + ((k.name.length * 7 + name.length * 5 + i) % 10) / 20), 34); }); });
    at(2.4, 0, -.7, -.35, () => { bench(1.350, .6); stands([[-.45, 0, .15, .3, '#C93A3A', .2], [-.2, .05, .15, .3, '#B8457E', .05], [.08, 0, .15, .3, '#2B62C9', -.1], [.42, 0, .3, .22, '#13818C', -.25]], .78); box(.24, .012, .3, PAPER, -.1, .78, .2, .003, .2); }); },
  research(add) { shelf(-2.2, -2.45, 1.9, 2.5, 6, (i, y) => books(-.88, y, .02, i % 2 ? 1.750 : 1.450));
    board(add, 1.200, 1.350, 2.650, 1.750, -2.540, () => { const v = inWork('research'); return v ? v.id + v.stage + v.step + (v.research?.at || '') : ''; }, real((g, w, h) => { const v = office.live ? office.lastDone.research : inWork('research'), done = v?.stage === 'research' ? v.step + 1 : 9; if (office.live) { rows('Claims checked', () => (v?.research.claims || []).slice(0, 7).map(c => [c.sources.some(s => s.found) ? OKC : BADC, c.text]))(g, w, h); return line(g, v ? v.title : 'No script yet', 30, h - 40, 28, '#9FB0D4', w - 60, 500); } rows('Claims checked', () => v ? v.beats.map((b, i) => [i < done ? OKC : i === done ? NOW : TODO, b]) : [])(g, w, h); line(g, v ? v.title : '', 30, h - 40, 28, '#9FB0D4', w - 60, 500); }));
    at(2.3, 0, .2, -.45, () => { bench(1.500, .8); for (const [x, a] of [[-.45, .15], [.05, -.1]]) at(x, .78, .08, a, () => { box(.36, .03, .26, mat('#2E5F9E', .8), 0, 0, 0, .004); for (const k of [-1, 1]) put(new THREE.BoxGeometry(.165, .016, .24), PAPER, k * .085, .042, 0, 0, 0, k * .08); }); for (let i = 0; i < 4; i++) box(.3, .04, .22, mat(['#E0A33A', '#3E7D62', '#B4413C', '#6A4A8C'][i], .8), .5, .78 + i * .042, -.15, .004, i * .2); box(.21, .01, .29, PAPER, .5, .78, .2, 0, -.3); box(.06, .012, .4, mat('#F2B63D', .5), -.2, .79, .32, 0, 1.4); });
    at(-2.9, 0, .3, Math.PI / 2, () => { box(.62, .72, .55, WHITE, 0, 0, 0, .03); box(.62, .3, .55, mat('#D5DAE3', .5), 0, .74, 0, .03); box(.4, .02, .2, BLACK, 0, .82, .2); box(.3, .012, .24, PAPER, 0, 1.05, .05, .002); }); },
  assets(add) { shelf(-2.2, -2.4, 1.9, 2.4, 4, (i, y, gap) => { for (let k = 0; k < 3; k++) { const x = -.62 + k * .62, r = rnd(); r < .55 ? (box(.46, gap * .62, .27, mat(['#D8A06A', '#5FB7B4', '#E8E3DA', '#E98F4C'][Math.floor(rnd() * 4)], .85), x, y, 0, .01), box(.14, .05, .01, PAPER, x, y + gap * .28, .14)) : r < .75 ? ball(.12, mat('#F0609A', .3), x, y + .12, 0) : cyl(.09, .09, .22, STEEL, x, y, 0); } }, 0, mat('#3A4252', .5, .5));
    [[2.35, new THREE.TorusKnotGeometry(.15, .05, 90, 12), '#F26B1D'], [2.9, new THREE.IcosahedronGeometry(.21), '#0E8F9B'], [2.9, new THREE.TorusGeometry(.17, .065, 16, 36), '#6B3FD9', -1.500]].forEach(([x, geo, c, z = -2.2]) => { box(.46, .92, .46, WHITE, x, 0, z, .02); const o = new THREE.Mesh(geo, std(c, .22, .3)); o.position.set(x, 1.26, z); o.castShadow = true; add(o); spinners.push([o, .6]); box(.4, .66, .4, GLASS, x, .93, z); });
    board(add, 1.200, .72, 2.650, 2.250, -2.540, () => `${office.live}${office.live && office.lastDone.assets?.assets.at || ''}`, real(rows('Licences', () => office.live ? (office.lastDone.assets?.assets.scenes || []).flatMap(s => [...s.found.map(p => [OKC, `${p.title}: ${p.licence}`]), ...s.models.map(m => [OKC, `${m.id.replace(/_/g, ' ')}: ${m.licence}`])]).slice(0, 5) : ASSETS.map(a => [a[1] === 'No licence' ? BADC : OKC, `${a[0]}: ${a[1]}`]))));
    at(2.5, 0, .5, -.3, () => { bench(1.300, .7); box(.6, .5, .02, PAPER, 0, .78, -.3); box(.6, .012, .5, PAPER, 0, .78, -.05); put(new THREE.TorusKnotGeometry(.08, .028, 60, 10), mat('#5AA9FF', .3), 0, .92, -.05); for (let i = 0; i < 3; i++) box(.1, .05, .15, mat('#343C4C', .4, .5), .5, .78 + i * .055, 0, .01); }); at(1.650, 0, 1.450, 2.4, camera3); },
  edit(add) { const foam = mat('#343B4B', 1); board(add, 1.750, 1.150, -2.230, 1.900, -2.540, () => { const v = inWork('edit'); return v ? v.id + v.stage + v.step + (v.looks?.at || '') : ''; }, real((g, w, h) => { const v = inWork('edit'); line(g, 'Storyboard', 30, 58, 40, '#fff', w - 60, 700); if (office.live && !v?.looks) return line(g, 'The shots of the next video', 30, 110, 26, '#9FB0D6', w - 60, 500); (office.live ? v.looks.stills.map(s => s.say) : v?.beats || []).slice(0, 6).forEach((b, i) => { const x = 30 + (i % 3) * 200, y = 85 + Math.floor(i / 3) * 165; g.fillStyle = ['#2B62C9', '#13818C', '#6B3FD9', '#B8457E', '#A25A27', '#138A45'][i]; g.beginPath(); g.roundRect(x, y, 180, 104, 12); g.fill(); line(g, i + 1, x + 14, y + 44, 36, '#fff', 100, 800); line(g, b, x, y + 134, 20, '#C9D5F0', 184, 500); }); }));
    at(1.650, 0, 1.250, -.4, () => { tripod(1.250); limb([0, 1.250, 0], [-.25, 1.450, 0], .014, BLACK); put(new THREE.CapsuleGeometry(.05, .12, 6, 14), STEEL, -.3, 1.500, 0); put(new THREE.TorusGeometry(.1, .008, 8, 28), BLACK, -.3, 1.500, .14); });
    for (const x of [2.8]) for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) put(new THREE.ConeGeometry(.3, .16, 4), foam, x + (k - .5) * .44, .85 + i * .44, -2.68, Math.PI / 2, Math.PI / 4 * 0, 0);
    for (const x of [-1.6, 2.3]) { box(.34, .95, .36, BLACK, x, 0, -2.1, .03); put(new THREE.CylinderGeometry(.12, .1, .03, 28), mat('#4A5264', .5), x, .34, -1.92, Math.PI / 2); put(new THREE.CylinderGeometry(.05, .05, .03, 20), mat('#8993A8', .4), x, .68, -1.92, Math.PI / 2); }
    at(2.4, 0, .7, -.5, () => { box(1.300, .04, .6, OAK, 0, .72, 0); for (const s of [-1, 1]) for (const z of [-.25, .25]) cyl(.018, .018, .72, BLACK, s * .58, 0, z); box(.9, .06, .4, BLACK, 0, .76, 0, .02); for (let i = 0; i < 8; i++) { box(.05, .02, .05, mat(['#4C8DFF', '#2FBFA8', '#FF9A3D', '#F0609A'][i % 4], .4), -.36 + i * .1, .82, -.02 + (i % 3) * .06); cyl(.018, .018, .03, STEEL, -.36 + i * .1, .82, .13); } }); },
  review(add) { board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => { const v = inWork('review'); return v ? v.id + v.stage + v.step + (v.measured ? 1 : 0) + (v.review?.at || '') : ''; }, real(rows('Quality checklist', () => { if (office.live) { const v = inWork('review'), m = v?.measured?.checks || [], n = v?.review?.findings.length; return !v ? [[TODO, 'The next finished video']] : [...m.filter(c => !c.ok).slice(0, 3).map(c => [BADC, c.text]), ...m.filter(c => c.ok).slice(0, 4).map(c => [OKC, c.text]), [v.review ? n ? BADC : OKC : office.check.phase === 'look' ? NOW : TODO, v.review ? n ? `${n} to look at in the shots` : 'Every shot looks right' : 'Every shot looked at']].slice(-7); } const v = inWork('review'), n = v?.stage === 'review' ? v.step : 9; return ['Every claim has a source', 'Picture is clean in every frame', 'Captions match the voice', 'Sound level is even', 'Your instructions are followed'].map((t, i) => [i < n ? OKC : i === n ? NOW : TODO, t]); })));
    at(2.650, 0, -2.150, 0, () => { bench(1.150, .5, WHITE); stands([[-.35, 0, .16, .32, '#6B3FD9'], [-.05, 0, .26, .36, '#2B62C9'], [.33, 0, .42, .26, '#13818C']], .78); }); at(2.2, 0, -1.1, -.5, () => { box(1.4, .08, .8, WHITE, 0, .78, 0, .02); for (const s of [-1, 1]) for (const z of [-.33, .33]) box(.05, .78, .05, STEEL, s * .64, 0, z);
      box(1.250, .012, .64, std('#fff', .5, 0, { emissive: '#DDEBFF', emissiveIntensity: .8 }), 0, .86, 0); for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { box(.17, .006, .22, BLACK, -.5 + i * .2, .872, -.15 + k * .28); box(.13, .004, .15, mat(['#2B62C9', '#13818C', '#6B3FD9', '#C22A69'][(i + k) % 4], .5), -.5 + i * .2, .879, -.15 + k * .28); }
      limb([.6, .86, -.35], [.5, 1.3, -.2], .012, BLACK); limb([.5, 1.3, -.2], [.12, 1.2, .02], .012, BLACK); put(new THREE.TorusGeometry(.13, .018, 10, 32), BLACK, .02, 1.17, .06, Math.PI / 2 - .2); put(new THREE.CylinderGeometry(.12, .12, .01, 32), GLASS, .02, 1.17, .06, -.2); }); box(.5, .7, .4, WHITE, -2.7, 0, -2, .02); for (let i = 0; i < 5; i++) box(.3, .03, .22, PAPER, -2.7, .7 + i * .032, -2, .003, i * .12); },
  publish(add) {  at(2.55, 0, -1.8, -.35, () => { box(.75, 1.9, .8, BLACK, 0, 0, 0, .02); for (let i = 0; i < 11; i++) { box(.64, .12, .03, mat('#343C4C', .4, .5), 0, .12 + i * .158, .4); for (let k = 0; k < 6; k++) box(.05, .012, .01, mat('#10141D', .6), -.24 + k * .07, .175 + i * .158, .418); } });
    for (let i = 0; i < 22; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(.013, 8, 6), new THREE.MeshBasicMaterial({ color: '#4CFF8F' })), a = -.35, lx = .2 + (i % 2) * .05, lz = .425; l.position.set(2.55 + lx * Math.cos(a) + lz * Math.sin(a), .18 + Math.floor(i / 2) * .158, -1.8 - lx * Math.sin(a) + lz * Math.cos(a)); add(l); leds.push(l); }
    board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => office.results.map(r => r.id).join() + office.at('publish').map(v => v.id) + (office.live ? office.videos.map(v => v.post?.posts.map(p => p.state)).join() : ''), real(rows('Published', () => office.live ? office.videos.flatMap(v => (v.post?.posts || []).map(p => [p.state === 'live' ? OKC : ['failed', 'unsure'].includes(p.state) ? BADC : NOW, `${p.site === 'youtube' ? 'YouTube' : 'Instagram'}: ${v.title}`])).slice(-6) : [...office.at('publish').map(v => [NOW, v.title]), ...office.results.map(r => [OKC, r.title])].slice(0, 6))));
    at(1.900, 0, .7, -.5, () => { bench(1.150, .55); stands([[-.35, 0, .16, .32, '#C93A3A', .15], [-.1, 0, .16, .32, '#B8457E']], .78); box(.34, .02, .24, STEEL, .3, .78, .05, .004); put(boxGeo(.34, .22, .012), STEEL, .3, .9, -.09, -.25); }); },
  analyse(add) { board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => office.results[0]?.id + (office.live ? viewRows().join() : ''), real((g, w, h) => { if (office.live) return rows('Views so far', viewRows, 'Nothing is out yet')(g, w, h); const r = office.results[0]; line(g, 'Where viewers leave', 30, 60, 40, '#fff', w - 60, 700); if (!r) return; line(g, r.title, 30, 100, 26, '#9FB0D4', w - 60, 500); const top = 140, bot = h - 60; g.strokeStyle = '#2A3553'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { const y = top + (bot - top) * i / 3; g.beginPath(); g.moveTo(30, y); g.lineTo(w - 30, y); g.stroke(); } g.strokeStyle = r.good ? OKC : BADC; g.lineWidth = 7; g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, v = r.watched / 100 + (1 - r.watched / 100) * Math.exp(-t * 5); g.lineTo(30 + t * (w - 60), bot - v * (bot - top)); } g.stroke(); line(g, 'Start', 30, h - 20, 24, '#9FB0D4'); line(g, `${r.watched}% stay to the end`, w - 280, h - 20, 24, '#fff', 260); }));
    at(2.250, 0, -1.300, 0, () => { box(1.500, .06, .9, WHITE, 0, .7, 0, .03); cyl(.06, .06, .7, STEEL, 0, 0, 0); cyl(.36, .38, .03, STEEL, 0, 0, 0, 32); });
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) { const g = new THREE.BoxGeometry(.13, 1, .13).translate(0, .5, 0), b = new THREE.Mesh(g, std(['#4C8DFF', '#5FDC86', '#F0609A'][k], .25, .1)); b.position.set(1.7 + i * .22, .76, -1.55 + k * .25); b.castShadow = true; add(b); bars3d.push([b, .15 + ((i * 5 + k * 3) % 7) * .07, i + k]); } box(.5, .7, .4, WHITE, -2.75, 0, -2, .02); cyl(.12, .1, .18, mat('#5FB7B4', .5), -2.75, .7, -2); },
  manage(add) { board(add, 1.750, 1.250, -2.230, 1.800, -2.540, () => (mode === 'tour') + office.guides.map(g => g.id + g.on).join(), real(rows('Your instructions', () => mode === 'tour' ? [[OKC, 'Editor: start with the surprise'], [OKC, 'Researcher: two sources per claim']] : office.guides.filter(g => g.on).slice(0, 6).map(g => [COLORS[g.agent][1], `${STAGES[stageIndex(g.agent)].name}: ${g.kind === 'avoid' ? 'avoid ' + g.text.charAt(0).toLowerCase() + g.text.slice(1) : g.text}`]), 'Tell the manager what you want')));
    board(add, 1.150, 1.250, 2.680, 1.800, -2.540, () => AGENTS.map(a => office.at(a.id).length).join(), real(rows('Team today', () => AGENTS.map(a => [office.current(a.id) && office.real(a.id) ? NOW : TODO, `${a.name}${office.real(a.id) ? '' : ', not connected'}${office.at(a.id).length > 1 ? `, ${office.at(a.id).length} videos` : ''}`]))));
    at(2, 0, -1, 0, () => { cyl(.72, .72, .04, OAK, 0, .71, 0, 48); cyl(.05, .05, .7, BLACK, 0, 0, 0); cyl(.38, .4, .03, BLACK, 0, 0, 0, 32); box(.3, .015, .22, STEEL, -.2, .755, .15, .004, .4); mug(.25, .75, -.2, '#FFFFFF'); mug(.1, .75, .3, '#E0A33A'); box(.21, .01, .29, PAPER, .3, .752, .12, 0, -.5); for (let i = 0; i < 3; i++) { const a = 1 + i * 2.1; at(Math.sin(a) * 1.05, 0, Math.cos(a) * 1.05, a, () => chair(mat('#51607C', .85))); } }); },
};
const BIG = [.4, 1.86, -2.4, 2.9, 1.63], SMALL = [0, 1.2, 0, 1.36, .765], MON = Object.fromEntries(STAGES.map(s => [s.id, s.gate ? SMALL : BIG]));
// Colleagues, only for the look: [who, x, z, turn] inside the room. Each room has one real agent, the person at the desk.
const HELP = { scout: [['h1', 2.2, -.1, -.35], ['h2', -2.95, -1.7, -.45]], research: [['h3', 2, .83, -.45], ['h4', -2.2, -1.8, 0]], assets: [['h5', 2.55, 1.19, -.3], ['h6', -2.75, -1.7, -.1]] };
const FACE = { scout: .6, research: .6, assets: .6, edit: .45, review: .6, publish: .6, analyse: .6, manage: .6, tech: .6 };

function buildRoom(s) {
  const [cx, cz, cy] = SPOTS[s.id], g = new THREE.Group(), add = o => g.add(o), accent = COLORS[s.id][1]; g.position.set(cx, cy, cz); scene.add(g); makeScreen(s.id);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(W - .2, D - .1), std(new THREE.Color(accent).lerp(new THREE.Color('#AEB4BE'), .72), .97, 0, { map: carpet })); rug.rotation.x = -Math.PI / 2; rug.position.y = .012; rug.receiveShadow = true; add(rug);
  if (cz < 0) box(W, 2.98, .03, mat('#' + new THREE.Color(accent).lerp(new THREE.Color('#EDEFF2'), .8).getHexString(), .9), 0, 0, -2.6, .005);
  { const [x, y, z, w, h] = MON[s.id]; box(w + .1, h + .1, .06, BLACK, x, y - h / 2 - .05, z - .045, .02); add(panel(s.id, w, h, x, y, z)); }
  const px = -1.15, pz = .95, two = s.id === 'edit' || s.id === 'analyse';
  at(px, 0, pz, FACE[s.id], () => desk(accent, two ? 2 : 1)); const ws = new THREE.Group(); ws.position.set(px, 0, pz); ws.rotation.y = FACE[s.id]; add(ws);
  if (two) for (const k of [-1, 1]) ws.add(panel(s.id, .67, .42, k * .37 + (k < 0 ? .005 : -.005), 1.155, -.859, k * -.22)); else ws.add(panel(s.id, .82, .42, 0, 1.155, -.86));
  for (const [id, x, z, ry] of HELP[s.id] || []) { const p = walker(id, false); p.root.position.set(cx + x, cy, cz + z); p.root.rotation.y = ry; scene.add(p.root); extras.push({ p, n: extras.length }); }
  const who = person(s.id); ws.add(who.root); FURNISH[s.id](add); cyl(.13, .1, .3, mat('#6D7787', .5, .4), .35, 0, 1.3);
  flush(g);
  const tubeM = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#FFF4DF', emissiveIntensity: 1 }), tube = new THREE.Mesh(boxGeo(2.6, .05, .09, .02), tubeM); tube.position.set(.2, 3.1, .3); add(tube);
  for (const k of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .3), BLACK); w.position.set(.2 + k * 1.1, 3.3, .3); add(w); }
  const light = lamp('#FFF0DA', 0, 7.5, SPOTS[s.id][0] + .2, SPOTS[s.id][2] + 2.75, SPOTS[s.id][1] + .6);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(W, 2.4, D), new THREE.MeshBasicMaterial()); hit.position.y = 1.2; hit.visible = false; hit.userData.id = s.id; hit.layers.enable(1); add(hit); hits.push(hit);
  rooms[s.id] = { g, who, light, tubeM, on: 0 };
}
function buildGate(s) { // your approval arch
  const [x, z, y] = SPOTS[s.id], g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); const glow = new THREE.MeshStandardMaterial({ color: '#C9D2E0', emissive: '#FFB800', emissiveIntensity: 0, roughness: .35 });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(.85, .055, 14, 40, Math.PI), glow); arch.position.y = 1.15; g.add(arch); for (const k of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, 1.15, 14), glow); p.position.set(k * .85, .575, 0); p.castShadow = true; g.add(p); } arch.castShadow = true;
  const mat3 = new THREE.MeshStandardMaterial({ color: '#D7DEE9', emissive: '#FFB800', emissiveIntensity: 0, roughness: .7 }), pad = new THREE.Mesh(new THREE.CylinderGeometry(.72, .72, .03, 48), mat3); pad.position.y = .02; pad.receiveShadow = true; g.add(pad);
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const back = new THREE.Mesh(boxGeo(1.44, .845, .07, .02), BLACK); back.position.set(0, 1.2, -.045); back.castShadow = true; g.add(back); const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.36, .765), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); scr.position.set(0, 1.2, 0); g.add(scr);
  const say = n => { const x = c.getContext('2d'); x.fillStyle = n ? '#FFC400' : '#141B2D'; x.fillRect(0, 0, 512, 288); x.textAlign = 'center'; x.fillStyle = n ? '#0E1730' : '#8C9BBD'; x.font = `700 58px ${FONT}`; x.fillText(n ? 'Your turn' : s.short + ' check', 256, 135); x.font = `500 32px ${FONT}`; x.fillText(n ? `${n} ${s.short.toLowerCase()}${n > 1 ? 's' : ''} to approve` : 'Nothing waiting', 256, 192); t.needsUpdate = true; }; say(0);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 1.300), new THREE.MeshBasicMaterial()); hit.position.y = 1.1; hit.visible = false; hit.userData.id = s.id; g.add(hit); hits.push(hit); gates[s.id] = { glow, mat3, say, n: 0 };
}
function buildCourier(v) {
  const n = parseInt(v.id.slice(1)) || 0, w = walker('c' + n % 5, true), g = w.root; w.carry = true;
  const c = document.createElement('canvas'); c.width = 256; c.height = 144; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const x = c.getContext('2d');
  const face = yellow => { x.fillStyle = yellow ? '#FFC400' : '#0B62E6'; x.fillRect(0, 0, 256, 144); x.fillStyle = yellow ? '#0E1730' : '#fff'; x.font = `800 88px ${FONT}`; x.textAlign = 'center'; x.fillText(v.id, 128, 104); t.needsUpdate = true; }; face(false);
  const box1 = moving(() => { box(.46, .3, .09, BLACK, 0, -.15, 0, .02); box(.14, .025, .03, STEEL, 0, .16, 0, .008); }); const f = new THREE.Mesh(new THREE.PlaneGeometry(.42, .236), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); f.position.z = -.048; f.rotation.y = Math.PI; box1.add(f); box1.position.set(0, .24, -.36); w.top.add(box1);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.900, .8), new THREE.MeshBasicMaterial()); hit.position.y = .95; hit.visible = false; hit.userData.video = v.id; g.add(hit); scene.add(g);
  const tag = document.createElement('button'); tag.className = 'vtag'; tag.dataset.act = 'video'; tag.dataset.id = v.id; tag.textContent = v.id; tag.setAttribute('aria-label', `${v.id}: ${v.title}`); el.querySelector('.tags').append(tag);
  return { w, g, hit, face, t, tag, yellow: false, steps: [], pos: g.position, speed: 1.400, turn: Math.PI };
}
function standAt(v) { const [x, z, y] = SPOTS[v.stage], q = office.at(v.stage).indexOf(v), gate = STAGES[stageIndex(v.stage)].gate; return gate ? new THREE.Vector3(x + 1.150 + q * .7, y, z + .5) : new THREE.Vector3(x + .95 + q * .75, y, z + 1.950); }
const walk = (x, y, z) => ({ p: new THREE.Vector3(x, y, z) });
function plan(from, to, stairs) { // walking steps from one place to another
  const out = [walk(from.x, from.y, LANE)];
  if (Math.abs(from.y - to.y) > .1) {
    if (stairs) { out.push(walk(-15.05, from.y, LANE + .5)); for (let y = from.y; y < to.y - .1; y += 3.6) out.push(walk(-15.05, y, .6), walk(-15.05, y + 1.8, -2.2), walk(-15.05, y + 1.8, -2.75), walk(-16.4, y + 1.8, -2.75), walk(-16.4, y + 1.8, -2.2), walk(-16.4, y + 3.6, .6), walk(-16.4, y + 3.6, 1), walk(-15.05, y + 3.6, 1)); }
    else out.push(walk(13.9, from.y, LANE), { call: from.y }, walk(lift.x, from.y, .3), { ride: to.y }, walk(13.9, to.y, LANE), { leave: true });
  }
  out.push(walk(to.x, to.y, LANE), { p: to.clone() }); return out;
}
function advance(c, dt) { // returns how fast this person is walking
  let left = c.speed * dt, moved = 0;
  while (c.steps.length && left > 0) { const q = c.steps[0];
    if (q.p) { const d = c.pos.distanceTo(q.p); if (d > .02 && Math.hypot(q.p.x - c.pos.x, q.p.z - c.pos.z) > .01) c.turn = Math.atan2(q.p.x - c.pos.x, q.p.z - c.pos.z) + Math.PI; if (d <= left) { c.pos.copy(q.p); left -= d; moved += d; c.steps.shift(); } else { c.pos.lerp(q.p, left / d); moved += left; left = 0; } }
    else if ('call' in q) { if (lift.owner && lift.owner !== c) break; lift.owner = c; lift.want = q.call; if (Math.abs(lift.y - q.call) < .01 && lift.door > .95) { c.steps.shift(); continue; } break; }
    else if ('ride' in q) { c.turn = Math.PI / 2; lift.want = q.ride; c.riding = true; if (Math.abs(lift.y - q.ride) < .01 && lift.door > .95) { c.pos.y = q.ride; c.riding = false; c.steps.shift(); continue; } break; }
    else { if (lift.owner === c) lift.owner = null; c.steps.shift(); } }
  if (!c.steps.length) c.turn = Math.PI; return moved / Math.max(dt, .001) / 1.500;
}
function moveLift(dt) { const want = lift.want ?? lift.y, away = Math.abs(want - lift.y) > .005; const door = away ? 0 : lift.owner ? 1 : 0; if (away && lift.door > .02) lift.door = Math.max(0, lift.door - dt * 2.200); else if (away) lift.y += Math.sign(want - lift.y) * Math.min(Math.abs(want - lift.y), dt * 2.300); else lift.door += (door - lift.door > 0 ? 1 : -1) * Math.min(Math.abs(door - lift.door), dt * 2.200);
  lift.cabin.position.set(lift.x, lift.y, 0); for (const pair of lift.doors) for (const { d, k, y } of pair) d.position.z = .3 + k * (.47 + (Math.abs(lift.y - y) < .02 ? lift.door * .72 : 0)); for (const c of Object.values(carts)) if (c.riding && lift.owner === c) c.pos.y = lift.y; }
function remove(id) { const c = carts[id]; if (lift.owner === c) lift.owner = null; scene.remove(c.g); c.g.traverse(o => o.geometry?.dispose()); c.t.dispose(); c.tag.remove(); delete carts[id]; if (followId === id) { home(); onMode(); } }

/* ---------- camera ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Close to the office the camera may be low. Further away it has to rise above the neighbours.
const rise = d => { const t = Math.min(1, Math.max(0, (d - 48) / 95)); return .08 + t * t * (3 - 2 * t) * .5; };
// A fixed view of the whole office and its garden, straight from the front
export function frontView() { focusId = followId = null; const d = Math.max(104, 104 * 1.500 / camera.aspect); go(V(0, 8 + d * .22, d), V(0, 3.4, 4), 1800); mode = 'front'; }
export function cityView() { mode = 'home'; focusId = followId = null; const d = 150 * Math.max(1, 1.250 / camera.aspect); go(V(d * .32, d * .56, d * .78), V(6, 4, -4), 2600); mode = 'city'; }
function homeView() { const t = Math.tan(camera.fov * Math.PI / 360), H = el.clientHeight, d = Math.max(7.600 / t / (1 - Math.min(190, H * .3) / H), 18.600 / (t * camera.aspect)); const up = Math.max(.1, Math.tan(rise(d))); return [V(d * .2, 5.700 + d * up, d * .97), V(0, 5.500, 0)]; }
function go(pos, target, ms = 1500) { if (calm.matches) { camera.position.copy(pos); controls.target.copy(target); fly = null; return; } fly = { a: camera.position.clone(), b: pos, c: controls.target.clone(), d: target, t: 0, ms }; }
export function home() { mode = 'home'; focusId = followId = null; go(...homeView()); }
function monitorView(id) { // straight on, so the page can sit exactly on the screen
  const [cx, cz, cy] = SPOTS[id], [x, my, z, w, h] = MON[id], y = my + cy, t = Math.tan(camera.fov * Math.PI / 360), H = el.clientHeight, d = Math.max(h / Math.max(.4, 1 - 178 / H) / (2 * t), w / .95 / (2 * t * camera.aspect));
  const up = 15 / H * 2 * t * d; // sits a little high, clear of the dock
  return [V(cx + x, y - up, cz + z + d), V(cx + x, y - up, cz + z)];
}
export function focus(id) { focusId = id; followId = null; if (compact.matches) return peek(id); mode = 'screen'; go(...monitorView(id), 1600); }
export function peek(id) { mode = 'room'; focusId = id; followId = null; const [x, z, y] = SPOTS[id], n = Math.max(1, 1.35 / camera.aspect); gates[id] ? go(V(x + 1.4, y + 2, z + 5 * n), V(x + .3, y + 1.1, z)) : go(V(x + 2, y + 2.500, z + 6.400 * n), V(x - .1, y + 1.050, z - .6)); }
export function follow(id) { mode = 'follow'; followId = id; focusId = null; fly = null; }
// The guided tour (tour.js) drives the camera itself
let tourTick = () => {};
export function beginTour(tick) {
  mode = 'tour'; fly = null; focusId = followId = null; tourTick = tick; controls.enabled = false; camera.fov = 58; camera.updateProjectionMatrix(); paintBoards(); onMode();
  const eyes = new THREE.Vector3(), named = extras.filter(e => e.id), list = () => [...AGENTS.map(s => { const w = rooms[s.id].who; return { id: s.id, seat: true, base: FACE[s.id], up: 0, pose: w.pose, top: w.top, root: w.root, head: w.head, arms: w.arms }; }), ...named.map(e => ({ id: e.id, root: e.p.root, head: e.p.head, arms: e.p.arms }))].map(p => { p.root.getWorldPosition(eyes); return { ...p, floor: eyes.y, arm: [0, 0], eyes: eyes.clone().setY(eyes.y + (p.seat ? 1.250 : 1.600)) }; });
  const all = list(); return { scene, camera, lift, stride, walker, yard: () => city?.yard, movers: () => [lift.cabin, ...lift.doors.flat().map(d => d.d), ...Object.values(carts).map(c => c.g), ...extras.filter(e => e.pts).map(e => e.p.root)], people: () => all, personAt: id => all.find(p => p.id === id), folder: () => moving(() => { box(.022, .3, .22, mat('#5B2B2F', .5), .035, -.62, -.05, .006); box(.012, .285, .205, PAPER, .05, -.62, -.05, .003); }) };
}
export function endTour() { controls.enabled = true; camera.fov = 30; camera.updateProjectionMatrix(); tourTick = () => {}; for (const c of [...Object.values(carts).map(c => c.g), ...extras.map(e => e.p.root)]) c.visible = true; mode = 'home'; const [p, t] = homeView(); controls.target.copy(t); camera.position.copy(p); home(); paintBoards(); onMode(); }
export function zoom(k) { const d = camera.position.clone().sub(controls.target); go(controls.target.clone().add(d.multiplyScalar(k)), controls.target.clone(), 350); }
export const state = () => ({ mode, focusId, followId });
let onMode = () => {};

export function draw(container, pick, modeChanged) {
  el = container; onPick = pick; onMode = modeChanged; renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(ratio = Math.min(devicePixelRatio, 1.5)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.domElement.setAttribute('aria-hidden', 'true'); el.prepend(renderer.domElement);
  scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .26; scene.fog = new THREE.Fog('#0B1226', 110, 560); pm.dispose();
  sun = new THREE.DirectionalLight('#A9C2FF', .85); sun.position.set(-12, 22, 20); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025; sun.shadow.radius = 3; scene.add(sun, new THREE.HemisphereLight('#8FA9E8', '#4A4152', .75));
  camera = new THREE.PerspectiveCamera(30, 1.700, .25, 900); controls = new OrbitControls(camera, renderer.domElement); Object.assign(controls, { enableDamping: true, dampingFactor: .08, minDistance: 1.2, maxDistance: 300, maxPolarAngle: Math.PI / 2, enableZoom: false, zoomToCursor: true }); renderer.domElement.style.touchAction = 'pan-y';
  town.background = scene.background; scene.background = null; town.fog = scene.fog; town.environment = scene.environment; town.environmentIntensity = scene.environmentIntensity; { const moon = sun.clone(), glow = new THREE.HemisphereLight('#8FA9E8', '#4A4152', 1); moon.castShadow = false; town.add(moon, moon.target, glow); air = buildWeather(town, town.fog, [sun, moon, glow], compact.matches && innerWidth < 760, ROOF + .3); air.set(weather, !saving); } renderer.autoClear = false;
  buildCity(town, compact.matches && innerWidth < 760).then(c => { city = c; air.paint(); }).catch(e => console.warn('The city could not be loaded. The office works without it.', e));
  shell(); flush(scene); for (const s of STAGES) s.gate ? buildGate(s) : buildRoom(s);
  const box3 = document.createElement('div'); box3.className = 'tags'; el.append(box3); for (const s of STAGES) { const b = document.createElement('button'); b.className = 'tag' + (s.gate ? ' gate-tag' : ''); b.dataset.act = 'fly'; b.dataset.id = s.id; b.innerHTML = `${tile(s.id)}<span><strong>${s.gate ? 'You' : s.name}</strong><small></small><i><b></b></i></span>`; box3.append(b); labels[s.id] = { b, small: b.querySelector('small'), bar: b.querySelector('i b'), at: V(SPOTS[s.id][0], SPOTS[s.id][2] + (s.gate ? 2.450 : 3.180), s.gate ? -1 : FRONT) }; }
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; const inRoom = !document.getElementById('monitor').hidden; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (mode === 'home' || mode === 'screen') { const [p, t] = mode === 'home' ? homeView() : monitorView(focusId); if (!fly) { camera.position.copy(p); controls.target.copy(t); } else { fly.b = p; fly.d = t; } }
    if (inRoom && focusId && mode === 'screen' && compact.matches) peek(focusId); else if (inRoom && focusId && mode === 'room' && !compact.matches) focus(focusId); };
  size(); new ResizeObserver(size).observe(el); new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe(el);
  controls.addEventListener('end', () => { dragging = false; }); controls.addEventListener('start', () => { dragging = true; fly = null; if (mode !== 'free') { mode = 'free'; focusId = followId = null; onMode(); } });
  let down = null; const ray = new THREE.Raycaster(), cv = renderer.domElement;
  const pickAt = e => { const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera); const list = [...hits, ...Object.values(carts).map(c => c.hit)]; list.forEach(o => o.visible = true); const got = ray.intersectObjects(list, false); list.forEach(o => o.visible = false); return (got.find(h => h.object.userData.video) || got[0])?.object.userData; };
  cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, mode, focusId]; controls.enableZoom = true; }); el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') controls.enableZoom = false; });
  cv.addEventListener('click', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const u = pickAt(e); if (u) onPick(u); }); cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) cv.style.cursor = pickAt(e) ? 'pointer' : 'grab'; });
  const [p, t] = homeView(); if (calm.matches) camera.position.copy(p); else camera.position.copy(p).multiplyScalar(1.350); controls.target.copy(t); go(p, t, 1800); update(); renderer.setAnimationLoop(frame);
}

export function update() {
  paintBoards();
  for (const s of STAGES) { const v = office.current(s.id), n = office.at(s.id).length, L = labels[s.id], going = v?.travel > 0, text = s.gate ? (n ? `${n} waiting for you` : `${s.short} check`) : office.live && s.id === 'manage' ? 'Takes your instructions' : office.live && !office.real(s.id) ? (n ? `${n} waiting, not connected yet` : 'Not connected yet') : v ? office.status(v) : office.live ? office.waitText(s.id) : s.support ? 'All connections work' : 'Waiting for work'; if (L.small.textContent !== text) L.small.textContent = text; L.b.classList.toggle('on', !!v); L.b.classList.toggle('asking', !!(s.gate && n || v?.need || v?.ask)); }
  for (const s of STAGES) if (s.gate) { const n = office.at(s.id).length, G = gates[s.id]; if (G.n !== n) G.say(G.n = n); }
  for (const v of office.videos) { if (v.over) continue; const to = standAt(v); let c = carts[v.id]; if (!c) { c = carts[v.id] = buildCourier(v); c.pos.copy(to); c.goal = to; }
    if (!c.goal.equals(to)) { const more = plan(c.goal, to), far = c.goal.y !== to.y; if (c.steps.length > 14 || calm.matches) { if (lift.owner === c) lift.owner = null; c.riding = false; c.steps = []; c.pos.copy(to); } else c.steps.push(...(c.goal.distanceTo(to) < 1.700 ? [{ p: to.clone() }] : more)); c.speed = far ? 2.300 : Math.min(2.600, Math.max(1.500, c.goal.distanceTo(to) / 3.800)); c.goal = to; }
    const y = !!STAGES[stageIndex(v.stage)].gate || !!v.ask; if (y !== c.yellow) { c.yellow = y; c.face(y); c.tag.classList.toggle('asking', y); } }
  // a finished video's lesson goes back up the stairs to the trend scout
  for (const id of Object.keys(carts)) if (!office.find(id) || office.find(id).over) { const c = carts[id]; if (c.leaving) continue; if (calm.matches || c.goal.y !== F1 || c.goal.x > -8 || c.steps.length > 14) remove(id); else { c.leaving = true; c.tag.textContent = 'Lesson'; c.speed = 1.900; c.steps.push(...plan(c.goal, V(SPOTS.scout[0] + 1.800, F2, -2.300), true)); } }
  progress();
}
export function progress() { for (const s of AGENTS) { const v = office.current(s.id); labels[s.id].bar.style.width = (v ? office.progress(v) * 100 : 0) + '%'; } }

let saving = false; // rendering mode: few pictures a second and a coarser image, so the graphics chip is free for your videos
export function save(on) { if (on === saving) return; saving = on; slow = drew = 0; ratio = Math.min(devicePixelRatio, on ? .75 : 1.5); renderer?.setPixelRatio(ratio); air?.set(weather, !on); }
let ratio = 1, slow = 0, moved = 0, drew = 0, shadowT = 0;
const tmp = new THREE.Vector3(), ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
function frame(now) {
  const busy = fly || dragging || mode === 'follow' || mode === 'tour' || mode === 'city' || Object.values(carts).some(c => c.steps.length); const quiet = saving && mode !== 'tour', easy = quiet && !fly && !dragging; if (!easy || Object.values(carts).some(c => c.steps.length)) moved = now; if (now - drew < (easy ? now - moved > 1500 ? 980 : 245 : busy ? 14 : 31)) return; // calm scene, half the frames
  const gap = now - drew; drew = now; const dt = Math.min((now - last) / 1000, easy ? .25 : .05); last = now; if (!seen) return;
  if (!saving) slow = gap > (busy ? 30 : 48) && gap < 1000 ? slow + 1 : Math.max(0, slow - .5); if (slow > 12 && ratio > .6) { ratio = Math.max(.6, ratio * .8); renderer.setPixelRatio(ratio); slow = 0; }
  const time = now / 1000, k = 1 - Math.exp(-dt * 5), still = calm.matches;
  for (const s of AGENTS) { const r = rooms[s.id], cur = office.current(s.id), on = !!cur && !(cur.travel > 0) && !cur.held && !cur.need && !cur.ask && office.running, i = stageIndex(s.id); r.on += ((on ? 1 : 0) - r.on) * k; r.light.intensity = 4.500 + r.on * 14; r.tubeM.emissiveIntensity = .2 + r.on * 2;
    if (!still && !(quiet && r.on < .02)) { const w = r.who, t = time + i * 1.700; w.top.rotation.x = -.05 * r.on + .06 * (1 - r.on) + Math.sin(t * .9) * .012; w.head.rotation.y = Math.sin(t * .5) * (.12 + .3 * (1 - r.on)); w.head.rotation.x = .1 * r.on + Math.sin(t * .8) * .03; w.arms.forEach((a, n) => { a.rotation.x = r.on * Math.max(0, Math.sin(t * (9 + n) + n * 2)) * .07; a.rotation.y = r.on * Math.sin(t * 1.300 + n) * .05; }); } }
  for (const l of lamps) lampRgb.value[l.i].set(l.c.r, l.c.g, l.c.b).multiplyScalar(l.intensity);
  for (const s of STAGES) if (s.gate) { const n = office.at(s.id).length, G = gates[s.id], to = n ? 1.100 + (still ? 0 : Math.sin(time * 3) * .3) : 0; G.glow.emissiveIntensity += (to - G.glow.emissiveIntensity) * k; G.mat3.emissiveIntensity = G.glow.emissiveIntensity * .7; }
  if (!still) moveLift(dt); for (const id in carts) { const c = carts[id], pace = still ? 0 : advance(c, dt); if (c.leaving && !c.steps.length) { remove(id); continue; } stride(c.w, pace, dt); const da = (c.turn - c.g.rotation.y + Math.PI * 5) % (Math.PI * 2) - Math.PI; c.g.rotation.y += da * Math.min(1, dt * 8); }
  for (const e of extras) { const t = time + e.n * 2.300; if (still) break; if (quiet) { if (e.pts) stride(e.p, 0, dt); continue; } if (e.seat) { e.p.head.rotation.y = Math.sin(t * .6) * .35; e.p.top.rotation.x = Math.sin(t * .8) * .03; e.p.arms[0].rotation.x = Math.max(0, Math.sin(t * .45)) ** 6 * .9; continue; } if (!e.pts) { e.p.head.rotation.y = Math.sin(t * .5) * .4; e.p.arms.forEach((a, i) => { a.rotation.x = .5 + Math.sin(t * 1.300 + i * 2) * .22; }); continue; }
    if (e.rest > 0) { e.rest -= dt; stride(e.p, 0, dt); continue; } const [x, z] = e.pts[e.i], r = e.p.root, dx = x - r.position.x, dz = z - r.position.z, d = Math.hypot(dx, dz), go1 = Math.min(d, e.speed * dt); if (d < .03) { if (e.pts[e.i][2]) e.rest = 3.500; e.i = (e.i + 1) % e.pts.length; continue; } r.position.x += dx / d * go1; r.position.z += dz / d * go1; const da = (Math.atan2(dx, dz) + Math.PI - r.rotation.y + Math.PI * 5) % (Math.PI * 2) - Math.PI; r.rotation.y += da * Math.min(1, dt * 6); stride(e.p, .85, dt); }
  if (!still && !quiet) { spinners.forEach(([o, v]) => o.rotation.y += dt * v); const p = rooms.analyse.on; bars3d.forEach(([b, h, n]) => { b.scale.y = Math.max(.05, h * (.6 + .4 * p) + Math.sin(time * 1.200 + n) * .06 * p); }); const pub = rooms.publish.on; leds.forEach((l, i) => l.visible = Math.sin(time * (1.5 + pub * 7) + i * 2.300) > -.2); } else if (still) bars3d.forEach(([b, h]) => b.scale.y = h);
  { const s = Math.floor(Date.now() / 1000); if (clock && clock.last !== s) { clock.last = s; paintClock(clock.c, weather); clock.tex.needsUpdate = true; } }
  if (now - screenT > 160) { screenT = now; AGENTS.forEach((s, i) => { if ((Math.floor(now / 160) + i) % 4 === 0 || !screens[s.id].done) { try { paint(s, still ? 1 : time); } catch (e) { if (!screens[s.id].failed) console.error('The screen of ' + s.id + ' could not be drawn.', e); screens[s.id].failed = true; } screens[s.id].done = true; } }); if (busy && !saving || now - shadowT > (saving ? 5000 : 900)) { shadowT = now; renderer.shadowMap.needsUpdate = true; } }
  if (mode === 'tour') { tourTick(dt, time); for (const c of [...Object.values(carts).map(c => c.g), ...extras.map(e => e.p.root)]) c.visible = c.position.distanceTo(tmp.set(camera.position.x, camera.position.y - 1.62, camera.position.z)) > .75; }
  if (mode === 'follow' && carts[followId]) { const p = carts[followId].pos, a = 1 - Math.exp(-dt * 2.600); tmp.set(p.x, p.y + 1.100, p.z); controls.target.lerp(tmp, a); tmp.set(p.x + 1.600, p.y + 2.100, p.z + 5.600); camera.position.lerp(tmp, a); }
  if (fly) { fly.t += dt * 1000 / fly.ms; const t = ease(Math.min(1, fly.t)); camera.position.lerpVectors(fly.a, fly.b, t); controls.target.lerpVectors(fly.c, fly.d, t); if (fly.t >= 1) fly = null; }
  if (city) { city.group.visible = city.yard.visible = !(mode === 'screen' && !fly); if (!still && !quiet && city.group.visible) city.tick(dt); air.tick(still ? 0 : dt, camera, mode === 'tour' || mode === 'city', city.group.visible); }
  if (!fly && (mode === 'free' || mode === 'home')) { const d = camera.position.distanceTo(controls.target); controls.maxPolarAngle = Math.PI / 2 - (d > 48 ? rise(d) : 0); } else controls.maxPolarAngle = Math.PI / 2;
  if (mode !== 'tour') controls.update(); renderer.clear(); renderer.render(scene, camera); renderer.render(town, camera); // the town last, so what is hidden behind the office costs nothing
  const w = el.clientWidth, h = el.clientHeight, mon = document.getElementById('monitor');
  const wide = camera.position.length() > 78; if (wide !== el.classList.contains('faraway')) el.classList.toggle('faraway', wide);
  if (mode === 'screen') { const ready = !fly; mon.classList.toggle('ready', ready); if (ready) { const [cx, cz, cy] = SPOTS[focusId], [x, my, z, mw, mh] = MON[focusId], y = my + cy; tmp.set(cx + x - mw / 2, y + mh / 2, cz + z).project(camera); const l = (tmp.x + 1) / 2 * w, t = (1 - tmp.y) / 2 * h; tmp.set(cx + x + mw / 2, y - mh / 2, cz + z).project(camera); const box = [l, t, (tmp.x + 1) / 2 * w - l, (1 - tmp.y) / 2 * h - t].map(n => n.toFixed(1) + 'px'); if (mon.dataset.box !== box.join()) { mon.dataset.box = box.join(); [mon.style.left, mon.style.top, mon.style.width, mon.style.height] = box; } } } else mon.classList.remove('ready');
  for (const id in labels) { const L = labels[id]; tmp.copy(L.at).project(camera); const hide = tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05; if (hide !== L.hide) { L.hide = hide; L.b.style.visibility = hide ? 'hidden' : ''; } if (!hide) L.b.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px,${((1 - tmp.y) / 2 * h).toFixed(1)}px) translate(-50%,-100%)`; }
  for (const id in carts) { const c = carts[id]; tmp.set(c.pos.x, c.pos.y + 2.020, c.pos.z).project(camera); const hide = tmp.z > 1 || mode === 'screen' || Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1; c.tag.style.visibility = hide ? 'hidden' : ''; if (!hide) c.tag.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px,${((1 - tmp.y) / 2 * h).toFixed(1)}px) translate(-50%,-100%)`; }
}
export const screenOf = id => screens[id].c;
export const routes = () => extras.filter(e => e.pts).map(e => ({ n: e.n, y: e.y, pts: e.pts, root: e.p.root }));
export const stats = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
