// Simulated office. The interface only talks to this object, so real agents can replace it later.
import { STAGES, TOPICS, CATEGORIES, PAST, CONNECTIONS, FAULTS, stageIndex } from './data.js';

export const STEP_SECONDS = 9; // long enough to watch each step on the agent's screen
const MAX_ACTIVE = 4, KEY = 'content-office-categories';
const GUIDE_KEY = 'es-studio-guidance';
// What each agent does while your comments on a video are being worked on
const MISSION = {
  read: { review: ['Watching the marked sections', 'Understanding each comment', 'Choosing who fixes what', 'Briefing the team'] },
  fix: { research: ['Reading your comment', 'Checking the facts again', 'Rewriting that part', 'Handing over the new lines'], assets: ['Reading your comment', 'Finding a better match', 'Checking the licence', 'Replacing the old file'], edit: ['Opening the marked sections', 'Making your changes', 'Fitting voice and captions', 'Rendering both formats'] },
  check: { review: ['Comparing with your comments', 'Checking each marked section', 'Checking facts and captions', 'Watching the whole video again'] },
};
const ORDER = ['research', 'assets', 'edit'];
const ANSWER = { research: 'The words in this part were rewritten and checked again.', assets: 'The picture or music in this part was replaced.', edit: 'This part was edited again to match your comment.' };
// Works out from your words who has to fix something. An empty answer means the reviewer has to ask.
const HINTS = {
  research: /\b(facts?|true|untrue|incorrect|numbers?|source|claims?|explain\w*|understand\w*|confus\w*|words?|wording|sentence|script|story|information|detail\w*|dates?|names?|mistake|example|unclear|says?|said|jargon|simpler)\b/gi,
  assets: /\b(images?|pictures?|photos?|models?|3d|clips?|footage|background|music|song|icons?|logo|visuals?|show\w*|ship|animation|drawing|diagram|map)\b/gi,
  edit: /\b(slow\w*|fast\w*|long\w*|short\w*|cut|captions?|subtitles?|text|fonts?|colou?rs?|loud\w*|quiet\w*|volume|voice|transitions?|zoom|timing|speed|moves?|effects?|sound|blur\w*|size|big\w*|small\w*|boring|pause|late|early|remove|delete)\b/gi,
};
export function understand(text) {
  const n = ORDER.map(id => [id, (text.match(HINTS[id]) || []).length]); if (/\b(loud|quiet|volume|captions?|subtitles?|slow\w*|fast\w*)\b/i.test(text)) n[2][1] += 2;
  if (/\b(loud\w*|quiet\w*|volume)\b/i.test(text)) n[1][1] = Math.max(0, n[1][1] - 1); // music that is too loud needs the editor, not new music
  const top = Math.max(...n.map(x => x[1])); return top ? n.filter(x => x[1] >= top * .3).map(x => x[0]) : [];
}
const listeners = { change: [], tick: [] };
const emit = k => listeners[k].forEach(f => f());
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
// Sample token use: [read in, written out] so far today, then per second of work.
const TOKENS = { scout: [96000, 7200, 900, 70], research: [412000, 38500, 3900, 360], assets: [74000, 5100, 700, 50], edit: [128000, 21000, 1200, 200], review: [286000, 12800, 2700, 120], publish: [31000, 4400, 300, 45], analyse: [118000, 9300, 1100, 90], manage: [52000, 6900, 600, 80], tech: [21000, 3100, 500, 60] };
let nextId = 4, topicCursor = {};

function loadCategories() {
  try { const c = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(c) && c.every(x => typeof x.name === 'string' && typeof x.level === 'number')) return c; } catch {}
  return CATEGORIES.map(c => ({ ...c, level: c.level ? 4 : 0 }));
}

function loadGuides() {
  try { const g = JSON.parse(localStorage.getItem(GUIDE_KEY)); if (Array.isArray(g)) return g.filter(x => x && typeof x.text === 'string' && STAGES.some(s => s.id === x.agent)); } catch {}
  return [];
}

// Demo keeps the simulation. Live has its own videos, log and token counts, and only shows what really happened.
export const FORMATS = { reel: 'reel', long: 'long video', both: 'long video and a reel' };
const SEEN_KEY = 'es-studio-live-seen', MODE_KEY = 'es-studio-mode', NOTES_KEY = 'es-studio-notes', mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, PARTS = ['running', 'videos', 'results', 'log', 'lessons', 'suggestion', 'tokens', 'lastDone', 'problems', 'fixes'];
const blank = () => ({ running: true, videos: [], results: [], log: [], lessons: [], suggestion: null, tokens: Object.fromEntries(Object.keys(TOKENS).map(id => [id, { in: 0, out: 0, jobs: 0, step: 0, history: [] }])), lastDone: {}, problems: [], fixes: [], nextId: 1, had: [], spent: 0 });
let away = null; // the parts of the mode you are not looking at

