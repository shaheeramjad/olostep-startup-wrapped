import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import {
  GenericImage,
  LandscapeImage,
  SHARE_SIZES,
  StoryImage,
  type ShareFormat,
} from '@/components/share/ShareImage';
import { bragRank, compareShipped } from '@/lib/compare';
import { siteUrl } from '@/lib/config/app';
import { services } from '@/lib/jobs/container';
import { isValidSlug } from '@/lib/jobs/service';

/** Share images: 1200×630 (default) or 1080×1920 (`?format=story`), rendered from the stored Wrapped. */

const fontFile = (name: string) => readFile(join(process.cwd(), 'assets', 'fonts', name));

// Read once per server instance (the docs' recommended pattern for fonts).
const assets = Promise.all([
  fontFile('roboto-latin-400-normal.woff'),
  fontFile('roboto-latin-500-normal.woff'),
  fontFile('roboto-latin-600-normal.woff'),
  fontFile('pt-mono-latin-400-normal.woff'),
  fontFile('instrument-serif-latin-400-normal.woff'),
  fontFile('instrument-serif-latin-400-italic.woff'),
  readFile(join(process.cwd(), 'public', 'brand', 'olostep-wordmark.svg')),
]).then(([regular, medium, semibold, mono, serif, serifItalic, wordmark]) => ({
  fonts: [
    { name: 'Roboto', data: regular, weight: 400 as const, style: 'normal' as const },
    { name: 'Roboto', data: medium, weight: 500 as const, style: 'normal' as const },
    { name: 'Roboto', data: semibold, weight: 600 as const, style: 'normal' as const },
    { name: 'PT Mono', data: mono, weight: 400 as const, style: 'normal' as const },
    { name: 'Instrument Serif', data: serif, weight: 400 as const, style: 'normal' as const },
    { name: 'Instrument Serif', data: serifItalic, weight: 400 as const, style: 'italic' as const },
  ],
  wordmark: `data:image/svg+xml;base64,${wordmark.toString('base64')}`,
}));

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(request.url);
  const format: ShareFormat = url.searchParams.get('format') === 'story' ? 'story' : 'landscape';
  const { fonts, wordmark } = await assets;
  const app = services();
  const record = isValidSlug(slug) ? await app.store.getRecord(slug) : null;
  const wrapped = record?.status === 'complete' ? record.wrapped : undefined;
  const view = { wordmark, host: new URL(siteUrl()).host };
  const rank = wrapped
    ? bragRank(
        await compareShipped(app.store, wrapped, app.limits.compareMinStartups, app.logger),
        app.limits.shareRankMinPercent,
      )
    : null;

  const element = !wrapped ? (
    <GenericImage assets={view} format={format} />
  ) : format === 'story' ? (
    <StoryImage wrapped={wrapped} assets={view} rank={rank} />
  ) : (
    <LandscapeImage wrapped={wrapped} assets={view} rank={rank} />
  );

  return new ImageResponse(element, {
    ...SHARE_SIZES[format],
    fonts,
    headers: {
      // A finished Wrapped changes only in its rank, so a day is fine. An unfinished one must not be
      // cached by social crawlers. No record at all (the home page image) is the same for everyone.
      'Cache-Control': wrapped ? 'public, max-age=86400' : record ? 'no-store' : 'public, max-age=3600',
    },
  });
}
