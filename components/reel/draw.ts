/**
 * Draws one frame of the reel (1080 × 1920) on a canvas. Each scene is a function of its local
 * time, so any frame can be drawn in any order (the encoder steps through them faster than real
 * time). Colours and fonts come from the design tokens; nothing here fetches anything.
 */
import { BEAT, FPS, REVEAL_AT, SIZE, sceneAt, type Reel, type Scene } from '@/lib/reel/timeline';
import { color, font } from '@/lib/theme/tokens';

type Ctx = CanvasRenderingContext2D;
type Of<K extends Scene['kind']> = Extract<Scene, { kind: K }>;

const W = SIZE.width;
const H = SIZE.height;
const M = 96; // side margin
const CONTENT = W - 2 * M;

export interface ReelAssets {
  /** The olostep wordmark in white, for the blue scenes, and in navy, for the light ones. */
  wordmarkWhite: CanvasImageSource | null;
  wordmarkNavy: CanvasImageSource | null;
  wordmarkRatio: number;
}

// ---------- timing helpers ----------

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 → 1 over `dur` seconds from `start`. */
const prog = (t: number, start: number, dur: number) => clamp01((t - start) / dur);
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeOutBack = (x: number) => {
  const c = 1.9;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};
/** A short bump on every beat after `from`, for things that should pulse with the music. */
const beatPulse = (t: number, from: number) => {
  if (t < from) return 0;
  const phase = (t % BEAT) / BEAT;
  return Math.exp(-phase * 8);
};

// ---------- drawing helpers ----------

/** `face`: true for PT Mono, 'serif' or 'italic' for the display serif, otherwise the sans. */
type Face = boolean | 'serif' | 'italic';
function setFont(ctx: Ctx, size: number, weight = 400, face: Face = false) {
  const serif = face === 'serif' || face === 'italic';
  const family = face === true ? font.mono : serif ? font.serif : font.sans;
  ctx.font = `${face === 'italic' ? 'italic ' : ''}${serif ? 400 : weight} ${size}px ${family}`;
}

function setTracking(ctx: Ctx, px: number) {
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Splits text into lines that fit `width`. */
function wrap(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Shrinks a single line until it fits `width`. */
function fitLine(ctx: Ctx, text: string, max: number, width: number, weight = 500, face: Face = false) {
  let size = max;
  setFont(ctx, size, weight, face);
  while (size > 40 && ctx.measureText(text).width > width) {
    size -= 4;
    setFont(ctx, size, weight, face);
  }
  return size;
}

function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draws with opacity `a`, moved up by `rise` px and scaled by `s` around (cx, cy). */
function withLayer(ctx: Ctx, a: number, draw: () => void, rise = 0, s = 1, cx = W / 2, cy = H / 2, rot = 0) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(cx, cy + rise);
  if (rot) ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

/** Text that fades and rises in from `start`. */
function riseText(ctx: Ctx, t: number, start: number, draw: () => void) {
  const p = easeOut(prog(t, start, 0.45));
  withLayer(ctx, p, draw, (1 - p) * 40);
}

/** What every card scene shows at the top: the receipt's header line and the card's kicker. */
export interface Head {
  domain: string;
  index: string;
  title: string;
}

/** A dashed line, like the perforation between sections of a till receipt. */
function dashed(ctx: Ctx, y: number, stroke: string) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(M, y);
  ctx.lineTo(W - M, y);
  ctx.stroke();
  ctx.restore();
}

function eyebrow(ctx: Ctx, t: number, head: Head, dark = false) {
  riseText(ctx, t, 0, () => {
    setFont(ctx, 30, 400, true);
    setTracking(ctx, 2);
    ctx.fillStyle = dark ? color.primarySoft : color.muted;
    ctx.textAlign = 'left';
    ctx.fillText(head.domain.toUpperCase(), M, 330);
    ctx.textAlign = 'right';
    ctx.fillText(head.index, W - M, 330);
    setTracking(ctx, 0);
    dashed(ctx, 366, dark ? 'rgba(255,255,255,0.25)' : color.rule);
    // The blue kicker with the card's title.
    setFont(ctx, 38, 500);
    const w = ctx.measureText(head.title).width + 44;
    ctx.fillStyle = dark ? color.primaryLight : color.primary;
    ctx.fillRect(M, 404, w, 64);
    ctx.fillStyle = dark ? color.navy : color.surface;
    ctx.textAlign = 'left';
    ctx.fillText(head.title, M + 22, 449);
  });
}

/** The white receipt slip the card scenes sit on: torn top and bottom edges, a soft shadow. */
function slip(ctx: Ctx) {
  const x = 48;
  const y = 236;
  const w = W - 2 * x;
  const h = 1430;
  const tooth = 28;
  ctx.save();
  ctx.shadowColor = 'rgba(10, 37, 64, 0.16)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = color.surface;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < w; i += tooth) {
    ctx.lineTo(x + i + tooth / 2, y + tooth / 2);
    ctx.lineTo(x + i + tooth, y);
  }
  ctx.lineTo(x + w, y + h);
  for (let i = w; i > 0; i -= tooth) {
    ctx.lineTo(x + i - tooth / 2, y + h - tooth / 2);
    ctx.lineTo(x + i - tooth, y + h);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * A round ink stamp pressed on after the reveal: text around the ring, a short word or number in
 * the middle, a little crooked. The same fact is always written out on the card too.
 */
function stamp(ctx: Ctx, t: number, ring: string, core: string, cx = W - M - 96, cy = 560, r = 104) {
  const at = REVEAL_AT + 0.25;
  const p = prog(t, at, 0.35);
  if (p <= 0) return;
  const scale = 2.2 - 1.2 * easeOutBack(p);
  withLayer(
    ctx,
    clamp01(p * 2.5),
    () => {
      ctx.fillStyle = color.primarySoft;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color.primary;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      // Ring text, one character at a time around the circle.
      const text = `${ring} · ${ring} · `.toUpperCase();
      setFont(ctx, r * 0.17, 600);
      ctx.fillStyle = color.primary;
      ctx.textAlign = 'center';
      const step = (Math.PI * 2) / text.length;
      [...text].forEach((ch, i) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-Math.PI / 2 + i * step);
        ctx.fillText(ch, 0, -r * 0.72);
        ctx.restore();
      });
      setFont(ctx, core.length > 4 ? r * 0.34 : r * 0.5, 400, 'serif');
      ctx.textBaseline = 'middle';
      ctx.fillText(core, cx, cy + 4);
      ctx.textBaseline = 'alphabetic';
    },
    0,
    scale,
    cx,
    cy,
    -0.2 + (1 - easeOut(p)) * -0.3,
  );
}

