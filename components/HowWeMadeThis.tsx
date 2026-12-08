import { ChevronRight } from 'lucide-react';
import type { StepName, Wrapped } from '@/lib/pipeline/types';
import { EndpointChip } from './ui/EndpointChip';
import { ui } from './ui/styles';

const CARD_TITLES = {
  shipped: 'What you shipped',
  ai: 'How AI sees you',
  mentions: 'Around the web',
  words: 'Your year in words',
} as const;

const STEP_LABELS: Partial<Record<StepName, string>> = {
  homepage: 'Homepage',
  discover: 'Site map and sitemaps',
  crawl: 'Pages read',
  shipped: 'Changelog and blog listings',
  aiVisibility: 'AI assistant answers',
  mentions: 'Web search',
};

/** The developer panel: endpoints, credits, timings and every source link behind the cards. */
export function HowWeMadeThis({ wrapped }: { wrapped: Wrapped }) {
  const byStep = new Map<StepName, { credits: number; estimated: boolean; endpoints: Set<string> }>();
  for (const entry of wrapped.usage.credits) {
    const row = byStep.get(entry.step) ?? { credits: 0, estimated: false, endpoints: new Set<string>() };
    row.credits += entry.credits;
    row.estimated ||= entry.estimated;
    row.endpoints.add(entry.endpoint.replace(/^(GET|POST) /, '').replace(/ \(.*\)$/, ''));
    byStep.set(entry.step, row);
  }
  const seconds = Math.round(wrapped.durationMs / 1000);
  const sourcesByCard = (Object.keys(CARD_TITLES) as (keyof typeof CARD_TITLES)[])
    .map((card) => ({ card, items: wrapped.sources.filter((s) => s.card === card) }))
    .filter((group) => group.items.length > 0);

  return (
    <details className="group rounded-lg border border-rule bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-heading [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          size={16}
          strokeWidth={1.75}
          className="transition-transform duration-200 ease-olo group-open:rotate-90"
        />
        How we made this
        <span className="ml-auto text-sm text-muted tabular">
          {wrapped.usage.creditsTotal} credits ·{' '}
          {seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`}
        </span>
      </summary>
      <div className="border-t border-border-soft px-5 py-5">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Olostep calls and credits per step</caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className="pb-2 font-normal">
                Step
              </th>
              <th scope="col" className="hidden pb-2 font-normal sm:table-cell">
                Endpoint
              </th>
              <th scope="col" className="pb-2 text-right font-normal">
                Credits
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-soft">
            {[...byStep.entries()].map(([step, row]) => (
              <tr key={step}>
                <td className="py-2 text-text">{STEP_LABELS[step] ?? step}</td>
                <td className="hidden py-2 sm:table-cell">
                  <span className="flex flex-wrap gap-1.5">
                    {[...row.endpoints].map((endpoint) => (
                      <EndpointChip key={endpoint}>{endpoint}</EndpointChip>
                    ))}
                  </span>
                </td>
                <td className="py-2 text-right text-text tabular">
                  {row.estimated ? '~' : ''}
                  {row.credits}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border">
              <th scope="row" className="pt-2 font-medium text-heading">
                Total
              </th>
              <td className="hidden sm:table-cell" />
              <td className="pt-2 text-right font-medium text-heading tabular">
                {wrapped.usage.creditsTotal}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-3 text-xs text-muted">
          ~ estimated from Olostep’s published prices where the API did not report credits. The profile, the
          product list from AI answers and the roast used {wrapped.usage.llm.length} LLM calls ($
          {wrapped.usage.llmCostUsd.toFixed(4)}).
        </p>

        {sourcesByCard.map(({ card, items }) => (
          <div key={card} className="mt-6">
            <h3 className={ui.eyebrow}>Sources · {CARD_TITLES[card]}</h3>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {items.slice(0, 12).map((source) => (
                <li key={source.url} className="min-w-0 truncate">
                  <a className={ui.link} href={source.url}>
                    {source.title || source.url}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
