'use client';

import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SHARED_EVENT, type ShareChannel } from '@/lib/usage/share';
import { ui } from './ui/styles';

/**
 * Counts a share click by channel (POST /api/shares, just `{ channel }`) and tells the page a share
 * happened, so the reward form can open (components/ShareReward.tsx). Never blocks the share.
 */
function shared(channel: ShareChannel) {
  try {
    void fetch('/api/shares', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel }),
      keepalive: true,
    }).catch(() => undefined);
    window.dispatchEvent(new CustomEvent(SHARED_EVENT, { detail: channel }));
  } catch {
    // Counting is best effort.
  }
}

/** Share to X and LinkedIn, copy the link, download both images, and the phone's share sheet when there is one. */
export function ShareBar({
  pageUrl,
  text,
  linkedinCaption,
  links,
  imageUrl,
  storyUrl,
  fileBase,
}: {
  pageUrl: string;
  text: string;
  /** Copied before LinkedIn opens, since LinkedIn's share link can't carry text. */
  linkedinCaption: string;
  links: { x: string; linkedin: string };
  imageUrl: string;
  storyUrl: string;
  fileBase: string;
}) {
  const [copied, setCopied] = useState(false);
  const [captionCopied, setCaptionCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'), []);

  function linkedin() {
    shared('linkedin');
    // Started before LinkedIn opens in a new tab; this page stays open, so the write finishes.
    navigator.clipboard
      ?.writeText(linkedinCaption)
      .then(() => setCaptionCopied(true))
      .catch(() => undefined);
  }

  async function copy() {
    shared('copy');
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
            onClick={() => {
              shared('native');
              navigator.share({ title: text, text, url: pageUrl }).catch(() => undefined);
            }}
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
          onClick={() => shared('x')}
        >
          Share on X
        </a>
        <a
          className={ui.buttonSecondary}
          href={links.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          onClick={linkedin}
        >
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
      {captionCopied && (
        <p className="flex items-start gap-2 text-sm text-text" role="status">
          <Check aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" />
          <span>
            Caption copied. Paste it into your LinkedIn post, then type <strong>@Olostep</strong> and pick the
            company to tag us.
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a
          className={`${ui.link} inline-flex items-center gap-1.5`}
          href={imageUrl}
          download={`${fileBase}.png`}
          onClick={() => shared('image')}
        >
          <Download aria-hidden size={16} strokeWidth={1.75} />
          Download image (1200 × 630)
        </a>
        <a
          className={`${ui.link} inline-flex items-center gap-1.5`}
          href={storyUrl}
          download={`${fileBase}-story.png`}
          onClick={() => shared('story')}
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
