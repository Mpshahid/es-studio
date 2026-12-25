// The office building: a cutaway with one room per agent. Lit room = working.
import { FLOW as STAGES, stageIndex } from './data.js';
import { office } from './engine.js';
import { COLORS, path } from './icons.js';

const RW = 235, RH = 230, LOWER = 240;
export const ROOMS = {
  scout: [60, 0], topicGate: [295, 0], research: [395, 0], assets: [630, 0], edit: [865, 0],
  manage: [60, LOWER], analyse: [295, LOWER], publish: [530, LOWER], videoGate: [765, LOWER], review: [865, LOWER],
};
const LEFT = 30, RIGHT = 1135;
const r = (x, y, w, h, c, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${c}"/>`;
const p = (d, c) => `<path d="${d}" class="${c}"/>`;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const props = {
  scout: () => r(20, 74, 118, 62, 'screen', 3) + p('M28 124 L46 116 L62 120 L80 102 L98 106 L128 84', 'line-hot') + p('M28 128 H130', 'line-dim')
    + `<g class="radar"><circle cx="182" cy="100" r="25" class="screen"/><circle cx="182" cy="100" r="15" class="ring"/><path d="M182 100 L182 76 A24 24 0 0 1 203 88 Z" class="sweep"/></g>`,
  research: () => { let o = ''; const c = ['b1', 'b2', 'b3', 'b4'];
    for (const y of [72, 107]) { let x = 23; for (let i = 0; x < 206; i++) { const w = 7 + (i * 5 + y) % 6, h = 21 + (i * 7 + y) % 9; o += r(x, y + 30 - h, w, h, c[(i * 3 + y) % 4]); x += w + 1.5; } o += r(18, y + 30, 199, 4, 'wood'); } return o; },
  assets: () => { let o = ''; for (let i = 0; i < 10; i++) { const x = 20 + (i % 5) * 39, y = 72 + (i > 4 ? 34 : 0); o += r(x, y, 36, 31, i % 3 ? 'drawer' : 'drawer alt', 2) + r(x + 12, y + 23, 12, 3, 'pull', 1);
    o += i % 3 === 0 ? p(`M${x + 18} ${y + 5} l8 4 v8 l-8 4 l-8 -4 v-8 Z m0 8 l8 -4 m-8 4 l-8 -4 m8 4 v8`, 'glyph') : i % 3 === 1 ? p(`M${x + 9} ${y + 19} l7 -9 l5 6 l3 -3 l4 6 Z`, 'glyph') : p(`M${x + 14} ${y + 18} v-11 l9 -2 v11`, 'glyph'); } return o; },
  edit: () => r(20, 72, 195, 64, 'screen', 3) + r(28, 80, 40, 14, 'b2', 2) + r(70, 80, 62, 14, 'b1', 2) + r(134, 80, 34, 14, 'b2', 2) + r(170, 80, 36, 14, 'b1', 2)
    + r(28, 98, 96, 11, 'b3', 2) + r(128, 98, 78, 11, 'b3', 2) + r(40, 113, 50, 9, 'b4', 2) + r(100, 113, 90, 9, 'b4', 2) + `<g class="playhead">${r(30, 76, 2, 54, 'hot')}</g>`,
  review: () => { let o = r(18, 78, 199, 50, 'film', 2); for (let i = 0; i < 4; i++) { o += r(25 + i * 48, 87, 42, 32, i % 2 ? 'b1' : 'b2', 1); } for (let i = 0; i < 16; i++) o += r(23 + i * 12, 80.5, 5, 3.5, 'hole') + r(23 + i * 12, 122, 5, 3.5, 'hole');
    return o + `<g class="lens"><path d="M58 116 L74 134" class="lens-handle"/><circle cx="46" cy="103" r="18" class="lens-glass"/></g>`; },
  publish: () => ['YouTube', 'Instagram'].map((n, i) => { const x = 20 + i * 101; return r(x, 72, 94, 62, 'shutter', 3) + p(`M${x + 8} 84 h78 M${x + 8} 92 h78 M${x + 8} 100 h78`, 'slat') + `<text x="${x + 47}" y="123" class="hatch">${n}</text>`; }).join(''),
  analyse: () => { let o = r(20, 72, 195, 64, 'screen', 3); [18, 26, 22, 35, 31, 44].forEach((h, i) => o += r(30 + i * 17, 130 - h, 11, h, 'b1', 2)); return o + p('M140 118 L156 108 L172 112 L188 92 L206 86', 'line-hot'); },
  manage: () => { let o = r(20, 72, 150, 64, 'board', 3) + p('M70 76 V132 M120 76 V132', 'line-dim'); [[26, 78], [26, 96], [26, 114], [76, 78], [76, 96], [126, 78]].forEach(([x, y], i) => o += r(x, y, 38, 14, ['b1', 'b3', 'b2', 'b4'][i % 4], 1));
    return o + '<circle cx="195" cy="100" r="18" class="clockface"/>' + p('M195 100 V88 M195 100 L203 104', 'clockhand'); },
};
const looks = { scout: ['#C9784F', '#2A1D18', '#2B8A7E'], research: ['#8D5638', '#17130F', '#C2417C'], assets: ['#E8B896', '#7A4A22', '#D9822B'], edit: ['#A9683F', '#1B1512', '#2F5BEA'], review: ['#F0C8A8', '#9A9EA8', '#7352B8'], publish: ['#6F4329', '#0F0D0C', '#C94F3D'], analyse: ['#DDA57D', '#3A2416', '#2B8A7E'], manage: ['#B9794E', '#241A15', '#22304A'] };
const person = id => { const [skin, hair, shirt] = looks[id]; return `<g class="person">
  <path d="M172 202 h26 M194 202 V168 M184 202 V222 M174 226 q10 -8 20 0" class="chair"/>
  <path d="M184 200 H160 V224" class="leg"/>
  <g class="body"><path d="M171 202 V178 Q171 163 183 163 Q195 163 195 178 V202 Z" fill="${shirt}"/>
  <path d="M182 176 L166 190 L146 185" class="arm" stroke="${shirt}"/><circle cx="145" cy="184.500" r="4.500" fill="${skin}"/>
  <rect x="178" y="155" width="9" height="12" fill="${skin}"/><circle cx="181" cy="147" r="12.500" fill="${skin}"/>
  <path d="M170 142 Q171 132 183 132 Q197 133 195 150 Q193 158 188 157 Q190 146 182 143 Q176 144 170 142 Z" fill="${hair}"/></g></g>`; };
const icon = id => `<g transform="translate(16 12)"><rect width="27" height="27" rx="8" fill="url(#g-${id})"/><rect x="1" y="1" width="25" height="12" rx="7" class="gloss"/><path d="${path(id)}" transform="translate(4.500 4.500) scale(.75)" class="ico"/></g>`;
const desk = () => r(34, 190, 122, 6, 'desk') + r(40, 196, 5, 34, 'desk') + r(146, 196, 5, 34, 'desk') + r(74, 154, 50, 30, 'monitor', 3) + r(78, 158, 42, 22, 'monitor-face', 1) + r(96, 184, 6, 6, 'monitor');

function room(s) {
  const [x, y] = ROOMS[s.id];
  return `<g class="room" id="room-${s.id}" transform="translate(${x} ${y})" data-act="room" data-id="${s.id}" data-key="room-${s.id}" role="button" tabindex="0">
    <g clip-path="url(#clip-room)">${r(0, 0, RW, RH, 'wall')}<path d="M0 196 H${RW} V${RH} H0 Z" class="skirting"/>
    <g class="props" transform="translate(0 6)">${props[s.id]()}</g>${person(s.id)}${desk()}${r(4, 4, RW - 8, 60, 'sheen')}</g>${icon(s.id)}
    <text x="51" y="31" class="name">${s.name}</text><text x="16" y="56" class="task"></text>
    ${r(16, 64, RW - 32, 6, 'track', 3)}<rect x="16" y="64" width="0" height="6" rx="3" class="fill"/>
    ${r(4, 4, RW - 8, RH - 8, 'focus', 20)}</g>`;
}
function gate(s) {
  const [x, y] = ROOMS[s.id];
  return `<g class="gate" id="room-${s.id}" transform="translate(${x} ${y})" data-act="gate" data-id="${s.id}" data-key="room-${s.id}" role="button" tabindex="0">
    <g clip-path="url(#clip-gate)">${r(0, 0, 100, RH, 'gatewall')}${r(20, 72, 60, 170, 'door', 14)}${r(24, 76, 52, 44, 'sheen', 11)}</g><text x="50" y="31" class="name mid">You</text><text x="50" y="54" class="task mid"></text>
    <circle cx="68" cy="156" r="3.500" class="knob"/>
    <text x="50" y="112" class="doorword">${s.short}</text><text x="50" y="134" class="doorcount"></text>${r(4, 4, 92, RH - 8, 'focus', 20)}</g>`;
}
const stairs = () => { let d = 'M10 458'; for (let i = 0; i < 7; i++) d += ` h5.700 v-30`; return d; };

export function draw(el) {
  el.innerHTML = `<svg viewBox="-4 -4 1178 482" role="group" aria-label="Office building. Work moves left to right upstairs, down the lift, then right to left downstairs.">
    <defs>${STAGES.map(s => `<linearGradient id="g-${s.id}" x2="0" y2="1"><stop stop-color="${COLORS[s.id][0]}"/><stop offset="1" stop-color="${COLORS[s.id][1]}"/></linearGradient>`).join('')}
      <linearGradient id="g-sheen" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="clip-room">${r(4, 4, RW - 8, RH - 8, '', 20)}</clipPath><clipPath id="clip-gate">${r(4, 4, 92, RH - 8, '', 20)}</clipPath></defs>
    <rect x="4" y="4" width="52" height="466" rx="20" class="shaft"/><rect x="1104" y="4" width="62" height="466" rx="20" class="shaft"/>
    <path d="${stairs()}" class="stairs"/><text x="30" y="27" class="shaftword">Stairs</text>
    <path d="M1135 44 V400" class="cable"/>${r(1111, 378, 48, 86, 'lift', 12)}<text x="1135" y="27" class="shaftword">Lift</text>
    ${STAGES.map(s => s.gate ? gate(s) : room(s)).join('')}
    <g id="tokens"></g></svg>`;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const place = {};
function spot(v) {
  const [x, y] = ROOMS[v.stage], q = office.at(v.stage).indexOf(v), gate = STAGES[stageIndex(v.stage)].gate;
  return { x: gate ? x + 50 : x + 204 - q * 50, y: y + RH - 17 };
}
function route(a, b, up) {
  if (a.y === b.y) return [a, b];
  const sx = up ? LEFT : RIGHT;
  return [a, { x: sx, y: a.y }, { x: sx, y: b.y }, b];
}
function travel(g, pts, done) {
  const last = pts.at(-1), css = q => `translate(${q.x}px, ${q.y}px)`;
  g.style.transform = css(last);
  if (calm.matches || pts.length < 2 || !g.animate) return done?.();
  const len = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y)), sum = len.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const frames = pts.map((q, i) => ({ transform: css(q), offset: i ? Math.min(1, (acc += len[i - 1]) / sum) : 0 }));
  g.getAnimations().forEach(a => a.cancel());
  const a = g.animate(frames, { duration: Math.min(1900, 300 + sum * 2), easing: 'ease-in-out' });
  if (done) a.onfinish = done;
}

