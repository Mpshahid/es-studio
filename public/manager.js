// The manager you talk to. You say what you want, the manager asks what is missing, shows who will do what,
// and briefs the agents only after you agree. This stand-in works from rules on this PC.
// Keep send(), confirm(), cancel(), messages and plan when an AI model takes over.
import { published, viewsOf } from './details-analyse.js';
import { STAGES, GUIDE_IDEAS, stageIndex } from './data.js';
import { office } from './engine.js';

const AGENTS = STAGES.filter(s => !s.gate), nameOf = id => STAGES[stageIndex(id)].name.toLowerCase();
const cap = s => s.charAt(0).toUpperCase() + s.slice(1), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const NAMES = { scout: /\b(trend )?scout\b/i, research: /\bresearcher?\b/i, assets: /\b(asset )?collector\b/i, edit: /\beditor\b/i, review: /\breviewer\b/i, publish: /\bpublisher\b/i, analyse: /\b(analyst|analytics?)\b/i, tech: /\b(technician|technical( agent| person)?|tech)\b/i, manage: /\bmanager\b/i };
const TOPIC = {
  scout: /\b(topics?|trends?|trending|ideas?|subjects?|searches)\b/i,
  research: /\b(facts?|sources?|scripts?|jargon|explain\w*|explanations?|words?|wording|language|sentences?|story|hooks?|opening line|claims?|examples?|simpler|clearer)\b/i,
  assets: /\b(images?|photos?|pictures?|3d|models?|clips?|footage|stock|licen[cs]es?)\b/i,
  edit: /\b(edit\w*|cuts?|scenes?|pace|pacing|faster|slower|captions?|subtitles?|voice\w*|narrat\w*|music|sound|length|(?:shorter|longer)(?! (?:sentences?|words?))|seconds?|transitions?|intro|openings?|animations?|visuals?|effects?|zoom)\b/i,
  review: /\b(check\w*|mistakes?|errors?|wrong|quality|verify|proofread\w*|spelling)\b/i,
  publish: /\b(titles?|thumbnails?|hashtags?|tags|post(s|ing)?|upload\w*|publish\w*|descriptions?|schedule|youtube|instagram|reels?)\b/i,
  analyse: /\b(reports?|views|viewers|audience|comments?|likes|retention|results|statistics|stats)\b/i,
  tech: /\b(connections?|reconnect|internet|retry|buffer\w*|stuck|crash\w*|api)\b/i,
  manage: /\b(summary|summaries|remind|notify|updates?|team|everyone)\b/i,
};
const NUMBERS = { fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, 'forty-five': 45, forty: 40, sixty: 60, ninety: 90, 'one minute': 60, 'a minute': 60, 'two minutes': 120 };
const YES = /^(yes|yeah|yep|yup|ok|okay|sure|go ahead|send( it| them)?( to the team)?|do it|do that|confirm|perfect|great|correct|right|sounds good|that'?s (right|good|fine)|please|thanks|thank you|go|good|fine)\b[\s,.!]*/i;
const NO = /^(no|nope|cancel( it| that)?|forget (it|that)|never ?mind|don'?t send( it)?|scrap (it|that))[\s,.!]*$/i;
const gerund = v => ({ use: '', have: '', show: 'showing', be: 'being' })[v] ?? (/^(cut|put|get|run|begin|stop|drop|let)$/.test(v) ? v + v.at(-1) + 'ing' : /[^e]e$/.test(v) ? v.slice(0, -1) + 'ing' : v + 'ing');

function tidy(clause) { // spoken sentence to a short instruction
  let t = clause.trim().replace(/^(and|also|then|so|but|um+|uh+|please|well)\b[\s,]*/gi, '').trim(), kind = 'do';
  const once = /\b((for|on|in) )?(the |my |only the )?next (video|one)( only)?\b|\b(just )?this (time|once)\b/i.test(t);
  if (once) t = t.replace(/\b(only )?((for|on|in) )?(the |my |only the )?next (video|one)( only)?\b|\b(just )?this (time|once)\b/ig, '');
  t = t.replace(/^(hey |hi )?manager[\s,]*/i, '').replace(/^(can|could|would|will) you (please )?/i, '').replace(/^(tell|ask|get|have|instruct) (the |my )?(trend scout|scout|researcher|asset collector|collector|editor|reviewer|publisher|analyst|technician|manager|team)( to| that)?\s+/i, '')
    .replace(/^(the )?(trend scout|scout|researcher|asset collector|collector|editor|reviewer|publisher|analyst|technician)\s*(should|must|needs to|has to|:|,)\s*/i, '').replace(/^(i (want|need|would like|'?d like)|i'd like|we need|make sure|ensure)( you)?( to| that)?\s+/i, '').replace(/^(to|please)\s+/i, '').trim();
  let m;
  if ((m = t.match(/^(?:(?:the|my|our) )?(.+?) (is|are|was|were|feels?|sounds?|looks?) (?:way |just |a bit )*too (.+)$/i))) { kind = 'avoid'; t = `${m[1]} that ${/s$/i.test(m[1]) && !/ss$/i.test(m[1]) ? 'are' : 'is'} too ${m[3]}`; }
  else if ((m = t.match(/^(?:don'?t|do not|never|should ?n[o']t|must not|stop|avoid|no more|no)\s+(.+)$/i))) { kind = 'avoid'; const [v, ...rest] = m[1].split(' '), verb = v.toLowerCase(); t = /^(don'?t|do not|never|should ?n|must)/i.test(t) && rest.length ? `${gerund(verb)} ${rest.join(' ')}` : m[1]; }
  return { kind, once, text: cap(t.replace(/[\s,.!?]+$/, '').replace(/\s+/g, ' ').trim()) };
}
const split = t => t.split(/[.;!?\n]+|,?\s+(?:and|then|also|but)\s+(?=(?:also |then )?(?:don'?t|do not|never|avoid|stop|no |make|use|keep|add|show|tell|ask|put|write|find|check|start|have|the |post|give|remove|i want|i need))/i).map(x => x?.trim()).filter(x => x && x.replace(/\W/g, '').length > 2);
function route(clause, text) {
  const named = Object.keys(NAMES).find(id => id !== 'manage' && NAMES[id].test(clause)); if (named) return named;
  let best = null, top = 0; for (const id of Object.keys(TOPIC)) { const n = (text.match(new RegExp(TOPIC[id].source, 'gi')) || []).length; if (n > top) { top = n; best = id; } } return best;
}
const secondsIn = t => { const m = t.match(/(\d+)\s*(minutes?|mins?|m\b)?/i); if (m) return Number(m[1]) * (m[2] ? 60 : 1); const w = Object.keys(NUMBERS).find(k => t.toLowerCase().includes(k)); return w ? NUMBERS[w] : 0; };

let changed = () => {}, ask = null; // ask: a question the manager is waiting on
export const manager = {
  messages: [{ from: 'manager', text: 'Hi, I run the team. Tell me what you want in the videos, and I will work out who does what. I always check with you before I brief anyone.', chips: ['What is everyone doing?', 'The videos start too slowly', 'Make the videos shorter', 'Focus on history'] }],
  plan: null, typing: false, onReply: null,
  on(f) { changed = f; },
  say(text, more = {}) { this.messages.push({ from: 'manager', text, ...more }); if (this.messages.length > 60) this.messages.shift(); },
  send(text) {
    text = text.trim().slice(0, 500); if (!text || this.typing) return false;
    this.messages.push({ from: 'you', text }); this.typing = true; changed();
    setTimeout(() => { this.typing = false; const n = this.messages.length; this.think(text); changed(); this.onReply?.(this.messages.slice(n).map(m => m.text).join(' ')); }, 550);
    return true;
  },
  add(o) { this.plan ??= { orders: [], cats: [], once: false }; const l = this.plan.orders; if (!l.some(x => x.agent === o.agent && x.text.toLowerCase() === o.text.toLowerCase())) l.push(o); },
  propose(lead) {
    const p = this.plan, who = [...new Set(p.orders.map(o => nameOf(o.agent)))], list = who.length > 1 ? `${who.slice(0, -1).join(', the ')} and the ${who.at(-1)}` : who[0];
    const cats = p.cats.map(c => `${c.name} ${c.level ? `on ${c.level === 4 ? 'high' : c.level === 2 ? 'medium' : 'low'} priority` : 'off'}`).join(' and ');
    this.say(`${lead || 'Here is how I would handle it.'} ${who.length ? `I will brief the ${list}${cats ? `, and set ${cats}` : ''}.` : `I will set ${cats}.`}${p.orders.length ? (p.once ? ' It applies to the next video only.' : ' It applies to every new video.') : ''} Shall I send it?`);
  },
  confirm() {
    const p = this.plan; if (!p) return; let n = 0; this.plan = null; ask = null;
    for (const c of p.cats) { if (!office.categories.some(x => x.name.toLowerCase() === c.name.toLowerCase())) office.addCategory(c.name); office.setLevel(office.categories.find(x => x.name.toLowerCase() === c.name.toLowerCase())?.name, c.level); n++; }
    for (const o of [...p.orders].reverse()) if (office.addGuide(o.agent, o.kind, o.text, p.once)) n++;
    this.say(!n ? 'The team already follows that, so there was nothing new to send.' : p.orders.length ? `Done. ${plural(new Set(p.orders.map(o => o.agent)).size, 'agent')} briefed. They start with the next video they pick up, and work already on a desk stays as it is.` : 'Done. The trend scout uses that for the next topic.'); changed();
  },
  cancel() { this.plan = null; ask = null; this.say('Nothing was sent. What would you like instead?'); changed(); },
  setOnce(v) { if (this.plan) { this.plan.once = v; changed(); } },
  removeOrder(kind, i) { const p = this.plan; if (!p) return; p[kind].splice(i, 1); if (!p.orders.length && !p.cats.length) this.cancel(); else changed(); },

  think(raw) {
    const text = raw.replace(/[’‘]/g, "'"), low = text.toLowerCase();
    if (NO.test(text)) { if (this.plan || ask) { this.plan = null; ask = null; this.say('Nothing was sent. What would you like instead?'); } else this.say('Fine. Tell me when you need something.'); return; }
    let rest = text; while (YES.test(rest) && rest) rest = rest.replace(YES, '').trim();
    if (!rest) { if (this.plan) return this.confirm(); if (!ask) return this.say('Good. Is there anything you want the team to do differently?'); }
    if (ask) { const q = ask; ask = null; if (q(rest || text)) return; }
    if (this.plan && /^(only|just|for)?\s*(the |my )?next (video|one)( only)?[.!]?$/i.test(rest)) { this.plan.once = true; return this.propose('Understood.'); }
    if (this.plan && /^(for )?(every|all)( the)?( new)? videos?[.!]?$|^always[.!]?$/i.test(rest)) { this.plan.once = false; return this.propose('Understood.'); }
    if (this.plan) { const m = /^(not|remove|skip|without|leave out|drop)\b/i.test(rest) && Object.keys(NAMES).find(id => NAMES[id].test(rest)); if (m && this.plan.orders.some(o => o.agent === m)) { this.plan.orders = this.plan.orders.filter(o => o.agent !== m); if (!this.plan.orders.length && !this.plan.cats.length) { this.plan = null; return this.say(`I left the ${nameOf(m)} out, so nothing is left to send. What would you like instead?`); } return this.propose(`I left the ${nameOf(m)} out.`); } }
    if (this.answer(rest || text, low)) return;
    this.instruct(rest || text);
  },
  live(low) { // answers for Live, where nothing may be made up
    if (/\b(find|look for|search( for)?|get|pitch)\b.*\b(topics?|ideas?|trends?)\b/i.test(low)) { this.say(office.scout.on ? 'The trend scout is searching right now.' : `The trend scout can do that for real. It costs a little on your ${office.mainAI()?.name || 'AI'} account, so you start it with the button in its room.`, { go: 'scout:live', goLabel: 'Open the trend scout' }); return true; }
    if (!/^(what|what's|whats|how|who|which|when|is|are|did|does|do we|where|why|show me|give me|any|status)\b/i.test(low) || /instruct|follow|told|rules?|guid/i.test(low)) return false;
    if (/token|cost|spend/i.test(low)) { const T = office.tokens, u = ['scout', 'research', 'assets', 'edit', 'review', 'publish', 'analyse'].reduce((n, a) => ({ in: n.in + T[a].in, out: n.out + T[a].out }), { in: 0, out: 0 }); this.say(u.in + u.out ? `The real agents have read ${u.in.toLocaleString('en')} tokens and written ${u.out.toLocaleString('en')}. That is about $${office.spent.toFixed(2)} so far.` : 'Nothing has been spent in Live yet.'); return true; }
    if (/perform|result|views|react|best|worst/i.test(low)) { const V = published(), last = office.lastDone.analyse, N = V.filter(v => viewsOf(v)).sort((a, b) => viewsOf(b) - viewsOf(a)); this.say(!V.length ? 'No real video has been published yet, so there are no results.' : !N.length ? `${plural(V.length, 'real video')} published. The sites have not reported any views yet.` : `“${N[0].title}” has ${viewsOf(N[0]).toLocaleString('en')} views so far${N.length > 1 ? ', the most of all' : ''}.${last ? ` The latest report, on “${last.title}”: ${last.report.finding}` : ' The first report comes two days after a video is out.'}`, { go: 'analyse:results', goLabel: 'Open results' }); return true; }
    if (/connect|problem|broken|doing|going on|happening|working|status|progress|update|busy/i.test(low)) { const n = office.waiting().length; this.say(`${office.realText} ${office.scout.on ? 'The trend scout is searching now. ' : ''}${office.desk.on ? 'The researcher is working on a script now. ' : ''}${office.box.on ? 'The asset collector is preparing a video now. ' : ''}${office.film.on ? 'The editor is working on a video now. ' : ''}${office.check.on ? 'The reviewer is checking a video now. ' : ''}${office.pub.write ? 'The publisher is writing the posts now. ' : office.pub.send ? 'The publisher is sending a video now. ' : ''}${office.tale.on ? 'The analyst is writing a report now. ' : ''}${office.capped().length ? `${plural(office.capped().length, 'video')} paused at your spending limit. ` : ''}${n ? `${plural(n, 'decision')} waiting for you.` : office.capped().length ? '' : 'Nothing is waiting for you.'}`, { go: n || office.capped().length ? 'needs' : 'scout:live', goLabel: n || office.capped().length ? 'Show me' : 'Open the trend scout' }); return true; }
    return false;
  },
  answer(t, low) { // questions and office controls
    if (office.live && this.live(low)) return true;
    const question = /^(what|what's|whats|how|who|which|when|is|are|did|does|do we|where|why|show me|give me|any|status)\b/i.test(t), agent = Object.keys(NAMES).find(id => NAMES[id].test(t));
    if (/^(pause|stop) (the |my )?(office|everything|everyone|team|work|all)\b/i.test(t)) { if (office.running) office.toggle(); this.say('The office is paused. Say “resume” when you want everyone back at work.'); return true; }
    if (/^(resume|continue|start|restart)( (the |my )?(office|everything|everyone|team|work))?[.!]?$/i.test(t)) { if (!office.running) office.toggle(); this.say('Everyone is working again.'); return true; }
    if (/\bapprove\b/i.test(t) || (question && /waiting|need(s)? (from )?(me|you)|decide|decision/i.test(low))) { const w = [...office.asks(), ...office.waiting()]; this.say(w.length ? `${plural(w.length, 'decision')} for you: ${w.map(v => `${v.ask ? v.stage === 'edit' ? 'the pictures of' : 'the OK to publish' : v.stage === 'topicGate' ? 'the topic' : 'the finished video'} “${v.title}”`).join(', and ')}. These decisions stay with you, so I can take you there but not approve for you.` : 'Nothing is waiting for you right now.', w.length ? { go: 'needs', goLabel: 'Take me there' } : {}); return true; }
    if (!question) return false;
    if (/instruct|follow|told|rules?|guid/i.test(low)) { const l = office.guides.filter(g => g.on && (!agent || g.agent === agent)); this.say(l.length ? `${agent ? `The ${nameOf(agent)} follows` : 'The team follows'} ${plural(l.length, 'instruction')}: ${l.slice(0, 5).map(g => `${agent ? '' : nameOf(g.agent) + ', '}${g.kind === 'avoid' ? 'avoid ' : ''}${g.text.charAt(0).toLowerCase() + g.text.slice(1)}`).join('. ')}.` : 'No instructions from you yet. The team works from its standard steps.'); return true; }
    if (/connect|problem|broken|broke|fail|offline|sign.?in|stuck|(youtube|instagram|upload\w*).*(ok|fine|work|down|run)/i.test(low) || agent === 'tech') { const p = office.problems; this.say(p.length ? p.map(x => x.need ? `${x.title}. Only you can sign in, the technician does the rest` : `${x.title}. The technician is on it: ${office.status(x).toLowerCase()}`).join('. ') + '.' : `All connections work, including YouTube and Instagram. The technician's last repair: ${office.fixes[0].title.toLowerCase()}.`, { go: 'tech', goLabel: 'Open connections' }); return true; }
    if (agent && /doing|working|status|busy|up to/i.test(low)) { const v = office.current(agent), s = STAGES[stageIndex(agent)]; this.say(v ? `The ${nameOf(agent)} is on “${v.title}”. ${v.travel > 0 ? 'It is being carried over now.' : `Current step: ${office.status(v).toLowerCase()}.`}` : `The ${nameOf(agent)} is waiting for work.`, { go: agent, goLabel: 'Show me' }); return true; }
    if (/token|cost|spend/i.test(low)) { const l = Object.entries(office.tokens).map(([id, x]) => [id, x.in + x.out]).sort((a, b) => b[1] - a[1]), all = l.reduce((n, x) => n + x[1], 0); this.say(`About ${(all / 1e6).toFixed(2)} million tokens today in the sample data. The ${nameOf(l[0][0])} uses the most, ${Math.round(l[0][1] / all * 100)}%.`, { go: 'manage:tokens', goLabel: 'Open tokens' }); return true; }
    if (/perform|result|views|react|best|worst|did (the|our|my)/i.test(low)) { const r = [...office.results].sort((a, b) => b.yt + b.ig - a.yt - a.ig), b = r[0], w = r.at(-1); this.say(`“${b.title}” did best, with ${(b.yt + b.ig).toLocaleString('en')} views and ${b.watched}% watched. “${w.title}” did worst. ${w.finding}`, { go: 'analyse:results', goLabel: 'Open results' }); return true; }
    if (/doing|going on|status|progress|happening|working|update/i.test(low)) { const b = AGENTS.map(s => [s, office.current(s.id)]).filter(x => x[1]), w = office.waiting().length + office.asks().length; this.say(`${office.running ? '' : 'The office is paused. '}${b.length ? b.map(([s, v]) => `The ${s.name.toLowerCase()} is on “${v.title}”`).join('. ') + '.' : 'Nobody has a video on the desk.'} ${w ? `${plural(w, 'decision')} for you.` : 'Nothing needs you.'}`, { go: 'manage:videos', goLabel: 'Open all videos' }); return true; }
    this.say('I cannot answer that one yet. You can ask me what everyone is doing, what is waiting for you, how videos performed or how many tokens we use. Or tell me what to change.', { chips: ['What is everyone doing?', 'What is waiting for me?', 'How did the videos perform?'] }); return true;
  },
  category(c) { // "focus on history", "add a category called space", "no more science"
    const make = c.match(/\badd (?:a |the )?(?:new )?category (?:called |named |for |about )?(.+)$/i) || c.match(/\badd (.+?) (?:as a|to (?:the|my|our)) categor(?:y|ies)\b/i); if (make) return { name: cap(make[1].replace(/[.!"“”]/g, '').trim()).slice(0, 40), level: 2 };
    const cat = office.categories.find(x => new RegExp(`\\b${x.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(c)); if (!cat) return null;
    if (/\b(stop|no more|turn off|switch off|without|remove|don'?t (do|make|want))\b/i.test(c)) return { name: cat.name, level: 0 };
    if (/\b(less|fewer|a few|low|sometimes|a little)\b/i.test(c)) return { name: cat.name, level: 1 };
    if (/\b(focus|more|mostly|high|prioriti[sz]e|only)\b/i.test(c)) return { name: cat.name, level: 4 };
    if (/\b(start|turn on|switch on|try|cover|add|include|do|make|medium)\b/i.test(c) && /\b(videos?|topics?|category|priority|on|cover|include|try|start|add)\b/i.test(c)) return { name: cat.name, level: 2 }; return null;
  },
  instruct(t) {
    let added = 0, extra = '', unknown = null, vague = false;
    for (const clause of split(t)) {
      const cat = this.category(clause); if (cat) { this.plan ??= { orders: [], cats: [], once: false }; this.plan.cats = [...this.plan.cats.filter(c => c.name !== cat.name), cat]; added++; continue; }
      const o = tidy(clause); if (!o.text) continue; if (o.once) { (this.plan ??= { orders: [], cats: [], once: true }).once = true; }
      if (/\b(videos?|reels?|they|it)\b.*\b(short|shorter|long|longer)\b|\b(short|shorter|longer) videos?\b/i.test(clause)) { const n = /\d/.test(clause) && secondsIn(clause); if (n) { this.add({ agent: 'edit', kind: 'do', text: `Keep videos about ${n} seconds long` }); this.add({ agent: 'research', kind: 'do', text: `Write scripts that fit ${n} seconds` }); added += 2; continue; }
        ask = a => { const s = secondsIn(a); if (!s) return false; this.add({ agent: 'edit', kind: 'do', text: `Keep videos about ${s} seconds long` }); this.add({ agent: 'research', kind: 'do', text: `Write scripts that fit ${s} seconds` }); this.propose(`${s} seconds, understood. The script has to fit too, so this goes to two people.`); return true; }; continue; }
      if (/\b(start|starts|begin|begins|opening|intro)\b.*\b(slow|slowly|boring|long)\b/i.test(clause)) { this.add({ agent: 'edit', kind: 'do', text: 'Show a moving visual in the first 3 seconds' }); this.add({ agent: 'research', kind: 'do', text: 'Open with the surprise, not the background' }); added += 2; extra = 'A slow start is partly the script and partly the picture, so I would fix both.'; continue; }
      const agent = route(clause, o.text);
      if (!agent) { if (/\b(better|improve\w*|nicer|good|interesting|engaging|professional|viral|boring|quality)\b/i.test(clause)) vague = true; else unknown = o; continue; }
      this.add({ agent, kind: o.kind, text: o.text }); added++;
      if (o.kind === 'avoid' && (agent === 'edit' || agent === 'research')) { this.add({ agent: 'review', kind: 'do', text: `Send back videos with ${o.text.charAt(0).toLowerCase() + o.text.slice(1)}` }); extra ||= 'I would also have the reviewer catch it before it reaches you.'; }
    }
    if (this.plan && !this.plan.orders.length && !this.plan.cats.length && !ask) this.plan = null;
    if (ask) return this.say(`How long should a video be?${added ? ' I have noted the rest.' : ''}`, { chips: ['1 minute', '2 minutes', '3 minutes'] });
    if (unknown) { ask = a => { const id = Object.keys(NAMES).find(k => NAMES[k].test(a)); if (!id) return false; this.add({ agent: id, kind: unknown.kind, text: unknown.text }); this.propose(); return true; }; return this.say(`I noted “${unknown.text}”. Who should do that?`, { chips: AGENTS.map(s => s.name) }); }
    if (added) return this.propose(extra);
    if (vague) return this.say('I want to get that right. What bothers you most in the videos so far?', { chips: ['The videos start too slowly', 'Explain things with simpler words', 'Use more 3D visuals', 'Write titles as a question'] });
    this.say('I did not catch an instruction in that. Tell me what should change in the videos, in your own words.', { chips: GUIDE_IDEAS.edit.slice(0, 2).map(x => x[1]) });
  },
};
