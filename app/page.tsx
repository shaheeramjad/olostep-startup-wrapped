import { BuildYourself } from '@/components/BuildYourself';
import { StartForm } from '@/components/StartForm';
import { EndpointChip } from '@/components/ui/EndpointChip';
import { ui } from '@/components/ui/styles';
import { DEFAULT_LIMITS } from '@/lib/config/limits';
import { listEngines } from '@/lib/ui/steps';

const engines = listEngines(DEFAULT_LIMITS.aiEngines);

const CARDS: { title: string; body: string; endpoints: string[] }[] = [
  {
    title: 'What you shipped',
    body: 'Changelog entries, blog posts and docs pages dated this year, with your latest three.',
    endpoints: ['/v1/maps', '/v1/crawls'],
  },
  {
    title: 'Your year in words',
    body: 'The words and phrases your site uses most, counted across your pages.',
    endpoints: ['/v1/crawls'],
  },
  {
    title: 'How AI sees you',
    body: `What ${engines} recommend when a buyer asks for your category, and whether you are in the answer.`,
    endpoints: ['/v1/scrapes + parser'],
  },
  {
    title: 'Around the web',
    body: 'Reviews, articles and launches that mention you, each with its link.',
    endpoints: ['/v1/searches'],
  },
  {
    title: 'The roast',
    body: 'One kind-hearted line about your year and a prediction for 2027, written only from the facts above.',
    endpoints: [],
  },
];

export default function Home() {
  return (
    <>
      <section className={`${ui.container} flex flex-col items-center pt-16 pb-20 text-center sm:pt-24`}>
        <p className="mb-5 rounded-full border border-border-soft px-3 py-1 text-xs font-medium text-muted">
          Wrapped 2026 for startups
        </p>
        <h1 className="max-w-[22ch] text-[40px] leading-[1.15] font-normal tracking-[-0.01em] text-balance text-heading sm:text-5xl sm:leading-[1.1]">
          Your startup’s year, wrapped
        </h1>
        <p className="mt-5 mb-10 max-w-[52ch] text-base text-pretty text-muted sm:text-lg">
          Enter your website. We read it, ask {engines} about you and search the web, then turn it into five
          cards and an image worth posting.
        </p>
        <StartForm />
      </section>

      <section
        id="how-it-works"
        aria-labelledby="inside-title"
        className="scroll-mt-8 border-t border-border-soft bg-paper py-20"
      >
        <div className={`${ui.container} grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16`}>
          <div>
            <h2 id="inside-title" className="text-2xl font-normal text-heading">
              What’s inside
            </h2>
            <p className="mt-3 max-w-[40ch] text-text">
              Five cards built from your public website and the open web, in a minute or two. Every number
              links to where it came from.
            </p>
          </div>
          <ol className="divide-y divide-border-soft border-y border-border-soft">
            {CARDS.map((card, index) => (
              <li
                key={card.title}
                className="grid grid-cols-[2.5rem_1fr] gap-x-2 py-5 sm:grid-cols-[3rem_1fr_auto] sm:items-baseline"
              >
                <span className="font-mono text-sm text-muted tabular">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="text-lg font-medium text-heading">{card.title}</h3>
                  <p className="mt-1 max-w-[60ch] text-text">{card.body}</p>
                </div>
                <div className="col-start-2 mt-3 flex flex-wrap gap-2 sm:col-start-3 sm:mt-0 sm:justify-end">
                  {card.endpoints.map((endpoint) => (
                    <EndpointChip key={endpoint}>{endpoint}</EndpointChip>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="good-to-know" className={`${ui.container} py-20`}>
        <h2 id="good-to-know" className="sr-only">
          Good to know
        </h2>
        <dl className="grid gap-8 sm:grid-cols-3">
          <div>
            <dt className="font-medium text-heading">Public pages only</dt>
            <dd className="mt-1 text-text">
              We read your website and public search results. We never open X, LinkedIn or any social profile.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-heading">Shareable for 90 days</dt>
            <dd className="mt-1 text-text">
              Each Wrapped gets its own link. Anyone with the link can see it.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-heading">Honest numbers</dt>
            <dd className="mt-1 text-text">
              Counts are real. When a number is an estimate, the card says “about”.
            </dd>
          </div>
        </dl>
      </section>

      <div className="border-t border-border-soft pt-20">
        <div className={ui.container}>
          <BuildYourself />
        </div>
      </div>
    </>
  );
}
