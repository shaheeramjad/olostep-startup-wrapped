import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { SourceTracker } from '@/components/SourceTracker';
import { siteUrl } from '@/lib/config/app';
import { themeCss } from '@/lib/theme/css';
import { color } from '@/lib/theme/tokens';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'Startup Wrapped 2026', template: '%s · Startup Wrapped' },
  description:
    'Your startup’s 2026 in five cards: what you shipped, your favourite words, what ChatGPT says about you, who wrote about you, and a roast. Built with the Olostep API.',
  icons: { icon: '/brand/olostep-icon-256.png' },
};

export const viewport: Viewport = { themeColor: color.desk, width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style>{themeCss()}</style>
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[9999] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        <SourceTracker />
      </body>
    </html>
  );
}