function footer(ctx: Ctx, assets: ReelAssets, dark: boolean, site: string) {
  const mark = dark ? assets.wordmarkWhite : assets.wordmarkNavy;
  ctx.save();
  ctx.globalAlpha = 0.85;
  setFont(ctx, 30);
  ctx.fillStyle = dark ? color.surface : color.muted;
  ctx.textAlign = 'left';
  ctx.fillText('Made with', M, 1712);
  const textW = ctx.measureText('Made with ').width;
  if (mark) ctx.drawImage(mark, M + textW, 1681, 42 * assets.wordmarkRatio, 42);
  setFont(ctx, 28, 400, true);
  ctx.textAlign = 'right';
  ctx.fillText(site, W - M, 1712);
  ctx.restore();
}

/** Counts from 0 to `n` between `start` and `end`. */
const countUp = (t: number, n: number, start: number, end: number) =>
  Math.round(n * easeOut(prog(t, start, end - start)));

/** The big blue number of a card, popping on the reveal and pulsing with the beat after it. */
function bigNumber(ctx: Ctx, t: number, text: string, y: number, size: number) {
  const pop = easeOutBack(prog(t, REVEAL_AT - 0.05, 0.35));
  const scale = (t < REVEAL_AT ? 1 : 0.9 + 0.1 * pop) + 0.025 * beatPulse(t, REVEAL_AT + 0.4);
  const p = prog(t, 0.15, 0.3);
  withLayer(
    ctx,
    p,
    () => {
      let s = size * 0.95;
      setFont(ctx, s, 400, 'serif');
      while (s > 120 && ctx.measureText(text).width > CONTENT - 40) setFont(ctx, (s -= 10), 400, 'serif');
      setTracking(ctx, -8);
      ctx.fillStyle = color.primary;
      ctx.textAlign = 'left';
      ctx.fillText(text, M, y);
      setTracking(ctx, 0);
    },
    0,
    scale,
    M,
    y - size * 0.35,
  );
}

// ---------- scenes ----------

