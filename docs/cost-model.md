# Cost model

What one new Wrapped costs, measured on real runs. Cached Wrapped (same domain within 7 days) cost nothing.

Measured 2026-12-02 with the default limits (50 pages, 2 searches, 3 questions per engine), Olostep
credits as reported by each response's `credits_consumed`, LLM tokens from Anthropic's `usage`.

## Per Wrapped

| Site         |      Credits |          Duration | LLM calls |          LLM cost |
| ------------ | -----------: | ----------------: | --------: | ----------------: |
| plausible.io |           92 |             146 s |         6 |           $0.0016 |
| resend.com   |           96 |             139 s |         4 |           $0.0012 |
| cal.com      |           98 |             138 s |         4 |           $0.0014 |
| **Typical**  | **about 95** | **about 2.3 min** |       4-6 | **about $0.0015** |

Map credits are estimated (marked `estimated: true` in the output) because `/v1/maps` does not return
`credits_consumed`. Everything else is as reported by successful
responses. Failed calls report no credits, so if Olostep bills timed-out parser calls the real figure is
higher.

## By step

| Step             | Olostep calls                                       |      Credits | Notes                                                                                                                                  |
| ---------------- | --------------------------------------------------- | -----------: | -------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage         | 1 scrape                                            |            1 |                                                                                                                                        |
| Discover         | 1 map, 1 robots.txt scrape, up to 4 sitemap scrapes |          3-9 | Large sitemaps download from Olostep storage at no credit cost                                                                         |
| Shipped listings | up to 2 scrapes (`/changelog`, `/blog`)             |          0-2 |                                                                                                                                        |
| Crawl            | 1 crawl + free `/retrieve` per page                 |           50 | 1 credit per page, capped by `WRAPPED_MAX_PAGES`                                                                                       |
| AI engines       | 9 parser scrapes (3 questions × 3 engines)          |   6 reported | ChatGPT 2 credits each. Perplexity (504) and Gemini (403) return errors with no credit figure; whether a 504 is billed is undocumented |
| Mentions         | 2 searches                                          |           30 | 15 credits per search, whatever the result count                                                                                       |
| **Total**        | **about 20**                                        | **about 95** |                                                                                                                                        |

When Perplexity and Gemini answer, expect about **+18 credits** (3 questions × 3 credits each, at the
documented price), so about **113 credits** per Wrapped.

## Per day

| Daily new Wrapped (`WRAPPED_DAILY_CAP`) | Credits per day (today) | With all three engines |
| --------------------------------------: | ----------------------: | ---------------------: |
|                                      10 |               about 950 |            about 1,130 |
|                           100 (default) |             about 9,500 |           about 11,300 |

## Levers

| Change                                 |                  Saves per Wrapped | Cost                                                                                |
| -------------------------------------- | ---------------------------------: | ----------------------------------------------------------------------------------- |
| `WRAPPED_SEARCH_QUERIES=1`             |                         15 credits | Fewer press links                                                                   |
| `WRAPPED_MAX_PAGES=30`                 |                         20 credits | Fewer words counted; fewer dated pages found                                        |
| `WRAPPED_AI_QUESTIONS_PER_ENGINE=2`    | 2 credits now (6 with all engines) | Less reliable "mentioned in X of Y"                                                 |
| `WRAPPED_AI_ENGINES=chatgpt` (default) |  none today, about 75 s of waiting | Leaves out Perplexity (times out) and Gemini (a batch takes about 2.5 to 3 minutes) |

## LLM

Claude Haiku 5.5 at $0.10 / $0.50 per million input / output tokens, thinking off, effort low:
profile (about 3,000 in / 150 out), competitors (about 3,500 / 300), roast (about 1,000 / 300 for three
candidates), moderation (about 300 / 30). A regenerate adds about $0.0003. Measured totals are in the
table above.

## How to measure your own

`npm run wrapped -- https://your-startup.com` prints credits per step and writes the full breakdown
(`usage.credits`, `usage.llm`) to `runs/`.
