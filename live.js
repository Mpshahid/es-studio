// The Live office. It runs here, in the background program, so work carries on when no page is open.
import { EventEmitter } from 'node:events';
import { readFileSync, existsSync, renameSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { SCOUT, askClaude, readRequest, readRules } from './scout.js';
import { askOpenAI } from './scout-openai.js';
import { RESEARCH } from './researcher.js';
import { ASSETS, collect, library } from './assets.js';
import { EDIT, stills, render, measured, scenesFor, timeline, change, peek, heavy } from './editor.js';
import { REVIEW, measure, images } from './reviewer.js';
import { PUBLISH, build, check, tidyText } from './publisher.js';
import { channels, upload, create, look as lookAt, takeBack, numbers, earlier } from './buffer.js';
import { ANALYSE, material, figures, other, watching, due, DAY } from './analyst.js';
import { join } from 'node:path';
import { VIDEOS } from './assets.js';
import { readStyle, madeBefore } from './style.js';
import { MODELS, AGENTS, standard } from './models.js';

const NAMES = { anthropic: 'Claude', openai: 'OpenAI' }; // the AIs that can do the work. Only Claude is on until you choose otherwise
const FORMATS = { reel: 'reel', long: 'long video', both: 'long video and a reel' }; // both: two separate videos on the same topic. The reel gets its own script and scenes, never a cut from the long video
const HANDOVER = ['key', 'credit', 'limit', 'down', 'setup']; // problems where the next AI may take over, if nothing was searched yet

const pad = n => 'V' + String(n).padStart(2, '0'), clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const blank = () => ({ nextId: 1, videos: [], log: [], had: [], spent: 0, tokens: { in: 0, out: 0, jobs: 0, history: [] }, last: null, job: null, work: null, research: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, gather: null, assets: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, cut: null, edit: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, check: null, review: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, words: null, send: null, publish: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, tell: null, analyse: { in: 0, out: 0, jobs: 0, history: [], spent: 0, cost: 0, by: '' }, lessons: [], others: [], ai: [{ id: 'anthropic', on: true }, { id: 'openai', on: false }], models: {}, limits: { video: 2, month: 100 }, month: null, costs: null, error: '', code: '', note: '', cost: 0 });

const tidy = list => { const seen = new Set(), out = (Array.isArray(list) ? list : []).filter(a => a && Object.hasOwn(NAMES, a.id) && !seen.has(a.id) && seen.add(a.id)).map(a => ({ id: a.id, on: a.on === true })); for (const id of Object.keys(NAMES)) if (!seen.has(id)) out.push({ id, on: false }); return out; };
// Spending limits, in dollars. null: no limit. They are checked before a run starts, because stopping halfway would waste what was already paid.
const GUESS = { scout: .55, research: 1.2, assets: .2, edit: .5, review: .25, publish: .06, analyse: .05 }, SIZE = { reel: 1, long: 1.3, both: 1.5 }; // what a run costs with Claude Opus 5.6, used until there are real runs to go by
const usd = n => '$' + n.toFixed(2), monthKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}`; };
const limitOk = n => n === null || typeof n === 'number' && n >= .1 && n <= 10000;
const tidyModels = m => Object.fromEntries(AGENTS.filter(a => m && Object.hasOwn(m, a) && Object.hasOwn(MODELS, m[a])).map(a => [a, m[a]])); // an agent without an entry follows the order of the AIs
export function createLive({ file, getKeys, getSdk, openaiBase }) {
  const bus = new EventEmitter().setMaxListeners(0); const stops = {}; let S = blank(), starting = false, closing = false, picking = false, packing = false, cutting = false, checking = false, wording = false, telling = false, awake = null, queue = Promise.resolve(), rev = 0;
  if (existsSync(file)) try { const d = JSON.parse(readFileSync(file, 'utf8')); if (!Array.isArray(d.videos) || !Array.isArray(d.log)) throw new Error('not a Live file'); S = { ...blank(), ...d }; S.ai = tidy(S.ai); S.models = tidyModels(S.models);
    if (!S.limits || !limitOk(S.limits.video) || !limitOk(S.limits.month)) S.limits = blank().limits; S.month ??= { key: monthKey(), spent: S.spent }; // everything before the limits existed counts for this month
    S.costs ??= { research: S.videos.filter(v => v.research && v.cost && MODELS[v.research.by]).map(v => ({ m: v.research.by, f: v.format, c: v.cost })).slice(-3), scout: S.tokens.jobs && S.spent > S.research.spent ? [{ m: Object.keys(MODELS).find(m => MODELS[m].name === S.byModel) || standard('anthropic'), c: (S.spent - S.research.spent) / S.tokens.jobs }] : [] }; }
  catch (e) { const kept = `${file}.unreadable-${Date.now()}`; renameSync(file, kept); console.error('Live file could not be read. It was kept as', kept, e.message); }

  const save = () => { const body = JSON.stringify(S, null, 1); queue = queue.catch(() => {}).then(async () => { await writeFile(file + '.tmp', body); await rename(file + '.tmp', file); }).catch(e => console.error('Live could not be saved:', e.message)); return queue; };
  const changed = () => { rev++; save(); bus.emit('change'); };
  const say = (who, text, id) => { S.log.unshift({ at: Date.now(), who, text, id }); S.log.length = Math.min(S.log.length, 60); };
  // Stops Windows from falling asleep by itself, only while something is running. It ends with this program.
  function keepAwake(on) {
    if (!on) { awake?.stdin.end(); awake = null; return; } if (awake || process.platform !== 'win32') return;
    awake = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$t = Add-Type -PassThru -Name Awake -Namespace Studio -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; [void]$t::SetThreadExecutionState([uint32]2147483649); [void][Console]::In.ReadLine()"], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    awake.on('error', e => { console.error('The PC could not be kept awake:', e.message); awake = null; }); awake.stdin.on('error', () => {});
  }
  const back = v => v.assets ? 'edit' : v.research ? 'assets' : 'research', planned = v => !!v?.plan && v.plan.at === v.research?.at, plotted = v => !!v?.shots && v.shots.at === v.assets?.at; // where a video belongs when a new script did not work out, and whether its paid plan still fits its script
  function tally(agent, m, j, v) { // adds the tokens and cost of a finished or broken-off run
    if (!m.used) return; const u = S[agent], read = m.used.in + m.used.read + m.used.write; u.in += read; u.out += m.used.out; if (read + m.used.out) u.history = [...u.history, read + m.used.out].slice(-14); u.spent += m.cost || 0; u.cost = m.cost || 0; u.by = MODELS[j.model].name; charge(m.cost); if (m.type === 'done') learn(agent, j.model, v.format, m.cost); v.cost = (v.cost || 0) + (m.cost || 0);
  }
  S.month ??= { key: monthKey(), spent: 0 }; S.costs ??= { scout: [], research: [] };
  const monthSpent = () => S.month.key === monthKey() ? S.month.spent : 0;
  const charge = c => { S.month = { key: monthKey(), spent: monthSpent() + (c || 0) }; S.spent += c || 0; };
  const learn = (agent, m, f, c) => { if (c) S.costs[agent] = [...(S.costs[agent] || []), { m, f, c }].slice(-3); };
  const guess = (agent, model, f) => { const k = (m, f) => MODELS[m].out * (SIZE[f] || 1), past = (S.costs[agent] || []).filter(x => MODELS[x.m]); return Math.max(.03, (past.length ? Math.max(...past.map(x => x.c / k(x.m, x.f))) : GUESS[agent] / 20) * k(model, f)); };
  // Would this run go over one of your limits? v: the video it is for. slot: its own place, so it is not counted twice
  function over(agent, model, slot, v) {
    const est = guess(agent, model, v?.format), L = S.limits, used = monthSpent(), busy = ['job', 'work', 'gather', 'cut', 'check', 'words', 'tell'].reduce((n, k) => n + (k !== slot && S[k]?.est || 0), 0);
    if (L.month !== null && used + busy + est > L.month) return { code: 'capmonth', error: `Paused at your monthly limit. This month has cost about ${usd(used)}${busy ? `, work that is running may add about ${usd(busy)}` : ''}, this run could cost about ${usd(est)}, and your limit is ${usd(L.month)}.` };
    if (v && !v.once && L.video !== null && (v.cost || 0) + est > L.video) return { code: 'capvideo', error: `Paused at your limit for one video. It has cost about ${usd(v.cost || 0)} so far, this step could cost about ${usd(est)}, and your limit is ${usd(L.video)}.` };
    return null;
  }
  if (S.job) { S.job = null; S.error = 'ES Studio was stopped while the trend scout was searching, so that run is lost. What the AI had already done is still charged.'; S.code = 'stopped'; say('Trend scout', S.error); save(); } // never starts again by itself, because it costs money

  if (S.work) { const v = S.videos.find(v => v.id === S.work.id), t = 'ES Studio was stopped while the researcher was working, so that run is lost. What the AI had already done is still charged.'; S.work = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'research', stage: back(v) }); say('Researcher', t, v?.id); save(); }
  if (S.gather) { const v = S.videos.find(v => v.id === S.gather.id), t = planned(v) ? 'ES Studio was stopped while the asset collector was working. The plan is kept, so starting again costs nothing.' : 'ES Studio was stopped while the asset collector was planning, so that run is lost. What the AI had already done is still charged.'; S.gather = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'assets' }); say('Asset collector', t, v?.id); save(); }
  if (S.cut) { const v = S.videos.find(v => v.id === S.cut.id), t = S.cut.phase === 'plan' ? 'ES Studio was stopped while the editor was planning, so that run is lost. What the AI had already done is still charged.' : 'ES Studio was stopped while the editor was working. The shot plan is kept, so starting again costs nothing.'; S.cut = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'edit' }); say('Editor', t, v?.id); save(); }
  if (S.check) { const v = S.videos.find(v => v.id === S.check.id), t = `ES Studio was stopped while the reviewer was working, so that check is lost.${S.check.phase === 'look' ? ' What the AI had already done is still charged.' : ' It had not cost anything yet.'}`; S.check = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'review' }); say('Reviewer', t, v?.id); save(); }
  if (S.words) { const v = S.videos.find(v => v.id === S.words.id), t = 'ES Studio was stopped while the publisher was writing, so that run is lost. What the AI had already done is still charged.'; S.words = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'publish' }); say('Publisher', t, v?.id); save(); }
  if (S.tell) { const v = S.videos.find(v => v.id === S.tell.id), t = 'ES Studio was stopped while the analyst was writing, so that run is lost. What the AI had already done is still charged.'; S.tell = null; if (v) Object.assign(v, { error: t, code: 'stopped', who: 'analyse' }); say('Analyst', t, v?.id); save(); }
  const UNSURE = 'Nobody knows whether this post went out. Look at your channel or in Buffer before you decide.';
  if (S.send) { const v = S.videos.find(v => v.id === S.send.id); S.send = null; if (v) { for (const p of v.post.posts) if (p.state === 'queued') p.state = ''; else if (p.state === 'handing') Object.assign(p, { state: 'unsure', error: UNSURE }); Object.assign(v, { who: 'publish', code: 'stopped', error: `ES Studio was stopped while the publisher was sending the video.${v.post.posts.some(p => p.state && p.state !== 'failed') ? ' Look at each post below.' : ' Nothing was published.'}` }); say('Publisher', v.error, v.id); } save(); } // never sends anything again by itself, so nothing is posted twice
  S.videos.forEach(v => { if (v.film && !v.version) v.version = 1; });
  if (S.videos.some(v => v.go || v.collect || v.cut || v.inspect || v.write || v.tell)) { S.videos.forEach(v => { v.go = v.collect = v.inspect = v.write = v.tell = false; v.cut = ''; }); save(); } // topics that were still in line wait for your button

  async function choices() { // every AI in your order, and whether it could work right now
    const keys = await getKeys(), Sdk = await getSdk(); return { Sdk, keys, list: S.ai.map(a => { const k = keys[a.id], state = !a.on ? 'off' : !k?.key ? 'key' : a.id === 'anthropic' && !Sdk ? 'sdk' : 'ready'; return { ...a, name: NAMES[a.id], state, saved: !!k?.key, works: k?.works ?? null }; }) };
  }
  function teamFor(agent, list) { // the model you chose first, then the other AIs that are on, as backup
    const ready = list.filter(a => a.state === 'ready').map(a => ({ ...a, model: standard(a.id) })), pick = S.models[agent], first = pick && ready.find(a => a.id === MODELS[pick].ai);
    return first ? [{ ...first, model: pick }, ...ready.filter(a => a !== first)] : ready;
  }
  async function start(body) {
    if (S.job || starting) return [409, 'The trend scout is already working.']; starting = true;
    try {
      const q = readRequest(body); q.had = [...new Set([...S.had, ...S.videos.map(v => v.title)])].slice(0, 60); q.style = (await taught()).scout; q.made = await madeBefore(); const { Sdk, keys, list } = await choices(), team = teamFor('scout', list);
      if (!team.length) return list.some(a => a.on) ? [400, 'No AI that is switched on is ready. Look in Settings.', 'key'] : [400, 'Every AI is switched off. Switch one on in Settings.', 'key']; if (!q.categories.length) return [400, 'Every category is off. Set one to Low or higher.', 'cats']; const cap = over('scout', team[0].model, 'job'); if (cap) return [409, cap.error, cap.code];
      Object.assign(S, { error: '', code: '', note: '', job: { id: pad(S.nextId), since: Date.now(), count: q.count, cat: q.categories[0].name, rules: q.rules, est: guess('scout', team[0].model), ...fresh(team[0]) } });
      say('Trend scout', q.rules.length ? `Started looking for topics, following ${q.rules.length} of your instructions` : `Started looking for topics with ${MODELS[team[0].model].name}`); launch('job', SCOUT, q, team, keys, Sdk, finish, a => over('scout', a.model, 'job'));
      return [200];
    } finally { starting = false; }
  }
  const fresh = a => ({ step: 0, p: 0, searches: [], ai: a.id, model: a.model });
  // Runs one agent on the first AI of its team. The next AI takes over only if nothing was searched or charged yet. slot: where the running job is kept in S
  function launch(slot, task, q, team, keys, Sdk, end, capped) {
    const stop = stops[slot] = new AbortController(); let ended = false, turn = 0; const passed = []; keepAwake(true); changed();
    const run = () => { const a = team[turn], k = keys[a.id].key; return a.id === 'openai' ? askOpenAI(k, a.model, task, q, event, stop.signal, openaiBase) : askClaude(new Sdk({ apiKey: k, maxRetries: 1 }), Sdk, a.model, task, q, event, stop.signal); };
    const close = m => { const j = S[slot]; ended = true; S[slot] = null; end(m, j, passed); };
    const event = m => {
      const j = S[slot]; if (!j || ended) return;
      if (m.type === 'search') { j.searches.push({ q: m.query, pages: null }); j.step = 1; j.p = Math.min(.9, j.searches.length / task.searches); }
      else if (m.type === 'pages') { const s = j.searches.find(x => !x.pages); if (s) Object.assign(s, { pages: m.pages, n: m.n, problem: m.problem }); j.step = 2; }
      else if (m.type === 'writing') { j.step = 3; j.p = .5; }
      else if (m.type === 'error' && team[turn + 1] && HANDOVER.includes(m.code) && !j.searches.length && !m.cost && !stop.signal.aborted && !capped(team[turn + 1])) { passed.push(m.error); turn++; Object.assign(j, fresh(team[turn])); say(task.who, `${m.error} ${MODELS[team[turn].model].name} takes over.`, slot === 'job' ? undefined : j.id); }
      else if (m.type === 'done' || m.type === 'error') close(m);
      else return; changed();
    };
    (async () => { for (let now = -1; now !== turn && !ended;) { now = turn; await run(); } })().catch(e => { console.error(task.who + ':', e); }).finally(() => { if (!ended) { close({ type: 'error', error: `Something went wrong in ${task.in}. The reason is in studio.log.` }); changed(); } rest(); if (slot === 'work') nextTopic(); if (slot === 'gather') nextAssets(); if (slot === 'cut') nextEdit(); if (slot === 'check') nextReview(); if (slot === 'words') nextPost(); if (slot === 'tell') nextReport(); });
  }
  const rest = () => { if (!S.job && !S.work && !S.gather && !S.cut && !S.check && !S.words && !S.send && !S.tell) keepAwake(false); };
  async function taught() { // your style, and what the analyst learned from viewers. You can switch every lesson off
    const all = await readStyle(); for (const a of Object.keys(all)) all[a] = [...all[a], ...(S.lessons || []).filter(l => l.on && l.for === a).slice(0, 4).map(l => `Learned from how viewers reacted to an earlier video, worth trying where it fits: ${l.text}`)]; return all;
  }
  // The researcher takes approved topics one at a time. go: you approved it or pressed Start, so it may cost money
  async function nextTopic() {
    if (S.work || picking || closing) return; picking = true;
    try {
      const { Sdk, keys, list } = await choices(), style = (await taught()).research, team = teamFor('research', list), line = () => S.videos.find(v => v.stage === 'research' && v.go); let v = line(); if (closing) return;
      for (let cap; v && team.length && (cap = over('research', team[0].model, 'work', v)); v = line()) { Object.assign(v, { go: false, note: '', stage: back(v), who: 'research' }, cap); say('Researcher', cap.error, v.id); changed(); } // over a limit: this one waits for you, the next may still fit
      if (!v) return; v.go = false;
      if (!team.length) { S.videos.forEach(x => { if (x.stage === 'research' && (x === v || x.go)) Object.assign(x, { go: false, stage: back(x), who: 'research', error: 'No AI is ready for the researcher. Look in Settings.', code: 'key' }); }); return changed(); }
      S.work = { id: v.id, since: Date.now(), est: guess('research', team[0].model, v.format), ...fresh(team[0]) }; Object.assign(v, { error: '', code: '', note: '' }); say('Researcher', `Started on “${v.title}” with ${MODELS[team[0].model].name}`, v.id);
      launch('work', RESEARCH, { title: v.title, cat: v.cat, hook: v.hook, why: v.why, beats: v.beats, sources: (v.sources || []).filter(s => s.found), format: v.format, rules: v.rules || [], style }, team, keys, Sdk, (m, j, passed) => { v.once = false; researched(v, m, j, passed); }, a => over('research', a.model, 'work', v));
    } catch (e) { console.error('Researcher:', e); } finally { picking = false; }
  }
  function researched(v, m, j, passed) {
    const u = S.research, name = MODELS[j.model].name; tally('research', m, j, v);
    const here = S.videos.includes(v); if (!here) return say('Researcher', `Stopped, because “${v.title}” was dropped`);
    if (m.type === 'error') { Object.assign(v, { error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '', stage: back(v), who: 'research' }); return say('Researcher', m.error, v.id); }
    u.jobs++; const n = m.result.claims.filter(c => c.sources.some(s => s.found)).length; Object.assign(v, { stage: 'assets', since: Date.now(), collect: true, plan: undefined, assets: undefined, research: { ...m.result, by: j.model, at: Date.now(), searches: j.searches }, note: [passed.length ? `${name} did this run. ${passed.join(' ')}` : '', m.other ? `Another Claude model (${m.model}) finished this run.` : ''].filter(Boolean).join(' ') });
    say('Researcher', `Wrote ${m.result.scripts.length === 2 ? 'both scripts' : 'the script'}, with ${n} ${n === 1 ? 'fact' : 'facts'} matched to a source`, v.id); nextAssets();
  }
  // The asset collector starts by itself once a script is ready. Only its plan costs money, and a plan that was paid for is kept.
  async function nextAssets() {
    if (S.gather || packing || closing) return; packing = true;
    try {
      const { Sdk, keys, list } = await choices(), shelf = await library(), style = (await taught()).assets, team = teamFor('assets', list), line = () => S.videos.find(v => v.stage === 'assets' && v.collect && v.research); let v = line(); if (closing) return;
      for (let cap; v && !planned(v) && team.length && (cap = over('assets', team[0].model, 'gather', v)); v = line()) { Object.assign(v, { collect: false, note: '', who: 'assets' }, cap); say('Asset collector', cap.error, v.id); changed(); }
      if (!v) return; v.collect = false; Object.assign(v, { error: '', code: '', note: '' });
      if (planned(v)) return gather(v); if (!team.length) { Object.assign(v, { who: 'assets', error: 'No AI is ready for the asset collector. Look in Settings.', code: 'key' }); return changed(); }
      S.gather = { id: v.id, since: Date.now(), est: guess('assets', team[0].model, v.format), phase: 'plan', ...fresh(team[0]) }; say('Asset collector', `Planning the scenes of “${v.title}” with ${MODELS[team[0].model].name}`, v.id); const at = v.research.at;
      launch('gather', ASSETS, { title: v.title, scripts: v.research.scripts, rules: v.assetRules || [], library: shelf, style }, team, keys, Sdk, (m, j, passed) => {
        v.once = false; tally('assets', m, j, v); if (!S.videos.includes(v)) return say('Asset collector', `Stopped, because “${v.title}” was dropped`);
        if (m.type === 'error') { Object.assign(v, { who: 'assets', error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '' }); return say('Asset collector', m.error, v.id); }
        v.plan = { at, by: j.model, scenes: m.result }; if (passed.length) v.note = `${MODELS[j.model].name} did the plan. ${passed.join(' ')}`; gather(v);
      }, a => over('assets', a.model, 'gather', v));
    } catch (e) { console.error('Asset collector:', e); } finally { packing = false; }
  }
  function gather(v) { // the free part: narration, pictures and models, all on this PC
    const stop = stops.gather = new AbortController(), scripts = v.research.scripts; v.take = (v.take || 0) + 1; S.gather = { id: v.id, since: Date.now(), phase: 'voice', n: 0, of: scripts.reduce((n, s) => n + s.scenes.length, 0), query: '', looks: [], pics: [] }; keepAwake(true); changed();
    const send = m => { const j = S.gather; if (!j || stop.signal.aborted) return;
      if (m.type === 'voice') Object.assign(j, { phase: 'voice', n: m.n, of: m.of }); else if (m.type === 'listening') Object.assign(j, { phase: 'listen', n: 0, of: 0 }); else if (m.type === 'looking') j.query = m.query;
      else if (m.type === 'pictures') { Object.assign(j, { phase: 'pictures', n: m.n, of: m.of, query: '' }); if (m.got) { j.looks.push({ q: m.query, n: m.got.length }); j.pics.push(...m.got); } } else return; changed(); };
    collect({ id: v.id, take: v.take, scripts, plan: v.plan.scenes, by: v.plan.by }, send, stop.signal).then(all => {
      if (!S.videos.includes(v)) return; S.assets.jobs++; Object.assign(v, { stage: 'edit', since: Date.now(), assets: all, cut: 'plan', shots: undefined, looks: undefined, draft: undefined, film: undefined, review: undefined, asked: undefined, auto: false, hand: false, past: undefined }); const p = all.scenes.reduce((n, s) => n + s.found.length, 0), m = new Set(all.scenes.flatMap(s => s.models.map(m => m.id))).size;
      say('Asset collector', `Recorded the narration and collected ${p} ${p === 1 ? 'picture' : 'pictures'} and ${m} 3D ${m === 1 ? 'model' : 'models'}`, v.id);
    }, e => {
      if (!S.videos.includes(v)) return say('Asset collector', `Stopped, because “${v.title}” was dropped`); const stopped = stop.signal.aborted; if (!stopped && !['novoice', 'voice'].includes(e.message)) console.error('Asset collector:', e);
      Object.assign(v, { who: 'assets', code: stopped ? 'stopped' : '', error: (stopped ? 'Stopped.' : e.message === 'novoice' ? 'The narrator’s voice was not found on this PC. Run “Set up” in the ES Studio folder.' : 'The narration or the files could not be made. The reason is in studio.log.') + ' The plan is kept, so starting again costs nothing.' }); say('Asset collector', v.error, v.id);
    }).catch(e => console.error('Asset collector:', e)).finally(() => { S.gather = null; changed(); rest(); nextAssets(); nextEdit(); });
  }
  // The editor. cut says what you or the asset collector asked for: 'plan' (shot plan and stills), 'draft' or 'film'. Only a shot plan costs money, and a paid plan is kept.
  async function nextEdit() {
    if (S.cut || cutting || closing) return; cutting = true;
    try {
      const { Sdk, keys, list } = await choices(), shelf = await measured(), style = (await taught()).edit, team = teamFor('edit', list), line = () => S.videos.find(v => v.stage === 'edit' && v.cut && v.assets), free = v => plotted(v) && !v.fix; let v = line(); if (closing) return;
      for (let cap; v && !free(v) && team.length && (cap = over('edit', team[0].model, 'cut', v)); v = line()) { Object.assign(v, { cut: '', note: '', who: 'edit' }, cap); say('Editor', cap.error, v.id); changed(); }
      if (!v) return; const want = v.cut; v.cut = ''; Object.assign(v, { error: '', code: '', note: '' });
      if (free(v)) return want === 'plan' || !v.looks ? look(v) : shoot(v, want === 'draft'); if (!team.length) { Object.assign(v, { who: 'edit', error: 'No AI is ready for the editor. Look in Settings.', code: 'key' }); return changed(); }
      const at = v.assets.at, fix = plotted(v) && v.fix; S.cut = { id: v.id, since: Date.now(), est: guess('edit', team[0].model, v.format), phase: 'plan', fix: fix ? fix.length : 0, ...fresh(team[0]) }; say('Editor', `${fix ? 'Changing' : 'Planning'} the shots of “${v.title}” with ${MODELS[team[0].model].name}`, v.id);
      launch('cut', EDIT, { title: v.title, scripts: scenesFor(v), rules: v.editRules || [], library: shelf, style, fix: fix ? { shots: v.shots.plan, remarks: fix } : null }, team, keys, Sdk, (m, j, passed) => {
        v.once = false; tally('edit', m, j, v); if (!S.videos.includes(v)) return say('Editor', `Stopped, because “${v.title}” was dropped`);
        if (m.type === 'error') { Object.assign(v, { who: 'edit', error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '' }); return say('Editor', m.error, v.id); }
        if (fix) for (const r of m.result) { const p = v.shots.plan.find(p => p.format === r.format && p.scene === r.scene); if (p?.words) r.words = p.words; } const keep = fix ? v.shots.plan.filter(p => !m.result.some(r => r.format === p.format && r.scene === p.scene)) : []; v.shots = { at, by: j.model, plan: [...keep, ...m.result].sort((a, b) => a.format === b.format ? a.scene - b.scene : a.format < b.format ? -1 : 1) }; v.fix = undefined; v.draft = v.film = v.review = undefined; if (!fix) v.asked = undefined;
        if (passed.length) v.note = `${MODELS[j.model].name} did the plan. ${passed.join(' ')}`; look(v);
      }, a => over('edit', a.model, 'cut', v));
    } catch (e) { console.error('Editor:', e); } finally { cutting = false; }
  }
  function room(v, phase, work, done) { // the free part of the editor's work: one job at a time on the graphics chip
    const stop = stops.cut = new AbortController(); S.cut = { id: v.id, since: Date.now(), phase, n: 0, of: 0 }; keepAwake(true); changed(); let told = 0;
    const send = m => { const j = S.cut; if (!j || stop.signal.aborted) return; if (m.type === 'waiting') { if (j.waiting === m.who) return; j.waiting = m.who; } else { j.waiting = ''; const { type, last, ...rest } = m; if (type === 'sound') Object.assign(j, { step: 'sound', format: m.format }); else Object.assign(j, rest, { step: type }); if (last?.src) j.last = last; if (type === 'frame' && Date.now() - told < 2000) return; told = Date.now(); } changed(); };
    work(send, stop.signal).then(r => { if (S.videos.includes(v)) done(r); }, e => {
      if (!S.videos.includes(v)) return say('Editor', `Stopped, because “${v.title}” was dropped`); const stopped = stop.signal.aborted; if (!stopped && !['film', 'nobrowser'].includes(e.message)) console.error('Editor:', e);
      Object.assign(v, { who: 'edit', code: stopped ? 'stopped' : '', error: (stopped ? 'Stopped.' : e.message === 'nobrowser' ? 'No browser was found on this PC that can draw the video.' : 'The pictures or the video could not be made. The reason is in studio.log.') + ' The shot plan is kept, so starting again costs nothing.' }); say('Editor', v.error, v.id);
    }).catch(e => console.error('Editor:', e)).finally(() => { S.cut = null; changed(); rest(); nextEdit(); nextReview(); });
  }
  const look = v => { v.cuts = (v.cuts || 0) + 1; room(v, 'stills', (send, signal) => stills({ dir: v.assets.dir, plan: v.shots.plan, scripts: v.research.scripts, voice: v.assets.voice, cut: v.cuts }, send, signal), r => { v.looks = { ...r, at: Date.now() }; v.draft = undefined; const bad = r.stills.filter(s => !s.src).length; if ((v.auto || v.hand) && !bad) { v.cut = 'film'; return say('Editor', 'Changed the shots. The video is made again now', v.id); } v.auto = false; say('Editor', `Made still pictures of ${r.stills.length} shots. They wait for you${bad ? `. ${bad} could not be drawn` : ''}`, v.id); }); };
  const shoot = (v, draft) => room(v, draft ? 'draft' : 'film', (send, signal) => render({ dir: v.assets.dir, formats: v.research.scripts.map(s => s.format), cut: v.looks.cut, draft }, send, signal), r => { if (draft) { v.draft = r; return say('Editor', 'The quick draft is ready for you to watch', v.id); } S.edit.jobs++; const nr = (v.version || 0) + 1; v.past = [...(v.past || []), { version: nr, at: Date.now(), hand: !!v.hand, film: r }].slice(-12); Object.assign(v, { film: { ...r, at: Date.now() }, version: nr, review: undefined, measured: undefined, stage: 'review', inspect: true, since: Date.now() }); say('Editor', `Finished the ${FORMATS[v.format]}`, v.id); });
  // The reviewer starts by itself when a video is finished. Measuring is free, looking at the shots is a small paid step. After that the video waits for you.
  async function nextReview() {
    if (S.check || checking || closing) return; checking = true;
    try {
      const { Sdk, keys, list } = await choices(), style = (await taught()).edit, team = teamFor('review', list), line = () => S.videos.find(v => v.stage === 'review' && v.inspect && v.film); let v = line(); if (closing) return;
      for (let cap; v && !v.hand && team.length && (cap = over('review', team[0].model, 'check', v)); v = line()) { Object.assign(v, { inspect: false, note: '', who: 'review' }, cap); say('Reviewer', cap.error, v.id); changed(); }
      if (!v) return; v.inspect = false; Object.assign(v, { error: '', code: '', note: '' }); if (!v.hand && !team.length) { Object.assign(v, { who: 'review', error: 'No AI is ready for the reviewer. Look in Settings.', code: 'key' }); return changed(); }
      const stop = stops.check = new AbortController(), base = { id: v.id, since: Date.now(), est: v.hand ? 0 : guess('review', team[0].model, v.format) }, gone = () => say('Reviewer', `Stopped, because “${v.title}” was dropped`); S.check = { ...base, phase: 'measure', n: 0, of: 0 }; say('Reviewer', `Checking “${v.title}”`, v.id); keepAwake(true); changed();
      measure({ dir: v.assets.dir, film: v.film, cut: v.looks.cut, voice: v.assets.voice }, m => { if (S.check && !stop.signal.aborted) { Object.assign(S.check, m); changed(); } }, stop.signal).then(async got => {
        if (v.hand) { S.check = null; Object.assign(v, { measured: got, review: null, hand: false, mine: true, asked: undefined, stage: 'videoGate', since: Date.now() }); say('Reviewer', 'Measured the video you changed yourself. It waits for you', v.id); changed(); rest(); return nextReview(); } // your own changes cost nothing, so the paid look waits for your button
        const pics = await images(got.shots); if (stop.signal.aborted) throw stop.signal.reason; v.measured = got; S.check = { ...base, phase: 'look', n: 0, of: got.shots.length, ...fresh(team[0]) };
        launch('check', REVIEW, { title: v.title, scripts: v.research.scripts, claims: v.research.claims, doubts: v.research.doubts, rules: v.reviewRules || [], style, asked: v.asked || [], shots: got.shots, images: pics }, team, keys, Sdk, (m, j, passed) => {
          v.once = false; tally('review', m, j, v); if (!S.videos.includes(v)) return gone();
          if (m.type === 'error') { Object.assign(v, { who: 'review', error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '' }); return say('Reviewer', m.error, v.id); }
          S.review.jobs++; const missed = m.result.requests.filter(r => r.done === false), k = m.result.findings.length;
          if (v.auto && missed.length && !v.loops) { // one more round by itself, inside your limits. After that you decide
            const list = missed.map(r => { const s = v.looks.stills.find(s => s.format === r.format && s.scene === r.scene); return s && { format: r.format, scene: r.scene, shot: s.shot, text: clean(`${r.text}${r.note ? ` The last try was not right: ${r.note}` : ''}`, 900) }; }).filter(Boolean);
            if (list.length) { Object.assign(v, { fix: list, loops: 1, stage: 'edit', cut: 'plan', since: Date.now(), who: 'edit', note: '' }); say('Reviewer', `Sent it back to the editor: ${list.length} of your points ${list.length === 1 ? 'does' : 'do'} not match yet`, v.id); nextEdit(); return; }
          }
          v.auto = false;  Object.assign(v, { mine: false, review: { ...m.result, by: j.model, at: Date.now() }, stage: 'videoGate', since: Date.now(), note: passed.length ? `${MODELS[j.model].name} did the check. ${passed.join(' ')}` : '' });
          say('Reviewer', `Looked at ${got.shots.length} shots and ${k ? `found ${k} ${k === 1 ? 'thing' : 'things'} to look at` : 'found nothing wrong'}. The video waits for you`, v.id);
        }, a => over('review', a.model, 'check', v));
      }).catch(e => {
        S.check = null; const stopped = stop.signal.aborted; if (!S.videos.includes(v)) gone(); else { if (!stopped && e.message !== 'review') console.error('Reviewer:', e); Object.assign(v, { hand: false, who: 'review', code: stopped ? 'stopped' : '', error: stopped ? 'Stopped. Nothing was charged for this check.' : 'The video could not be measured. The reason is in studio.log.' }); say('Reviewer', v.error, v.id); }
        changed(); rest(); nextReview();
      });
    } catch (e) { console.error('Reviewer:', e); } finally { checking = false; }
  }
  // The publisher starts by itself when you approve a video: it writes the words of the posts, a small paid step. Then everything waits for your yes.
  async function nextPost() {
    if (S.words || wording || closing) return; wording = true;
    try {
      const { Sdk, keys, list } = await choices(), style = (await taught()).publish || [], team = teamFor('publish', list), line = () => S.videos.find(v => v.stage === 'publish' && v.write && v.film); let v = line(); if (closing) return;
      for (let cap; v && team.length && (cap = over('publish', team[0].model, 'words', v)); v = line()) { Object.assign(v, { write: false, note: '', who: 'publish' }, cap); say('Publisher', cap.error, v.id); changed(); }
      if (!v) return; v.write = false; Object.assign(v, { error: '', code: '', note: '' }); if (!team.length) { Object.assign(v, { who: 'publish', error: 'No AI is ready for the publisher. Look in Settings.', code: 'key' }); return changed(); }
      const at = v.research.at; S.words = { id: v.id, since: Date.now(), est: guess('publish', team[0].model, v.format), ...fresh(team[0]) }; say('Publisher', `Writing the posts for “${v.title}” with ${MODELS[team[0].model].name}`, v.id);
      launch('words', PUBLISH, { title: v.title, hook: v.hook, scripts: v.research.scripts, claims: v.research.claims.filter(c => c.sources.some(s => s.found)), doubts: v.research.doubts, rules: v.publishRules || [], style }, team, keys, Sdk, (m, j, passed) => {
        v.once = false; tally('publish', m, j, v); if (!S.videos.includes(v)) return say('Publisher', `Stopped, because “${v.title}” was dropped`); if (v.stage !== 'publish') return;
        if (m.type === 'error') { Object.assign(v, { who: 'publish', error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '' }); return say('Publisher', m.error, v.id); }
        S.publish.jobs++; const old = v.post; build(v, m.result).then(posts => { if (!S.videos.includes(v) || v.stage !== 'publish') return; v.post = { privacy: 'public', cover: 1, ...old, at, film: v.film.at, by: j.model, made: Date.now(), posts: posts.map(p => { const was = old?.film === v.film.at && old.posts.find(x => x.key === p.key); return was?.state && was.state !== 'failed' ? was : p; }) }; v.who = 'publish'; v.note = passed.length ? `${MODELS[j.model].name} wrote this. ${passed.join(' ')}` : ''; say('Publisher', 'Wrote the posts. They wait for your yes', v.id); changed(); findChannels(); }).catch(e => { console.error('Publisher:', e); Object.assign(v, { who: 'publish', error: 'The posts could not be put together. The reason is in studio.log.', code: '' }); changed(); });
      }, a => over('publish', a.model, 'words', v));
    } catch (e) { console.error('Publisher:', e); } finally { wording = false; }
  }
  // Your accounts, read from Buffer. Kept only while this program runs.
  let accounts = { key: '', list: [], error: '', code: '', on: false };
  let finding = null; const findChannels = force => finding ||= loadChannels(force).finally(() => { finding = null; }); // whoever asks while it is loading waits for the same answer
  async function loadChannels(force) {
    const key = (await getKeys()).buffer?.key || ''; if (accounts.on || closing || !force && key === accounts.key && (accounts.list.length || !key)) return; accounts = { key, list: [], error: '', code: '', on: !!key }; bus.emit('change'); if (!key) return;
    try { accounts.list = await channels(key); if (!accounts.list.length) accounts.error = 'No YouTube or Instagram is connected in this Buffer account.'; } catch (e) { if (!e.plain) console.error('Buffer:', e); Object.assign(accounts, { error: e.plain || 'Your channels could not be read. The reason is in studio.log.', code: e.code }); }
    accounts.on = false; rev++; bus.emit('change');
  }
  const OUT = ['queued', 'handing', 'sending', 'scheduled'], out = v => !!v?.post?.posts.some(p => OUT.includes(p.state)), site = p => p.site === 'youtube' ? 'YouTube' : 'Instagram';
  function words(v, b) { // takes over what you typed. Posts that are already out are never changed
    for (const x of (Array.isArray(b.posts) ? b.posts : []).slice(0, 6)) { const p = v.post.posts.find(p => p.key === x?.key); if (!p || p.state && p.state !== 'failed') continue; if (typeof x.title === 'string' && p.site === 'youtube') p.title = clean(x.title, 200); if (typeof x.text === 'string') p.text = tidyText(x.text); if (typeof x.on === 'boolean') p.on = x.on; }
    if (['public', 'unlisted', 'private'].includes(b.privacy)) v.post.privacy = b.privacy; if (Number.isInteger(b.cover) && v.looks?.stills.some(s => s.format === 'reel' && s.shot === b.cover)) v.post.cover = b.cover;
  }
  async function deliver(v, key, when, to) { // after your yes: gives the video to Buffer once, then hands over each post, one after the other
    const stop = stops.send = new AbortController(), go = v.post.posts.filter(p => p.state === 'queued'); S.send = { id: v.id, since: Date.now(), phase: 'upload', site: '', n: 0, of: 0 }; keepAwake(true); changed(); let told = 0;
    try {
      const kept = v.post.files ??= {};
      for (const f of [...new Set(go.map(p => p.format))]) { if (kept[f]?.film === v.film.at && Date.now() - kept[f].at < 5 * 864e5 && kept[f].org === to[go[0].site].org) continue; const file = join(VIDEOS, v.film[f].src.slice('/videos/'.length)); // Buffer throws unused files away after seven days
        Object.assign(S.send, { phase: 'upload', format: f, n: 0, of: 100 }); changed(); const { statSync } = await import('node:fs'), size = statSync(file).size; const id = await upload(key, to[go[0].site].org, file, n => { if (!S.send || stop.signal.aborted || Date.now() - told < 700) return; told = Date.now(); S.send.n = Math.min(99, Math.round(n / size * 100)); bus.emit('change'); }, stop.signal); kept[f] = { id, at: Date.now(), film: v.film.at, org: to[go[0].site].org }; }
      for (const p of go) {
        stop.signal.throwIfAborted(); const s = p.site === 'instagram' && v.looks.stills.find(s => s.format === 'reel' && s.shot === v.post.cover); Object.assign(S.send, { phase: 'hand', site: p.site, n: 100 }); Object.assign(p, { state: 'handing', error: '', channel: to[p.site].name, privacy: p.site === 'youtube' ? v.post.privacy : 'public' }); rev++; bus.emit('change'); await save(); // written down first, so a crash right here can never lead to a second post
        try { const r = await create(key, { channel: to[p.site].id, site: p.site, format: p.format, title: p.title, text: p.text, asset: kept[p.format].id, privacy: v.post.privacy, cover: s ? (s.at + s.seconds * .6) * 1000 : 0, when }); Object.assign(p, { id: r.id, link: r.externalLink || '', state: when ? 'scheduled' : 'sending', when: when || 0, looks: 0, next: Date.now() + FIRST }); if (when) p.next = Math.max(p.next, when + FIRST); say('Publisher', when ? `Planned the ${site(p)} post` : `Handed the video to ${site(p)}`, v.id); }
        catch (e) { if (!e.plain) console.error('Publisher:', e); if (e.sure && e.plain) { Object.assign(p, { state: 'failed', error: e.plain }); if (e.code === 'bufferkey') v.code = e.code; } else Object.assign(p, { state: 'unsure', error: UNSURE }); say('Publisher', `${site(p)}: ${p.error}`, v.id); }
        changed();
      }
    } catch (e) { const stopped = stop.signal.aborted; if (!stopped && !e.plain) console.error('Publisher:', e); go.forEach(p => { if (p.state === 'queued') p.state = ''; }); Object.assign(v, { who: 'publish', code: stopped ? 'stopped' : e.code || '', error: (stopped ? 'Stopped.' : e.plain || 'The video could not be sent. The reason is in studio.log.') + (go.some(p => p.state) ? ' Look at each post below.' : ' Nothing was published.') }); say('Publisher', v.error, v.id); }
    S.send = null; closeUp(v); changed(); rest(); follow();
  }
  function closeUp(v) { // every post you wanted is out
    const P = v.post?.posts; if (v.stage !== 'publish' || !P || !P.every(p => p.state === 'live')) return; S.publish.sent = (S.publish.sent || 0) + 1; Object.assign(v, { stage: 'analyse', since: Date.now(), error: '', code: '', note: '' }); say('Publisher', 'The video is out. The analyst watches its numbers now', v.id); count();
  }
  // Asks Buffer how the posts are doing. This is free and only reads, so it carries on after a restart.
  const FIRST = Number(process.env.ES_BUFFER_LOOK) || 15000; let clock = null, following = false;
  async function follow() {
    clearTimeout(clock); if (following || closing) return; following = true;
    try {
      const all = () => S.videos.flatMap(v => (v.post?.posts || []).filter(p => ['sending', 'scheduled'].includes(p.state) && p.id).map(p => [v, p])), key = all().length && (await getKeys()).buffer?.key;
      if (key) for (const [v, p] of all().filter(([, p]) => (p.next || 0) <= Date.now())) {
        p.looks = (p.looks || 0) + 1; p.next = Date.now() + Math.min(30 * 60e3, FIRST * 2 ** Math.min(p.looks, 8));
        try { const r = await lookAt(key, p.id); if (!['sending', 'scheduled'].includes(p.state)) continue; if (r.externalLink && /^https:\/\//.test(r.externalLink)) p.link = r.externalLink;
          if (r.status === 'sent') { Object.assign(p, { state: 'live', sent: Date.parse(r.sentAt) || Date.now(), error: '' }); say('Publisher', `The ${site(p)} post is out`, v.id); closeUp(v); }
          else if (r.status === 'error') { Object.assign(p, { state: 'failed', error: `${site(p)} did not take it: ${clean(r.error?.message, 300) || 'no reason given'}` }); say('Publisher', p.error, v.id); }
          else if (r.status === 'scheduled' && p.state === 'scheduled' && Date.parse(r.dueAt) > Date.now()) { p.when = Date.parse(r.dueAt); p.next = p.when + FIRST; } // you may have moved it in Buffer
        } catch (e) { if (!e.plain) console.error('Buffer:', e); if (e.code === 'gone') Object.assign(p, { state: 'unsure', error: 'Buffer does not have this post any more. Look at your channel before you decide.' }); }
        changed();
      }
      const next = all().map(([, p]) => p.next || 0); if (next.length && !closing) { clock = setTimeout(follow, Math.min(6 * 36e5, Math.max(key ? 1000 : 60e3, Math.min(...next) - Date.now()))); clock.unref?.(); }
    } catch (e) { console.error('Publisher:', e); } finally { following = false; }
  }
  // The numbers of everything that is out. Reading them is free. Buffer collects them once a day, so asking a few times a day is enough.
  const EVERY = Number(process.env.ES_NUMBERS) || 6 * 36e5, AFTER = Number(process.env.ES_REPORT_AFTER) || 2 * DAY; let ticker = null, reading = false; const news = { on: false, error: '', code: '', at: 0 };
  async function count(only) { // only: ask now, because you pressed the button
    clearTimeout(ticker); if (reading || closing) return; reading = true; const all = () => S.videos.flatMap(v => (v.post?.posts || []).filter(watching).map(p => [v, p])), todo = all().filter(([, p]) => only || (p.ask || 0) <= Date.now());
    try {
      const key = todo.length && (await getKeys()).buffer?.key; if (todo.length) { Object.assign(news, { on: !!key, error: key ? '' : 'The Buffer key is missing. Add it in Settings.', code: key ? '' : 'bufferkey' }); rev++; bus.emit('change'); }
      if (key) for (const [v, p] of todo) {
        p.ask = Date.now() + EVERY;
        try { const f = figures(await numbers(key, p.id)); if (!f || p.state !== 'live') continue; p.nums = f; if (p.trail?.at(-1)?.of !== f.of) p.trail = [...(p.trail || []), { of: f.of, views: f.views }].slice(-100); }
        catch (e) { if (!e.plain) console.error('Buffer:', e); if (e.code === 'gone') { p.ask = Date.now() + 7 * DAY; continue; } Object.assign(news, { error: e.plain || 'The numbers could not be read. The reason is in studio.log.', code: e.code || '' }); break; }
      }
      if (key && !news.error) { // your other posts on the same accounts, to compare with. Accounts ES Studio never posted to are left alone
        if (!accounts.list.length || accounts.key !== key) await findChannels(true); const own = new Set(S.videos.flatMap(v => [...(v.post?.posts || []), ...(v.links || [])]).map(p => p.id).filter(Boolean)), used = accounts.list.filter(c => S.videos.some(v => v.post?.posts.some(p => p.site === c.site && p.state === 'live' && p.channel === c.name)));
        for (const c of used) try { const got = (await earlier(key, c.org, c.id)).filter(r => !own.has(r.id)).map(r => other(r, c.site, S.others.find(o => o.id === r.id))).filter(Boolean); S.others = [...S.others.filter(o => !own.has(o.id) && (o.site !== c.site || !got.some(g => g.id === o.id))), ...got].sort((a, b) => b.sent - a.sent).slice(0, 120); } catch (e) { if (!e.plain) console.error('Buffer:', e); Object.assign(news, { error: e.plain || 'Your earlier posts could not be read. The reason is in studio.log.', code: e.code || '' }); }
      }
      if (todo.length) { if (!news.error) news.at = Date.now(); for (const v of S.videos) if (due(v, AFTER)) v.tell = true; news.on = false; changed(); }
    } catch (e) { console.error('Analyst:', e); } finally { reading = false; news.on = false; }
    const next = all().map(([, p]) => p.ask || 0); if (next.length && !closing) { ticker = setTimeout(count, Math.min(6 * 36e5, Math.max(news.error ? Math.min(EVERY, 30 * 60e3) : 1000, Math.min(...next) - Date.now()))); ticker.unref?.(); } nextReport();
  }
  // Two days after a video came out the analyst explains its numbers once by itself, a small paid step.
  async function nextReport() {
    if (S.tell || telling || closing) return; telling = true;
    try {
      const { Sdk, keys, list } = await choices(), style = (await readStyle()).analyse || [], team = teamFor('analyse', list), line = () => S.videos.find(v => v.stage === 'analyse' && v.tell); let v = line(); if (closing) return;
      for (let cap; v && team.length && (cap = over('analyse', team[0].model, 'tell', v)); v = line()) { Object.assign(v, { tell: false, note: '', who: 'analyse' }, cap); say('Analyst', cap.error, v.id); changed(); }
      if (!v) return; v.tell = false; Object.assign(v, { error: '', code: '', note: '', who: 'analyse' }); if (!team.length) { Object.assign(v, { error: 'No AI is ready for the analyst. Look in Settings.', code: 'key' }); return changed(); }
      const q = material(v, S.videos, v.tellRules || [], style, S.others); S.tell = { id: v.id, since: Date.now(), est: guess('analyse', team[0].model, v.format), ...fresh(team[0]) }; say('Analyst', `Reading the numbers of “${v.title}” with ${MODELS[team[0].model].name}`, v.id);
      launch('tell', ANALYSE, q, team, keys, Sdk, (m, j, passed) => {
        v.once = false; tally('analyse', m, j, v); if (!S.videos.includes(v)) return say('Analyst', `Stopped, because “${v.title}” was dropped`);
        if (m.type === 'error') { Object.assign(v, { who: 'analyse', error: m.error, code: m.code || '', note: passed.length ? `Tried first: ${passed.join(' ')}` : '' }); return say('Analyst', m.error, v.id); }
        S.analyse.jobs++; const { lessons, ...r } = m.result, off = S.lessons.filter(l => l.video === v.id && !l.on).map(l => l.text); v.report = { ...r, at: Date.now(), by: j.model, views: q.views, lessons: lessons.length }; v.over = true; v.note = passed.length ? `${MODELS[j.model].name} wrote this. ${passed.join(' ')}` : '';
        S.lessons = [...lessons.map((l, i) => ({ ...l, id: `${v.id}-${Date.now()}-${i}`, video: v.id, title: v.title, at: Date.now(), on: !off.includes(l.text) })), ...S.lessons.filter(l => l.video !== v.id)].slice(0, 40); say('Analyst', `${r.finding}${lessons.length ? ` ${lessons.length === 1 ? 'One lesson goes' : 'Two lessons go'} to the team` : ''}`, v.id);
      }, a => over('analyse', a.model, 'tell', v));
    } catch (e) { console.error('Analyst:', e); } finally { telling = false; }
  }
  setTimeout(() => { if (S.videos.some(v => v.stage === 'publish')) findChannels(); follow(); count(); }, 1500).unref();
  function finish(m, j, passed) {
    S.by = j.ai; S.byModel = MODELS[j.model].name; const before = passed.length ? `${S.byModel} did this run. ${passed.join(' ')}` : ''; const u = S.tokens;
    if (m.used) { const read = m.used.in + m.used.read + m.used.write; u.in += read; u.out += m.used.out; if (read + m.used.out) u.history = [...u.history, read + m.used.out].slice(-14); charge(m.cost); if (m.type === 'done') learn('scout', j.model, undefined, m.cost); S.cost = m.cost || 0; }
    if (m.type === 'error') { S.error = m.error; S.code = m.code || ''; S.note = passed.length ? `Tried first: ${passed.join(' ')}` : ''; return say('Trend scout', m.error); }
    for (const t of m.result) { S.videos.push({ id: pad(S.nextId++), stage: 'topicGate', since: Date.now(), by: j.model, ...t }); S.had.unshift(t.title); } S.had.length = Math.min(S.had.length, 60); u.jobs++;
    S.last = { title: m.result.map(t => t.title).join(', '), searches: j.searches }; S.note = [before, m.other ? `Another Claude model (${m.model}) finished this run.` : ''].filter(Boolean).join(' ');
    say('Trend scout', `Found ${m.result.length} ${m.result.length === 1 ? 'topic' : 'topics'} for you after ${j.searches.length} ${j.searches.length === 1 ? 'search' : 'searches'}`);
  }
  const filmOf = v => ({ dir: v.assets.dir, plan: v.shots.plan, scripts: v.research.scripts, voice: v.assets.voice });
  const editable = v => !v || !['edit', 'review', 'videoGate'].includes(v.stage) || !plotted(v) || !v.looks || v.fix ? 'This video cannot be changed on the timeline now.' : v.cut || v.inspect || [S.cut, S.check, S.gather, S.work].some(j => j?.id === v.id) ? 'An agent is still working on this video.' : '';
  let peeking = null;
  async function edits(path, b, gone) { // what the timeline asks for: how the video looks with your changes, or pictures of one shot. Nothing is saved. Returns [status, body]
    const v = S.videos.find(v => v.id === b?.id), ops = Array.isArray(b?.ops) ? b.ops : []; if (!v || !plotted(v) || !v.looks) return [409, { error: 'This video has no timeline yet.' }];
    try {
      if (path !== '/api/film/look') return [200, { cut: v.looks.cut, films: await timeline(filmOf(v), ops) }];
      if (S.cut || S.check?.phase === 'measure' || S.check?.phase === 'frames' || peeking || await heavy()) return [409, { error: 'This PC is busy with a video. Try again when it is finished.' }]; peeking = new AbortController(); const stop = AbortSignal.any([peeking.signal, gone]);
      try { return [200, { looks: await peek(filmOf(v), ops, b.format, b.u, stop) }]; } finally { peeking = null; }
    } catch (e) { if (!gone.aborted) console.error('Timeline:', e); return [400, { error: path === '/api/film/look' ? 'This shot could not be drawn. The reason is in studio.log.' : 'These changes do not fit together. Undo the last one.' }]; }
  }
  async function act(b) { // everything the page may ask for. Returns [status, error, code]
    const v = S.videos.find(v => v.id === b?.id);
    if (b?.action === 'start') return start(b);
    if (b?.action === 'stop') { stops[{ research: 'work', assets: 'gather', edit: 'cut', review: 'check', publish: S.send ? 'send' : 'words', analyse: 'tell' }[b.agent] || 'job']?.abort(); return [200]; }
    if (b?.action === 'approve') { if (v?.stage !== 'topicGate') return [409, 'That topic is not waiting any more.']; if (!Object.hasOwn(FORMATS, b.format)) return [400, 'Choose a format first.']; v.format = b.format; Object.assign(v, { stage: 'research', since: Date.now(), go: true, rules: readRules(b.rules), assetRules: readRules(b.assetRules), editRules: readRules(b.editRules), reviewRules: readRules(b.reviewRules) }); say('You', `Approved the topic as a ${FORMATS[b.format]}`, v.id); changed(); nextTopic(); return [200]; }
    if (b?.action === 'research') { if (!['research', 'assets', 'edit', 'review', 'videoGate'].includes(v?.stage) || !Object.hasOwn(FORMATS, v.format)) return [409, 'That topic cannot be researched now.']; if (v.go || S.work?.id === v.id) return [409, 'The researcher already has that topic.']; if (S.gather?.id === v.id) return [409, 'The asset collector is working on that video. Stop it first.']; if (S.cut?.id === v.id) return [409, 'The editor is working on that video. Stop it first.']; if (S.check?.id === v.id) return [409, 'The reviewer is working on that video. Stop it first.']; const notes = (Array.isArray(b.notes) ? b.notes : []).slice(0, 20).map(t => clean(t, 600)).filter(Boolean).map(t => ({ avoid: false, text: `About the version before: ${t}` })); Object.assign(v, { stage: 'research', since: Date.now(), go: true, collect: false, once: b.once === true, error: '', code: '', inspect: false, rules: [...readRules(b.rules), ...notes], assetRules: readRules(b.assetRules) }); say('You', v.once ? 'Allowed this video to go over its limit once' : v.research ? 'Asked for a new script' : 'Started the research', v.id); changed(); nextTopic(); return [200]; }
    if (b?.action === 'collect') { if (!['assets', 'edit'].includes(v?.stage) || !v.research) return [409, 'That video has no script to collect for.']; if (v.collect || S.gather?.id === v.id) return [409, 'The asset collector already has that video.']; if (S.cut?.id === v.id) return [409, 'The editor is working on that video. Stop it first.']; Object.assign(v, { stage: 'assets', since: Date.now(), collect: true, once: b.once === true, error: '', code: '', assetRules: readRules(b.assetRules) }, b.fresh === true ? { plan: undefined } : {}); say('You', v.once ? 'Allowed this video to go over its limit once' : b.fresh === true ? 'Asked for a new plan of the scenes' : 'Started the asset collector', v.id); changed(); nextAssets(); return [200]; }
    if (['cut', 'fix', 'draft', 'film'].includes(b?.action)) { // cut: plan and stills. fix: change shots after your remarks
      if (!['edit', 'review', 'videoGate'].includes(v?.stage) || !v.assets) return [409, 'That video is not with the editor.']; if (v.cut || S.cut?.id === v.id) return [409, 'The editor already has that video.']; if (S.gather?.id === v.id || S.work?.id === v.id || S.check?.id === v.id) return [409, 'Another agent is still working on that video.'];
      if (['draft', 'film'].includes(b.action) && (!plotted(v) || !v.looks || v.fix)) return [409, 'The editor has no pictures of this video yet.'];
      if (b.action === 'fix') { const most = f => v.looks?.stills.filter(s => s.format === f).length || 0, list = (Array.isArray(b.remarks) ? b.remarks : []).slice(0, 40).map(r => ({ format: r?.format, shot: Number(r?.shot), text: clean(r?.text, 650) })).filter(r => r.text && r.shot >= 1 && r.shot <= most(r.format)).map(r => ({ ...r, scene: v.looks.stills.find(s => s.format === r.format && s.shot === r.shot).scene })); if (!list.length) return [400, 'Write what should change first.']; v.fix = v.asked = list; v.hand = false; v.auto = b.auto === true; v.loops = 0; }
      if (b.action === 'cut' && b.fresh === true) { v.shots = v.fix = v.asked = undefined; v.auto = v.hand = false; }
      Object.assign(v, { stage: 'edit', cut: b.action === 'fix' ? 'plan' : b.action === 'cut' ? 'plan' : b.action, once: b.once === true, error: '', code: '', inspect: false, editRules: readRules(b.editRules), ...(Array.isArray(b.reviewRules) ? { reviewRules: readRules(b.reviewRules) } : {}) });
      say('You', v.once ? 'Allowed this video to go over its limit once' : { cut: b.fresh === true ? 'Asked for a new shot plan' : 'Started the editor', fix: `Asked for changes in ${v.fix?.length} ${v.fix?.length === 1 ? 'shot' : 'shots'}`, draft: 'Asked for a quick draft', film: 'Approved the pictures. The video is made now' }[b.action], v.id); changed(); nextEdit(); return [200]; }
    if (b?.action === 'edit') { // your own changes on the timeline. Free: no AI is asked, this PC makes the video again
      const no = editable(v); if (no) return [409, no]; if (b.cut !== v.looks.cut) return [409, 'This video was changed meanwhile. Open the timeline again.']; if (!Array.isArray(b.ops) || !b.ops.length) return [400, 'Change something first.'];
      try { await timeline(filmOf(v), b.ops); } catch (e) { console.error('Timeline:', e); return [400, 'These changes do not fit together. Undo the last one.']; } if (editable(v)) return [409, editable(v)];
      v.shots.plan = change(v.shots.plan, b.ops); if (v.film && !v.past) v.past = [{ version: v.version, at: v.film.at, film: v.film }]; Object.assign(v, { hand: true, auto: false, stage: 'edit', since: Date.now(), cut: 'plan', inspect: false, error: '', code: '', note: '' }); say('You', `Made ${b.ops.length} ${b.ops.length === 1 ? 'change' : 'changes'} on the timeline. The video is made again`, v.id); changed(); nextEdit(); return [200]; }
    if (b?.action === 'inspect') { if (!['review', 'videoGate'].includes(v?.stage) || !v.film) return [409, 'That video is not finished.']; if (v.inspect || S.check?.id === v.id) return [409, 'The reviewer already has that video.']; Object.assign(v, { hand: false, stage: 'review', inspect: true, once: b.once === true, error: '', code: '', reviewRules: readRules(b.reviewRules) }); say('You', v.once ? 'Allowed this video to go over its limit once' : 'Asked the reviewer to check the video', v.id); changed(); nextReview(); return [200]; }
    if (b?.action === 'skip') { if (v?.stage !== 'review' || !v.film) return [409, 'That video is not with the reviewer.']; if (S.check?.id === v.id) return [409, 'The reviewer is working on that video. Stop it first.']; Object.assign(v, { stage: 'videoGate', since: Date.now(), inspect: false, error: '', code: '', review: null }); say('You', 'Took the video without the reviewer’s check', v.id); changed(); return [200]; }
    if (b?.action === 'accept') { if (v?.stage !== 'videoGate') return [409, 'That video is not waiting for you.']; 
      if (v.post && v.post.film !== v.film.at) { v.links = [...(v.links || []), ...v.post.posts.filter(p => p.state === 'live').map(p => ({ site: p.site, link: p.link, sent: p.sent, version: p.version }))].slice(-12); v.post.film = v.film.at; v.post.cover = 1; v.post.posts.forEach(p => Object.assign(p, { state: '', id: undefined, link: '', error: '', next: undefined, nums: undefined, trail: undefined, ask: undefined, open: undefined })); v.report = undefined; v.over = false; } // a new version may be posted, the old one keeps its links
      Object.assign(v, { stage: 'publish', since: Date.now(), who: 'publish', error: '', code: '', note: '', write: !v.post || v.post.at !== v.research.at, publishRules: readRules(b.rules) }); if (v.post && v.post.at !== v.research.at) v.post = undefined; say('You', 'Approved the video. The publisher prepares the posts', v.id); changed(); nextPost(); findChannels(); return [200]; } // nothing is uploaded here
    if (b?.action === 'channels') { await findChannels(true); return accounts.error ? [409, accounts.error, accounts.code] : [200]; }
    if (['write', 'post', 'publish', 'back', 'settle', 'finish'].includes(b?.action)) {
      if (v?.stage !== 'publish' || !v.film) return [409, 'That video is not with the publisher.']; if (v.write || S.words?.id === v.id) return [409, 'The publisher is still writing.']; if (S.send?.id === v.id) return [409, 'The publisher is sending this video now.'];
      if (b.action === 'write') { if (out(v)) return [409, 'A post is on its way. Wait until it is out, or take it back first.']; Object.assign(v, { write: true, once: b.once === true, error: '', code: '', who: 'publish', publishRules: readRules(b.rules) }); say('You', v.once ? 'Allowed this video to go over its limit once' : v.post ? 'Asked for new words' : 'Started the publisher', v.id); changed(); nextPost(); return [200]; }
      if (!v.post) return [409, 'The posts are not written yet.']; const p = v.post.posts.find(p => p.key === b.key);
      if (b.action === 'post') { words(v, b); changed(); return [200]; }
      if (b.action === 'back') { if (p?.state !== 'scheduled') return [409, 'That post is not waiting for its time.']; const key = (await getKeys()).buffer?.key; if (!key) return [400, 'The Buffer key is missing. Add it in Settings.', 'bufferkey']; try { const r = await lookAt(key, p.id); if (r.status !== 'scheduled') { p.next = 0; follow(); return [409, 'It is already on its way, so it cannot be taken back here.']; } await takeBack(key, p.id); } catch (e) { if (!e.plain) console.error('Buffer:', e); return [409, e.plain || 'It could not be taken back. The reason is in studio.log.', e.code]; } Object.assign(p, { state: '', id: undefined, when: 0, next: undefined }); say('You', `Took back the planned ${site(p)} post`, v.id); changed(); return [200]; }
      if (b.action === 'settle') { if (p?.state !== 'unsure' && !(b.there === true && p && (!p.state || p.state === 'failed'))) return [409, 'That post is already clear.']; Object.assign(p, b.there === true ? { state: 'live', error: '', sent: Date.now() } : { state: '', error: '', id: undefined, next: undefined }); say('You', b.there === true ? p.link ? `Saw the ${site(p)} post on the channel` : `Said the ${site(p)} post is on the channel` : `Found no ${site(p)} post, so it may be sent again`, v.id); if (!v.post.posts.some(p => p.state === 'unsure')) Object.assign(v, { error: '', code: '' }); closeUp(v); changed(); return [200]; }
      if (b.action === 'finish') { if (out(v) || !v.post.posts.some(p => p.state === 'live') || v.post.posts.some(p => p.state === 'unsure')) return [409, 'Not every post is clear yet.']; Object.assign(v, { stage: 'analyse', since: Date.now(), error: '', code: '' }); S.publish.sent = (S.publish.sent || 0) + 1; say('You', 'Finished this video without the other posts', v.id); changed(); count(); return [200]; }
      // publish: the only place where something goes out, and only for the version, words, accounts and time you said yes to
      if (S.send) return [409, 'The publisher is still sending another video. Try again in a moment.']; if (b.yes !== true || b.film !== v.film.at || v.post.film !== v.film.at) return [409, 'This video was changed meanwhile. Look at it again first.']; words(v, b); const go = v.post.posts.filter(p => p.on && (!p.state || p.state === 'failed')); if (!go.length) return [400, 'Switch on at least one post.'];
      for (const p of go) { const no = check(p); if (no) { changed(); return [400, no]; } } const when = b.when === null || b.when === undefined ? 0 : Number(b.when); if (when !== 0 && !(when > Date.now() + 2 * 60e3 && when < Date.now() + 60 * 864e5)) return [400, 'Choose a time between a few minutes and 60 days from now.'];
      const key = (await getKeys()).buffer?.key; if (!key) return [400, 'The Buffer key is missing. Add it in Settings.', 'bufferkey']; if (!accounts.list.length || accounts.key !== key) await findChannels(true); const to = {};
      for (const p of go) { const c = accounts.list.find(c => c.id === b.channels?.[p.site] && c.site === p.site); if (!c) return [409, accounts.error || `Choose which ${site(p)} account to use.`, accounts.code]; if (c.problem) return [409, `${c.name}: ${c.problem}`]; to[p.site] = c; if (!existsSync(join(VIDEOS, v.film[p.format].src.slice('/videos/'.length)))) return [409, 'The video file was not found on this PC.']; }
      if (S.send || v.stage !== 'publish' || go.some(p => p.state && p.state !== 'failed')) return [409, 'The publisher is already sending.']; v.tellRules = readRules(b.tellRules); go.forEach(p => Object.assign(p, { state: 'queued', error: '', version: v.version })); Object.assign(v, { error: '', code: '', note: '', who: 'publish' }); say('You', `Said yes to ${when ? 'the plan for' : 'publishing on'} ${[...new Set(go.map(site))].join(' and ')}`, v.id); deliver(v, key, when, to); return [200];
    }
    if (b?.action === 'numbers') { if (reading) return [200]; if (!S.videos.some(v => v.post?.posts.some(watching))) return [409, 'There is no published post whose numbers can be read.']; if (Date.now() - news.at < 20e3) return [200]; await count(true); return news.error ? [409, news.error, news.code] : [200]; }
    if (b?.action === 'lesson') { const l = S.lessons.find(l => l.id === b.key); if (!l) return [409, 'That lesson is already gone.']; if (b.remove === true) S.lessons = S.lessons.filter(x => x !== l); else l.on = b.on === true; changed(); return [200]; }
    if (['report', 'seen', 'open', 'close'].includes(b?.action)) {
      if (v?.stage !== 'analyse') return [409, 'That video is not with the analyst.']; if (v.tell || S.tell?.id === v.id) return [409, 'The analyst is already working on that video.'];
      if (b.action === 'seen') { v.studio = String(b.text ?? '').replace(/\r/g, '').trim().slice(0, 2000); changed(); return [200]; }
      if (b.action === 'open') { const p = v.post?.posts.find(p => p.key === b.key); if (p?.state !== 'live' || p.privacy !== 'private') return [409, 'That post is not private any more.']; Object.assign(p, { privacy: 'public', open: Date.now(), ask: 0, nums: undefined, trail: undefined }); v.over = !!v.report; say('You', `Made the ${site(p)} post public`, v.id); changed(); count(); return [200]; }
      if (b.action === 'close') { Object.assign(v, { over: true, error: '', code: '' }); say('You', 'Closed this video without a report', v.id); changed(); return [200]; }
      if (!v.studio && !material(v, S.videos, [], []).views) return [409, 'There are no numbers yet. Wait until they arrive, or note what YouTube Studio shows.'];
      Object.assign(v, { tell: true, once: b.once === true, error: '', code: '', who: 'analyse', tellRules: readRules(b.rules) }); say('You', v.once ? 'Allowed this video to go over its limit once' : v.report ? 'Asked for a new report' : 'Asked for a report', v.id); changed(); nextReport(); return [200];
    }
    if (b?.action === 'reopen') { if (v?.stage !== 'publish') return [409, 'That video is not with the publisher.']; if (S.send?.id === v.id || out(v)) return [409, 'A post is on its way. Wait until it is out, or take it back first.']; v.write = false; Object.assign(v, { stage: 'videoGate', since: Date.now(), error: '', code: '' }); if (S.words?.id === v.id) stops.words?.abort(); say('You', 'Took the video back to look at it again', v.id); changed(); return [200]; }
    if (b?.action === 'drop') { if (!v) return [409, 'That topic is already gone.']; if (S.send?.id === v.id || out(v)) return [409, 'A post is on its way. Wait until it is out, or take it back first.']; if (S.words?.id === v.id) stops.words?.abort(); if (S.tell?.id === v.id) stops.tell?.abort(); S.videos = S.videos.filter(x => x !== v); if (S.work?.id === v.id) stops.work?.abort(); if (S.gather?.id === v.id) stops.gather?.abort(); if (S.cut?.id === v.id) stops.cut?.abort(); if (S.check?.id === v.id) stops.check?.abort(); say('You', `Dropped “${v.title}”`); changed(); return [200]; }
    if (b?.action === 'note') { const t = clean(b.text, 240); if (t) { say('Manager', t); changed(); } return [200]; }
    if (b?.action === 'ai') { const next = tidy(b.list); if (!Array.isArray(b.list)) return [400, 'Not readable']; S.ai = next; changed(); return [200]; } // counts from the next run
    if (b?.action === 'limits') { // null switches a limit off
      if (!limitOk(b.video) || !limitOk(b.month)) return [400, 'Use an amount from 0.10 to 10000, or leave it empty for no limit.']; S.limits = { video: b.video, month: b.month }; say('You', `Set the spending limits: ${b.video === null ? 'none' : usd(b.video)} per video, ${b.month === null ? 'none' : usd(b.month)} per month`);
      const { list } = await choices(); for (const v of S.videos) if (/^cap/.test(v.code)) { const a = ['assets', 'edit', 'review', 'publish', 'analyse'].includes(v.who) ? v.who : 'research', team = teamFor(a, list); if (team.length && !over(a, team[0].model, { research: 'work', assets: 'gather', edit: 'cut', review: 'check', publish: 'words', analyse: 'tell' }[a], v)) Object.assign(v, { assets: { collect: true }, edit: { cut: 'plan' }, review: { inspect: true }, publish: { write: true }, analyse: { tell: true }, research: { stage: 'research', go: true } }[a], { error: '', code: '' }); } // you already asked for these, only the limit was in the way
      changed(); nextTopic(); nextAssets(); nextEdit(); nextReview(); nextPost(); nextReport(); return [200]; }
    if (b?.action === 'model') { if (!AGENTS.includes(b.agent) || b.model && !Object.hasOwn(MODELS, b.model)) return [400, 'Unknown agent or model']; const next = { ...S.models }; if (b.model) next[b.agent] = b.model; else delete next[b.agent]; S.models = next; changed(); return [200]; }
    return [400, 'Unknown action'];
  }
  return { act, edits, bus, state: async () => { const { list } = await choices(); return { ...S, costs: undefined, buffer: { saved: !!accounts.key || !!(await getKeys()).buffer?.key, on: accounts.on, list: accounts.list.map(({ org, ...c }) => c), error: accounts.error, code: accounts.code }, news: { on: news.on, error: news.error, code: news.code, at: news.at, after: AFTER }, style: await readStyle(), videos: S.videos.map(v => ({ ...v, plan: planned(v), shots: plotted(v) })), month: monthSpent(), rev, now: Date.now(), ai: list, catalog: Object.entries(MODELS).map(([id, m]) => ({ id, ai: m.ai, name: m.name, fit: m.fit, in: m.in, out: m.out, long: m.long || 0, std: !!m.std })), ready: list.some(a => a.state === 'ready') }; }, busy: () => !!(S.job || S.work || S.gather || S.cut || S.check || S.words || S.send || S.tell), refresh: () => { bus.emit('change'); findChannels(); if (news.error) count(true); }, close: async () => { closing = true; clearTimeout(clock); clearTimeout(ticker); peeking?.abort(); Object.values(stops).forEach(s => s.abort()); keepAwake(false); await queue; } };
}
