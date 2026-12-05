/** The official Olostep wordmark (never redrawn or recoloured). Aspect ratio 3.36:1. */
export function Wordmark({ height = 24 }: { height?: number }) {
  return (
    // A plain <img>: a small static SVG, which next/image would not optimise.
    <img
      src="/brand/olostep-wordmark.svg"
      alt="Olostep"
      width={Math.round(height * 3.36)}
      height={height}
      className="block"
    />
  );
}
