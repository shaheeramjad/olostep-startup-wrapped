/** An Olostep endpoint name, in PT Mono, wherever we say which API did what. */
export function EndpointChip({ children }: { children: string }) {
  return (
    <code className="inline-flex items-center rounded-sm border border-border-soft bg-paper px-1.5 py-0.5 font-mono text-xs text-heading">
      {children}
    </code>
  );
}
