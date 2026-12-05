# ADR 0006: Provider-agnostic LLM interface, Claude Haiku 5.5 by default

- Status: accepted, 2026-12-02

## Context

Four small LLM tasks per Wrapped: describe the startup (profile), list products named in AI answers
(competitors), write the roast, and moderate it. They need structured output, low cost, and must be
testable without network.

## Decision

`LlmProvider.generate({ task, system, prompt, schema, maxTokens, signal })` returns a typed `Result`.
The Claude implementation uses the official SDK's `messages.parse` with a zod output format, effort
`low`, and thinking disabled on Haiku (it ate the token budget and added latency without helping these
tasks; measured: a truncated roast at 800 tokens). Model from `LLM_MODEL`, default `claude-haiku-5-5`.
Prompts live in `lib/llm/prompts/`, one file per task; page text and AI answers are fenced as data.

## Alternatives considered

- **Calling the SDK from steps**: couples every step to one vendor and makes tests need mocks.
- **A larger model**: not needed; measured cost with Haiku is about $0.0015 per Wrapped.

## Consequences

- Roast safety does not rely on the model: deterministic checks, a moderation call that fails closed,
  one regenerate, and a fact-only fallback line.
