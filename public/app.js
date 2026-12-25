import { STAGES, FLOW, CONNECTIONS, ASSETS, LEVELS, stageIndex } from './data.js';
import { office, FORMATS } from './engine.js';
import * as map from './building.js';
import * as office3d from './office3d.js';
import { tile, glyph } from './icons.js';
import { pub, links } from './details-publish.js';
import { results, lessons, report, notes } from './details-analyse.js';
import { roomDetail, scriptView, assetView, filmView, reviewView, remarks } from './details.js';
import { manager } from './manager.js';
import { voice } from './voice.js';
import * as guided from './tour.js';
import * as walk from './walk.js';
import * as studio from './studio.js';
import * as timeline from './timeline.js';
import * as desk from './desk.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => n.toLocaleString('en');
const stage = v => STAGES[stageIndex(v.stage)];
const doing = v => { const s = stage(v); return v.travel > 0 && !s.gate ? `On its way to the ${s.name.toLowerCase()}` : s.gate ? 'Waiting for you' : office.current(v.stage) === v ? office.status(v) : `Waiting for the ${s.name.toLowerCase()}`; };

// Replace a section only when its content really changed, keeping keyboard focus.
const last = {};
function put(id, html) {
  if (last[id] === html) return; last[id] = html;
  const el = $(id), was = el.contains(document.activeElement) && document.activeElement, key = was && was.dataset.key, mark = key && was.matches('textarea') ? [was.selectionStart, was.selectionEnd] : null, plays = [...el.querySelectorAll('video')].map(m => [m, m.paused]);
  el.innerHTML = html;
  for (const [m, paused] of plays) { const twin = [...el.querySelectorAll('video')].find(x => x.dataset.key === m.dataset.key && x.src === m.src); if (twin) { twin.replaceWith(m); if (!paused) m.play().catch(() => {}); } } // a video you are watching plays on
  if (key) { const now = el.querySelector(`[data-key="${CSS.escape(key)}"]`); now?.focus({ preventScroll: true }); if (mark) now?.setSelectionRange(...mark); }
}
const ICON = { approve: 'check', drop: 'close', video: 'info', play: 'play', apply: 'check' };
const btn = (act, id, label, cls = '') => `<button class="btn ${cls}" data-act="${act}" data-id="${esc(id)}" data-key="${act}-${esc(id)}">${ICON[act] && !cls.includes('plain') ? glyph(label.startsWith('Watch') ? 'play' : ICON[act]) : ''}<span>${label}</span></button>`;

function track(v) {
  const at = stageIndex(v.stage);
  return `<span class="track" aria-hidden="true">${FLOW.map((s, i) => `<i class="${s.gate ? 'g ' : ''}${i < at ? 'done' : i === at ? 'now' : ''}" title="${s.name}">${i === at && !s.gate ? `<b data-bar="${v.id}"></b>` : ''}</i>`).join('')}</span>`;
}

