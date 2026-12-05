'use client';
import { useEffect } from 'react';

/**
 * Light-reactive glass via CSS custom properties.
 * Every `.material` surface reads `--mx` / `--my` from :root to drive
 * its specular + chromatic fringe. One global listener so every piece
 * of translucent chrome shares a single scene light — like a real
 * window with one dominant light source.
 */
export function GlassLightSource() {
  useEffect(() => {
    let raf = 0;
    let pending = null;
    const apply = () => {
      raf = 0;
      if (!pending) return;
      document.documentElement.style.setProperty('--mx', pending.x + '%');
      document.documentElement.style.setProperty('--my', pending.y + '%');
      pending = null;
    };
    const onMove = (e) => {
      pending = {
        x: (e.clientX / window.innerWidth) * 100,
        y: (e.clientY / window.innerHeight) * 100,
      };
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
