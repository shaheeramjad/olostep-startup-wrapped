import { ArrowUpRight } from 'lucide-react';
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
import type { CardCue } from '../story/sound';
import { Stamp } from '../ui/Stamp';
import { ui } from '../ui/styles';
import { CardFrame, Hook, Item, UnavailableCard } from './CardFrame';
import { comparisonText, type Comparison } from '@/lib/compare';
import { MonthChart } from './MonthChart';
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
/** "’26" for the stamps. */
const shortYear = (year: number) => `’${String(year).slice(-2)}`;

function ShippedCard({
  data,
  domain,
  comparison,
}: {
  data: ShippedData;
  domain: string;
  comparison: Comparison | null;
}) {
  const kinds = (Object.keys(KIND_LABEL) as PageKind[]).filter((kind) => data.byKind[kind] > 0);
  return (
    <CardFrame
      index={1}
      title="What you shipped"
      domain={domain}
      endpoints={['/v1/maps', '/v1/crawls']}
      footnote={data.estimated ? 'Estimated from dates on your pages' : 'Counted from dates in your URLs'}
      stamp={<Stamp ring={`Shipped in ${data.year}`} core={shortYear(data.year)} at={700} />}
    >
      <Hook
        prefix={data.estimated ? 'about' : undefined}
        value={<Count n={data.total} at={100} />}
        label={`things shipped in ${data.year}`}
      />
      {comparison && (
        <p className="wr-rise mt-2 text-sm text-muted" style={delay(1250)}>
          {comparisonText(comparison, data.year)}
        </p>
      )}
      {kinds.length > 0 && (
        <ul className="mt-5 grid gap-1.5" aria-label="By type">
          {kinds.map((kind, i) => (
            <Item key={kind} at={650 + i * 110}>
              {plural(data.byKind[kind], KIND_LABEL[kind])}
            </Item>
          ))}
        </ul>
      )}
      {data.byMonth && <MonthChart counts={data.byMonth} year={data.year} at={850} className="mt-6" />}
      {data.highlights.length > 0 && (
        <div className="rule-dashed mt-6 pt-4">
          <h3 className={`wr-rise ${ui.mono}`} style={delay(900)}>
            Latest
          </h3>
          <ul className="mt-1">
            {data.highlights.map((item, i) => (
              <li
                key={`${item.url}-${item.date}`}
                className="wr-rise flex items-baseline gap-3 py-2"
                style={delay(1000 + i * 120)}
              >
                <span className="w-14 shrink-0 font-mono text-xs text-muted tabular">
                  {shortDate(item.date)}
                </span>
                <a
                  href={item.url}
                  className="line-clamp-2 text-sm text-text hover:text-primary-pressed hover:underline"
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

function WordsCard({ data, domain }: { data: ThemesData; domain: string }) {
  const [top, ...rest] = data.topWords;
  if (!top) return null;
  const next = rest.slice(0, 5);
  const max = next[0]?.count ?? 1;
  const [phrase, ...otherPhrases] = data.topPhrases;
  // The bars start once the top word has landed.
  const wordStart = 200 + (top.term.length + 2) * 55;
  return (
    <CardFrame
      index={2}
      title="Your year in words"
      domain={domain}
      endpoints={['/v1/crawls']}
      footnote={`Counted across ${data.pagesRead} pages`}
      stamp={
        top.count < 10_000 ? (
          <Stamp ring="Word of the year" core={`${top.count}×`} at={wordStart} />
        ) : undefined
      }
    >
      <p className="display text-[72px] break-words text-primary italic sm:text-[88px]">
        <Letters text={`“${top.term}”`} at={100} />
      </p>
      <p className="wr-rise mt-3 flex gap-2.5 text-text" style={delay(wordStart)}>
        <span aria-hidden className="text-primary">
          ✳
        </span>
        {top.count.toLocaleString('en-US')} times, on {top.pages} of the {data.pagesRead} pages we read.
      </p>
      {next.length > 0 && (
        <ol className="mt-6 grid gap-2" aria-label="Next most-used words">
          {next.map((word, i) => (
            <li
              key={word.term}
              className="wr-rise grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3 font-mono text-xs"
              style={delay(wordStart + 150 + i * 90)}
            >
              <span className="truncate text-text">{word.term}</span>
              <span aria-hidden className="h-2.5 bg-primary-soft">
                <span
                  className="wr-grow block h-2.5 bg-primary"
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
      {phrase && (
        <div className="wr-rise rule-dashed mt-6 pt-4" style={delay(wordStart + 700)}>
          <h3 className="inline-block bg-heading px-2 py-0.5 font-mono text-xs tracking-[.06em] text-white uppercase">
            Phrase of the year
          </h3>
          <p className="mt-2 font-serif text-2xl leading-tight text-heading">
            “{phrase.term}”, {phrase.count.toLocaleString('en-US')} times.
          </p>
          {otherPhrases.length > 0 && (
            <p className="mt-1 text-sm text-muted">Also: {otherPhrases.map((p) => p.term).join(', ')}</p>
          )}
        </div>
      )}
    </CardFrame>
  );
}

function AiCard({ data, domain }: { data: AiVisibilityData; domain: string }) {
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
  const ranks = answered.map((a) => a.position).filter((p): p is number => p !== null);
  const best = ranks.length > 0 ? Math.min(...ranks) : null;
  const atBest = ranks.filter((r) => r === best).length;
  const engines = [...new Set(answered.map((a) => ENGINES[a.engine].label))].join(' and ');
  return (
    <CardFrame
      index={3}
      title="How AI sees you"
      domain={domain}
      endpoints={['/v1/scrapes + parser']}
      footnote={failedNotes.length > 0 ? failedNotes.join(' ') : undefined}
      stamp={
        data.answered > 0 ? (
          <Stamp ring="Named by AI" core={`${data.mentioned}/${data.answered}`} at={600} />
        ) : undefined
      }
    >
      {best !== null ? (
        <Hook
          value={
            <>
              #<Count n={best} at={100} />
            </>
          }
          label={`on ${engines}, for ${atBest} of ${data.answered} buyer ${data.answered === 1 ? 'question' : 'questions'}`}
        />
      ) : (
        <Hook
          value={
            <>
              <Count n={data.mentioned} at={100} /> of {data.answered}
            </>
          }
          label={data.answered === 1 ? 'AI answer mentions you' : 'AI answers mention you'}
        />
      )}
      <ul className="rule-dashed mt-6">
        {answered.map((answer, i) => (
          <li
            key={`${answer.engine}-${answer.question}`}
            className="wr-rise flex items-start justify-between gap-4 border-b border-border-soft py-3 last:border-0"
            style={delay(550 + i * 260)}
          >
            <div className="min-w-0">
              <p className="text-sm text-text">{answer.question}</p>
              <p className="mt-0.5 font-mono text-xs text-muted">{ENGINES[answer.engine].label}</p>
            </div>
            <span
              className={`shrink-0 tabular ${
                answer.mentioned
                  ? 'wr-stamp font-serif text-[32px] leading-none text-primary italic'
                  : 'wr-rise font-mono text-xs text-muted uppercase'
              }`}
              style={delay(550 + i * 260 + 300)}
            >
              {answer.position ? `#${answer.position}` : answer.mentioned ? 'Cited' : 'Not mentioned'}
            </span>
          </li>
        ))}
      </ul>
      {competitors.length > 0 && (
        <p
          className="wr-rise mt-4 bg-primary-soft px-4 py-3 text-sm text-text"
          style={delay(550 + answered.length * 260 + 350)}
        >
          <span className="text-muted">Also recommended: </span>
          {competitors.join(', ')}
        </p>
      )}
    </CardFrame>
  );
}

function MentionsCard({ data, domain }: { data: MentionsData; domain: string }) {
  const items = data.items.slice(0, 6);
  return (
    <CardFrame
      index={4}
      title="Around the web"
      domain={domain}
      endpoints={['/v1/searches']}
      stamp={
        items.length > 0 ? (
          <Stamp ring="Talk of the web" core={String(data.items.length)} at={500} />
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <div className="my-auto">
          <p className="font-serif text-[34px] leading-[1.05] text-heading">No press found yet.</p>
          <p className="mt-3 text-text">
            Nobody we could find wrote about you this year. Next year’s card is all yours.
          </p>
        </div>
      ) : (
        <>
          <Hook
            tone="ink"
            value={<Count n={data.items.length} at={100} />}
            label={
              data.items.length === 1
                ? 'place wrote about you, not by you'
                : 'places wrote about you, not by you'
            }
          />
          <ul className="rule-dashed mt-6">
            {items.map((item, i) => (
              <li
                key={item.url}
                className="wr-clip border-b border-border-soft last:border-0"
                style={delay(500 + i * 120, { '--r': i % 2 === 0 ? '-3deg' : '2deg' })}
              >
                <a href={item.url} className="group flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm text-text group-hover:text-primary-pressed group-hover:underline">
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

function RoastCard({ data, domain }: { data: RoastData; domain: string }) {
  // The roast comes into focus word by word; the confetti goes off as the last word lands.
  const landed = 250 + wordsDuration(data.roast, 45);
  return (
    <CardFrame
      index={5}
      title="The roast"
      domain={domain}
      tone="dark"
      footnote="Written by an LLM from the facts on cards 1-4, then checked"
    >
      <div className="my-auto">
        <span aria-hidden className="wr-wiggle block font-serif text-[88px] leading-[0.6] text-primary-light">
          “
        </span>
        <blockquote className="mt-2 font-serif text-[34px] leading-[1.08] text-white sm:text-[40px]">
          <Words text={data.roast} at={250} step={45} />
        </blockquote>
        <div
          className="wr-rise mt-8 border-t-[1.5px] border-dashed border-white/20 pt-5"
          style={delay(landed + 400)}
        >
          <h3 className="font-mono text-xs tracking-[.06em] text-primary-light uppercase">2027 prediction</h3>
          <p className="mt-2 text-lg text-white/90">{data.prediction}</p>
        </div>
      </div>
      <Confetti at={landed + 150} />
    </CardFrame>
  );
}

/** The five cards of a Wrapped, in order. Unavailable cards keep their place and say why. */
export function wrappedCards(wrapped: Wrapped, comparison: Comparison | null = null) {
  const { shipped, words, ai, mentions, roast } = wrapped.cards;
  const domain = wrapped.site.domain;
  return [
    shipped.status === 'ok' ? (
      <ShippedCard data={shipped.data} domain={domain} comparison={comparison} />
    ) : (
      <UnavailableCard index={1} title="What you shipped" domain={domain} note={shipped.note} />
    ),
    words.status === 'ok' && words.data.topWords.length > 0 ? (
      <WordsCard data={words.data} domain={domain} />
    ) : (
      <UnavailableCard
        index={2}
        title="Your year in words"
        domain={domain}
        note={words.status === 'ok' ? 'We didn’t find enough words to count this time.' : words.note}
      />
    ),
    ai.status === 'ok' ? (
      <AiCard data={ai.data} domain={domain} />
    ) : (
      <UnavailableCard index={3} title="How AI sees you" domain={domain} note={ai.note} />
    ),
    mentions.status === 'ok' ? (
      <MentionsCard data={mentions.data} domain={domain} />
    ) : (
      <UnavailableCard index={4} title="Around the web" domain={domain} note={mentions.note} />
    ),
    roast.status === 'ok' ? (
      <RoastCard data={roast.data} domain={domain} />
    ) : (
      <UnavailableCard index={5} title="The roast" domain={domain} note={roast.note} />
    ),
  ];
}

/**
 * When each card's big moment lands (ms after it becomes the current card), for the story's sound.
 * Kept next to the cards because the numbers mirror their reveal delays above.
 */
export function cardCues(wrapped: Wrapped): CardCue[] {
  const { shipped, words, ai, mentions, roast } = wrapped.cards;
  const top = words.status === 'ok' ? words.data.topWords[0] : undefined;
  return [
    { revealMs: shipped.status === 'ok' ? 1150 : null },
    { revealMs: top ? 200 + (top.term.length + 2) * 55 : null },
    { revealMs: ai.status === 'ok' ? 1150 : null },
    { revealMs: mentions.status === 'ok' && mentions.data.items.length > 0 ? 1150 : null },
    roast.status === 'ok'
      ? { revealMs: null, confettiMs: 250 + wordsDuration(roast.data.roast, 45) + 150 }
      : { revealMs: null },
  ];
}
