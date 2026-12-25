// The guided tour: you walk through ES Studio at eye height behind a guide, who interviews the staff.
import * as THREE from 'three';
import * as office3d from './office3d.js';
import { STAGES, stageIndex } from './data.js';
import { tile, glyph } from './icons.js';
import { voice } from './voice.js';

const F1 = 3.6, F2 = 7.2, Z = .8, EYE = 1.62, G = 'guide';
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const room = (id, title, lines, ask) => { const [x, , y] = office3d.SPOTS[id]; return { id, title, me: [x + .15, y, -.75], guide: [x - 2.05, y, -1.750], who: id, lines, ask }; };
const gate = (id, title, lines, ask) => { const [x, , y] = office3d.SPOTS[id]; return { id, title, me: [x - .1, y, 1.150], guide: [x - 1.350, y, .1], see: [x, y + 1.150, -1], lines, ask }; };
const stairs = () => { const o = []; for (const y of [0, F1]) o.push([-15.05, y, .6], [-15.05, y + 1.8, -2.2], [-15.05, y + 1.8, -2.75], [-16.4, y + 1.8, -2.75], [-16.4, y + 1.8, -2.2], [-16.4, y + 3.6, .6], [-16.4, y + 3.6, 1], [-15.05, y + 3.6, 1]); return o; };

