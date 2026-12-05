'use client';
import { useEffect, useRef } from 'react';

/**
 * A single macOS-style glass window. All glass effects are CSS; this
 * component just wires the pointer into CSS custom properties so the
 * specular highlight and chromatic fringe track the cursor. Defaults put
 * the highlight at upper-right, matching the "sun" in the wallpaper.
 */
export function GlassWindow({ children }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let raf = 0;
    let pending = null;
    const apply = () => {
      raf = 0;
      if (!pending || !ref.current) return;
      ref.current.style.setProperty('--mx', pending.x + '%');
      ref.current.style.setProperty('--my', pending.y + '%');
      pending = null;
    };

    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      pending = {
        x: Math.max(-10, Math.min(110, x)),
        y: Math.max(-10, Math.min(110, y)),
      };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const onTilt = (e) => {
      if (e.beta == null || e.gamma == null) return;
      pending = {
        x: 50 + Math.max(-45, Math.min(45, e.gamma)),
        y: 20 + Math.max(-20, Math.min(20, e.beta / 3)),
      };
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
    <div ref={ref} className="window">
      <div className="specular" />
      <div className="fringe" />
      <div className="rim" />
      <div className="content">{children}</div>
    </div>
  );
}
