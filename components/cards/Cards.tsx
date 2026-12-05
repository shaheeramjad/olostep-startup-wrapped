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
import { Confetti, Count, delay, Letters, Words, wordsDuration } from './motion';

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
        value={<Count n={data.total} at={100} />}
        label={`things shipped in ${data.year}`}
      />
      {kinds.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="By type">
          {kinds.map((kind, i) => (
            <li
              key={kind}
              className="wr-pop rounded-full bg-primary-soft px-3 py-1 text-sm text-primary-pressed"
              style={delay(650 + i * 110)}
            >
              {plural(data.byKind[kind], KIND_LABEL[kind])}
            </li>
          ))}
        </ul>
      )}
      {data.highlights.length > 0 && (
        <div className="mt-8">
          <h3 className={`wr-rise ${ui.eyebrow}`} style={delay(900)}>
            Latest
          </h3>
          <ul className="mt-2 divide-y divide-border-soft">
            {data.highlights.map((item, i) => (
              <li
                key={`${item.url}-${item.date}`}
                className="wr-rise flex items-baseline gap-3 py-2.5"
                style={delay(1000 + i * 120)}
              >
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
  // The bars start once the top word has landed.
  const wordStart = 200 + (top.term.length + 2) * 55;
  return (
    <CardFrame
      index={2}
      title="Your year in words"
      endpoints={['/v1/crawls']}
      footnote={`Counted across ${data.pagesRead} pages`}
    >
      <Hook
        value={<Letters text={`“${top.term}”`} at={100} />}
        label={`${top.count.toLocaleString('en-US')} times on ${top.pages} pages`}
        labelAt={wordStart}
      />
      {next.length > 0 && (
        <ol className="mt-8 grid gap-2.5" aria-label="Next most-used words">
          {next.map((word, i) => (
            <li
              key={word.term}
              className="wr-rise grid grid-cols-[7rem_1fr_3rem] items-center gap-3 text-sm"
              style={delay(wordStart + 150 + i * 90)}
            >
              <span className="truncate text-text">{word.term}</span>
              <span aria-hidden className="h-2 rounded-full bg-primary-soft">
                <span
                  className="wr-grow block h-2 rounded-full bg-primary/40"
                  style={delay(wordStart + 250 + i * 90, {
                    width: `${Math.max(6, (word.count / max) * 100)}%`,
                  })}
                />
              </span>
              <span className="text-right text-muted tabular">
                <Count n={word.count} at={wordStart + 250 + i * 90} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {data.topPhrases.length > 0 && (
        <div className="mt-8">
          <h3 className={`wr-rise ${ui.eyebrow}`} style={delay(wordStart + 700)}>
            Favourite phrases
          </h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.topPhrases.map((phrase, i) => (
              <li
                key={phrase.term}
                className="wr-pop rounded-full border border-border-soft px-3 py-1 text-sm text-text"
                style={delay(wordStart + 800 + i * 100)}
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
        value={
          <>
            <Count n={data.mentioned} at={100} /> of {data.answered}
          </>
        }
        label={data.answered === 1 ? 'AI answer mentions you' : 'AI answers mention you'}
      />
      <ul className="mt-8 divide-y divide-border-soft">
        {answered.map((answer, i) => (
          <li
            key={`${answer.engine}-${answer.question}`}
            className="wr-rise flex items-start justify-between gap-4 py-3"
            style={delay(550 + i * 260)}
          >
            <div className="min-w-0">
              <p className="text-sm text-text">{answer.question}</p>
              <p className="mt-0.5 text-xs text-muted">{ENGINES[answer.engine].label}</p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm tabular ${
                answer.mentioned
                  ? 'wr-stamp bg-primary-soft text-primary-pressed'
                  : 'wr-rise border border-border-soft text-muted'
              } ${answer.position === 1 ? 'font-medium ring-2 ring-primary/30' : ''}`}
              style={delay(550 + i * 260 + 300)}
            >
              {answer.position ? `#${answer.position}` : answer.mentioned ? 'Cited' : 'Not mentioned'}
            </span>
          </li>
        ))}
      </ul>
      {competitors.length > 0 && (
        <p className="wr-rise mt-6 text-sm text-text" style={delay(550 + answered.length * 260 + 350)}>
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
            value={<Count n={data.items.length} at={100} />}
            label={data.items.length === 1 ? 'place wrote about you' : 'places wrote about you'}
          />
          <ul className="mt-8 divide-y divide-border-soft">
            {items.map((item, i) => (
              <li
                key={item.url}
                className="wr-clip"
                style={delay(500 + i * 120, { '--r': i % 2 === 0 ? '-3deg' : '2deg' })}
              >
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
  // The roast comes into focus word by word; the confetti goes off as the last word lands.
  const landed = 250 + wordsDuration(data.roast, 45);
  return (
    <CardFrame
      index={5}
      title="The roast"
      footnote="Written by an LLM from the facts on cards 1-4, then checked"
    >
      <div className="my-auto">
        <Quote aria-hidden size={28} strokeWidth={1.75} className="wr-wiggle text-primary" />
        <blockquote className="mt-4 text-2xl leading-[1.35] font-normal text-heading sm:text-[28px]">
          <Words text={data.roast} at={250} step={45} />
        </blockquote>
        <div className="wr-rise mt-10 border-t border-border-soft pt-6" style={delay(landed + 400)}>
          <h3 className={ui.eyebrow}>2027 prediction</h3>
          <p className="mt-2 text-lg text-text">{data.prediction}</p>
        </div>
      </div>
      <Confetti at={landed + 150} />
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
