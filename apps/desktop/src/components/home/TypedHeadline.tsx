import { useEffect, useRef, useState } from 'react';

export interface TypedHeadlineProps {
  text: string;
  className?: string;
  initialDelayMs?: number;
  charIntervalMs?: number;
  cursorPersists?: boolean;
  startImmediately?: boolean;
}

export function TypedHeadline({
  text,
  className = '',
  initialDelayMs = 240,
  charIntervalMs = 22,
  cursorPersists = false,
  startImmediately = false,
}: TypedHeadlineProps) {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return text.length;
    }
    return 0;
  });
  const [started, setStarted] = useState(startImmediately);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    setVisibleCount(0);
    setFinished(false);
    if (startImmediately) {
      setStarted(true);
    }
  }, [text, startImmediately]);

  useEffect(() => {
    if (startImmediately || started) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setStarted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [startImmediately, started]);

  useEffect(() => {
    if (!started) return;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisibleCount(text.length);
      setFinished(true);
      return;
    }

    let stepTimer: number | undefined;
    const delayTimer = window.setTimeout(() => {
      let idx = 0;
      stepTimer = window.setInterval(() => {
        idx += 1;
        setVisibleCount(idx);
        if (idx >= text.length) {
          window.clearInterval(stepTimer);
          setFinished(true);
        }
      }, charIntervalMs);
    }, initialDelayMs);

    return () => {
      window.clearTimeout(delayTimer);
      if (stepTimer !== undefined) window.clearInterval(stepTimer);
    };
  }, [started, text, initialDelayMs, charIntervalMs]);

  const showCursor = !finished || cursorPersists;

  return (
    <span ref={containerRef} className={`ag-typed-container ${className}`}>
      <span className="ag-visually-hidden">{text}</span>
      <span className="ag-typed-content" aria-hidden="true">
        {text.slice(0, visibleCount)}
        {showCursor && <span className="ag-typed-cursor" aria-hidden="true" />}
      </span>
    </span>
  );
}