const picked = {}; // your choice of format for each waiting topic. It starts at the trend scout's suggestion
const suggested = v => v.suggest === 'long' ? 'both' : v.suggest || ''; // every long video gets a reel on the same topic, unless you choose otherwise
const formatOf = v => picked[v.id + v.title] || suggested(v);
const FORMAT_INFO = { reel: ['Only a reel', 'About two minutes, upright, for Instagram and YouTube Shorts'], long: ['Only a long video', '8 to 11 minutes, wide, for YouTube'], both: ['Long video and reel', 'Two separate videos on the same topic. The reel is made fresh, not cut from the long one'] };
const formatPick = v => `<div class="fmt" role="group" aria-label="Which videos to make">${Object.entries(FORMAT_INFO).map(([k, [n, what]]) => `<button data-act="format" data-id="${v.id}" data-format="${k}" data-key="fmt-${k}-${v.id}" aria-pressed="${formatOf(v) === k}"><strong>${n}</strong><span>${what}</span>${suggested(v) === k ? '<em>Suggested</em>' : ''}</button>`).join('')}</div><p class="fmtwhy">${v.suggest ? `The trend scout suggests a ${FORMATS[v.suggest]}. ${esc(v.suggestWhy)}${v.suggest === 'long' ? ' A separate reel on the same topic is added.' : ''}` : 'The trend scout made no suggestion for this one. Choose a format.'}${office.live ? ' Approving starts the researcher, which is a paid run.' : ''}</p>`;
const approveBtn = v => btn('approve', v.id, formatOf(v) ? `Approve as a ${FORMATS[formatOf(v)]}` : 'Approve topic', 'main');
const sources = v => !v.sources ? '' : v.sources.some(s => s.found) ? `<p class="srcs">Sources: ${v.sources.filter(s => s.found && /^https?:\/\//i.test(s.url)).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`).join(', ')}</p>` : '<p class="srcs">None of its sources could be matched to the search. Check this one yourself.</p>';

let calmed = null; const resting = () => saving || office.film.on && office.film.phase !== 'plan'; // your switch, or the editor drawing frames right now
function render() {
  if (view === office3d && calmed !== resting()) { calmed = resting(); office3d.save(calmed); }
  if (office.missed && office.live) { toast(office.missed); office.missed = ''; }
  const wait = office.waiting(), logins = office.signIns(), asks = wait.length + logins.length + office.asks().length + office.capped().length + office.stuck().length, busy = STAGES.filter(s => !s.gate && office.current(s.id)).length;
  document.body.classList.toggle('livemode', office.live); put('mode', [['demo', 'Demo'], ['live', 'Live']].map(([k, n]) => `<button data-act="mode" data-id="${k}" data-key="mode-${k}" aria-pressed="${office.live === (k === 'live')}" ${k === 'live' && (office.scout.on || office.desk.on || office.box.on || office.film.on || office.check.on || office.pub.on) ? 'class="busy" title="A real agent is working"' : ''}>${n}</button>`).join('')); put('sample', office.live ? `Live. ${office.realText} Nothing is published without your yes.` : 'Sample data. The agents are simulated and nothing is uploaded.'); put('toknote', office.live ? 'Real numbers from the AI, since you started Live. Costs are in US dollars and close to your bill. The exact bill is in your account at the AI company.' : 'Sample numbers for today.');
  put('summary', office.live ? `Live. ${office.scout.ready === 'failed' ? 'The background program is not running. Start ES Studio on this PC.' : [office.scout.on && 'The trend scout is searching the web.', office.desk.on && 'The researcher is working on a script.', office.box.on && 'The asset collector is preparing a video.', office.film.on && 'The editor is working on a video.', office.check.on && 'The reviewer is checking a video.', office.pub.write && 'The publisher is writing the posts.', office.pub.send && 'The publisher is sending a video.', office.tale.on && 'The analyst is writing a report.'].filter(Boolean).join(' ') || office.realText} ${asks ? `${asks} waiting for you.` : 'Nothing needs you right now.'}${resting() ? ' Rendering mode is on.' : ''}` : office.running ? `${busy} of ${STAGES.filter(s => !s.gate).length} agents working on ${office.videos.length} videos. ${asks ? `${asks} waiting for you.` : 'Nothing needs you right now.'}${resting() ? ' Rendering mode is on.' : ''}` : 'Paused. Nobody is working until you resume.');
  document.title = (asks ? `(${asks}) ` : '') + 'ES Studio';
  $('pause').setAttribute('aria-checked', office.running);
  dock(asks);
  view.update(); monitor();

  if (sel?.id === 'videoGate' && !sel.peek) { last.needs = null; studio.render($('needs')); $('needs').classList.add('studio'); }
  else { studio.stop(); if ($('needs').classList.contains('studio')) { $('needs').classList.remove('studio'); studio.closed(); }
    const mine = wait.filter(v => v.stage === 'topicGate');
    put('needs', mine.length ? mine.map(v => `<article class="ask"><div class="ask-top">${tile(v.stage)}<p class="kind">Approve this topic?</p><small>${v.id}</small></div><h3>${esc(v.title)}</h3><p>${esc(v.why)}</p>${sources(v)}${formatPick(v)}<div class="acts">${approveBtn(v) + btn('drop', v.id, 'Not this one') + btn('video', v.id, 'Details', 'plain')}</div></article>`).join('') : `<p class="empty">No topics are waiting. ${office.live ? 'Start the trend scout in its room to get real ideas.' : 'New ideas will appear here for your decision.'}</p>`); }

  put('videos', office.videos.length ? `<table><thead><tr><th>Video</th><th>Progress</th><th>Right now</th></tr></thead><tbody>${[...office.videos].sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage)).map(v =>
    `<tr class="${stage(v).gate || v.ask ? 'asking' : ''}"><td class="lead">${tile(v.cat)}<div><button class="link" data-act="video" data-id="${v.id}" data-key="v-${v.id}">${esc(v.title)}</button><span>${v.id}, ${esc(v.cat)}${FORMAT_INFO[v.format] ? `, ${FORMATS[v.format]}` : ''}</span></div></td><td>${track(v)}<span>Step ${stageIndex(v.stage) + 1} of ${FLOW.length}</span></td><td><strong>${stage(v).name}</strong><span>${esc(doing(v))}</span></td></tr>`).join('')}</tbody></table>`
    : `<p class="empty">${office.live ? 'No real videos yet. Start the trend scout in its room.' : 'No videos yet. Turn on a category and the trend scout will start.'}</p>`);

  put('cats', `<ul>${office.categories.map(c => `<li class="${c.level ? '' : 'off'}"><div class="cat-head">${tile(c.name)}<strong>${esc(c.name)}</strong><span>${c.level ? office.share(c) + '% of topics' : 'Off'}</span><button class="x" data-act="rmcat" data-id="${esc(c.name)}" data-key="rm-${esc(c.name)}" aria-label="Remove ${esc(c.name)}">Remove</button></div><div class="bar"><b data-cat="${esc(c.name)}" data-share="${office.share(c)}" style="width:${office.share(c)}%"></b></div><div class="seg" role="group" aria-label="Priority for ${esc(c.name)}"><i class="thumb" data-cat="${esc(c.name)}" style="left:${LEVELS.findIndex(x => x[1] === c.level) * 25}%"></i>${LEVELS.map(([n, l]) => `<button data-act="level" data-id="${esc(c.name)}" data-level="${l}" data-key="lv-${esc(c.name)}-${l}" aria-pressed="${c.level === l}">${n}</button>`).join('')}</div></li>`).join('')}</ul>${office.categories.some(c => c.level) ? '' : '<p class="empty">Every category is off, so the trend scout has nothing to look for. Set one to Low or higher.</p>'}${office.suggestion ? `<div class="tip"><p><strong>Analyst suggests</strong> ${esc(office.suggestion.text)}</p>${btn('apply', 'x', 'Apply')}${btn('dismiss', 'x', 'Ignore', 'plain')}</div>` : ''}`);

  put('conn', connections()); put('keys', keysPane()); slideControls();
  const max = Math.max(...office.results.map(x => x.yt + x.ig));
  put('results', office.live ? results() : !office.results.length ? `<p class="empty">No results yet.</p>` : `<p class="legend"><span><i class="yt"></i>YouTube views</span><span><i class="ig"></i>Instagram views</span></p><table><thead><tr><th>Video</th><th>Views</th><th class="n">Likes</th><th class="n">Watched</th><th>What the analyst found</th></tr></thead><tbody>${office.results.map(x => `<tr><td>${esc(x.title)}</td><td><div class="views" title="YouTube ${num(x.yt)}, Instagram ${num(x.ig)}"><i class="yt" style="width:${x.yt / max * 100}%"></i><i class="ig" style="width:${x.ig / max * 100}%"></i></div><span>${num(x.yt)} and ${num(x.ig)}</span></td><td class="n">${num(x.likes)}</td><td class="n">${x.watched}%</td><td class="${x.good ? 'good' : 'bad'}"><strong>${x.good ? 'Worked' : 'Fix next time'}</strong> ${esc(x.finding)}</td></tr>`).join('')}</tbody></table>`);
  put('lessons', office.live ? lessons() : office.lessons.map(l => `<li>${esc(l)}</li>`).join('') || '<li>None yet.</li>');
  put('log', office.log.map(l => `<li><time>${l.time}</time><p><strong>${esc(l.who)}</strong> ${esc(l.text)}${l.id ? ` <em>${esc(l.id)}</em>` : ''}</p></li>`).join(''));
  put('tokens', tokenTable()); mutes();
  put('people', `<h2>The team</h2><ul>${STAGES.filter(s => !s.gate).map(s => { const v = office.current(s.id); return `<li><button data-act="fly" data-id="${s.id}" data-key="pp-${s.id}" class="${v ? 'on' : ''}">${tile(s.id, 'big')}<span><strong>${s.name}</strong>${v ? esc(`${office.status(v)}: ${v.title}`) : office.live && s.id === 'manage' ? 'Takes your instructions' : !office.real(s.id) ? 'Not connected yet' : office.live ? office.waitText(s.id) : s.support ? 'All connections work' : 'Waiting for work'}${v && !s.support ? `<i><b data-bar="${v.id}"></b></i>` : ''}</span></button></li>`; }).join('')}</ul><p>${office.live ? `Live. ${office.realText}` : 'Sample data. The agents are simulated and nothing is uploaded.'}</p>`);
  if (open) renderDialog();
  bars();
}
function bars() {
  document.querySelectorAll('[data-bar]').forEach(b => { const v = office.find(b.dataset.bar); if (v) b.style.width = (office.current(v.stage) === v ? office.progress(v) * 100 : 0) + '%'; });
  view.progress(); live();
}

// iPhone-style controls
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const DOCK = [['home', 'home', 'Office'], ['needs', 'bell', 'Needs you'], ['manage:talk', 'mic', 'Manager'], ['manage:videos', 'videos', 'Videos'], ['scout:cats', 'cats', 'Categories'], ['analyse:results', 'analyse', 'Results']];
function dock(n) { put('dock', DOCK.map(([id, g, label]) => { const [r, t] = id.split(':'), on = id === 'home' ? !sel : id === 'needs' ? !!sel && (!!stageOf(sel.id).gate || sel.id === 'publish' && !!office.current('publish')?.ask || ['research', 'assets', 'edit', 'review', 'publish', 'analyse'].includes(sel.id) && (!!office.capped(sel.id).length || office.stuck().some(v => v.stage === sel.id)) || sel.id === 'edit' && !!office.current('edit')?.ask) : sel?.id === r && sel.tab === t; return `<button data-act="go" data-id="${id}" data-key="${id}" ${on ? 'aria-current="true"' : ''}>${glyph(g)}<span>${label}</span>${id === 'needs' && n ? `<em>${n}</em>` : ''}</button>`; }).join('')); }

// Sections are redrawn on change, so slide thumbs and bars from where they were.
const was = {};
function slideControls() {
  for (const el of document.querySelectorAll('#cats .thumb, #cats .bar b')) {
    const prop = el.classList.contains('thumb') ? 'left' : 'width', key = prop + el.dataset.cat, now = el.style[prop];
    if (was[key] !== undefined && was[key] !== now && !calm.matches) el.animate([{ [prop]: was[key] }, { [prop]: now }], { duration: 420, easing: 'cubic-bezier(.3,1.35,.5,1)' });
    was[key] = now;
  }
}
// Glass buttons catch the light under the pointer.
document.addEventListener('pointermove', e => { const b = e.target.closest?.('.btn'); if (b) { const r = b.getBoundingClientRect(); b.style.setProperty('--x', e.clientX - r.left + 'px'); b.style.setProperty('--y', e.clientY - r.top + 'px'); } }, { passive: true });
// Slide to approve: only dragging the knob counts, a stray tap on the track does nothing.
const fill = el => el.parentElement.style.setProperty('--v', el.value / 100);
document.addEventListener('pointerdown', e => { if (e.target.id !== 'slide') return; const r = e.target.getBoundingClientRect(); if (e.clientX - r.left > 72) e.preventDefault(); });
document.addEventListener('input', e => { if (e.target.id === 'slide') fill(e.target); });
document.addEventListener('change', async e => { const who = e.target.dataset.modelFor; if (who) { const no = await office.setModel(who, e.target.value); return toast(no.error || `${stageOf(who).name}: ${e.target.selectedOptions[0].textContent.split(',')[0]}.`); } if (e.target.id !== 'slide') return; if (Number(e.target.value) >= 95) acts.approve(e.target.dataset.id); else { e.target.value = 0; fill(e.target); } });

// 3D camera controls and the card for the room you flew to
let view = map, sel = null; // sel is the room whose monitor is open: { id, tab, peek }
const stageOf = id => STAGES[stageIndex(id)];
const PANES = { scout: [['live', 'Live screen'], ['cats', 'Categories']], edit: [['live', 'Live screen'], ['cut', 'Timeline']], analyse: [['live', 'Live screen'], ['results', 'How people reacted']], manage: [['talk', 'Talk'], ['videos', 'All videos'], ['tokens', 'Tokens'], ['log', 'Office log'], ['live', 'Live screen']], tech: [['live', 'Live screen'], ['conn', 'Connections'], ['keys', 'Settings']], topicGate: [['needs', 'Topics']], videoGate: [['needs', 'Videos']] };
const panes = id => stageOf(id).gate || id === 'manage' ? PANES[id] : [...(PANES[id] || [['live', 'Live screen']]), ['guide', 'Instructions']];
function monitor() {
  const m3 = view === office3d, { mode, followId } = m3 ? office3d.state() : {}, f = followId && office.find(followId);
  const b = (id, label, on, name) => `<button data-act="cam" data-id="${id}" data-key="cam-${id}" ${on ? 'aria-pressed="true"' : ''} ${name ? `aria-label="${name}"` : ''}>${label}</button>`;
  put('cam', m3 ? '<button data-act="walk" data-key="walk">Walk around</button>' + b('follow', f ? `Following ${f.id}` : 'Follow a video', mode === 'follow') + b('frontView', 'Whole office', mode === 'front') + b('cityView', 'See the city', mode === 'city') + b('out', '−', false, 'Zoom out') + b('in', '+', false, 'Zoom in') + b('full', document.fullscreenElement ? 'Exit full screen' : 'Full screen') + (f ? `<p>${esc(f.title)}<span>${esc(stage(f).name)}: ${esc(doing(f))}</span></p>` : '') : '');
  const box = $('monitor'), open = sel && !sel.peek; if (voice.state !== 'off' && !(open && sel.tab === 'talk')) voice.stop(); box.hidden = !open; $('stage').classList.toggle('inroom', !!open); if (!open) return;
  const s = stageOf(sel.id), tabs = panes(sel.id), v = office.current(s.id);
  put('mon-head', `${tile(s.id, 'big')}<div class="who"><h2>${s.name}</h2><p>${s.gate ? (s.id === 'topicGate' ? 'Nothing is researched until you approve the topic.' : 'Nothing goes to the publisher until you approve the video.') : v ? esc(`${office.status(v)}: ${v.title}`) : esc(s.job)}</p></div>${tabs.length > 1 ? `<div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" aria-selected="${k === sel.tab}" data-act="tab" data-id="${k}" data-key="tab-${k}">${n}</button>`).join('')}</div>` : ''}${m3 ? `<button class="btn" data-act="peek" data-id="${s.id}" data-key="peek">See the room</button>` : ''}<button class="round" data-act="cam" data-id="home" data-key="mon-close" aria-label="Back to the whole office">${glyph('close')}</button>`);
  document.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== sel.tab; });
  if (sel.tab === 'live') { put('live-pane', roomDetail(s)); askPublish(v); }
  if (sel.tab === 'cut') timeline.render($('cut-pane')); else timeline.stop();
  if (sel.tab === 'talk') talk();
  if (sel.tab === 'guide') {
    const list = office.guidesFor(s.id); put('guides', list.length ? orders(list) : '<p class="empty">No instructions yet. This agent works from its standard steps.</p>'); const own = office.live && office.style?.[s.id] || [];
    put('house', own.length ? `<h3>Your video style</h3><p class="note">${office.real(s.id) ? 'Taken from the videos you already made. This agent reads it before every job, and your instructions above come first.' : 'Taken from the videos you already made. This agent will follow it once it is connected.'} To change a line, edit STYLE.md in the project folder.</p><ul class="plain">${own.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '');
    put('askman', `<button class="btn main" data-act="askman" data-id="${s.id}" data-key="askman">${glyph('mic')}<span>Ask the manager</span></button>`);
  }
}
const orders = (list, edit) => `<ul class="guides">${list.map(g => `<li class="${g.on ? '' : 'paused'}">${edit ? tile(g.agent) : `<span class="mark ${g.kind}">${glyph(g.kind === 'do' ? 'check' : 'close')}</span>`}<p>${edit ? `<strong>${stageOf(g.agent).name}</strong> ` : ''}${g.kind === 'do' ? '' : edit ? 'avoid: ' : 'Avoid: '}${esc(g.text)}<span>${g.once ? (g.used ? 'Used on one video, now finished' : g.on ? 'Next video only' : 'Turned off') : g.on ? 'Every video' : 'Turned off'}${g.used && !g.once ? `, followed on ${g.used} so far` : ''}</span></p>${edit ? `${g.once && g.used ? '' : `<button class="switch" role="switch" aria-checked="${g.on}" aria-label="Use this instruction: ${esc(g.text)}" data-act="guideon" data-id="${g.id}" data-key="go-${g.id}"><i></i></button>`}<button class="x" data-act="guiderm" data-id="${g.id}" data-key="gr-${g.id}" aria-label="Remove instruction: ${esc(g.text)}">Remove</button>` : ''}</li>`).join('')}</ul>`;

// Everything is filled in. The publisher presses Publish only after your OK, and you can still change the words.
function askPublish(v) {
  const el = $('pubask'); if (!el || el.dataset.id === v.id) return; const p = office.post(v); el.dataset.id = v.id;
  el.innerHTML = `<div class="ask pubask"><p class="kind">Publish this video?</p><p>Both pages are filled in. Nothing is public yet.</p><label for="pubtitle">Title</label><textarea id="pubtitle" rows="2" maxlength="100">${esc(p.title)}</textarea><label for="pubtext">Description</label><textarea id="pubtext" rows="3" maxlength="500">${esc(p.text)}</textarea><button class="btn main big" data-act="publish" data-id="${v.id}">Publish on both</button><button class="btn" data-act="recall" data-id="${v.id}">Back to video check</button></div>`;
}
document.addEventListener('input', e => { if (e.target.dataset.shot) { const had = remarks.count(e.target.dataset.id); remarks.set(e.target.dataset.id, e.target.dataset.shot, e.target.value); if (remarks.count(e.target.dataset.id) !== had) render(); } });
document.addEventListener('input', e => { const t = e.target; if (t.dataset.pub) { const armed = pub.sure; pub.type(t.dataset.id, t.dataset.pub, t.dataset.k, t.value); const n = document.querySelector(`label[for="${t.id}"] em`), yt = t.dataset.pub.startsWith('youtube'); if (n) n.textContent = t.dataset.k === 'title' ? `${t.value.length} of 100` : yt ? `${new TextEncoder().encode(t.value).length} of 5000` : `${t.value.length} of 2200`; if (armed) render(); } if (t.id === 'pb-when') { pub.when = t.value; pub.sure = ''; } if (t.dataset.anote) { notes.set(t.dataset.anote, t.value); const n = document.querySelector('label[for="an-note"] em'); if (n) n.textContent = `${t.value.length} of 2000`; } });
document.addEventListener('change', e => { const t = e.target; if (t.dataset.pub) pub.save(t.dataset.id).then(no => { if (no.error) toast(no.error); render(); }); if (t.dataset.pubacc) { pub.pick(t.dataset.pubacc, t.value); render(); } if (t.id === 'pb-when') render(); if (t.dataset.anote) saveNote(t.dataset.anote).then(no => { if (no.error) toast(no.error); }); });
async function saveNote(id) { if (!notes.has(id)) return {}; const text = notes.get(id), no = await office.ask({ action: 'seen', id, text }); if (!no.error && notes.get(id) === text) notes.delete(id); return no; }
document.addEventListener('input', e => { const v = office.find($('pubask')?.dataset.id); if (v?.ask && e.target.id === 'pubtitle') v.post.title = e.target.value.replace(/\s+/g, ' '); if (v?.ask && e.target.id === 'pubtext') v.post.text = e.target.value.replace(/\s+/g, ' '); });

// Connections, watched by the technician
const CONN = { ok: ['Working', 'ok'], down: ['Broken', 'bad'], fixing: ['Being repaired', 'busy'], you: ['Needs your sign-in', 'you'] };
function connections() {
  if (office.live) { return `<ul class="conns">${(office.scout.ready?.ai || []).filter(a => a.on).map(a => `<li class="${a.works ? 'ok' : 'you'}">${tile(a.id, 'big')}<div><strong>${a.name}</strong><span>${a.id === office.mainAI()?.id ? 'First choice' : 'Backup'}</span></div><em>${a.works ? 'Key works' : a.works === false ? 'Key refused' : a.saved ? 'Saved, not tested' : 'No key yet'}</em></li>`).join('')}${['YouTube', 'Instagram'].map(n => { const B = office.pub.buffer, a = pub.account(n.toLowerCase()); return `<li class="${a && !a.problem ? 'ok' : 'you'}">${tile(n.toLowerCase(), 'big')}<div><strong>${n}</strong><span>${a ? `${esc(a.name)}, through Buffer` : 'Connected through Buffer'}</span></div><em>${a ? a.problem ? 'Needs you' : 'Connected' : B.on ? 'Checking' : B.saved ? 'Not found' : 'No Buffer key yet'}</em>${a?.problem || B.error ? `<small>${esc(a?.problem || B.error)}</small>` : ''}</li>`; }).join('')}</ul>`; }
  return `${office.signIns().map(p => `<div class="ask"><div class="ask-top">${tile(p.conn)}<p class="kind">Sign in to ${esc(p.id)} again</p></div><p>Your password stays with you, so this is the one repair the technician cannot do alone. In this sample nothing opens. The real button will take you to ${esc(p.id)}.</p><div class="acts"><button class="btn main" data-act="signed" data-id="${p.conn}" data-key="signed-${p.conn}">${glyph('check')}<span>I have signed in</span></button></div></div>`).join('')}
    <ul class="conns">${CONNECTIONS.map(c => { const st = office.connection(c.id), p = office.problems.find(x => x.conn === c.id); return `<li class="${CONN[st][1]}">${tile({ trends: 'scout', library: 'assets', ai: 'tokens', render: 'edit' }[c.id] || c.id, 'big')}<div><strong>${c.name}</strong><span>${p ? esc(p.title) : c.use}</span></div><em>${CONN[st][0]}</em>${p ? `<ol class="fixflow" aria-label="Repair steps">${stageOf('tech').steps.map((t, i) => `<li class="${i < p.step ? 'done' : i === p.step ? 'now' : ''}">${t}</li>`).join('')}</ol>` : `<small>Answers in ${c.ms} ms</small>`}</li>`; }).join('')}</ul>
    <div class="conn-foot"><div><h3>Repaired today</h3><ul class="fixes">${office.fixes.map(f => `<li><time>${f.time}</time><p><strong>${esc(f.title)}</strong> ${esc(f.fix)}</p></li>`).join('')}</ul></div>
    <div><h3>See a repair happen</h3><p class="sub">Nothing real is connected yet, so you can break something safely and watch.</p><div class="replies"><button data-act="fault" data-id="upload">Stop a YouTube upload</button><button data-act="fault" data-id="process">Instagram gets stuck</button><button data-act="fault" data-id="login">Sign-in expires</button></div></div></div>`;
}

// Conversation with the manager
const VOICE = { off: 'Press the microphone to talk, or type.', listening: 'Listening. Speak now.', thinking: 'The manager is thinking.', speaking: 'The manager is speaking. Press the microphone to interrupt.' };
function talk() {
  const list = manager.messages, p = manager.plan, n = list.length;
  const before = last.chat;
  put('chat', list.map((m, i) => `<div class="msg ${m.from}"><p>${esc(m.text)}</p>${i === n - 1 && !manager.typing && m.chips ? `<div class="replies">${m.chips.map(c => `<button data-act="chip" data-id="${esc(c)}" data-key="chip-${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}${m.go ? `<button class="link" data-act="go" data-id="${m.go}" data-key="mgo-${i}">${m.goLabel}</button>` : ''}</div>`).join('') + (manager.typing ? '<div class="msg manager"><p class="dots3" aria-label="The manager is thinking"><i></i><i></i><i></i></p></div>' : ''));
  const LV = { 0: 'Off', 1: 'Low priority', 2: 'Medium priority', 4: 'High priority' };
  put('plan', p ? `<div class="plan"><h3>Ready to send</h3><ul>${p.orders.map((o, i) => `<li>${tile(o.agent)}<p><strong>${stageOf(o.agent).name}</strong> ${o.kind === 'avoid' ? 'avoid: ' : ''}${esc(o.text)}</p><button class="x" data-act="unplan" data-id="orders" data-n="${i}" aria-label="Leave out: ${esc(o.text)}">Leave out</button></li>`).join('')}${p.cats.map((c, i) => `<li>${tile(c.name)}<p><strong>${esc(c.name)}</strong> ${LV[c.level]}</p><button class="x" data-act="unplan" data-id="cats" data-n="${i}" aria-label="Leave out: ${esc(c.name)}">Leave out</button></li>`).join('')}</ul><div class="plan-acts"><button class="btn main" data-act="plan" data-id="yes" data-key="pl-yes">${glyph('check')}<span>Send to the team</span></button>${p.orders.length ? `<div class="seg two" role="group" aria-label="How long it applies"><button data-act="plan" data-id="always" data-key="pl-a" aria-pressed="${!p.once}">Every video</button><button data-act="plan" data-id="once" data-key="pl-o" aria-pressed="${p.once}">Next video only</button></div>` : ''}<button class="btn plain" data-act="plan" data-id="no" data-key="pl-no">Cancel</button></div></div>` : '');
  if (before !== last.chat || talk.plan !== last.plan) { $('chat').scrollTop = 1e6; if (before !== undefined && small.matches && sel?.id === 'manage' && !$('talk-pane').hidden) $('say').scrollIntoView({ block: 'end' }); } talk.plan = last.plan;
  put('team', office.guides.length ? orders(office.guides, true) : '<p class="empty">Nothing yet. What you agree with the manager appears here, and you can switch it off at any time.</p>');
  $('mic').className = voice.state + (voice.micMuted ? ' muted' : ''); $('mic').setAttribute('aria-pressed', voice.state !== 'off'); put('mic', glyph(voice.micMuted ? 'micoff' : 'mic')); $('mic').setAttribute('aria-label', voice.state === 'off' ? 'Talk to the manager' : voice.state === 'speaking' ? 'Interrupt and talk' : 'Stop talking');
  $('voicenote').textContent = voice.note || (voice.micMuted ? 'The microphone is muted. Type, or turn it on at the top.' : VOICE[voice.state]);
}
document.querySelector('#say .send').innerHTML = glyph('send');
const small = matchMedia('(max-width:760px),(max-height:520px)'); // here the conversation scrolls with the page
// API keys: typed here, kept in a file on this PC, never shown again
const SERVICES = [['anthropic', 'Claude', 'Runs the agents: topics, scripts, reviews and the manager.', 'platform.claude.com'], ['gemini', 'Google Gemini', 'Thumbnails and images.', 'aistudio.google.com'], ['openai', 'OpenAI', 'Another AI for the agents, and for images.', 'platform.openai.com'], ['youtube', 'YouTube Data', 'Views, likes and comments on public videos.', 'console.cloud.google.com'], ['buffer', 'Buffer', 'Posts to your YouTube and Instagram, only after your yes, and reads their views. The key must allow posting, uploading media and reading insights.', 'publish.buffer.com/settings/api']];
let keyState = null, keyNote = {}, keyBusy = '';
let weather = {}, cityNote = '';
async function getWeather(city) { cityNote = city === undefined ? '' : 'Looking up the weather.'; if (cityNote) render(); try { const r = await fetch('/api/weather', city === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city }) }), d = await r.json(); cityNote = d.error || ''; if (!d.error) { weather = d; office3d.setWeather(d); } } catch { cityNote = city === undefined ? '' : 'ES Studio is not answering. Is it still running on this PC?'; } if (sel?.tab === 'keys') render(); }
let saving = false; try { saving = localStorage.getItem('es-studio-rendering') === '1'; } catch {}
function aiPane() { // on or off for each AI, and the order they are tried in
  const R = office.scout.ready; if (!R?.catalog) return `<div class="empty">${R?.ready !== undefined ? 'ES Studio was updated. Open “Stop”, then “Start” in the project folder, and refresh this page.' : R === 'failed' ? 'The background program is not running. Open “Start” in the project folder on this PC.' : 'Checking.'}</div>`; const main = R.ai.find(a => a.state === 'ready'), n = R.ai.length;
  return `<p class="sub">The one at the top does the work, unless you choose a model for an agent below. If it cannot start, for example because its credit is used up, the next one that is on takes over.</p>
    <ol class="ailist">${R.ai.map((a, i) => { const m = R.catalog.find(m => m.ai === a.id && m.std), st = !a.on ? ['Off', ''] : a.state === 'key' ? ['Needs a key', 'bad'] : a.state === 'sdk' ? ['Package missing', 'bad'] : a.works === false ? ['Key refused', 'bad'] : a === main ? ['Used first', 'ok'] : ['Backup', 'busy'];
      return `<li class="${a.on ? '' : 'off'}"><b>${i + 1}</b>${tile(a.id, 'big')}<div class="k-main"><strong>${a.name}</strong><span>Normally ${m.name}. $${m.in} per million tokens read, $${m.out} written</span></div><em class="${st[1]}">${st[0]}</em>
      <div class="ai-acts"><button class="round" data-act="aiup" data-id="${a.id}" data-key="aiup-${a.id}" aria-label="Move ${a.name} up" ${i ? '' : 'disabled'}>↑</button><button class="round" data-act="aidown" data-id="${a.id}" data-key="aidown-${a.id}" aria-label="Move ${a.name} down" ${i < n - 1 ? '' : 'disabled'}>↓</button><button class="switch" role="switch" aria-checked="${a.on}" aria-label="Use ${a.name}" data-act="aion" data-id="${a.id}" data-key="aion-${a.id}"><i></i></button></div></li>`; }).join('')}</ol>
    <p class="note">An AI that is on receives your categories and instructions, and its runs are charged to your account there. Google Gemini is not in this list, because Google limits how its search results may be stored and shown. Its key is still useful for images later.</p>
    <h3>A model for each agent</h3><p class="sub">Use a cheaper model for simple jobs and a stronger one for hard jobs. Only you change this. The manager never does. The price is in dollars per million tokens read and written.</p>${modelPane(R)}`;
}
function modelPane(R) {
  return `<ul class="modellist">${STAGES.filter(s => !s.gate).map(s => { const pick = R.models[s.id] || '', [first, ...rest] = office.teamFor(s.id), want = R.catalog.find(m => m.id === pick), off = want && R.ai.find(a => a.id === want.ai).state !== 'ready' && R.ai.find(a => a.id === want.ai);
    const note = off ? `${off.name} ${off.state === 'key' ? 'has no key' : off.state === 'sdk' ? 'is not installed' : 'is off'}, so ${first ? `${first.model.name} does this` : 'nobody can do this'}.` : !first ? 'No AI is ready.' : office.real(s.id) ? `${first.model.name} works now.${rest.length ? ` Backup: ${rest[0].model.name}.` : ' No backup is on.'}` : 'Counts once this agent is real.';
    return `<li>${tile(s.id)}<div><label for="model-${s.id}">${s.name}</label><span class="${off || !first ? 'bad' : ''}">${note}</span></div><select id="model-${s.id}" data-model-for="${s.id}"><option value="" ${pick ? '' : 'selected'}>Follow the list above</option>${R.ai.map(a => `<optgroup label="${a.name}${a.state === 'off' ? ' (off)' : a.state === 'key' ? ' (no key)' : ''}">${R.catalog.filter(m => m.ai === a.id).map(m => `<option value="${m.id}" ${m.id === pick ? 'selected' : ''}>${m.name}, ${m.fit} ($${m.in} / $${m.out}${m.long ? ', more for long jobs' : ''})</option>`).join('')}</optgroup>`).join('')}</select></li>`; }).join('')}</ul>`;
}
async function moveAI(id, by) { const list = [...office.scout.ready.ai], i = list.findIndex(a => a.id === id), to = i + by; if (i < 0 || to < 0 || to >= list.length) return; [list[i], list[to]] = [list[to], list[i]]; const no = await office.setAI(list); toast(no.error || `${list[0].name} is now at the top.`); }
function limitPane() { // the most a video or a month may cost
  const L = office.limits, box = (id, label, n, hint) => `<div><label for="${id}">${label}</label><div class="money"><span aria-hidden="true">$</span><input id="${id}" type="number" min="0.1" max="10000" step="any" inputmode="decimal" autocomplete="off" placeholder="No limit" value="${n ?? ''}" aria-describedby="${id}-h"></div><small id="${id}-h">${hint}</small></div>`;
  return `<h3 id="limits">Spending limits</h3>${!L ? `<div class="empty">${office.scout.ready && office.scout.ready !== 'failed' ? 'ES Studio was updated. Open “Stop”, then “Start” in the project folder, and refresh this page.' : 'The background program is not running.'}</div>` : `<p class="sub">Approved videos go from agent to agent by themselves. Before each paid step, ES Studio estimates the cost. If the step could go over a limit, it waits and asks you.</p>
    <form id="limitform" class="limits">${box('lim-video', 'Most for one video, in US dollars', L.video, 'Counts from the moment you approve the topic.')}${box('lim-month', 'Most in one month, in US dollars', L.month, 'Counts every agent, including the search for topics.')}<button class="btn main">Save limits</button></form>
    <p class="note">Leave a box empty for no limit. The amounts are estimates, and a step that has started is always finished, so the real cost can end up a little over.</p>`}`;
}
function keysPane() {
  return `<h3 class="first">Rendering mode</h3><div class="saver"><p id="savert">Free the graphics chip while you render a video. Traffic, visitors and agents without work stand still, the weather effects switch off, and the 3D picture is slowed down. Agents with work carry on. It also switches on by itself while the editor makes pictures or a video.</p><button class="switch" role="switch" aria-checked="${saving}" aria-labelledby="savert" data-act="saving" data-key="saving"><i></i></button></div>
    <h3>Weather in the city</h3><form id="cityform" class="cityform"><label for="cityname">Your city</label><div><input id="cityname" maxlength="80" autocomplete="off" placeholder="For example London"><button class="btn main">Save city</button>${weather.city ? '<button type="button" class="btn plain" data-act="citydel">Remove</button>' : ''}</div><p class="note" role="status">${esc(cityNote) || (weather.city ? `Showing ${esc(weather.city)}${weather.temp === undefined ? ', but the weather is not available right now' : `, ${Math.round(weather.temp)}°`}.` : 'No city chosen, so nothing is sent.')} The entrance clock and the town outside show the real weather there. Rendering mode switches the weather effects off. The city name goes to Open-Meteo, a free weather service.</p></form>
    ${limitPane()}
    <h3>Which AI does the work</h3>${aiPane()}
    <h3>API keys</h3><p class="sub">Paste each key here yourself. It is saved in a file on this PC and never shown again, not even to you. Do not say a key aloud or send it in a chat.</p>
    ${keyState === 'failed' ? '<div class="empty">The settings could not be read. Restart ES Studio and try again.</div>' : `<ul class="keylist">${SERVICES.map(([id, name, use, where]) => { const k = keyState?.[id] || {}, st = keyBusy === id ? ['Checking', 'busy'] : k.works === true ? ['Key works', 'ok'] : k.works === false ? ['Key refused', 'bad'] : k.saved ? ['Saved, not tested', 'busy'] : ['No key yet', 'none']; return `<li>${tile(id, 'big')}<div class="k-main"><strong>${name}</strong><span>${use}</span><small>Get one at ${where}</small></div><em class="${st[1]}">${st[0]}</em>
      <form data-key-form="${id}"><input type="password" name="key" autocomplete="off" spellcheck="false" maxlength="400" aria-label="${name} key" placeholder="${k.saved ? 'Paste a new key to replace it' : 'Paste the key'}"><button class="btn main">Save</button>${k.saved ? `<button type="button" class="btn" data-act="keytest" data-id="${id}">Test</button><button type="button" class="btn plain" data-act="keyrm" data-id="${id}">Remove</button>` : ''}</form>${keyNote[id] ? `<p class="k-note" role="status">${esc(keyNote[id])}</p>` : ''}</li>`; }).join('')}</ul>`}
    <p class="note">Testing only asks the service whether it accepts the key, and costs nothing. You sign in to YouTube and Instagram at Buffer, never here.</p>`;
}
async function keyCall(id, action, key) {
  keyBusy = action === 'test' ? id : ''; keyNote = {}; if (keyBusy) render();
  try { const r = await fetch('/api/keys', id ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action, key }) } : {}), d = await r.json(); if (d.anthropic) keyState = d; else if (!id) keyState = 'failed'; if (d.error && id) keyNote = { [id]: d.error }; return r.ok && !d.error; }
  catch { if (!id) keyState = 'failed'; else keyNote = { [id]: 'ES Studio is not answering. Is it still running on this PC?' }; return false; } finally { keyBusy = ''; render(); }
}