export function update() {
  for (const s of STAGES) {
    const g = document.getElementById('room-' + s.id), v = office.current(s.id), n = office.at(s.id).length;
    const task = g.querySelector('.task');
    if (s.gate) {
      g.classList.toggle('asking', n > 0);
      task.textContent = n ? 'Your turn' : 'Nothing yet';
      g.querySelector('.doorcount').textContent = n ? `${n} new` : '';
      g.setAttribute('aria-label', `${s.name}: ${n ? n + ' waiting for you' : 'nothing waiting'}`);
    } else {
      g.classList.toggle('on', !!v && office.running);
      const off = s.id === 'scout' && !office.categories.some(c => c.level) ? 'No categories turned on' : 'Waiting for work';
      task.textContent = v ? (office.running ? office.steps(v)[v.step] : 'Paused') : off;
      g.setAttribute('aria-label', `${s.name}: ${v ? `${office.steps(v)[v.step]}, ${v.title}` : off}`);
    }
  }
  const layer = document.getElementById('tokens');
  for (const v of office.videos) {
    let g = document.getElementById('tok-' + v.id); const to = spot(v), from = place[v.id];
    if (!g) {
      layer.insertAdjacentHTML('beforeend', `<g class="token" id="tok-${v.id}" data-act="video" data-id="${v.id}"><rect x="-22" y="-14" width="44" height="28" rx="9"/><text y="5.500">${esc(v.id)}</text></g>`);
      g = document.getElementById('tok-' + v.id); g.style.transform = `translate(${to.x}px, ${to.y}px)`;
    } else if (from.x !== to.x || from.y !== to.y) travel(g, route(from, to, false));
    g.classList.toggle('asking', !!STAGES[stageIndex(v.stage)].gate);
    place[v.id] = to;
  }
  for (const id of Object.keys(place)) if (!office.find(id)) {
    const g = document.getElementById('tok-' + id), from = place[id]; delete place[id];
    if (from.x < 300 && from.y > LOWER) travel(g, [from, { x: LEFT, y: from.y }, { x: LEFT, y: RH - 17 }, { x: 110, y: RH - 17 }], () => g.remove());
    else g.remove();
  }
  progress();
}
export function progress() {
  for (const s of STAGES) if (!s.gate) { const v = office.current(s.id); document.querySelector(`#room-${s.id} .fill`).setAttribute('width', v ? (RW - 32) * office.progress(v) : 0); }
}
