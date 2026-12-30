/* A horizontal bar for a share or progress (0-100), drawn with SVG attributes so it needs no inline style. */
export function Meter({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <svg className="meter" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      <rect className="track" x="0" y="0" width="100" height="6" rx="3" />
      <rect className="fill" x="0" y="0" width={v} height="6" rx="3" />
    </svg>
  );
}
