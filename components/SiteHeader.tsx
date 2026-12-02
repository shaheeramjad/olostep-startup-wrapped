import Link from 'next/link';
import { LINKS } from '@/lib/config/app';
import { ui } from './ui/styles';
import { Wordmark } from './ui/Wordmark';

export function SiteHeader() {
  return (
    <header className="border-b border-border-soft">
      <div className={`${ui.container} flex h-16 items-center justify-between`}>
        <Link href="/" className="flex items-center gap-3 rounded-sm" aria-label="Startup Wrapped home">
          <Wordmark height={22} />
          <span aria-hidden className="h-5 w-px bg-border" />
          <span className="text-sm font-medium text-heading">Startup Wrapped</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
          <Link
            href="/#how-it-works"
            className="hidden rounded-full px-3 py-2 text-text hover:bg-paper sm:inline-flex"
          >
            How it works
          </Link>
          <a href={LINKS.repo} className="rounded-full px-3 py-2 text-text hover:bg-paper">
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
