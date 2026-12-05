import { parse as parseDomain } from 'tldts';
import { DEFAULT_BLOCKED_DOMAINS } from '../../validation/blocklist';
import type { SearchLink } from '../../olostep/schemas';
import { err, ok, type Result } from '../../result';
import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { isFatalOlostepError } from '../failures';
import { mentionsStartup, startupAliases } from '../parse/names';
import { cleanSnippet } from '../parse/text';
import { isOnDomain, normalizeUrl, stripTracking } from '../parse/urls';
import type { MentionItem, MentionsData, StartupProfile, StepFailure } from '../types';

const MAX_ITEMS = 8;
const MAX_PER_DOMAIN = 2;

/** Natural-language queries for press and mentions (Olostep Search takes plain language). */
export function mentionQueries(profile: StartupProfile, domain: string, year: number): string[] {
  const about = profile.category ? `${profile.name} ${profile.category}` : `${profile.name} ${domain}`;
  return [
    `${about} reviews, comparisons and articles`,
    `${profile.name} (${domain}) news and launches in ${year}`,
  ];
}

/**
 * The startup's own domains: the one it was entered with, plus a domain in its name when the site
 * calls itself by one ("Nomads.com" for nomadlist.com, which now redirects there).
 */
export function ownDomains(name: string, domain: string): string[] {
  const parsed = parseDomain(name.trim().toLowerCase());
  const named = name.includes('.') && parsed.isIcann && parsed.domain ? [parsed.domain] : [];
  return [...new Set([domain, ...named])];
}

/**
 * Keeps results that actually talk about the startup (its name or domain appears), are not its
 * own site or a social profile, deduplicated by URL and capped per domain.
 */
export function filterMentions(
  links: readonly SearchLink[],
  aliases: readonly string[],
  domains: string | readonly string[],
): MentionItem[] {
  const own = typeof domains === 'string' ? [domains] : domains;
  const seen = new Set<string>();
  const perDomain = new Map<string, number>();
  const items: MentionItem[] = [];
  for (const link of links) {
    const key = normalizeUrl(link.url);
    if (seen.has(key) || own.some((domain) => isOnDomain(link.url, domain))) continue;
    if (DEFAULT_BLOCKED_DOMAINS.some((blocked) => isOnDomain(link.url, blocked))) continue;
    const title = (link.title ?? '').trim();
    if (!title.includes(' ')) continue;
    const text = `${title} ${link.description ?? ''} ${link.url}`;
    if (!mentionsStartup(text, aliases)) continue;

    const host = parseDomain(link.url).domain ?? '';
    if (!host || (perDomain.get(host) ?? 0) >= MAX_PER_DOMAIN) continue;
    seen.add(key);
    perDomain.set(host, (perDomain.get(host) ?? 0) + 1);
    items.push({
      title,
      url: stripTracking(link.url),
      domain: host,
      snippet: link.description ? cleanSnippet(link.description) : null,
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

/** Public mentions and press found with Olostep Search (15 credits per query). */
export async function findMentions(
  ctx: StepContext,
  profile: StartupProfile,
): Promise<Result<MentionsData, StepFailure>> {
  const queries = mentionQueries(profile, ctx.site.domain, ctx.year).slice(0, ctx.limits.searchQueries);
  if (queries.length === 0) {
    return err({
      step: 'mentions',
      state: 'skipped',
      detail: 'search disabled',
      note: 'Web search is turned off.',
    });
  }

  const own = ownDomains(profile.name, ctx.site.domain);
  const excludeDomains = [...own, ...DEFAULT_BLOCKED_DOMAINS];
  const results = await Promise.all(
    queries.map(async (query) => {
      try {
        const response = await ctx.deps.olostep.searches.create(
          { query, limit: ctx.limits.searchResults, excludeDomains },
          { signal: ctx.signal },
        );
        ctx.ledger.addCredits(
          'mentions',
          'POST /v1/searches',
          response.credits_consumed,
          DOCUMENTED_CREDITS.search,
        );
        return response.result.links ?? [];
      } catch (error) {
        if (isFatalOlostepError(error)) throw error;
        ctx.logger.warn('search failed', { error: error instanceof Error ? error.message : String(error) });
        return null;
      }
    }),
  );

  if (results.every((links) => links === null)) {
    return err({
      step: 'mentions',
      state: 'failed',
      detail: 'all searches failed',
      note: 'Web search didn’t come back this time.',
    });
  }
  const links = results.flatMap((r) => r ?? []);
  return ok({
    queries,
    items: filterMentions(links, startupAliases(profile.name, ctx.site.domain), own),
  });
}