// g = the guide, w = the person who works there, you = your question
const STOPS = [
  { id: 'street', title: 'The garden', me: [.9, 0, 19.6], guide: [-.35, 0, 16.9], see: [0, 5.5, 0], fromSky: true, lines: [
    ['g', 'Welcome to ES Studio. I am your guide today. I know this building so well that I only got lost once this morning.'],
    ['g', 'Three floors, nine agents, one job. We turn an idea into a finished video for YouTube and Instagram.'],
    ['g', 'The big clock by the entrance shows the real time. The editor has asked us, politely, to take it down.']] },
  { id: 'reception', title: 'Reception', path: [[-2.8, 0, 14.4], [-2.8, 0, 10.6], [.2, 0, 8], [.2, 0, 1.6], [.2, 0, -.4]], me: [.3, 0, -1.500], guide: [-.75, 0, -2.750], who: 'desk', lines: [
    ['g', 'This is reception. Every video starts as an idea upstairs and ends up on that screen beside you.'],
    ['w', 'Good evening! Do you have an appointment, or are you a video?'],
    ['g', 'A visitor. Rendered in high quality.'],
    ['w', 'Lovely. Please do not feed the editor after midnight.']], ask: ['Is it always this calm?', 'Calm? A bus just drove past the front door and the technician waved at it.'] },
  { id: 'cafeteria', title: 'Cafeteria', path: [[-2.9, 0, -1.300], [-4.900, 0, -1.400], [-5.300, 0, -4.250]], me: [-9.750, 0, -4.150], guide: [-11.550, 0, -4.550], who: 'barista', lines: [
    ['g', 'The most important room in the building. Officially it is the cafeteria. Unofficially it is the engine room.'],
    ['w', 'What can I get you? The agents run on tokens, so I am mostly here for morale.'],
    ['g', 'Who is your best customer?'],
    ['w', 'The editor. Orders an espresso, says "one last render", and comes back four renders later.']], ask: ['What do you recommend?', 'The flat white. It is the only thing here that never needed a second draft.'] },
  { id: 'scout', title: 'Trend scout', path: [[-10.8, 0, -4.200], [-10.8, 0, -1.600], [-12.6, 0, -1.150], [-13.6, 0, .6], ...stairs(), [-13, F2, Z]], walkLines: [
    ['g', 'We take the stairs. There is a lift, but the lift has no character development.'], ['g', 'Halfway there. If you are out of breath, remember that you are a camera.']], ...room('scout', 'Trend scout', [
    ['g', 'Here every video begins. Tell our visitor what you do all day.'],
    ['w', 'I read the internet so you do not have to. Searches, news, forums. I have seen things.'],
    ['g', 'And how do you pick a topic?'],
    ['w', 'I look for questions many people ask and few videos answer well. Then I score them, and only the best goes on.'],
    ['g', 'What was the worst idea this week?'],
    ['w', '"Ten facts about beige." It did surprisingly well with people who sell paint.']], ['Who decides the categories?', 'The owner does. Technology first at the moment. I once suggested cat videos, and I was asked to reflect on that.']) },
  { ...gate('topicGate', 'Topic check', [
    ['g', 'This is the first gate. Nothing gets made until the owner says yes to the topic.'],
    ['g', 'When it lights up yellow, a decision is waiting. It is the only thing in the building allowed to be yellow.'],
    ['g', 'Apart from the taxi outside. We are in talks with the taxi.']]) },
  { ...room('research', 'Researcher', [
    ['g', 'Now the room where confidence comes to die. Meet our researcher.'],
    ['w', 'Hello. Is that a fact, or did you just say it nicely?'],
    ['g', 'You see what I live with. How does your work go?'],
    ['w', 'I check every claim against more than one source, and then I write the script. No source, no sentence.'],
    ['g', 'Has anyone ever tricked you?'],
    ['w', 'Once. "Trust me, I read it somewhere." I still think about it.']], ['How long is a script?', 'Short. People leave in seconds. I once wrote a beautiful long sentence, and the editor framed it. As a warning.']) },
  { ...room('assets', 'Asset collector', [
    ['g', 'The asset collector finds pictures, three-D models and music. Basically a very legal treasure hunter.'],
    ['w', 'Legal is the whole job. No licence, no entry. I am the bouncer of this nightclub.'],
    ['g', 'What do you collect for one video?'],
    ['w', 'Models, textures, sounds, icons. If I cannot find an object, we film it on the set downstairs.'],
    ['g', 'And the thing you are most proud of?'],
    ['w', 'A perfect three-D model of a toaster. Nobody has needed it yet. But when they do, I am ready.']], ['What if something has no licence?', 'It goes in the bin, and I give it a look. The look is important.']) },
  { ...room('edit', 'Editor', [
    ['g', 'Quiet now. The editor is in the zone. Or asleep. From behind it looks the same.'],
    ['w', 'I heard that. I hear everything. I have had these headphones on since Tuesday.'],
    ['g', 'What happens at this desk?'],
    ['w', 'I build the scenes, the voice, the captions and the music. Wide for YouTube, tall for Instagram.'],
    ['g', 'How do you know when a video is finished?'],
    ['w', 'It is never finished. Someone just takes it away from me.']], ['What is the hardest part?', 'The first three seconds. The rest of the video is just me recovering from the first three seconds.']) },
  { lift: 0, liftLines: [['g', 'Now the lift. Please stand clear of the doors, and of any small talk about the weather.'], ['g', 'Going down. This is the only time that is good news in a studio.']], ...room('tech', 'Technician', [
    ['g', 'The technician looks after every connection: YouTube, Instagram, all of it.'],
    ['w', 'If I am sitting down, everything works. You made me stand up, so now I am worried.'],
    ['g', 'What if an upload breaks halfway?'],
    ['w', 'The video waits, I find the cause, fix it, and it carries on from the same point. Nobody starts again. Starting again is for beginners.'],
    ['g', 'Your secret?'],
    ['w', 'I turn it off and on again. But with a very serious face.']], ['What can you not fix?', 'An expired sign-in. Only the owner can sign in. And the coffee machine. We do not speak of the coffee machine.']) },
  { lift: F1, liftLines: [['g', 'Up one floor, to the people who say no for a living.']], ...room('review', 'Reviewer', [
    ['g', 'Meet the reviewer. Stand up straight.'],
    ['w', 'Your left shoelace is two pixels off.'],
    ['g', 'They are always like this. What do you check?'],
    ['w', 'Facts, picture, captions, sound. One frame every second, and then the whole thing again.'],
    ['g', 'And if you find a mistake?'],
    ['w', 'It goes back to the editor. We are still friends. We have a form for it.']], ['Do you ever just enjoy a video?', 'I enjoyed one in spring. Then I found a typo.']) },
  { ...gate('videoGate', 'Video check', [
    ['g', 'The second gate. The owner watches the finished video here and decides.'],
    ['g', 'See something wrong? Mark that second on the timeline and say so. The reviewer sends it round until it is right. Nothing is published without a yes.'],
    ['g', 'Many offices have a big red button. We have a big yellow one. Much friendlier.']]) },
  { ...room('publish', 'Publisher', [
    ['g', 'The publisher takes an approved video and fills in the YouTube and Instagram pages, live in a browser.'],
    ['w', 'And then I stop and ask. I never press Publish without a yes. I dreamed that I did once, and I woke up apologising.'],
    ['w', 'It is a bit like being a parent at the airport. "Do you have your title? Your thumbnail? Your captions?"'],
    ['g', 'Same video everywhere?'],
    ['w', 'Never. Wide with chapters for YouTube, tall with a cover for Instagram. Then I test both links, because I have trust issues.'],
    ['g', 'Do you wave when it goes live?'],
    ['w', 'Every time. The technician has asked me to stop.']], ['When is the best time to post?', 'When your viewers are awake. I know. Revolutionary.']) },
  { ...room('analyse', 'Analyst', [
    ['g', 'Here we find out if anybody actually liked it.'],
    ['w', 'I prefer the word "retention". It hurts the same, but it sounds professional.'],
    ['g', 'What do you look for?'],
    ['w', 'The exact moment people leave. Views are nice, but the leaving point tells us what to fix.'],
    ['g', 'And what have you learned?'],
    ['w', 'If the video says "before we begin", people have already begun leaving.']], ['Who gets the results?', 'The manager. Good news by message. Bad news in person, with a biscuit.']) },
  { ...room('manage', 'Manager', [
    ['g', 'Last stop, the manager. The owner only ever talks to this desk, and this desk talks to everybody else.'],
    ['w', 'You say one sentence, and I turn it into nine sets of instructions. That is management.'],
    ['g', 'Give us an example.'],
    ['w', 'You say "the music is too loud". I brief the editor, and I ask the reviewer to catch it next time. I always check with you first.'],
    ['g', 'And the lessons from the analyst?'],
    ['w', 'They go back up to the trend scout, so the next video starts a little smarter. That is the whole circle.'],
    ['g', 'And that is ES Studio! If you enjoyed the tour, my name is Guide. If you did not, my name is also Guide.']], ['Do you ever sleep?', 'I tried. Four videos knocked on the door.']) },
];

