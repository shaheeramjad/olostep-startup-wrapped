import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BuildYourself } from '@/components/BuildYourself';
import { Carousel } from '@/components/Carousel';
import { cardCues, wrappedCards } from '@/components/cards/Cards';
import { HowWeMadeThis } from '@/components/HowWeMadeThis';
import { ProgressView } from '@/components/ProgressView';
import { ReelMaker } from '@/components/ReelMaker';
import { RivalPanel } from '@/components/RivalPanel';
import { buildReel, reelFileName } from '@/lib/reel/timeline';
import { delay, Letters } from '@/components/cards/motion';
import { ShareBar } from '@/components/ShareBar';
import { ShareReward } from '@/components/ShareReward';
import { MakeYourOwnBar } from '@/components/MakeYourOwnBar';
import { Summary } from '@/components/Summary';
import { Notice } from '@/components/ui/Notice';
import { ui } from '@/components/ui/styles';
import { bragRank, compareShipped } from '@/lib/compare';
import { REWARD, placesLeft } from '@/lib/claims/reward';
import { siteUrl } from '@/lib/config/app';
import { services } from '@/lib/jobs/container';
import { isValidSlug } from '@/lib/jobs/service';
import { displayName, imageAlt, madeAgo, OLOSTEP_X, shareLinks, shareText } from '@/lib/share/text';
import type { WrappedRecord } from '@/lib/store/types';
import { progressSteps } from '@/lib/ui/steps';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ cached?: string }> };

const CARD_LABELS = [
  'What you shipped',
  'Your year in words',
  'How AI sees you',
  'Around the web',
  'The roast',
];

async function load(slug: string): Promise<WrappedRecord | null> {
  return isValidSlug(slug) ? services().store.getRecord(slug) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const record = await load(slug);
  if (!record?.wrapped) return { title: 'Your Wrapped is on its way', robots: { index: false } };
  const wrapped = record.wrapped;
  const title = `${displayName(wrapped)}’s ${wrapped.year}, wrapped`;
  const description =
    wrapped.cards.roast.status === 'ok' ? wrapped.cards.roast.data.roast : shareText(wrapped);
  const image = { url: `/api/og/${slug}`, width: 1200, height: 630, alt: imageAlt(wrapped) };
  return {
    title,
    description,
    // Shared on purpose, but not for search engines: these are light-hearted pages about real companies.
    robots: { index: false, follow: true },
    openGraph: { title, description, images: [image], type: 'article', url: `/w/${slug}` },
    twitter: { card: 'summary_large_image', site: OLOSTEP_X, title, description, images: [image] },
  };
}

