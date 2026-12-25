"""The sound of a finished video, made in code on this PC: the narration, a calm music bed about 14 dB under it, and a soft bell when a big word appears.
No whooshes and no samples, so nothing needs a licence.
Reads one JSON job from stdin: {"voice": wav, "out": wav, "seconds": n, "bells": [times]}. Prints {"type": "done", ...}."""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

SR, UNDER = 48000, 14.0
job = json.load(sys.stdin); N = int(SR * job["seconds"]); t = np.arange(N) / SR; end = N / SR
vo, rate = sf.read(job["voice"], dtype="float64"); vo = vo if vo.ndim == 1 else vo.mean(axis=1)
vo = resample_poly(vo, SR, rate); voice = np.zeros(N); voice[: min(N, len(vo))] = vo[:N]
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def tone(at, f, dur, gain, decay, harm=((1, 1.0),), atk=0.004):  # adds one plucked note
    i = int(at * SR); n = max(0, min(N - i, int(dur * SR))); x = np.arange(n) / SR
    return i, n, gain * np.exp(-x * decay) * np.minimum(1, x / atk) * np.minimum(1, (dur - x) / 0.02) * sum(g * np.sin(2 * np.pi * f * k * x) for k, g in harm)


music, bells = np.zeros(N), np.zeros(N); chords = [[45, 52, 59, 64], [41, 52, 57, 60], [48, 55, 59, 64], [43, 50, 57, 62]]; bar = 8.0
for i in range(int(end / bar) + 1):  # slow chords
    a, b = i * bar, min(end, (i + 1) * bar + 1.5); i0, i1 = int(a * SR), int(b * SR); x = np.arange(i1 - i0) / SR
    if i1 <= i0: continue
    env = np.clip(x / 1.5, 0, 1) * np.clip((b - a - x) / 1.5, 0, 1)
    for m in chords[i % 4] + [chords[i % 4][0] - 12]:
        f = hz(m); music[i0:i1] += env * (0.2 * np.sin(2 * np.pi * f * x) + 0.1 * np.sin(2 * np.pi * f * 1.003 * x) + 0.024 * np.sin(4 * np.pi * f * x))
music = sosfilt(butter(2, 1400, "low", fs=SR, output="sos"), music)
for j, x in enumerate(np.arange(1.0, end - 3, 0.5)):  # a soft pluck on top
    i, n, w = tone(x, hz(chords[int(x / bar) % 4][j % 4] + 12), 1.2, 0.3, 4.5, ((1, 1.0), (2, 0.25))); music[i : i + n] += w
music *= np.minimum(1, t / 2) * np.clip((end - t) / 2.5, 0, 1)
for k, x in enumerate(job.get("bells", [])):
    i, n, w = tone(float(x), hz([76, 79, 72, 81][k % 4]), 3.0, 0.5, 2.2, ((1, 1.0), (2.76, 0.3), (5.4, 0.12))); bells[i : i + n] += w

rms = lambda x, on: float(np.sqrt(np.mean(x[on] ** 2)) + 1e-9)
level = np.sqrt(np.maximum(0, sosfiltfilt(butter(1, 3, "low", fs=SR, output="sos"), voice**2))); on = level > 0.02 if (level > 0.02).any() else np.ones(N, bool); every = np.ones(N, bool)
v = rms(voice, on); music *= v * 10 ** (-UNDER / 20) / rms(music, every); bells *= v * 10 ** (-13 / 20) / max(0.05, float(np.abs(bells).max()) if len(job.get("bells", [])) else 1)
music *= 1.35 - 0.35 * np.clip(level / max(1e-6, v), 0, 1)  # a little louder where nobody speaks
mix = voice + music + bells; mix *= 0.9 / max(1e-6, float(np.abs(mix).max())); raw = job["out"] + ".raw.wav"; sf.write(raw, mix, SR, subtype="PCM_24")
r = subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", raw, "-af", "acompressor=threshold=-20dB:ratio=3:attack=5:release=120:makeup=4dB,alimiter=limit=0.7:level=false,loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", str(SR), "-c:a", "pcm_s16le", job["out"]], capture_output=True, text=True)
os.remove(raw)
if r.returncode: print(r.stderr, file=sys.stderr); sys.exit(1)
print(json.dumps({"type": "done", "under": round(20 * np.log10(v / rms(music, on)), 1), "seconds": round(end, 2)}), flush=True)