let kit = null, on = false, at = 0, token = 0, paused = false, sayNow = null, asked = false, waits = [], finished = false, exit = () => {};
let guide, me, look = v3(0, 0, 0), see = null, yaw = 0, pitch = 0, dragFrom = null, bob = 0, faded = 0;
const D = v3(0, 0, 0), E = v3(0, 0, 0);
export const touring = () => on;

/* ---------- waiting for things that happen in the 3D scene ---------- */
const STOP = Symbol('stopped');
const until = test => { const t = token; return new Promise((ok, no) => waits.push({ t, test, ok, no })); };
const pause = s => { let left = s; return until(dt => (left -= dt) <= 0); };
function send(path) { guide.path = path.g; me.path = path.m; me.late = path.late ?? 1.500; return until(() => !guide.path.length && !me.path.length); }

/* ---------- talking ---------- */
const nameOf = (who, stop) => who === 'g' ? 'Guide' : who === 'you' ? 'You' : stop.who === 'desk' ? 'Reception' : stop.who === 'barista' ? 'Barista' : STAGES[stageIndex(stop.who)].name;
function voiceFor(who, stop) { // the voices on this PC, with a different pitch for each person
  const all = speechSynthesis.getVoices().filter(x => x.localService && x.lang.startsWith('en')); if (!all.length) return null; const main = all.find(x => /aria|jenny|zira/i.test(x.name)) || all[0]; if (who === 'g') return [main, 1.080];
  const rest = all.filter(x => x !== main), i = Math.max(0, STOPS.indexOf(stop)); return [(rest.length ? rest : all)[i % (rest.length || all.length)], [.85, 1.150, 1, .75, 1.250][i % 5]];
}
async function say(who, text, stop) {
  sayNow = { who, text, stop }; card(); const t = token, need = 1.300 + text.length * .058; let over = false; const quiet = () => voice.speakerMuted || !window.speechSynthesis;
  if (!quiet()) { const got = voiceFor(who, stop); if (got) { const u = new SpeechSynthesisUtterance(text); [u.voice, u.pitch] = got; u.rate = 1.060; u.onend = u.onerror = () => { if (t === token) over = true; }; speechSynthesis.cancel(); speechSynthesis.speak(u); let max = text.length * .13 + 4; await until(dt => over || (max -= dt) <= 0 || quiet()); } else await pause(need); } else await pause(need);
  sayNow = { ...sayNow, done: true }; await pause(.35);
}
async function talk(lines, stop) { for (const [who, text] of lines) { await say(who, text, stop); await answer(stop); } }
async function answer(stop) { if (asked !== 'wait') return; asked = 'done'; card(); await say('you', stop.ask[0], stop); await say('w', stop.ask[1], stop); }

