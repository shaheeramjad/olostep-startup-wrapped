import { z } from 'zod';

/**
 * Response shapes we read, checked against docs.olostep.com/openapi/*.json (2026-12-01)
 * and the live responses recorded in tests/fixtures. Only the fields we use are listed;
 * zod drops the rest. Fields the API sometimes omits or nulls are `nullish`.
 */

const credits = z.number().nullish();

export const scrapeResponseSchema = z.object({
  id: z.string(),
  credits_consumed: credits,
  result: z.object({
    markdown_content: z.string().nullish(),
    html_content: z.string().nullish(),
    text_content: z.string().nullish(),
    /** Parser output, as a JSON string. */
    json_content: z.string().nullish(),
    markdown_hosted_url: z.string().nullish(),
    html_hosted_url: z.string().nullish(),
    text_hosted_url: z.string().nullish(),
    json_hosted_url: z.string().nullish(),
    size_exceeded: z.boolean().nullish(),
    page_metadata: z.object({ status_code: z.number().nullish(), title: z.string().nullish() }).nullish(),
  }),
});
export type ScrapeResponse = z.infer<typeof scrapeResponseSchema>;

export const mapResponseSchema = z.object({
  id: z.string().nullish(),
  urls: z.array(z.string()),
  urls_count: z.number().nullish(),
  cursor: z.string().nullish(),
  /** Documented, but absent from live POST /v1/maps responses (checked 2026-12-02). */
  credits_consumed: credits,
});
export type MapResponse = z.infer<typeof mapResponseSchema>;

export const crawlInfoSchema = z.object({
  id: z.string(),
  status: z.string(),
  pages_count: z.number().nullish(),
  credits_consumed: credits,
});
export type CrawlInfo = z.infer<typeof crawlInfoSchema>;

export const crawlPagesSchema = z.object({
  status: z.string().nullish(),
  pages: z.array(z.object({ url: z.string(), retrieve_id: z.string().nullish() })),
  cursor: z.number().nullish(),
});
export type CrawlPages = z.infer<typeof crawlPagesSchema>;

export const batchInfoSchema = z.object({
  id: z.string(),
  status: z.string(),
  total_urls: z.number().nullish(),
  completed_urls: z.number().nullish(),
  credits_consumed: credits,
});
export type BatchInfo = z.infer<typeof batchInfoSchema>;

export const batchItemsSchema = z.object({
  items: z.array(
    z.object({ custom_id: z.string().nullish(), url: z.string(), retrieve_id: z.string().nullish() }),
  ),
});
export type BatchItems = z.infer<typeof batchItemsSchema>;

export const retrieveResponseSchema = z.object({
  markdown_content: z.string().nullish(),
  html_content: z.string().nullish(),
  json_content: z.string().nullish(),
  markdown_hosted_url: z.string().nullish(),
  size_exceeded: z.boolean().nullish(),
});
export type RetrieveResponse = z.infer<typeof retrieveResponseSchema>;

export const searchLinkSchema = z.object({
  url: z.string(),
  title: z.string().nullish(),
  description: z.string().nullish(),
});
export type SearchLink = z.infer<typeof searchLinkSchema>;

export const searchResponseSchema = z.object({
  id: z.string(),
  credits_consumed: credits,
  result: z.object({ links: z.array(searchLinkSchema).nullish() }),
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;
