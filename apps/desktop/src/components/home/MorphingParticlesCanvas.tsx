import { useEffect, useRef } from 'react';

interface MorphingParticlesCanvasProps {
  variant: 'developers' | 'organizations';
  active?: boolean;
  className?: string;
}

interface MorphDot {
  baseX: number;
  baseY: number;
  phase: number;
  color: string;
  size: number;
}

const PALETTE = ['#676A72', '#FF4641', '#346BF1'] as const;

function buildClusterDots(variant: 'developers' | 'organizations'): MorphDot[] {
  const dots: MorphDot[] = [];
  const count = 88;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const ring = 0.28 + ((i % 7) / 7) * 0.56;
    let x = Math.cos(t) * ring;
    let y = Math.sin(t) * ring;
    if (variant === 'organizations') {
      // Soft isometric diamond / cube halo distribution
      const rot = Math.PI / 4;
      const rx = x * Math.cos(rot) - y * Math.sin(rot);
      const ry = x * Math.sin(rot) + y * Math.cos(rot);
      x = rx * 0.95;
      y = ry * 0.85;
    } else {
      // Dual chevron / developer orbit distribution
      x = Math.cos(t * 2) * 0.25 + Math.cos(t) * ring * 0.72;
      y = Math.sin(t) * ring * 0.85;
    }
    dots.push({
      baseX: x,
      baseY: y,
      phase: i * 0.37,
      color: PALETTE[i % PALETTE.length]!,
      size: 1.5 + (i % 3) * 0.65,
    });
  }
  return dots;
}

export function MorphingParticlesCanvas({
  variant,
  active = false,
  className = '',
}: MorphingParticlesCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dots = buildClusterDots(variant);
    let rafId: number | null = null;
    let isVisible = true;
    let hoverMix = 0;
    const start = performance.now();
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 240);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();

    const draw = (now: number) => {
      const w = container.clientWidth || 240;
      const h = container.clientHeight || 240;
      const t = (now - start) * 0.001;
      const targetHover = activeRef.current ? 1 : 0;
      hoverMix += (targetHover - hoverMix) * 0.08;

      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const radius = Math.min(w, h) * (0.44 + hoverMix * 0.08);

      for (const dot of dots) {
        const wobbleX = Math.sin(t * 0.9 + dot.phase) * 0.04;
        const wobbleY = Math.cos(t * 0.8 + dot.phase * 1.3) * 0.04;
        const spread = 1 + hoverMix * 0.16;
        const px = cx + (dot.baseX * spread + wobbleX) * radius;
        const py = cy + (dot.baseY * spread + wobbleY) * radius;

        ctx.globalAlpha = 0.28 + hoverMix * 0.34;
        ctx.fillStyle = dot.color;
        ctx.beginPath();
        ctx.arc(px, py, dot.size * (1 + hoverMix * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reduced && isVisible && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((e) => e.isIntersecting);
            if (isVisible && !reduced && rafId === null) {
              rafId = requestAnimationFrame(draw);
            } else if (!isVisible && rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
          })
        : null;
    observer?.observe(container);
    window.addEventListener('resize', syncSize);
    draw(start);

    return () => {
      window.removeEventListener('resize', syncSize);
      observer?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [variant]);

  return (
    <div ref={containerRef} className={`ag-morph-layer ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} className="ag-particles-canvas" />
    </div>
  );
}