/* ---------- moving ---------- */
const P = a => v3(...a);
function put(stop) { guide.pos.copy(P(stop.guide)); me.pos.copy(P(stop.me)); guide.path = []; me.path = []; see = null; look.copy(eyes('g', stop)); yaw = pitch = 0; const L = kit.lift; if (L.owner === guide) L.owner = null; guide.ride = false; }
async function ride(to, lines, stop) {
  const L = kit.lift, y = guide.pos.y; let done = false; const chat = talk(lines, stop).then(() => { done = true; });
  chat.catch(() => {}); await send({ g: [v3(guide.pos.x + 1, y, Z), v3(13.700, y, .9)], m: [v3(me.pos.x + .4, y, Z), v3(12.3, y, .6)] });
  await until(() => !L.owner || L.owner === guide); L.owner = guide; L.want = y; await until(() => Math.abs(L.y - y) < .01 && L.door > .95);
  await send({ g: [v3(14.5, y, .3), v3(16.150, y, .75)], m: [v3(14.5, y, .3), v3(15.350, y, -.05)], late: .8 }); see = v3(13.5, y + 1.5, .5); guide.ride = true; L.want = to; await until(() => Math.abs(L.y - to) < .01 && L.door > .95); guide.ride = false; guide.pos.y = me.pos.y = to; see = null;
  await send({ g: [v3(14.4, to, .3), v3(12.700, to, Z)], m: [v3(14.4, to, .3), v3(13.700, to, Z)], late: .8 }); L.owner = null; await until(() => done);
}
async function run(i, jump) {
  const mine = ++token; waits.splice(0).forEach(w => w.no(STOP)); window.speechSynthesis?.cancel(); at = i; asked = false; finished = false; sayNow = null; paused = false; const stop = STOPS[i]; card();
  try {
    if (jump || calm.matches) { await fade(1); me.sky = undefined; if (stop.fromSky && !calm.matches) { put(stop); kit.camera.position.set(38, 62, 96); look.set(0, 6, 0); me.sky = 0; await fade(0); await until(dt => (me.sky += dt / 5.5) >= 1); me.sky = undefined; } else { put(stop); await fade(0); } }
    else {
      if (stop.lift !== undefined) await ride(stop.lift, stop.liftLines, stop);
      let done = !stop.walkLines; if (!done) talk(stop.walkLines, stop).then(() => { done = true; }, () => {});
      const y = stop.guide[1], mid = (stop.path || []).map(P), lane = stop.path || y === 0 && stop.lift === undefined ? [] : [v3(guide.pos.x, y, Z), v3(stop.guide[0], y, Z)], lane2 = lane.length ? [v3(me.pos.x, y, Z), v3(stop.me[0], y, Z)] : [];
      if (stop.path?.length > 6) { lane.push(v3(stop.guide[0], y, Z)); lane2.push(v3(stop.me[0], y, Z)); }
      await send({ g: [...mid, ...lane, P(stop.guide)], m: [...mid.map(p => p.clone()), ...lane2, P(stop.me)] }); await until(() => done);
    }
    const host = stop.who && kit.personAt(stop.who); if (host?.seat) await until(() => host.up > .97); // stands up first, then explains
    await talk(stop.lines, stop); if (stop.ask && !asked) { asked = 'offer'; card(); await pause(3.200); await answer(stop); }
    if (i + 1 < STOPS.length) run(i + 1, false); else { finished = true; sayNow = null; see = null; card(); }
  } catch (e) { if (e !== STOP) { console.error(e); if (mine === token) end(); } }
}
async function fade(to) { $('tourfade').style.opacity = to; await pause(.45); }

