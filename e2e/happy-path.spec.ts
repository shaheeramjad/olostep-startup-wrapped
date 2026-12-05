import { expect, test } from '@playwright/test';

// Each project gets its own site so the second run isn't a cache hit of the first.
const SITE = { phone: 'resend.com', desktop: 'plausible.io' } as const;

test('enter a URL, watch progress, swipe the cards and share', async ({ page, request }, info) => {
  const site = SITE[info.project.name as keyof typeof SITE];

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your startup’s year, wrapped');

  // Validation first: a local address is refused with a clear message.
  await page.getByLabel('Your startup’s website').fill('localhost:3000');
  await page.getByRole('button', { name: /Make my Wrapped/ }).click();
  await expect(page.getByText('Use the site’s normal address, without a port number.')).toBeVisible();

  await page.getByLabel('Your startup’s website').fill(site);
  await page.getByRole('button', { name: /Make my Wrapped/ }).click();

  // Progress, then the result on the same URL.
  await expect(page).toHaveURL(/\/w\/[a-z0-9-]+$/);
  await expect(
    page.getByRole('heading', { name: new RegExp(`Making ${site.replace('.', '\\.')}’s Wrapped`) }),
  ).toBeVisible();
  const carousel = page.getByRole('region', { name: 'Your Wrapped cards' });
  await expect(carousel).toBeVisible({ timeout: 75_000 });
  await expect(carousel.getByText('things shipped in 2026')).toBeVisible();

  // Swipe through the five cards with the buttons.
  for (const title of ['Your year in words', 'How AI sees you', 'Around the web', 'The roast']) {
    await page.getByRole('button', { name: 'Next card' }).click();
    await expect(page.getByRole('tab', { name: title })).toHaveAttribute('aria-selected', 'true');
  }

  // Sharing: links point at the page, and both images render.
  const slug = new URL(page.url()).pathname.split('/').pop();
  await expect(page.getByRole('link', { name: 'Share on X' })).toHaveAttribute(
    'href',
    new RegExp(`w%2F${slug}`),
  );
  for (const query of ['', '?format=story']) {
    const image = await request.get(`/api/og/${slug}${query}`);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
  }

  // The reel: made in the browser, and downloadable as an MP4.
  await page.getByRole('button', { name: 'Make my reel' }).click();
  const download = page.getByRole('link', { name: 'Download MP4' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  await expect(download).toHaveAttribute('download', /-wrapped-2026\.mp4$/);
  await expect(page.getByLabel('Your reel', { exact: true })).toBeVisible();

  // Open Graph tags so shared links preview with the image.
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    new RegExp(`/api/og/${slug}`),
  );
});
