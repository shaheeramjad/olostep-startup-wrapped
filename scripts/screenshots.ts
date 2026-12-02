/**
 * Screenshots of every UI state at 390 px (phone) and 1440 px (desktop), for design review.
 *
 *   WRAPPED_DEMO=1 npm run build && WRAPPED_DEMO=1 npx next start -p 3100
 *   npx tsx scripts/screenshots.ts docs/screenshots/<round> [--partial http://localhost:3101]
 *
 * Uses demo mode (recorded runs, no credits). --partial points at a second demo server started
 * with WRAPPED_SEARCH_QUERIES=0, so one card is genuinely missing.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';

const out = process.argv[2] ?? 'docs/screenshots/latest';
const base = process.env.BASE_URL ?? 'http://localhost:3100';
const partialBase = process.argv.includes('--partial')
  ? process.argv[process.argv.indexOf('--partial') + 1]
  : undefined;
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
type Viewport = keyof typeof VIEWPORTS;

async function page(browser: Browser, viewport: Viewport): Promise<Page> {
  const context = await browser.newContext({
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  return context.newPage();
}

/** Element screenshots scroll the element into view, which moves the carousel's inner scroll; clip instead. */
async function clipShot(p: Page, selector: string, path: string) {
  const box = await p.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  // fullPage lets the clip extend below the viewport (cards are taller than a phone screen).
  const scrollY = await p.evaluate(() => window.scrollY);
  await p.screenshot({ path, fullPage: true, clip: { ...box, y: box.y + scrollY } });
}

async function shot(p: Page, name: string, viewport: Viewport, fullPage = false) {
  await p.waitForTimeout(250);
  await p.screenshot({ path: join(out, `${name}-${viewport}.png`), fullPage });
  console.log(`  ${name}-${viewport}`);
}

async function start(url: string, origin = base): Promise<{ slug: string; cached: boolean }> {
  const response = await fetch(`${origin}/api/wrapped`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return (await response.json()) as { slug: string; cached: boolean };
}

async function waitFor(slug: string, status: 'complete' | 'failed', origin = base) {
  for (let i = 0; i < 120; i++) {
    const body = (await (await fetch(`${origin}/api/wrapped/${slug}`)).json()) as { status: string };
    if (body.status === status) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${slug} never reached ${status}`);
}

await mkdir(out, { recursive: true });
const browser = await chromium.launch();

for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
  const p = await page(browser, viewport);
  await p.goto(base);
  await shot(p, '01-landing', viewport);
  await shot(p, '01-landing-full', viewport, true);

  await p.fill('input[name="url"]', 'localhost:3000');
  await p.click('button[type="submit"]');
  await p.waitForSelector('[aria-invalid="true"]');
  await shot(p, '02-landing-invalid', viewport);

  await p.route('**/api/wrapped', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.abort();
  });
  await p.fill('input[name="url"]', 'cal.com');
  await p.click('button[type="submit"]');
  await shot(p, '03-landing-submitting', viewport);
  await p.unroute('**/api/wrapped');
  await p.context().close();
}

// Progress, then the finished result, on the same run at both widths.
const cal = await start('cal.com');
const phone = await page(browser, 'phone');
const desktop = await page(browser, 'desktop');
await Promise.all([phone.goto(`${base}/w/${cal.slug}`), desktop.goto(`${base}/w/${cal.slug}`)]);
await phone.waitForTimeout(6000);
await shot(phone, '04-progress', 'phone');
await shot(desktop, '04-progress', 'desktop');
await waitFor(cal.slug, 'complete');
for (const [p, viewport] of [
  [phone, 'phone'],
  [desktop, 'desktop'],
] as const) {
  await p.reload();
  await p.waitForSelector('[aria-roledescription="carousel"]');
  await shot(p, '05-result', viewport);
  await shot(p, '05-result-full', viewport, true);
}
await phone.locator('[aria-roledescription="carousel"]').scrollIntoViewIfNeeded();
for (let card = 2; card <= 5; card++) {
  await phone.click('button[aria-label="Next card"]');
  await phone.waitForTimeout(600);
  await clipShot(phone, '[aria-roledescription="carousel"]', join(out, `06-card-${card}-phone.png`));
  console.log(`  06-card-${card}-phone`);
}
await phone.locator('details summary', { hasText: 'How we made this' }).click();
await phone
  .locator('details', { hasText: 'How we made this' })
  .screenshot({ path: join(out, '07-how-we-made-this-phone.png') });

// Cached: the same site again.
const again = await start('cal.com');
await desktop.goto(`${base}/w/${again.slug}${again.cached ? '?cached=1' : ''}`);
await shot(desktop, '08-cached', 'desktop');

// A site with no recording fails like an unreachable site.
const missing = await start('example.com');
await waitFor(missing.slug, 'failed');
await phone.goto(`${base}/w/${missing.slug}`);
await shot(phone, '09-failed', 'phone');
await desktop.goto(`${base}/w/${missing.slug}`);
await shot(desktop, '09-failed', 'desktop');

await phone.goto(`${base}/w/nothing-here-abc123`);
await shot(phone, '10-not-found', 'phone');

// Share images, and the landscape one at feed-thumbnail size.
for (const [name, query] of [
  ['11-share-landscape', ''],
  ['12-share-story', '?format=story'],
] as const) {
  const response = await fetch(`${base}/api/og/${cal.slug}${query}`);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(out, `${name}.png`), Buffer.from(await response.arrayBuffer()));
  console.log(`  ${name}`);
}
const thumb = await page(browser, 'desktop');
await thumb.setContent(
  `<body style="margin:24px;background:#fff"><img src="${base}/api/og/${cal.slug}" width="600" style="border:1px solid #e5e7eb;border-radius:12px"></body>`,
);
await thumb.waitForTimeout(1500);
await thumb.screenshot({
  path: join(out, '13-share-thumbnail-600.png'),
  clip: { x: 0, y: 0, width: 650, height: 370 },
});
console.log('  13-share-thumbnail-600');

if (partialBase) {
  const partial = await start('plausible.io', partialBase);
  await waitFor(partial.slug, 'complete', partialBase);
  const p = await page(browser, 'phone');
  await p.goto(`${partialBase}/w/${partial.slug}`);
  await shot(p, '14-partial', 'phone');
  for (let card = 2; card <= 4; card++) await p.click('button[aria-label="Next card"]');
  await p.waitForTimeout(600);
  await clipShot(p, '[aria-roledescription="carousel"]', join(out, '14-partial-card-4-phone.png'));
}

await browser.close();
console.log(`Saved to ${out}`);
