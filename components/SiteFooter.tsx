import { LINKS } from '@/lib/config/app';
import { ui } from './ui/styles';

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border-soft">
      <div
        className={`${ui.container} flex flex-col gap-3 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          Open source, MIT licensed. Built with the{' '}
          <a className={ui.link} href={LINKS.olostep}>
            Olostep
          </a>{' '}
          web data API.
        </p>
        <nav aria-label="Footer" className="flex gap-5">
          <a className="hover:text-text" href={LINKS.docs}>
            Docs
          </a>
          <a className="hover:text-text" href={LINKS.repo}>
            GitHub
          </a>
          <a className="hover:text-text" href={LINKS.apiKeys}>
            Get an API key
          </a>
        </nav>
      </div>
    </footer>
  );
}
