'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface HeroCarouselControlsProps {
  count: number;
  autoPlayMs: number;
  labels: string[];
}

// The first advance waits a little longer so the LCP paint and first read are undisturbed.
const MIN_INITIAL_AUTOPLAY_DELAY_MS = 8000;

/**
 * Drives the server-rendered hero: it only toggles `data-active` on the slide
 * copy (`[data-hero-index]`) and banner images (`[data-hero-media]`), so the
 * markup and LCP image are not re-rendered on the client.
 */
export default function HeroCarouselControls({ count, autoPlayMs, labels }: HeroCarouselControlsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [advances, setAdvances] = useState(0);

  // Reflect the active slide onto the server-rendered elements.
  useEffect(() => {
    const hero = rootRef.current?.closest('[data-hero]');
    if (!hero) return;
    hero.querySelectorAll<HTMLElement>('[data-hero-index]').forEach((el) => {
      const active = Number(el.dataset.heroIndex) === current;
      el.toggleAttribute('data-active', active);
      if (active) el.removeAttribute('aria-hidden');
      else el.setAttribute('aria-hidden', 'true');
    });
    hero.querySelectorAll<HTMLElement>('[data-hero-media]').forEach((el) => {
      el.toggleAttribute('data-active', Number(el.dataset.heroMedia) === current);
    });
  }, [current]);

  // Pause while the pointer is over the hero.
  useEffect(() => {
    const hero = rootRef.current?.closest('[data-hero]');
    if (!hero) return;
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    hero.addEventListener('mouseenter', enter);
    hero.addEventListener('mouseleave', leave);
    return () => {
      hero.removeEventListener('mouseenter', enter);
      hero.removeEventListener('mouseleave', leave);
    };
  }, []);

  const delay = advances === 0 ? Math.max(autoPlayMs, MIN_INITIAL_AUTOPLAY_DELAY_MS) : autoPlayMs;
  const running = playing && !hovered && count > 1;

  useEffect(() => {
    if (!running) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const handle = window.setTimeout(() => {
      setCurrent((previous) => (previous + 1) % count);
      setAdvances((n) => n + 1);
    }, delay);
    return () => window.clearTimeout(handle);
  }, [running, delay, count, current]);

  const select = useCallback((index: number) => {
    setCurrent(((index % count) + count) % count);
    setPlaying(false);
  }, [count]);

  if (count <= 1) return <div ref={rootRef} hidden />;

  return (
    <div
      ref={rootRef}
      className="mt-5 flex items-center justify-center lg:absolute lg:bottom-5 lg:left-1/2 lg:mt-0 lg:-translate-x-1/2"
    >
      <div className="flex items-center gap-3 rounded-full border border-white/15 bg-black/45 px-2 py-1.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => select(current - 1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-yellow-300"
          aria-label="Previous slide"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
          </svg>
        </button>

        <div className="flex items-center gap-2" role="group" aria-label="Choose slide">
          {Array.from({ length: count }, (_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => select(index)}
              className="hero-dot"
              aria-current={index === current ? 'true' : undefined}
              data-paused={running ? undefined : 'true'}
              style={index === current ? ({ '--hero-interval': `${delay}ms` } as React.CSSProperties) : undefined}
              aria-label={`Go to slide ${index + 1}: ${labels[index] || ''}`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => select(current + 1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-yellow-300"
          aria-label="Next slide"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
          </svg>
        </button>
      </div>
    </div>
  );
}
