import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BuildYourself } from '@/components/BuildYourself';
import { Carousel } from '@/components/Carousel';
import { wrappedCards } from '@/components/cards/Cards';
import { HowWeMadeThis } from '@/components/HowWeMadeThis';
import { ProgressView } from '@/components/ProgressView';
import { ReelMaker } from '@/components/ReelMaker';
import { buildReel, reelFileName } from '@/lib/reel/timeline';
import { delay, Letters } from '@/components/cards/motion';
import { ShareBar } from '@/components/ShareBar';
import { Notice } from '@/components/ui/Notice';
import { ui } from '@/components/ui/styles';
import { siteUrl } from '@/lib/config/app';
import { services } from '@/lib/jobs/container';
import { isValidSlug } from '@/lib/jobs/service';
import { displayName, imageAlt, madeAgo, shareLinks, shareText } from '@/lib/share/text';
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
    twitter: { card: 'summary_large_image', title, description, images: [image] },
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
  const text = shareText(wrapped);
  const cards = wrappedCards(wrapped);
  const missing = Object.values(wrapped.cards).filter((card) => card.status !== 'ok').length;

  return (
    <div className="pt-10 sm:pt-14">
      <header className={`${ui.container} max-w-[720px]! text-center`}>
        {/* Shown without JavaScript too: hold no reveal for a visitor whose browser can't start it. */}
        <noscript
          dangerouslySetInnerHTML={{
            __html: "<style>[data-seen='false'] *{animation:none!important}</style>",
          }}
        />
        <p className={`wr-pop ${ui.eyebrow}`}>Wrapped {wrapped.year}</p>
        <h1 className="mt-2 text-[32px] leading-[38px] font-normal text-heading sm:text-5xl sm:leading-[54px]">
          <Letters text={displayName(wrapped)} at={150} step={40} />
        </h1>
        <p
          className="wr-rise mt-2 flex flex-wrap items-center justify-center gap-x-3 text-sm text-muted"
          style={delay(350)}
        >
          <a className="hover:text-text hover:underline" href={wrapped.site.url}>
            {wrapped.site.domain}
          </a>
          {wrapped.handle && <span>{wrapped.handle}</span>}
        </p>
        {wrapped.profile.oneLiner && (
          <p className="wr-rise mx-auto mt-4 max-w-[52ch] text-text" style={delay(450)}>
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
        <Carousel slides={cards} labels={CARD_LABELS} />
      </div>

      <section aria-labelledby="share-title" className={`${ui.container} mt-20 max-w-[880px]!`}>
        <h2 id="share-title" className="text-2xl font-normal text-heading">
          Share your Wrapped
        </h2>
        <p className="mt-2 text-text">
          The image below goes with your link on X and LinkedIn. You can also download it.
        </p>
        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <img
            src={`/api/og/${slug}`}
            alt={imageAlt(wrapped)}
            width={1200}
            height={630}
            className="block h-auto w-full"
          />
        </div>
        <div className="mt-6">
          <ShareBar
            pageUrl={pageUrl}
            text={text}
            links={shareLinks(pageUrl, text)}
            imageUrl={`/api/og/${slug}`}
            storyUrl={`/api/og/${slug}?format=story`}
            fileBase={`${wrapped.site.domain}-wrapped-${wrapped.year}`}
          />
        </div>
      </section>

      <section aria-labelledby="reel-title" className={`${ui.container} mt-12 max-w-[880px]!`}>
        <ReelMaker reel={buildReel(wrapped, new URL(siteUrl()).host)} fileName={reelFileName(wrapped)} />
      </section>

      <section aria-label="How we made this" className={`${ui.container} mt-16 max-w-[880px]!`}>
        <HowWeMadeThis wrapped={wrapped} />
      </section>

      <div className={`${ui.container} mt-20 border-t border-border-soft pt-20`}>
        <BuildYourself />
      </div>
    </div>
  );
}