export default async function WrappedPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { cached } = await searchParams;
  const record = await load(slug);
  if (!record) notFound();
  const app = services();

  if (record.status !== 'complete' || !record.wrapped) {
    return (
      <div className={ui.container}>
        <ProgressView
          slug={slug}
          domain={record.domain}
          createdAt={record.createdAt}
          copy={progressSteps(app.limits.aiEngines)}
          initial={{ status: record.status, steps: record.steps, error: record.error ?? null }}
        />
      </div>
    );
  }

  const wrapped = record.wrapped;
  const pageUrl = `${siteUrl()}/w/${slug}`;
  const comparison = await compareShipped(app.store, wrapped, app.limits.compareMinStartups, app.logger);
  const rank = bragRank(comparison, app.limits.shareRankMinPercent);
  const text = shareText(wrapped, rank);
  const cards = wrappedCards(wrapped, comparison);
  const rewardPlaces = await placesLeft(app);
  const missing = Object.values(wrapped.cards).filter((card) => card.status !== 'ok').length;

  const name = displayName(wrapped);

  return (
    <div className="pt-10 sm:pt-14">
      <header className={`${ui.container} max-w-[720px]! text-center`}>
        {/* Shown without JavaScript too: hold no reveal for a visitor whose browser can't start it. */}
        <noscript
          dangerouslySetInnerHTML={{
            __html: "<style>[data-seen='false'] *{animation:none!important}</style>",
          }}
        />
        <p className={`wr-pop ${ui.mono} text-primary-pressed`}>Startup Wrapped · {wrapped.year}</p>
        <h1 className="mt-3 font-serif text-[44px] leading-[1] font-normal tracking-[-0.02em] text-heading sm:text-[64px]">
          <Letters text={`${name},`} at={150} step={40} />
          <span className="wr-rise block text-primary italic" style={delay(450)}>
            your {wrapped.year}, wrapped.
          </span>
        </h1>
        <p
          className="wr-rise mt-4 flex flex-wrap items-center justify-center gap-x-3 font-mono text-sm text-muted"
          style={delay(550)}
        >
          <a className="hover:text-text hover:underline" href={wrapped.site.url}>
            {wrapped.site.domain}
          </a>
          {wrapped.handle && <span>{wrapped.handle}</span>}
        </p>
        {wrapped.profile.oneLiner && (
          <p className="wr-rise mx-auto mt-3 max-w-[52ch] text-text" style={delay(650)}>
            {wrapped.profile.oneLiner}
          </p>
        )}
        <div className="mt-6 grid gap-2 text-left">
          {cached === '1' && (
            <Notice>
              This Wrapped was made {madeAgo(wrapped.createdAt, app.now())}. The same site gets a fresh one
              every 7 days.
            </Notice>
          )}
          {missing > 0 && (
            <Notice>
              {missing === 1
                ? 'One card is missing this time. It says why.'
                : `${missing} cards are missing this time. Each one says why.`}
            </Notice>
          )}
        </div>
      </header>

      <div className="mt-10 animate-rise">
        <Carousel
          slides={cards}
          labels={CARD_LABELS}
          skipTo={{ href: '#summary', label: 'Skip to summary' }}
          cues={cardCues(wrapped)}
        />
      </div>

      <section
        id="summary"
        aria-labelledby="summary-title"
        className={`${ui.container} mt-20 max-w-[1040px]! scroll-mt-8`}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className={ui.mono}>Your year at a glance</p>
            <h2 id="summary-title" className={`${ui.title} mt-2`}>
              That’s a wrap, <em className="text-primary">{name}</em>.
            </h2>
          </div>
          <a href="#rival" className={ui.buttonInk}>
            Wrap a rival
          </a>
        </div>
        <div className="mt-8">
          <Summary wrapped={wrapped} comparison={comparison} />
        </div>
      </section>

      <section aria-labelledby="share-title" className={`${ui.container} mt-20 max-w-[1040px]!`}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
          <div>
            <p className={ui.mono}>Share</p>
            <h2 id="share-title" className={`${ui.title} mt-2`}>
              Share your receipt
            </h2>
            <p className="mt-3 max-w-[48ch] text-text">
              This image goes with your link on X and LinkedIn. The story version is sized for Instagram and
              LinkedIn stories.
            </p>
            <div className="mt-6">
              <ShareBar
                pageUrl={pageUrl}
                text={text}
                linkedinCaption={shareText(wrapped, rank, 'linkedin')}
                links={shareLinks(pageUrl, text)}
                imageUrl={`/api/og/${slug}`}
                storyUrl={`/api/og/${slug}?format=story`}
                fileBase={`${wrapped.site.domain}-wrapped-${wrapped.year}`}
              />
            </div>
            <ShareReward
              slug={slug}
              credits={REWARD.credits}
              placesLeft={rewardPlaces}
              lastDay={REWARD.lastDay}
              expireMonths={REWARD.creditsExpireMonths}
            />
          </div>
          <div className="receipt-lift">
            <img
              src={`/api/og/${slug}`}
              alt={imageAlt(wrapped)}
              width={1200}
              height={630}
              className="block h-auto w-full"
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="reel-title" className={`${ui.container} mt-16 max-w-[1040px]!`}>
        <ReelMaker
          reel={buildReel(wrapped, new URL(siteUrl()).host, comparison)}
          fileName={reelFileName(wrapped)}
        />
      </section>

      <section
        id="rival"
        aria-labelledby="rival-title"
        className={`${ui.container} mt-16 max-w-[1040px]! scroll-mt-8`}
      >
        <RivalPanel wrapped={wrapped} />
      </section>

      <section aria-label="How we made this" className={`${ui.container} mt-16 max-w-[1040px]!`}>
        <HowWeMadeThis wrapped={wrapped} />
      </section>

      <div className={`${ui.container} mt-20 border-t border-rule pt-20`}>
        <BuildYourself />
      </div>
      <MakeYourOwnBar />
    </div>
  );
}
