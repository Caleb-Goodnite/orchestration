'use client';
import { useEffect, useRef } from 'react';

/**
 * A glass panel that reacts to light:
 *  - backdrop-filter: blur + saturate → clear-glass look
 *  - pointer-tracked radial highlight → specular reflection
 *  - two offset chromatic highlights  → color fringing like real glass
 *  - gradient rim                     → light-wrap at the edge
 *  - SVG displacement (opt-in)        → subtle refraction on contents
 *  - device tilt (mobile)             → highlight parallax
 */
export function LiquidGlass({
  children,
  className = '',
  style,
  distort = false,
  as: Tag = 'section',
}) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '35%');

    let raf = 0;
    let pending = null;
    const apply = () => {
      raf = 0;
      if (!pending) return;
      el.style.setProperty('--mx', pending.x + '%');
      el.style.setProperty('--my', pending.y + '%');
      pending = null;
    };

    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      pending = {
        x: Math.max(-20, Math.min(120, x)),
        y: Math.max(-20, Math.min(120, y)),
      };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const onTilt = (e) => {
      if (e.beta == null || e.gamma == null) return;
      const x = 50 + Math.max(-45, Math.min(45, e.gamma));
      const y = 35 + Math.max(-30, Math.min(30, e.beta / 2));
      pending = { x, y };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('deviceorientation', onTilt, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('deviceorientation', onTilt);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <Tag ref={ref} className={`liquid-glass ${className}`} style={style}>
      <div className="lg-specular" />
      <div className="lg-caustic" />
      <div className="lg-edge" />
      <div className={`lg-content ${distort ? 'lg-distort' : ''}`}>{children}</div>
    </Tag>
  );
}
