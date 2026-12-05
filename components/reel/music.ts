/**
 * Plays the reel's score (lib/reel/score.ts) into an AudioBuffer with the Web Audio API, offline
 * and faster than real time. Every sound is an oscillator or filtered noise: no samples, nothing
 * to license. Browser only.
 */
import { score, type NoteEvent } from '@/lib/reel/score';
import type { Reel } from '@/lib/reel/timeline';

const SAMPLE_RATE = 48_000;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export async function renderMusic(reel: Reel): Promise<AudioBuffer> {
  const length = Math.ceil(reel.duration * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);

  const master = ctx.createGain();
  master.gain.setValueAtTime(1.1, 0);
  master.gain.setValueAtTime(1.1, Math.max(0, reel.duration - 1.2));
  master.gain.linearRampToValueAtTime(0, reel.duration);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.ratio.value = 4;
  glue.attack.value = 0.005;
  glue.release.value = 0.15;
  // A limiter last: about -16 LUFS with peaks around -1.5 dB, a normal level for social feeds.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.05;
  const ceiling = ctx.createGain();
  ceiling.gain.value = 0.89;
  master.connect(glue).connect(limiter).connect(ceiling).connect(ctx.destination);

  // A short room reverb for the pads, stabs and sparkles, made from decaying noise.
  const reverb = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, SAMPLE_RATE * 1.6, SAMPLE_RATE);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  reverb.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.25;
  reverb.connect(wet).connect(master);

  const noise = ctx.createBuffer(1, SAMPLE_RATE * 2, SAMPLE_RATE);
  const noiseData = noise.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;

  const envelope = (t: number, peak: number, attack: number, decay: number, out: AudioNode) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  };
  const noiseSource = (t: number, dur: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
    return src;
  };
  const osc = (type: OscillatorType, freq: number, t: number, dur: number, detune = 0) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  };
  const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  };

  const play: Record<NoteEvent['sound'], (e: NoteEvent) => void> = {
    kick: ({ t, vel }) => {
      const o = osc('sine', 160, t, 0.35);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      o.connect(envelope(t, 1.1 * vel, 0.002, 0.33, master));
    },
    clap: ({ t, vel }) => {
      noiseSource(t, 0.2)
        .connect(filter('bandpass', 1500, 1.2))
        .connect(envelope(t, 0.55 * vel, 0.002, 0.16, master));
    },
    hat: ({ t, vel }) => {
      noiseSource(t, 0.06)
        .connect(filter('highpass', 8000))
        .connect(envelope(t, 0.22 * vel, 0.001, 0.045, master));
    },
    bass: ({ t, dur, notes, vel }) => {
      const lp = filter('lowpass', 700, 4);
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(300, t + dur);
      const out = envelope(t, 0.42 * vel, 0.005, dur, master);
      for (const n of notes) osc('sawtooth', hz(n), t, dur).connect(lp);
      lp.connect(out);
    },
    stab: ({ t, dur, notes, vel }) => {
      const lp = filter('lowpass', 2600);
      const out = envelope(t, 0.09 * vel, 0.005, dur, master);
      out.connect(reverb);
      for (const n of notes) for (const d of [-7, 7]) osc('sawtooth', hz(n), t, dur, d).connect(lp);
      lp.connect(out);
    },
    pad: ({ t, dur, notes, vel }) => {
      const lp = filter('lowpass', 1200);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 * vel, t + Math.min(0.8, dur / 3));
      g.gain.setValueAtTime(0.05 * vel, t + Math.max(0.1, dur - 0.4));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      g.connect(master);
      g.connect(reverb);
      for (const n of notes) for (const d of [-9, 9]) osc('triangle', hz(n), t, dur, d).connect(lp);
      lp.connect(g);
    },
    arp: ({ t, dur, notes, vel }) => {
      const out = envelope(t, 0.06 * vel, 0.003, dur * 0.9, master);
      out.connect(reverb);
      for (const n of notes) osc('square', hz(n), t, dur).connect(filter('lowpass', 3000)).connect(out);
    },
    riser: ({ t, dur, vel }) => {
      const bp = filter('bandpass', 300, 2);
      bp.frequency.setValueAtTime(300, t);
      bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35 * vel, t + dur);
      g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
      noiseSource(t, dur).connect(bp).connect(g).connect(master);
    },
    crash: ({ t, dur, vel }) => {
      noiseSource(t, dur)
        .connect(filter('highpass', 5000))
        .connect(envelope(t, 0.32 * vel, 0.002, dur, master));
    },
    whoosh: ({ t, dur, vel }) => {
      const bp = filter('bandpass', 500, 1.5);
      bp.frequency.setValueAtTime(400, t);
      bp.frequency.exponentialRampToValueAtTime(3500, t + dur * 0.7);
      noiseSource(t, dur)
        .connect(bp)
        .connect(envelope(t, 0.3 * vel, dur * 0.6, dur * 0.4, master));
    },
    sparkle: ({ t, dur, notes, vel }) => {
      notes.forEach((n, i) => {
        const at = t + i * 0.06;
        const out = envelope(at, 0.08 * vel, 0.003, dur, master);
        out.connect(reverb);
        osc('sine', hz(n), at, dur).connect(out);
      });
    },
    roll: ({ t, dur, vel }) => {
      // Snare hits getting faster and louder: 8ths, then 16ths, then 32nds.
      const hits: number[] = [];
      for (let x = 0; x < dur;) {
        hits.push(x);
        x += x < dur / 2 ? dur / 8 : x < (dur * 3) / 4 ? dur / 16 : dur / 32;
      }
      for (const x of hits) {
        const at = t + x;
        noiseSource(at, 0.1)
          .connect(filter('bandpass', 2200, 0.9))
          .connect(envelope(at, (0.15 + (0.35 * x) / dur) * vel, 0.001, 0.08, master));
      }
    },
  };

  for (const event of score(reel)) play[event.sound](event);
  return ctx.startRendering();
}
