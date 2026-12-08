/**
 * Plays the reel's score (lib/reel/score.ts) into an AudioBuffer with the Web Audio API, offline
 * and faster than real time, on the shared instruments (instruments.ts). Browser only.
 */
import { score } from '@/lib/reel/score';
import type { Reel } from '@/lib/reel/timeline';
import { instruments } from './instruments';

const SAMPLE_RATE = 48_000;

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

  const play = instruments(ctx, master);

  for (const event of score(reel)) play[event.sound](event);
  return ctx.startRendering();
}
