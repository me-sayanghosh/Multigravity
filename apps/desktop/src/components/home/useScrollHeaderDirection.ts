import { useEffect, useRef, useState, type RefObject } from 'react';

export function useScrollHeaderDirection(
  scrollContainerRef: RefObject<HTMLElement | null>
): 'up' | 'down' {
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const lastYRef = useRef(0);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const onScroll = () => {
      const curY = el.scrollTop;
      const delta = curY - lastYRef.current;
      if (curY <= 36) {
        setDirection('up');
      } else if (delta > 8) {
        setDirection('down');
      } else if (delta < -6) {
        setDirection('up');
      }
      lastYRef.current = curY;
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [scrollContainerRef]);

  return direction;
}
