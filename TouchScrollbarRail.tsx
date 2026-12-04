import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ScrollMetrics {
  hasOverflow: boolean;
  trackHeight: number;
  thumbTop: number;
  thumbHeight: number;
  scrollY: number;
  maxScroll: number;
  maxThumbTop: number;
}

const EMPTY_METRICS: ScrollMetrics = {
  hasOverflow: false,
  trackHeight: 0,
  thumbTop: 0,
  thumbHeight: 56,
  scrollY: 0,
  maxScroll: 0,
  maxThumbTop: 0,
};

export const TouchScrollbarRail: React.FC = () => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<ScrollMetrics>(EMPTY_METRICS);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    startY: number;
    startThumbTop: number;
  }>({ active: false, startY: 0, startThumbTop: 0 });

  const computeMetrics = useCallback(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const scrollHeight = Math.max(docEl.scrollHeight, body.scrollHeight);
    const clientHeight = window.innerHeight;
    const maxScroll = Math.max(0, scrollHeight - clientHeight);
    const railEl = railRef.current;
    const trackHeight = railEl ? railEl.clientHeight : Math.max(0, clientHeight - 56);

    if (maxScroll <= 8 || trackHeight <= 24) {
      setMetrics((prev) => (prev.hasOverflow ? EMPTY_METRICS : prev));
      return;
    }

    const rawThumb = Math.round((clientHeight / scrollHeight) * trackHeight);
    const thumbHeight = Math.min(trackHeight - 8, Math.max(56, rawThumb));
    const maxThumbTop = Math.max(1, trackHeight - thumbHeight);
    const currentY = window.scrollY;
    const scrollRatio = Math.min(1, Math.max(0, currentY / maxScroll));
    const thumbTop = Math.round(scrollRatio * maxThumbTop);

    setMetrics({
      hasOverflow: true,
      trackHeight,
      thumbTop,
      thumbHeight,
      scrollY: currentY,
      maxScroll,
      maxThumbTop,
    });
  }, []);

  useEffect(() => {
    computeMetrics();

    const onScroll = () => computeMetrics();
    const onResize = () => computeMetrics();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    const observer = new ResizeObserver(() => {
      computeMetrics();
    });
    observer.observe(document.body);
    if (railRef.current) {
      observer.observe(railRef.current);
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      observer.disconnect();
    };
  }, [computeMetrics]);

  const scrollToThumbTop = useCallback((nextThumbTop: number, m: ScrollMetrics) => {
    const clamped = Math.min(m.maxThumbTop, Math.max(0, nextThumbTop));
    const targetScrollY = (clamped / m.maxThumbTop) * m.maxScroll;
    window.scrollTo({ top: targetScrollY, behavior: 'auto' });
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!metrics.hasOverflow || !railRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = railRef.current.getBoundingClientRect();
    const localY = e.clientY - rect.top;

    const hitThumb =
      localY >= metrics.thumbTop - 8 &&
      localY <= metrics.thumbTop + metrics.thumbHeight + 8;

    let initialThumbTop = metrics.thumbTop;
    if (!hitThumb) {
      initialThumbTop = Math.min(
        metrics.maxThumbTop,
        Math.max(0, localY - metrics.thumbHeight / 2),
      );
      scrollToThumbTop(initialThumbTop, metrics);
    }

    dragStateRef.current = {
      active: true,
      startY: e.clientY,
      startThumbTop: initialThumbTop,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !metrics.hasOverflow) return;
    e.preventDefault();
    e.stopPropagation();
    const deltaY = e.clientY - dragStateRef.current.startY;
    scrollToThumbTop(dragStateRef.current.startThumbTop + deltaY, metrics);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const clampedThumbY = Math.max(
    4,
    Math.min(metrics.trackHeight - metrics.thumbHeight - 4, metrics.thumbTop),
  );
  const gripCenterY = clampedThumbY + metrics.thumbHeight / 2;

  return (
    <div
      ref={railRef}
      role="scrollbar"
      aria-orientation="vertical"
      aria-label="Barra de rolagem da página"
      aria-valuemin={0}
      aria-valuemax={Math.round(metrics.maxScroll)}
      aria-valuenow={Math.round(metrics.scrollY)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`fixed top-14 bottom-0 right-0 z-30 w-6 border-l select-none touch-none transition-colors ${
        metrics.hasOverflow
          ? isDragging
            ? 'bg-[#EEF2F0]/95 dark:bg-[#262B29]/95 border-[#10B981]/50 dark:border-[#10B981]/50 cursor-grabbing'
            : 'bg-[#F8FAF9]/90 dark:bg-[#1D2220]/90 border-[#E2E7E4] dark:border-[#282E2B] hover:bg-[#EEF2F0]/90 dark:hover:bg-[#262B29]/85 cursor-grab'
          : 'pointer-events-none opacity-0 border-transparent'
      }`}
    >
      {metrics.hasOverflow && (
        <svg className="block h-full w-full" aria-hidden="true">
          <rect
            x="3"
            y={clampedThumbY}
            width="18"
            height={metrics.thumbHeight}
            rx="9"
            className={
              isDragging
                ? 'fill-[#161918] dark:fill-[#262B29]'
                : 'fill-[#161918]/55 hover:fill-[#161918]/85 dark:fill-[#2D3331] dark:hover:fill-[#383F3C] transition-colors'
            }
          />
          <line
            x1="7"
            x2="17"
            y1={gripCenterY - 4}
            y2={gripCenterY - 4}
            stroke={isDragging ? '#10B981' : '#F8FAF9'}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.9"
          />
          <line
            x1="7"
            x2="17"
            y1={gripCenterY}
            y2={gripCenterY}
            stroke={isDragging ? '#10B981' : '#F8FAF9'}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.9"
          />
          <line
            x1="7"
            x2="17"
            y1={gripCenterY + 4}
            y2={gripCenterY + 4}
            stroke={isDragging ? '#10B981' : '#F8FAF9'}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>
      )}
    </div>
  );
};