function mutes() { for (const [id, off, on, off2, name] of [['micmute', voice.micMuted, 'mic', 'micoff', 'microphone'], ['spkmute', voice.speakerMuted, 'speaker', 'speakeroff', 'speaker']]) { put(id, glyph(off ? off2 : on)); const b = $(id); b.classList.toggle('muted', off); b.setAttribute('aria-pressed', off); b.title = `${off ? 'Unmute' : 'Mute'} ${name}`; b.setAttribute('aria-label', `Mute ${name}`); } }
const redraw = () => { mutes(); if (guided.touring()) guided.refresh(); if (sel?.tab === 'talk') talk(); };
manager.on(redraw); manager.onReply = t => voice.reply(t); voice.changed = redraw;
voice.partial = t => { $('saytext').value = t; }; voice.heard = t => { $('saytext').value = ''; if (!manager.send(t)) voice.listen(); };
document.addEventListener('fullscreenchange', () => render());

// Numbers and bars that move all the time are filled in here, without redrawing the panel around them.
const short = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
// Dollars. Live shows what the background program worked out from each run. Demo has only sample numbers, at the price of Claude Opus 5.6
const cost = id => !office.live ? (office.tokens[id].in * 4 + office.tokens[id].out * 20) / 1e6 : id === 'research' ? office.desk.spent : id === 'assets' ? office.box.spent : id === 'edit' ? office.film.spent : id === 'review' ? office.check.spent : id === 'publish' ? office.pub.spent : id === 'scout' ? Math.max(0, office.spent - office.desk.spent - office.box.spent - office.film.spent - office.check.spent - office.pub.spent - office.tale.spent) : id === 'analyse' ? office.tale.spent : 0;
const money = n => n > 0 && n < .01 ? 'under $0.01' : '$' + n.toFixed(2);
function live() {
  const all = office.tokens, sum = id => all[id].in + all[id].out, top = Math.max(1, ...Object.keys(all).map(sum));
  document.querySelectorAll('[data-tok]').forEach(e => { const [id, k] = e.dataset.tok.split('-');
    const t = k === 'cost' ? money(id === 'all' ? Object.keys(all).reduce((n, x) => n + cost(x), 0) : cost(id)) : id === 'all' ? short(Object.keys(all).reduce((n, x) => n + (k === 'sum' ? sum(x) : all[x][k]), 0)) : short(k === 'avg' ? Math.round(sum(id) / (all[id].jobs || 1)) : k === 'sum' ? sum(id) : all[id][k]);
    if (e.textContent !== t) e.textContent = t; });
  document.querySelectorAll('[data-tokbar]').forEach(e => { const [id, k] = e.dataset.tokbar.split('-'); e.style.width = all[id][k] / top * 100 + '%'; });
  const id = sel?.id, v = id && all[id] && office.current(id);
  document.querySelectorAll('#live-pane [data-step]').forEach(e => { e.style.width = (v ? v.p * 100 : 0) + '%'; });
  watchDesk();
}
// The agent's own screen, drawn smoothly while you watch it
let deskRaf = 0, deskT = 0;
const DESK = { live: 'Live', paused: 'On hold', replay: 'Replay of the last job', idle: 'Waiting for work', ask: 'Waiting for your OK', off: 'Not connected yet', ready: 'Ready', setup: 'Not ready yet', past: 'Last run', watch: 'Latest numbers' };
let deskOn = null; // a new screen is drawn at once, so it never flashes black
function watchDesk() { if (!deskRaf && $('live')?.offsetParent) deskRaf = requestAnimationFrame(deskFrame); }
function deskFrame(now) { deskRaf = 0; const c = $('live'); if (!c?.offsetParent || !sel) return; if (c !== deskOn || now - deskT > (resting() ? 245 : 28)) { deskT = now; deskOn = c; const st = desk.draw(c, sel.id, now / 1000, true), b = $('livestate'); if (b && b.dataset.s !== st) { b.dataset.s = st; b.textContent = DESK[st]; } } deskRaf = requestAnimationFrame(deskFrame); }
const tokenTable = () => `<div class="tiles4 totals"><div><strong data-tok="all-cost"></strong><span>Cost, about</span></div><div><strong data-tok="all-sum"></strong><span>All agents</span></div><div><strong data-tok="all-in"></strong><span>Read in</span></div><div><strong data-tok="all-out"></strong><span>Written out</span></div></div>${office.live && office.limits ? `<p class="note">This month has cost about $${office.month.toFixed(2)}${office.limits.month === null ? ', with no monthly limit' : ` of your $${office.limits.month.toFixed(2)} limit`}. <button class="link" data-act="limits" data-key="tk-lim">Change the limits</button></p>` : ''}<p class="legend"><span><i class="tin"></i>Read in</span><span><i class="tout"></i>Written out</span></p><table><thead><tr><th>Agent</th><th>Tokens</th><th class="n">Read in</th><th class="n">Written out</th><th class="n">Total</th><th class="n">Per video</th><th class="n">Cost</th></tr></thead><tbody>${STAGES.filter(s => !s.gate).map(s => `<tr><td class="lead">${tile(s.id)}<button class="link" data-act="fly" data-id="${s.id}" data-key="tk-${s.id}">${s.name}</button></td><td><div class="views"><i class="tin" data-tokbar="${s.id}-in"></i><i class="tout" data-tokbar="${s.id}-out"></i></div></td>${['in', 'out', 'sum', 'avg', 'cost'].map(k => `<td class="n" data-tok="${s.id}-${k}"></td>`).join('')}</tr>`).join('')}</tbody></table>`;

