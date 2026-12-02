import { ArrowUpRight, Quote } from 'lucide-react';
import { ENGINES } from '@/lib/pipeline/engines';
import type {
  AiVisibilityData,
  MentionsData,
  PageKind,
  RoastData,
  ShippedData,
  ThemesData,
  Wrapped,
} from '@/lib/pipeline/types';
import { ui } from '../ui/styles';
import { CardFrame, Hook, UnavailableCard } from './CardFrame';

const KIND_LABEL: Record<PageKind, [string, string]> = {
  changelog: ['changelog entry', 'changelog entries'],
  blog: ['blog post', 'blog posts'],
  docs: ['docs page updated', 'docs pages updated'],
  product: ['product page updated', 'product pages updated'],
};
const plural = (n: number, [one, many]: [string, string]) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

function ShippedCard({ data }: { data: ShippedData }) {
  const kinds = (Object.keys(KIND_LABEL) as PageKind[]).filter((kind) => data.byKind[kind] > 0);
  return (
    <CardFrame
      index={1}
      title="What you shipped"
      endpoints={['/v1/maps', '/v1/crawls']}
      footnote={data.estimated ? 'Estimated from dates on your pages' : 'Counted from dates in your URLs'}
    >
      <Hook
        prefix={data.estimated ? 'About' : undefined}
        value={data.total.toLocaleString('en-US')}
        label={`things shipped in ${data.year}`}
      />
      {kinds.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="By type">
          {kinds.map((kind) => (
            <li key={kind} className="rounded-full bg-primary-soft px-3 py-1 text-sm text-primary-pressed">
              {plural(data.byKind[kind], KIND_LABEL[kind])}
            </li>
          ))}
        </ul>
      )}
      {data.highlights.length > 0 && (
        <div className="mt-8">
          <h3 className={ui.eyebrow}>Latest</h3>
          <ul className="mt-2 divide-y divide-border-soft">
            {data.highlights.map((item) => (
              <li key={`${item.url}-${item.date}`} className="flex items-baseline gap-3 py-2.5">
                <span className="w-14 shrink-0 text-sm text-muted tabular">{shortDate(item.date)}</span>
                <a
                  href={item.url}
                  className="line-clamp-2 text-text hover:text-primary-pressed hover:underline"
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </CardFrame>
  );
}

function WordsCard({ data }: { data: ThemesData }) {
  const [top, ...rest] = data.topWords;
  if (!top) return null;
  const next = rest.slice(0, 5);
  const max = next[0]?.count ?? 1;
  return (
    <CardFrame
      index={2}
      title="Your year in words"
      endpoints={['/v1/crawls']}
      footnote={`Counted across ${data.pagesRead} pages`}
    >
      <Hook
        value={`“${top.term}”`}
        label={`${top.count.toLocaleString('en-US')} times on ${top.pages} pages`}
      />
      {next.length > 0 && (
        <ol className="mt-8 grid gap-2.5" aria-label="Next most-used words">
          {next.map((word) => (
            <li key={word.term} className="grid grid-cols-[7rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="truncate text-text">{word.term}</span>
              <span aria-hidden className="h-2 rounded-full bg-primary-soft">
                <span
                  className="block h-2 rounded-full bg-primary/40"
                  style={{ width: `${Math.max(6, (word.count / max) * 100)}%` }}
                />
              </span>
              <span className="text-right text-muted tabular">{word.count.toLocaleString('en-US')}</span>
            </li>
          ))}
        </ol>
      )}
      {data.topPhrases.length > 0 && (
        <div className="mt-8">
          <h3 className={ui.eyebrow}>Favourite phrases</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.topPhrases.map((phrase) => (
              <li
                key={phrase.term}
                className="rounded-full border border-border-soft px-3 py-1 text-sm text-text"
              >
                {phrase.term}
              </li>
            ))}
          </ul>
        </div>
      )}
    </CardFrame>
  );
}

function AiCard({ data }: { data: AiVisibilityData }) {
  const answered = data.answers.filter((answer) => answer.status === 'answered');
  const failedNotes = [
    ...new Set(
      data.answers
        .filter((a) => a.status === 'failed')
        .map((a) => a.note)
        .filter(Boolean),
    ),
  ];
  const competitors = data.topCompetitors.slice(0, 4).map((c) => c.name);
  return (
    <CardFrame
      index={3}
      title="How AI sees you"
      endpoints={['/v1/scrapes + parser']}
      footnote={failedNotes.length > 0 ? failedNotes.join(' ') : undefined}
    >
      <Hook
        value={`${data.mentioned} of ${data.answered}`}
        label={data.answered === 1 ? 'AI answer mentions you' : 'AI answers mention you'}
      />
      <ul className="mt-8 divide-y divide-border-soft">
        {answered.map((answer) => (
          <li
            key={`${answer.engine}-${answer.question}`}
            className="flex items-start justify-between gap-4 py-3"
          >
            <div className="min-w-0">
              <p className="text-sm text-text">{answer.question}</p>
              <p className="mt-0.5 text-xs text-muted">{ENGINES[answer.engine].label}</p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm tabular ${
                answer.mentioned
                  ? 'bg-primary-soft text-primary-pressed'
                  : 'border border-border-soft text-muted'
              }`}
            >
              {answer.position ? `#${answer.position}` : answer.mentioned ? 'Cited' : 'Not mentioned'}
            </span>
          </li>
        ))}
      </ul>
      {competitors.length > 0 && (
        <p className="mt-6 text-sm text-text">
          <span className="text-muted">Also recommended: </span>
          {competitors.join(', ')}
        </p>
      )}
    </CardFrame>
  );
}

function MentionsCard({ data }: { data: MentionsData }) {
  const items = data.items.slice(0, 6);
  return (
    <CardFrame index={4} title="Around the web" endpoints={['/v1/searches']}>
      {items.length === 0 ? (
        <div className="my-auto">
          <p className="text-xl text-heading">No press found yet.</p>
          <p className="mt-2 text-text">
            Nobody we could find wrote about you this year. Next year’s card is all yours.
          </p>
        </div>
      ) : (
        <>
          <Hook
            value={String(data.items.length)}
            label={data.items.length === 1 ? 'place wrote about you' : 'places wrote about you'}
          />
          <ul className="mt-8 divide-y divide-border-soft">
            {items.map((item) => (
              <li key={item.url}>
                <a href={item.url} className="group flex items-start justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-text group-hover:text-primary-pressed group-hover:underline">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-muted">{item.domain}</span>
                  </span>
                  <ArrowUpRight
                    aria-hidden
                    size={16}
                    strokeWidth={1.75}
                    className="mt-1 shrink-0 text-muted"
                  />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </CardFrame>
  );
}

function RoastCard({ data }: { data: RoastData }) {
  return (
    <CardFrame
      index={5}
      title="The roast"
      footnote="Written by an LLM from the facts on cards 1-4, then checked"
    >
      <div className="my-auto">
        <Quote aria-hidden size={28} strokeWidth={1.75} className="text-primary" />
        <blockquote className="mt-4 text-2xl leading-[1.35] font-normal text-heading sm:text-[28px]">
          {data.roast}
        </blockquote>
        <div className="mt-10 border-t border-border-soft pt-6">
          <h3 className={ui.eyebrow}>2027 prediction</h3>
          <p className="mt-2 text-lg text-text">{data.prediction}</p>
        </div>
      </div>
    </CardFrame>
  );
}

/** The five cards of a Wrapped, in order. Unavailable cards keep their place and say why. */
export function wrappedCards(wrapped: Wrapped) {
  const { shipped, words, ai, mentions, roast } = wrapped.cards;
  return [
    shipped.status === 'ok' ? (
      <ShippedCard data={shipped.data} />
    ) : (
      <UnavailableCard index={1} title="What you shipped" note={shipped.note} />
    ),
    words.status === 'ok' ? (
      <WordsCard data={words.data} />
    ) : (
      <UnavailableCard index={2} title="Your year in words" note={words.note} />
    ),
    ai.status === 'ok' ? (
      <AiCard data={ai.data} />
    ) : (
      <UnavailableCard index={3} title="How AI sees you" note={ai.note} />
    ),
    mentions.status === 'ok' ? (
      <MentionsCard data={mentions.data} />
    ) : (
      <UnavailableCard index={4} title="Around the web" note={mentions.note} />
    ),
    roast.status === 'ok' ? (
      <RoastCard data={roast.data} />
    ) : (
      <UnavailableCard index={5} title="The roast" note={roast.note} />
    ),
  ];
}
