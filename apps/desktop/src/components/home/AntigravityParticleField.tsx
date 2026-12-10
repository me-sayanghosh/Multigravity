import { useEffect, useRef } from 'react';

export interface AntigravityParticleFieldProps {
  theme?: 'light' | 'dark';
  density?: number;
  ringWidth?: number;
  ringWidth2?: number;
  ringDisplacement?: number;
  particlesScale?: number;
  className?: string;
}

interface ParticlePoint {
  refX: number;
  refY: number;
  x: number;
  y: number;
  scale: number;
  seedA: number;
  seedB: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-5)));
  return t * t * (3 - 2 * t);
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): readonly [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function sampleParticleColor(
  nx: number,
  ny: number,
  time: number,
  theme: 'light' | 'dark'
): readonly [number, number, number] {
  const wave = 0.5 + 0.5 * Math.sin(nx * 2.4 - ny * 2.1 + time * 0.45);
  if (theme === 'dark') {
    const c1 = [50, 121, 249] as const;
    const c2 = [96, 165, 250] as const;
    const c3 = [129, 140, 248] as const;
    return wave < 0.55 ? mixRgb(c1, c2, wave / 0.55) : mixRgb(c2, c3, (wave - 0.55) / 0.45);
  }
  const blue = [52, 107, 241] as const;
  const violet = [139, 92, 246] as const;
  const coral = [255, 70, 65] as const;
  const amber = [251, 188, 4] as const;
  if (wave < 0.36) return mixRgb(blue, violet, wave / 0.36);
  if (wave < 0.72) return mixRgb(violet, coral, (wave - 0.36) / 0.36);
  return mixRgb(coral, amber, (wave - 0.72) / 0.28);
}

function createOrbitalParticles(count: number): ParticlePoint[] {
  const points: ParticlePoint[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const radius = Math.sqrt(t) * 1.18;
    const angle = i * goldenAngle;
    const refX = Math.cos(angle) * radius;
    const refY = Math.sin(angle) * radius;
    points.push({
      refX,
      refY,
      x: refX,
      y: refY,
      scale: 0.4,
      seedA: ((i * 73) % 997) / 997,
      seedB: ((i * 191) % 991) / 991,
    });
  }
  return points;
}

export function AntigravityParticleField({
  theme = 'light',
  density = 230,
  ringWidth = 0.08,
  ringWidth2 = 0.14,
  ringDisplacement = 0.42,
  particlesScale = 0.6,
  className = '',
}: AntigravityParticleFieldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particleCount = Math.max(120, Math.min(900, Math.round(density * 2.2)));
    const particles = createOrbitalParticles(particleCount);
    const ringPos = { x: 0, y: 0 };
    const targetCursor = { x: 0, y: 0 };
    let pointerActive = false;
    let isVisible = true;
    let rafId: number | null = null;
    const startTime = performance.now();
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 240);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      if (nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1) {
        pointerActive = true;
        targetCursor.x = nx * 0.45;
        targetCursor.y = ny * 0.45;
      } else {
        pointerActive = false;
      }
    };

    const handlePointerLeave = () => {
      pointerActive = false;
    };

    syncSize();
    window.addEventListener('resize', syncSize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave);

    const drawFrame = (now: number) => {
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 240;
      const t = (now - startTime) * 0.001;
      const halfW = width * 0.5;
      const halfH = height * 0.5;
      const span = Math.max(width, height) * 0.54;

      const idleX = Math.sin(t * 0.55) * 0.16;
      const idleY = Math.cos(t * 0.43) * 0.1;
      const desiredX = pointerActive ? targetCursor.x + idleX * 0.35 : idleX;
      const desiredY = pointerActive ? targetCursor.y + idleY * 0.35 : idleY;
      ringPos.x += (desiredX - ringPos.x) * (pointerActive ? 0.05 : 0.02);
      ringPos.y += (desiredY - ringPos.y) * (pointerActive ? 0.05 : 0.02);

      const ringRadius =
        (theme === 'dark' ? 0.46 : 0.56) + Math.sin(t) * 0.03 + Math.cos(t * 2.2) * 0.015;

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        const noiseX = Math.sin(p.refX * 4 + t * 0.5 + p.seedA * 6.28) * 0.028;
        const noiseY = Math.cos(p.refY * 4 + t * 0.45 + p.seedB * 6.28) * 0.028;
        const curX = p.refX + noiseX;
        const curY = p.refY + noiseY;

        const dx = curX - ringPos.x;
        const dy = curY - ringPos.y;
        const dist = Math.hypot(dx, dy);

        const band1 =
          smoothstep(ringRadius - ringWidth * 2, ringRadius, dist) -
          smoothstep(ringRadius, ringRadius + ringWidth, dist);
        const band2 =
          smoothstep(ringRadius - ringWidth2 * 2, ringRadius, dist) -
          smoothstep(ringRadius, ringRadius + ringWidth2, dist);
        const inner = smoothstep(ringRadius + ringWidth2, ringRadius, dist);

        let targetScale = band1 * band1 + Math.pow(band2, 2.2) * 1.4 + inner * 0.35 + 0.35;
        if (theme === 'light' && Math.hypot(curX, curY) < 0.33) {
          targetScale *= smoothstep(0.18, 0.33, Math.hypot(curX, curY));
        }
        p.scale += (targetScale - p.scale) * 0.16;

        const push = Math.pow(Math.max(0, band2), 0.75) * ringDisplacement * 0.18;
        const invDist = 1 / (dist || 1);
        p.x = curX + dx * invDist * push;
        p.y = curY + dy * invDist * push;

        const px = halfW + p.x * span;
        const py = halfH + p.y * span;
        const alpha = Math.max(
          0,
          Math.min(0.92, (theme === 'dark' ? 0.85 : 0.75) * smoothstep(0.18, 0.75, p.scale))
        );
        if (alpha < 0.03) continue;

        const [r, g, b] = sampleParticleColor(p.x, p.y, t, theme);
        const angle = Math.atan2(p.y - ringPos.y, p.x - ringPos.x);
        const len = (3.4 + p.scale * 3.8) * (particlesScale / 0.6);
        const thickness = 1.65 * (particlesScale / 0.6);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(-len * 0.5, -thickness * 0.5, len, thickness, thickness * 0.5);
          ctx.fill();
        } else {
          ctx.fillRect(-len * 0.5, -thickness * 0.5, len, thickness);
        }
        ctx.restore();
      }

      if (!prefersReducedMotion && isVisible && !document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
      } else {
        rafId = null;
      }
    };

    const startLoop = () => {
      if (rafId === null && isVisible && !document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries.some((e) => e.isIntersecting);
              if (isVisible && !prefersReducedMotion) startLoop();
              else if (!isVisible) stopLoop();
            },
            { rootMargin: '100px 0px' }
          )
        : null;
    observer?.observe(container);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncSize()) : null;
    resizeObserver?.observe(container);

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else if (isVisible && !prefersReducedMotion) startLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    drawFrame(startTime);

    return () => {
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      observer?.disconnect();
      resizeObserver?.disconnect();
      stopLoop();
    };
  }, [theme, density, ringWidth, ringWidth2, ringDisplacement, particlesScale]);

  return (
    <div
      ref={containerRef}
      className={`ag-particles-layer ${className}`}
      data-theme={theme}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ag-particles-canvas" />
    </div>
  );
}
