/**
 * The reel's soundtrack as a list of notes and hits, written for each reel so the music follows
 * its cuts: a riser into the first drop, a whoosh on every cut, a hit on every big reveal, a
 * drum roll into the roast's confetti, and a final chord. Original and generated from code
 * (components/reel/music.ts plays it), so there is nothing to license.
 */
import { BEAT, type Reel } from './timeline';

export type Sound =
  | 'kick'
  | 'clap'
  | 'hat'
  | 'bass'
  | 'stab'
  | 'pad'
  | 'arp'
  | 'riser'
  | 'crash'
  | 'whoosh'
  | 'sparkle'
  | 'roll'
  | 'print';

export interface NoteEvent {
  sound: Sound;
  /** Start, in seconds. */
  t: number;
  /** Length in seconds (for pads, risers and bass). */
  dur: number;
  /** MIDI notes, for pitched sounds. */
  notes: number[];
  /** 0–1. */
  vel: number;
}

/** A–F–C–G, one bar (4 beats) each, voiced around middle C. Bass roots an octave and a half down. */
export const CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [55, 60, 64],
  [55, 59, 62],
];
export const ROOTS = [45, 41, 48, 43];
const ARP_ORDER = [0, 1, 2, 1, 2, 1, 0, 2];

export function score(reel: Reel): NoteEvent[] {
  const events: NoteEvent[] = [];
  const add = (sound: Sound, t: number, dur = 0.2, notes: number[] = [], vel = 1) =>
    events.push({ sound, t: Math.max(0, t), dur, notes, vel });

  const intro = reel.scenes[0];
  const outro = reel.scenes.at(-1);
  const roast = reel.scenes.find((s) => s.kind === 'roast');
  const dropAt = intro ? intro.duration : 0;
  const endAt = outro ? outro.start : reel.duration;

  // Intro: a soft pad and a rising sweep into the drop.
  add('pad', 0, dropAt, CHORDS[0] ?? [], 0.5);
  add('riser', 0, dropAt, [], 0.8);
  for (let b = 0; b * BEAT < dropAt; b += 2) add('hat', b * BEAT, 0.05, [], 0.35);

  // The groove, from the drop to the outro.
  const beats = Math.round((endAt - dropAt) / BEAT);
  const rollStart = reel.confettiAt === null ? Infinity : reel.confettiAt - 2 * BEAT;
  for (let b = 0; b < beats; b++) {
    const t = dropAt + b * BEAT;
    const bar = Math.floor(b / 4) % CHORDS.length;
    const chord = CHORDS[bar] ?? [];
    const root = ROOTS[bar] ?? 45;
    // A breakdown under the roast: no kick until the confetti, so the words have room.
    const breakdown = roast !== undefined && t >= roast.start && t < (reel.confettiAt ?? 0);
    if (!breakdown) add('kick', t, 0.3, [], 1);
    if (b % 2 === 1 && !breakdown) add('clap', t, 0.2, [], 0.7);
    add('hat', t + BEAT / 2, 0.05, [], breakdown ? 0.2 : 0.4);
    add('bass', t, BEAT * 0.45, [root], breakdown ? 0.5 : 0.9);
    add('bass', t + BEAT / 2, BEAT * 0.4, [root + 12], breakdown ? 0.4 : 0.7);
    if (b % 4 === 0)
      add(breakdown ? 'pad' : 'stab', t, breakdown ? 4 * BEAT : 0.4, chord, breakdown ? 0.6 : 0.7);
    if (t < rollStart || t >= (reel.confettiAt ?? Infinity)) {
      for (let s = 0; s < 4; s++) {
        const note = (chord[ARP_ORDER[(b * 4 + s) % ARP_ORDER.length] ?? 0] ?? 60) + 12;
        add('arp', t + (s * BEAT) / 4, BEAT / 4, [note], breakdown ? 0.25 : 0.4);
      }
    }
  }

  // A whoosh into every cut, the receipt printer as each slip comes in, and a hit on every reveal.
  for (const scene of reel.scenes.slice(1)) add('whoosh', scene.start - 0.3, 0.4, [], 0.7);
  for (const scene of reel.scenes.slice(1, -1)) add('print', scene.start, 0.4, [], 0.6);
  for (const hit of reel.hits) {
    add('crash', hit, 1, [], 0.45);
    add('sparkle', hit, 0.6, [84, 88, 91], 0.5);
  }

  // Drum roll into the confetti, then a big hit.
  if (reel.confettiAt !== null) {
    add('roll', rollStart, 2 * BEAT, [], 0.8);
    add('crash', reel.confettiAt, 1.6, [], 0.9);
    add('sparkle', reel.confettiAt, 1, [84, 88, 91, 96], 0.8);
    add('kick', reel.confettiAt, 0.3, [], 1);
  }

  // Outro: one last chord that rings out.
  add('crash', endAt, 2, [], 0.7);
  add('kick', endAt, 0.3, [], 1);
  add('stab', endAt, 1.2, CHORDS[0] ?? [], 0.9);
  add('pad', endAt, reel.duration - endAt, CHORDS[0] ?? [], 0.55);
  add('bass', endAt, 1.5, [ROOTS[0] ?? 45], 0.9);

  return events.sort((a, b) => a.t - b.t);
}