/* ---------- every frame ---------- */
const eyes = (who, stop) => { if (who === 'g') return E.copy(guide.pos).setY(guide.pos.y + 1.500).clone(); const p = stop.who && kit.personAt(stop.who); return p ? p.eyes.clone() : stop.see ? P(stop.see) : E.copy(guide.pos).setY(guide.pos.y + 1.5).clone(); };
function step(o, dt, speed) { // walks along o.path and returns how fast it went
  let left = speed * dt, moved = 0; while (o.path.length && left > 0) { const q = o.path[0], d = o.pos.distanceTo(q); if (Math.hypot(q.x - o.pos.x, q.z - o.pos.z) > .02) o.dir = Math.atan2(o.pos.x - q.x, o.pos.z - q.z); if (d <= left) { o.pos.copy(q); left -= d; moved += d; o.path.shift(); } else { o.pos.lerp(q, left / d); moved += left; left = 0; } } return moved / Math.max(dt, .001);
}
const turn = (obj, to, k) => { const da = (to - obj.rotation.y + Math.PI * 5) % (Math.PI * 2) - Math.PI; obj.rotation.y += da * k; };
const facing = (from, to) => Math.atan2(from.x - to.x, from.z - to.z); // people look along -z
function tick(dt, time) {
  const stop = STOPS[at]; if (paused) dt = 0; const L = kit.lift;
  const gap = guide.pos.distanceTo(me.pos), gv = step(guide, dt, gap > 3.8 ? .5 : 1.850), mv = step(me, dt, guide.path.length && gap < me.late ? .25 : gap > 2.6 ? 2.150 : 1.750); if (guide.ride) guide.pos.y = me.pos.y = L.y;
  for (const w of [...waits]) if (w.t !== token) { waits.splice(waits.indexOf(w), 1); w.no(STOP); } else if (w.test(dt)) { waits.splice(waits.indexOf(w), 1); w.ok(); }
  if (!on) return;
  const talking = sayNow && !sayNow.done && !paused, speaker = talking ? sayNow.who : null, w = guide.w, k = 1 - Math.exp(-dt * 6);
  kit.stride(w, gv / 1.6, dt); turn(w.root, guide.path.length ? guide.dir : facing(guide.pos, speaker === 'w' ? eyes('w', stop) : me.pos), k); w.root.position.copy(guide.pos);
  if (gv < .1) { w.arms[1].rotation.x = speaker === 'g' ? .85 + Math.sin(time * 2.3) * .22 : .04; w.arms[1].rotation.z = speaker === 'g' ? .18 + Math.sin(time * 1.7) * .1 : 0; w.arms[0].rotation.x = .02; } else w.arms[1].rotation.z = 0; w.head.rotation.x = speaker === 'g' ? Math.sin(time * 6) * .05 : 0;
  // staff turn their chair to the visitor, and back to work afterwards
  kit.people().forEach(p => { const here = p.id === stop.who && me.pos.distanceTo(p.eyes) < 5 && !me.path.length; if (p.seat) { // turns to the visitor, stands up to talk, and sits down again before turning back to work
      const to = here ? facing(p.eyes, me.pos) - p.base : 0, off = Math.abs((to - p.root.rotation.y + Math.PI * 5) % (Math.PI * 2) - Math.PI), was = p.up; if (here || p.up < .05) turn(p.root, to, 1 - Math.exp(-dt * 4)); p.up = here ? (off < .35 || p.up > 0 ? Math.min(1, p.up + dt / 1.1) : 0) : Math.max(0, p.up - dt / 1.1);
      if (p.up || was) { const e = p.up * p.up * (3 - 2 * p.up); p.pose(e); p.top.rotation.x = -.45 * Math.sin(Math.PI * e) + Math.sin(time * .9) * .012; p.eyes.y = p.floor + 1.25 + .36 * e; p.arms.forEach((a, i) => { a.rotation.x = -1.1 * e; a.rotation.y = 0; }); } }
    if (here) { const t = speaker === 'w'; p.head.rotation.set(t ? Math.sin(time * 6.5) * .06 : .02, Math.sin(time * .7) * .08, t ? Math.sin(time * 2.3) * .05 : 0); if (p.seat) p.arms.forEach((a, i) => { a.rotation.x = p.arm[i] += ((t ? (i ? .1 : -.45) + Math.sin(time * 2.6 + i * 2) * .28 : -1.1 * p.up) - p.arm[i]) * (1 - Math.exp(-dt * 7)); }); } });
  // your eyes
  const cam = kit.camera; bob += mv * dt * 4.100; D.set(me.pos.x, me.pos.y + EYE + (calm.matches ? 0 : Math.sin(bob) * .018 * Math.min(1, mv)), me.pos.z);
  if (me.sky !== undefined) { const t = Math.min(1, me.sky), e = t * t * (3 - 2 * t); cam.position.set(38, 62, 96).lerp(D, e); if (e < .001) look.set(0, 6, 0); } else cam.position.copy(D);
  const want = me.path.length ? (me.pos.y % F1 > .05 && !guide.ride && me.path.length > 1 ? E.copy(me.path[0]).setY(me.path[0].y + EYE).lerp(eyes('g', stop), .5) : eyes('g', stop)) : see || (speaker === 'w' ? eyes('w', stop) : speaker === 'g' ? eyes('g', stop).lerp(eyes('w', stop), .22) : eyes('w', stop)); look.lerp(want, 1 - Math.exp(-dt * (me.sky !== undefined ? 1.200 : 2.800)));
  if (!dragFrom) { yaw *= Math.exp(-dt * .7); pitch *= Math.exp(-dt * .7); } cam.up.set(0, 1, 0); cam.lookAt(look); cam.rotateOnWorldAxis(cam.up, yaw); cam.rotateX(pitch);
}

