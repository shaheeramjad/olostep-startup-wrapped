/** Finding a startup's name in text. Whole words only, case-insensitive, so "Linear" ≠ "linearly". */

export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function namePattern(name: string): RegExp | null {
  const trimmed = name.trim();
  if (trimmed.length < 2) return null;
  // \b fails next to non-word characters (e.g. "Cal.com"), so use explicit lookarounds.
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'iu');
}

/** Index of the first whole-word occurrence of `name`, or -1. */
export function indexOfName(text: string, name: string): number {
  const pattern = namePattern(name);
  if (!pattern) return -1;
  return pattern.exec(text)?.index ?? -1;
}

export function containsName(text: string, name: string): boolean {
  return indexOfName(text, name) !== -1;
}

/** The names a startup goes by: its name, and its domain (e.g. `resend.com`). */
export function startupAliases(name: string, domain: string): string[] {
  return [...new Set([name.trim(), domain.trim()].filter((alias) => alias.length >= 2))];
}

export function mentionsStartup(text: string, aliases: readonly string[]): boolean {
  return aliases.some((alias) => containsName(text, alias));
}

export { isOnDomain } from './urls';