export const office = {
  live: false, had: [], spent: 0, limits: null, month: 0, // your spending limits, and what this month has cost
  scout: { on: false, searches: [], error: '', code: '', stop: null, note: '' }, // the real trend scout
  desk: { on: false, id: '', searches: [], step: 0, model: '', spent: 0, cost: 0, by: '' }, // the real researcher
  film: { on: false, id: '', phase: '', step: '', n: 0, of: 0, spent: 0, cost: 0, by: '' }, // the real editor
  pub: { on: false, id: '', wid: '', sid: '', spent: 0, cost: 0, by: '', sent: 0, buffer: { saved: false, on: false, list: [], error: '', code: '' } }, // the real publisher
  tale: { on: false, id: '', spent: 0, cost: 0, by: '', after: 0, news: { on: false, error: '', code: '', at: 0 } }, taught: [], others: [], // the real analyst, its lessons, and your earlier posts
  check: { on: false, id: '', phase: '', n: 0, of: 0, spent: 0, cost: 0, by: '' }, // the real reviewer
  box: { on: false, id: '', phase: '', n: 0, of: 0, query: '', looks: [], pics: [], model: '', spent: 0, cost: 0, by: '' }, // the real asset collector
  teamFor(agent) { // the model you chose for this agent first, then the backups. The background program decides the same way
    const R = this.scout.ready; if (!R?.catalog) return []; const ready = R.ai.filter(a => a.state === 'ready').map(a => ({ ...a, model: R.catalog.find(m => m.ai === a.id && m.std) })), pick = R.catalog.find(m => m.id === R.models[agent]), first = pick && ready.find(a => a.id === pick.ai);
    return first ? [{ ...first, model: pick }, ...ready.filter(a => a !== first)] : ready;
  },
  mainAI() { return this.teamFor('scout')[0]; },
  setModel(agent, model) { const R = this.scout.ready; if (R?.models) { R.models = { ...R.models }; if (model) R.models[agent] = model; else delete R.models[agent]; } emit('change'); return this.ask({ action: 'model', agent, model }); },
  setAI(list) { const r = this.scout.ready; if (r?.ai) r.ai = list; emit('change'); return this.ask({ action: 'ai', list: list.map(a => ({ id: a.id, on: a.on })) }); },
  waitText(id) { return { research: 'Waiting for a topic', assets: 'Waiting for a script', edit: 'Waiting for a collected video', review: 'Waiting for a finished video', publish: 'Waiting for an approved video', analyse: 'Waiting for a published video' }[id] || this.scoutReady(); },
  scoutReady() { const r = this.scout.ready; return r?.ready ? 'Ready to look for topics' : 'Needs setting up'; },
  setMode(live, keep = true) {
    if (live === this.live) return; const other = away || blank(); away = { nextId, had: this.had, spent: this.spent }; for (const k of PARTS) away[k] = this[k];
    for (const k of PARTS) this[k] = other[k]; nextId = other.nextId; this.had = other.had || []; this.spent = other.spent || 0; this.live = live;
    if (keep) try { localStorage.setItem(MODE_KEY, live ? 'live' : 'demo'); } catch {} emit('change');
  },
  savedMode() { try { return localStorage.getItem(MODE_KEY) === 'live'; } catch { return false; } },
  real(id) { return !this.live || ['scout', 'research', 'assets', 'edit', 'review', 'publish', 'analyse'].includes(id); }, realText: 'Every agent that makes, publishes or measures videos is real now.', // which agents may show work
  // The Live office runs in the background program. This page only shows it, and asks for things.
  watchLive() { if (typeof EventSource === 'undefined') return; const src = new EventSource('/api/live/watch'); src.onmessage = e => this.showLive(JSON.parse(e.data)); src.onerror = () => { if (this.scout.ready !== 'failed') { this.scout.ready = 'failed'; emit('change'); } }; },
  showLive(d) {
    const when = t => { const x = new Date(t); return x.toDateString() === new Date().toDateString() ? x.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : x.toLocaleDateString([], { day: 'numeric', month: 'short' }); }, L = this.live ? this : away ??= blank(), first = !this.scout.seen, was = new Map(L.videos.map(v => [v.id, v]));
    const make = v => { const old = was.get(v.id); return { rounds: 0, note: '', noteFrom: '', version: 1, notes: [], mission: '', path: [], loops: 0, step: 0, p: 0, ...v, since: when(v.since), held: !['scout', 'topicGate'].includes(v.stage) && v.id !== w?.id && v.id !== g?.id && v.id !== f?.id && v.id !== c?.id && v.id !== wr?.id && v.id !== sd?.id && v.id !== tl?.id, ask: pubReady(v) || v.stage === 'edit' && !!v.looks && !!v.shots && !v.cut && !v.error && v.id !== f?.id, notes: this.liveNotes(v), mission: v.auto && v.stage === 'review' ? 'check' : v.auto && v.stage === 'edit' ? 'fix' : '', need: (v.stage === 'research' && !v.go && v.id !== w?.id) || (v.stage === 'assets' && !v.collect && v.id !== g?.id) || (v.stage === 'edit' && !v.cut && v.id !== f?.id && (!v.looks || !!v.error)) || (v.stage === 'review' && !v.inspect && v.id !== c?.id) || pubStuck(v) || v.stage === 'analyse' && !v.over && !v.tell && v.id !== tl?.id && !!v.error, ...(v.id === tl?.id ? { step: 1, p: .5 } : {}), ...(v.id === wr?.id ? { step: 0, p: .5 } : v.id === sd?.id ? { step: sd.phase === 'upload' ? 1 : 2, p: sd.phase === 'upload' ? sd.n / 100 : .5 } : {}), ...(v.id === f?.id ? { p: f.of ? f.n / f.of : 0 } : {}), ...(v.id === c?.id ? { step: { measure: 0, frames: 1, look: 2 }[c.phase], p: c.phase === 'look' ? .5 : c.of ? c.n / c.of : 0 } : {}), ...(v.id === w?.id ? { step: w.step, p: w.p } : {}), travel: old ? old.stage !== v.stage ? 5 : old.travel || 0 : 0 }; }, j = d.job, w = d.work, u = d.research, g = d.gather, k = d.assets, f = d.cut, y = d.edit, c = d.check, z = d.review, wr = d.words, sd = d.send, pb = d.publish, tl = d.tell, an = d.analyse;
    const pubBusy = v => v.stage !== 'publish' || v.write || v.id === wr?.id || v.id === sd?.id, pubStuck = v => !pubBusy(v) && (!v.post || !!v.error || v.post.posts.some(p => ['failed', 'unsure'].includes(p.state))), pubReady = v => !pubBusy(v) && !pubStuck(v) && !v.post.posts.some(p => ['queued', 'handing', 'sending', 'scheduled'].includes(p.state));
    L.videos = d.videos.map(make); if (j) L.videos.push(make({ id: j.id, stage: 'scout', cat: j.cat, title: 'Looking for new topics', hook: '', why: '', beats: [], since: j.since, step: j.step, p: j.p }));
    L.log = d.log.map(l => ({ ...l, time: when(l.at) })); L.spent = d.spent; L.tokens.scout = { ...d.tokens, step: 0 }; if (u) L.tokens.research = { ...u, step: 0 }; L.lastDone = d.last ? { scout: { id: '', beats: [], ...d.last } } : {}; const script = L.videos.filter(v => v.research).sort((a, b) => b.research.at - a.research.at)[0]; if (script) L.lastDone.research = script; if (k) L.tokens.assets = { ...k, step: 0 }; const packed = L.videos.filter(v => v.assets).sort((a, b) => b.assets.at - a.assets.at)[0]; if (packed) L.lastDone.assets = packed; if (y) L.tokens.edit = { ...y, step: 0 }; const made = L.videos.filter(v => v.film).sort((a, b) => b.film.at - a.film.at)[0]; if (made) L.lastDone.edit = made; if (z) L.tokens.review = { ...z, step: 0 }; const seen = L.videos.filter(v => v.review).sort((a, b) => b.review.at - a.review.at)[0]; if (seen) L.lastDone.review = seen; if (pb) L.tokens.publish = { ...pb, step: 0 }; const sentAt = v => Math.max(0, ...(v.post?.posts || []).map(p => p.state === 'live' ? p.sent || 1 : 0)), out = L.videos.filter(sentAt).sort((a, b) => sentAt(b) - sentAt(a))[0]; if (out) L.lastDone.publish = out; if (an) L.tokens.analyse = { ...an, step: 0 }; const told = L.videos.filter(v => v.report).sort((a, b) => b.report.at - a.report.at)[0]; if (told) L.lastDone.analyse = told;
    this.tale = { on: !!tl, id: tl?.id || '', model: tl ? d.catalog?.find(m => m.id === tl.model)?.name : '', spent: an?.spent || 0, cost: an?.cost || 0, by: an?.by || '', old: !an, after: d.news?.after || 1728e5, news: d.news || { on: false, error: '', code: '', at: 0 } }; this.taught = d.lessons || []; this.others = d.others || []; L.lessons = this.taught.filter(l => l.on).map(l => l.text);
    this.pub = { on: !!wr || !!sd, write: !!wr, send: !!sd, n: 0, ...sd, id: wr?.id || sd?.id || '', wid: wr?.id || '', sid: sd?.id || '', model: wr ? d.catalog?.find(m => m.id === wr.model)?.name : '', spent: pb?.spent || 0, cost: pb?.cost || 0, by: pb?.by || '', sent: pb?.sent || 0, old: !pb, buffer: d.buffer || { saved: false, on: false, list: [], error: '', code: '' } };
    this.check = { n: 0, of: 0, ...c, on: !!c, id: c?.id || '', phase: c?.phase || '', model: c ? d.catalog?.find(m => m.id === c.model)?.name : '', spent: z?.spent || 0, cost: z?.cost || 0, by: z?.by || '', old: !z };
    this.film = { n: 0, of: 0, ...f, on: !!f, id: f?.id || '', phase: f?.phase || '', step: f?.step || '', model: f ? d.catalog?.find(m => m.id === f.model)?.name : '', spent: y?.spent || 0, cost: y?.cost || 0, by: y?.by || '', old: !y };
    this.box = { on: !!g, id: g?.id || '', phase: g?.phase || '', n: g?.n || 0, of: g?.of || 0, query: g?.query || '', looks: g?.looks || [], pics: g?.pics || [], model: g ? d.catalog?.find(m => m.id === g.model)?.name : '', spent: k?.spent || 0, cost: k?.cost || 0, by: k?.by || '', old: !k };
    this.desk = { on: !!w, id: w?.id || '', searches: w?.searches || [], step: w?.step || 0, model: w ? d.catalog?.find(m => m.id === w.model)?.name : '', spent: u?.spent || 0, cost: u?.cost || 0, by: u?.by || '', old: !u }; this.limits = d.limits || null; this.style = d.style || null; this.month = typeof d.month === 'number' ? d.month : 0;
    Object.assign(this.scout, { seen: true, on: !!j, searches: j?.searches || [], error: this.scout.refused && !j ? this.scout.error : d.error, code: this.scout.refused && !j ? this.scout.code : d.code, note: d.note, cost: d.cost, job: j?.ai || d.by, jobModel: j ? d.catalog?.find(m => m.id === j.model)?.name : d.byModel, ready: { ready: d.ready, ai: d.ai, catalog: d.catalog, models: d.models || {} } }); if (j) this.scout.refused = false;
    const top = d.log.find(l => ['Trend scout', 'Researcher', 'Asset collector', 'Editor', 'Reviewer', 'Publisher', 'Analyst'].includes(l.who)); let left = 0; try { left = Number(localStorage.getItem(SEEN_KEY)) || 0; localStorage.setItem(SEEN_KEY, d.log[0]?.at || left); } catch {}
    if (first) this.missed = j || w || g || f || c || wr || sd || tl ? `The ${j ? 'trend scout' : w ? 'researcher' : g ? 'asset collector' : f ? 'editor' : c ? 'reviewer' : tl ? 'analyst' : 'publisher'} is still working. You are watching it live.` : left && top?.at > left ? `While you were away. ${top.who}: ${top.text}` : '';
    emit('change');
  },
  async ask(body) { try { const r = await fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.ok ? {} : await r.json(); } catch { return { error: 'ES Studio is not answering. Start it again on this PC.' }; } },
  briefing(agent) { const use = this.guides.filter(g => g.agent === agent && g.on); return { rules: use.map(g => ({ kind: g.kind, text: g.text })), done: () => { if (!use.length) return; use.forEach(g => { g.used++; if (g.once) g.on = false; }); this.saveGuides(); } }; }, // your instructions for one real run
  async research(id, once = false) { const b = this.briefing('research'), a = this.briefing('assets'), c = this.briefing('edit'), no = await this.ask({ action: 'research', id, once, rules: b.rules, assetRules: a.rules, editRules: c.rules }); if (!no.error) { b.done(); a.done(); c.done(); } return no; },
  async collect(id, once = false, fresh = false) { const a = this.briefing('assets'), c = this.briefing('edit'), no = await this.ask({ action: 'collect', id, once, fresh, assetRules: a.rules, editRules: c.rules }); if (!no.error) { a.done(); c.done(); } return no; },
  async cut(action, id, more = {}) { const plans = action === 'cut' || action === 'fix', films = action === 'film' || more.auto, c = this.briefing('edit'), r = this.briefing('review'), no = await this.ask({ action, id, ...(plans ? { editRules: c.rules } : {}), ...(films ? { reviewRules: r.rules } : {}), ...more }); if (!no.error && plans) c.done(); if (!no.error && films) r.done(); return no; },
  async inspect(id, once = false) { const r = this.briefing('review'), no = await this.ask({ action: 'inspect', id, once, reviewRules: r.rules }); if (!no.error) r.done(); return no; },
  async write(id, once = false) { const p = this.briefing('publish'), no = await this.ask({ action: 'write', id, once, rules: p.rules }); if (!no.error) p.done(); return no; },
  async tell(id, once = false) { const a = this.briefing('analyse'), no = await this.ask({ action: 'report', id, once, rules: a.rules }); if (!no.error) a.done(); return no; },
  // Your comments on a real video stay in this browser until you send them. A new version of the video starts with none.
  liveNotes(v) { if (!v.film) return []; try { return JSON.parse(localStorage.getItem(`${NOTES_KEY}-${v.id}-${v.film.at}`)) || []; } catch { return []; } },
  keepNotes(v) { if (!this.live || !v.film) return; const k = `${NOTES_KEY}-${v.id}-`; try { Object.keys(localStorage).filter(x => x.startsWith(k)).forEach(x => localStorage.removeItem(x)); if (v.notes.length) localStorage.setItem(k + v.film.at, JSON.stringify(v.notes)); } catch {} },
  async sendLive(v) { // words need a new script, so then the whole video is made again. Everything else goes to the editor, then back through the reviewer to you
    const fresh = v.notes.filter(n => n.status === 'new'), line = n => `At ${mmss(n.a)}${n.b - n.a >= 1 ? ` to ${mmss(n.b)}` : ''} in the ${n.format === 'long' ? 'long video' : 'reel'}. ${n.wrong ? `Wrong: ${n.wrong} ` : ''}${n.want ? `Wanted: ${n.want}` : ''}`.trim();
    let no; if (fresh.some(n => n.to.includes('research'))) { const b = this.briefing('research'), a = this.briefing('assets'), c = this.briefing('edit'); no = await this.ask({ action: 'research', id: v.id, notes: fresh.map(line), rules: b.rules, assetRules: a.rules, editRules: c.rules }); if (!no.error) { b.done(); a.done(); c.done(); } }
    else no = await this.cut('fix', v.id, { auto: true, remarks: fresh.map(n => { const list = v.looks.stills.filter(s => s.format === n.format), at = list.filter(s => (s.at || 0) <= n.a + .05).at(-1) || list[0]; return { format: n.format, shot: at.shot, text: line(n) }; }) });
    if (!no.error) { v.notes = []; this.keepNotes(v); } return no;
  }, // cut: plan and stills, fix: your changes, draft, film
  async findTopics(count) { // the only thing that spends money, and only after you press the button
    const S = this.scout; if (S.on || S.asking || !this.live) return; S.asking = true; S.refused = false; const use = this.guides.filter(g => g.agent === 'scout' && g.on);
    const no = await this.ask({ action: 'start', count, categories: this.categories.filter(c => c.level).map(c => ({ name: c.name, share: this.share(c) })), rules: use.map(g => ({ kind: g.kind, text: g.text })) }); S.asking = false;
    if (no.error) { Object.assign(S, { error: no.error, code: no.code || '', refused: true }); return emit('change'); } if (use.length) { use.forEach(g => { g.used++; if (g.once) g.on = false; }); this.saveGuides(); }
  },
  running: true, videos: [], results: [...PAST], log: [], categories: loadCategories(),
  lessons: ['Open with the surprise, not the background.', 'Show a 3D cutaway before the ten second mark.'],
  suggestion: { cat: 'How things work', level: 1, text: 'Cutaway scenes hold viewers longest. Try “How things work” at low priority.' },
  tokens: Object.fromEntries(Object.entries(TOKENS).map(([id, [i, o]], n) => [id, { in: i, out: o, jobs: 3, step: 0, history: Array.from({ length: 14 }, (_, k) => Math.round((i + o) / 14 * (.55 + ((k * 7 + n * 3) % 10) / 10))) }])),
  lastDone: {},
  guides: loadGuides(), // your instructions: { id, agent, kind: 'do' | 'avoid', text, once, on, used }
  guidesFor(agent) { return this.guides.filter(g => g.agent === agent); },
  saveGuides() { try { localStorage.setItem(GUIDE_KEY, JSON.stringify(this.guides)); } catch {} emit('change'); },
  addGuide(agent, kind, text, once) {
    text = text.trim().slice(0, 200); if (!text || this.guides.some(g => g.agent === agent && g.text.toLowerCase() === text.toLowerCase())) return false;
    this.guides.unshift({ id: Date.now().toString(36) + this.guides.length, agent, kind, text, once, on: true, used: 0 });
    this.say('Manager', `Briefed the ${STAGES[stageIndex(agent)].name.toLowerCase()}: ${kind === 'avoid' ? 'avoid ' : ''}${text}`); this.saveGuides(); return true;
  },
  toggleGuide(id) { const g = this.guides.find(g => g.id === id); if (g) { g.on = !g.on; this.saveGuides(); } },
  removeGuide(id) { this.guides = this.guides.filter(g => g.id !== id); this.saveGuides(); },
  startJob(v, s) { // guidance is read once, when an agent picks up a video
    const list = this.guides.filter(g => g.agent === s.id && g.on); v.guided = s.id; v.following = list.map(g => ({ kind: g.kind, text: g.text })); if (!list.length) return;
    list.forEach(g => { g.used++; if (g.once) g.on = false; }); this.say(s.name, `Following ${list.length} of your instructions`, v.id); this.saveGuides();
  },
  spend(id, dt) { const u = this.tokens[id], [, , i, o] = TOKENS[id], k = dt * (.6 + Math.random() * .8); u.in += Math.round(i * k); u.out += Math.round(o * k); u.step += Math.round((i + o) * k); },
  on(k, f) { listeners[k].push(f); },

  // Connections and repairs. A problem looks like a job at the technician's desk: it has a title, a step and progress.
  problems: [], fixes: [{ time: '09:42', title: 'Instagram was slow to answer', fix: 'Waited and tried again.' }, { time: '08:15', title: 'An asset download broke off', fix: 'Downloaded it again.' }],
  connection(id) { const p = this.problems.find(p => p.conn === id); return !p ? 'ok' : p.need ? 'you' : p.step < 2 ? 'down' : 'fixing'; },
  signIns() { return this.problems.filter(p => p.need); },
  breakIt(id, v) {
    const f = FAULTS.find(f => f.id === id), c = CONNECTIONS.find(c => c.id === f.conn); if (this.problems.some(p => p.conn === f.conn)) return false;
    this.problems.push({ ...f, id: c.name, kind: f.id, stage: 'tech', step: 0, p: 0, travel: 0, video: v?.id, title: f.title.replace('{n}', Math.round((v?.p ?? .62) * 100)) });
    this.say('Technician', `Noticed: ${this.problems.at(-1).title}`, v?.id); emit('change'); return true;
  },
  signedIn(conn) { const p = this.problems.find(p => p.conn === conn && p.need); if (!p) return; p.need = false; p.signed = true; this.say('You', `Signed in to ${p.id} again`); emit('change'); },
  repair(dt) {
    const p = this.problems[0]; if (!p) return false; if (p.need) { const next = this.problems.findIndex(x => !x.need); if (next > 0) this.problems.unshift(...this.problems.splice(next, 1)); return next > 0; }
    p.p += dt / STEP_SECONDS; this.spend('tech', dt); if (p.p < 1) return false; const u = this.tokens.tech; u.history = [...u.history.slice(1), u.step]; u.step = 0; p.p = 0; p.step++;
    if (p.user && !p.signed && p.step === 2) { p.need = true; this.say('Technician', `Needs you: ${p.title}`, p.video); }
    if (p.step >= 4) { this.problems.shift(); u.jobs++; this.lastDone.tech = { ...p }; this.fixes.unshift({ time: clock(), title: p.title, fix: p.fix }); this.fixes.length = Math.min(this.fixes.length, 6); this.say('Technician', `Fixed: ${p.title}`, p.video); }
    return true;
  },
  steps(v) { return MISSION[v.mission]?.[v.stage] || STAGES[stageIndex(v.stage)].steps; },
  status(v) { // one short line about what is happening to this video or repair
    const s = STAGES[stageIndex(v.stage)]; if (this.live) return v.travel > 0 ? 'On its way' : s.id === 'analyse' ? v.id === this.tale.id ? 'Explaining the numbers' : v.over ? v.report ? 'Finished, with a report' : 'Finished' : v.tell ? 'Next in line' : /^cap/.test(v.code) ? 'Paused at your spending limit' : v.error ? 'Stopped' : (v.post?.posts || []).some(p => p.nums) ? 'Collecting views' : 'Waiting for the first numbers' : s.id === 'publish' ? v.id === this.pub.wid ? 'Writing the posts' : v.id === this.pub.sid ? this.pub.phase === 'upload' ? `Uploading, ${this.pub.n}%` : `Handing over to ${this.pub.site === 'youtube' ? 'YouTube' : 'Instagram'}` : v.write ? 'Next in line' : /^cap/.test(v.code) ? 'Paused at your spending limit' : v.need ? v.post ? 'Needs you' : v.error ? 'Stopped' : 'Waiting for you to start it' : v.ask ? 'Ready for your yes' : v.post?.posts.some(p => p.state === 'sending') ? 'On its way' : 'Planned' : s.id === 'review' ? v.id === this.check.id ? { measure: 'Measuring picture and sound', frames: 'Taking pictures out of every shot', look: 'Looking at every shot' }[this.check.phase] : v.inspect ? 'Next in line' : v.who === 'review' && /^cap/.test(v.code) ? 'Paused at your spending limit' : v.who === 'review' && v.error ? 'Stopped' : 'Waiting for you to start it' : s.id === 'scout' ? ['Starting', 'Searching the web', 'Reading what it found', 'Writing the pitches'][v.step] : s.gate ? 'Waiting for you' : s.id === 'research' ? v.id === this.desk.id ? ['Starting', 'Searching the web', 'Checking what it found', 'Writing the script'][v.step] : v.go ? 'Next in line' : /^cap/.test(v.code) ? 'Paused at your spending limit' : v.error ? 'Stopped' : 'Waiting for you to start it' : s.id === 'assets' ? v.id === this.box.id ? { plan: 'Planning every scene', voice: 'Recording the narration', listen: 'Listening back to every line', pictures: 'Looking for free pictures' }[this.box.phase] : v.collect ? 'Next in line' : v.who === 'assets' && /^cap/.test(v.code) ? 'Paused at your spending limit' : v.who === 'assets' && v.error ? 'Stopped' : 'Waiting for you to start it' : s.id === 'edit' ? v.id === this.film.id ? this.film.waiting ? `Waiting until ${this.film.waiting} is finished` : { plan: this.film.fix ? v.auto ? 'Working on your comments' : 'Changing the shots' : 'Planning every shot', stills: 'Making still pictures', draft: 'Making a quick draft', film: 'Making the video' }[this.film.phase] : v.cut ? 'Next in line' : v.who === 'edit' && /^cap/.test(v.code) ? 'Paused at your spending limit' : v.error ? 'Stopped' : v.looks && v.shots ? v.draft ? 'The draft waits for you' : 'The pictures wait for you' : 'Waiting for you to start it' : `${v.film ? 'The video is finished' : 'Approved'}. The ${s.name.toLowerCase()} is not connected yet`; return !this.running ? 'Paused' : v.need ? 'Waiting for your sign-in' : v.ask ? 'Waiting for your OK' : v.travel > 0 ? 'Video on its way' : v.held ? 'On hold during a repair' : this.steps(v)[v.step];
  },

  at(stage) { if (stage === 'tech') return this.problems; return this.videos.filter(v => v.stage === stage && !v.over); },
  current(stage) { const all = this.at(stage); return this.live && all.find(v => v.id === { research: this.desk, assets: this.box, edit: this.film, review: this.check, publish: this.pub, analyse: this.tale }[stage]?.id) || this.live && ['edit', 'publish', 'analyse'].includes(stage) && all.find(v => v.ask || stage !== 'edit' && v.need) || all[0]; },
  waiting() { return this.videos.filter(v => STAGES[stageIndex(v.stage)].gate); },
  capped(who) { return this.live ? this.videos.filter(v => /^cap/.test(v.code) && !v.go && !v.collect && !v.cut && !v.inspect && !v.write && !v.tell && v.id !== this.tale.id && v.id !== this.pub.wid && v.id !== this.check.id && v.id !== this.desk.id && v.id !== this.box.id && v.id !== this.film.id && (!who || who === (v.who || 'research'))) : []; }, // paused at one of your spending limits
  stuck() { const c = this.capped(); return this.live ? this.videos.filter(v => v.need && !c.includes(v)) : []; }, // stopped, or ready for you to start
  setLimits(video, month) { return this.ask({ action: 'limits', video, month }); },
  asks() { return this.videos.filter(v => v.ask); }, // filled in and ready, but not published before you say so
  post(v) { return v.post ??= { title: v.title, text: v.hook }; },
  publish(id) {
    const v = this.find(id); if (!v?.ask || !this.post(v).title.trim()) return false;
    v.post.title = v.title = v.post.title.trim(); v.ask = false; v.ok = true; this.say('You', 'Gave the OK to publish', id); emit('change'); return true;
  },
  recall(id) { const v = this.find(id); if (!v?.ask) return false; this.say('You', 'Took the video back before publishing', id); this.move(v, 'videoGate'); emit('change'); return true; },
  find(id) { return this.videos.find(v => v.id === id); },
  share(c) { const sum = this.categories.reduce((n, x) => n + x.level, 0); return sum ? Math.round(c.level / sum * 100) : 0; },

  say(who, text, id) { if (this.live) { if (who === 'Manager') this.ask({ action: 'note', text }); return; } this.log.unshift({ time: clock(), who, text, id }); this.log.length = Math.min(this.log.length, 40); },

  toggle() { this.running = !this.running; this.say('You', this.running ? 'Resumed the office' : 'Paused the office'); emit('change'); },
  setLevel(name, level) {
    const c = this.categories.find(c => c.name === name); if (!c) return;
    c.level = level;
    if (this.suggestion?.cat === name) this.suggestion = null;
    this.saveCategories();
  },
  addCategory(name) {
    name = name.trim().slice(0, 40);
    if (!name || this.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) return false;
    this.categories.push({ name, level: 1 }); this.saveCategories(); return true;
  },
  removeCategory(name) { this.categories = this.categories.filter(c => c.name !== name); if (this.suggestion?.cat === name) this.suggestion = null; this.saveCategories(); },
  saveCategories() { try { localStorage.setItem(KEY, JSON.stringify(this.categories)); } catch {} emit('change'); },
  dismissSuggestion() { this.suggestion = null; emit('change'); },

  approve(id, format) { // a topic also needs your choice: 'reel', 'long' or 'both'
    const v = this.find(id); if (!v || !STAGES[stageIndex(v.stage)].gate) return; if (this.live && v.stage === 'videoGate') { const p = this.briefing('publish'); return this.ask({ action: 'accept', id, rules: p.rules }).then(no => { if (!no.error) p.done(); return no; }); } if (this.live) { const b = this.briefing('research'), a = this.briefing('assets'), c = this.briefing('edit'), r = this.briefing('review'); return this.ask({ action: 'approve', id, format, rules: b.rules, assetRules: a.rules, editRules: c.rules, reviewRules: r.rules }).then(no => { if (!no.error) { b.done(); a.done(); c.done(); r.done(); } return no; }); } if (v.stage === 'topicGate' && format) v.format = format;
    this.say('You', v.stage === 'topicGate' ? `Approved the topic as a ${FORMATS[v.format] || 'video'}` : 'Approved the video for publishing', id);
    this.move(v, STAGES[stageIndex(v.stage) + 1].id); emit('change');
  },
  // Your comments go to the reviewer, who briefs the right agents and checks every point before you see the video again.
  sendNotes(id) {
    const v = this.find(id), fresh = v?.notes?.filter(n => n.status === 'new'); if (v?.stage !== 'videoGate' || !fresh.length) return false;
    v.notes.forEach(n => { if (n.status === 'done') n.status = 'ok'; }); fresh.forEach(n => { n.status = 'sent'; n.answer = ''; });
    v.mission = 'read'; v.loops = 0; this.route(v); this.say('You', `Sent ${fresh.length} comment${fresh.length > 1 ? 's' : ''} on version ${v.version} to the reviewer`, id); this.move(v, 'review'); emit('change'); return true;
  },
  route(v) { const need = new Set(v.notes.filter(n => ['sent', 'again'].includes(n.status)).flatMap(n => n.to)); need.add('edit'); v.path = ORDER.filter(x => need.has(x)); }, // the editor always puts the result together
  finishMission(v, s) {
    const go = (stage, mission) => { v.mission = mission; this.move(v, stage); }, open = v.notes.filter(n => ['sent', 'again', 'fixing', 'fixed'].includes(n.status));
    if (v.mission === 'read') { open.forEach(n => { n.status = 'fixing'; }); this.say(s.name, `Read your comments and briefed the ${v.path.map(x => STAGES[stageIndex(x)].name.toLowerCase()).join(', ')}`, v.id); return go(v.path[0], 'fix'); }
    if (v.mission === 'fix') { const next = v.path[v.path.indexOf(v.stage) + 1]; if (next) { this.say(s.name, `Changed the marked parts, now with the ${STAGES[stageIndex(next)].name.toLowerCase()}`, v.id); return go(next, 'fix'); } open.forEach(n => { n.status = 'fixed'; }); this.say(s.name, 'New version ready for the reviewer', v.id); return go('review', 'check'); }
    const bad = open.filter(n => n.tries++ < 1 && Math.random() < .3); // the sample reviewer is not always satisfied the first time
    open.forEach(n => { n.status = bad.includes(n) ? 'again' : 'done'; n.answer = bad.includes(n) ? 'Not what you asked for yet. Sent back with your comment.' : ANSWER[n.to[0]]; });
    if (bad.length) { v.loops++; this.route(v); bad.forEach(n => { n.status = 'again'; }); this.say(s.name, `Sent back: ${bad.length} of your points did not match yet`, v.id); return go(v.path[0], 'fix'); }
    v.version++; this.say(s.name, `Version ${v.version} ready for you, every comment checked`, v.id); go('videoGate', '');
  },
  drop(id) {
    const v = this.find(id); if (!v) return; if (this.live) return this.ask({ action: 'drop', id });
    this.videos = this.videos.filter(x => x !== v); this.say('You', `Dropped “${v.title}”`); emit('change');
  },

  move(v, stage) {
    const up = s => ['scout', 'topicGate', 'research', 'assets', 'edit'].includes(s); v.travel = up(v.stage) !== up(stage) ? 10 : 5; // seconds for someone to carry it over, longer with the lift
    this.videos = [...this.videos.filter(x => x !== v), v]; // joins the back of the next room's queue
    v.stage = stage; v.step = 0; v.p = 0; v.guided = ''; v.since = clock(); v.ask = v.ok = false; },
  create(topic, stage = 'scout', step = 0) {
    const long = nextId % 3 === 1; // sample suggestions, so Demo shows both kinds
    const v = { ...topic, suggest: long ? 'long' : 'reel', suggestWhy: long ? 'It needs several steps to make sense.' : 'One question with a quick, visual answer.', format: ['scout', 'topicGate'].includes(stage) ? '' : long ? 'both' : 'reel', id: 'V' + String(nextId++).padStart(2, '0'), stage, step, p: 0, rounds: 0, note: '', noteFrom: '', version: 1, notes: [], mission: '', path: [], loops: 0, score: 72 + (nextId * 7) % 23, since: clock() };
    this.videos.push(v); return v;
  },
  pickTopic() {
    const live = this.categories.filter(c => c.level > 0); if (!live.length) return null;
    let r = Math.random() * live.reduce((n, c) => n + c.level, 0);
    const cat = (live.find(c => (r -= c.level) < 0) || live[0]).name;
    const pool = TOPICS.filter(x => x.cat === cat);
    const n = topicCursor[cat] = (topicCursor[cat] ?? -1) + 1;
    if (n < pool.length) return pool[n];
    return { cat, title: `${cat}: sample topic ${n + 1}`, hook: 'The real trend scout will write this opening line.', why: 'Placeholder. Real trends appear once the scout is connected.', beats: ['Opening scene', 'The question', 'The explanation', 'The surprise', 'The takeaway'] };
  },

  finish(v) {
    const s = STAGES[stageIndex(v.stage)];
    this.lastDone[v.stage] = { ...v }; this.tokens[v.stage].jobs++; if (v.mission) return this.finishMission(v, s);
    if (v.stage === 'review' && !v.rounds && v.reviewFails) {
      v.rounds = 1; v.note = 'Caption at 0:14 runs behind the voice.'; v.noteFrom = 'Reviewer';
      this.say(s.name, 'Sent back to the editor: caption runs behind the voice', v.id); this.move(v, 'edit'); return;
    }
    if (v.stage === 'edit') { v.fixed = v.note || v.fixed; v.note = ''; }
    if (v.stage === 'analyse') {
      const base = 2500 + Math.round(Math.random() * 7000), watched = 32 + Math.round(Math.random() * 34), good = watched >= 45;
      v.result = { id: v.id, title: v.title, cat: v.cat, yt: base, ig: Math.round(base * (.6 + Math.random())), likes: Math.round(base * .12), watched, good,
        finding: good ? 'The opening line worked. Most stayed past the first scene.' : 'Viewers left during the second scene. It needed a visual sooner.' };
      this.results.unshift(v.result); this.results.length = Math.min(this.results.length, 5);
    }
    if (v.stage === 'manage') {
      this.lessons.unshift(v.result?.good === false ? 'Put a moving visual in the second scene.' : `Make more like “${v.title}”.`);
      this.lessons = [...new Set(this.lessons)].slice(0, 4);
      this.videos = this.videos.filter(x => x !== v); this.say(s.name, 'Passed the lesson to the trend scout', v.id); return;
    }
    const next = STAGES[stageIndex(v.stage) + 1];
    this.say(s.name, next.gate ? `${s.makes} ready for you` : `${s.makes} handed to ${next.name.toLowerCase()}`, v.id);
    this.move(v, next.id);
  },

  tick(dt) {
    if (this.live) { let moved = false; for (const v of this.videos) if (v.travel > 0) { v.travel -= dt; moved ||= v.travel <= 0; } return emit(moved ? 'change' : 'tick'); } // nothing is made up here
    if (!this.running) return;
    let changed = false;
    if (!this.current('scout') && this.videos.length < MAX_ACTIVE) {
      const topic = this.pickTopic();
      if (topic) { this.create(topic).reviewFails = Math.random() < .5; changed = true; }
    }
    if (this.repair(dt)) changed = true;
    for (const s of STAGES) {
      if (s.gate || s.support) continue;
      const v = this.current(s.id); if (!v) continue;
      if (v.ask) continue;
      if (v.travel > 0) { v.travel -= dt; if (v.travel <= 0) changed = true; continue; }
      const held = this.problems.some(p => p.room === s.id && (p.video === v.id || v.step === FAULTS.find(f => f.id === p.kind).step));
      if (held !== !!v.held) { v.held = held; changed = true; } if (held) continue; // carries on from the same point after the repair
      if (v.guided !== s.id) this.startJob(v, s);
      const key = s.id + v.step + v.rounds + v.mission + v.version + v.loops; if (v.p > .45 && v.tried !== key) { v.tried = key; const f = FAULTS.filter(f => f.room === s.id && f.step === v.step); if (f.length && Math.random() < .12) { this.breakIt(f[Math.random() < .3 ? f.length - 1 : 0].id, v); changed = true; continue; } }
      v.p += dt / STEP_SECONDS; this.spend(s.id, dt);
      if (v.p >= 1) { const u = this.tokens[s.id]; u.history = [...u.history.slice(1), u.step]; u.step = 0; v.p = 0; v.step++; changed = true; if (v.step >= s.steps.length) this.finish(v); else if (s.id === 'publish' && v.step === 2 && !v.ok) { v.ask = true; this.post(v); this.say(s.name, 'Both pages are filled in. Waiting for your OK to publish', v.id); } }
    }
    emit(changed ? 'change' : 'tick');
  },
  progress(v) { const s = STAGES[stageIndex(v.stage)]; return s.gate ? 1 : (v.step + v.p) / s.steps.length; },

  start() {
    const tech = TOPICS.filter(x => x.cat === 'Technology');
    this.create(tech[0], 'videoGate'); this.create(tech[1], 'edit', 1).reviewFails = true; this.create(tech[2], 'topicGate');
    topicCursor.Technology = 2;
    for (const s of STAGES) if (!s.gate) this.lastDone[s.id] = { ...tech[0], id: 'V04', score: 88 };
    this.lastDone.tech = { ...FAULTS[2], id: 'Instagram', title: 'Instagram was slow to answer', cause: 'Instagram was busy.', fix: 'Waited and tried again.', stage: 'tech' };
    this.say('Researcher', 'Script with sources handed to asset collector', 'V05');
    this.say('Asset collector', 'Left out one diagram with no licence', 'V05');
    this.say('Reviewer', 'Review report ready for you', 'V04');
    this.say('Trend scout', 'Topic pitch ready for you', 'V06');
    if (this.savedMode()) this.setMode(true); this.watchLive();
    let last = performance.now();
    setInterval(() => { const now = performance.now(); this.tick(Math.min((now - last) / 1000, 1)); last = now; }, 200);
  },
};
