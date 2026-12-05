'use client';

import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ui } from './ui/styles';

/** Share to X and LinkedIn, copy the link, download both images, and the phone's share sheet when there is one. */
export function ShareBar({
  pageUrl,
  text,
  links,
  imageUrl,
  storyUrl,
  fileBase,
}: {
  pageUrl: string;
  text: string;
  links: { x: string; linkedin: string };
  imageUrl: string;
  storyUrl: string;
  fileBase: string;
}) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', pageUrl);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <button
            type="button"
            className={ui.buttonPrimary}
            onClick={() => navigator.share({ title: text, url: pageUrl }).catch(() => undefined)}
          >
            <Share2 aria-hidden size={16} strokeWidth={1.75} />
            Share
          </button>
        )}
        <a
          className={canShare ? ui.buttonSecondary : ui.buttonPrimary}
          href={links.x}
          target="_blank"
          rel="noopener noreferrer"
        >
          Share on X
        </a>
        <a className={ui.buttonSecondary} href={links.linkedin} target="_blank" rel="noopener noreferrer">
          Share on LinkedIn
        </a>
        <button type="button" className={ui.buttonSecondary} onClick={copy}>
          {copied ? (
            <Check aria-hidden size={16} strokeWidth={1.75} className="text-success" />
          ) : (
            <Copy aria-hidden size={16} strokeWidth={1.75} />
          )}
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a
          className={`${ui.link} inline-flex items-center gap-1.5`}
          href={imageUrl}
          download={`${fileBase}.png`}
        >
          <Download aria-hidden size={16} strokeWidth={1.75} />
          Download image (1200 × 630)
        </a>
        <a
          className={`${ui.link} inline-flex items-center gap-1.5`}
          href={storyUrl}
          download={`${fileBase}-story.png`}
        >
          <Download aria-hidden size={16} strokeWidth={1.75} />
          Download story (1080 × 1920)
        </a>
      </div>
      <p className="sr-only" aria-live="polite">
        {copied ? 'Link copied' : ''}
      </p>
    </div>
  );
}
