import type { AiEngine } from '../config/limits';

/** The domain model of a Wrapped. Everything a card shows keeps its source URL. */

export type StepName =
  | 'homepage'
  | 'profile'
  | 'discover'
  | 'crawl'
  | 'shipped'
  | 'themes'
  | 'aiVisibility'
  | 'mentions'
  | 'roast';

export type StepState = 'running' | 'done' | 'failed' | 'skipped' | 'timed_out';

export interface StepFailure {
  step: StepName;
  state: 'failed' | 'skipped' | 'timed_out';
  /** Internal detail for logs. Never shown to users. */
  detail: string;
  /** Short, friendly copy for the card. */
  note: string;
}

export interface ProgressEvent {
  step: StepName;
  state: StepState;
  at: string;
}

export interface Source {
  url: string;
  title?: string;
}

/** A card either has data, or a friendly note saying why it doesn't. */
export type Card<T> = { status: 'ok'; data: T } | { status: 'unavailable'; note: string };

export interface StartupProfile {
  name: string;
  category: string | null;
  audience: string | null;
  oneLiner: string | null;
  questions: string[];
  /** `fallback` when the LLM could not read the homepage and we used the domain. */
  origin: 'llm' | 'fallback';
}

export type PageKind = 'changelog' | 'blog' | 'docs' | 'product';
/** Where a page's date came from, most to least reliable. */
export type DateSource = 'url' | 'page' | 'sitemap';

export interface DatedPage {
  url: string;
  kind: PageKind;
  /** YYYY-MM-DD */
  date: string;
  dateSource: DateSource;
  title: string;
}

export interface ShippedData {
  year: number;
  total: number;
  /** True when any counted date is inferred (sitemap or page text): the UI says "about". */
  estimated: boolean;
  byKind: Record<PageKind, number>;
  /**
   * Everything counted, by month: 12 numbers, January first. Missing on Wrapped made before it
   * was added, so readers must check.
   */
  byMonth?: number[];
  /** Entries counted on listing pages (changelog or blog index) for sections without dated post URLs. */
  listingEntries: number;
  highlights: DatedPage[];
  /** How many URLs we looked at, for the "How we made this" panel. */
  urlsScanned: number;
  sitemapDatesUsed: boolean;
}

export interface TermCount {
  term: string;
  count: number;
  /** Pages the term appears on. */
  pages: number;
}

export interface ThemesData {
  pagesRead: number;
  topWords: TermCount[];
  topPhrases: TermCount[];
}

export interface EngineAnswer {
  engine: AiEngine;
  question: string;
  status: 'answered' | 'failed';
  mentioned: boolean;
  /** 1-based position of the startup among the products the answer names, when mentioned. */
  position: number | null;
  /** Products the answer names, in order. The user's competitors: their data, shown on their card. */
  brands: string[];
  sources: Source[];
  /** Friendly reason, when status is `failed`. */
  note?: string;
}

export interface AiVisibilityData {
  questions: string[];
  answers: EngineAnswer[];
  answered: number;
  mentioned: number;
  enginesAnswered: AiEngine[];
  enginesFailed: AiEngine[];
  topCompetitors: { name: string; count: number }[];
}

export interface MentionItem {
  title: string;
  url: string;
  domain: string;
  snippet: string | null;
}

export interface MentionsData {
  queries: string[];
  items: MentionItem[];
}

export interface RoastData {
  roast: string;
  prediction: string;
  origin: 'llm' | 'fallback';
}

/** The one big line on the share card. */
export interface Hook {
  value: string;
  label: string;
  /** The value is an estimate: the UI must say "about" (never present an estimate as exact). */
  approximate: boolean;
}

export interface CreditEntry {
  step: StepName;
  endpoint: string;
  credits: number;
  /** True when the API did not report credits and we used the documented price. */
  estimated: boolean;
}

export interface LlmEntry {
  task: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface StepTiming {
  step: StepName;
  state: StepState;
  durationMs: number;
}

export interface Wrapped {
  version: 1;
  id: string;
  createdAt: string;
  year: number;
  site: { url: string; hostname: string; domain: string };
  /** Shown only, never fetched. */
  handle: string | null;
  profile: StartupProfile;
  status: 'complete' | 'partial';
  cards: {
    shipped: Card<ShippedData>;
    words: Card<ThemesData>;
    ai: Card<AiVisibilityData>;
    mentions: Card<MentionsData>;
    roast: Card<RoastData>;
  };
  hook: Hook;
  sources: { card: 'shipped' | 'words' | 'ai' | 'mentions'; url: string; title?: string }[];
  usage: {
    credits: CreditEntry[];
    creditsTotal: number;
    creditsEstimated: boolean;
    llm: LlmEntry[];
    llmCostUsd: number;
  };
  timings: StepTiming[];
  durationMs: number;
}
