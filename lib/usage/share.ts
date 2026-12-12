/**
 * Share clicks on a Wrapped page, by channel: which buttons people press. The browser part is
 * components/ShareBar.tsx; the server checks what it is sent with `parseShareChannel`. Pure.
 */

export const SHARE_CHANNELS = ['x', 'linkedin', 'native', 'copy', 'image', 'story'] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];

/** Window event fired after a share click, so the reward form can open itself. */
export const SHARED_EVENT = 'wrapped:shared';

/** A channel from the request body, or null when it isn't one we count. */
export function parseShareChannel(value: unknown): ShareChannel | null {
  const channel = (value ?? {}) as { channel?: unknown };
  return SHARE_CHANNELS.includes(channel.channel as ShareChannel) ? (channel.channel as ShareChannel) : null;
}