function intro(ctx: Ctx, s: Of<'intro'>, t: number) {
  ctx.fillStyle = color.primary;
  ctx.fillRect(0, 0, W, H);

  // A huge, faint year drifting up behind everything.
  ctx.save();
  ctx.globalAlpha = 0.1;
  setFont(ctx, 640, 400, 'serif');
  ctx.fillStyle = color.surface;
  ctx.textAlign = 'center';
  ctx.fillText(String(s.year), W / 2, 1640 - t * 40);
  ctx.restore();

  const pop = easeOutBack(prog(t, 0.1, 0.45));
  withLayer(
    ctx,
    prog(t, 0.1, 0.2),
    () => {
      setFont(ctx, 36, 400, true);
      setTracking(ctx, 8);
      ctx.fillStyle = color.surface;
      ctx.textAlign = 'center';
      ctx.fillText(`STARTUP WRAPPED · ${s.year}`, W / 2, 700);
      setTracking(ctx, 0);
    },
    0,
    pop,
    W / 2,
    690,
  );

  // The name drops in letter by letter.
  const size = fitLine(ctx, s.name, 220, CONTENT, 400, 'serif');
  setFont(ctx, size, 400, 'serif');
  const letters = [...s.name];
  const total = ctx.measureText(s.name).width;
  let x = W / 2 - total / 2;
  letters.forEach((letter, i) => {
    const p = easeOutBack(prog(t, 0.45 + i * 0.06, 0.4));
    const w = ctx.measureText(letter).width;
    withLayer(
      ctx,
      clamp01(p * 1.5),
      () => {
        setFont(ctx, size, 400, 'serif');
        ctx.fillStyle = color.surface;
        ctx.textAlign = 'left';
        ctx.fillText(letter, x, 900);
      },
      (1 - p) * -120,
      1,
      x + w / 2,
      900,
      (1 - p) * -0.3,
    );
    x += w;
  });

  riseText(ctx, t, 0.9, () => {
    setFont(ctx, 46, 400, true);
    ctx.fillStyle = color.primarySoft;
    ctx.textAlign = 'center';
    ctx.fillText(s.domain, W / 2, 1000);
  });
  // The hook, in the first second: the reason to keep watching.
  riseText(ctx, t, 1.0, () => {
    const size = fitLine(ctx, s.teaser, 84, CONTENT, 400, 'italic');
    setFont(ctx, size, 400, 'italic');
    ctx.fillStyle = color.surface;
    ctx.textAlign = 'center';
    ctx.fillText(s.teaser, W / 2, 1180);
  });
}

