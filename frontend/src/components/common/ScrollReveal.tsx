'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Fades top-level page sections in as they scroll into view.
 *
 * Server HTML is untouched (content is visible without JS and for crawlers);
 * only sections that start below the fold get the pending state, so the first
 * screen never flashes and LCP is not delayed.
 */
const SELECTOR = '#main-content section:not(section section), #main-content [data-reveal]';

export default function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let observer: IntersectionObserver | null = null;
    const frame = window.requestAnimationFrame(() => {
      const viewportBottom = window.innerHeight;
      const targets = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) => {
        if (el.dataset.revealDone) return false;
        return el.getBoundingClientRect().top > viewportBottom * 0.92;
      });
      if (targets.length === 0) return;

      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            el.classList.remove('reveal-pending');
            el.classList.add('reveal-in');
            el.dataset.revealDone = '1';
            observer?.unobserve(el);
          }
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      );

      for (const el of targets) {
        el.classList.add('reveal-pending');
        observer.observe(el);
      }
    });

    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      document.querySelectorAll('.reveal-pending').forEach((el) => el.classList.remove('reveal-pending'));
    };
  }, [pathname]);

  return null;
}
