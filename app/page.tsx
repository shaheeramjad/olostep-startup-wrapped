import { BuildYourself } from '@/components/BuildYourself';
import { StartForm } from '@/components/StartForm';
import { EndpointChip } from '@/components/ui/EndpointChip';
import { Receipt } from '@/components/ui/Receipt';
import { Stamp } from '@/components/ui/Stamp';
import { ui } from '@/components/ui/styles';
import { startupsWrapped, topShippers } from '@/lib/compare';
import { boardHidden } from '@/lib/config/app';
import { TopShippers } from '@/components/TopShippers';
import { DEFAULT_LIMITS } from '@/lib/config/limits';
import { services } from '@/lib/jobs/container';
import { wrappedYear } from '@/lib/pipeline/year';
import { listEngines } from '@/lib/ui/steps';

const engines = listEngines(DEFAULT_LIMITS.aiEngines);

/** The "N startups wrapped" count is read from the store at most every 5 minutes. */
export const revalidate = 300;

const CARDS: { title: string; body: string; endpoints: string[] }[] = [
  {
    title: 'What you shipped',
    body: 'Changelog entries and blog posts dated this year, with your latest three.',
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

/** A static example receipt for the hero, from a real Wrapped of resend.com (December 2026). */
function ExampleReceipt() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-[400px] rotate-[2deg]">
      <Receipt left="Example · resend.com" right="1 / 5">
        <p className="mt-5">
          <span className={ui.kicker}>What you shipped</span>
        </p>
        <p className="display mt-4 flex items-baseline gap-3 text-[112px] text-primary">
          <span className="text-[44px] text-muted italic">about</span>67
        </p>
        <p className="mt-2 font-serif text-[28px] leading-[1.1] text-heading">things shipped in 2026</p>
        <ul className="mt-4 grid gap-1 text-sm text-text">
          <li>
            <span className="text-primary">✳</span> 56 changelog entries
          </li>
          <li>
            <span className="text-primary">✳</span> 11 blog posts
          </li>
        </ul>
        <div className="rule-dashed mt-5 flex justify-between pt-3 font-mono text-xs text-muted">
          <span>Word of the year</span>
          <span className="text-heading">“emails” 352×</span>
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-xs text-muted">
          <span>ChatGPT rank</span>
          <span className="text-heading">#1</span>
        </div>
      </Receipt>
      <div className="absolute -top-6 right-1 sm:-right-4">
        <Stamp ring="Startup Wrapped" core="’26" size={104} />
      </div>
    </div>
  );
}

export default async function Home() {
  const app = services();
  const year = wrappedYear(app.now());
  const wrappedCount = await startupsWrapped(app.store, year, app.limits.compareMinStartups, app.logger);
  // The board shows once there are enough startups for it to mean something, like the count above.
  const board =
    wrappedCount === null
      ? []
      : await topShippers(app.store, year, app.limits.boardSize, boardHidden(), app.logger);
  return (
    <>
      <section
        className={`${ui.container} grid grid-cols-[minmax(0,1fr)] items-center gap-14 pt-12 pb-20 sm:pt-20 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}
      >
        <div>
          <p className={`${ui.mono} text-primary-pressed`}>Startup Wrapped · 2026</p>
          <h1 className="mt-4 max-w-[12ch] font-serif text-[56px] leading-[0.95] font-normal tracking-[-0.025em] text-heading sm:text-[84px]">
            Your startup’s <em className="text-primary">year</em>, wrapped
          </h1>
          <p className="mt-6 mb-8 max-w-[48ch] text-base text-pretty text-text sm:text-lg">
            Enter your website. We read it, ask {engines} about you and search the web, then print your 2026
            as a receipt: five cards, a roast, and an image worth posting.
          </p>
          <StartForm />
          <p className="mt-2 font-mono text-xs text-muted">
            Free · about 2 minutes · no sign-up · uses AI and can make mistakes
          </p>
          {wrappedCount !== null && (
            <p className="mt-5 flex items-center gap-2 text-sm text-text">
              <span aria-hidden className="inline-block size-2 rounded-full bg-primary" />
              <span>
                <strong className="font-medium text-heading">{wrappedCount.toLocaleString('en-US')}</strong>{' '}
                startups wrapped so far
              </span>
            </p>
          )}
        </div>
        <ExampleReceipt />
      </section>

      <TopShippers rows={board} year={year} />

      <section
        id="how-it-works"
        aria-labelledby="inside-title"
        className="scroll-mt-8 border-t border-rule py-20"
      >
        <div className={`${ui.container} grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16`}>
          <div>
            <p className={ui.mono}>How it works</p>
            <h2 id="inside-title" className={`${ui.title} mt-2`}>
              What’s on the receipt
            </h2>
            <p className="mt-4 max-w-[40ch] text-text">
              Five cards built from your public website and the open web, in a minute or two. Every number
              links to where it came from.
            </p>
          </div>
          <Receipt left="Startup Wrapped" right="5 items">
            <ol className="mt-2">
              {CARDS.map((card, index) => (
                <li
                  key={card.title}
                  className="grid grid-cols-[2.25rem_1fr] gap-x-2 border-b border-dashed border-border-soft py-4 last:border-0 sm:grid-cols-[2.5rem_1fr_auto] sm:items-baseline"
                >
                  <span className="font-mono text-sm text-muted tabular">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <h3 className="font-serif text-[26px] leading-tight text-heading">{card.title}</h3>
                    <p className="mt-1 max-w-[60ch] text-sm text-text">{card.body}</p>
                  </div>
                  <div className="col-start-2 mt-3 flex flex-wrap gap-2 sm:col-start-3 sm:mt-0 sm:justify-end">
                    {card.endpoints.map((endpoint) => (
                      <EndpointChip key={endpoint}>{endpoint}</EndpointChip>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </Receipt>
        </div>
      </section>

      <section aria-labelledby="good-to-know" className={`${ui.container} py-16`}>
        <h2 id="good-to-know" className="sr-only">
          Good to know
        </h2>
        <dl className="grid gap-8 sm:grid-cols-3">
          <div>
            <dt className="font-serif text-2xl text-heading">Public pages only</dt>
            <dd className="mt-2 text-text">
              We read your website and public search results. We never open X, LinkedIn or any social profile.
            </dd>
          </div>
          <div>
            <dt className="font-serif text-2xl text-heading">Shareable for 90 days</dt>
            <dd className="mt-2 text-text">
              Each Wrapped gets its own link. Anyone with the link can see it.
            </dd>
          </div>
          <div>
            <dt className="font-serif text-2xl text-heading">Honest numbers</dt>
            <dd className="mt-2 text-text">
              Counts are real. When a number is an estimate, the card says “about”.
            </dd>
          </div>
        </dl>
      </section>

      <div className="border-t border-rule pt-20">
        <div className={ui.container}>
          <BuildYourself />
        </div>
      </div>
    </>
  );
}
