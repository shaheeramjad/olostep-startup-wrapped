import { ArrowUpRight } from 'lucide-react';
import { FREE_CREDITS, LINKS } from '@/lib/config/app';
import { ui } from './ui/styles';

/**
 * The developer call to action: the one Olostep request behind "How AI sees you", in a navy code
 * window like olostep.com's code section. The request shape was verified against the live API.
 */
const SNIPPET = `const res = await fetch('https://api.olostep.com/v1/scrapes', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.OLOSTEP_API_KEY}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    url_to_scrape: 'https://chatgpt.com/?q=best+email+api',
    formats: ['json'],
    parser: { id: '@olostep/chatgpt-results' },
  }),
});

const { result } = await res.json();
const answer = JSON.parse(result.json_content);
// answer.answer_markdown, answer.sources, answer.inline_references`;

export function BuildYourself() {
  return (
    <section
      aria-labelledby="build-title"
      className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12"
    >
      <div>
        <h2 id="build-title" className="text-2xl font-normal text-heading">
          Build this yourself
        </h2>
        <p className="mt-3 max-w-[65ch] text-text">
          Every card here is a few calls to the Olostep API: map and crawl a site, search the web, and read
          what ChatGPT answers through a parser. The whole app is open source, so you can fork it or lift the
          parts you need.
        </p>
        <p className="mt-3 max-w-[65ch] text-text">
          A new account gets {FREE_CREDITS} free credits, no card needed. That is enough for about five
          Wrapped of your own.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={LINKS.apiKeys} className={ui.buttonPrimary}>
            Get your API key
          </a>
          <a href={LINKS.repo} className={ui.buttonSecondary}>
            Read the code
            <ArrowUpRight aria-hidden size={16} strokeWidth={1.75} />
          </a>
        </div>
        <p className="mt-4 text-sm text-muted">
          Docs:{' '}
          <a className={ui.link} href={LINKS.docs}>
            docs.olostep.com
          </a>
        </p>
      </div>
      <figure className="overflow-hidden rounded-lg border border-navy bg-navy">
        <div className="flex h-8 items-center gap-1.5 border-b border-white/10 px-3">
          <span aria-hidden className="size-2 rounded-full bg-white/25" />
          <span aria-hidden className="size-2 rounded-full bg-white/25" />
          <span aria-hidden className="size-2 rounded-full bg-white/25" />
          <figcaption className="ml-2 font-mono text-xs text-white/60">ask-chatgpt.ts</figcaption>
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-[20px] text-[#E6EDF3]">
          <code>{SNIPPET}</code>
        </pre>
      </figure>
    </section>
  );
}
