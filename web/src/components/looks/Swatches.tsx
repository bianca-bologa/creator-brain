/* Colour dots drawn with SVG attributes, so they need no inline style (production CSP). */
export function Swatches({ colors, size = 22, overlap = 0, className = 'swatches', label }: { colors: string[]; size?: number; overlap?: number; className?: string; label?: string }) {
  const step = size + 6 - overlap;
  const w = colors.length ? step * (colors.length - 1) + size : size;
  return (
    <span className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={w} height={size} viewBox={`0 0 ${w} ${size}`}>
        {colors.map((c, i) => <circle key={i} cx={i * step + size / 2} cy={size / 2} r={size / 2 - 1} fill={/^#[0-9a-f]{6}$/i.test(c) ? c : '#888888'} />)}
      </svg>
    </span>
  );
}
