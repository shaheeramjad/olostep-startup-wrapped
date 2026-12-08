/**
 * Sound for the story on the result page: a quiet loop under the cards, plus cues that land on the
 * same moments as the reveals (a whoosh and the receipt printer on every card, a hit when the big
 * number lands, a drum roll into the roast's confetti). The same generated instruments as the reel
 * (components/reel/instruments.ts), played live.
 *
 * Off until the visitor turns it on: browsers only allow audio after a tap, most people browse
 * muted, and the story must read the same without it. Loaded on demand, so it costs nothing until
 * the button is pressed.
 */
import { CHORDS, ROOTS, type NoteEvent, type Sound } from '@/lib/reel/score';
import { BEAT } from '@/lib/reel/timeline';
import { instruments, type Instruments } from '../reel/instruments';

/** When a card's moments happen, in ms after it becomes the current card. */
export interface CardCue {
  /** The big number or word lands. */
  revealMs: number | null;
  /** The roast's confetti goes off. */
  confettiMs?: number;
}

const LOOKAHEAD_S = 0.4;
const TICK_MS = 100;

export class StorySound {
  private readonly ctx: AudioContext;
  private readonly bed: GainNode;
  private readonly fx: GainNode;
  private readonly play: Instruments;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeatAt = 0;
  private beat = 0;

  /** Call from a click or tap handler: browsers only start audio after a gesture. */
  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const out = this.ctx.createDynamicsCompressor();
    out.threshold.value = -16;
    out.ratio.value = 6;
    const volume = this.ctx.createGain();
    volume.gain.value = 0.55;
    out.connect(volume).connect(this.ctx.destination);
    this.bed = this.ctx.createGain();
    this.bed.gain.value = 0.45;
    this.fx = this.ctx.createGain();
    this.fx.gain.value = 0.9;
    this.bed.connect(out);
    this.fx.connect(out);
    // The cues and the loop share the instruments but not the level: the loop sits underneath.
    const bedPlay = instruments(this.ctx, this.bed);
    const fxPlay = instruments(this.ctx, this.fx);
    const bedSounds: Sound[] = ['pad', 'hat', 'bass', 'kick', 'arp'];
    this.play = Object.fromEntries(
      (Object.keys(fxPlay) as Sound[]).map((sound) => [
        sound,
        bedSounds.includes(sound) ? bedPlay[sound] : fxPlay[sound],
      ]),
    ) as Instruments;
  }

  async start() {
    await this.ctx.resume();
    if (this.timer) return;
    this.nextBeatAt = this.ctx.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.ctx.suspend();
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.ctx.close();
  }

  /** A new card is on screen. `first`: its reveal is playing now, so its moments get their cues. */
  card(cue: CardCue | undefined, first: boolean) {
    const now = this.ctx.currentTime;
    this.note('whoosh', now, 0.35, [], 0.55);
    this.note('print', now + 0.12, 0.35, [], 0.5);
    if (!first || !cue) return;
    if (cue.revealMs !== null) {
      const at = now + cue.revealMs / 1000;
      this.note('crash', at, 0.8, [], 0.25);
      this.note('sparkle', at, 0.6, [84, 88, 91], 0.45);
    }
    if (cue.confettiMs !== undefined) {
      const at = now + cue.confettiMs / 1000;
      this.note('roll', Math.max(now, at - 1), 1, [], 0.55);
      this.note('crash', at, 1.4, [], 0.6);
      this.note('sparkle', at, 1, [84, 88, 91, 96], 0.7);
    }
  }

  private note(sound: Sound, t: number, dur: number, notes: number[], vel: number) {
    const event: NoteEvent = { sound, t, dur, notes, vel };
    this.play[sound](event);
  }

  /** Schedules the loop a little ahead of time, beat by beat (the usual Web Audio pattern). */
  private schedule() {
    while (this.nextBeatAt < this.ctx.currentTime + LOOKAHEAD_S) {
      const t = this.nextBeatAt;
      const b = this.beat;
      const bar = Math.floor(b / 4) % CHORDS.length;
      const chord = CHORDS[bar] ?? [];
      const root = ROOTS[bar] ?? 45;
      if (b % 4 === 0) this.note('pad', t, 4 * BEAT, chord, 0.7);
      if (b % 2 === 0) this.note('kick', t, 0.3, [], 0.35);
      this.note('hat', t + BEAT / 2, 0.05, [], 0.35);
      this.note('bass', t, BEAT * 0.45, [root], 0.5);
      if (b % 2 === 1) {
        const note = (chord[(b >> 1) % chord.length] ?? 60) + 12;
        this.note('arp', t, BEAT / 2, [note], 0.35);
      }
      this.beat += 1;
      this.nextBeatAt += BEAT;
    }
  }
}