// Detail window
let open = null;
const steps = (s, v) => `<ol class="steps">${(v ? office.steps(v) : s.steps).map((t, i) => `<li class="${v && i < v.step ? 'done' : v && i === v.step ? 'now' : ''}">${t}<span>${v ? (i < v.step ? 'Done' : i === v.step ? 'Working on it' : '') : ''}</span></li>`).join('')}</ol>`;
function videoBody(v) {
  const s = stage(v), at = stageIndex(v.stage), past = id => at > stageIndex(id);
  let h = `<p class="where">${v.id}, ${esc(v.cat)}. ${FORMAT_INFO[v.format] ? `${FORMATS[v.format][0].toUpperCase() + FORMATS[v.format].slice(1)}. ` : ''}${esc(s.name)} since ${v.since}.</p>${track(v)}`;
  if (v.note) h += `<p class="change"><strong>Change requested by ${v.noteFrom === 'You' ? 'you' : 'the reviewer'}</strong> ${esc(v.note)}</p>`;
  if (v.notes.length && v.stage !== 'videoGate') h += `<h3>Your comments</h3>${studio.noteList(v)}`;
  if (!s.gate) h += `<h3>What the ${s.name.toLowerCase()} is doing</h3>${office.live ? `<p>${office.real(s.id) ? esc((s.id === (v.who || 'research') && v.error) || office.status(v) + '.') : `The ${s.name.toLowerCase()} is not connected yet. ${v.film ? 'The finished video waits here.' : v.assets ? 'The narration, pictures and models are ready and wait here.' : 'This topic is approved and waits here.'}`} <button class="link" data-act="toroom" data-id="${s.id}" data-key="dlg-room">Open the room</button></p>` : office.current(v.stage) === v ? steps(s, v) : `<p>Waiting while the ${s.name.toLowerCase()} finishes another video.</p>`}`;
  h += `<h3>The idea</h3><p>${esc(v.why)}</p><p class="quote">Opening line: ${esc(v.hook)}</p>${sources(v)}`;
  if (v.research) h += scriptView(v);
  else if (v.sources && !past('research')) h += `<h3>Scenes</h3><ol class="beats">${v.beats.map(b => `<li>${esc(b)}</li>`).join('')}</ol>`;
  if (past('research') && !v.research) h += `<h3>Script outline</h3><ol class="beats">${v.beats.map(b => `<li>${esc(b)}</li>`).join('')}</ol>`;
  if (v.film || v.draft) h = h.replace('<h3>The idea</h3>', () => filmView(v) + '<h3>The idea</h3>');
  if (v.assets) h += assetView(v); else if (past('assets')) h += `<h3>Collected assets</h3><table class="assets"><tbody>${ASSETS.map(a => `<tr class="${a[1] === 'No licence' ? 'out' : ''}"><td>${a[0]}</td><td>${a[1]}</td><td>${a[2]}</td></tr>`).join('')}</tbody></table>`;
  if (office.live) { if (v.review || v.measured) h += `<h3>What the reviewer found</h3>${reviewView(v)}`; } else if (past('review')) h += `<h3>Review report</h3><ul class="checks"><li>Every claim matched to a source</li><li>One frame per second checked, plus every scene change</li><li>Captions match the voice</li>${v.fixed ? `<li>Fixed after review: ${esc(v.fixed)}</li>` : ''}</ul>`;
  if (v.stage === 'topicGate') h += `<h3>Which videos to make</h3>${formatPick(v)}<div class="decide">${approveBtn(v)}${btn('drop', v.id, 'Not this one')}</div>`;
  if (office.live && v.report) h += `<h3>What the analyst found</h3>${report(v)}`; if (office.live && links(v)) h += `<h3>Where it is published</h3>${links(v)}`; if (v.stage === 'videoGate') h += `<div class="decide">${btn('watch', v.id, 'Watch and decide', 'main')}</div>`;
  if (v.ask && v.stage === 'edit') h += `<div class="decide">${btn('toroom', 'edit', 'Look at the pictures', 'main')}</div>`; else if (v.ask) h += `<div class="decide">${btn('askpub', v.id, 'Look and publish', 'main')}</div>`;
  return h;
}
function roomBody(s) {
  const all = office.at(s.id), v = all[0];
  return `<p>${s.job}</p><h3>${v ? `Working on “${esc(v.title)}”` : 'Usual steps'}</h3>${steps(s, v)}${v ? btn('video', v.id, 'Open this video') : `<p class="empty">Nothing on the desk. Work arrives from the previous room.</p>`}<h3>Hands over</h3><p>${s.makes}</p>${all.length > 1 ? `<h3>Next in line</h3><ul>${all.slice(1).map(x => `<li>${esc(x.title)}</li>`).join('')}</ul>` : ''}`;
}
function renderDialog() {
  const v = open.kind === 'video' && office.find(open.id), s = open.kind === 'room' && STAGES[stageIndex(open.id)];
  if (!v && !s) return close();
  put('dlg', `<div class="dlg-head">${tile(v ? v.cat : s.id, 'big')}<h2 id="dlg-title">${esc(v ? v.title : s.name)}</h2><button class="round" data-act="close" data-key="close" aria-label="Close">${glyph('close')}</button></div>${v ? videoBody(v) : roomBody(s)}`);
}
function show(kind, id) { open = { kind, id }; last.dlg = null; renderDialog(); if (open && !$('dialog').open) $('dialog').showModal(); $('dialog').scrollTop = 0; bars(); }
function close() { open = null; if ($('dialog').open) $('dialog').close(); }
$('dialog').addEventListener('close', () => { open = null; });
$('dialog').addEventListener('click', e => { if (e.target === $('dialog')) close(); });

