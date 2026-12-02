---
title: Startup Wrapped
description: An open-source app that turns any startup's website into a shareable year-in-review, built on Olostep maps, crawls, search and AI-engine parsers.
---

<!-- Draft for docs.olostep.com/integrations/startup-wrapped. Not published. -->

Startup Wrapped makes a "Wrapped 2026" for any startup from its public website: what it shipped this
year, the words it uses most, what ChatGPT and Gemini say when a buyer asks for its category, who wrote
about it, and a roast. It is open source (MIT) and shows how several Olostep endpoints combine in one
product.

- **Code:** [github.com/shaheeramjad/olostep-startup-wrapped](https://github.com/shaheeramjad/olostep-startup-wrapped)
- **Stack:** Next.js, TypeScript, Upstash Redis, Claude for the short writing tasks

## What it uses

| Feature                            | Endpoint                          | What for                                                                       |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------------------------ |
| [Maps](/features/maps)             | `POST /v1/maps`                   | Every URL on the site, to find changelog, blog and docs pages                  |
| [Scrapes](/features/scrapes)       | `POST /v1/scrapes`                | The homepage, `robots.txt`, sitemaps, and the changelog and blog listing pages |
| [Crawls](/features/crawls)         | `POST /v1/crawls`, `/v1/retrieve` | Up to 50 pages of content for the word counts                                  |
| [AI search engines](/examples/geo) | `POST /v1/scrapes` with `parser`  | ChatGPT and Gemini answers to buyer questions, as JSON                         |
| [Search](/features/search)         | `POST /v1/searches`               | Articles and reviews that mention the startup                                  |

## Asking an AI engine with one request

The "How AI sees you" card sends each buyer question through a GEO parser. With `/v1/scrapes` the answer
comes back in the same request, which suits interactive apps:

```bash
curl -X POST "https://api.olostep.com/v1/scrapes" \
  -H "Authorization: Bearer $OLOSTEP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "url_to_scrape": "https://chatgpt.com/?q=best+email+api+for+developers",
    "formats": ["json"],
    "parser": { "id": "@olostep/chatgpt-results" }
  }'
```

`result.json_content` holds the parsed answer (`answer_markdown`, `sources`, `inline_references`,
`products`).

## Cost

About 95 credits per Wrapped with the default settings (50 crawled pages, 2 searches, 3 questions per
engine), measured on real runs. A new account's 500 free credits cover about five.

## Run it

```bash
git clone https://github.com/shaheeramjad/olostep-startup-wrapped.git
cd olostep-startup-wrapped && npm ci
cp .env.example .env.local   # OLOSTEP_API_KEY, ANTHROPIC_API_KEY
npm run dev
```

Or deploy to Vercel with the button in the README.
