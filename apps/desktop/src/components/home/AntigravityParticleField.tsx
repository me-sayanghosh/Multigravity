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
  velocity: number;
  seedA: number;
  seedB: number;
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
      scale: 0,
      velocity: 0,
      seedA: ((i * 73) % 997) / 997,
      seedB: ((i * 191) % 991) / 991,
    });
  }
  return points;
}

export function AntigravityParticleField({
  theme = 'light',
  density = 230,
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
    let rafId: number | null = null;
    const startTime = performance.now();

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

    syncSize();
    window.addEventListener('resize', syncSize);

    const drawFrame = (now: number) => {
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 240;
      const t = (now - startTime) * 0.001;
      const halfW = width * 0.5;
      const halfH = height * 0.5;
      const span = Math.max(width, height) * 0.52;

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        const driftX = Math.sin(p.refX * 4 + t * 0.7 + p.seedA * 6.28) * 0.028;
        const driftY = Math.cos(p.refY * 4 + t * 0.65 + p.seedB * 6.28) * 0.028;
        p.x = p.refX + driftX;
        p.y = p.refY + driftY;

        const px = halfW + p.x * span;
        const py = halfH + p.y * span;
        const distCenter = Math.hypot(p.x, p.y);
        if (theme === 'light' && distCenter < 0.34) continue;

        ctx.fillStyle =
          theme === 'dark' ? 'rgba(66, 133, 244, 0.72)' : 'rgba(66, 133, 244, 0.62)';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      window.removeEventListener('resize', syncSize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [theme, density]);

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