/* ---------- the card at the bottom ---------- */
function card() {
  if (!on) return; const s = STOPS[at], who = sayNow?.who, id = who === 'w' ? s.who : null, pic = id && !['desk', 'barista'].includes(id) ? tile(id, 'big') : `<span class="tile big face ${who || 'g'}">${glyph(who === 'you' ? 'info' : 'mic')}</span>`;
  $('tourcard').innerHTML = `<div class="t-head"><p>Stop ${at + 1} of ${STOPS.length}: <strong>${esc(s.title)}</strong></p><div class="t-bar"><i style="width:${(at + 1) / STOPS.length * 100}%"></i></div></div>
    ${finished ? '<div class="t-say"><p><strong>That was ES Studio</strong>Thank you for visiting.</p></div>' : `<div class="t-say" aria-live="polite">${sayNow ? `${pic}<p><strong>${esc(nameOf(who, s))}</strong>${esc(sayNow.text)}</p>` : '<p>Follow the guide. Drag to look around.</p>'}</div>`}
    <div class="t-acts"><button data-act="tourBack" ${at ? '' : 'disabled'}>Back</button><button data-act="tourPause">${paused ? 'Continue' : 'Pause'}</button>${at + 1 < STOPS.length ? '<button data-act="tourNext">Next stop</button>' : '<button data-act="tourAgain">Start again</button>'}<button data-act="mutespk" aria-pressed="${voice.speakerMuted}">${voice.speakerMuted ? 'Sound on' : 'Sound off'}</button><button class="leave" data-act="tourLeave">Leave tour</button>
    ${s.ask && asked !== 'done' && !finished ? `<button class="askit" data-act="tourAsk" ${asked === 'wait' ? 'disabled' : ''}>Ask: ${esc(s.ask[0])}</button>` : ''}</div>`;
}
const drag = { down: e => { if (e.target.closest('#tourcard')) return; dragFrom = [e.clientX, e.clientY, yaw, pitch]; }, move: e => { if (!dragFrom) return; yaw = Math.max(-2.6, Math.min(2.6, dragFrom[2] + (e.clientX - dragFrom[0]) * .0035)); pitch = Math.max(-.9, Math.min(.9, dragFrom[3] + (e.clientY - dragFrom[1]) * .0035)); }, up: () => { dragFrom = null; } };
const keys = e => { if (e.key === 'Escape') end(); };

