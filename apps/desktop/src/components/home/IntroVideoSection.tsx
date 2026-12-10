import { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import { HERO_COPY } from './antigravityHomeData';

interface IntroVideoSectionProps {
  onPlayIntro: () => void;
}

export function IntroVideoSection({ onPlayIntro }: IntroVideoSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    const start = performance.now();
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderArch = (now: number) => {
      const parent = canvas.parentElement;
      const w = Math.max(parent?.clientWidth ?? 960, 320);
      const h = Math.max(parent?.clientHeight ?? 540, 200);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const t = (now - start) * 0.001;
      const cx = w * 0.5;
      const baseY = h * 0.78;
      const spanX = Math.min(w * 0.25, 280);
      const peakH = Math.min(h * 0.52, 290);

      // Ambient radial blue glow
      const glow = ctx.createRadialGradient(cx, h * 0.48, 18, cx, h * 0.48, spanX * 1.45);
      glow.addColorStop(0, 'rgba(50, 121, 249, 0.28)');
      glow.addColorStop(0.55, 'rgba(37, 99, 235, 0.08)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Dotted Antigravity A-arch particle matrix
      const rows = 14;
      const cols = 42;
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1; // -1..1
        const archShape = Math.exp(-u * u * 3.1);
        for (let r = 0; r < rows; r++) {
          const rf = r / (rows - 1);
          const thickness = (1 - Math.abs(u) * 0.32) * (0.28 + 0.14 * Math.sin(t + u * 3));
          const px = cx + u * spanX;
          const py =
            baseY -
            archShape * peakH -
            (rf - 0.5) * thickness * peakH * 0.55 +
            Math.sin(t * 1.6 + i * 0.35 + r * 0.4) * 3.2;

          const pulse = 0.45 + 0.55 * Math.sin(t * 2.1 - Math.abs(u) * 3.8 + r * 0.45);
          const alpha = (0.28 + pulse * 0.68) * (1 - Math.abs(u) * 0.22);
          ctx.fillStyle = `rgba(${Math.round(70 + pulse * 60)}, ${Math.round(145 + pulse * 65)}, 255, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, 1.5 + pulse * 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reduced && !document.hidden) {
        rafId = requestAnimationFrame(renderArch);
      } else {
        rafId = null;
      }
    };

    renderArch(start);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section className="ag-intro-video-section" aria-label="Product intro">
      <div className="ag-container">
        <div
          className="ag-intro-video-card"
          role="button"
          tabIndex={0}
          aria-label={HERO_COPY.playIntroLabel}
          onClick={onPlayIntro}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onPlayIntro();
            }
          }}
        >
          <canvas ref={canvasRef} className="ag-intro-video-canvas" aria-hidden="true" />
          <div className="ag-intro-play-pill">
            <Play size={14} fill="currentColor" aria-hidden="true" />
            <span>{HERO_COPY.playIntroLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
