// SVG filter applied via `backdrop-filter: url(...)`.
// `glass-warp` displaces the backdrop with a slow, low-amplitude fractal
// noise before the browser blurs it — the shape of distortion you see
// when looking through thick, slightly uneven glass. Amplitude is
// deliberately small; the point is subtle refraction, not a liquify
// effect.
export function GlassFilters() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      <defs>
        <filter id="glass-warp" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.008 0.012"
            numOctaves="2"
            seed="4"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="1.5" result="soft" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="soft"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