export const stops = () => STOPS.map((s, i) => [i, s.title]);
export function start(i = 0, done = () => {}) {
  if (on) return run(i, true); exit = done; on = true; if (voice.state !== 'off') voice.stop(); document.body.classList.add('touring'); $('tour').hidden = false; $('tourfade').style.opacity = 1;
  kit = office3d.beginTour(tick); if (!guide) { const w = kit.walker('guide'), folder = kit.folder(); w.arms[0].add(folder); guide = { w, pos: v3(0, 0, 0), path: [], dir: 0 }; me = { pos: v3(0, 0, 0), path: [] }; } kit.scene.add(guide.w.root);
  addEventListener('pointerdown', drag.down); addEventListener('pointermove', drag.move); addEventListener('pointerup', drag.up); addEventListener('pointercancel', drag.up); addEventListener('keydown', keys); run(i, true);
}
export function end() {
  if (!on) return; on = false; token++; waits.splice(0).forEach(w => w.no(STOP)); window.speechSynthesis?.cancel(); sayNow = null; me.sky = undefined; if (kit.lift.owner === guide) kit.lift.owner = null; guide.ride = false; kit.people().forEach(p => { if (p.seat) { p.root.rotation.y = 0; p.up = 0; p.pose(0); } }); kit.scene.remove(guide.w.root); $('tour').hidden = true; document.body.classList.remove('touring');
  removeEventListener('pointerdown', drag.down); removeEventListener('pointermove', drag.move); removeEventListener('pointerup', drag.up); removeEventListener('pointercancel', drag.up); removeEventListener('keydown', keys); office3d.endTour(); exit();
}
export const acts = {
  tourNext: () => run(Math.min(STOPS.length - 1, at + 1), true), tourBack: () => run(Math.max(0, at - 1), true), tourAgain: () => run(0, true), tourLeave: end,
  tourPause: () => { paused = !paused; if (window.speechSynthesis) paused ? speechSynthesis.pause() : speechSynthesis.resume(); card(); }, tourAsk: () => { asked = 'wait'; card(); },
};
export const refresh = card;
export const debug = () => ({ at, stop: STOPS[at].id, me: me?.pos.toArray().map(n => +n.toFixed(2)), guide: guide?.pos.toArray().map(n => +n.toFixed(2)), waits: waits.length, say: sayNow?.text, up: Object.fromEntries((kit?.people() || []).filter(p => p.seat).map(p => [p.id, +p.up.toFixed(2)])), paused, finished });
