// Talking with the manager. Listening uses the browser's own speech recognition, replies use the voices installed on this PC.
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const PROBLEM = { 'not-allowed': 'The microphone is blocked. Allow it for this page in your browser, then try again.', 'service-not-allowed': 'Voice does not work in this window. Open ES Studio in Chrome or Edge, or type instead.', network: 'Voice does not work in this window. Open ES Studio in Chrome or Edge, or type instead.', 'audio-capture': 'No microphone was found. Plug one in, or type instead.' };
let rec = null, on = false, guard = 0;
const saved = k => { try { return localStorage.getItem(k) === '1'; } catch { return false; } }, keep = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };
export const voice = {
  micMuted: saved('es-studio-mic-muted'), speakerMuted: saved('es-studio-speaker-muted'),
  muteMic(v) { this.micMuted = v; keep('es-studio-mic-muted', v); if (v && on) this.stop(); else this.set(this.state); },
  muteSpeaker(v) { this.speakerMuted = v; keep('es-studio-speaker-muted', v); if (v && this.state === 'speaking') { speechSynthesis.cancel(); clearTimeout(guard); this.listen(); } else this.changed(); },
  state: 'off', // off, listening, thinking, speaking
  note: '', heard: () => {}, partial: () => {}, changed: () => {},
  set(state, note = '') { this.state = state; this.note = note; this.changed(); },
  toggle() { if (this.state === 'speaking') { speechSynthesis.cancel(); clearTimeout(guard); this.listen(); } else on ? this.stop() : this.start(); },
  start() { if (this.micMuted) return this.set('off', 'The microphone is muted. Turn it on at the top of the screen, or type.'); if (!Rec) return this.set('off', PROBLEM.network); on = true; this.listen(); },
  stop(note = '') { on = false; clearTimeout(guard); rec?.abort(); rec = null; window.speechSynthesis?.cancel(); this.set('off', note); },
  listen() {
    if (!on) return; rec?.abort(); const r = rec = new Rec(); let text = '', failed = '';
    r.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-US'; r.interimResults = true;
    r.onresult = e => { if (r !== rec) return; const all = [...e.results]; text = all.filter(x => x.isFinal).map(x => x[0].transcript).join(' ').trim(); this.partial(all.map(x => x[0].transcript).join(' ').trim()); };
    r.onerror = e => { failed = e.error; };
    r.onend = () => { if (r !== rec || !on) return; rec = null; if (text) { this.set('thinking'); this.heard(text); } else this.stop(PROBLEM[failed] || 'I did not hear anything. Press the microphone to talk again.'); };
    try { r.start(); this.set('listening'); } catch { this.stop(PROBLEM.network); }
  },
  reply(text) { // read the answer aloud, then listen again so it feels like a conversation
    if (!on) return; if (this.speakerMuted) { this.set('thinking'); guard = setTimeout(() => this.listen(), 1500); return; } const v = speechSynthesis.getVoices().filter(x => x.localService && x.lang.startsWith('en')); if (!v.length) return this.listen();
    const u = new SpeechSynthesisUtterance(text.replace(/[“”]/g, '')); u.voice = v.find(x => /natural|aria|jenny|zira/i.test(x.name)) || v[0]; u.rate = 1.050;
    let over = false; const next = () => { if (over) return; over = true; clearTimeout(guard); if (on && this.state === 'speaking') this.listen(); }; u.onend = u.onerror = next; guard = setTimeout(() => { speechSynthesis.cancel(); next(); }, text.length * 110 + 3000);
    this.set('speaking'); speechSynthesis.speak(u);
  },
};
window.speechSynthesis?.getVoices();
