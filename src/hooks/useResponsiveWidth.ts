import { useEffect, useRef, useState } from 'react';

/**
 * Tracks the live width of a container element with ResizeObserver.
 * Returns [ref, width]. Use it for SVG charts that need to draw at the
 * container's actual pixel width (so text isn't stretched).
 */
export function useResponsiveWidth<T extends HTMLElement = HTMLDivElement>(
  fallback = 600
): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number>(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // initial measure
    setWidth(el.clientWidth || fallback);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        if (w > 0) setWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);

  return [ref, width];
}