let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500); }

const copyPost = async (id, k, what) => { const v = office.find(id), p = v.post.posts.find(p => p.key === k); try { await navigator.clipboard.writeText(pub.value(v, p, what)); toast('Copied.'); } catch { toast('Copying is not allowed here. Select the words and copy them.'); } };
const acts = {
  pause: () => office.toggle(),
  close,
  room: id => acts.fly(id),
  gate: id => acts.fly(id),
  go: id => { const [r, t] = id.split(':'); if (id === 'home') acts.cam('home'); else if (id === 'needs') { const l = [...new Set([...office.asks(), ...office.waiting()].map(v => v.stage))]; for (const w of ['research', 'assets', 'edit', 'review', 'publish', 'analyse']) if ((office.capped(w).length || office.stuck().some(v => v.stage === w)) && !l.includes(w)) l.push(w); if (office.signIns().length) l.push('tech'); const to = l[(l.indexOf(sel?.id) + 1) % l.length] || (sel?.id === 'topicGate' ? 'videoGate' : 'topicGate'); acts.fly(to, null, to === 'tech' ? 'conn' : undefined); } else acts.fly(r, null, t); },
  video: id => office.find(id)?.stage === 'videoGate' && !(sel?.id === 'videoGate') ? acts.watch(id) : show('video', id),
  fly: (id, el, tab) => { const same = sel?.id === id && !sel.peek; sel = { id, tab: tab || panes(id)[0][0] }; if (view === office3d && !same) office3d.focus(id); $('mon-body').scrollTop = 0; render(); },
  tab: id => { sel.tab = id; if (id === 'keys' && !keyState) keyCall(); $('mon-body').scrollTop = 0; render(); },
  peek: id => { sel = { id, tab: panes(id)[0][0], peek: true }; office3d.peek(id); render(); },
  cam: id => {
    if (id === 'full') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => toast('Full screen is not available here.')); return; }
    if (id === 'in' || id === 'out') { if (view === office3d) office3d.zoom(id === 'in' ? .72 : 1.38); return; }
    sel = null;
    if (view === office3d) { if (id === 'follow') { const list = [...office.videos].sort((a, b) => a.id.localeCompare(b.id)), i = list.findIndex(v => v.id === office3d.state().followId); if (!list.length) return toast('No videos to follow yet.'); office3d.follow(list[(i + 1) % list.length].id); } else office3d[id](); }
    render();
  },
  format: (id, el) => { const v = office.find(id); if (v) { picked[v.id + v.title] = el.dataset.format; render(); } },
  approve: async id => { const v = office.find(id), topic = v?.stage === 'topicGate', format = topic ? formatOf(v) : ''; if (topic && !format) return toast('Choose a format first.'); close(); const no = await office.approve(id, format); toast(no?.error ? no.error : topic ? office.live ? `Approved as a ${FORMATS[format]}. The researcher has it.` : `Approved as a ${FORMATS[format]}. The researcher has it.` : office.live ? 'Video approved. The publisher writes the posts, then asks you before anything goes out.' : 'Video approved. The publisher fills in the pages and asks you before publishing.'); },
  publish: id => { if (office.publish(id)) toast('Publishing on YouTube and Instagram.'); else { toast('The title is empty. Write one first.'); $('pubtitle')?.focus(); } },
  recall: id => { if (office.recall(id)) { toast('Taken back. Nothing was published.'); acts.watch(id); } },
  pbwrite: async id => { const no = await office.write(id); toast(no.error || 'The publisher writes the posts.'); }, pbwriteonce: async id => { const no = await office.write(id, true); toast(no.error || 'Allowed this once. The publisher writes the posts.'); }, pbstop: () => office.ask({ action: 'stop', agent: 'publish' }),
  pbon: async (id, el) => { const p = office.find(id).post.posts.find(p => p.key === el.dataset.n); pub.sure = ''; p.on = !p.on; render(); const no = await pub.save(id); if (no.error) toast(no.error); },
  pbpriv: async (id, el) => { const v = office.find(id); v.post.privacy = el.dataset.n; pub.sure = ''; render(); const no = await office.ask({ action: 'post', id, privacy: el.dataset.n }); if (no.error) toast(no.error); }, pbcover: async (id, el) => { const v = office.find(id); v.post.cover = Number(el.dataset.n); render(); const no = await office.ask({ action: 'post', id, cover: v.post.cover }); if (no.error) toast(no.error); },
  pbwhen: id => { pub.late = id === 'late'; pub.sure = ''; if (pub.late && !pub.when) { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); pub.when = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); } render(); },
  pbask: async id => { const v = office.find(id), no = pub.missing(v); if (no) return toast(no); await pub.save(id); pub.sure = `${v.id}|${v.film.at}|`; render(); document.querySelector('.pb-ask')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); document.querySelector('[data-key="pb-noyet"]')?.focus({ preventScroll: true }); }, pbnoyet: () => { pub.sure = ''; render(); },
  pbyes: async (id, el) => { if (el.disabled || pub.sure !== `${id}|${office.find(id)?.film.at}|`) return; el.disabled = true; const late = pub.late, no = await pub.yes(id); render(); toast(no.error || (late ? 'The publisher uploads the video and plans the posts.' : 'The publisher is sending your video.')); },
  pbback: async (id, el) => { const no = await office.ask({ action: 'back', id, key: el.dataset.n }); toast(no.error || 'Taken back. It will not go out.'); }, pbthere: async (id, el) => { const no = await office.ask({ action: 'settle', id, key: el.dataset.n, there: true }); toast(no.error || 'Marked as published.'); }, pbnot: async (id, el) => { const no = await office.ask({ action: 'settle', id, key: el.dataset.n, there: false }); toast(no.error || 'It can be sent again now.'); },
  anreport: async id => { const w = await saveNote(id), no = w.error ? w : await office.tell(id); toast(no.error || 'The analyst writes the report.'); }, anonce: async id => { const no = await office.tell(id, true); toast(no.error || 'Allowed this once. The analyst writes the report.'); }, anstop: () => office.ask({ action: 'stop', agent: 'analyse' }), annums: async () => { const no = await office.ask({ action: 'numbers' }); toast(no.error || 'These are the newest numbers Buffer has.'); },
  anclose: async id => { const no = await office.ask({ action: 'close', id }); toast(no.error || 'Finished. Its numbers stay under Results.'); }, anopen: async (id, el) => { const no = await office.ask({ action: 'open', id, key: el.dataset.n }); toast(no.error || 'Its views are counted from now on.'); },
  anlesson: async (id, el) => { const no = await office.ask({ action: 'lesson', key: id, on: el.getAttribute('aria-checked') !== 'true' }); if (no.error) toast(no.error); }, anforget: async id => { const no = await office.ask({ action: 'lesson', key: id, remove: true }); if (no.error) toast(no.error); },
  pbfinish: async id => { const no = await office.ask({ action: 'finish', id }); toast(no.error || 'Finished. The links stay in the video.'); }, pbchan: async () => { const no = await office.ask({ action: 'channels' }); if (no.error) toast(no.error); },
  pbcopy: (id, el) => copyPost(id, el.dataset.n, 'text'), pbcopyt: (id, el) => copyPost(id, el.dataset.n, 'title'),
  askpub: id => { close(); acts.fly(office.find(id)?.stage || 'publish'); },
  drop: async id => { const topic = office.find(id)?.stage === 'topicGate'; close(); const no = await office.drop(id); toast(no?.error ? no.error : topic ? office.live ? 'Topic dropped.' : 'Topic dropped. The trend scout will find another.' : 'Video dropped.'); },
  level: (id, el) => office.setLevel(id, Number(el.dataset.level)),
  rmcat: id => { office.removeCategory(id); toast(`Removed ${id}.`); },
  apply: () => { const s = office.suggestion; if (!office.categories.some(c => c.name === s.cat)) office.addCategory(s.cat); office.setLevel(s.cat, s.level); toast(`${s.cat} set to low priority.`); },
  settings: () => { acts.fly('tech', null, 'keys'); if (!keyState || keyState === 'failed') keyCall(); },
  saving: () => { saving = !saving; try { localStorage.setItem('es-studio-rendering', saving ? '1' : '0'); } catch {} toast(saving ? 'Rendering mode is on. Only the agents with work keep moving.' : 'Rendering mode is off.'); render(); },
  citydel: () => getWeather(''),
  mode: k => { if (office.live === (k === 'live')) return; office.setMode(k === 'live'); toast(office.live ? `Live. Only real work is shown now. ${office.realText}` : 'Demo. Everything you see is simulated.'); if (office.live && !keyState) keyCall(); },
  scoutcount: n => { office.scout.count = Number(n); render(); }, scoutgo: () => office.findTopics(office.scout.count || 3), scoutstop: () => office.ask({ action: 'stop' }),
  toroom: id => { close(); acts.fly(id); },
  research: async id => { const no = await office.research(id); toast(no.error || 'The researcher has it.'); }, once: async id => { const no = await office.research(id, true); toast(no.error || 'Allowed this once. The researcher has it.'); }, limits: () => { acts.settings(); setTimeout(() => { $('limits')?.scrollIntoView({ block: 'start' }); }, 60); }, researchstop: () => office.ask({ action: 'stop', agent: 'research' }),
  collect: async id => { const no = await office.collect(id); toast(no.error || 'The asset collector has it.'); }, collectonce: async id => { const no = await office.collect(id, true); toast(no.error || 'Allowed this once. The asset collector has it.'); }, collectfresh: async id => { const no = await office.collect(id, false, true); toast(no.error || 'The asset collector makes a new plan.'); }, collectstop: () => office.ask({ action: 'stop', agent: 'assets' }),
  cut: async id => { const no = await office.cut('cut', id); toast(no.error || 'The editor has it.'); }, cutonce: async id => { const v = office.find(id), no = await office.cut('cut', id, { once: true }); toast(no.error || 'Allowed this once. The editor has it.'); }, cutfresh: async id => { const no = await office.cut('cut', id, { fresh: true }); toast(no.error || 'The editor makes a new shot plan.'); }, cutstop: () => office.ask({ action: 'stop', agent: 'edit' }),
  inspect: async id => { const no = await office.inspect(id); toast(no.error || 'The reviewer has it.'); }, inspectonce: async id => { const no = await office.inspect(id, true); toast(no.error || 'Allowed this once. The reviewer has it.'); }, inspectstop: () => office.ask({ action: 'stop', agent: 'review' }),
  skipcheck: async id => { const no = await office.ask({ action: 'skip', id }); toast(no.error || 'The video waits for you in your video check.'); }, reopen: async id => { close(); const no = await office.ask({ action: 'reopen', id }); toast(no.error || 'Back in your video check.'); },
  draft: async id => { const no = await office.cut('draft', id); toast(no.error || 'The editor makes a quick draft.'); }, film: async id => { const no = await office.cut('film', id); toast(no.error || 'The editor makes the video now.'); },
  fixgo: async id => { const list = remarks.list(id), no = await office.cut('fix', id, { remarks: list }); if (!no.error) remarks.clear(id); toast(no.error || 'The editor changes the shots you marked.'); render(); },
  jump: (at, el) => { const m = el.closest('.film')?.querySelector('video'); if (m) { m.currentTime = Number(at); m.play().catch(() => {}); } },
  aiup: id => moveAI(id, -1), aidown: id => moveAI(id, 1), aion: async id => { const list = office.scout.ready.ai.map(a => a.id !== id ? a : { ...a, on: !a.on, state: a.on ? 'off' : a.saved ? 'ready' : 'key' }), a = list.find(a => a.id === id), no = await office.setAI(list); toast(no.error || `${a.name} is ${a.on ? a.saved ? 'on' : 'on. It still needs a key' : 'off'}.`); },
  keytest: id => keyCall(id, 'test'), keyrm: async id => { if (await keyCall(id, 'remove')) toast('Key removed from this PC.'); },
  tour: () => { if (view !== office3d) return toast('The tour needs 3D, which is not available here.'); open = null; $('tourpick').innerHTML = guided.stops().map(([i, t]) => `<button data-act="tourgo" data-id="${i}"><b>${i + 1}</b>${esc(t)}</button>`).join(''); $('tourdlg').showModal(); },
  tourgo: i => { $('tourdlg').close(); sel = null; const back = office.live; office.setMode(false, false); render(); guided.start(Number(i), () => { sel = null; office.setMode(back, false); render(); }); }, tourclose: () => $('tourdlg').close(), ...guided.acts,
  walk: () => { if (view !== office3d) return toast('Walking needs 3D, which is not available here.'); open = null; sel = null; render(); walk.start(() => { sel = null; render(); }, id => document.querySelector(`.tag[data-id="${id}"]`)?.click()); }, ...walk.acts,
  mic: () => voice.toggle(),
  mutemic: () => { voice.muteMic(!voice.micMuted); toast(voice.micMuted ? 'Microphone muted. ES Studio is not listening.' : 'Microphone on. Press it in the manager’s room to talk.'); },
  mutespk: () => { voice.muteSpeaker(!voice.speakerMuted); toast(voice.speakerMuted ? 'Speaker muted. Replies stay as text.' : 'Speaker on. The manager answers aloud when you talk.'); },
  chip: t => manager.send(t),
  plan: k => k === 'yes' ? manager.confirm() : k === 'no' ? manager.cancel() : manager.setOnce(k === 'once'),
  unplan: (kind, el) => manager.removeOrder(kind, Number(el.dataset.n)),
  askman: id => { acts.fly('manage', null, 'talk'); $('saytext').value = `Tell the ${stageOf(id).name.toLowerCase()} to `; $('saytext').focus(); },
  guideon: id => office.toggleGuide(id),
  guiderm: id => { office.removeGuide(id); toast('Instruction removed.'); },
  signed: id => { office.signedIn(id); toast('Thanks. The technician carries on.'); },
  fault: id => { if (!office.breakIt(id, office.current('publish')?.step === 0 ? office.current('publish') : null)) toast('That connection is already being repaired.'); },
  dismiss: () => office.dismissSuggestion(),
  deskbig: () => { document.fullscreenElement ? document.exitFullscreen() : document.querySelector('.desk').requestFullscreen?.().catch(() => {}); },
  watch: id => { close(); studio.open(id); acts.fly('videoGate'); studio.render($('needs')); },
  ...timeline.acts, tlmake: async () => { const r = await timeline.acts.tlmake(); if (r) toast(r.error || 'The video is made again with your changes. It comes back to your video check.'); }, tlsend: async () => { const r = await timeline.acts.tlsend(); if (r) toast(r.error || 'Your comments are with the team. The video comes back to you.'); },
  timeline: id => { close(); timeline.open(id); acts.fly('edit'); sel.tab = 'cut'; render(); },
  ...studio.acts, rvsend: async () => { if (office.live) { const no = await studio.sendLive(); return toast(no.error || (no.script ? 'The researcher has your comments and writes a new script.' : 'The editor has your comments. The reviewer checks them, then the video comes back to you.')); } const n = studio.acts.rvsend(); toast(n === 1 ? 'Your comment is with the reviewer.' : `Your ${n} comments are with the reviewer.`); },
};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) acts[el.dataset.act]?.(el.dataset.id, el); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('g[data-act]')) { e.preventDefault(); acts[e.target.dataset.act](e.target.dataset.id, e.target); } });
document.addEventListener('submit', e => { e.preventDefault();
  if (e.target.id === 'addcat') { const n = $('catname').value; if (!n.trim()) return $('catname').focus(); if (office.addCategory(n)) { $('catname').value = ''; toast(`Added ${n.trim()} at low priority.`); } else toast('That category is already on the list.'); }
  if (e.target.dataset.keyForm) { const id = e.target.dataset.keyForm, box = e.target.elements.key, k = box.value; if (!k.trim()) return box.focus(); box.value = ''; keyCall(id, 'save', k).then(ok => { if (ok) keyCall(id, 'test'); }); }
  if (e.target.id === 'limitform') { const read = id => { const x = $(id); return x.value.trim() === '' && !x.validity.badInput ? null : Number(x.value); }; office.setLimits(read('lim-video'), read('lim-month')).then(no => toast(no.error || 'Limits saved.')); }
  if (e.target.id === 'cityform') { const n = $('cityname').value.trim(); if (n) getWeather(n); else $('cityname').focus(); }
  if (e.target.id === 'say') { const t = $('saytext').value; if (voice.state !== 'off') voice.stop(); if (manager.send(t)) $('saytext').value = ''; $('saytext').focus(); } });

put('tourbtn', glyph('tour') + '<span>Office tour</span>'); put('gear', glyph('key')); put('tourx', glyph('close'));
office.start();
try { office3d.draw($('building'), u => u.id === 'clock' ? acts.settings() : u.video ? acts.video(u.video) : acts.fly(u.id, null, u.id === 'tech' && office.signIns().length ? 'conn' : undefined), () => { sel = null; render(); }); view = office3d; office3d.save(calmed = resting()); $('building').classList.add('three'); }
catch (e) { console.warn('3D is not available here, showing the flat map instead.', e); map.draw($('building')); }
getWeather(); setInterval(() => { if (weather.city) getWeather(); }, 10 * 60e3);
if (office.live) keyCall();
office.on('change', render); office.on('tick', bars);
render();
