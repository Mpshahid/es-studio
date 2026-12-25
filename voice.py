"""Records the narration for ES Studio on this PC. Nothing is sent anywhere and it costs nothing.
Kokoro speaks (am_michael), then Whisper listens back to time every word and to catch misread lines.
Reads one JSON job from stdin: {"out": folder, "models": folder, "scripts": [{"format": "reel", "scenes": ["...", ...]}]}
Writes <format>/voice.wav, <format>/scene-01.wav ... and <format>/words.json. Prints one JSON object per line as it goes."""
import difflib, json, os, re, sys
import numpy as np, soundfile as sf

VOICE, SPEED, LEAD, GAP, TAIL = "am_michael", 1.08, 0.25, 0.35, 0.8
NUMBERS = set("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion and first second third percent".split())
plain = lambda w: re.sub(r"[^a-z']", "", w.lower())


def say(**kw):
    print(json.dumps(kw), flush=True)


def words_in(text):  # numbers are written as digits or as words, so they are left out of the comparison
    return [w for w in (plain(x) for x in re.split(r"[\s\-\u2013\u2014]+", text)) if w and w not in NUMBERS]


def times(text, heard, start, end):  # the script's own words, each with the moment it is spoken
    own = text.split(); a = [plain(w) for w in own]; b = [plain(h["w"]) for h in heard]; at = [None] * len(own)
    for m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for i in range(m.size):
            if a[m.a + i]: at[m.a + i] = heard[m.b + i]["s"]
    at[0] = start
    for i in range(1, len(at)):  # words that were not matched are spread between their neighbours
        if at[i] is None:
            k = next((j for j in range(i, len(at)) if at[j] is not None), len(at)); stop = at[k] if k < len(at) else end
            at[i] = at[i - 1] + (stop - at[i - 1]) / (k - i + 1)
        at[i] = min(end, max(at[i], at[i - 1]))
    return [[w, round(t, 3)] for w, t in zip(own, at)]


def main():
    job = json.load(sys.stdin)
    from kokoro_onnx import Kokoro
    k = Kokoro(os.path.join(job["models"], "kokoro-v1.0.onnx"), os.path.join(job["models"], "voices-v1.0.bin"))
    total = sum(len(s["scenes"]) for s in job["scripts"]); n = 0; done = []
    for s in job["scripts"]:
        folder = os.path.join(job["out"], s["format"]); os.makedirs(folder, exist_ok=True)
        rate, parts, t, scenes = 24000, [], LEAD, []
        for i, text in enumerate(s["scenes"]):
            if not text.strip():  # a scene without words still gets its moment
                a = np.zeros(int(2.6 * rate), np.float32)
            else:
                a, rate = k.create(text, voice=VOICE, speed=SPEED, lang="en-us"); a = np.asarray(a, np.float32).reshape(-1)
                loud = np.abs(a) > 0.01
                if loud.any(): a = a[max(0, int(np.argmax(loud)) - 700): len(a) - int(np.argmax(loud[::-1])) + 2000]
            length = len(a) / rate; scenes.append({"s": round(t, 3), "e": round(t + length, 3)}); parts.append(a); t += length + GAP; n += 1
            say(type="voice", n=n, of=total)
        peak = max([float(np.abs(a).max()) for a in parts if len(a)] + [1e-6]); track = np.zeros(int((t - GAP + TAIL) * rate) + rate // 10, np.float32)
        for i, a in enumerate(parts):
            a = a / peak * 0.89; p = int(scenes[i]["s"] * rate); track[p:p + len(a)] = a; sf.write(os.path.join(folder, f"scene-{i + 1:02d}.wav"), a, rate)
        track = track[:int((t - GAP + TAIL) * rate)]; sf.write(os.path.join(folder, "voice.wav"), track, rate)
        done.append({"format": s["format"], "seconds": round(len(track) / rate, 2), "scenes": scenes, "text": s["scenes"], "track": track, "rate": rate, "folder": folder})
    say(type="listening")
    from faster_whisper import WhisperModel
    from scipy.signal import resample_poly
    from math import gcd
    ear = WhisperModel("small.en", device="cpu", compute_type="int8", local_files_only=True)
    out = []
    for s in done:
        g = gcd(16000, s["rate"]); segs, _ = ear.transcribe(resample_poly(s["track"], 16000 // g, s["rate"] // g).astype(np.float32), word_timestamps=True, condition_on_previous_text=False)
        heard = [{"w": w.word.strip(), "s": float(w.start), "e": float(w.end)} for seg in segs for w in (seg.words or [])]; words = []
        for sc, text in zip(s["scenes"], s["text"]):
            near = [h for h in heard if sc["s"] - 0.2 <= (h["s"] + h["e"]) / 2 <= sc["e"] + 0.2]; want, got = words_in(text), words_in(" ".join(h["w"] for h in near))
            sc["match"] = round(difflib.SequenceMatcher(None, want, got, autojunk=False).ratio(), 2) if want else 1
            words.append(times(text, near, sc["s"], sc["e"]) if text.strip() else [])
        with open(os.path.join(s["folder"], "words.json"), "w", encoding="utf-8") as f: json.dump(words, f)
        out.append({"format": s["format"], "seconds": s["seconds"], "scenes": s["scenes"]})
    say(type="done", voice=VOICE, scripts=out)


if __name__ == "__main__":
    main()