function shipped(ctx: Ctx, s: Of<'shipped'>, t: number, head: Head) {
  eyebrow(ctx, t, head);
  stamp(ctx, t, `Shipped in ${s.year}`, `’${String(s.year).slice(-2)}`);
  if (s.approximate) {
    riseText(ctx, t, 0.15, () => {
      setFont(ctx, 88, 400, 'italic');
      ctx.fillStyle = color.muted;
      ctx.textAlign = 'left';
      ctx.fillText('about', M, 590);
    });
  }
  const n = countUp(t, s.total, 0.25, REVEAL_AT);
  bigNumber(ctx, t, n.toLocaleString('en-US'), 900, s.total >= 1000 ? 300 : 400);
  riseText(ctx, t, REVEAL_AT + 0.05, () => {
    setFont(ctx, 84, 400, 'serif');
    ctx.fillStyle = color.heading;
    ctx.textAlign = 'left';
    ctx.fillText(`things shipped in ${s.year}`, M, 1040);
  });
  if (s.compare) {
    const line = s.compare;
    riseText(ctx, t, REVEAL_AT + 0.35, () => {
      fitLine(ctx, line, 40, CONTENT, 500);
      ctx.fillStyle = color.primaryPressed;
      ctx.textAlign = 'left';
      ctx.fillText(line, M, 1110);
    });
  }
  // Chips in a row, wrapping onto a second line if they must.
  let chipX = M;
  let chipY = s.compare ? 1160 : 1110;
  s.chips.forEach((chip, i) => {
    const p = easeOutBack(prog(t, 1.6 + i * 0.2, 0.4));
    setFont(ctx, 44, 500);
    const w = ctx.measureText(chip).width + 68;
    if (chipX > M && chipX + w > W - M) {
      chipX = M;
      chipY += 112;
    }
    const x = chipX;
    const y = chipY;
    chipX += w + 20;
    withLayer(
      ctx,
      clamp01(p * 2),
      () => {
        ctx.fillStyle = color.primarySoft;
        roundRect(ctx, x, y, w, 88, 6);
        ctx.fill();
        setFont(ctx, 44, 500);
        ctx.fillStyle = color.primaryPressed;
        ctx.textAlign = 'left';
        ctx.fillText(chip, x + 34, y + 59);
      },
      0,
      p,
      x + w / 2,
      y + 44,
    );
  });

  if (s.months) {
    monthBars(ctx, t, s.months, chipY + 200);
    return;
  }
  // The latest releases, like the card's "Latest" list.
  if (s.latest.length > 0) {
    const top = chipY + 190;
    riseText(ctx, t, 2.2, () => {
      dashed(ctx, top - 60, color.rule);
      setFont(ctx, 30, 400, true);
      setTracking(ctx, 4);
      ctx.fillStyle = color.muted;
      ctx.textAlign = 'left';
      ctx.fillText('LATEST', M, top);
      setTracking(ctx, 0);
    });
    s.latest.forEach((item, i) => {
      const y = top + 80 + i * 96;
      riseText(ctx, t, 2.35 + i * 0.18, () => {
        setFont(ctx, 34, 400, true);
        ctx.fillStyle = color.muted;
        ctx.textAlign = 'left';
        ctx.fillText(item.date, M, y);
        setFont(ctx, 44, 500);
        ctx.fillStyle = color.heading;
        let title = item.title;
        while (ctx.measureText(title).width > CONTENT - 170 && title.length > 4)
          title = clip(title, title.length - 1);
        ctx.fillText(title, M + 170, y);
        if (i < s.latest.length - 1) {
          ctx.fillStyle = color.borderSoft;
          ctx.fillRect(M, y + 40, CONTENT, 2);
        }
      });
    });
  }
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The card's month chart: thin blue bars growing from the baseline, the busiest month named. */
function monthBars(ctx: Ctx, t: number, months: number[], top: number) {
  const base = 1540;
  const height = Math.max(80, base - top);
  const max = Math.max(...months, 1);
  const peak = months.indexOf(max);
  riseText(ctx, t, 1.8, () => {
    dashed(ctx, top - 110, color.rule);
    setFont(ctx, 30, 400, true);
    setTracking(ctx, 4);
    ctx.fillStyle = color.muted;
    ctx.textAlign = 'left';
    ctx.fillText('BY MONTH', M, top - 40);
    ctx.textAlign = 'right';
    ctx.fillText(`BUSIEST ${MONTH_NAMES[peak]?.toUpperCase()} · ${max}`, W - M, top - 40);
    setTracking(ctx, 0);
  });
  const col = CONTENT / 12;
  const barW = col * 0.62;
  ctx.save();
  ctx.globalAlpha *= prog(t, 1.8, 0.2);
  ctx.fillStyle = color.rule;
  ctx.fillRect(M, base, CONTENT, 3);
  ctx.restore();
  months.forEach((n, i) => {
    const x = M + i * col + (col - barW) / 2;
    const grow = easeOut(prog(t, 1.95 + i * 0.05, 0.5));
    const h = (n / max) * height * grow;
    if (h > 0.5) {
      ctx.fillStyle = color.primary;
      ctx.beginPath();
      ctx.roundRect(x, base - h, barW, h, [8, 8, 0, 0]);
      ctx.fill();
    }
    withLayer(ctx, prog(t, 1.95 + i * 0.05, 0.3), () => {
      setFont(ctx, 28, 400, true);
      ctx.fillStyle = i === peak ? color.heading : color.muted;
      ctx.textAlign = 'center';
      ctx.fillText(MONTH_NAMES[i]?.[0] ?? '', x + barW / 2, base + 50);
    });
  });
}

function words(ctx: Ctx, s: Of<'words'>, t: number, head: Head) {
  eyebrow(ctx, t, head);
  if (s.topCount < 10_000) stamp(ctx, t, 'Word of the year', `${s.topCount}×`, W - M - 92, 600, 96);
  const word = `“${s.top}”`;
  const size = fitLine(ctx, word, 280, CONTENT - 230, 400, 'italic');
  setFont(ctx, size, 400, 'italic');
  let x = M;
  [...word].forEach((letter, i) => {
    const p = easeOutBack(prog(t, 0.2 + i * 0.07, 0.4));
    setFont(ctx, size, 400, 'italic');
    const w = ctx.measureText(letter).width;
    const pulse = 1 + 0.03 * beatPulse(t, REVEAL_AT + 0.4);
    withLayer(
      ctx,
      clamp01(p * 1.6),
      () => {
        setFont(ctx, size, 400, 'italic');
        ctx.fillStyle = color.primary;
        ctx.textAlign = 'left';
        ctx.fillText(letter, x, 760);
      },
      (1 - p) * 90,
      pulse,
      x + w / 2,
      700,
    );
    x += w;
  });
  riseText(ctx, t, REVEAL_AT + 0.05, () => {
    setFont(ctx, 76, 400, 'serif');
    ctx.fillStyle = color.heading;
    ctx.textAlign = 'left';
    ctx.fillText(`${s.topCount.toLocaleString('en-US')} times on ${s.topPages} pages`, M, 900);
  });
  const max = s.bars[0]?.count ?? 1;
  s.bars.forEach((bar, i) => {
    const start = 1.5 + i * 0.18;
    const y = 1000 + i * 115;
    riseText(ctx, t, start, () => {
      setFont(ctx, 42, 400, true);
      ctx.fillStyle = color.text;
      ctx.textAlign = 'left';
      ctx.fillText(clip(bar.term, 12), M, y + 34);
      ctx.fillStyle = color.primarySoft;
      roundRect(ctx, M + 330, y + 6, 380, 34, 0);
      ctx.fill();
      const grow = easeOut(prog(t, start + 0.1, 0.8));
      ctx.fillStyle = color.primary;
      roundRect(ctx, M + 330, y + 6, Math.max(30, 380 * (bar.count / max) * grow), 34, 0);
      ctx.fill();
      setFont(ctx, 42, 400);
      ctx.fillStyle = color.muted;
      ctx.textAlign = 'right';
      ctx.fillText(countUp(t, bar.count, start + 0.1, start + 0.9).toLocaleString('en-US'), W - M, y + 34);
    });
  });

  // Favourite phrases pop in as chips, as many as fit on one line.
  if (s.phrases.length > 0) {
    const top = 1000 + s.bars.length * 115 + 60;
    riseText(ctx, t, 2.3, () => {
      dashed(ctx, top - 56, color.rule);
      setFont(ctx, 30, 400, true);
      setTracking(ctx, 4);
      ctx.fillStyle = color.muted;
      ctx.textAlign = 'left';
      ctx.fillText('FAVOURITE PHRASES', M, top);
      setTracking(ctx, 0);
    });
    let x = M;
    s.phrases.forEach((phrase, i) => {
      setFont(ctx, 40);
      const w = ctx.measureText(phrase).width + 60;
      if (x + w > W - M) return;
      const at = x;
      x += w + 16;
      const p = easeOutBack(prog(t, 2.45 + i * 0.15, 0.4));
      withLayer(
        ctx,
        clamp01(p * 2),
        () => {
          ctx.strokeStyle = color.border;
          ctx.lineWidth = 3;
          ctx.fillStyle = color.surface;
          roundRect(ctx, at, top + 30, w, 80, 40);
          ctx.fill();
          ctx.stroke();
          setFont(ctx, 40);
          ctx.fillStyle = color.text;
          ctx.textAlign = 'left';
          ctx.fillText(phrase, at + 30, top + 84);
        },
        0,
        p,
        at + w / 2,
        top + 70,
      );
    });
  }
}

function ai(ctx: Ctx, s: Of<'ai'>, t: number, head: Head) {
  eyebrow(ctx, t, head);
  stamp(ctx, t, 'Named by AI', `${s.mentioned}/${s.answered}`);
  // Like the card: the best rank when every answer is on screen, otherwise the mention count.
  const ranks = s.rows
    .map((r) => /^#(\d+)$/.exec(r.rank)?.[1])
    .filter(Boolean)
    .map(Number);
  const best = s.rows.length === s.answered && ranks.length > 0 ? Math.min(...ranks) : null;
  if (best !== null) {
    const engines = [...new Set(s.rows.map((r) => r.engine))].join(' and ');
    const n = ranks.filter((r) => r === best).length;
    bigNumber(ctx, t, `#${best}`, 820, 400);
    riseText(ctx, t, REVEAL_AT + 0.05, () => {
      setFont(ctx, 66, 400, 'serif');
      ctx.fillStyle = color.heading;
      ctx.textAlign = 'left';
      ctx.fillText(`on ${engines}, for ${n} of ${s.answered} questions`, M, 920);
    });
  } else {
    bigNumber(ctx, t, `${countUp(t, s.mentioned, 0.25, REVEAL_AT)} of ${s.answered}`, 820, 300);
    riseText(ctx, t, REVEAL_AT + 0.05, () => {
      setFont(ctx, 66, 400, 'serif');
      ctx.fillStyle = color.heading;
      ctx.textAlign = 'left';
      ctx.fillText(s.answered === 1 ? 'AI answer mentions you' : 'AI answers mention you', M, 920);
    });
  }
  s.rows.forEach((row, i) => {
    const start = 1.4 + i * 0.4;
    const y = 1010 + i * 200;
    riseText(ctx, t, start, () => {
      setFont(ctx, 40);
      const lines = wrap(ctx, row.question, CONTENT - 280).slice(0, 2);
      if (wrap(ctx, row.question, CONTENT - 280).length > 2 && lines[1])
        lines[1] = clip(lines[1], lines[1].length - 1);
      ctx.fillStyle = color.text;
      ctx.textAlign = 'left';
      lines.forEach((line, l) => ctx.fillText(line, M, y + 40 + l * 52));
      setFont(ctx, 30, 400, true);
      ctx.fillStyle = color.muted;
      ctx.fillText(row.engine, M, y + 40 + lines.length * 52 + 8);
    });
    // The rank lands like a stamp.
    const p = prog(t, start + 0.3, 0.35);
    if (p > 0) {
      const scale = row.hit ? 2.2 - 1.2 * easeOutBack(p) : 1;
      setFont(ctx, row.hit ? 46 : 34, row.hit ? 600 : 400);
      const w = ctx.measureText(row.rank).width + 56;
      const cx = W - M - w / 2;
      withLayer(
        ctx,
        clamp01(p * 2),
        () => {
          setFont(ctx, row.hit ? 84 : 28, 400, row.hit ? 'italic' : true);
          ctx.fillStyle = row.hit ? color.primary : color.muted;
          ctx.textAlign = 'center';
          ctx.fillText(row.hit ? row.rank : row.rank.toUpperCase(), cx, y + (row.hit ? 64 : 50));
        },
        0,
        scale,
        cx,
        y + 38,
        row.hit ? (1 - easeOut(p)) * -0.25 : 0,
      );
    }
  });
}

function mentions(ctx: Ctx, s: Of<'mentions'>, t: number, head: Head) {
  eyebrow(ctx, t, head);
  stamp(ctx, t, 'Talk of the web', String(s.count));
  bigNumber(ctx, t, String(countUp(t, s.count, 0.25, REVEAL_AT)), 820, 400);
  riseText(ctx, t, REVEAL_AT + 0.05, () => {
    setFont(ctx, 72, 400, 'serif');
    ctx.fillStyle = color.heading;
    ctx.textAlign = 'left';
    ctx.fillText(s.count === 1 ? 'place wrote about you' : 'places wrote about you', M, 930);
  });
  s.items.forEach((item, i) => {
    const p = easeOut(prog(t, 1.4 + i * 0.28, 0.5));
    const y = 1010 + i * 155;
    const tilt = (i % 2 === 0 ? -0.05 : 0.04) * (1 - p) + (i % 2 === 0 ? -0.008 : 0.006);
    withLayer(
      ctx,
      p,
      () => {
        ctx.save();
        ctx.translate((1 - p) * -260, 0);
        ctx.fillStyle = color.surface;
        ctx.strokeStyle = color.border;
        ctx.lineWidth = 3;
        roundRect(ctx, M, y, CONTENT, 140, 4);
        ctx.fill();
        ctx.stroke();
        setFont(ctx, 40, 500);
        ctx.fillStyle = color.heading;
        ctx.textAlign = 'left';
        let title = item.title;
        while (ctx.measureText(title).width > CONTENT - 80 && title.length > 4)
          title = clip(title, title.length - 1);
        ctx.fillText(title, M + 40, y + 62);
        setFont(ctx, 30, 400, true);
        ctx.fillStyle = color.muted;
        ctx.fillText(item.domain, M + 40, y + 108);
        ctx.restore();
      },
      0,
      1,
      W / 2,
      y + 70,
      tilt,
    );
  });
}

/** Deterministic confetti: the same burst every time for the same reel. */
function confetti(ctx: Ctx, t: number) {
  if (t < 0 || t > 3) return;
  const colours = [color.primary, color.primarySoft, color.surface, color.primary];
  for (let i = 0; i < 90; i++) {
    const angle = (i * 137.5 * Math.PI) / 180;
    const speed = 900 + ((i * 53) % 900);
    const vx = Math.cos(angle) * speed * 0.7;
    const vy = Math.sin(angle) * speed - 900;
    const x = W / 2 + vx * t;
    const y = 900 + vy * t + 1500 * t * t;
    const a = clamp01(1.4 - t * 0.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(t * (4 + (i % 5)) * (i % 2 ? 1 : -1));
    ctx.fillStyle = colours[i % colours.length] ?? color.primary;
    if (i % 3 === 2) {
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.fillRect(-7, -14, i % 3 === 0 ? 12 : 18, i % 3 === 0 ? 28 : 18);
    ctx.restore();
  }
}

/** The last line of text must sit above the footer. */
const ROAST_BOTTOM = 1630;

/**
 * The largest roast and prediction sizes at which both fit above the footer. Long roasts get
 * smaller type rather than running into the footer.
 */
function roastLayout(ctx: Ctx, s: Of<'roast'>): { size: number; pSize: number } {
  for (const size of [92, 84, 76, 68, 60, 54, 48]) {
    setFont(ctx, size, 400, 'serif');
    const predY = 820 + wrap(ctx, s.roast, CONTENT).length * size * 1.12 + 60;
    for (const pSize of [44, 40, 36, 32]) {
      setFont(ctx, pSize);
      const lines = wrap(ctx, s.prediction, CONTENT).length;
      if (predY + 140 + (lines - 1) * pSize * 1.3 <= ROAST_BOTTOM) return { size, pSize };
    }
  }
  return { size: 40, pSize: 30 };
}

function roast(ctx: Ctx, s: Of<'roast'>, t: number, head: Head, confettiLocal: number) {
  ctx.fillStyle = color.navy;
  ctx.fillRect(0, 0, W, H);
  eyebrow(ctx, t, head, true);

  // The quote mark wiggles in.
  const q = prog(t, 0.05, 0.6);
  withLayer(
    ctx,
    clamp01(q * 3),
    () => {
      setFont(ctx, 240, 400, 'serif');
      ctx.fillStyle = color.primaryLight;
      ctx.textAlign = 'left';
      ctx.fillText('“', M - 10, 760);
    },
    0,
    1,
    M + 60,
    640,
    Math.sin(q * Math.PI * 3) * 0.2 * (1 - q),
  );

  // The roast comes in word by word, done just before the confetti.
  const { size, pSize } = roastLayout(ctx, s);
  setFont(ctx, size, 400, 'serif');
  const lines = wrap(ctx, s.roast, CONTENT);
  const total = lines.join(' ').split(' ').length;
  const step = Math.min(0.16, (confettiLocal - 0.9) / Math.max(1, total));
  let index = 0;
  const lineH = size * 1.12;
  lines.forEach((line, l) => {
    let x = M;
    const y = 820 + l * lineH;
    for (const word of line.split(' ')) {
      setFont(ctx, size, 400, 'serif');
      const w = ctx.measureText(`${word} `).width;
      const p = easeOut(prog(t, 0.6 + index * step, 0.35));
      const wordX = x;
      withLayer(
        ctx,
        p,
        () => {
          setFont(ctx, size, 400, 'serif');
          ctx.fillStyle = color.surface;
          ctx.textAlign = 'left';
          ctx.fillText(word, wordX, y);
        },
        (1 - p) * 24,
      );
      x += w;
      index++;
    }
  });

  // After the confetti: the prediction.
  const predY = 820 + lines.length * lineH + 60;
  riseText(ctx, t, confettiLocal + 0.35, () => {
    dashed(ctx, predY, 'rgba(255,255,255,0.25)');
    setFont(ctx, 30, 400, true);
    setTracking(ctx, 4);
    ctx.fillStyle = color.primaryLight;
    ctx.textAlign = 'left';
    ctx.fillText('2027 PREDICTION', M, predY + 70);
    setTracking(ctx, 0);
    setFont(ctx, pSize);
    ctx.fillStyle = color.surface;
    wrap(ctx, s.prediction, CONTENT).forEach((line, l) =>
      ctx.fillText(line, M, predY + 140 + l * pSize * 1.3),
    );
  });

  confetti(ctx, t - confettiLocal);
}

function outro(ctx: Ctx, s: Of<'outro'>, t: number, assets: ReelAssets) {
  ctx.fillStyle = color.primary;
  ctx.fillRect(0, 0, W, H);
  const pulse = 1 + 0.02 * beatPulse(t, 0);
  riseText(ctx, t, 0.1, () => {
    setFont(ctx, 36, 400, true);
    setTracking(ctx, 8);
    ctx.fillStyle = color.primarySoft;
    ctx.textAlign = 'center';
    ctx.fillText('THAT’S A WRAP', W / 2, 640);
    setTracking(ctx, 0);
  });
  withLayer(
    ctx,
    prog(t, 0.3, 0.3),
    () => {
      setFont(ctx, 124, 400, 'serif');
      ctx.fillStyle = color.surface;
      ctx.textAlign = 'center';
      ctx.fillText('Get your', W / 2, 800);
      setFont(ctx, 124, 400, 'italic');
      ctx.fillText('startup’s Wrapped', W / 2, 920);
    },
    0,
    (0.85 + 0.15 * easeOutBack(prog(t, 0.3, 0.45))) * pulse,
    W / 2,
    850,
  );
  const pop = easeOutBack(prog(t, 0.9, 0.45));
  setFont(ctx, 44, 400, true);
  const w = Math.min(CONTENT, ctx.measureText(s.site).width + 100);
  withLayer(
    ctx,
    clamp01(pop * 2),
    () => {
      ctx.fillStyle = color.surface;
      roundRect(ctx, W / 2 - w / 2, 1040, w, 110, 55);
      ctx.fill();
      setFont(ctx, 44, 400, true);
      ctx.fillStyle = color.primaryPressed;
      ctx.textAlign = 'center';
      ctx.fillText(s.site, W / 2, 1110);
    },
    0,
    pop,
    W / 2,
    1095,
  );
  riseText(ctx, t, 1.4, () => {
    const mark = assets.wordmarkWhite;
    setFont(ctx, 40);
    ctx.fillStyle = color.surface;
    const text = 'Made with ';
    const tw = ctx.measureText(text).width;
    const mw = mark ? 58 * assets.wordmarkRatio : 0;
    const x = W / 2 - (tw + mw) / 2;
    ctx.textAlign = 'left';
    ctx.fillText(text, x, 1340);
    if (mark) ctx.drawImage(mark, x + tw, 1297, mw, 58);
  });
}

// ---------- story chrome ----------

/** Story progress at the top, as on the page: one segment per card, the current one filling up. */
function progress(ctx: Ctx, index: number, count: number, frac: number, dark: boolean) {
  const gap = 12;
  const w = (CONTENT - gap * (count - 1)) / count;
  // A band of background behind the bar, so a receipt leaving upwards slides under it, not through it.
  const band = ctx.createLinearGradient(0, 150, 0, 236);
  const bg = dark ? color.navy : color.desk;
  band.addColorStop(0, bg);
  band.addColorStop(0.7, bg);
  band.addColorStop(1, dark ? 'rgba(10,37,64,0)' : 'rgba(244,241,234,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, 236);
  for (let i = 0; i < count; i++) {
    const x = M + i * (w + gap);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(38,37,30,0.14)';
    ctx.fillRect(x, 186, w, 8);
    const fill = i < index ? 1 : i === index ? clamp01(frac) : 0;
    if (fill > 0) {
      ctx.fillStyle = dark ? color.surface : color.heading;
      ctx.fillRect(x, 186, w * fill, 8);
    }
  }
}

const easeIn = (x: number) => x ** 3;

/** How long the end takes to dissolve back into the first frame. */
const LOOP_S = 0.7;

/** Draws the frame at time t (seconds). */
export function drawFrame(ctx: Ctx, reel: Reel, t: number, assets: ReelAssets) {
  const { scene, local } = sceneAt(reel, t);
  const cards: Scene[] = reel.scenes.filter((s) => s.kind !== 'intro' && s.kind !== 'outro');
  const number = cards.indexOf(scene) + 1;
  const titles: Record<string, string> = {
    shipped: 'What you shipped',
    words: 'Your year in words',
    ai: 'How AI sees you',
    mentions: 'Around the web',
    roast: 'The roast',
  };
  const first = reel.scenes[0];
  const head: Head = {
    domain: first?.kind === 'intro' ? first.domain : '',
    index: `${number} / ${cards.length}`,
    title: titles[scene.kind] ?? '',
  };
  const site = reel.scenes.at(-1)?.kind === 'outro' ? (reel.scenes.at(-1) as Of<'outro'>).site : '';

  const card = scene.kind !== 'intro' && scene.kind !== 'outro';

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color.desk;
  ctx.fillRect(0, 0, W, H);
  if (card) {
    // Each receipt slides up into frame like paper out of a printer, drifts slowly closer while
    // it is read, and slides away on the cut.
    const enter = 1 - easeOut(prog(local, 0, 0.42));
    const exit = easeIn(prog(local, scene.duration - 0.26, 0.26));
    const zoom = 1 + 0.025 * (local / scene.duration);
    ctx.save();
    ctx.translate(W / 2, H / 2 + enter * H * 0.8 - exit * H);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);
    if (scene.kind !== 'roast') slip(ctx);
  }
  switch (scene.kind) {
    case 'intro':
      intro(ctx, scene, local);
      break;
    case 'shipped':
      shipped(ctx, scene, local, head);
      break;
    case 'words':
      words(ctx, scene, local, head);
      break;
    case 'ai':
      ai(ctx, scene, local, head);
      break;
    case 'mentions':
      mentions(ctx, scene, local, head);
      break;
    case 'roast':
      roast(ctx, scene, local, head, (reel.confettiAt ?? scene.start + scene.duration) - scene.start);
      break;
    case 'outro': {
      outro(ctx, scene, local, assets);
      // The loop: the last frames dissolve into the first one (blue, the faint year), so a feed
      // that replays the reel goes round without a jump.
      const back = prog(local, scene.duration - LOOP_S, LOOP_S - 1 / FPS);
      if (back > 0 && first?.kind === 'intro') withLayer(ctx, easeOut(back), () => intro(ctx, first, 0));
      break;
    }
  }
  if (card) {
    ctx.restore();
    progress(ctx, number - 1, cards.length, local / scene.duration, scene.kind === 'roast');
    footer(ctx, assets, scene.kind === 'roast', site);
  }
  ctx.restore();
}
