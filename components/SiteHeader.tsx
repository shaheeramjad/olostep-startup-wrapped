import Link from 'next/link';
import { LINKS } from '@/lib/config/app';
import { ui } from './ui/styles';
import { Wordmark } from './ui/Wordmark';

export function SiteHeader() {
  return (
    <header className="border-b border-rule">
      <div className={`${ui.container} flex h-16 items-center justify-between`}>
        <Link href="/" className="flex items-center gap-3 rounded-sm" aria-label="Startup Wrapped home">
          <Wordmark height={22} />
          <span aria-hidden className="h-5 w-px bg-border" />
          <span className="font-serif text-xl text-heading">Startup Wrapped</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
          <Link
            href="/#how-it-works"
            className="hidden rounded-full px-3 py-2 text-text hover:bg-surface sm:inline-flex"
          >
            How it works
          </Link>
          <a href={LINKS.repo} className="rounded-full px-3 py-2 text-text hover:bg-surface">
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
