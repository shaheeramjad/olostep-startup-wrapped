import type { Wrapped } from '@/lib/pipeline/types';
import { StartForm } from './StartForm';
import { ui } from './ui/styles';

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * "Wrap a rival": the start form again, for a competitor, so the two receipts can be compared.
 * The names AI answers gave next to the startup are the founder's own data (their AI card), shown
 * as a prompt; we can't turn a product name into a website reliably, so the founder types it.
 */
export function RivalPanel({ wrapped }: { wrapped: Wrapped }) {
  const ai = wrapped.cards.ai;
  const named = ai.status === 'ok' ? ai.data.topCompetitors.slice(0, 3).map((c) => c.name) : [];
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
      <div>
        <p className={ui.mono}>Wrap a rival</p>
        <h2 id="rival-title" className={`${ui.title} mt-2`}>
          Now do <em className="text-primary">a rival</em>.
        </h2>
        <p className="mt-3 max-w-[48ch] text-text">
          Put a competitor through the same receipt and see who shipped more.
          {named.length > 0 && <> AI answers named {list(named)} next to you.</>}
        </p>
      </div>
      <StartForm variant="rival" />
    </div>
  );
}
