/**
 * Makes the reel MP4 in the browser: draws every frame (draw.ts), renders the soundtrack
 * (music.ts) and encodes both with WebCodecs through Mediabunny. H.264 video and AAC audio, the
 * format Instagram, TikTok, YouTube Shorts, LinkedIn and X all accept. Nothing is uploaded.
 *
 * Loaded on demand (dynamic import), so none of this is in the page's first load: about 390 KB
 * gzipped, fetched when someone presses "Make my reel". The AAC encoder is imported statically
 * (not a second dynamic import), which keeps one copy of Mediabunny in the page.
 */
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { FPS, SIZE, type Reel } from '@/lib/reel/timeline';
import { drawFrame, type ReelAssets } from './draw';
import { renderMusic } from './music';

export class ReelUnsupportedError extends Error {}

/** Whether this browser can make a reel (WebCodecs with H.264). */
export async function canMakeReel(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof OfflineAudioContext === 'undefined') return false;
  return canEncodeVideo('avc', { width: SIZE.width, height: SIZE.height });
}

/** The wordmark as an image, recoloured to one flat colour. */
async function loadWordmark(fill: string): Promise<{ image: CanvasImageSource; ratio: number } | null> {
  try {
    const img = new Image();
    img.src = '/brand/olostep-wordmark.svg';
    await img.decode();
    const ratio = img.naturalWidth / img.naturalHeight || 3.5;
    const h = 116;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(h * ratio);
    canvas.height = h;
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = fill;
    c.fillRect(0, 0, canvas.width, canvas.height);
    return { image: canvas, ratio };
  } catch {
    return null;
  }
}

export async function loadAssets(white: string, navy: string): Promise<ReelAssets> {
  const [w, n] = await Promise.all([loadWordmark(white), loadWordmark(navy)]);
  await Promise.all(
    [`400 40px "PT Mono"`, `400 40px "Instrument Serif"`, `italic 400 40px "Instrument Serif"`].map((f) =>
      document.fonts.load(f).catch(() => undefined),
    ),
  );
  return {
    wordmarkWhite: w?.image ?? null,
    wordmarkNavy: n?.image ?? null,
    wordmarkRatio: w?.ratio ?? n?.ratio ?? 3.5,
  };
}

/**
 * Renders the reel and returns the MP4. `onProgress` gets 0–1. Throws ReelUnsupportedError when
 * the browser cannot encode H.264.
 */
export async function makeReel(
  reel: Reel,
  assets: ReelAssets,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  if (!(await canMakeReel())) throw new ReelUnsupportedError('This browser cannot make videos.');
  // Chrome on Linux and some others have no AAC encoder: use the bundled one (WebAssembly).
  if (!(await canEncodeAudio('aac'))) {
    registerAacEncoder();
  }

  const canvas = document.createElement('canvas');
  canvas.width = SIZE.width;
  canvas.height = SIZE.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new ReelUnsupportedError('This browser cannot draw the reel.');

  const music = await renderMusic(reel);
  onProgress(0.05);

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 8_000_000, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: 'aac', bitrate: 160_000 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  await output.start();

  const frames = Math.ceil(reel.duration * FPS);
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) {
      await output.cancel();
      throw new DOMException('Cancelled', 'AbortError');
    }
    const t = i / FPS;
    drawFrame(ctx, reel, t, assets);
    await video.add(t, 1 / FPS);
    if (i % 10 === 0) onProgress(0.05 + 0.85 * (i / frames));
  }
  await audio.add(music);
  await output.finalize();
  onProgress(1);

  const buffer = output.target.buffer;
  if (!buffer) throw new Error('The video came out empty.');
  return new Blob([buffer], { type: 'video/mp4' });
}
