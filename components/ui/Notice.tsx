import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

/** A quiet full-width note (cached result, partial result). Not an alert. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border-soft bg-paper px-4 py-3 text-sm text-text">
      <Info aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted" />
      <div>{children}</div>
    </div>
  );
}
