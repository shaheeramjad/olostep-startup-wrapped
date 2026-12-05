/**
 * Cases seen on live runs against 10 real sites (2026-12-02). Each input mirrors what
 * the crawl returned; each expectation is what a founder should see instead.
 */
import { describe, expect, test } from 'vitest';
import {
  bigrams,
  markdownToText,
  tidyTitle,
  titleFromMarkdown,
  titleFromUrl,
  tokenize,
} from '../../lib/pipeline/parse/text';
import { filterMentions, ownDomains } from '../../lib/pipeline/steps/mentions';
import { countShipped, titleInLine } from '../../lib/pipeline/steps/shipped';
import { countThemes } from '../../lib/pipeline/steps/themes';

const page = (url: string, markdown: string, title: string | null = null) => ({ url, markdown, title });

describe('words: interface labels and dates are not themes', () => {
  test('copy-link and copy-page buttons are removed, even when glued together', () => {
    const text = markdownToText(
      '## Short links [Copy link to section](#short-links)\nCopy pageCopy page\nDeep links',
    );
    expect(text).not.toMatch(/copy/i);
    expect(bigrams(text)).not.toContain('copy pagecopy');
    expect(bigrams(text)).toContain('short links');
  });

  test('month and weekday names, and button verbs, are stopwords', () => {
    expect(tokenize('Dec Jan December Monday edit copy add fix good nomad')).toEqual(['nomad']);
    expect(bigrams('dec jan, air quality')).toEqual(['air quality']);
  });

  test('a link shortener still gets "link" as its word', () => {
    const pages = ['Link analytics', 'Link tracking', 'Link in bio', 'Branded link'].map((body) =>
      page('https://dub.example/x', `${body}\nCopy pageCopy page`),
    );
    expect(countThemes(pages, new Set())?.topWords[0]?.term).toBe('link');
  });
});

describe('shipped titles', () => {
  test('a heading followed by an anchor link keeps only the heading', () => {
    expect(
      titleInLine('## Introducing Knowledge Base [Copy link to section](https://supa.example/changelog#kb)'),
    ).toBe('Introducing Knowledge Base');
    expect(tidyTitle('What changed [Copy link to section')).toBe('What changed');
  });

  test('generic section headings inside a post are not entry titles', () => {
    expect(titleInLine('## What changed [Copy link to section](#what-changed)')).toBeNull();
    expect(titleInLine('### What you get')).toBeNull();
  });

  test('a date is not a title', () => {
    expect(tidyTitle('December 2, 2026')).toBeNull();
    expect(tidyTitle('Nov 30th 2026')).toBeNull();
    expect(titleFromMarkdown('# December 2, 2026\nShipped things')).toBeNull();
    expect(titleFromUrl('https://bd.example/changelog/2026-12-02')).toBe('');
  });

  test('a date at the start of a URL slug is dropped', () => {
    expect(titleFromUrl('https://linear.example/changelog/2026-11-12-bring-your-own-key')).toBe(
      'Bring your own key',
    );
  });

  test('a leading emoji is dropped', () => {
    expect(tidyTitle('📈 Stock Tracker in Calculator')).toBe('Stock Tracker in Calculator');
  });

  test('entries without a usable title are counted but not shown as highlights', () => {
    const data = countShipped({
      year: 2026,
      today: '2026-12-02',
      urls: [
        'https://bd.example/changelog/2026-12-02',
        'https://bd.example/changelog/2026-12-01',
        'https://bd.example/changelog/2026-11-20-paid-tiers',
      ],
      sitemapEntries: [],
      pages: [],
    });
    expect(data?.total).toBe(3);
    expect(data?.highlights.map((h) => h.title)).toEqual(['Paid tiers']);
  });
});

describe('mentions: a startup’s new domain is its own site', () => {
  test('ownDomains adds a domain the startup is named after', () => {
    expect(ownDomains('Nomads.com', 'nomadlist.com')).toEqual(['nomadlist.com', 'nomads.com']);
    expect(ownDomains('Linear', 'linear.app')).toEqual(['linear.app']);
    expect(ownDomains('Dr. Smith Labs', 'smith.example')).toEqual(['smith.example']);
  });

  test('results on the new domain are filtered out', () => {
    const links = [
      {
        url: 'https://nomads.com/bansko',
        title: 'Bansko for Digital Nomads',
        description: 'Nomads.com guide',
      },
      { url: 'https://mag.example/nomad-list', title: 'Nomad List review', description: 'About Nomads.com' },
    ];
    const items = filterMentions(
      links,
      ['Nomads.com', 'nomadlist.com', 'Nomad List'],
      ownDomains('Nomads.com', 'nomadlist.com'),
    );
    expect(items.map((item) => item.url)).toEqual(['https://mag.example/nomad-list']);
  });
});
